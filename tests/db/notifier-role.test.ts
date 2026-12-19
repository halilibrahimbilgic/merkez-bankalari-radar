import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";
import { cleanupAccounts } from "../../src/lib/account/cleanup";
import { createMemoryMailer } from "../../src/lib/mail/mailer";
import { dueNotifications } from "../../src/lib/notify/due";
import { drain, enqueue, expire, pendingCounts } from "../../src/lib/notify/outbox";
import type { Meeting } from "../../src/lib/types";
import { freshDb, NO_DB, TEST_DATABASE_URL, type TestDb } from "./helpers";

/**
 * Cron'un dar yetkili rolü (db/roles/notifier.sql): iki betiğin sorguları bu
 * rolle çalışmalı, şifre karması ve oturum belirteci okunamamalı.
 */
let db: TestDb;
let asNotifier: Pool;
// Roller veritabanı kümesinde ortaktır; ad çakışmasın.
const ROLE = `notifier_test_${randomBytes(4).toString("hex")}`;

const TCMB: Meeting = {
  id: "tcmb-2026-12-24",
  bankCode: "tcmb",
  meetingAt: "2026-12-24T11:00:00.000Z",
  timeTbd: false,
  type: "rate_decision",
  status: "scheduled",
};
const NOW = new Date("2026-12-23T05:00:00Z");

before(async () => {
  if (NO_DB) return;
  db = await freshDb();
  const schema = (await db.pool.query<{ s: string }>("select current_schema() as s")).rows[0].s;

  await db.pool.query(`create role ${ROLE}`);
  // Üretimde tablolar public şemasındadır (herkes kullanabilir); test şeması için açıkça.
  await db.pool.query(`grant usage on schema ${schema} to ${ROLE}`);
  const grants = await readFile(path.join(process.cwd(), "db", "roles", "notifier.sql"), "utf8");
  await db.pool.query(grants.replace(/\bto notifier\b/g, `to ${ROLE}`));

  asNotifier = new Pool({
    connectionString: TEST_DATABASE_URL,
    max: 1,
    options: `-c search_path=${schema} -c role=${ROLE}`,
  });

  await db.pool.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt") values
       ('ayse', '', 'ayse@example.com', true, '2026-11-01'),
       ('eski', '', 'eski@example.com', false, '2026-12-01')`,
  );
  await db.pool.query("insert into bank_follows (user_id, bank_code) values ('ayse', 'tcmb')");
  await db.pool.query(
    `insert into "account" (id, "accountId", "providerId", "userId", password, "updatedAt")
     values ('acc', 'ayse', 'credential', 'ayse', 'gizli-karma', now())`,
  );
  await db.pool.query(
    `insert into "session" (id, "expiresAt", token, "updatedAt", "userId") values
       ('s1', '2026-12-01', 'gizli-belirtec-1', now(), 'ayse'),
       ('s2', '2027-01-15', 'gizli-belirtec-2', now(), 'ayse')`,
  );
});
after(async () => {
  await asNotifier?.end();
  if (db) await db.pool.query(`drop owned by ${ROLE}; drop role ${ROLE}`);
  await db?.drop();
});

test("bildirim betiğinin sorguları dar yetkili rolle çalışır", { skip: NO_DB }, async () => {
  const due = dueNotifications([TCMB], NOW);
  assert.equal(await enqueue(asNotifier, due), 1);
  assert.equal(await expire(asNotifier, due), 0);
  assert.deepEqual(await pendingCounts(asNotifier), { reminder: 1, result: 0 });

  const { mailer, sent } = createMemoryMailer();
  const res = await drain(asNotifier, {
    mailer,
    due,
    now: NOW,
    kinds: ["reminder"],
    dailyCap: 90,
    unsubscribeSecret: "test",
  });
  assert.equal(res.sent, 1);
  assert.equal(sent[0].to, "ayse@example.com");
});

test("bakım betiği dar yetkili rolle çalışır; hesap silinince zincirli satırlar da gider", { skip: NO_DB }, async () => {
  const r = await cleanupAccounts(asNotifier, NOW);
  assert.equal(r.unverifiedUsers, 1);
  assert.equal(r.sessions, 1);
});

test("rol şifre karmasını, oturum belirtecini ve doğrulama değerini okuyamaz; ayar değiştiremez", { skip: NO_DB }, async () => {
  const denied = (sql: string) => assert.rejects(asNotifier.query(sql), /permission denied/, sql);
  await denied(`select password from "account"`);
  await denied(`select * from "account"`);
  await denied(`select token from "session"`);
  await denied(`select * from "session"`);
  await denied(`select value from "verification"`);
  await denied(`select * from "user"`);
  await denied(`update "user" set email = 'x@example.com'`);
  await denied(`update user_settings set email_blocked = null`);
  await denied(`delete from bank_follows`);
  await denied(`insert into "session" (id, "expiresAt", token, "updatedAt", "userId") values ('x', now(), 't', now(), 'ayse')`);
});
