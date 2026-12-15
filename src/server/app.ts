import { createExpressMiddleware } from '@trpc/server/adapters/express';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { db } from './db/index.ts';
import { appRouter } from './router.ts';
import { createContext } from './trpc.ts';

export function createApp() {
  const app = express();
  const production = process.env.NODE_ENV === 'production';
  app.disable('x-powered-by');
  if (production) {
    app.set('trust proxy', 1); // Render'ın vekili: gerçek istemci IP'si
    app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          // Onay pencerelerinin kaydırma kilidi <style> ekler ve içeriği ekrana göre değişir (hash verilemez).
          // Betikler yalnız kendi kaynağımızdan; sayfa içeriğinden HTML/stil hiç işlenmez.
          'style-src': ["'self'", "'unsafe-inline'"],
          'font-src': ["'self'"],
          'img-src': ["'self'", 'data:'],
          'frame-ancestors': ["'none'"],
        },
      },
    }));
  }

  // Cron ve Render için: ucuz sorgu, hem sunucuyu uyanık hem Supabase'i etkin tutar. Gizli veri döndürmez.
  app.get('/api/health', async (_req, res) => {
    try {
      await db.execute(sql`select 1`);
      res.json({ status: 'ok' });
    } catch (error) {
      console.error(error);
      res.status(503).json({ status: 'error' });
    }
  });

  // Toplu istek kapalı: deneme sınırları istek başına sayılır.
  app.use('/trpc', express.json({ limit: '256kb' }), createExpressMiddleware({ router: appRouter, createContext, allowBatching: false }));

  if (production) {
    const dist = fileURLToPath(new URL('../../dist/client', import.meta.url));
    app.use(express.static(dist));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile('index.html', { root: dist }) : next()));
  }

  const onError: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) return next(err);
    if (!err.status || err.status >= 500) console.error(err);
    res.status(err.status ?? 500).json({ error: err.status === 413 ? 'Sorğu çox böyükdür' : 'Xəta baş verdi' });
  };
  app.use(onError);
  return app;
}
