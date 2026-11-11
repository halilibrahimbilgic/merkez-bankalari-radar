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
  | "rate" // istek sınırı
  | "generic";

export function authErrorKind(status: number, code?: string): AuthErrorKind {
  if (status === 429) return "rate";
  if (code === "EMAIL_NOT_VERIFIED") return "unverified";
  if (code === "INVALID_EMAIL_OR_PASSWORD") return "credentials";
  if (code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG") return "password";
  if (code === "INVALID_EMAIL") return "email";
  // Kod bilinmiyorsa (kitaplık yükseltmesinde ad değişebilir) duruma bakılır.
  if (status === 401) return "credentials";
  return "generic";
}
