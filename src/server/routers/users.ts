import { TRPCError } from '@trpc/server';
import { and, asc, eq, isNull, ne, notExists, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { hashPassword } from '../auth.ts';
import { audit, db } from '../db/index.ts';
import { emailCodes, role, sessions, users } from '../db/schema.ts';
import { adminProcedure, router } from '../trpc.ts';

const byId = z.object({ id: z.int().positive() });

const notFound = () => new TRPCError({ code: 'NOT_FOUND', message: 'İstifadəçi tapılmadı' });
// Kendi hesabı değiştirilemez: böylece sistemde her zaman en az bir admin kalır.
function notSelf(id: number, adminId: number) {
  if (id === adminId) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Öz hesabınızda bunu edə bilməzsiniz' });
}

export const usersRouter = router({
  // E-postası doğrulanmamış başvurular admine gösterilmez ve onaylanamaz.
  list: adminProcedure.query(() =>
    db
      .select({ id: users.id, name: users.name, email: users.email, role: users.role, status: users.status, createdAt: users.createdAt })
      .from(users)
      .leftJoin(emailCodes, eq(emailCodes.userId, users.id))
      .where(isNull(emailCodes.userId))
      .orderBy(sql`${users.status} <> 'pending'`, asc(users.name)),
  ),

  approve: adminProcedure.input(byId).mutation(async ({ ctx, input }) => {
    const [user] = await db
      .update(users)
      .set({ status: 'active' })
      .where(and(
        eq(users.id, input.id),
        eq(users.status, 'pending'),
        notExists(db.select().from(emailCodes).where(eq(emailCodes.userId, users.id))),
      ))
      .returning();
    if (!user) throw notFound();
    await audit(db, ctx.user.id, 'approve_user', { userId: user.id, email: user.email });
  }),

  reject: adminProcedure.input(byId).mutation(async ({ ctx, input }) => {
    const [user] = await db.delete(users).where(and(eq(users.id, input.id), eq(users.status, 'pending'))).returning();
    if (!user) throw notFound();
    await audit(db, ctx.user.id, 'reject_user', { email: user.email });
  }),

  setRole: adminProcedure.input(byId.extend({ role: z.enum(role.enumValues) })).mutation(async ({ ctx, input }) => {
    notSelf(input.id, ctx.user.id);
    const [before] = await db.select().from(users).where(eq(users.id, input.id));
    if (!before) throw notFound();
    await db.update(users).set({ role: input.role }).where(eq(users.id, input.id));
    await audit(db, ctx.user.id, 'role_change', { userId: before.id, email: before.email, from: before.role, to: input.role });
  }),

  setActive: adminProcedure.input(byId.extend({ active: z.boolean() })).mutation(async ({ ctx, input }) => {
    notSelf(input.id, ctx.user.id);
    const [user] = await db
      .update(users)
      .set({ status: input.active ? 'active' : 'disabled' })
      .where(and(eq(users.id, input.id), ne(users.status, 'pending')))
      .returning();
    if (!user) throw notFound();
    if (!input.active) await db.delete(sessions).where(eq(sessions.userId, user.id));
    await audit(db, ctx.user.id, input.active ? 'enable_user' : 'disable_user', { userId: user.id, email: user.email });
  }),

  resetPassword: adminProcedure.input(byId).mutation(async ({ ctx, input }) => {
    notSelf(input.id, ctx.user.id);
    const password = randomBytes(12).toString('base64url');
    const passwordHash = await hashPassword(password);
    const [user] = await db.update(users).set({ passwordHash, mustChangePassword: true }).where(eq(users.id, input.id)).returning();
    if (!user) throw notFound();
    await db.delete(sessions).where(eq(sessions.userId, user.id));
    await audit(db, ctx.user.id, 'reset_password', { userId: user.id, email: user.email });
    return { password };
  }),
});
