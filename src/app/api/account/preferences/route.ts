import { parsePreferences, savePreferences } from "@/lib/account/preferences";
import { getUser } from "@/lib/auth/session";
import { getAccountsPool } from "@/lib/db";
import { assertSameOrigin, handle, HttpError, json, readJson } from "@/lib/http";

/**
 * PUT /api/account/preferences — oturumdaki kullanıcının bildirim tercihlerini
 * (takip edilen bankalar, iki anahtar, e-posta dili) bütünüyle değiştirir.
 *
 * Gövde: { banks: ["fed","tcmb"], notifyReminder: true, notifyResult: true, locale: "tr" }
 * Yanıt: kaydedilen tercihler. 401 oturum yok · 400 geçersiz gövde · 403 başka kaynak.
 */
export const PUT = handle(async (request) => {
  const pool = getAccountsPool();
  if (!pool) throw new HttpError(404, "accounts_disabled", "Not found");

  assertSameOrigin(request);
  // Kullanıcı kimliği yalnızca oturumdan gelir; gövdede kimlik alanı yoktur.
  const user = await getUser();
  if (!user) throw new HttpError(401, "unauthenticated", "Sign in required");

  const prefs = parsePreferences(await readJson(request));
  if (!prefs) throw new HttpError(400, "invalid_preferences", "Invalid preferences");

  await savePreferences(pool, user.id, prefs);
  return json(prefs);
});
