# ZeroWiki

Siber güvenlik öğrenci kulübü wiki'si. Okumak herkese açık, yazmak üyelere. Site metinleri Azerbaycanca.

Hesapsız ziyaretçi sayfaları, kategorileri, aramayı ve son değişiklikleri (yazar adlarıyla) görür. Öneriler ve yönetim yalnız üyelere açıktır. Sayfa geçmişi saklanmaz: her kayıt öncekinin üstüne yazar. Açılan sayfa `.md`, `.pdf`, `.html`, `.txt`, `.docx` olarak indirilebilir.

## Roller

| Rol | Yapabildikleri |
|---|---|
| Tələbə (student) | Okur; yeni sayfa ve değişiklik önerir; önerilerinin durumunu görür, bekleyeni geri çeker |
| Admin | Yazar, düzenler (doğrudan yayımlanır), önerileri onaylar veya gerekçeyle reddeder, kategorileri yönetir; rol verir, hesap kapatır, geçici şifre verir, sayfa siler, denetim kaydını görür |

Kayıt herkese açıktır: kişi e-postasına gelen kodu girince hesabı açılır. Admin onayı yoktur; admin hesabı kapatabilir.

## Gereksinimler

- Node.js 26 (en az 24) ve pnpm 12
- PostgreSQL sunucu programları (`initdb`, `pg_ctl`, `psql`, `createdb`). Arch: `sudo pacman -S postgresql`

## Yerel kurulum

```bash
pnpm install
pnpm db:local          # .pg/ altında, yalnız 127.0.0.1:5433'te parolasız geliştirme veritabanı
cp .env.example .env
pnpm db:migrate
```

İlk admin için `.env` dosyasında `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` satırlarını doldurun, sonra:

```bash
pnpm admin:create
```

Ardından bu üç satırı `.env` dosyasından silin. Aynı komut, kilitlenen bir admin hesabını da kurtarır.

```bash
pnpm dev               # http://localhost:3000
```

Veritabanını durdurmak için: `sh scripts/db-local.sh stop`

## Komutlar

| Komut | İş |
|---|---|
| `pnpm check` | Tip denetimi |
| `pnpm test` | Testler. `zerowiki_test` veritabanını **siler ve yeniden kurar**; yalnız yerel `_test` adında çalışır |
| `pnpm build` | Arayüzü derler |
| `pnpm start` | Üretim modunda sunar (önce `pnpm build`) |

## Yayın: Supabase + Render

Aşağıdaki adımların 2. ve 3. maddeleri **canlı veritabanına yazar**.

1. **Supabase:** bu wiki için ayrı bir proje açın. "Connect" ekranından **Session pooler** bağlantı adresini alın ve sonuna `?sslmode=require` ekleyin. Doğrudan bağlantı adresi IPv6 kullandığı için Render'dan erişilemeyebilir.
2. **Render:** yeni bir "Web Service" oluşturun.
   - Build command: `pnpm install --frozen-lockfile --prod=false && pnpm build && pnpm db:migrate`
   - Start command: `pnpm start`
   - Ortam değişkenleri: `DATABASE_URL` (1. maddedeki adres), `NODE_ENV=production`
   - `pnpm` bulunamazsa build komutunun başına `npm install -g pnpm@12 &&` ekleyin.
3. **İlk admin:** kendi bilgisayarınızda `.env` içindeki `DATABASE_URL` değerini geçici olarak canlı adresle değiştirip `pnpm admin:create` çalıştırın, sonra `.env` dosyasını eski hâline getirin.

### Sağlık ucu ve cron

`GET /api/health` veritabanına `select 1` atar; sağlamsa `200 {"status":"ok"}`, değilse `503` döner. Render ücretsiz planda boşta uyuduğu için bir cron servisinden (ör. cron-job.org) bu adrese 10 dakikada bir GET atın; aynı istek Supabase'in projeyi duraklatmasını da geciktirir. Render'da "Health Check Path" olarak da bu adresi verebilirsiniz.

### E-posta kodu (Gmail + Apps Script)

Kayıt olana 6 haneli kod gider; kod girilmeden hesap açılmaz. Gönderim, sizin Gmail hesabınızdaki küçük bir betik üzerinden yapılır (ücretsiz hesapta günde 100 alıcı).

1. Tercihen kulüp için ayrı bir Gmail hesabıyla [script.google.com](https://script.google.com) adresinde yeni proje açın, [scripts/mail.gs](scripts/mail.gs) içeriğini yapıştırıp kaydedin.
2. "Project Settings → Script properties": `SECRET` adıyla uzun, rastgele bir değer ekleyin (ör. `openssl rand -hex 32`).
3. Editörde `test` işlevini seçip "Run" deyin, izni onaylayın. "Google bu uygulamayı doğrulamadı" uyarısı çıkar; betik sizin olduğu için "Advanced → Go to … (unsafe)" ile devam edin. Kendinize deneme mektubu gelmeli.
4. "Deploy → New deployment → Web app": **Execute as: Me**, **Who has access: Anyone**. Verilen `.../exec` adresini kopyalayın.
5. Render'da "Environment": `MAIL_URL` = bu adres, `MAIL_SECRET` = 2. adımdaki değer.

`MAIL_URL` yoksa üretimde kod gönderilemez. Betiği değiştirirseniz "Manage deployments" üzerinden yeni sürüm yayınlayın.

### Yayından sonra mutlaka kontrol edin

- **Supabase → Advisors → Security:** hata olmamalı. "RLS enabled, no policy" bilgisi beklenen durumdur. İsterseniz Data API'yi ayarlardan tamamen kapatın; uygulama onu kullanmaz.
- **Deneme sınırı:** bir ağdan aynı e-postayla 5 yanlış giriş yapın, sonra **başka bir ağdan** (ör. telefon verisi) doğru şifreyle girin. Girebiliyorsanız istemci IP'si doğru okunuyor. Giremiyorsanız herkes tek IP gibi görünüyordur: `src/server/app.ts` içindeki `trust proxy` değeri artırılmalı.
- Giriş HTTPS üzerinde çalışmalı; çıkış yapınca oturum kapanmalı.

## Güvenlik ve sınırlar

Hepsi sunucuda zorlanır: sayfa 100 KB, öğrenci başına 5 bekleyen öneri. Toplam sayfa sayısı sınırsızdır. Sonuçlanmış önerilerden öğrenci başına son 20'si saklanır.

- Markdown'da ham HTML işlenmez, resim gösterilmez; bağlantılar yalnız `http`, `https`, `/p/<no>` ve sayfa içi çapa.
- Şifreler bcrypt; en az 12 karakter, en çok 72 bayt, harf ve rakam. Girişte 15 dakikada 5 hatalı deneme.
- Oturum 7 gün; `HttpOnly`, `Secure`, `SameSite=Strict` çerez.
- Her tabloda RLS açık, `anon` ve `authenticated` yetkisiz. Uygulama tablo sahibi olarak bağlanır; asıl yetki denetimi sunucu uçlarındadır.
- CSP'de betikler yalnız kendi kaynağından. Onay pencereleri `<style>` eklediği için `style-src` içinde `'unsafe-inline'` vardır.

## Bilinen sınırlar

- Deneme sayaçları bellektedir: sunucu yeniden başlayınca sıfırlanır; birden fazla sunucu örneğinde paylaşılmaz.
- Kaydedilmemiş yazı varken bağlantıya tıklama, arama penceresi ve sekme kapatma sorulur; tarayıcının **geri** düğmesi sorulmaz.
- Arama kelime parçası eşleştirir; yazım hatasını tolere etmez.
- Sayfa sayısı sınırsız olduğundan 500 MB'lık veritabanı kuramsal olarak dolabilir; admin panelindeki göstergeyi izleyin.
- Yanlış bir düzenleme geri alınamaz (geçmiş yoktur).
- PDF'de emojiler görünmeyebilir; kod blokları eşaralıklı yazı tipiyle basılmaz.
- Ücretsiz planlarda Render boşta uyur, Supabase uzun süre kullanılmayan projeyi duraklatır.
- Yedekleme bu projede yoktur; Supabase'in yedek seçeneklerini kontrol edin.
