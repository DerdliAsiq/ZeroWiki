import { TRPCError } from '@trpc/server';
import bcrypt from 'bcryptjs';
import { and, eq, gt, lt } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { db } from './db/index.ts';
import { sessions, users } from './db/schema.ts';

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' } as const;

export const hashPassword = (password: string) => bcrypt.hash(password, 12);
// Kullanıcı yokken de aynı süre harcansın diye karşılaştırılan sahte özet.
const DUMMY_HASH = bcrypt.hashSync('dummy', 12);
export const verifyPassword = (password: string, hash?: string) => bcrypt.compare(password, hash ?? DUMMY_HASH);

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const readToken = (req: Request) => /(?:^|;\s*)sid=([A-Za-z0-9_-]+)/.exec(req.headers.cookie ?? '')?.[1];

export async function createSession(res: Response, userId: number) {
  const token = randomBytes(32).toString('base64url');
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt: new Date(Date.now() + SESSION_MS) });
  res.cookie('sid', token, { ...COOKIE, maxAge: SESSION_MS });
}

export async function destroySession(req: Request, res: Response) {
  const token = readToken(req);
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  res.clearCookie('sid', COOKIE);
}

/** Oturum sahibi; rol ve durum her istekte veritabanından okunur. */
export async function sessionUser(req: Request) {
  const token = readToken(req);
  if (!token) return null;
  const [row] = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, mustChangePassword: users.mustChangePassword })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date()), eq(users.status, 'active')));
  return row ?? null;
}

// shortcut: deneme sayaçları bellekte; birden fazla sunucu örneği olursa veritabanına taşınmalı.
const hits = new Map<string, { n: number; until: number }>();

export function hit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  if (hits.size > 10_000) for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
  let entry = hits.get(key);
  if (!entry || entry.until <= now) hits.set(key, (entry = { n: 0, until: now + windowMs }));
  if (++entry.n > max) {
    throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'Çox sayda cəhd. Bir az sonra yenidən yoxlayın.' });
  }
}
export const clearHits = (key: string) => hits.delete(key);
export const undoHit = (key: string) => {
  const entry = hits.get(key);
  if (entry) entry.n--;
};
