// Sunucu ve arayüzün ortak kuralları. Sınırlar her zaman sunucuda zorlanır.
export const LIMITS = {
  pageBytes: 50 * 1024,
  versionsPerPage: 20,
  pendingPerStudent: 5,
  resolvedPerStudent: 20,
  pages: 500,
  dbBytes: 500 * 1024 * 1024,
};

export const byteLength = (s: string) => new TextEncoder().encode(s).length;

/** Arama için metni sadeleştirir: "İSTİFADƏÇİ" ve "istifadeci" aynı olur. Kayıtta ve sorguda aynısı kullanılır. */
export const fold = (s: string) =>
  // Sıra önemli: önce aksanlar ayrılır, küçük harfe en son çevrilir ("İ" doğrudan küçültülürse bozulur).
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[əƏ]/g, 'e').replace(/ı/g, 'i').toLowerCase();

/** Sorun yoksa null, varsa kullanıcıya gösterilecek Azerbaycanca mesaj. */
export function passwordProblem(password: string): string | null {
  if (password.length < 12) return 'Şifrə ən azı 12 simvol olmalıdır';
  if (byteLength(password) > 72) return 'Şifrə çox uzundur (ən çoxu 72 bayt)';
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'Şifrədə ən azı bir hərf və bir rəqəm olmalıdır';
  return null;
}
