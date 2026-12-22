import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { blockEmails, disableNotifications, getPreferences, savePreferences } from "../../src/lib/account/preferences";
import { dueNotifications } from "../../src/lib/notify/due";
import { enqueue } from "../../src/lib/notify/outbox";
import type { Meeting } from "../../src/lib/types";
import { freshDb, NO_DB, type TestDb } from "./helpers";

let db: TestDb;

before(async () => {
  if (NO_DB) return;
  db = await freshDb();
  for (const id of ["ayse", "bora", "cem"]) {
    await db.pool.query(`insert into "user" (id, name, email, "emailVerified") values ($1, '', $2, true)`, [
      id,
      `${id}@example.com`,
    ]);
    await db.pool.query("insert into bank_follows (user_id, bank_code) values ($1, 'tcmb')", [id]);
  }
});
after(async () => {
  await db?.drop();
});

const settingsRows = async () => (await db.pool.query("select count(*)::int as n from user_settings")).rows[0].n;

test("çıkış: iki bildirim kapanır, takipler ve dil durur; diğer kullanıcı etkilenmez", { skip: NO_DB }, async () => {
  await savePreferences(db.pool, "ayse", { banks: ["tcmb", "fed"], notifyReminder: true, notifyResult: true, locale: "en" });
  await disableNotifications(db.pool, "ayse");
  // İkinci kez (posta istemcisi ve sayfa ikisi de basabilir): sonuç aynı.
  await disableNotifications(db.pool, "ayse");

  assert.deepEqual(await getPreferences(db.pool, "ayse", "tr"), {
    banks: ["fed", "tcmb"],
    notifyReminder: false,
    notifyResult: false,
    locale: "en",
    emailBlocked: null,
  });
  const bora = await getPreferences(db.pool, "bora", "tr");
  assert.equal(bora.notifyReminder && bora.notifyResult, true);
});

test("çıkış: ayar satırı olmayan kullanıcıda da çalışır; silinmiş hesapta hata vermez", { skip: NO_DB }, async () => {
  await disableNotifications(db.pool, "bora");
  assert.equal((await getPreferences(db.pool, "bora", "tr")).notifyResult, false);

  const before = await settingsRows();
  await disableNotifications(db.pool, "silinmis-hesap");
  assert.equal(await settingsRows(), before);
});

test("geri dönen adres engellenir ve o kullanıcıya bildirim satırı oluşmaz", { skip: NO_DB }, async () => {
  // Adres büyük harfle gelse de eşleşir; kayıtlı olmayan adres yok sayılır.
  assert.equal(await blockEmails(db.pool, ["Cem@Example.com", "yabanci@example.com"], "bounce"), 1);
  assert.equal((await getPreferences(db.pool, "cem", "tr")).emailBlocked, "bounce");

  const meeting: Meeting = {
    id: "tcmb-2026-12-24",
    bankCode: "tcmb",
    meetingAt: "2026-12-24T11:00:00.000Z",
    timeTbd: false,
    type: "rate_decision",
    status: "scheduled",
  };
  await enqueue(db.pool, dueNotifications([meeting], new Date("2026-12-23T05:00:00Z")));
  const queued = await db.pool.query("select user_id from email_deliveries");
  // ayse ve bora bildirimi kapattı, cem engelli.
  assert.deepEqual(queued.rows, []);
});

test("ilk engel korunur: olay yeniden gelirse neden ve tarih değişmez", { skip: NO_DB }, async () => {
  const first = await db.pool.query("select email_blocked_at from user_settings where user_id = 'cem'");
  assert.equal(await blockEmails(db.pool, ["cem@example.com"], "complaint"), 0);
  const second = await db.pool.query("select email_blocked, email_blocked_at from user_settings where user_id = 'cem'");
  assert.equal(second.rows[0].email_blocked, "bounce");
  assert.deepEqual(second.rows[0].email_blocked_at, first.rows[0].email_blocked_at);

  // Ayar satırı olan (bildirimi kapatmış) kullanıcı da engellenebilir.
  assert.equal(await blockEmails(db.pool, ["ayse@example.com"], "complaint"), 1);
  assert.equal((await getPreferences(db.pool, "ayse", "tr")).emailBlocked, "complaint");
});
