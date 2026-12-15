// Doğrulama kodunu Gmail'deki Apps Script'e yollar (bkz. scripts/mail.gs). Mektubun metni betiktedir:
// sır sızsa bile bu uçtan yalnız "kodunuz" mektubu gönderilebilir.
export async function sendCode(to: string, code: string) {
  const url = process.env.MAIL_URL;
  if (!url) {
    if (process.env.NODE_ENV === 'production') throw new Error('MAIL_URL tanımlı değil');
    console.log(`[e-poçt] ${to} üçün kod: ${code}`); // yalnız yerel geliştirme
    return;
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: process.env.MAIL_SECRET, to, code }),
    signal: AbortSignal.timeout(15_000),
  });
  // Betik hata durumunda da 200 döndürür; sonuç gövdededir.
  const reply = (await res.text()).trim();
  if (!res.ok || reply !== 'ok') throw new Error(`E-poçt göndərilmədi: ${res.status} ${reply.slice(0, 100)}`);
}
