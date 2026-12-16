# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

ZeroWiki: siber güvenlik öğrenci kulübü wiki'si. Kullanıcıya dönük her metin **Azerbaycanca** (hata mesajları, arayüz, Zod mesajları dahil); kod yorumları ve README Türkçe. Roller, yayın adımları ve güvenlik sınırları için [README.md](README.md) esastır; burada tekrarlanmaz.

## Komutlar

pnpm 12, Node ≥ 24 (TypeScript doğrudan Node'da çalışır: `node src/server/index.ts`, derleme adımı yok, import'larda `.ts` uzantısı yazılır).

```bash
pnpm db:local        # .pg/ altında yerel Postgres: 127.0.0.1:5433, zerowiki_dev + zerowiki_test
pnpm db:migrate      # drizzle geçişlerini DATABASE_URL'e uygular
pnpm dev             # Express + Vite middleware, http://localhost:3000
pnpm check           # tsc (tip denetimi; lint yok)
pnpm test            # tüm testler
pnpm vitest run tests/pages.test.ts            # tek dosya
pnpm vitest run tests/pages.test.ts -t "ad"    # tek test
pnpm db:generate     # schema.ts değişince yeni geçiş üretir (drizzle/ altına)
pnpm admin:create    # ADMIN_* env değişkenlerinden admin kurar/kurtarır
```

- Testler önce yerel Postgres'in (`pnpm db:local`) açık olmasını ister. `tests/setup.ts` `zerowiki_test` veritabanının `public` şemasını **siler ve geçişleri yeniden uygular**; host `127.0.0.1/localhost` ve ad `_test` ile bitmiyorsa reddeder. `TEST_DATABASE_URL` ile değiştirilebilir ama bu korumayı kaldırmayın.
- Testler dosya bazında sıralı (`fileParallelism: false`) çalışır; paylaşılan veritabanı var.
- Canlı (Supabase) veritabanına yazan hiçbir şeyi (`db:migrate`, `admin:create` canlı `DATABASE_URL` ile) kullanıcı istemeden çalıştırmayın; push/deploy için de izin alın.

## Mimari

Tek paket, tek süreç: Express hem tRPC API'sini (`/trpc`) hem arayüzü sunar. Geliştirmede Vite `middlewareMode` ile Express'e takılır; üretimde `dist/client` statik sunulur ve GET isteklerinde `index.html`'e düşer (SPA). `src/server/app.ts` (`createApp`) testlerde de kullanılır.

- **`src/server/`**: `trpc.ts` prosedür katmanını tanımlar — `publicProcedure` → `sessionProcedure` (giriş şart) → `protectedProcedure` (+ `mustChangePassword` engeli) → `studentProcedure` / `adminProcedure` (yalnız iki rol var: admin ve student; yazma ve onay admindedir). Yetki denetimi **yalnız burada ve router'larda** yapılır (Supabase RLS tüm rolleri kapalı tutar; uygulama tablo sahibi olarak bağlanır). Router'lar `routers/*.ts`, hepsi `router.ts`'te birleşir; `AppRouter` tipi istemciye gider.
- **Oturum** (`auth.ts`): rastgele jeton çerezde, SHA-256 özeti `sessions` tablosunda. Rol ve durum **her istekte** veritabanından okunur (rol değişimi/hesap kapatma anında geçerli). Deneme sınırı (`hit`/`clearHits`/`undoHit`) bellekte tutulur; `trust proxy` değeri bu sınırın IP'sini etkiler.
- **`src/shared/rules.ts`**: sunucu ve arayüzün ortak sınırları (`LIMITS`), `fold` (arama için Azerbaycan harfi sadeleştirme: kayıtta `pages.searchText` ve sorguda aynı fonksiyon), `passwordProblem`. Sınırlar her zaman sunucuda zorlanır; arayüz yalnız gösterir.
- **Veri modeli** (`db/schema.ts`): `pages` yalnız güncel metni tutar (geçmiş yok; `version` sadece çakışma sayacıdır), `proposals` öğrenci önerileri (`baseVersion` null = yeni sayfa). Sayfa yazımı `updatePage`/`createPage` (`routers/pages.ts`) üzerinden geçer: **iyimser eşzamanlılık** (`version` eşleşmezse `CONFLICT`, sessizce ezmez), toplam sayfa sınırı yoktur. `proposals.ts` onay akışında aynı fonksiyonları yeniden kullanır. Yönetsel işlemler `audit(tx, ...)` ile `audit_log`'a yazılır (hedefe yabancı anahtar yok, kayıt silinse de kalır).
- **E-posta kaydı**: `auth.ts` router'ı kayıtta 6 haneli kod üretir (`email_codes`), `mail.ts` bunu `MAIL_URL`'deki Google Apps Script'e ([scripts/mail.gs](scripts/mail.gs)) POST eder. `MAIL_URL` yoksa geliştirmede kod sunucu konsoluna yazılır, üretimde gönderim başarısız olur. Satır varsa e-posta doğrulanmamıştır.
- **İstemci** (`src/client/`): React 19 + wouter (rotalar `App.tsx`'te), TanStack Query üzerinden `createTRPCOptionsProxy` (`trpc.ts`). Her başarılı mutation **tüm sorguları yeniler** (`MutationCache.onSuccess`); `UNAUTHORIZED` gelince `auth.me` yenilenip giriş ekranına dönülür. Sayfalar `pages/` altında konuya göre dosyalara bölünmüş; `components/ui/` shadcn tarzı (Radix + Tailwind 4, `components.json`), `@` takma adı `src/client`'i gösterir. Markdown'da ham HTML ve resim işlenmez, bağlantı şemaları kısıtlıdır — bu güvenlik özelliğidir, gevşetmeyin.
- **İndirme** (`client/export.ts`): md dışındaki biçimler ekrandaki temizlenmiş `.doc` DOM'undan üretilir (ikinci bir Markdown ayrıştırıcısı eklemeyin); `pdfmake` ve `docx` tıklanınca yüklenir.
- **`/api/health`** (`app.ts`): `select 1` atar, cron ve Render içindir; SPA yedeğinden önce tanımlı kalmalı.
- **Geri bildirim**: `page_feedback` (üye başına sayfa+tür başına bir oy: `useful`/`outdated`). Sayfa `updatePage` ile yeniden yazılınca o sayfanın `outdated` oyları silinir. `tests/auth.test.ts` tablo sayısını sabit sayar; yeni tabloda güncelleyin.
- **Toplu istek kapalı** (`allowBatching: false`): deneme sınırları istek başına sayılır; `httpLink` kullanın, `httpBatchLink` değil.

## Dikkat edilecekler

- Şema değişikliği = `schema.ts` düzenle → `pnpm db:generate` → üretilen SQL'i gözden geçir. Geçişler hem canlıda hem test kurulumunda çalışır; yeni tablonun geçişine elle `ENABLE ROW LEVEL SECURITY` ve `REVOKE ALL ... FROM anon, authenticated` eklenmeli (drizzle bunu üretmez; örnek: [drizzle/0002_eposta_kodlari.sql](drizzle/0002_eposta_kodlari.sql)).
- Testler gerçek HTTP sunucusu açar (`tests/helpers.ts`: `startServer`, `login`, `makeClient`, `code`); mock yok. Yeni uç için aynı yardımcıları kullanın.
- Yedekleme henüz uygulanmadı; plan [YEDEK_PLANI.md](YEDEK_PLANI.md) içinde (yedek yalnız gizli depoda, `age` ile şifreli — bu depo herkese açık).
