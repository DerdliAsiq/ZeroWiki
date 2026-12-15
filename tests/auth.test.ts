import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { client, db } from '../src/server/db/index.ts';
import { code, login, makeClient, makeUser, PASSWORD, startServer } from './helpers.ts';

const mail = vi.hoisted(() => ({ code: '' }));
vi.mock('../src/server/mail.ts', () => ({ sendCode: async (_to: string, value: string) => { mail.code = value; } }));

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { server = await startServer(); });
afterAll(async () => { server.close(); await client.end(); });

test('oturumsuz istek korumalı uçlara erişemez', async () => {
  const { api } = makeClient(server.base);
  expect(await api.auth.me.query()).toBeNull();
  expect(await code(api.users.list.query())).toBe('UNAUTHORIZED');
  expect(await code(api.auth.changePassword.mutate({ current: 'x', next: PASSWORD }))).toBe('UNAUTHORIZED');
});

test('kayıt olan hesap admin onaylayana kadar giriş yapamaz', async () => {
  const { api, jar } = makeClient(server.base);
  const email = 'yeni.telebe@test.local';
  await api.auth.register.mutate({ name: 'Yeni Tələbə', email, password: PASSWORD });
  await api.auth.verifyEmail.mutate({ email, password: PASSWORD, code: mail.code });
  expect(await code(api.auth.login.mutate({ email, password: PASSWORD }))).toBe('FORBIDDEN');
  expect(jar.cookie).toBe('');

  const admin = await login(server.base, 'admin');
  const pending = (await admin.api.users.list.query()).find((u) => u.email === email)!;
  expect(pending.status).toBe('pending');
  expect(pending).not.toHaveProperty('passwordHash');
  await admin.api.users.approve.mutate({ id: pending.id });

  await api.auth.login.mutate({ email: 'YENI.TELEBE@test.local', password: PASSWORD });
  expect((await api.auth.me.query())?.role).toBe('student');
  expect(jar.setCookie).toMatch(/HttpOnly/);
  expect(jar.setCookie).toMatch(/Secure/);
  expect(jar.setCookie).toMatch(/SameSite=Strict/);
});

test('aynı e-postayla ikinci kayıt mevcut hesabı değiştirmez', async () => {
  const user = await makeUser('mentor');
  const { api } = makeClient(server.base);
  await api.auth.register.mutate({ name: 'Başqası', email: user.email, password: 'Basqa-parol-12345' });
  expect(await code(api.auth.login.mutate({ email: user.email, password: 'Basqa-parol-12345' }))).toBe('UNAUTHORIZED');
  await api.auth.login.mutate({ email: user.email, password: PASSWORD });
  expect((await api.auth.me.query())?.role).toBe('mentor');
});

test('zayıf şifre reddedilir', async () => {
  const { api } = makeClient(server.base);
  for (const password of ['qisa1', 'yalnizherfleruzun', '123456789012345', 'ə1'.repeat(25)]) {
    expect(await code(api.auth.register.mutate({ name: 'Zəif', email: 'zeif@test.local', password }))).toBe('BAD_REQUEST');
  }
});

test('mentor ve öğrenci kullanıcı yönetemez', async () => {
  const target = await makeUser('student', 'pending');
  for (const role of ['mentor', 'student'] as const) {
    const { api } = await login(server.base, role);
    expect(await code(api.users.list.query())).toBe('FORBIDDEN');
    expect(await code(api.users.approve.mutate({ id: target.id }))).toBe('FORBIDDEN');
    expect(await code(api.users.setRole.mutate({ id: target.id, role: 'admin' }))).toBe('FORBIDDEN');
    expect(await code(api.users.resetPassword.mutate({ id: target.id }))).toBe('FORBIDDEN');
  }
});

test('çıkış yapılan oturumun çerezi bir daha çalışmaz', async () => {
  const { api, jar } = await login(server.base);
  const old = jar.cookie;
  await api.auth.logout.mutate();
  jar.cookie = old;
  expect(await api.auth.me.query()).toBeNull();
});

test('devre dışı bırakılan hesabın açık oturumu kapanır', async () => {
  const admin = await login(server.base, 'admin');
  const student = await login(server.base);
  await admin.api.users.setActive.mutate({ id: student.user.id, active: false });
  expect(await student.api.auth.me.query()).toBeNull();
  expect(await code(student.api.auth.login.mutate({ email: student.user.email, password: PASSWORD }))).toBe('FORBIDDEN');
});

test('admin kendi rolünü ve hesabını değiştiremez', async () => {
  const admin = await login(server.base, 'admin');
  expect(await code(admin.api.users.setRole.mutate({ id: admin.user.id, role: 'student' }))).toBe('BAD_REQUEST');
  expect(await code(admin.api.users.setActive.mutate({ id: admin.user.id, active: false }))).toBe('BAD_REQUEST');
});

test('geçici şifreyle giren kullanıcı şifresini değiştirmeden işlem yapamaz', async () => {
  const admin = await login(server.base, 'admin');
  const other = await login(server.base, 'admin');
  const { password } = await admin.api.users.resetPassword.mutate({ id: other.user.id });
  expect(await other.api.auth.me.query()).toBeNull();

  await other.api.auth.login.mutate({ email: other.user.email, password });
  expect(await code(other.api.users.list.query())).toBe('FORBIDDEN');
  await other.api.auth.changePassword.mutate({ current: password, next: 'Yeni-parol-2026' });
  expect(await code(other.api.users.list.query())).toBe('OK');
});

test('rol değişikliği ve onay denetim kaydına yazılır', async () => {
  const admin = await login(server.base, 'admin');
  const target = await makeUser('student', 'pending');
  await admin.api.users.approve.mutate({ id: target.id });
  await admin.api.users.setRole.mutate({ id: target.id, role: 'mentor' });
  const rows = await db.execute(sql`select action from audit_log where actor_id = ${admin.user.id} order by id`);
  expect(rows.map((r) => r.action)).toEqual(['approve_user', 'role_change']);
});

test('beş hatalı girişten sonra doğru şifre de reddedilir', async () => {
  const user = await makeUser();
  const { api } = makeClient(server.base);
  for (let i = 0; i < 5; i++) {
    expect(await code(api.auth.login.mutate({ email: user.email, password: 'yanlis-parol-1' }))).toBe('UNAUTHORIZED');
  }
  expect(await code(api.auth.login.mutate({ email: user.email, password: PASSWORD }))).toBe('TOO_MANY_REQUESTS');
});

test('paralel denemeler sınırı aşamaz', async () => {
  const user = await makeUser();
  const results = await Promise.all(
    Array.from({ length: 12 }, () => code(makeClient(server.base).api.auth.login.mutate({ email: user.email, password: 'yanlis-parol-1' }))),
  );
  expect(results.filter((r) => r === 'UNAUTHORIZED')).toHaveLength(5);
});

test('toplu istekle deneme sınırı atlatılamaz', async () => {
  const res = await fetch(`${server.base}/trpc/auth.login,auth.login?batch=1`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 0: { email: 'a@test.local', password: 'x' }, 1: { email: 'a@test.local', password: 'y' } }),
  });
  expect(res.status).toBe(400);
});

test('public şemasındaki her tabloda RLS açık, anon ve authenticated yetkisiz', async () => {
  const rows = await db.execute(sql`
    select c.relname, c.relrowsecurity as rls,
      bool_or(has_table_privilege(r.role, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) as open
    from pg_class c cross join (values ('anon'), ('authenticated')) r(role)
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    group by 1, 2`);
  expect(rows.length).toBe(8);
  for (const row of rows) expect(row).toMatchObject({ rls: true, open: false });
});
