import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Testler ayrı bir veritabanı kullanır; tests/setup.ts onu her çalıştırmada sıfırlar.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/zerowiki_test';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src/client', import.meta.url)) } },
  test: { globalSetup: 'tests/setup.ts', fileParallelism: false, testTimeout: 20_000 },
});
