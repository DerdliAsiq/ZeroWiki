import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { passwordProblem } from '../../shared/rules.ts';
import { clearHits, createSession, destroySession, hashPassword, hit, undoHit, verifyPassword } from '../auth.ts';
import { db } from '../db/index.ts';
import { sessions, users } from '../db/schema.ts';
import { publicProcedure, router, sessionProcedure } from '../trpc.ts';

const MINUTE = 60_000;
const email = z.string().trim().toLowerCase().max(254).pipe(z.email('E-poçt ünvanı yanlışdır'));
const newPassword = z.string().superRefine((value, ctx) => {
  const problem = passwordProblem(value);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});

export const authRouter = router({
  me: publicProcedure.query(({ ctx }) => ctx.user),

  register: publicProcedure
    .input(z.object({ name: z.string().trim().min(2, 'Ad və soyadı yazın').max(100), email, password: newPassword }))
    .mutation(async ({ ctx, input }) => {
      // Aynı ağdan toplu kayıt yapılabilsin diye yüksek.
      hit(`register:${ctx.req.ip}`, 30, 60 * MINUTE);
      const passwordHash = await hashPassword(input.password);
      // E-posta kayıtlıysa sessizce geçilir: hesapların varlığı açığa çıkmasın.
      await db.insert(users).values({ name: input.name, email: input.email, passwordHash }).onConflictDoNothing();
      return { ok: true };
    }),

  login: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().max(254), password: z.string().max(200) }))
    .mutation(async ({ ctx, input }) => {
      const ipKey = `login-ip:${ctx.req.ip}`;
      const key = `login:${ctx.req.ip}:${input.email}`;
      hit(ipKey, 50, 15 * MINUTE);
      hit(key, 5, 15 * MINUTE);
      const [user] = await db.select().from(users).where(eq(users.email, input.email));
      const passwordOk = await verifyPassword(input.password, user?.passwordHash);
      if (!user || !passwordOk) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'E-poçt və ya şifrə yanlışdır' });
      clearHits(key);
      undoHit(ipKey);
      if (user.status !== 'active') {
        const message = user.status === 'pending' ? 'Hesabınız hələ admin tərəfindən təsdiqlənməyib' : 'Hesabınız deaktiv edilib';
        throw new TRPCError({ code: 'FORBIDDEN', message });
      }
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
