import { resultTitle, whenTr } from "../announce";
import { BANKS, bankName } from "../banks";
import { decisionPath } from "../decision-format";
import { fmtPercent, fmtPercentRange, L, localePath, type Lang } from "../i18n";
import { renderEmail } from "../mail/layout";
import { SITE_URL } from "../site";
import { formatDate, formatMeeting, formatTimeTrt, trtDayKey } from "../time";
import type { Meeting } from "../types";

/**
 * Karar bildirimi e-postaları: hatırlatma ve sonuç. Türkçe cümleler RSS ve
 * Telegram'la ortaktır (announce.ts); İngilizceleri burada yazılır — o
 * kanallar yalnızca Türkçe.
 */
export interface NotificationInput {
  lang: Lang;
  meeting: Meeting;
  now: Date;
  /** Tek tıkla çıkış adresi; kişiye özeldir, çağıran üretir. */
  unsubscribeUrl: string;
}

/** Karardan bir gün önce (ya da kaçtıysa karar günü) giden hatırlatma. */
export function reminderEmail({ lang, meeting: m, now, unsubscribeUrl }: NotificationInput) {
  const t = L(lang);
  const bank = bankName(BANKS[m.bankCode], lang);
  const isToday = trtDayKey(m.meetingAt) === trtDayKey(now.toISOString());

  return renderEmail({
    lang,
    subject: isToday
      ? t(`Bugün: ${bank} faiz kararı — ${when(m, lang)}`, `Today: ${bank} rate decision — ${when(m, lang)}`)
      : t(`Yarın: ${bank} faiz kararı — ${when(m, lang)}`, `Tomorrow: ${bank} rate decision — ${when(m, lang)}`),
    paragraphs: [
      isToday
        ? t(`${bank} faiz kararı bugün açıklanacak.`, `The ${bank} rate decision is due today.`)
        : t(`${bank} faiz kararı yarın açıklanacak.`, `The ${bank} rate decision is due tomorrow.`),
      formatMeeting(m.meetingAt, m.timeTbd, lang),
    ],
    action: { label: t("Karar sayfası", "Decision page"), url: pageUrl(m, now, lang) },
    ...footer(lang, bank, unsubscribeUrl),
  });
}

/** Karar açıklanınca giden sonuç. Karar oranı ve önceki oran dolu olmalı. */
export function resultEmail({ lang, meeting: m, now, unsubscribeUrl }: NotificationInput) {
  const t = L(lang);
  const bank = bankName(BANKS[m.bankCode], lang);
  const title = lang === "en" ? resultTitleEn(m) : resultTitle(m);
  // Fed aralık ilan eder; önceki oran da aynı genişlikte aralık olarak yazılır.
  const width = m.decisionRateLower === undefined ? 0 : m.decisionRate! - m.decisionRateLower;
  const previous = rate(m.previousRate!, width, lang);

  return renderEmail({
    lang,
    subject: title,
    paragraphs: [`${title}.`, t(`${when(m, lang)} · önceki oran ${previous}`, `${when(m, lang)} · previous rate ${previous}`)],
    action: { label: t("Karar sayfası", "Decision page"), url: pageUrl(m, now, lang) },
    ...footer(lang, bank, unsubscribeUrl),
  });
}

/** "Fed cut rates by 25 basis points: 3.75–4.00%" — resultTitle'ın İngilizcesi. */
function resultTitleEn(m: Meeting): string {
  const bank = BANKS[m.bankCode].shortEn;
  const width = m.decisionRateLower === undefined ? 0 : m.decisionRate! - m.decisionRateLower;
  const now = rate(m.decisionRate!, width, "en");
  const bps = Math.round((m.decisionRate! - m.previousRate!) * 100);
  if (bps === 0) return `${bank} held rates: ${now}`;
  return `${bank} ${bps > 0 ? "raised" : "cut"} rates by ${Math.abs(bps)} basis points: ${now}`;
}

function rate(upper: number, width: number, lang: Lang): string {
  return width === 0 ? fmtPercent(upper, lang) : fmtPercentRange(upper - width, upper, lang);
}

/** "22 Ekim 2026, 14:00 TRT" / "22 October 2026, 14:00 TRT"; saat belli değilse not. */
function when(m: Meeting, lang: Lang): string {
  if (lang === "tr") return whenTr(m);
  return m.timeTbd
    ? `${formatDate(m.meetingAt, "en")} (time not announced)`
    : `${formatDate(m.meetingAt, "en")}, ${formatTimeTrt(m.meetingAt)} TRT`;
}

/**
 * Kararın sayfası (yaklaşan ya da sonuçlanmış; adres aynı), yoksa banka
 * sayfası. utm_source: e-posta istemcileri kaynak göndermez, ziyaret
 * "doğrudan" sayılırdı (Telegram'daki kuralın eşi).
 */
function pageUrl(m: Meeting, now: Date, lang: Lang): string {
  return `${SITE_URL}${localePath(lang, decisionPath(m, now) ?? `/banka/${m.bankCode}`)}?utm_source=email`;
}

/** Her bildirimde: neden geldiği, gecikme uyarısı, ayarlar ve çıkış bağlantısı. */
function footer(lang: Lang, bank: string, unsubscribeUrl: string) {
  const t = L(lang);
  return {
    notes: [
      t(
        `Bu e-postayı Faiz Radar'da ${bank} kararlarını takip ettiğiniz için aldınız.`,
        `You received this email because you follow ${bank} decisions on Faiz Radar.`,
      ),
      t(
        "E-posta gecikebilir; kesin bilgi için bankanın resmî duyurusuna bakın.",
        "Emails can be delayed; check the bank's official announcement for the definitive information.",
      ),
    ],
    links: [
      { label: t("Bildirim ayarları", "Notification settings"), url: `${SITE_URL}${localePath(lang, "/hesap")}` },
      { label: t("Bu bildirimleri durdur", "Stop these notifications"), url: unsubscribeUrl },
    ],
  };
}
