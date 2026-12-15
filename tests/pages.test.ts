import { eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, db } from '../src/server/db/index.ts';
import { pages } from '../src/server/db/schema.ts';
import { code, login, makeClient, startServer } from './helpers.ts';

let server: Awaited<ReturnType<typeof startServer>>;
let admin: Awaited<ReturnType<typeof login>>;
let mentor: Awaited<ReturnType<typeof login>>;
let student: Awaited<ReturnType<typeof login>>;

beforeAll(async () => {
  server = await startServer();
  [admin, mentor, student] = await Promise.all([login(server.base, 'admin'), login(server.base, 'mentor'), login(server.base, 'student')]);
});
afterAll(async () => { server.close(); await client.end(); });

const page = (over: { title?: string; content?: string; categoryId?: number | null } = {}) =>
  ({ title: 'Şəbəkə təhlükəsizliyi', categoryId: null, content: '# Giriş', ...over });

test('hesapsız ziyaretçi okur ve arar; yazamaz, geçmişi göremez', async () => {
  const { id } = await mentor.api.pages.create.mutate(page({ title: 'Açıq səhifə' }));
  const { api } = makeClient(server.base);
  expect((await api.pages.list.query()).map((p) => p.id)).toContain(id);
  expect((await api.pages.get.query({ id })).updatedByName).toBe(mentor.user.name);
  expect((await api.pages.search.query({ q: 'aciq' })).map((p) => p.id)).toContain(id);
  expect((await api.pages.recent.query())[0]!.authorName).toBe(mentor.user.name);
  expect(await code(api.categories.list.query())).toBe('OK');

  for (const closed of [
    () => api.pages.history.query({ id }),
    () => api.pages.revision.query({ id, version: 1 }),
    () => api.pages.create.mutate(page()),
    () => api.pages.update.mutate({ ...page(), id, baseVersion: 1 }),
    () => api.pages.revert.mutate({ id, version: 1, baseVersion: 1 }),
    () => api.pages.delete.mutate({ id }),
    () => api.categories.create.mutate({ name: 'Yad', parentId: null }),
    () => api.proposals.create.mutate({ ...page(), pageId: null, baseVersion: null }),
    () => api.proposals.mine.query(),
    () => api.users.list.query(),
    () => api.admin.audit.query(),
  ]) {
    expect(await code(closed())).toBe('UNAUTHORIZED');
  }
});

test('hesapsız arama IP başına sınırlı, üyeye sınır yok', async () => {
  const { api } = makeClient(server.base);
  let limited = 0;
  for (let i = 0; i < 125; i++) if ((await code(api.pages.search.query({ q: 'x' }))) === 'TOO_MANY_REQUESTS') limited++;
  expect(limited).toBeGreaterThanOrEqual(5);
  expect(await code(student.api.pages.search.query({ q: 'x' }))).toBe('OK');
});

test('öğrenci sayfa ve kategori yazamaz, silemez', async () => {
  const { id } = await mentor.api.pages.create.mutate(page());
  const { api } = student;
  expect(await code(api.pages.create.mutate(page()))).toBe('FORBIDDEN');
  expect(await code(api.pages.update.mutate({ ...page(), id, baseVersion: 1 }))).toBe('FORBIDDEN');
  expect(await code(api.pages.delete.mutate({ id }))).toBe('FORBIDDEN');
  expect(await code(api.categories.create.mutate({ name: 'Kripto', parentId: null }))).toBe('FORBIDDEN');
  expect((await api.pages.get.query({ id })).content).toBe('# Giriş');
});

test('sayfayı yalnız admin siler ve silme denetim kaydında kalır', async () => {
  const { id } = await mentor.api.pages.create.mutate(page({ title: 'Silinəcək' }));
  expect(await code(mentor.api.pages.delete.mutate({ id }))).toBe('FORBIDDEN');
  await admin.api.pages.delete.mutate({ id });
  expect(await code(student.api.pages.get.query({ id }))).toBe('NOT_FOUND');
  const rows = await db.execute(sql`select action, details->>'title' as title from audit_log where actor_id = ${admin.user.id}`);
  expect(rows).toContainEqual({ action: 'delete_page', title: 'Silinəcək' });
});

test('50 KB sınırı bayt olarak uygulanır', async () => {
  const limit = 'ə'.repeat(25 * 1024); // UTF-8'de tam 51200 bayt
  const { id } = await mentor.api.pages.create.mutate(page({ content: limit }));
  expect(await code(mentor.api.pages.create.mutate(page({ content: `${limit}a` })))).toBe('BAD_REQUEST');
  expect(await code(mentor.api.pages.update.mutate({ ...page({ content: `${limit}a` }), id, baseVersion: 1 }))).toBe('BAD_REQUEST');
  expect(await code(mentor.api.pages.create.mutate(page({ content: 'x'.repeat(400_000) })))).not.toBe('OK');
});

test('500 sayfa sınırı aynı anda gelen isteklerle de aşılamaz', async () => {
  const count = await db.$count(pages);
  await db.insert(pages).values(
    Array.from({ length: 499 - count }, () => ({ title: 'dolgu', content: '', searchText: '', updatedBy: mentor.user.id })),
  );
  const results = await Promise.all(Array.from({ length: 5 }, () => code(mentor.api.pages.create.mutate(page()))));
  expect(results.filter((r) => r === 'OK')).toHaveLength(1);
  expect(await db.$count(pages)).toBe(500);
  await db.delete(pages).where(like(pages.title, 'dolgu'));
});

test('kategoriler en çok iki seviye; dolu kategori silinemez', async () => {
  const top = await mentor.api.categories.create.mutate({ name: 'Veb', parentId: null });
  const sub = await mentor.api.categories.create.mutate({ name: 'XSS', parentId: top.id });
  expect(await code(mentor.api.categories.create.mutate({ name: 'Üçüncü', parentId: sub.id }))).toBe('BAD_REQUEST');
  expect(await code(mentor.api.categories.create.mutate({ name: 'XSS', parentId: top.id }))).toBe('BAD_REQUEST');
  expect(await code(mentor.api.categories.delete.mutate({ id: top.id }))).toBe('BAD_REQUEST');

  const { id } = await mentor.api.pages.create.mutate(page({ categoryId: sub.id }));
  expect(await code(mentor.api.categories.delete.mutate({ id: sub.id }))).toBe('BAD_REQUEST');
  await admin.api.pages.delete.mutate({ id });
  await mentor.api.categories.delete.mutate({ id: sub.id });
  await mentor.api.categories.delete.mutate({ id: top.id });
});

test('olmayan kategoriye sayfa yazılamaz', async () => {
  expect(await code(mentor.api.pages.create.mutate(page({ categoryId: 999_999 })))).toBe('BAD_REQUEST');
});

test('arama metni Azerbaycan harflerinden arındırılmış saklanır', async () => {
  const { id } = await mentor.api.pages.create.mutate(page({ title: 'İSTİFADƏÇİ Şəbəkəsi', content: 'Ağıllı ÖRÜŞ' }));
  const [row] = await db.select({ text: pages.searchText }).from(pages).where(eq(pages.id, id));
  expect(row!.text).toBe('istifadeci sebekesi\nagilli orus');
});
