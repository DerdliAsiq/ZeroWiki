import { adminRouter } from './routers/admin.ts';
import { authRouter } from './routers/auth.ts';
import { categoriesRouter } from './routers/categories.ts';
import { pagesRouter } from './routers/pages.ts';
import { proposalsRouter } from './routers/proposals.ts';
import { usersRouter } from './routers/users.ts';
import { router } from './trpc.ts';

export const appRouter = router({
  admin: adminRouter,
  auth: authRouter,
  categories: categoriesRouter,
  pages: pagesRouter,
  proposals: proposalsRouter,
  users: usersRouter,
});

export type AppRouter = typeof appRouter;
