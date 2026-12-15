import { TRPCError } from '@trpc/server';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { passwordProblem } from '../../shared/rules.ts';
import { clearHits, createSession, destroySession, hashPassword, hit, sha256, undoHit, verifyPassword } from '../auth.ts';
import { db, type Tx } from '../db/index.ts';
import { emailCodes, sessions, users } from '../db/schema.ts';
import { sendCode } from '../mail.ts';
import { publicProcedure, router, sessionProcedure } from '../trpc.ts';

const MINUTE = 60_000;
const email = z.string().trim().toLowerCase().max(254).pipe(z.email('E-poçt ünvanı yanlışdır'));
const newPassword = z.string().superRefine((value, ctx) => {
  const problem = passwordProblem(value);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});

const credentials = z.object({ email: z.string().trim().toLowerCase().max(254), password: z.string().max(200) });

/** Şifre soran her uç aynı deneme sayacını kullanır: biri diğerinin sınırını atlatamaz. */
async function checkPassword(ip: string | undefined, address: string, password: string) {
  const ipKey = `login-ip:${ip}`;
  const key = `login:${ip}:${address}`;
  hit(ipKey, 50, 15 * MINUTE);
  hit(key, 5, 15 * MINUTE);
  const [user] = await db.select().from(users).where(eq(users.email, address));
  const passwordOk = await verifyPassword(password, user?.passwordHash);
  if (!user || !passwordOk) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'E-poçt və ya şifrə yanlışdır' });
  clearHits(key);
  undoHit(ipKey);
  return user;
}

const unverified = async (userId: number) => (await db.select().from(emailCodes).where(eq(emailCodes.userId, userId)))[0];

/** Yeni kod üretir; öncekini geçersiz kılar. */
async function issueCode(tx: Tx | typeof db, userId: number) {
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const values = { codeHash: sha256(code), expiresAt: new Date(Date.now() + 10 * MINUTE), attempts: 0, sentAt: new Date() };
  await tx.insert(emailCodes).values({ userId, ...values }).onConflictDoUpdate({ target: emailCodes.userId, set: values });
  return code;
}

// Aynı adrese saatte en çok 5 mektup.
const countMail = (address: string) => hit(`mail:${address}`, 5, 60 * MINUTE);

export const authRouter = router({
  me: publicProcedure.query(({ ctx }) => ctx.user),

  register: publicProcedure
    .input(z.object({ name: z.string().trim().min(2, 'Ad və soyadı yazın').max(100), email, password: newPassword }))
    .mutation(async ({ ctx, input }) => {
      // Aynı ağdan toplu kayıt yapılabilsin diye yüksek.
      hit(`register:${ctx.req.ip}`, 30, 60 * MINUTE);
      countMail(input.email);
      const passwordHash = await hashPassword(input.password);
      const code = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(users)
          .values({ name: input.name, email: input.email, passwordHash })
          .onConflictDoNothing()
          .returning({ id: users.id });
        if (created) return issueCode(tx, created.id);
        // Doğrulanmamış kayıt yenilenebilir: adresin gerçek sahibi, başkasının açtığı kayda takılmasın.
        const [waiting] = await tx
          .select({ id: users.id })
          .from(users)
          .innerJoin(emailCodes, eq(emailCodes.userId, users.id))
          .where(eq(users.email, input.email));
        if (!waiting) return null;
        await tx.update(users).set({ name: input.name, passwordHash }).where(eq(users.id, waiting.id));
        return issueCode(tx, waiting.id);
      });
      // Beklenmez: yanıt süresi adresin kayıtlı olup olmadığını ele vermesin.
      if (code) void sendCode(input.email, code).catch((error) => console.error(error));
      return { ok: true };
    }),

  verifyEmail: publicProcedure
    .input(credentials.extend({ code: z.string().trim().regex(/^\d{6}$/, '6 rəqəmli kodu yazın') }))
    .mutation(async ({ ctx, input }) => {
      const user = await checkPassword(ctx.req.ip, input.email, input.password);
      if (!(await unverified(user.id))) return { ok: true };
      // Deneme tek sorguda sayılır: paralel istekler 5 sınırını aşamaz.
      const [row] = await db
        .update(emailCodes)
        .set({ attempts: sql`${emailCodes.attempts} + 1` })
        .where(and(eq(emailCodes.userId, user.id), lt(emailCodes.attempts, 5), gt(emailCodes.expiresAt, new Date())))
        .returning();
      if (!row) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Kodun vaxtı bitib və ya cəhdlər tükənib. Yeni kod istəyin.' });
      if (row.codeHash !== sha256(input.code)) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Kod yanlışdır' });
      await db.delete(emailCodes).where(eq(emailCodes.userId, user.id));
      // Açık platform: e-posta doğrulanınca hesap açılır, admin onayı yok.
      await db.update(users).set({ status: 'active' }).where(and(eq(users.id, user.id), eq(users.status, 'pending')));
      await createSession(ctx.res, user.id);
      return { ok: true };
    }),

  resendCode: publicProcedure.input(credentials).mutation(async ({ ctx, input }) => {
    const user = await checkPassword(ctx.req.ip, input.email, input.password);
    const row = await unverified(user.id);
    if (!row) return { ok: true };
    if (row.sentAt.getTime() > Date.now() - MINUTE) {
      throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'Yeni kod üçün bir dəqiqə gözləyin' });
    }
    countMail(input.email);
    const code = await issueCode(db, user.id);
    try {
      await sendCode(input.email, code);
    } catch (error) {
      console.error(error);
      throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: 'Məktub göndərilə bilmədi. Bir az sonra yenidən yoxlayın.' });
    }
    return { ok: true };
  }),

  login: publicProcedure
    .input(credentials)
    .mutation(async ({ ctx, input }) => {
      const user = await checkPassword(ctx.req.ip, input.email, input.password);
      if (await unverified(user.id)) {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'E-poçtunuz hələ təsdiqlənməyib' });
      }
      if (user.status !== 'active') throw new TRPCError({ code: 'FORBIDDEN', message: 'Hesabınız deaktiv edilib' });
      await destroySession(ctx.req, ctx.res);
      await createSession(ctx.res, user.id);
      return { ok: true };
    }),

  logout: sessionProcedure.mutation(async ({ ctx }) => {
    await destroySession(ctx.req, ctx.res);
    return { ok: true };
  }),

  changePassword: sessionProcedure
    .input(z.object({ current: z.string().max(200), next: newPassword }))
    .mutation(async ({ ctx, input }) => {
      const key = `password:${ctx.user.id}`;
      hit(key, 5, 15 * MINUTE);
      const [user] = await db.select().from(users).where(eq(users.id, ctx.user.id));
      if (!(await verifyPassword(input.current, user!.passwordHash))) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cari şifrə yanlışdır' });
      }
      clearHits(key);
      if (input.current === input.next) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Yeni şifrə köhnəsindən fərqli olmalıdır' });
      const passwordHash = await hashPassword(input.next);
      await db.update(users).set({ passwordHash, mustChangePassword: false }).where(eq(users.id, ctx.user.id));
      await db.delete(sessions).where(eq(sessions.userId, ctx.user.id));
      await createSession(ctx.res, ctx.user.id);
      return { ok: true };
    }),
});
