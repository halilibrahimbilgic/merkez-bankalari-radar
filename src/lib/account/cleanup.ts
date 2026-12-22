import type { Pool, PoolClient } from "pg";

/**
 * Hesap veritabanının günlük bakımı: saklama sürelerini uygular. Gizlilik
 * sayfasında yazan süreler buradaki sabitlerdir — yazıp uygulamamak, hiç
 * yazmamaktan kötüdür. Günlüğe yalnızca sayılar çıkar.
 */

/** Bu kadar günde doğrulanmayan hesap silinir (başkasının adresiyle açılmış kayıt birikmesin). */
export const UNVERIFIED_MAX_DAYS = 7;
/** Bildirim kuyruğu satırları (kime, hangi karar, ne zaman gitti) bu kadar gün saklanır. */
export const DELIVERY_MAX_DAYS = 90;

export interface CleanupResult {
  unverifiedUsers: number;
  sessions: number;
  verifications: number;
  deliveries: number;
  rateLimits: number;
}

export async function cleanupAccounts(db: Pool | PoolClient, now: Date): Promise<CleanupResult> {
  const run = async (sql: string, params: unknown[]) => (await db.query(sql, params)).rowCount ?? 0;
  return {
    // Zincirli silme hesabın oturum, takip ve ayar satırlarını da götürür.
    unverifiedUsers: await run(
      `delete from "user" where not "emailVerified" and "createdAt" < $1::timestamptz - make_interval(days => $2)`,
      [now, UNVERIFIED_MAX_DAYS],
    ),
    sessions: await run(`delete from "session" where "expiresAt" < $1`, [now]),
    verifications: await run(`delete from "verification" where "expiresAt" < $1`, [now]),
    deliveries: await run(
      "delete from email_deliveries where created_at < $1::timestamptz - make_interval(days => $2)",
      [now, DELIVERY_MAX_DAYS],
    ),
    // Sayaçlar bir günden eskiyse hiçbir pencereye girmez. lastRequest
    // milisaniyedir (kitaplık Date.now() yazar).
    rateLimits: await run(`delete from "rateLimit" where "lastRequest" < $1`, [now.getTime() - 86_400_000]),
  };
}
