import { afterAll, beforeAll, expect, test } from 'vitest';
import { client } from '../src/server/db/index.ts';
import { code, login, makeClient, startServer } from './helpers.ts';

let server: Awaited<ReturnType<typeof startServer>>;
let mentor: Awaited<ReturnType<typeof login>>;
let student: Awaited<ReturnType<typeof login>>;

beforeAll(async () => {
  server = await startServer();
  [mentor, student] = await Promise.all([login(server.base, 'mentor'), login(server.base, 'student')]);
});
afterAll(async () => { server.close(); await client.end(); });

const page = (over: { title?: string; categoryId?: number | null } = {}) => ({ title: 'Rəy səhifəsi', categoryId: null, content: '# Giriş', ...over });

test('/api/health: veritabanı ayakta ise 200', async () => {
  const res = await fetch(`${server.base}/api/health`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok' });
});

test('oy: yalnız üye verir, tür başına tek, geri alınır; sayılar herkese açık', async () => {
  const { id } = await mentor.api.pages.create.mutate(page());
  const guest = makeClient(server.base).api;
  expect(await code(guest.pages.vote.mutate({ id, kind: 'useful', on: true }))).toBe('UNAUTHORIZED');

  await student.api.pages.vote.mutate({ id, kind: 'useful', on: true });
  await student.api.pages.vote.mutate({ id, kind: 'useful', on: true }); // ikinci oy sayılmaz
  expect(await guest.pages.feedback.query({ id })).toEqual({ useful: 1, outdated: 0, mine: [] });
  expect((await student.api.pages.feedback.query({ id })).mine).toEqual(['useful']);

  await student.api.pages.vote.mutate({ id, kind: 'useful', on: false });
  expect((await guest.pages.feedback.query({ id })).useful).toBe(0);
  expect(await code(student.api.pages.vote.mutate({ id: 999_999, kind: 'useful', on: true }))).toBe('NOT_FOUND');
});

test('köhnə liste: mentor görür, öğrenci göremez; sayfa yeniden yazılınca düşer', async () => {
  const { id } = await mentor.api.pages.create.mutate(page({ title: 'Köhnə olan' }));
  await student.api.pages.vote.mutate({ id, kind: 'outdated', on: true });
  expect((await mentor.api.pages.outdated.query()).find((p) => p.id === id)?.votes).toBe(1);
  expect(await code(student.api.pages.outdated.query())).toBe('FORBIDDEN');

  await mentor.api.pages.update.mutate({ ...page({ title: 'Köhnə olan' }), id, baseVersion: 1, content: 'Yeni mətn' });
  expect((await mentor.api.pages.outdated.query()).some((p) => p.id === id)).toBe(false);
});

test('arama: kategori filtresi alt kategorileri de kapsar', async () => {
  const top = await mentor.api.categories.create.mutate({ name: `Üst ${Date.now()}`, parentId: null });
  const sub = await mentor.api.categories.create.mutate({ name: 'Alt', parentId: top.id });
  const other = await mentor.api.categories.create.mutate({ name: `Başqa ${Date.now()}`, parentId: null });
  const inSub = await mentor.api.pages.create.mutate(page({ title: 'Filtr sınağı alt', categoryId: sub.id }));
  const inOther = await mentor.api.pages.create.mutate(page({ title: 'Filtr sınağı başqa', categoryId: other.id }));

  const ids = async (categoryId?: number) => (await mentor.api.pages.search.query({ q: 'filtr sinagi', categoryId })).map((p) => p.id);
  expect(await ids()).toEqual(expect.arrayContaining([inSub.id, inOther.id]));
  const filtered = await ids(top.id);
  expect(filtered).toContain(inSub.id);
  expect(filtered).not.toContain(inOther.id);
});
