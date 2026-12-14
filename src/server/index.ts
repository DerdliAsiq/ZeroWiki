import { createApp } from './app.ts';

const production = process.env.NODE_ENV === 'production';
const app = createApp();

if (!production) {
  const { createServer } = await import('vite');
  // "native": geçici ayar dosyası yazmaz; yoksa "node --watch" sürekli yeniden başlatır.
  const vite = await createServer({ configLoader: 'native',server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

const port = Number(process.env.PORT) || 3000;
// Geliştirmede yalnız bu bilgisayardan erişilir.
app.listen(port, production ? '0.0.0.0' : '127.0.0.1', (error) => {
  if (error) throw error;
  console.log(`ZeroWiki: http://localhost:${port}`);
});
