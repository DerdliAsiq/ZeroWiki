import { TRPCError } from '@trpc/server';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { isCategoryIcon } from '../../shared/icons.ts';
import { audit, db } from '../db/index.ts';
import { categories, pages } from '../db/schema.ts';
import { mentorProcedure, publicProcedure, router } from '../trpc.ts';

const id = z.int().positive();
const name = z.string().trim().min(2, 'Ad ən azı 2 simvol olmalıdır').max(60).refine((s) => !s.includes('\0'));
const icon = z.string().refine(isCategoryIcon, 'Yanlış simge').nullable();
const bad = (message: string) => new TRPCError({ code: 'BAD_REQUEST', message });

async function checkUnique(value: string, parentId: number | null, exceptId = 0) {
  const sameParent = parentId === null ? isNull(categories.parentId) : eq(categories.parentId, parentId);
  const [found] = await db.select().from(categories).where(and(eq(categories.name, value), sameParent, ne(categories.id, exceptId)));
  if (found) throw bad('Bu adda kateqoriya artıq var');
}

export const categoriesRouter = router({
  list: publicProcedure.query(() => db.select().from(categories).orderBy(asc(categories.name))),

  create: mentorProcedure.input(z.object({ name, parentId: id.nullable(), icon: icon.default(null) })).mutation(async ({ input }) => {
    if (input.parentId !== null) {
      const [parent] = await db.select().from(categories).where(eq(categories.id, input.parentId));
      if (!parent || parent.parentId !== null) throw bad('Kateqoriyalar ən çoxu 2 səviyyəli ola bilər');
    }
    await checkUnique(input.name, input.parentId);
    const [created] = await db.insert(categories).values(input).returning();
    return created!;
  }),

  update: mentorProcedure.input(z.object({ id, name, icon })).mutation(async ({ input }) => {
    const [category] = await db.select().from(categories).where(eq(categories.id, input.id));
    if (!category) throw bad('Kateqoriya tapılmadı');
    await checkUnique(input.name, category.parentId, category.id);
    await db.update(categories).set({ name: input.name, icon: input.icon }).where(eq(categories.id, input.id));
  }),

  delete: mentorProcedure.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    const [child] = await db.select({ id: categories.id }).from(categories).where(eq(categories.parentId, input.id)).limit(1);
    const [page] = await db.select({ id: pages.id }).from(pages).where(eq(pages.categoryId, input.id)).limit(1);
    if (child || page) throw bad('Boş olmayan kateqoriya silinə bilməz');
    const [deleted] = await db.delete(categories).where(eq(categories.id, input.id)).returning();
    if (!deleted) throw bad('Kateqoriya tapılmadı');
    await audit(db, ctx.user.id, 'delete_category', { name: deleted.name });
  }),
});
