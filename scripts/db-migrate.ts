/**
 * db/migrations/*.sql dosyalarını sırayla uygular (mantık: ./migrations.ts).
 *
 *   DATABASE_URL=postgres://... npm run db:migrate
 *
 * Hesap veritabanı için adres ACCOUNTS_DATABASE_URL_DIRECT'tir ve önceliklidir:
 * göçler havuzlu (PgBouncer) adres yerine doğrudan bağlantıdan uygulanır.
 * Tek göç dizisi iki veritabanında da aynıdır; hesap veritabanında içerik
 * tabloları boş kalır (içerik data/seed'den okunur, bkz. src/lib/db.ts).
 */
import { config } from "dotenv";
import { Pool } from "pg";
import { applyMigrations } from "./migrations";

// Diğer betikler gibi .env.local'dan okur (yalnızca .env'e bakıyordu);
// kabukta verilen değer önceliklidir.
config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const url = process.env.ACCOUNTS_DATABASE_URL_DIRECT ?? process.env.DATABASE_URL;
  if (!url) {
    console.error("ACCOUNTS_DATABASE_URL_DIRECT ya da DATABASE_URL tanımlı değil.");
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: url,
    // Sertifika doğrulanır (src/lib/db.ts ile aynı kural): kullanıcı verisi
    // taşıyan bağlantıda `rejectUnauthorized: false` araya girene açıktı.
    ssl: url.includes("localhost") ? undefined : true,
  });

  try {
    const done = await applyMigrations(pool, console.log);
    console.log(done.length === 0 ? "Şema güncel." : `${done.length} göç uygulandı.`);
  } catch (err) {
    console.error(`✗ ${(err as Error).message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
