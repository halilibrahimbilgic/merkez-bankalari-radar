import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePreferences } from "../src/lib/account/preferences";

const VALID = { banks: ["tcmb", "fed"], notifyReminder: true, notifyResult: false, locale: "tr" };

test("geçerli tercih: bankalar site sırasına dizilir, yinelenen atılır", () => {
  assert.deepEqual(parsePreferences({ ...VALID, banks: ["tcmb", "fed", "tcmb"] }), {
    banks: ["fed", "tcmb"],
    notifyReminder: true,
    notifyResult: false,
    locale: "tr",
  });
  // Hiç banka seçmemek geçerlidir: bildirim gitmez.
  assert.deepEqual(parsePreferences({ ...VALID, banks: [] })?.banks, []);
});

test("geçersiz gövde reddedilir", () => {
  for (const body of [
    null,
    "fed",
    [],
    {},
    { ...VALID, banks: ["fed", "snb"] }, // bilinmeyen banka
    { ...VALID, banks: "fed" },
    { ...VALID, banks: ["fed", 3] },
    { ...VALID, notifyReminder: "true" },
    { ...VALID, notifyResult: undefined },
    { ...VALID, locale: "de" },
    { banks: ["fed"] }, // eksik alanlar: form her zaman tamamını gönderir
  ]) {
    assert.equal(parsePreferences(body), null, JSON.stringify(body));
  }
});

test("gövdedeki fazladan alanlar (ör. başkasının kimliği) yok sayılır", () => {
  const parsed = parsePreferences({ ...VALID, userId: "baskasi", emailBlocked: null });
  assert.deepEqual(Object.keys(parsed!).sort(), ["banks", "locale", "notifyReminder", "notifyResult"]);
});
