import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, renderEmail } from "../src/lib/mail/layout";
import { langFromLink, resetPassword, verifyEmail } from "../src/lib/mail/templates";

const LINK = "https://www.faizradar.com/api/auth/verify-email?token=abc.def&callbackURL=%2Fhesap";

const TEMPLATES = { verifyEmail, resetPassword };

for (const [name, template] of Object.entries(TEMPLATES)) {
  test(`${name}: bağlantı ve uyarı düz metinde de HTML'de de var`, () => {
    for (const lang of ["tr", "en"] as const) {
      const mail = template(lang, LINK);
      assert.ok(mail.subject.startsWith("Faiz Radar: "));
      // Düz metinde adres olduğu gibi, HTML'de kaçışlanmış (& → &amp;) durur.
      assert.ok(mail.text.includes(LINK));
      assert.ok(mail.html.includes(`href="${escapeHtml(LINK)}"`));
      const disclaimer = lang === "tr" ? "Yatırım tavsiyesi değildir." : "Not investment advice.";
      assert.ok(mail.text.includes(disclaimer));
      assert.ok(mail.html.includes(disclaimer));
      assert.ok(mail.html.includes(`<html lang="${lang}">`));
    }
  });

  // Sitedeki iki dil kuralının e-posta karşılığı: bir dilde diğerinin metni kalmaz.
  test(`${name}: diller karışmaz`, () => {
    const tr = template("tr", LINK);
    const en = template("en", LINK);
    for (const part of [en.subject, en.text]) assert.doesNotMatch(part, /[çğıöşüİ]/);
    for (const word of ["verify", "password", "account", "link"]) {
      assert.ok(!tr.text.replace(LINK, "").toLowerCase().includes(word), `Türkçe metinde "${word}"`);
    }
  });
}

test("Türkçe karakterler bozulmadan çıkar", () => {
  const mail = verifyEmail("tr", LINK);
  assert.ok(mail.subject.includes("doğrulayın"));
  assert.ok(mail.html.includes("E-postamı doğrula"));
  assert.ok(mail.html.includes('<meta charset="utf-8">'));
});

test("HTML'e giren her değişken kaçışlanır", () => {
  const evil = `<script>alert("x")</script> & 'y'`;
  const mail = renderEmail({
    lang: "tr",
    subject: evil,
    paragraphs: [evil],
    action: { label: evil, url: `https://example.com/?a=1&b="2"` },
    notes: [evil],
  });
  assert.ok(!mail.html.includes("<script>"));
  assert.ok(!mail.html.includes(`"2"`));
  assert.ok(mail.html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;"));
  // Düz metin kaçışlanmaz: olduğu gibi okunur.
  assert.ok(mail.text.includes(evil));
});

test("e-postanın dili bağlantının döneceği sayfadan okunur", () => {
  const base = "https://www.faizradar.com/api/auth/verify-email?token=t";
  assert.equal(langFromLink(`${base}&callbackURL=%2Fhesap`), "tr");
  assert.equal(langFromLink(`${base}&callbackURL=%2Fen%2Fhesap`), "en");
  assert.equal(langFromLink(`${base}&callbackURL=%2Fen`), "en");
  // "/enflasyon" İngilizce sayılmamalı; callbackURL yoksa Türkçe.
  assert.equal(langFromLink(`${base}&callbackURL=%2Fenflasyon`), "tr");
  assert.equal(langFromLink(base), "tr");
  // Sıfırlama bağlantısında belirteç yoldadır, dil yine sorgudan gelir.
  assert.equal(
    langFromLink("https://www.faizradar.com/api/auth/reset-password/tok?callbackURL=%2Fen%2Fsifre-yenile"),
    "en",
  );
});
