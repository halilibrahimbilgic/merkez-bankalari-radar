/**
 * Hesap veritabanının günlük bakımı (src/lib/account/cleanup.ts): 7 günde
 * doğrulanmamış hesaplar, süresi dolmuş oturum ve belirteçler, 90 günden
 * eski bildirim kayıtları, eski istek sınırı sayaçları silinir.
 *
 *   npm run accounts:cleanup
 *
 * ACCOUNTS_DATABASE_URL yoksa adım atlanır. Günlüğe yalnızca sayılar yazılır.
 */
import { config } from "dotenv";
import { cleanupAccounts } from "../src/lib/account/cleanup";
import { getAccountsPool } from "../src/lib/db";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const pool = getAccountsPool();
  if (!pool) {
    console.log("ACCOUNTS_DATABASE_URL yok — hesap bakımı atlandı.");
    return;
  }
  try {
    const r = await cleanupAccounts(pool, new Date());
    console.log(
      `Hesap bakımı: doğrulanmamış hesap ${r.unverifiedUsers}, oturum ${r.sessions}, belirteç ${r.verifications}, ` +
        `bildirim kaydı ${r.deliveries}, istek sayacı ${r.rateLimits} silindi.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  // Hata iletisi yeter; yığın izi bağlantı adresini taşıyabilir. Bağlantı
  // hatasının iletisi boş olabiliyor (AggregateError); o zaman kodu yazılır.
  const { message, code, name } = err as Error & { code?: string };
  console.error(`✗  hesap bakımı: ${message || code || name}`);
  process.exit(1);
});
