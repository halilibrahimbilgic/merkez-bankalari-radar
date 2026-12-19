import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Resend webhook'u: imza doğrulama ve olayın okunması.
 *
 * Resend olayları Svix üzerinden imzalar (belgeden doğrulandı, 12 Kasım 2026:
 * resend.com/docs/dashboard/webhooks/verify-webhooks-requests,
 * docs.svix.com/receiving/verifying-payloads/how-manual). İmzalanan metin
 * `<svix-id>.<svix-timestamp>.<ham gövde>`; anahtar, `whsec_` önekinden
 * sonraki kısmın base64 çözümü; imza HMAC-SHA256, base64. Başlık boşlukla
 * ayrılmış `v1,<imza>` listesidir (anahtar değişiminde birden çok imza).
 * Svix kitaplığı yerine elle: tek bir HMAC için bağımlılık gerekmez.
 */

/**
 * Bundan eski ya da ileri tarihli istek reddedilir: ele geçirilmiş bir
 * isteğin sonradan yeniden oynatılmasına karşı. Belge bir değer vermez;
 * beş dakika Svix kitaplıklarının varsayılanıdır.
 */
const TOLERANCE_SECONDS = 5 * 60;

export function verifyWebhook(secret: string, headers: Headers, rawBody: string, now: Date): boolean {
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  const signatures = headers.get("svix-signature");
  if (!id || !timestamp || !signatures) return false;

  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(now.getTime() / 1000 - seconds) > TOLERANCE_SECONDS) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest();

  return signatures.split(" ").some((entry) => {
    const [version, value] = entry.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** Adresi engelleyen olay: kimin adresi ve neden. */
export interface BlockEvent {
  reason: "bounce" | "complaint";
  emails: string[];
}

/**
 * Olay bir adresi engellemeyi gerektiriyorsa onu döner, yoksa null.
 * `email.bounced`: sunucu e-postayı kalıcı olarak reddetti (geçici ret
 * engellemez); `email.complained`: alıcı spam diye işaretledi. Alıcılar
 * `data.to` dizisindedir.
 */
export function blockEventFrom(payload: unknown): BlockEvent | null {
  if (typeof payload !== "object" || payload === null) return null;
  const { type, data } = payload as { type?: unknown; data?: { to?: unknown; bounce?: { type?: unknown } } };
  const to = data?.to;
  if (!Array.isArray(to)) return null;
  const emails = to.filter((e): e is string => typeof e === "string");

  if (type === "email.complained") return { reason: "complaint", emails };
  if (type === "email.bounced" && data?.bounce?.type !== "Temporary") return { reason: "bounce", emails };
  return null;
}
