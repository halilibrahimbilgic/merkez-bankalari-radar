/**
 * Kimlik ucunun hata yanıtını formda gösterilecek duruma çevirir. Kitaplığın
 * İngilizce iletisi kullanıcıya gösterilmez; metin formda iki dilde yazılır.
 *
 * İstemci bileşeninden de içe aktarılır — sunucuya özgü bir şey içermemeli.
 */
export type AuthErrorKind =
  | "credentials" // e-posta ya da şifre hatalı (hangisi olduğu söylenmez)
  | "unverified" // hesap var, e-posta doğrulanmamış
  | "password" // şifre kurala uymuyor
  | "email" // adres biçimi geçersiz
  | "token" // sıfırlama bağlantısı geçersiz ya da süresi dolmuş
  | "rate" // istek sınırı
  | "generic";

export function authErrorKind(status: number, code?: string): AuthErrorKind {
  if (status === 429) return "rate";
  if (code === "EMAIL_NOT_VERIFIED") return "unverified";
  // INVALID_PASSWORD: şifre değiştirirken mevcut şifre yanlış.
  if (code === "INVALID_EMAIL_OR_PASSWORD" || code === "INVALID_PASSWORD") return "credentials";
  if (code === "INVALID_TOKEN") return "token";
  if (code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG") return "password";
  if (code === "INVALID_EMAIL") return "email";
  // Kod bilinmiyorsa (kitaplık yükseltmesinde ad değişebilir) duruma bakılır.
  if (status === 401) return "credentials";
  return "generic";
}
