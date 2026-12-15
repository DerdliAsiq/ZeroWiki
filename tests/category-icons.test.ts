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

const find = async (id: number) => (await makeClient(server.base).api.categories.list.query()).find((c) => c.id === id);

test('kategori simgesi: listeden seçilir, değiştirilir, boşaltılır; liste dışı reddedilir', async () => {
  const name = `Simge ${Date.now()}`;
  const created = await mentor.api.categories.create.mutate({ name, parentId: null, icon: 'shield-check' });
  expect((await find(created.id))?.icon).toBe('shield-check');

  await mentor.api.categories.update.mutate({ id: created.id, name, icon: '🛡️' });
  expect((await find(created.id))?.icon).toBe('🛡️');

  await mentor.api.categories.update.mutate({ id: created.id, name, icon: null });
  expect((await find(created.id))?.icon).toBeNull();

  for (const icon of ['rastgele', '<script>', '😀', '']) {
    expect(await code(mentor.api.categories.update.mutate({ id: created.id, name, icon }))).toBe('BAD_REQUEST');
  }
  // Simge verilmezse otomatik (null).
  const plain = await mentor.api.categories.create.mutate({ name: `${name} b`, parentId: null });
  expect(plain.icon).toBeNull();
});

test('öğrenci simge değiştiremez', async () => {
  const created = await mentor.api.categories.create.mutate({ name: `Yetki ${Date.now()}`, parentId: null });
  expect(await code(student.api.categories.update.mutate({ id: created.id, name: 'Yeni ad', icon: 'bug' }))).toBe('FORBIDDEN');
});
