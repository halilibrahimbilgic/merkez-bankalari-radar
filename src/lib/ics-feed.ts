import { BANKS } from "./banks";
import { meetingDay } from "./calendar-links";
import type { Lang } from "./i18n";
import type { Meeting } from "./types";

/**
 * Google Takvim / Outlook için iCalendar akışının saf üreticisi. Veri erişimi
 * `data/ics-feed.ts` içinde. Toplantı anları UTC yazılır; UID iki dilde AYNIdır
 * — abone takvimler etkinlikleri UID ile eşler, değişirse her toplantı iki kez
 * görünür.
 */

export function buildIcs(meetings: Meeting[], lang: Lang = "tr"): string {
  const en = lang === "en";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//Faiz Radar//${lang.toUpperCase()}//`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    en ? "X-WR-CALNAME:Central Bank Rate Decisions" : "X-WR-CALNAME:Merkez Bankası Faiz Kararları",
    "X-WR-TIMEZONE:Europe/Istanbul",
  ];

  for (const m of meetings) {
    const bank = BANKS[m.bankCode];
    const start = new Date(m.meetingAt);
    const short = en ? bank.shortEn : bank.nameTr;

    lines.push(
      "BEGIN:VEVENT",
      // UID'nin eki eski marka adıdır ve DEĞİŞMEMELİ: abone takvimler
      // etkinlikleri UID ile eşler, değişirse her toplantı iki kez görünür.
      `UID:${m.id}@merkezbankalariradar`,
      `DTSTAMP:${icsTime(new Date())}`,
      ...(m.timeTbd ? allDay(m.meetingAt, bank.timezone) : timed(start)),
      `SUMMARY:${escapeIcs(en ? `${short} rate decision` : `${bank.nameTr} faiz kararı`)}`,
      `DESCRIPTION:${escapeIcs(
        en
          ? `${bank.nameEn} — ${bank.rateNameEn}.` +
            (m.timeTbd ? " Announcement time is not published in advance." : "") +
            (m.sourceUrl ? ` Source: ${m.sourceUrl}` : "")
          : `${bank.nameEn} — ${bank.rateNameTr}.` +
            (m.timeTbd ? " Açıklama saati önceden duyurulmuyor." : "") +
            (m.sourceUrl ? ` Kaynak: ${m.sourceUrl}` : ""),
      )}`,
      // Bir gün önce: hazırlık için. Tüm gün etkinliğinde başlangıç yerel gece
      // yarısıdır; -P1D bir önceki günün başına düşer.
      ...alarm("-P1D", en ? `${short} rate decision tomorrow` : `${bank.nameTr} faiz kararı yarın`),
      // Saat belliyse bir saat önce de. Saat belirsizse (BoJ) bu alarm
      // gece yarısına göre çalacağından anlamsız olurdu.
      ...(m.timeTbd
        ? []
        : alarm("-PT1H", en ? `${short} decision in 1 hour` : `${bank.nameTr} kararına 1 saat kaldı`)),
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** Faiz kararı anlıktır; takvimde 1 saatlik blok olarak gösterilir. */
function timed(start: Date): string[] {
  const end = new Date(start.getTime() + 3600_000);
  return [`DTSTART:${icsTime(start)}`, `DTEND:${icsTime(end)}`];
}

/**
 * Saat belli değilse (BoJ) tüm gün etkinliği: meetingAt'teki saat yer
 * tutucudur ve takvimde kesin bir saat bloğu sahte kesinlik olurdu. Gün,
 * bankanın kendi saat diliminde alınır (Tokyo'da 18 Eylül, TRT'de de öyle).
 */
function allDay(iso: string, timeZone: string): string[] {
  const day = meetingDay(iso, timeZone);
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return [
    `DTSTART;VALUE=DATE:${day.replace(/-/g, "")}`,
    `DTEND;VALUE=DATE:${next.replace(/-/g, "")}`,
  ];
}

function alarm(trigger: string, text: string): string[] {
  return [
    "BEGIN:VALARM",
    `TRIGGER:${trigger}`,
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcs(text)}`,
    "END:VALARM",
  ];
}

function icsTime(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escapeIcs(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

/** RFC 5545: satırlar 75 oktetten uzun olamaz. */
function foldLine(line: string): string {
  if (Buffer.byteLength(line, "utf8") <= 75) return line;
  const chunks: string[] = [];
  let current = "";
  for (const char of line) {
    if (Buffer.byteLength(current + char, "utf8") > 73) {
      chunks.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  chunks.push(current);
  return chunks.join("\r\n ");
}
