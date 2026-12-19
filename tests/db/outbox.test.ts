import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createMemoryMailer, MailError, type Mailer, type MailMessage } from "../../src/lib/mail/mailer";
import { dueNotifications } from "../../src/lib/notify/due";
import { drain, enqueue, expire, MAX_ATTEMPTS, type DrainOptions } from "../../src/lib/notify/outbox";
import { signToken } from "../../src/lib/notify/unsubscribe";
import { SITE_URL } from "../../src/lib/site";
import type { Meeting } from "../../src/lib/types";
import { freshDb, NO_DB, type TestDb } from "./helpers";

let db: TestDb;
const SECRET = "test-secret";

// Gerçek takvimden (data/seed/meetings.json): TCMB 24 Aralık 2026, 14:00 TRT.
const TCMB: Meeting = {
  id: "tcmb-2026-12-24",
  bankCode: "tcmb",
  meetingAt: "2026-12-24T11:00:00.000Z",
  timeTbd: false,
  type: "rate_decision",
  status: "scheduled",
};
const TCMB_DONE: Meeting = { ...TCMB, status: "done", decisionRate: 34.5, previousRate: 37 };

/** Günlük işin saati, karardan bir gün önce. */
const DAY_BEFORE = new Date("2026-12-23T05:00:00Z");
/** Karardan yarım saat sonra (haber işi). */
const AFTER = new Date("2026-12-24T11:30:00Z");

before(async () => {
  if (NO_DB) return;
  db = await freshDb();
});
after(async () => {
  await db?.drop();
});

// Her test üç doğrulanmış TCMB takipçisiyle başlar; hesap sırası ayse, bora, cem.
beforeEach(async () => {
  if (NO_DB) return;
  await db.pool.query(`delete from "user"`);
  for (const [i, id] of ["ayse", "bora", "cem"].entries()) {
    await addUser(id, { createdAt: `2026-11-0${i + 1}T00:00:00Z` });
  }
});

async function addUser(id: string, { verified = true, createdAt = "2026-11-09T00:00:00Z", bank = "tcmb" } = {}) {
  await db.pool.query(`insert into "user" (id, name, email, "emailVerified", "createdAt") values ($1, '', $2, $3, $4)`, [
    id,
    `${id}@example.com`,
    verified,
    createdAt,
  ]);
  await db.pool.query("insert into bank_follows (user_id, bank_code) values ($1, $2)", [id, bank]);
}

async function rows(): Promise<Record<string, string>> {
  const res = await db.pool.query<{ user_id: string; kind: string; status: string }>(
    "select user_id, kind, status from email_deliveries order by user_id, kind",
  );
  return Object.fromEntries(res.rows.map((r) => [`${r.user_id}/${r.kind}`, r.status]));
}

const options = (mailer: Mailer, meetings: Meeting[], now: Date, over: Partial<DrainOptions> = {}): DrainOptions => ({
  mailer,
  due: dueNotifications(meetings, now),
  now,
  kinds: ["reminder", "result"],
  dailyCap: 90,
  unsubscribeSecret: SECRET,
  ...over,
});

test("enqueue iki kez çağrılınca satır sayısı değişmez", { skip: NO_DB }, async () => {
  const due = dueNotifications([TCMB], DAY_BEFORE);
  assert.equal(await enqueue(db.pool, due), 3);
  assert.equal(await enqueue(db.pool, due), 0);
  assert.deepEqual(await rows(), { "ayse/reminder": "pending", "bora/reminder": "pending", "cem/reminder": "pending" });
});

test("doğrulanmamış, anahtarı kapalı, engelli ya da başka bankayı izleyen kullanıcıya satır oluşmaz", { skip: NO_DB }, async () => {
  await addUser("dogrulanmamis", { verified: false });
  await addUser("fedci", { bank: "fed" });
  await db.pool.query("insert into user_settings (user_id, notify_reminder) values ('ayse', false)");
  await db.pool.query("insert into user_settings (user_id, email_blocked) values ('bora', 'bounce')");

  await enqueue(db.pool, dueNotifications([TCMB], DAY_BEFORE));
  assert.deepEqual(await rows(), { "cem/reminder": "pending" });

  // Anahtar türe göredir: hatırlatmayı kapatan sonucu yine alır.
  await enqueue(db.pool, dueNotifications([TCMB_DONE], AFTER));
  assert.deepEqual(await rows(), { "ayse/result": "pending", "cem/reminder": "pending", "cem/result": "pending" });
});

test("drain: üç bekleyen, üç gönderim, hepsi sent", { skip: NO_DB }, async () => {
  await enqueue(db.pool, dueNotifications([TCMB], DAY_BEFORE));
  const { mailer, sent } = createMemoryMailer();
  const res = await drain(db.pool, options(mailer, [TCMB], DAY_BEFORE));

  assert.deepEqual(res, { sent: 3, retry: 0, failed: 0, capped: 0 });
  // En eski hesap önce.
  assert.deepEqual(sent.map((m) => m.to), ["ayse@example.com", "bora@example.com", "cem@example.com"]);
  assert.match(sent[0].subject, /^Yarın: TCMB faiz kararı/);
  // Çıkış bağlantısı kişiye özeldir: gövdede onay sayfası, başlıkta tek tık ucu.
  const token = signToken("ayse", SECRET);
  assert.ok(sent[0].text.includes(`${SITE_URL}/abonelik?t=${token}`));
  assert.deepEqual(sent[0].headers, {
    "List-Unsubscribe": `<${SITE_URL}/api/unsubscribe?t=${token}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });
  assert.ok(!sent[1].text.includes(token));
  assert.match(sent[0].idempotencyKey!, /^delivery-\d+$/);
  assert.equal(new Set(sent.map((m) => m.idempotencyKey)).size, 3);

  // İkinci koşu: gönderilecek yok.
  assert.deepEqual(await drain(db.pool, options(mailer, [TCMB], DAY_BEFORE)), { sent: 0, retry: 0, failed: 0, capped: 0 });
  assert.equal(sent.length, 3);
});

test("e-posta kullanıcının dilinde gider", { skip: NO_DB }, async () => {
  await db.pool.query("insert into user_settings (user_id, locale) values ('bora', 'en')");
  await enqueue(db.pool, dueNotifications([TCMB_DONE], AFTER));
  const { mailer, sent } = createMemoryMailer();
  await drain(db.pool, options(mailer, [TCMB_DONE], AFTER));

  assert.equal(sent[0].subject, "TCMB faizi 250 baz puan indirdi: %34,50");
  assert.equal(sent[1].subject, "CBRT cut rates by 250 basis points: 34.50%");
});

test("geçici hata satırı bekletir, sonraki koşu yalnızca kalanı gönderir", { skip: NO_DB }, async () => {
  await enqueue(db.pool, dueNotifications([TCMB], DAY_BEFORE));
  const sent: MailMessage[] = [];
  let calls = 0;
  const flaky: Mailer = {
    async send(message) {
      if (++calls === 2) throw new MailError("Resend: HTTP 503", true);
      sent.push(message);
    },
  };

  assert.deepEqual(await drain(db.pool, options(flaky, [TCMB], DAY_BEFORE)), { sent: 2, retry: 1, failed: 0, capped: 0 });
  assert.deepEqual(await rows(), { "ayse/reminder": "sent", "bora/reminder": "pending", "cem/reminder": "sent" });
  const bora = await db.pool.query("select attempts, last_error from email_deliveries where user_id = 'bora'");
  assert.deepEqual(bora.rows[0], { attempts: 1, last_error: "Resend: HTTP 503" });

  assert.deepEqual(await drain(db.pool, options(flaky, [TCMB], DAY_BEFORE)), { sent: 1, retry: 0, failed: 0, capped: 0 });
  assert.deepEqual(sent.map((m) => m.to), ["ayse@example.com", "cem@example.com", "bora@example.com"]);
});

test("kalıcı hata doğrudan failed; geçici hata üçüncü denemede failed", { skip: NO_DB }, async () => {
  await enqueue(db.pool, dueNotifications([TCMB], DAY_BEFORE));
  const failing: Mailer = {
    async send({ to }) {
      if (to.startsWith("ayse")) throw new MailError("Resend: HTTP 422 validation_error", false);
      if (to.startsWith("bora")) throw new MailError("Resend: HTTP 503", true);
      // Bilinmeyen hata: iletisi adres taşıyabilir, yalnızca adı saklanır.
      throw new TypeError(`${to} gönderilemedi`);
    },
  };

  const first = await drain(db.pool, options(failing, [TCMB], DAY_BEFORE));
  assert.deepEqual(first, { sent: 0, retry: 1, failed: 2, capped: 0 });
  for (let i = 1; i < MAX_ATTEMPTS; i++) await drain(db.pool, options(failing, [TCMB], DAY_BEFORE));

  assert.deepEqual(await rows(), { "ayse/reminder": "failed", "bora/reminder": "failed", "cem/reminder": "failed" });
  const errors = await db.pool.query("select user_id, attempts, last_error from email_deliveries order by user_id");
  assert.deepEqual(errors.rows, [
    { user_id: "ayse", attempts: 1, last_error: "Resend: HTTP 422 validation_error" },
    { user_id: "bora", attempts: MAX_ATTEMPTS, last_error: "Resend: HTTP 503" },
    { user_id: "cem", attempts: 1, last_error: "TypeError" },
  ]);
});

test("günlük tavan 2 iken üç bekleyenden ikisi gider; ertesi gün kalan", { skip: NO_DB }, async () => {
  await enqueue(db.pool, dueNotifications([TCMB], DAY_BEFORE));
  const { mailer, sent } = createMemoryMailer();

  assert.deepEqual(await drain(db.pool, options(mailer, [TCMB], DAY_BEFORE, { dailyCap: 2 })), {
    sent: 2,
    retry: 0,
    failed: 0,
    capped: 1,
  });
  assert.deepEqual(await rows(), { "ayse/reminder": "sent", "bora/reminder": "sent", "cem/reminder": "pending" });

  // Aynı gün ikinci koşu: tavan dolu (son 24 saatte gidenler sayılır).
  const later = new Date(DAY_BEFORE.getTime() + 3_600_000);
  assert.equal((await drain(db.pool, options(mailer, [TCMB], later, { dailyCap: 2 }))).sent, 0);

  // Karar sabahı, 24 saat sonra: hatırlatma hâlâ geçerli, tavan boşalmış.
  const nextDay = new Date("2026-12-24T05:30:00Z");
  assert.equal((await drain(db.pool, options(mailer, [TCMB], nextDay, { dailyCap: 2 }))).sent, 1);
  assert.match(sent[2].subject, /^Bugün: TCMB faiz kararı/);
});

test("yalnızca istenen tür gönderilir", { skip: NO_DB }, async () => {
  // Karar günü sabahı kuyruğa giren hatırlatma, karardan sonra hâlâ bekliyor olsun.
  await enqueue(db.pool, dueNotifications([TCMB], DAY_BEFORE));
  await enqueue(db.pool, dueNotifications([TCMB_DONE], AFTER));
  const { mailer, sent } = createMemoryMailer();
  await drain(db.pool, options(mailer, [TCMB_DONE], AFTER, { kinds: ["result"] }));

  assert.equal(sent.length, 3);
  assert.ok(sent.every((m) => m.subject.startsWith("TCMB faizi")));
});

test("expire: saati geçmiş hatırlatma ve 24 saati aşmış sonuç skipped olur", { skip: NO_DB }, async () => {
  await enqueue(db.pool, dueNotifications([TCMB], DAY_BEFORE));
  // Zamanı gelmişken dokunulmaz.
  assert.equal(await expire(db.pool, dueNotifications([TCMB], DAY_BEFORE)), 0);

  await enqueue(db.pool, dueNotifications([TCMB_DONE], AFTER));
  assert.equal(await expire(db.pool, dueNotifications([TCMB_DONE], AFTER)), 3);
  assert.deepEqual(await rows(), {
    "ayse/reminder": "skipped",
    "ayse/result": "pending",
    "bora/reminder": "skipped",
    "bora/result": "pending",
    "cem/reminder": "skipped",
    "cem/result": "pending",
  });

  const twoDaysLater = new Date("2026-12-26T05:00:00Z");
  assert.equal(await expire(db.pool, dueNotifications([TCMB_DONE], twoDaysLater)), 3);
  assert.ok(Object.values(await rows()).every((s) => s === "skipped"));
});

test("expire: kuyruktayken takibi bırakan, anahtarı kapatan ya da engellenen elenir; gönderilmiş satıra dokunulmaz", { skip: NO_DB }, async () => {
  const due = dueNotifications([TCMB], DAY_BEFORE);
  await enqueue(db.pool, due);
  await db.pool.query("update email_deliveries set status = 'sent', sent_at = now() where user_id = 'cem'");

  await db.pool.query("delete from bank_follows where user_id = 'ayse'");
  await db.pool.query("insert into user_settings (user_id, notify_reminder) values ('bora', false)");
  await db.pool.query("insert into user_settings (user_id, email_blocked) values ('cem', 'complaint')");

  assert.equal(await expire(db.pool, due), 2);
  assert.deepEqual(await rows(), { "ayse/reminder": "skipped", "bora/reminder": "skipped", "cem/reminder": "sent" });
});

test("günlük sızıntı: gönderim sırasında günlüğe hiçbir şey yazılmaz", { skip: NO_DB }, async () => {
  const due = dueNotifications([TCMB], DAY_BEFORE);
  const lines: string[] = [];
  const original = { log: console.log, error: console.error, warn: console.warn };
  console.log = console.error = console.warn = (...args: unknown[]) => void lines.push(args.join(" "));
  try {
    await enqueue(db.pool, due);
    await expire(db.pool, due);
    const failing: Mailer = {
      async send({ to }) {
        if (to.startsWith("bora")) throw new Error(`${to} reddedildi`);
      },
    };
    await drain(db.pool, options(failing, [TCMB], DAY_BEFORE));
  } finally {
    Object.assign(console, original);
  }

  assert.deepEqual(lines, []);
  // Hata sütununa da adres girmez.
  const errors = await db.pool.query<{ last_error: string }>("select last_error from email_deliveries where last_error is not null");
  assert.deepEqual(errors.rows, [{ last_error: "Error" }]);
});
