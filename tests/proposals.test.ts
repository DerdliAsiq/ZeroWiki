import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, db } from '../src/server/db/index.ts';
import { proposals } from '../src/server/db/schema.ts';
import { code, login, startServer } from './helpers.ts';

let server: Awaited<ReturnType<typeof startServer>>;
let admin: Awaited<ReturnType<typeof login>>;
let mentor: Awaited<ReturnType<typeof login>>;
let other: Awaited<ReturnType<typeof login>>;

beforeAll(async () => {
  server = await startServer();
  [admin, mentor, other] = await Promise.all([login(server.base, 'admin'), login(server.base, 'mentor'), login(server.base, 'student')]);
});
afterAll(async () => { server.close(); await client.end(); });

const fields = (content = 'mətn', title = 'Kriptoqrafiya') => ({ title, categoryId: null, content });
const newPage = async (content?: string) => (await mentor.api.pages.create.mutate(fields(content))).id;
const propose = (by: typeof other, pageId: number | null, content: string, baseVersion: number | null = pageId ? 1 : null) =>
  by.api.proposals.create.mutate({ ...fields(content), pageId, baseVersion });

test('öğrenci önerisi onaya kadar yayımlanmaz; onayda yazar öğrenci kalır', async () => {
  const student = await login(server.base);
  const pageId = await newPage('köhnə');
  const { id } = await propose(student, pageId, 'təzə');
  expect((await student.api.pages.get.query({ id: pageId })).content).toBe('köhnə');

  expect((await mentor.api.proposals.pending.query()).map((p) => p.id)).toContain(id);
  const view = await mentor.api.proposals.get.query({ id });
  expect([view.base?.content, view.content, view.stale]).toEqual(['köhnə', 'təzə', false]);

  await mentor.api.proposals.approve.mutate({ id });
  const page = await student.api.pages.get.query({ id: pageId });
  expect([page.content, page.version]).toEqual(['təzə', 2]);
  const [latest] = await student.api.pages.history.query({ id: pageId });
  expect([latest!.authorName, latest!.approvedByName]).toEqual([student.user.name, mentor.user.name]);
  expect((await student.api.proposals.mine.query())[0]!.status).toBe('approved');
  expect(await code(mentor.api.proposals.approve.mutate({ id }))).toBe('NOT_FOUND');
});

test('yeni sayfa önerisi onaylanınca sayfa oluşur', async () => {
  const student = await login(server.base);
  const { id } = await propose(student, null, 'yeni səhifə');
  const { pageId } = await mentor.api.proposals.approve.mutate({ id });
  expect((await student.api.pages.get.query({ id: pageId })).content).toBe('yeni səhifə');
});

test('ret gerekçe ister; öğrenci gerekçeyi görür; onay ve ret denetim kaydında', async () => {
  const student = await login(server.base);
  const { id } = await propose(student, null, 'x');
  expect(await code(mentor.api.proposals.reject.mutate({ id, reason: '  ' }))).toBe('BAD_REQUEST');
  await mentor.api.proposals.reject.mutate({ id, reason: 'Mənbə yoxdur' });
  expect(await student.api.proposals.get.query({ id })).toMatchObject({ status: 'rejected', reason: 'Mənbə yoxdur' });
  const rows = await db.execute(sql`select action from audit_log where details->>'proposalId' = ${String(id)}`);
  expect(rows.map((r) => r.action)).toEqual(['reject_proposal']);
});

test('yetkiler: öğrenci onaylayamaz, başkasının önerisini göremez ve geri çekemez', async () => {
  const student = await login(server.base);
  const pageId = await newPage();
  const { id } = await propose(student, pageId, 'y');
  expect(await code(student.api.proposals.approve.mutate({ id }))).toBe('FORBIDDEN');
  expect(await code(student.api.proposals.reject.mutate({ id, reason: 'səbəb' }))).toBe('FORBIDDEN');
  expect(await code(student.api.proposals.pending.query())).toBe('FORBIDDEN');
  expect(await code(student.api.pages.revert.mutate({ id: pageId, version: 1, baseVersion: 1 }))).toBe('FORBIDDEN');
  expect(await code(other.api.proposals.get.query({ id }))).toBe('NOT_FOUND');
  expect(await code(other.api.proposals.withdraw.mutate({ id }))).toBe('NOT_FOUND');
  expect(await other.api.proposals.mine.query()).toEqual([]);
  expect(await code(propose(mentor, pageId, 'z'))).toBe('FORBIDDEN');
});

test('öğrenci başına 5 bekleyen öneri; paralel istek aşamaz; geri çekince yer açılır', async () => {
  const student = await login(server.base);
  const results = await Promise.all(Array.from({ length: 9 }, () => code(propose(student, null, 'p'))));
  expect(results.filter((r) => r === 'OK')).toHaveLength(5);
  const [first] = await student.api.proposals.mine.query();
  await student.api.proposals.withdraw.mutate({ id: first!.id });
  expect(await code(propose(student, null, 'p'))).toBe('OK');
});

test('aynı anda iki düzenleme: biri kaydedilir, diğeri uyarılır', async () => {
  const pageId = await newPage('ilk');
  const save = (content: string) => mentor.api.pages.update.mutate({ ...fields(content), id: pageId, baseVersion: 1 });
  const results = await Promise.all([code(save('bir')), code(save('iki'))]);
  expect([...results].sort()).toEqual(['CONFLICT', 'OK']);
  expect((await mentor.api.pages.get.query({ id: pageId })).content).toBe(results[0] === 'OK' ? 'bir' : 'iki');
});

test('eskimiş sürüme öneri gönderilemez ve eskimiş öneri onaylanamaz', async () => {
  const student = await login(server.base);
  const pageId = await newPage('a');
  const { id } = await propose(student, pageId, 'öğrenci');
  await mentor.api.pages.update.mutate({ ...fields('mentor'), id: pageId, baseVersion: 1 });
  expect(await code(propose(student, pageId, 'gec', 1))).toBe('CONFLICT');
  expect((await mentor.api.proposals.get.query({ id })).stale).toBe(true);
  expect(await code(mentor.api.proposals.approve.mutate({ id }))).toBe('CONFLICT');
  expect((await mentor.api.proposals.get.query({ id })).status).toBe('pending');
  expect((await mentor.api.pages.get.query({ id: pageId })).content).toBe('mentor');
});

test('son 20 sürüm tutulur; eski sürüme dönüş yeni sürüm yaratır', async () => {
  const pageId = await newPage('v1');
  for (let v = 1; v < 23; v++) await mentor.api.pages.update.mutate({ ...fields(`v${v + 1}`), id: pageId, baseVersion: v });
  const history = await mentor.api.pages.history.query({ id: pageId });
  expect(history.map((r) => r.version)).toEqual(Array.from({ length: 20 }, (_, i) => 23 - i));

  expect(await code(mentor.api.pages.revert.mutate({ id: pageId, version: 10, baseVersion: 22 }))).toBe('CONFLICT');
  await mentor.api.pages.revert.mutate({ id: pageId, version: 10, baseVersion: 23 });
  const page = await mentor.api.pages.get.query({ id: pageId });
  expect([page.content, page.version]).toEqual(['v10', 24]);
  const revision = await mentor.api.pages.revision.query({ id: pageId, version: 24 });
  expect([revision.previous?.content, revision.current.content]).toEqual(['v23', 'v10']);
});

test('silinen sayfanın bekleyen önerisi reddedilmiş olur', async () => {
  const student = await login(server.base);
  const pageId = await newPage();
  const { id } = await propose(student, pageId, 's');
  await admin.api.pages.delete.mutate({ id: pageId });
  expect(await student.api.proposals.get.query({ id })).toMatchObject({ status: 'rejected', reason: 'Səhifə silindi' });
});

test('öğrenci başına son 20 sonuçlanmış öneri saklanır', async () => {
  const student = await login(server.base);
  await db.insert(proposals).values(Array.from({ length: 25 }, () => (
    { authorId: student.user.id, title: 'köhnə', content: '', status: 'rejected' as const, resolvedAt: new Date(2020, 0, 1) }
  )));
  const { id } = await propose(student, null, 'son');
  await student.api.proposals.withdraw.mutate({ id });
  const mine = await student.api.proposals.mine.query();
  expect(mine).toHaveLength(20);
  expect(mine[0]!.id).toBe(id);
});
