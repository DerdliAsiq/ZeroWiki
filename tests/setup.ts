import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

export default async function setup() {
  const url = new URL(process.env.DATABASE_URL!);
  // Aşağıda şemalar silinir: yalnız yerel "_test" veritabanında çalışır.
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.endsWith('_test')) {
    throw new Error('Testler yalnız yerel "_test" veritabanında çalışır');
  }
  const sql = postgres(url.href, { max: 1, onnotice: () => {} });
  await sql.unsafe(`
    DROP SCHEMA IF EXISTS public, drizzle, extensions CASCADE;
    CREATE SCHEMA public;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    END $$;
    -- Supabase gibi: yeni tablolar bu rollere açık doğar; geçiş bunu geri almalı.
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;
  `);
  await migrate(drizzle(sql), { migrationsFolder: 'drizzle' });
  await sql.end();
}
