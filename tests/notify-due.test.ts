import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml } from "../src/lib/mail/layout";
import { dueNotifications } from "../src/lib/notify/due";
import { reminderEmail, resultEmail } from "../src/lib/notify/emails";
import { SITE_URL } from "../src/lib/site";
import type { Meeting } from "../src/lib/types";

// Gerçek takvimden (data/seed/meetings.json, Kasım 2026).
const meeting = (id: string, meetingAt: string, extra: Partial<Meeting> = {}): Meeting => ({
  id,
  bankCode: id.split("-")[0] as Meeting["bankCode"],
  meetingAt,
  timeTbd: false,
  type: "rate_decision",
  status: "scheduled",
  ...extra,
});

const FED_DEC = meeting("fed-2026-12-09", "2026-12-09T19:00:00.000Z"); // 22:00 TRT (EST)
const RBA_DEC = meeting("rba-2026-12-08", "2026-12-08T03:30:00.000Z"); // 06:30 TRT
const BOJ_DEC = meeting("boj-2026-12-18", "2026-12-18T03:00:00.000Z", { timeTbd: true });
const BOE_NOV = meeting("boe-2026-11-05", "2026-11-05T12:00:00.000Z", { status: "done", decisionRate: 4, previousRate: 3.75 });
const FED_SEP = meeting("fed-2026-09-16", "2026-09-16T18:00:00.000Z", {
  status: "done",
  decisionRate: 4,
  decisionRateLower: 3.75,
  previousRate: 3.75,
});

const keys = (meetings: Meeting[], now: string) =>
  dueNotifications(meetings, new Date(now)).map((d) => `${d.meeting.id}:${d.kind}`);

test("hatırlatma: yarınki karar ve bugünkü, saati geçmemiş karar", () => {
  // Günlük iş 08:00 TRT'de (05:00 UTC) çalışır.
  assert.deepEqual(keys([FED_DEC], "2026-12-08T05:00:00Z"), ["fed-2026-12-09:reminder"]);
  assert.deepEqual(keys([FED_DEC], "2026-12-09T05:00:00Z"), ["fed-2026-12-09:reminder"]);
  // İki gün önce erken, saati geçince geç.
  assert.deepEqual(keys([FED_DEC], "2026-12-07T05:00:00Z"), []);
  assert.deepEqual(keys([FED_DEC], "2026-12-09T19:00:00Z"), []);
});

test("hatırlatma: sabah 08:00'den önce açıklanan karar bir gün önce yakalanır", () => {
  assert.deepEqual(keys([RBA_DEC], "2026-12-07T05:00:00Z"), ["rba-2026-12-08:reminder"]);
  // Karar günü sabahı iş çalıştığında RBA çoktan açıklamıştır.
  assert.deepEqual(keys([RBA_DEC], "2026-12-08T05:00:00Z"), []);
});

test("gün sınırı Türkiye saatine göredir", () => {
  // 21:30 UTC, Türkiye'de ertesi günün 00:30'udur.
  const late = meeting("fed-2026-12-09", "2026-12-09T21:30:00.000Z");
  assert.deepEqual(keys([late], "2026-12-08T05:00:00Z"), []); // TRT'de 10 Aralık: yarın değil
  assert.deepEqual(keys([late], "2026-12-09T05:00:00Z"), ["fed-2026-12-09:reminder"]);
  // "Şimdi" de TRT'ye çevrilir: 8 Aralık 21:30 UTC, TRT'de 9 Aralık'tır.
  assert.deepEqual(keys([late], "2026-12-08T21:30:00Z"), ["fed-2026-12-09:reminder"]);
});

test("sonuç: oran dolu ve 24 saatten taze", () => {
  assert.deepEqual(keys([BOE_NOV], "2026-11-05T14:00:00Z"), ["boe-2026-11-05:result"]);
  assert.deepEqual(keys([BOE_NOV], "2026-11-06T13:00:00Z"), []); // 25 saat sonra
  // Oran gelmediyse (bekleyen karar) sonuç yok.
  const pending = { ...BOE_NOV, decisionRate: undefined, previousRate: undefined };
  assert.deepEqual(keys([pending], "2026-11-05T14:00:00Z"), []);
});

test("iptal edilen toplantı için hiçbir şey gitmez", () => {
  assert.deepEqual(keys([{ ...FED_DEC, status: "cancelled" }], "2026-12-08T05:00:00Z"), []);
  assert.deepEqual(keys([{ ...BOE_NOV, status: "cancelled" }], "2026-11-05T14:00:00Z"), []);
});

test("aynı koşuda birden çok bildirim toplantı sırasıyla döner", () => {
  const boeDec = meeting("boe-2026-12-17", "2026-12-17T12:00:00.000Z");
  const ecbDec = meeting("ecb-2026-12-17", "2026-12-17T13:15:00.000Z");
  assert.deepEqual(keys([BOJ_DEC, ecbDec, boeDec], "2026-12-17T05:00:00Z"), [
    "boe-2026-12-17:reminder",
    "ecb-2026-12-17:reminder",
    "boj-2026-12-18:reminder",
  ]);
});

const UNSUB = "https://www.faizradar.com/api/unsubscribe?t=abc.def&k=1";
const input = (m: Meeting, now: string, lang: "tr" | "en") => ({ lang, meeting: m, now: new Date(now), unsubscribeUrl: UNSUB });

test("hatırlatma e-postası: konu, saat ve karar sayfası", () => {
  const tr = reminderEmail(input(FED_DEC, "2026-12-08T05:00:00Z", "tr"));
  assert.equal(tr.subject, "Yarın: Fed faiz kararı — 09 Aralık 2026, 22:00 TRT");
  assert.ok(tr.text.includes(`${SITE_URL}/karar/fed-2026-12-09?utm_source=email`));

  const en = reminderEmail(input(FED_DEC, "2026-12-09T05:00:00Z", "en"));
  assert.equal(en.subject, "Today: Fed rate decision — 9 December 2026, 22:00 TRT");
  assert.ok(en.text.includes(`${SITE_URL}/en/karar/fed-2026-12-09?utm_source=email`));
});

test("saati duyurulmayan kararda (BoJ) saat yazılmaz", () => {
  const tr = reminderEmail(input(BOJ_DEC, "2026-12-17T05:00:00Z", "tr"));
  assert.equal(tr.subject, "Yarın: BoJ faiz kararı — 18 Aralık 2026 (saat açıklanmadı)");
  const en = reminderEmail(input(BOJ_DEC, "2026-12-17T05:00:00Z", "en"));
  assert.equal(en.subject, "Tomorrow: BoJ rate decision — 18 December 2026 (time not announced)");
  // Yer tutucu saat (03:00 UTC = 06:00 TRT) hiçbir yerde görünmemeli.
  for (const mail of [tr, en]) assert.doesNotMatch(mail.text, /06:00|TRT/);
});

test("sonuç e-postası: karar ve önceki oran, iki dilde", () => {
  const tr = resultEmail(input(BOE_NOV, "2026-11-05T14:00:00Z", "tr"));
  assert.equal(tr.subject, "BoE faizi 25 baz puan artırdı: %4,00");
  assert.ok(tr.text.includes("05 Kasım 2026, 15:00 TRT · önceki oran %3,75"));

  const en = resultEmail(input(BOE_NOV, "2026-11-05T14:00:00Z", "en"));
  assert.equal(en.subject, "BoE raised rates by 25 basis points: 4.00%");
  assert.ok(en.text.includes("5 November 2026, 15:00 TRT · previous rate 3.75%"));
  assert.ok(en.text.includes(`${SITE_URL}/en/karar/boe-2026-11-05?utm_source=email`));
});

test("Fed'de karar da önceki oran da aralık olarak yazılır", () => {
  const tr = resultEmail(input(FED_SEP, "2026-09-16T19:00:00Z", "tr"));
  assert.equal(tr.subject, "Fed faizi 25 baz puan artırdı: %3,75–4,00");
  assert.ok(tr.text.includes("önceki oran %3,50–3,75"));
  const en = resultEmail(input(FED_SEP, "2026-09-16T19:00:00Z", "en"));
  assert.equal(en.subject, "Fed raised rates by 25 basis points: 3.75–4.00%");
  assert.ok(en.text.includes("previous rate 3.50–3.75%"));
});

test("sabit tutma ve indirim cümleleri", () => {
  const hold = { ...BOE_NOV, previousRate: 4 };
  assert.equal(resultEmail(input(hold, "2026-11-05T14:00:00Z", "en")).subject, "BoE held rates: 4.00%");
  const cut = { ...BOE_NOV, decisionRate: 3.5 };
  assert.equal(resultEmail(input(cut, "2026-11-05T14:00:00Z", "en")).subject, "BoE cut rates by 25 basis points: 3.50%");
});

test("her bildirimde çıkış bağlantısı, ayarlar, neden geldiği ve uyarı var", () => {
  for (const lang of ["tr", "en"] as const) {
    for (const mail of [
      reminderEmail(input(FED_DEC, "2026-12-08T05:00:00Z", lang)),
      resultEmail(input(BOE_NOV, "2026-11-05T14:00:00Z", lang)),
    ]) {
      assert.ok(mail.text.includes(UNSUB));
      assert.ok(mail.html.includes(`href="${escapeHtml(UNSUB)}"`));
      const account = lang === "tr" ? `${SITE_URL}/hesap` : `${SITE_URL}/en/hesap`;
      assert.ok(mail.text.includes(account));
      assert.ok(mail.html.includes(`href="${account}"`));
      const disclaimer = lang === "tr" ? "Yatırım tavsiyesi değildir." : "Not investment advice.";
      assert.ok(mail.text.includes(disclaimer));
      assert.ok(mail.html.includes(disclaimer));
      assert.match(mail.text, lang === "tr" ? /takip ettiğiniz için/ : /because you follow/);
    }
  }
});

test("bildirimlerde diller karışmaz", () => {
  const strip = (s: string) => s.replace(/https?:\S+/g, "");
  for (const make of [
    (lang: "tr" | "en") => reminderEmail(input(FED_DEC, "2026-12-08T05:00:00Z", lang)),
    (lang: "tr" | "en") => resultEmail(input(BOE_NOV, "2026-11-05T14:00:00Z", lang)),
  ]) {
    const en = make("en");
    for (const part of [en.subject, strip(en.text)]) assert.doesNotMatch(part, /[çğıöşüİ]/);
    const tr = strip(make("tr").text).toLowerCase();
    for (const word of ["rate", "decision", "tomorrow", "previous", "follow", "email"]) {
      assert.ok(!tr.includes(word), `Türkçe metinde "${word}"`);
    }
  }
});
