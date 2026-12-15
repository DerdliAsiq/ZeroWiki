import { eq, sql } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { client, db } from '../src/server/db/index.ts';
import { emailCodes, users } from '../src/server/db/schema.ts';
import { code, login, makeClient, makeUser, PASSWORD, startServer } from './helpers.ts';

const sent = vi.hoisted(() => [] as { to: string; code: string }[]);
vi.mock('../src/server/mail.ts', () => ({ sendCode: async (to: string, value: string) => { sent.push({ to, code: value }); } }));

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { server = await startServer(); });
beforeEach(() => { sent.length = 0; });
afterAll(async () => { server.close(); await client.end(); });

let counter = 0;
async function register(password = PASSWORD, email = `kod${++counter}@test.local`) {
  const { api } = makeClient(server.base);
  await api.auth.register.mutate({ name: 'Kod Testi', email, password });
  return { api, email, password };
}
const lastCode = () => sent.at(-1)!.code;
const wrong = (value: string) => (value === '000000' ? '111111' : '000000');
const userOf = async (email: string) => (await db.select().from(users).where(eq(users.email, email)))[0]!;
const patchCode = async (email: string, values: Partial<typeof emailCodes.$inferInsert>) =>
  db.update(emailCodes).set(values).where(eq(emailCodes.userId, (await userOf(email)).id));

test('kod doğrulanmadan giriş olmaz; doğrulayınca hesap onaysız açılır', async () => {
  const { api, email, password } = await register();
  expect(sent).toEqual([{ to: email, code: expect.stringMatching(/^\d{6}$/) }]);
  expect(await code(api.auth.login.mutate({ email, password }))).toBe('PRECONDITION_FAILED');

  const admin = await login(server.base, 'admin');
  const { id } = await userOf(email);
  expect((await admin.api.users.list.query()).map((u) => u.id)).not.toContain(id);

  expect(await code(api.auth.verifyEmail.mutate({ email, password, code: wrong(lastCode()) }))).toBe('BAD_REQUEST');
  expect((await userOf(email)).status).toBe('pending');
  await api.auth.verifyEmail.mutate({ email, password, code: lastCode() });
  expect((await userOf(email)).status).toBe('active');
  expect((await api.auth.me.query())?.email).toBe(email);
});

test('geçiş yalnız doğrulanmış bekleyen hesapları açar', async () => {
  const { email: unverified } = await register();
  const waiting = await makeUser('student', 'pending');
  await db.execute(sql.raw(readFileSync('drizzle/0003_acik_kayit.sql', 'utf8')));
  expect((await userOf(waiting.email)).status).toBe('active');
  expect((await userOf(unverified)).status).toBe('pending');
});

test('doğru kod yanlış şifreyle işe yaramaz', async () => {
  const { api, email, password } = await register();
  const value = lastCode();
  expect(await code(api.auth.verifyEmail.mutate({ email, password: 'Basqa-parol-12345', code: value }))).toBe('UNAUTHORIZED');
  expect(await code(api.auth.login.mutate({ email, password }))).toBe('PRECONDITION_FAILED');
});

test('beş yanlış denemeden sonra doğru kod da reddedilir; yeni kod çalışır', async () => {
  const { api, email, password } = await register();
  const first = lastCode();
  for (let i = 0; i < 5; i++) await code(api.auth.verifyEmail.mutate({ email, password, code: wrong(first) }));
  expect(await code(api.auth.verifyEmail.mutate({ email, password, code: first }))).toBe('BAD_REQUEST');

  expect(await code(api.auth.resendCode.mutate({ email, password }))).toBe('TOO_MANY_REQUESTS');
  await patchCode(email, { sentAt: new Date(Date.now() - 61_000) });
  await api.auth.resendCode.mutate({ email, password });
  await api.auth.verifyEmail.mutate({ email, password, code: lastCode() });
});

test('süresi geçen kod reddedilir', async () => {
  const { api, email, password } = await register();
  await patchCode(email, { expiresAt: new Date(Date.now() - 1000) });
  expect(await code(api.auth.verifyEmail.mutate({ email, password, code: lastCode() }))).toBe('BAD_REQUEST');
});

test('doğrulanmamış kaydı başkası açtıysa e-postanın sahibi yeniden kaydolur', async () => {
  const { email } = await register('Yad-adam-parolu-1');
  const { api, password } = await register(PASSWORD, email);
  const value = lastCode();
  expect(await code(api.auth.verifyEmail.mutate({ email, password: 'Yad-adam-parolu-1', code: value }))).toBe('UNAUTHORIZED');
  await api.auth.verifyEmail.mutate({ email, password, code: value });
});

test('doğrulanmış hesabın e-postasıyla kayıt mektup göndermez ve hesabı değiştirmez', async () => {
  const student = await login(server.base);
  await register('Basqa-parol-12345', student.user.email);
  expect(sent).toEqual([]);
  expect(await code(makeClient(server.base).api.auth.login.mutate({ email: student.user.email, password: PASSWORD }))).toBe('OK');
});

test('aynı adrese saatte en çok 5 mektup', async () => {
  const { email } = await register();
  for (let i = 0; i < 4; i++) await register(PASSWORD, email);
  expect(await code(register(PASSWORD, email))).toBe('TOO_MANY_REQUESTS');
  expect(sent).toHaveLength(5);
});

test('kod uçları giriş deneme sınırını atlatmaz', async () => {
  const { api, email } = await register();
  for (let i = 0; i < 3; i++) await code(api.auth.verifyEmail.mutate({ email, password: 'yanlis-parol-1', code: '000000' }));
  for (let i = 0; i < 2; i++) await code(api.auth.resendCode.mutate({ email, password: 'yanlis-parol-1' }));
  expect(await code(api.auth.login.mutate({ email, password: PASSWORD }))).toBe('TOO_MANY_REQUESTS');
});

test('gönderici yalnız adres ve kodu yollar; betik reddederse hata verir', async () => {
  const { sendCode } = await vi.importActual<typeof import('../src/server/mail.ts')>('../src/server/mail.ts');
  const fetchMock = vi.fn(async () => new Response('ok'));
  vi.stubEnv('MAIL_URL', 'https://script.test/exec');
  vi.stubEnv('MAIL_SECRET', 'test-sirri');
  vi.stubGlobal('fetch', fetchMock);
  await sendCode('a@test.local', '123456');
  const [url, init] = fetchMock.mock.calls[0]! as unknown as [string, RequestInit];
  expect(url).toBe('https://script.test/exec');
  expect(JSON.parse(String(init.body))).toEqual({ secret: 'test-sirri', to: 'a@test.local', code: '123456' });
  fetchMock.mockImplementation(async () => new Response('forbidden'));
  await expect(sendCode('a@test.local', '123456')).rejects.toThrow();
  vi.stubEnv('MAIL_URL', '');
  vi.stubEnv('NODE_ENV', 'production');
  await expect(sendCode('a@test.local', '123456')).rejects.toThrow('MAIL_URL');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
