# Veritabanı yedeği planı

Durum: **planlandı, henüz uygulanmadı** (2026-12-16'da yapılacak). Aşağıdaki komutlar ve iş akışı denenmedi.

## Önce: yedek bu depoya konmayacak

ZeroWiki deposu **herkese açık**. Yedekte e-postalar, şifre özetleri ve öneriler var. Açık depodaki dosyaları ve Actions çıktılarını başkaları indirebilir. Bu yüzden:

- ayrı ve **gizli** bir depo açılacak (`zerowiki-yedek`),
- yedek ayrıca `age` ile şifrelenecek; çözme anahtarı yalnız sizde duracak.

## Nasıl çalışacak

- GitHub Actions her gün 03:00'te (Bakü, 23:00 UTC) çalışır; elle de başlatılabilir.
- Supabase'e **Session pooler** adresiyle bağlanır. Adres gizli depoda `DATABASE_URL` sırrı olur.
- Yalnız **veri** alınır (`public` şeması). Tablo yapısı zaten bu depodaki `drizzle/` geçişlerindedir.
- Oturumlar ve e-posta kodları yedeklenmez.
- Şifreli dosya 30 gün saklanır.

## Yarınki adımlar

1. **Siz:** GitHub'da gizli `zerowiki-yedek` deposunu açın.
2. **Siz:** anahtar üretin. `zerowiki-yedek.key` dosyasını güvenli bir yerde saklayın; kaybolursa yedekler açılamaz. Hiçbir depoya koymayın.
   ```bash
   sudo pacman -S age
   ```
   ```bash
   age-keygen -o ~/zerowiki-yedek.key
   ```
   Ekranda yazan `age1...` açık anahtarı iş akışına girecek (gizli değildir).
3. **Siz:** gizli depoda "Settings → Secrets and variables → Actions" bölümüne `DATABASE_URL` ekleyin.
4. **Claude ("START" sonrası):** iş akışı dosyasını hazırlar; push için ayrıca izin ister.
5. Elle bir kez çalıştırılır, şifreli dosya indirilir.
6. Yerelde geri yükleme denenir. **Denenmemiş yedek, yedek sayılmaz.**

## İş akışı taslağı (`.github/workflows/yedek.yml`, gizli depoda)

`pg_dump` sürümü sunucudan eski olamaz; Supabase sürümü yarın doğrulanacak (17 varsayıldı).

```yaml
name: yedek
on:
  schedule: [{ cron: '0 23 * * *' }]
  workflow_dispatch:
jobs:
  yedek:
    runs-on: ubuntu-latest
    steps:
      - name: Araçlar
        run: |
          sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
          sudo apt-get install -y postgresql-client-17 age
      - name: Yedek al ve şifrele
        env:
          DATABASE_URL: ${{ secrets.DATABASE_URL }}
        run: |
          set -euo pipefail
          /usr/lib/postgresql/17/bin/pg_dump "$DATABASE_URL" -Fc --data-only --schema=public \
            --exclude-table-data=public.sessions --exclude-table-data=public.email_codes \
            | age -r "age1-BURAYA-ACIK-ANAHTAR" > yedek.dump.age
          test "$(stat -c%s yedek.dump.age)" -gt 1000
      - uses: actions/upload-artifact@v4
        with:
          name: yedek-${{ github.run_id }}
          path: yedek.dump.age
          retention-days: 30
```

## Geri yükleme (yarın yerelde denenecek)

Boş bir veritabanına önce geçişler, sonra veri:

```bash
age -d -i ~/zerowiki-yedek.key -o yedek.dump yedek.dump.age
```
```bash
createdb -h 127.0.0.1 -p 5433 -U postgres zerowiki_geri
```
```bash
DATABASE_URL=postgres://postgres@127.0.0.1:5433/zerowiki_geri pnpm db:migrate
```
```bash
pg_restore -h 127.0.0.1 -p 5433 -U postgres -d zerowiki_geri --data-only yedek.dump
```

Deneme bitince `yedek.dump` (şifresiz kopya) silinir.

## Açık soru

- Her gün mü, haftada bir mi? Öneri: her gün, 30 gün saklama.
