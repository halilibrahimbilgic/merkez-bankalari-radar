/**
 * Göçleri uygulayan ortak mantık: `db:migrate` betiği ve veritabanı testleri
 * (tests/db) aynı fonksiyonu çağırır, böylece testin kurduğu şema üretimde
 * kurulanla aynı yoldan geçer.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";

const DIR = path.join(process.cwd(), "db", "migrations");

/**
 * db/migrations/*.sql dosyalarını sırayla uygular; uygulananların adını döner.
 *
 * Her dosya tek bir transaction içinde çalışır ve adı schema_migrations'a
 * yazılır; ikinci çalıştırmada atlanır. Dosya içeriği değişse bile yeniden
 * uygulanmaz — uygulanmış bir göçü düzenlemek yerine yeni bir dosya ekleyin,
 * aksi halde geliştirme ve üretim şemaları sessizce ayrışır.
 *
 * Bir göç hata verirse geri alınır ve "<dosya> → <ileti>" ile fırlatılır;
 * ondan öncekiler uygulanmış kalır.
 */
export async function applyMigrations(
  pool: Pool,
  log: (line: string) => void = () => {},
): Promise<string[]> {
  // Çalıştırıcı kendi defterini kurar: 001_init.sql de aynı tabloyu
  // "if not exists" ile tanımlar, böylece şema dosyası tek başına da
  // (psql ile elle) uygulanabilir kalır.
  await pool.query(`
    create table if not exists schema_migrations (
      version    text primary key,
      applied_at timestamptz not null default now()
    )
  `);

  const { rows } = await pool.query<{ version: string }>(
    "select version from schema_migrations",
  );
  const applied = new Set(rows.map((r) => r.version));

  const files = (await readdir(DIR)).filter((f) => f.endsWith(".sql")).sort();
  const done: string[] = [];

  for (const file of files) {
    if (applied.has(file)) {
      log(`· ${file} (zaten uygulanmış)`);
      continue;
    }

    const sql = await readFile(path.join(DIR, file), "utf8");
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into schema_migrations (version) values ($1)", [
        file,
      ]);
      await client.query("commit");
      log(`✓ ${file}`);
      done.push(file);
    } catch (err) {
      await client.query("rollback");
      throw new Error(`${file} → ${(err as Error).message}`);
    } finally {
      client.release();
    }
  }

  return done;
}
