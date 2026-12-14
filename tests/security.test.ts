import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { client } from '../src/server/db/index.ts';
import { startServer } from './helpers.ts';

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  vi.stubEnv('NODE_ENV', 'production');
  server = await startServer();
});
afterAll(async () => { vi.unstubAllEnvs(); server.close(); await client.end(); });

const post = (path: string, body: string) =>
  fetch(`${server.base}/trpc/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });

test('üretimde CSP ve güvenlik başlıkları gönderilir', async () => {
  const { headers } = await fetch(`${server.base}/trpc/auth.me`);
  const csp = headers.get('content-security-policy')!;
  for (const rule of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "frame-ancestors 'none'"]) expect(csp).toContain(rule);
  expect(csp).not.toMatch(/script-src[^;]*(unsafe|https:|\*)/);
  expect(headers.get('x-content-type-options')).toBe('nosniff');
  expect(headers.get('strict-transport-security')).toContain('max-age=');
  expect(headers.get('x-powered-by')).toBeNull();
});

test('hata yanıtlarında iç ayrıntı yok', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  // NUL karakteri veritabanında hata üretir: kullanıcıya yalnız genel mesaj döner.
  const broken = await post('auth.login', JSON.stringify({ email: 'a\u0000@test.local', password: 'x' }));
  const malformed = await post('auth.login', '{bozuk');
  const huge = await post('auth.login', JSON.stringify({ email: 'a'.repeat(300_000), password: 'x' }));
  expect(broken.status).toBe(500);
  expect(huge.status).toBe(413);
  for (const res of [broken, malformed, huge]) {
    const text = await res.text();
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(text).not.toMatch(/stack|node_modules|postgres|drizzle|select |\/src\//i);
  }
  log.mockRestore();
});
