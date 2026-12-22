import type { Pool } from "pg";
import { CALENDAR_BANK_CODES, isBankCode } from "../banks";
import type { Lang } from "../i18n";
import type { BankCode } from "../types";

/**
 * Kullanıcının bildirim tercihleri: takip ettiği bankalar ve iki anahtar.
 * Tablolar: bank_follows, user_settings (db/migrations/006).
 *
 * Her fonksiyon kullanıcı kimliğini parametre alır ve her sorgu
 * `where user_id = $1` ile sınırlıdır. Kimlik oturumdan gelir, istek
 * gövdesinden asla — başkasının kimliğini yazıp verisine ulaşmak (IDOR)
 * böyle önlenir.
 *
 * "server-only" değildir: testler ve bildirim betiği de içe aktarır.
 */
export interface Preferences {
  /** Takip edilen bankalar, sitenin banka sırasıyla. */
  banks: BankCode[];
  /** Karardan bir gün önce hatırlatma. */
  notifyReminder: boolean;
  /** Karar açıklanınca sonuç. */
  notifyResult: boolean;
  /** Bildirim e-postalarının dili. */
  locale: Lang;
}

/**
 * İstek gövdesini doğrular; geçersizse null. Dört alanın tamamı beklenir:
 * form her kayıtta tercihlerin bütününü gönderir, böylece istek
 * tekrarlansa da sonuç aynıdır.
 */
export function parsePreferences(body: unknown): Preferences | null {
  if (typeof body !== "object" || body === null) return null;
  const { banks, notifyReminder, notifyResult, locale } = body as Record<string, unknown>;

  if (!Array.isArray(banks) || !banks.every((b): b is BankCode => typeof b === "string" && isBankCode(b))) return null;
  if (typeof notifyReminder !== "boolean" || typeof notifyResult !== "boolean") return null;
  if (locale !== "tr" && locale !== "en") return null;

  // Yinelenenler atılır, sıra sabitlenir.
  return { banks: CALENDAR_BANK_CODES.filter((c) => banks.includes(c)), notifyReminder, notifyResult, locale };
}

export interface StoredPreferences extends Preferences {
  /** Adres geri döndüyse ya da spam diye işaretlendiyse bildirim durmuştur. */
  emailBlocked: "bounce" | "complaint" | null;
}

/**
 * Ayar satırı yoksa varsayılanlar döner (iki bildirim açık); dil için
 * `fallbackLocale` — kullanıcının o an baktığı sayfanın dili.
 */
export async function getPreferences(pool: Pool, userId: string, fallbackLocale: Lang): Promise<StoredPreferences> {
  const [follows, settings] = await Promise.all([
    pool.query<{ bank_code: string }>("select bank_code from bank_follows where user_id = $1", [userId]),
    pool.query<{
      locale: Lang;
      notify_reminder: boolean;
      notify_result: boolean;
      email_blocked: "bounce" | "complaint" | null;
    }>("select locale, notify_reminder, notify_result, email_blocked from user_settings where user_id = $1", [userId]),
  ]);

  const followed = new Set(follows.rows.map((r) => r.bank_code));
  const row = settings.rows[0];
  return {
    banks: CALENDAR_BANK_CODES.filter((c) => followed.has(c)),
    notifyReminder: row?.notify_reminder ?? true,
    notifyResult: row?.notify_result ?? true,
    locale: row?.locale ?? fallbackLocale,
    emailBlocked: row?.email_blocked ?? null,
  };
}

/**
 * İki bildirimi de kapatır (e-postadaki çıkış bağlantısı). Takipler ve dil
 * durur: kullanıcı /hesap'tan yeniden açabilir. Hesap silinmişse hiçbir şey
 * yapmaz; tekrarlansa da sonuç aynıdır.
 */
export async function disableNotifications(pool: Pool, userId: string): Promise<void> {
  await pool.query(
    `insert into user_settings (user_id, notify_reminder, notify_result)
     select id, false, false from "user" where id = $1
     on conflict (user_id) do update
       set notify_reminder = false, notify_result = false, updated_at = now()`,
    [userId],
  );
}

/**
 * Sağlayıcı "adres geri döndü" ya da "spam diye işaretlendi" dediğinde adresi
 * engeller: bu kullanıcıya bir daha bildirim gitmez (kuyruk engelliyi atlar).
 * İlk engel korunur (olay yeniden teslim edilirse tarih değişmez); kayıtlı
 * olmayan adres yok sayılır. Dönen: engellenen kullanıcı sayısı.
 */
export async function blockEmails(pool: Pool, emails: string[], reason: "bounce" | "complaint"): Promise<number> {
  const res = await pool.query(
    `insert into user_settings (user_id, email_blocked, email_blocked_at)
     select id, $2, now() from "user" where lower(email) = any($1::text[])
     on conflict (user_id) do update
       set email_blocked = excluded.email_blocked, email_blocked_at = excluded.email_blocked_at
       where user_settings.email_blocked is null`,
    [emails.map((e) => e.toLowerCase()), reason],
  );
  return res.rowCount ?? 0;
}

/**
 * Tercihlerin tamamını kaydeder: listede olmayan takipler silinir, yeniler
 * eklenir, ayar satırı yoksa açılır. Tek transaction: yarıda kalırsa hiçbir
 * şey değişmez.
 */
export async function savePreferences(pool: Pool, userId: string, prefs: Preferences): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("delete from bank_follows where user_id = $1 and bank_code <> all($2::text[])", [
      userId,
      prefs.banks,
    ]);
    await client.query(
      `insert into bank_follows (user_id, bank_code)
       select $1, unnest($2::text[])
       on conflict do nothing`,
      [userId, prefs.banks],
    );
    await client.query(
      `insert into user_settings (user_id, locale, notify_reminder, notify_result)
       values ($1, $2, $3, $4)
       on conflict (user_id) do update
         set locale = excluded.locale,
             notify_reminder = excluded.notify_reminder,
             notify_result = excluded.notify_result,
             updated_at = now()`,
      [userId, prefs.locale, prefs.notifyReminder, prefs.notifyResult],
    );
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}
