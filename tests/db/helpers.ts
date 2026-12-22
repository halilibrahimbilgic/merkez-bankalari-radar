import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { applyMigrations } from "../../scripts/migrations";

/**
 * Veritabanı testleri gerçek Postgres ister: TEST_DATABASE_URL.
 * Tanımlı değilse testler atlanır (`{ skip: NO_DB }`) — `npm test` ve
 * Postgres kurmamış biri bundan etkilenmez. CI'da servis kabı sağlar.
 *
 *   TEST_DATABASE_URL=postgres://localhost:5432/postgres npm run test:db
 */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const NO_DB = TEST_DATABASE_URL ? false : "TEST_DATABASE_URL tanımlı değil";

export interface TestDb {
  pool: Pool;
  /** Şemayı düşürür ve bağlantıları kapatır; testin `after`'ında çağrılır. */
  drop: () => Promise<void>;
}

/**
 * Rastgele adlı boş bir şema açar ve havuzu ona bağlar. Her test dosyası
 * kendi şemasında çalışır: dosyalar birbirini etkilemez, veritabanında iz
 * kalmaz. `migrate: false` göçleri uygulamadan döner.
 */
export async function freshDb({ migrate = true } = {}): Promise<TestDb> {
  const schema = `test_${randomBytes(6).toString("hex")}`;
  const admin = new Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
  await admin.query(`create schema ${schema}`);

  // search_path bağlantı başına ayardır; havuzun her bağlantısına uygulanır.
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    max: 3,
    options: `-c search_path=${schema}`,
  });
  if (migrate) await applyMigrations(pool);

  return {
    pool,
    drop: async () => {
      await pool.end();
      await admin.query(`drop schema ${schema} cascade`);
      await admin.end();
    },
  };
}
