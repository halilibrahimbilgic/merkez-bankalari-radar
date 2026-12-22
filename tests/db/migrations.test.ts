import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { applyMigrations } from "../../scripts/migrations";
import { freshDb, NO_DB, type TestDb } from "./helpers";

const FILES = readdirSync(path.join(process.cwd(), "db", "migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort();

let db: TestDb;
before(async () => {
  if (!NO_DB) db = await freshDb({ migrate: false });
});
after(async () => {
  await db?.drop();
});

test("göçler boş veritabanına sırayla kurulur", { skip: NO_DB }, async () => {
  assert.deepEqual(await applyMigrations(db.pool), FILES);

  const { rows } = await db.pool.query<{ version: string }>(
    "select version from schema_migrations order by version",
  );
  assert.deepEqual(rows.map((r) => r.version), FILES);
});

test("ikinci çalıştırma hiçbir şey uygulamaz", { skip: NO_DB }, async () => {
  assert.deepEqual(await applyMigrations(db.pool), []);
});

// Hesap tablolarının yabancı anahtarı bu altı koda bağlanacak (bank_follows).
test("central_banks altı banka kodunu taşır", { skip: NO_DB }, async () => {
  const { rows } = await db.pool.query<{ code: string }>(
    "select code from central_banks order by code",
  );
  assert.deepEqual(rows.map((r) => r.code), ["boe", "boj", "ecb", "fed", "rba", "tcmb"]);
});
