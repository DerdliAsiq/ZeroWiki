import { authRouter } from './routers/auth.ts';
import { categoriesRouter } from './routers/categories.ts';
import { pagesRouter } from './routers/pages.ts';
import { usersRouter } from './routers/users.ts';
import { router } from './trpc.ts';

export const appRouter = router({
  auth: authRouter,
  categories: categoriesRouter,
  pages: pagesRouter,
  users: usersRouter,
});

export type AppRouter = typeof appRouter;
