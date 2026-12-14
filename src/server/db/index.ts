import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL tanımlı değil (.env.example dosyasına bakın)');

// prepare: false — Supabase "transaction pooler" adresiyle de çalışsın.
export const client = postgres(url, { prepare: false, onnotice: () => {} });
export const db = drizzle(client, { schema });

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function audit(tx: Tx | typeof db, actorId: number, action: string, details: Record<string, string | number>) {
  await tx.insert(schema.auditLog).values({ actorId, action, details });
}
