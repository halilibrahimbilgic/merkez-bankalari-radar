import { Pool } from "pg";

/**
 * Veritabanı isteğe bağlıdır: DATABASE_URL yoksa uygulama
 * data/seed/*.json dosyalarından okur. Bu sayede arayüz
 * Supabase/Neon kurulumunu beklemeden çalışır.
 *
 * DATABASE_URL tanımlıysa TÜM okuma modülleri (toplantılar, konuşmalar,
 * güncel faizler, olasılıklar) veritabanından okur — karışık durum yok.
 * Şemayı kurmak için: npm run db:migrate && npm run db:import
 */
let pool: Pool | null | undefined;

export function getPool(): Pool | null {
  if (pool !== undefined) return pool;

  const url = process.env.DATABASE_URL;
  if (!url) {
    pool = null;
    return pool;
  }

  pool = new Pool({
    connectionString: url,
    max: 5,
    // Sertifika doğrulanır (sistem CA'larıyla): `rejectUnauthorized: false`
    // araya girene açıktı. Sağlayıcının sertifikası sistem CA'larında yoksa
    // bağlantı hata verir — sessizce açık kalmaz; çözüm `{ ca: ... }`.
    ssl: url.includes("localhost") ? undefined : true,
  });
  return pool;
}

/**
 * Kullanıcı verisinin (hesap, takip, bildirim kuyruğu) havuzu — ayrı değişken:
 * ACCOUNTS_DATABASE_URL. DATABASE_URL kullanılamaz, çünkü o tanımlanınca
 * içerik de Postgres'ten okunur; üretimde içerik data/seed'den gelir ve hesap
 * veritabanındaki içerik tabloları boştur — site boşalırdı.
 *
 * Tanımlı değilse hesap özelliği kapalıdır (null): sayfalar 404 verir, cron
 * adımı atlanır. İçerik sayfaları bu havuza hiç dokunmaz; veritabanı
 * ulaşılamaz olsa da takvim ve kararlar çalışır (BACKEND_SPEC.md §0).
 */
let accountsPool: Pool | null | undefined;

/** Hesap özelliği açık mı — sayfalar kapalıyken 404 verir (bağlantı açmadan sorar). */
export function accountsEnabled(): boolean {
  return Boolean(process.env.ACCOUNTS_DATABASE_URL);
}

export function getAccountsPool(): Pool | null {
  if (accountsPool !== undefined) return accountsPool;

  const url = process.env.ACCOUNTS_DATABASE_URL;
  if (!url) {
    accountsPool = null;
    return accountsPool;
  }

  accountsPool = new Pool({
    connectionString: url,
    // Sunucusuz ortamda her fonksiyon örneği kendi havuzunu açar; küçük tutulur
    // ve sağlayıcının havuzlu (PgBouncer) adresi kullanılır.
    max: 3,
    ssl: url.includes("localhost") ? undefined : true,
  });
  return accountsPool;
}
