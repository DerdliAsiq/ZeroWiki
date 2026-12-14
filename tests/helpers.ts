import { createTRPCClient, httpLink, TRPCClientError } from '@trpc/client';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/server/app.ts';
import { hashPassword } from '../src/server/auth.ts';
import { db } from '../src/server/db/index.ts';
import { users } from '../src/server/db/schema.ts';
import type { AppRouter } from '../src/server/router.ts';

/** Yalnız test verisi. */
export const PASSWORD = 'Test-parolu-2026';
let hash: string;
let counter = 0;

export async function makeUser(role: 'admin' | 'mentor' | 'student' = 'student', status: 'pending' | 'active' = 'active') {
  hash ??= await hashPassword(PASSWORD);
  const email = `u${process.pid}-${Date.now()}-${++counter}@test.local`;
  const [user] = await db.insert(users).values({ email, name: `Test ${role}`, passwordHash: hash, role, status }).returning();
  return user!;
}

export async function startServer() {
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => server.close() };
}

/** Kendi çerezini taşıyan istemci. */
export function makeClient(base: string) {
  const jar = { cookie: '', setCookie: '' };
  const api = createTRPCClient<AppRouter>({
    links: [httpLink({
      url: `${base}/trpc`,
      async fetch(url, init) {
        const res = await fetch(url, { ...init, headers: { ...init?.headers, cookie: jar.cookie } } as RequestInit);
        // Girişte önce eski çerez silinir, sonra yenisi yazılır: tarayıcı gibi sonuncusu geçerlidir.
        const set = res.headers.getSetCookie().at(-1);
        if (set) {
          jar.setCookie = set;
          jar.cookie = set.split(';')[0]!;
        }
        return res;
      },
    })],
  });
  return { api, jar };
}

export async function login(base: string, role: 'admin' | 'mentor' | 'student' = 'student') {
  const user = await makeUser(role);
  const client = makeClient(base);
  await client.api.auth.login.mutate({ email: user.email, password: PASSWORD });
  return { ...client, user };
}

/** İsteğin döndürdüğü tRPC hata kodu; hata yoksa "OK". */
export const code = (promise: Promise<unknown>) =>
  promise.then(() => 'OK', (e) => (e instanceof TRPCClientError ? String(e.data?.code) : String(e)));
