import { TRPCError } from '@trpc/server';
import { and, asc, count, desc, eq, getTableColumns, lte, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { byteLength, fold, LIMITS } from '../../shared/rules.ts';
import { hit } from '../auth.ts';
import { audit, db, type Tx } from '../db/index.ts';
import { categories, feedbackKind, pageFeedback, pages, proposals, revisions, users } from '../db/schema.ts';
import { adminProcedure, mentorProcedure, protectedProcedure, publicProcedure, router } from '../trpc.ts';

// Postgres metinde NUL karakteri kabul etmez.
const noNul = (s: string) => !s.includes('\0');
export const pageFields = z.object({
  title: z.string().trim().min(2, 'Başlıq ən azı 2 simvol olmalıdır').max(150).refine(noNul),
  categoryId: z.int().positive().nullable(),
  content: z.string().refine((s) => byteLength(s) <= LIMITS.pageBytes, 'Səhifə 50 KB-dan böyükdür').refine(noNul),
});
type PageFields = z.infer<typeof pageFields>;

const byId = z.object({ id: z.int().positive() });
const notFound = () => new TRPCError({ code: 'NOT_FOUND', message: 'Səhifə tapılmadı' });
export const conflict = () =>
  new TRPCError({ code: 'CONFLICT', message: 'Səhifə siz redaktə edərkən dəyişdirilib' });

export async function checkCategory(tx: Tx | typeof db, categoryId: number | null) {
  if (categoryId === null) return;
  const [found] = await tx.select({ id: categories.id }).from(categories).where(eq(categories.id, categoryId));
  if (!found) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Kateqoriya tapılmadı' });
}

const searchText = (f: PageFields) => fold(`${f.title}\n${f.content}`);

async function saveRevision(tx: Tx, page: typeof pages.$inferSelect, authorId: number, approvedById: number | null) {
  const { id: pageId, version, title, categoryId, content } = page;
  await tx.insert(revisions).values({ pageId, version, title, categoryId, content, authorId, approvedById });
  await tx.delete(revisions).where(and(eq(revisions.pageId, pageId), lte(revisions.version, version - LIMITS.versionsPerPage)));
}

export async function createPage(tx: Tx, fields: PageFields, authorId: number, approvedById: number | null = null) {
  // Sayma ve ekleme tek sırada: aynı anda gelen istekler sınırı aşamasın.
  await tx.execute(sql`select pg_advisory_xact_lock(1)`);
  const [total] = await tx.select({ n: count() }).from(pages);
  if (total!.n >= LIMITS.pages) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: `Səhifə limiti dolub (${LIMITS.pages})` });
  }
  await checkCategory(tx, fields.categoryId);
  const [page] = await tx.insert(pages).values({ ...fields, searchText: searchText(fields), updatedBy: authorId }).returning();
  await saveRevision(tx, page!, authorId, approvedById);
  return page!;
}

/** Sayfa baseVersion'dan beri değiştiyse CONFLICT; önceki kayıt sessizce ezilmez. */
export async function updatePage(tx: Tx, id: number, baseVersion: number, fields: PageFields, authorId: number, approvedById: number | null = null) {
  await checkCategory(tx, fields.categoryId);
  const [page] = await tx
    .update(pages)
    .set({ ...fields, searchText: searchText(fields), version: sql`${pages.version} + 1`, updatedAt: new Date(), updatedBy: authorId })
    .where(and(eq(pages.id, id), eq(pages.version, baseVersion)))
    .returning();
  if (!page) {
    const [exists] = await tx.select({ id: pages.id }).from(pages).where(eq(pages.id, id));
    throw exists ? conflict() : notFound();
  }
  // Sayfa yeniden yazıldı: eski "köhnəlib" şikâyetleri karşılandı sayılır.
  await tx.delete(pageFeedback).where(and(eq(pageFeedback.pageId, id), eq(pageFeedback.kind, 'outdated')));
  await saveRevision(tx, page, authorId, approvedById);
  return page;
}

const { searchText: _, ...pageColumns } = getTableColumns(pages);

export const pagesRouter = router({
  // Okuma herkese açık; yazma ve sürüm geçmişi üyelere.
  list: publicProcedure.query(() =>
    db
      .select({ id: pages.id, title: pages.title, categoryId: pages.categoryId, updatedAt: pages.updatedAt })
      .from(pages)
      .orderBy(asc(pages.title)),
  ),

  get: publicProcedure.input(byId).query(async ({ input }) => {
    const [page] = await db
      .select({ ...pageColumns, updatedByName: users.name })
      .from(pages)
      .innerJoin(users, eq(users.id, pages.updatedBy))
      .where(eq(pages.id, input.id));
    if (!page) throw notFound();
    return page;
  }),

  // Alt metin eşleşmesi; pg_trgm indeksi LIKE sorgusunu hızlandırır. Her kelime geçmeli.
  search: publicProcedure
    .input(z.object({ q: z.string().max(100).refine(noNul), categoryId: z.int().positive().optional() }))
    .query(({ ctx, input }) => {
      // Hesapsız istekler sunucuyu yormasın.
      if (!ctx.user) hit(`search:${ctx.req.ip}`, 120, 60_000);
      const words = fold(input.q).split(/\s+/).filter(Boolean).slice(0, 8);
      if (words.length === 0) return [];
      const has = (column: SQL, word: string) => sql`${column} like ${`%${word.replace(/[\\%_]/g, '\\$&')}%`}`;
      const titleOnly = sql`split_part(${pages.searchText}, E'\n', 1)`;
      // Üst kategori seçilirse altındakiler de dahildir.
      const inCategory = input.categoryId
        ? sql`${pages.categoryId} in (select id from categories where id = ${input.categoryId} or parent_id = ${input.categoryId})`
        : undefined;
      return db
        .select({ id: pages.id, title: pages.title, categoryId: pages.categoryId })
        .from(pages)
        .where(and(...words.map((w) => has(sql`${pages.searchText}`, w)), inCategory))
        .orderBy(desc(and(...words.map((w) => has(titleOnly, w)))!), desc(pages.updatedAt))
        .limit(50);
    }),

  // Sayılar herkese açık; "mine" yalnız girişli kullanıcının oylarıdır.
  feedback: publicProcedure.input(byId).query(async ({ ctx, input }) => {
    const rows = await db
      .select({ kind: pageFeedback.kind, n: count() })
      .from(pageFeedback)
      .where(eq(pageFeedback.pageId, input.id))
      .groupBy(pageFeedback.kind);
    const mine = ctx.user
      ? await db.select({ kind: pageFeedback.kind }).from(pageFeedback).where(and(eq(pageFeedback.pageId, input.id), eq(pageFeedback.userId, ctx.user.id)))
      : [];
    return {
      useful: rows.find((r) => r.kind === 'useful')?.n ?? 0,
      outdated: rows.find((r) => r.kind === 'outdated')?.n ?? 0,
      mine: mine.map((m) => m.kind),
    };
  }),

  // Oy verir (on) ya da geri alır. Her üye sayfa ve tür başına bir oy.
  vote: protectedProcedure
    .input(byId.extend({ kind: z.enum(feedbackKind.enumValues), on: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const where = and(eq(pageFeedback.pageId, input.id), eq(pageFeedback.userId, ctx.user.id), eq(pageFeedback.kind, input.kind));
      if (!input.on) return void (await db.delete(pageFeedback).where(where));
      const [page] = await db.select({ id: pages.id }).from(pages).where(eq(pages.id, input.id));
      if (!page) throw notFound();
      await db.insert(pageFeedback).values({ pageId: input.id, userId: ctx.user.id, kind: input.kind }).onConflictDoNothing();
    }),

  // Mentor ve admin için: en çok "köhnəlib" alan sayfalar.
  outdated: mentorProcedure.query(() =>
    db
      .select({ id: pages.id, title: pages.title, categoryId: pages.categoryId, votes: count() })
      .from(pageFeedback)
      .innerJoin(pages, eq(pages.id, pageFeedback.pageId))
      .where(eq(pageFeedback.kind, 'outdated'))
      .groupBy(pages.id)
      .orderBy(desc(count()), asc(pages.title))
      .limit(100),
  ),

  recent: publicProcedure.query(() => {
    const approver = alias(users, 'approver');
    return db
      .select({
        pageId: revisions.pageId,
        version: revisions.version,
        title: revisions.title,
        createdAt: revisions.createdAt,
        authorName: users.name,
        approvedByName: approver.name,
      })
      .from(revisions)
      .innerJoin(users, eq(users.id, revisions.authorId))
      .leftJoin(approver, eq(approver.id, revisions.approvedById))
      .orderBy(desc(revisions.createdAt), desc(revisions.id))
      .limit(30);
  }),

  create: mentorProcedure.input(pageFields).mutation(({ ctx, input }) =>
    db.transaction(async (tx) => ({ id: (await createPage(tx, input, ctx.user.id)).id })),
  ),

  update: mentorProcedure
    .input(pageFields.extend({ id: z.int().positive(), baseVersion: z.int().positive() }))
    .mutation(({ ctx, input: { id, baseVersion, ...fields } }) =>
      db.transaction(async (tx) => ({ version: (await updatePage(tx, id, baseVersion, fields, ctx.user.id)).version })),
    ),

  history: protectedProcedure.input(byId).query(({ input }) => {
    const approver = alias(users, 'approver');
    return db
      .select({
        version: revisions.version,
        title: revisions.title,
        createdAt: revisions.createdAt,
        authorName: users.name,
        approvedByName: approver.name,
      })
      .from(revisions)
      .innerJoin(users, eq(users.id, revisions.authorId))
      .leftJoin(approver, eq(approver.id, revisions.approvedById))
      .where(eq(revisions.pageId, input.id))
      .orderBy(desc(revisions.version));
  }),

  revision: protectedProcedure.input(byId.extend({ version: z.int().positive() })).query(async ({ input }) => {
    const [current, previous] = await db
      .select({ version: revisions.version, title: revisions.title, content: revisions.content })
      .from(revisions)
      .where(and(eq(revisions.pageId, input.id), lte(revisions.version, input.version)))
      .orderBy(desc(revisions.version))
      .limit(2);
    if (current?.version !== input.version) throw new TRPCError({ code: 'NOT_FOUND', message: 'Versiya tapılmadı' });
    return { current, previous: previous ?? null };
  }),

  // Eski başlık ve metin yeni bir sürüm olarak yazılır; kategori değişmez.
  revert: mentorProcedure
    .input(byId.extend({ version: z.int().positive(), baseVersion: z.int().positive() }))
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        const [old] = await tx.select().from(revisions).where(and(eq(revisions.pageId, input.id), eq(revisions.version, input.version)));
        const [page] = await tx.select().from(pages).where(eq(pages.id, input.id));
        if (!old || !page) throw new TRPCError({ code: 'NOT_FOUND', message: 'Versiya tapılmadı' });
        const fields = { title: old.title, content: old.content, categoryId: page.categoryId };
        return { version: (await updatePage(tx, input.id, input.baseVersion, fields, ctx.user.id)).version };
      }),
    ),

  delete: adminProcedure.input(byId).mutation(({ ctx, input }) =>
    db.transaction(async (tx) => {
      // Bekleyen düzenleme önerileri sahipsiz kalmasın.
      await tx
        .update(proposals)
        .set({ status: 'rejected', reason: 'Səhifə silindi', reviewerId: ctx.user.id, resolvedAt: new Date() })
        .where(and(eq(proposals.pageId, input.id), eq(proposals.status, 'pending')));
      const [page] = await tx.delete(pages).where(eq(pages.id, input.id)).returning();
      if (!page) throw notFound();
      await audit(tx, ctx.user.id, 'delete_page', { pageId: page.id, title: page.title });
    }),
  ),
});
