import { type Lang } from "./i18n";
import { SITE_URL } from "./site";

/**
 * Karar duyuru akışının saf XML üreticisi (RSS 2.0). Veri erişimi
 * `data/rss-feed.ts` içinde; böylece akış biçimi testlerde sunucu modülü
 * olmadan doğrulanabilir. TR GUID'leri korunur, EN akış ayrı GUID kullanır.
 */

export interface RssItem {
  guid: string;
  title: string;
  description: string;
  link: string;
  pubDate: Date;
}

export function buildRss(items: RssItem[], lang: Lang): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const en = lang === "en";
  const self = en ? "/en/rss.xml" : "/rss.xml";

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${en ? "Faiz Radar — central bank rate decisions" : "Faiz Radar — merkez bankası faiz kararları"}</title>
<link>${SITE_URL}${en ? "/en/takvim" : "/takvim"}</link>
<atom:link href="${SITE_URL}${self}" rel="self" type="application/rss+xml"/>
<description>${en ? "Fed, ECB, CBRT, BoE, BoJ and RBA rate decisions: a reminder one week ahead and the announced result. Not investment advice." : "Fed, ECB, TCMB, BoE, BoJ ve RBA faiz kararları: bir hafta önceden hatırlatma ve açıklanan karar. Yatırım tavsiyesi değildir."}</description>
<language>${lang}</language>
${items
  .map(
    (i) => `<item>
<title>${esc(i.title)}</title>
<link>${esc(i.link)}</link>
<guid isPermaLink="false">${esc(i.guid)}</guid>
<pubDate>${i.pubDate.toUTCString()}</pubDate>
<description>${esc(i.description)}</description>
</item>`,
  )
  .join("\n")}
</channel>
</rss>
`;
}
