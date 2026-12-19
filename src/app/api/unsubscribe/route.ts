import { disableNotifications } from "@/lib/account/preferences";
import { getAccountsPool } from "@/lib/db";
import { handle, HttpError, json } from "@/lib/http";
import { verifyToken } from "@/lib/notify/unsubscribe";

/**
 * POST /api/unsubscribe?t=<belirteç> — o kullanıcının iki bildirimini kapatır.
 *
 * Oturum ve kaynak denetimi yoktur: yetki, e-postadaki imzalı belirteçtir.
 * İki çağıran var: /abonelik sayfasındaki onay düğmesi ve posta istemcilerinin
 * tek tık çıkış düğmesi (RFC 8058; gövdesi "List-Unsubscribe=One-Click",
 * okunmaz). GET yoktur: e-posta tarayıcıları ve güvenlik süzgeçleri
 * bağlantıları önceden açar, açmak aboneliği kapatmamalı.
 *
 * Yanıt: 200 · 400 belirteç geçersiz. Hesap silinmişse de 200 (bildirim zaten gitmez).
 */
export const POST = handle(async (request) => {
  const pool = getAccountsPool();
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!pool || !secret) throw new HttpError(404, "accounts_disabled", "Not found");

  const token = new URL(request.url).searchParams.get("t");
  const userId = token ? verifyToken(token, secret) : null;
  if (!userId) throw new HttpError(400, "invalid_token", "Invalid unsubscribe link");

  await disableNotifications(pool, userId);
  return json({ unsubscribed: true });
});
