import { TRPCError } from '@trpc/server';
import { and, asc, count, desc, eq, ne, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { LIMITS } from '../../shared/rules.ts';
import { audit, db, type Tx } from '../db/index.ts';
import { pages, proposals, revisions, users } from '../db/schema.ts';
import { mentorProcedure, protectedProcedure, router, studentProcedure } from '../trpc.ts';
import { checkCategory, conflict, createPage, pageFields, updatePage } from './pages.ts';

const id = z.int().positive();
const byId = z.object({ id });
const notFound = () => new TRPCError({ code: 'NOT_FOUND', message: 'Təklif tapılmadı' });

const listColumns = {
  id: proposals.id,
  title: proposals.title,
  pageId: proposals.pageId,
  baseVersion: proposals.baseVersion,
  status: proposals.status,
  reason: proposals.reason,
  createdAt: proposals.createdAt,
};

/** Bekleyen öneriyi sonuçlandırır; başkası önce davrandıysa NOT_FOUND. */
async function resolve(tx: Tx, proposalId: number, values: Partial<typeof proposals.$inferInsert>, authorId?: number) {
  const [proposal] = await tx
    .update(proposals)
    .set({ ...values, resolvedAt: new Date() })
    .where(and(eq(proposals.id, proposalId), eq(proposals.status, 'pending'), authorId ? eq(proposals.authorId, authorId) : undefined))
    .returning();
  if (!proposal) throw notFound();

  // Öğrenci başına yalnız son sonuçlananlar saklanır.
  const resolved = and(eq(proposals.authorId, proposal.authorId), ne(proposals.status, 'pending'));
  const keep = tx
    .select({ id: proposals.id })
    .from(proposals)
    .where(resolved)
    .orderBy(desc(proposals.resolvedAt), desc(proposals.id))
    .limit(LIMITS.resolvedPerStudent);
  await tx.delete(proposals).where(and(resolved, notInArray(proposals.id, keep)));
  return proposal;
}

export const proposalsRouter = router({
  create: studentProcedure
    .input(pageFields.extend({ pageId: id.nullable(), baseVersion: id.nullable() }))
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        // Aynı öğrencinin eşzamanlı istekleri sıraya girer: 5 sınırı aşılamaz.
        await tx.execute(sql`select pg_advisory_xact_lock(2, ${ctx.user.id})`);
        const [waiting] = await tx
          .select({ n: count() })
          .from(proposals)
          .where(and(eq(proposals.authorId, ctx.user.id), eq(proposals.status, 'pending')));
        if (waiting!.n >= LIMITS.pendingPerStudent) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: `Ən çoxu ${LIMITS.pendingPerStudent} gözləyən təklifiniz ola bilər` });
        }
        if (input.pageId !== null) {
          const [page] = await tx.select({ version: pages.version }).from(pages).where(eq(pages.id, input.pageId));
          if (!page) throw new TRPCError({ code: 'NOT_FOUND', message: 'Səhifə tapılmadı' });
          if (page.version !== input.baseVersion) throw conflict();
        }
        await checkCategory(tx, input.categoryId);
        const [created] = await tx
          .insert(proposals)
          .values({ ...input, baseVersion: input.pageId === null ? null : input.baseVersion, authorId: ctx.user.id })
          .returning({ id: proposals.id });
        return created!;
      }),
    ),

  mine: protectedProcedure.query(({ ctx }) =>
    db.select(listColumns).from(proposals).where(eq(proposals.authorId, ctx.user.id)).orderBy(desc(proposals.id)),
  ),

  pending: mentorProcedure.query(() =>
    db
      .select({ ...listColumns, authorName: users.name })
      .from(proposals)
      .innerJoin(users, eq(users.id, proposals.authorId))
      .where(eq(proposals.status, 'pending'))
      .orderBy(asc(proposals.id)),
  ),

  get: protectedProcedure.input(byId).query(async ({ ctx, input }) => {
    const [row] = await db
      .select({ proposal: proposals, authorName: users.name })
      .from(proposals)
      .innerJoin(users, eq(users.id, proposals.authorId))
      .where(eq(proposals.id, input.id));
    if (!row || (ctx.user.role === 'student' && row.proposal.authorId !== ctx.user.id)) throw notFound();
    const { proposal, authorName } = row;

    const [page] = proposal.pageId ? await db.select().from(pages).where(eq(pages.id, proposal.pageId)) : [];
    // Fark, önerinin dayandığı sürüme göre; o sürüm artık yoksa güncel metne göre.
    const [revision] = page && proposal.baseVersion
      ? await db.select().from(revisions).where(and(eq(revisions.pageId, page.id), eq(revisions.version, proposal.baseVersion)))
      : [];
    const source = revision ?? page;
    return {
      ...proposal,
      authorName,
      base: source ? { title: source.title, categoryId: source.categoryId, content: source.content } : null,
      stale: proposal.status === 'pending' && !!page && page.version !== proposal.baseVersion && proposal.baseVersion !== null,
    };
  }),

  withdraw: studentProcedure.input(byId).mutation(({ ctx, input }) =>
    db.transaction(async (tx) => { await resolve(tx, input.id, { status: 'withdrawn' }, ctx.user.id); }),
  ),

  approve: mentorProcedure.input(byId).mutation(({ ctx, input }) =>
    db.transaction(async (tx) => {
      // Sayfa yazımı başarısız olursa (çakışma, sınır) işlem geri alınır, öneri bekler kalır.
      const p = await resolve(tx, input.id, { status: 'approved', reviewerId: ctx.user.id });
      const fields = { title: p.title, categoryId: p.categoryId, content: p.content };
      const page = p.baseVersion === null
        ? await createPage(tx, fields, p.authorId, ctx.user.id)
        : await updatePage(tx, p.pageId!, p.baseVersion, fields, p.authorId, ctx.user.id);
      await tx.update(proposals).set({ pageId: page.id }).where(eq(proposals.id, p.id));
      await audit(tx, ctx.user.id, 'approve_proposal', { proposalId: p.id, pageId: page.id, title: p.title });
      return { pageId: page.id };
    }),
  ),

  reject: mentorProcedure
    .input(z.object({ id, reason: z.string().trim().min(3, 'Rədd səbəbini yazın').max(1000).refine((s) => !s.includes('\0')) }))
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        const p = await resolve(tx, input.id, { status: 'rejected', reason: input.reason, reviewerId: ctx.user.id });
        await audit(tx, ctx.user.id, 'reject_proposal', { proposalId: p.id, title: p.title });
      }),
    ),
});
