import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { numEn, resultTitleEn, whenEn } from "../src/lib/announce";
import { calendarIcsHref, meetingIcsHref, rssHref, subscribeHref } from "../src/lib/calendar-links";
import { buildIcs } from "../src/lib/ics-feed";
import { buildRss } from "../src/lib/rss-feed";
import { MethodologyPage, methodologyMetadata } from "../src/views/MethodologyPage";
import type { Meeting } from "../src/lib/types";

const root = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const meeting = (over: Partial<Meeting> = {}): Meeting =>
  ({
    id: "fed-2026-12-16",
    bankCode: "fed",
    meetingAt: "2026-12-16T19:00:00.000Z",
    timeTbd: false,
    type: "rate_decision",
    status: "done",
    decisionRate: 4,
    previousRate: 3.75,
    ...over,
  }) as Meeting;

test("metodoloji: kanonik sayfa iki dilde ve doğru hreflang ile", () => {
  for (const prefix of ["src/app/(tr)/metodoloji/page.tsx", "src/app/en/metodoloji/page.tsx"]) {
    const code = root(prefix);
    assert.match(code, /revalidate = 3600/);
    assert.match(code, /methodologyMetadata\(/);
  }
  assert.match(root("src/app/sitemap.ts"), /path: "\/metodoloji"/);
  assert.match(root("src/views/SiteShell.tsx"), /href=\{p\("\/metodoloji"\)\}/);
  assert.equal(methodologyMetadata("tr").alternates?.canonical, "/metodoloji");
  assert.equal(methodologyMetadata("en").alternates?.canonical, "/en/metodoloji");
  const feeds = methodologyMetadata("en").alternates?.types?.["application/rss+xml"];
  assert.ok(Array.isArray(feeds));
  assert.equal(feeds[0].url, "/en/rss.xml");
});

test("metodoloji: formül, sürüm ve belirsizlik metinleri gerçekten görünür", () => {
  const tr = renderToStaticMarkup(createElement(MethodologyPage, { lang: "tr" }));
  const en = renderToStaticMarkup(createElement(MethodologyPage, { lang: "en" }));
  for (const html of [tr, en]) {
    assert.match(html, /Fisher/i);
    assert.match(html, /v3/);
    assert.match(html, /claude-opus-5/);
    assert.match(html, /N(?:<|&lt;)5/);
  }
  assert.match(tr, /kalibrasyon ölçümü/);
  assert.match(en, /no human coder validation/);
  assert.match(tr, /ortalamanın orta noktası|orta noktası/);
  assert.match(en, /midpoint/);
});

test("RSS: TR GUID korunur, EN akış ayrı ve gerçekten İngilizce", () => {
  const items = [
    {
      guid: "fed-2026-12-16-karar",
      title: "Fed faizi 25 baz puan artırdı",
      description: "Açıklama <b>kısa</b> & net.",
      link: "https://faizradar.com/karar/fed-2026-12-16",
      pubDate: new Date("2026-12-16T19:00:00Z"),
    },
  ];
  const tr = buildRss(items, "tr");
  const en = buildRss(items, "en");
  assert.match(tr, /<language>tr<\/language>/);
  assert.match(tr, /atom:link href="[^"]*\/rss\.xml"/);
  assert.match(tr, /<guid isPermaLink="false">fed-2026-12-16-karar<\/guid>/);
  assert.match(tr, /Açıklama &lt;b&gt;kısa&lt;\/b&gt; &amp; net\./);
  assert.match(en, /<language>en<\/language>/);
  assert.match(en, /atom:link href="[^"]*\/en\/rss\.xml"/);
  assert.match(en, /central bank rate decisions/);
  assert.doesNotMatch(en, /merkez bankası faiz kararları/);
});

test("karar duyurusu İngilizcede görünür girdilerle tutarlı", () => {
  const m = meeting({ decisionRateLower: 3.75, decisionRate: 4, previousRate: 3.75 });
  assert.equal(numEn(3.875), "3.88");
  assert.match(resultTitleEn(m), /Fed raised its rate by 25 bps to 3\.75–4\.00%/);
  assert.match(whenEn(m), /16 December 2026, 22:00 TRT/);
  assert.match(whenEn(meeting({ timeTbd: true })), /time not announced/);
});

test("ICS: iki dilde aynı UID, farklı etkinlik başlıkları", () => {
  const m = meeting();
  const tr = buildIcs([m], "tr");
  const en = buildIcs([m], "en");
  const uid = "UID:fed-2026-12-16@merkezbankalariradar";
  assert.match(tr, new RegExp(uid));
  assert.match(en, new RegExp(uid));
  assert.ok(tr.includes("PRODID:-//Faiz Radar//TR//"));
  assert.match(tr, /SUMMARY:Fed faiz kararı/);
  assert.ok(en.includes("PRODID:-//Faiz Radar//EN//"));
  assert.match(en, /SUMMARY:Fed rate decision/);
  assert.match(tr, /DESCRIPTION:Fed faiz kararı yarın/);
  assert.match(en, /DESCRIPTION:Fed rate decision tomorrow/);
  assert.match(en, /DESCRIPTION:Fed decision in 1 hour/);
  assert.equal(
    tr.match(/DTSTART:[^\r\n]+/)?.[0],
    en.match(/DTSTART:[^\r\n]+/)?.[0],
    "dil etkinlik saatini değiştirmemeli",
  );
  const tbd = meeting({
    id: "boj-2026-12-18",
    bankCode: "boj",
    meetingAt: "2026-12-18T03:00:00.000Z",
    timeTbd: true,
  });
  assert.match(buildIcs([tbd], "en"), /DTSTART;VALUE=DATE:20261218/);
  assert.doesNotMatch(buildIcs([tbd], "en"), /in 1 hour/);
});

test("abonelik bağlantıları dil seçimini izler, eski çağrılar Türkçe kalır", () => {
  assert.equal(rssHref(), "/rss.xml");
  assert.equal(rssHref("en"), "/en/rss.xml");
  const m = meeting();
  assert.equal(meetingIcsHref(m), "/takvim/takvim.ics?toplanti=fed-2026-12-16");
  assert.equal(meetingIcsHref(m, "en"), "/en/takvim/takvim.ics?toplanti=fed-2026-12-16");
  assert.equal(calendarIcsHref("boe", "en"), "/en/takvim/takvim.ics?banka=boe");
  assert.match(subscribeHref("boe", "en"), /^webcal:/);
  assert.match(subscribeHref("boe", "en"), /\/en\/takvim\/takvim\.ics\?banka=boe$/);
});

test("arayüzde Türkçe akış İngilizce kanal gibi sunulmuyor", () => {
  for (const file of ["src/views/SiteShell.tsx", "src/views/HomePage.tsx", "src/views/CalendarPage.tsx"]) {
    assert.doesNotMatch(root(file), /href="\/rss\.xml"/, `${file}: sabit TR akış bağlantısı`);
  }
  assert.doesNotMatch(root("src/views/HomePage.tsx"), /RSS \(Turkish\)/);
  assert.doesNotMatch(root("src/views/SiteShell.tsx"), /RSS \(Turkish\)/);
  assert.doesNotMatch(root("src/views/CalendarPage.tsx"), /feed are in Turkish/);
});
