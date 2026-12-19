import { numEn, rateEn, resultTitleEn, whenEn, num, rateTr, resultTitle, whenTr } from "../announce";
import { BANKS } from "../banks";
import { decisionPath } from "../decision-format";
import { localePath, type Lang } from "../i18n";
import { buildRss, type RssItem } from "../rss-feed";
import { SITE_URL } from "../site";
import { formatDate } from "../time";
import { getAllMeetings } from "./meetings";

/** Kararın bu kadar öncesinde "yaklaşıyor" öğesi yayımlanır. */
const LEAD_DAYS = 7;
/** Karar sonuçları bu kadar geriye kadar akışta kalır. */
const RESULT_WINDOW_DAYS = 60;
const DAY = 86_400_000;

/** Aynı kararlar iki dilde aynı kuralla akışa dönüşür; GUID'ler dil bazlıdır. */
export async function decisionRss(lang: Lang): Promise<string> {
  const nowDate = new Date();
  const now = nowDate.getTime();
  const meetings = await getAllMeetings();
  const items: RssItem[] = [];
  const en = lang === "en";

  for (const m of meetings) {
    if (m.status === "cancelled") continue;
    const at = new Date(m.meetingAt).getTime();
    const bank = BANKS[m.bankCode];
    // Karar sayfası (sonuçlanmış ya da yaklaşan) kalıcı adrestir; yoksa banka sayfası.
    const link = `${SITE_URL}${localePath(lang, decisionPath(m, nowDate) ?? `/banka/${m.bankCode}`)}`;
    const suffix = en ? "-en" : "";

    const announceAt = at - LEAD_DAYS * DAY;
    if (announceAt <= now && at > now) {
      items.push({
        guid: `${m.id}-yaklasan${suffix}`,
        title: en
          ? `Upcoming decision: ${bank.nameEn} — ${whenEn(m)}`
          : `Yaklaşan karar: ${bank.nameTr} — ${whenTr(m)}`,
        description: en
          ? `${bank.nameEn} (${bank.countryEn}) will announce its ${bank.rateNameEn} decision ${whenEn(m)}.`
          : `${bank.nameEn} (${bank.countryTr}), ${bank.rateNameTr} kararını ${whenTr(m)} açıklayacak.`,
        link,
        pubDate: new Date(announceAt),
      });
    }

    if (
      m.decisionRate !== undefined &&
      m.previousRate !== undefined &&
      at <= now &&
      now - at <= RESULT_WINDOW_DAYS * DAY
    ) {
      items.push({
        guid: `${m.id}-karar${suffix}`,
        title: en ? resultTitleEn(m) : resultTitle(m),
        description: en
          ? `${bank.nameEn} announced its ${bank.rateNameEn} decision for its ${formatDate(m.meetingAt, "en")} meeting: ${rateEn(m)} (previous: ${numEn(m.previousRate)}%).`
          : `${bank.nameEn}, ${formatDate(m.meetingAt)} tarihli toplantısında ${bank.rateNameTr} için kararını açıkladı: ${rateTr(m)} (önceki: %${num(m.previousRate)}).`,
        link,
        pubDate: new Date(at),
      });
    }
  }

  items.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());
  return buildRss(items, lang);
}
