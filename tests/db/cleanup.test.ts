import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { cleanupAccounts } from "../../src/lib/account/cleanup";
import { freshDb, NO_DB, type TestDb } from "./helpers";

let db: TestDb;
const NOW = new Date("2026-12-23T05:00:00Z");
const ids = async (sql: string) => (await db.pool.query<{ id: string }>(sql)).rows.map((r) => r.id);

before(async () => {
  if (NO_DB) return;
  db = await freshDb();
  // 8 gün önce açılmış doğrulanmamış hesap silinir; 6 günlük ve doğrulanmış eski hesap kalır.
  await db.pool.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt") values
       ('dogrulanmis', '', 'a@example.com', true,  '2026-01-01'),
       ('yeni',        '', 'b@example.com', false, '2026-12-17T06:00:00Z'),
       ('eski',        '', 'c@example.com', false, '2026-12-15T04:00:00Z')`,
  );
  await db.pool.query("insert into bank_follows (user_id, bank_code) values ('eski', 'fed'), ('dogrulanmis', 'fed')");
  await db.pool.query(
    `insert into "session" (id, "expiresAt", token, "updatedAt", "userId") values
       ('dolmus', '2026-12-23T04:59:00Z', 't1', now(), 'dogrulanmis'),
       ('gecerli', '2026-12-23T05:01:00Z', 't2', now(), 'dogrulanmis')`,
  );
  await db.pool.query(
    `insert into "verification" (id, identifier, value, "expiresAt") values
       ('dolmus', 'x', 'v', '2026-12-22'), ('gecerli', 'y', 'v', '2026-12-24')`,
  );
  await db.pool.query(
    `insert into email_deliveries (user_id, meeting_id, kind, status, created_at) values
       ('dogrulanmis', 'fed-2026-09-16', 'result', 'sent', '2026-09-16T18:30:00Z'),
       ('dogrulanmis', 'fed-2026-10-28', 'result', 'sent', '2026-10-28T18:30:00Z')`,
  );
  await db.pool.query(`insert into "rateLimit" (id, key, count, "lastRequest") values ('eski', 'k1', 3, $1), ('taze', 'k2', 1, $2)`, [
    NOW.getTime() - 25 * 3_600_000,
    NOW.getTime() - 3_600_000,
  ]);
});
after(async () => {
  await db?.drop();
});

test("saklama süresi dolan satırlar silinir, diğerleri kalır", { skip: NO_DB }, async () => {
  assert.deepEqual(await cleanupAccounts(db.pool, NOW), {
    unverifiedUsers: 1,
    sessions: 1,
    verifications: 1,
    deliveries: 1,
    rateLimits: 1,
  });

  assert.deepEqual(await ids(`select id from "user" order by id`), ["dogrulanmis", "yeni"]);
  assert.deepEqual(await ids(`select id from "session"`), ["gecerli"]);
  assert.deepEqual(await ids(`select id from "verification"`), ["gecerli"]);
  assert.deepEqual(await ids(`select meeting_id as id from email_deliveries`), ["fed-2026-10-28"]);
  assert.deepEqual(await ids(`select id from "rateLimit"`), ["taze"]);
  // Silinen hesabın takibi de gitti, diğerininki duruyor.
  assert.deepEqual(await ids("select user_id as id from bank_follows"), ["dogrulanmis"]);
});

test("ikinci koşuda silinecek bir şey yok", { skip: NO_DB }, async () => {
  assert.deepEqual(await cleanupAccounts(db.pool, NOW), {
    unverifiedUsers: 0,
    sessions: 0,
    verifications: 0,
    deliveries: 0,
    rateLimits: 0,
  });
});
