import { afterAll, beforeAll, expect, test } from 'vitest';
import { LIMITS } from '../src/shared/rules.ts';
import { client, db } from '../src/server/db/index.ts';
import { pages } from '../src/server/db/schema.ts';
import { code, login, makeClient, startServer } from './helpers.ts';

let server: Awaited<ReturnType<typeof startServer>>;
let admin: Awaited<ReturnType<typeof login>>;
let mentor: Awaited<ReturnType<typeof login>>;
let student: Awaited<ReturnType<typeof login>>;
let titled: number;
let mentioned: number;

beforeAll(async () => {
  server = await startServer();
  [admin, mentor, student] = await Promise.all([login(server.base, 'admin'), login(server.base, 'mentor'), login(server.base, 'student')]);
  // Test dosyaları aynı veritabanını paylaşır: diğerlerinin sayfaları sonuçlara karışmasın.
  await db.delete(pages);
  const add = async (title: string, content: string) => (await mentor.api.pages.create.mutate({ title, content, categoryId: null })).id;
  titled = await add('Sınaq Şlüzü', 'İSTİFADƏÇİ hüquqları və ağıllı kartlar. 100% örtük, fayl_adı.');
  mentioned = await add('Başqa mövzu', 'Burada sınaq şlüzü yalnız mətndə keçir.');
});
afterAll(async () => { server.close(); await client.end(); });

const search = async (q: string) => (await student.api.pages.search.query({ q })).map((p) => p.id);

test.each(['sinaq sluzu', 'SINAQ ŞLÜZÜ', 'şlü'])('başlık ve metinde bulur, başlık eşleşmesi önce: %s', async (q) => {
  expect(await search(q)).toEqual([titled, mentioned]);
});

test.each(['istifadeci', 'İstifadəçi', 'AGILLI kart', 'ağıllı hüquq', '100%', 'fayl_adi'])('Azerbaycan harfleri: %s', async (q) => {
  expect(await search(q)).toEqual([titled]);
});

test('LIKE jokerleri harf sayılır, boş sorgu sonuç vermez', async () => {
  expect(await search('%%%')).toEqual([]);
  expect(await search('s_naq')).toEqual([]);
  expect(await search('   ')).toEqual([]);
});

test('son değişiklikler en yeniden başlar ve yazarı gösterir', async () => {
  const { id } = await mentor.api.pages.create.mutate({ title: 'Jurnal', content: 'ilk', categoryId: null });
  await mentor.api.pages.update.mutate({ id, baseVersion: 1, title: 'Jurnal', categoryId: null, content: 'yeni' });
  const [latest] = await student.api.pages.recent.query();
  expect(latest).toMatchObject({ pageId: id, version: 2, authorName: mentor.user.name });
});

test('denetim kaydı ve kullanım göstergesi yalnız admine açık', async () => {
  const anonymous = makeClient(server.base).api;
  for (const call of [anonymous.pages.search.query({ q: 'a' }), anonymous.pages.recent.query(), anonymous.admin.audit.query()]) {
    expect(await code(call)).toBe('UNAUTHORIZED');
  }
  for (const by of [mentor, student]) {
    expect(await code(by.api.admin.audit.query())).toBe('FORBIDDEN');
    expect(await code(by.api.admin.usage.query())).toBe('FORBIDDEN');
  }
  const { id } = await mentor.api.pages.create.mutate({ title: 'Müvəqqəti', content: '', categoryId: null });
  await admin.api.pages.delete.mutate({ id });
  const [entry] = await admin.api.admin.audit.query();
  expect(entry).toMatchObject({ action: 'delete_page', actorName: admin.user.name, details: { title: 'Müvəqqəti' } });
  const usage = await admin.api.admin.usage.query();
  expect(usage.bytes).toBeGreaterThan(1_000_000);
  expect(usage.maxBytes).toBe(LIMITS.dbBytes);
  expect(usage.pages).toBeGreaterThan(0);
});
