import { createHmac, timingSafeEqual } from "node:crypto";
import { localePath, type Lang } from "../i18n";
import { SITE_URL } from "../site";

/**
 * Tek tıkla çıkış belirteci: base64url(kullanıcı kimliği) + "." + imza
 * (HMAC-SHA256, UNSUBSCRIBE_SECRET). Anahtarı bilmeyen geçerli belirteç
 * üretemez; belirteç başka kullanıcının kimliğiyle tutmaz.
 *
 * Süresi yoktur (eski bir e-postadaki bağlantı da çalışmalı) ve veritabanında
 * saklanmaz. Yapabildiği tek şey o kullanıcının bildirimlerini kapatmaktır;
 * oturum açmaz, veri okumaz.
 */
function sign(userId: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(userId).digest();
}

export function signToken(userId: string, secret: string): string {
  return `${Buffer.from(userId).toString("base64url")}.${sign(userId, secret).toString("base64url")}`;
}

/** Belirteç geçerliyse kullanıcı kimliği, değilse null. */
export function verifyToken(token: string, secret: string): string | null {
  const [idPart, sigPart, ...rest] = token.split(".");
  if (!idPart || !sigPart || rest.length > 0) return null;

  const userId = Buffer.from(idPart, "base64url").toString();
  const given = Buffer.from(sigPart, "base64url");
  const expected = sign(userId, secret);
  // Sabit süreli karşılaştırma: imzanın kaç baytının tuttuğu yanıt süresinden
  // okunamasın. timingSafeEqual farklı uzunlukta fırlatır, önce uzunluk.
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  // base64url çözümü fazladan karakterleri yok sayar; belirteç, bu kimliğin
  // tek geçerli yazımıyla birebir aynı olmalı. (İmza yukarıda doğrulandı;
  // bu karşılaştırma gizli bir şey sızdırmaz.)
  return signToken(userId, secret) === token ? userId : null;
}

/** E-postadaki görünür bağlantı: onay sayfası (GET hiçbir şeyi değiştirmez). */
export function unsubscribePageUrl(token: string, lang: Lang): string {
  return `${SITE_URL}${localePath(lang, "/abonelik")}?t=${token}`;
}

/** List-Unsubscribe başlığındaki adres: posta istemcisi buraya POST eder (RFC 8058). */
export function unsubscribeApiUrl(token: string): string {
  return `${SITE_URL}/api/unsubscribe?t=${token}`;
}
