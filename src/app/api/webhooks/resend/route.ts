import { blockEmails } from "@/lib/account/preferences";
import { getAccountsPool } from "@/lib/db";
import { handle, HttpError, json } from "@/lib/http";
import { blockEventFrom, verifyWebhook } from "@/lib/mail/webhook";

/**
 * POST /api/webhooks/resend — Resend'in olay bildirimi. Adres geri döndüyse
 * ya da alıcı spam dediyse kullanıcının adresi engellenir; diğer olaylar
 * yok sayılır.
 *
 * Yetki imzadır (RESEND_WEBHOOK_SECRET); imza tutmazsa 401. Resend başarısız
 * teslimi saatler boyunca yeniden dener ve aynı olayı yeniden gönderebilir:
 * işlem tekrarlanabilir olmalı (ilk engel korunur).
 */
export const POST = handle(async (request) => {
  const pool = getAccountsPool();
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!pool || !secret) throw new HttpError(404, "accounts_disabled", "Not found");

  // İmza ham gövde üzerindedir; önce metin okunur, sonra ayrıştırılır.
  const body = await request.text();
  if (!verifyWebhook(secret, request.headers, body, new Date())) {
    throw new HttpError(401, "bad_signature", "Invalid signature");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new HttpError(400, "invalid_json", "Body is not valid JSON");
  }

  const event = blockEventFrom(payload);
  if (event) await blockEmails(pool, event.emails, event.reason);
  return json({ received: true });
});
