import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { getPreferences, savePreferences, type Preferences } from "../../src/lib/account/preferences";
import { freshDb, NO_DB, type TestDb } from "./helpers";

let db: TestDb;

before(async () => {
  if (NO_DB) return;
  db = await freshDb();
  for (const id of ["ayse", "bora"]) {
    await db.pool.query(
      `insert into "user" (id, name, email, "emailVerified") values ($1, '', $2, true)`,
      [id, `${id}@example.com`],
    );
  }
});
after(async () => {
  await db?.drop();
});

const prefs = (over: Partial<Preferences> = {}): Preferences => ({
  banks: ["fed", "tcmb"],
  notifyReminder: true,
  notifyResult: true,
  locale: "tr",
  ...over,
});

test("kayıt yokken varsayılanlar: banka yok, bildirimler açık, dil sayfanınki", { skip: NO_DB }, async () => {
  assert.deepEqual(await getPreferences(db.pool, "ayse", "en"), {
    banks: [],
    notifyReminder: true,
    notifyResult: true,
    locale: "en",
    emailBlocked: null,
  });
});

test("kaydedilen tercih geri okunur", { skip: NO_DB }, async () => {
  await savePreferences(db.pool, "ayse", prefs({ notifyResult: false, locale: "en" }));
  assert.deepEqual(await getPreferences(db.pool, "ayse", "tr"), {
    banks: ["fed", "tcmb"],
    notifyReminder: true,
    notifyResult: false,
    // Kayıtlı dil, sayfanın diline üstün gelir.
    locale: "en",
    emailBlocked: null,
  });
});

test("tam liste uygulanır: eksilen silinir, eklenen eklenir", { skip: NO_DB }, async () => {
  await savePreferences(db.pool, "ayse", prefs({ banks: ["tcmb", "boj"] }));
  assert.deepEqual((await getPreferences(db.pool, "ayse", "tr")).banks, ["tcmb", "boj"]);

  // Aynı istek ikinci kez: sonuç aynı, takip tarihi korunur.
  const first = await db.pool.query("select created_at from bank_follows where user_id = 'ayse' and bank_code = 'tcmb'");
  await savePreferences(db.pool, "ayse", prefs({ banks: ["tcmb", "boj"] }));
  const second = await db.pool.query("select created_at from bank_follows where user_id = 'ayse' and bank_code = 'tcmb'");
  assert.deepEqual(second.rows, first.rows);

  await savePreferences(db.pool, "ayse", prefs({ banks: [] }));
  assert.deepEqual((await getPreferences(db.pool, "ayse", "tr")).banks, []);
});

test("bir kullanıcının kaydı diğerini etkilemez", { skip: NO_DB }, async () => {
  await savePreferences(db.pool, "ayse", prefs({ banks: ["fed"] }));
  await savePreferences(db.pool, "bora", prefs({ banks: ["ecb", "rba"], notifyReminder: false }));
  await savePreferences(db.pool, "ayse", prefs({ banks: [] }));

  const bora = await getPreferences(db.pool, "bora", "tr");
  assert.deepEqual(bora.banks, ["ecb", "rba"]);
  assert.equal(bora.notifyReminder, false);
});

test("geçersiz banka kodu hiçbir şeyi değiştirmez (transaction geri alınır)", { skip: NO_DB }, async () => {
  await savePreferences(db.pool, "ayse", prefs({ banks: ["fed"], notifyReminder: true }));

  // Doğrulamayı atlayan bir çağrı: veritabanındaki yabancı anahtar son hattır.
  const bad = { ...prefs({ notifyReminder: false }), banks: ["boe", "snb"] } as unknown as Preferences;
  await assert.rejects(savePreferences(db.pool, "ayse", bad));

  const now = await getPreferences(db.pool, "ayse", "tr");
  assert.deepEqual(now.banks, ["fed"], "silme de geri alınmalı");
  assert.equal(now.notifyReminder, true);
});

test("engellenen adres tercihlerle birlikte okunur", { skip: NO_DB }, async () => {
  await db.pool.query("update user_settings set email_blocked = 'bounce', email_blocked_at = now() where user_id = 'bora'");
  assert.equal((await getPreferences(db.pool, "bora", "tr")).emailBlocked, "bounce");
  // Tercih kaydetmek engeli kaldırmaz.
  await savePreferences(db.pool, "bora", prefs());
  assert.equal((await getPreferences(db.pool, "bora", "tr")).emailBlocked, "bounce");
});

test("hesap silinince takipler ve ayarlar da gider", { skip: NO_DB }, async () => {
  await db.pool.query(`delete from "user" where id = 'bora'`);
  const left = await db.pool.query(
    `select (select count(*)::int from bank_follows where user_id = 'bora') as follows,
            (select count(*)::int from user_settings where user_id = 'bora') as settings`,
  );
  assert.deepEqual(left.rows[0], { follows: 0, settings: 0 });
});
