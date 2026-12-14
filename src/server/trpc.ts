import { initTRPC, TRPCError } from '@trpc/server';
import type { CreateExpressContextOptions } from '@trpc/server/adapters/express';
import { z, ZodError } from 'zod';
import { sessionUser } from './auth.ts';

z.config(z.locales.az());

export async function createContext({ req, res }: CreateExpressContextOptions) {
  return { req, res, user: await sessionUser(req) };
}

const t = initTRPC.context<Awaited<ReturnType<typeof createContext>>>().create({
  isDev: false, // yanıtta yığın izi olmasın
  errorFormatter({ shape, error }) {
    let { message } = shape;
    if (error.cause instanceof ZodError) message = error.cause.issues[0]?.message ?? 'Yanlış məlumat';
    else if (error.code === 'INTERNAL_SERVER_ERROR') {
      console.error(error.cause ?? error);
      message = 'Daxili xəta baş verdi';
    }
    return { ...shape, message };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const sessionProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sessiyanız bitib. Yazdığınız itməsin deyə yeni vərəqdə daxil olub yenidən cəhd edin.' });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

export const protectedProcedure = sessionProcedure.use(({ ctx, next }) => {
  if (ctx.user.mustChangePassword) throw new TRPCError({ code: 'FORBIDDEN', message: 'Əvvəlcə şifrənizi dəyişin' });
  return next();
});

const withRole = (...roles: ('admin' | 'mentor' | 'student')[]) =>
  protectedProcedure.use(({ ctx, next }) => {
    if (!roles.includes(ctx.user.role)) throw new TRPCError({ code: 'FORBIDDEN', message: 'Buna icazəniz yoxdur' });
    return next();
  });

export const studentProcedure = withRole('student');
export const mentorProcedure = withRole('mentor', 'admin');
export const adminProcedure = withRole('admin');
