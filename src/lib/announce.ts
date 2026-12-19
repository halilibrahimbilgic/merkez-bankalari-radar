import { BANKS } from "./banks";
import { formatDate, formatTimeTrt } from "./time";
import type { Meeting } from "./types";

/**
 * Karar duyurularının ortak cümleleri — RSS ve Telegram aynı metni kullanır,
 * böylece iki kanal aynı kararı farklı ifade etmez. "server-only" değildir:
 * scripts/ altındaki işler de içe aktarır.
 */

/** "22 Ekim 2026, 14:00 TRT" — saat açıklanmadıysa saat yerine not. */
export function whenTr(m: Meeting): string {
  return m.timeTbd
    ? `${formatDate(m.meetingAt)} (saat açıklanmadı)`
    : `${formatDate(m.meetingAt)}, ${formatTimeTrt(m.meetingAt)} TRT`;
}

/** "TCMB faizi 250 baz puan indirdi: %34,50". Karar oranı dolu olmalı. */
export function resultTitle(m: Meeting): string {
  const bank = BANKS[m.bankCode];
  const bps = Math.round((m.decisionRate! - m.previousRate!) * 100);
  if (bps === 0) return `${bank.nameTr} faizi değiştirmedi: ${rateTr(m)}`;
  const verb = bps > 0 ? "artırdı" : "indirdi";
  return `${bank.nameTr} faizi ${Math.abs(bps)} baz puan ${verb}: ${rateTr(m)}`;
}

/** Fed aralık ilan eder ("%3,75–4,00"); diğerleri tek oran. */
export function rateTr(m: Meeting): string {
  const upper = num(m.decisionRate!);
  return m.decisionRateLower === undefined ? `%${upper}` : `%${num(m.decisionRateLower)}–${upper}`;
}

export function num(n: number): string {
  return n.toFixed(2).replace(".", ",");
}

/* İngilizce akış metinleri: aynı kararı Türkçeden farklı ifade etmez. */

/** "9 December 2026, 14:00 TRT" — saat açıklanmadıysa saat yerine not. */
export function whenEn(m: Meeting): string {
  return m.timeTbd
    ? `${formatDate(m.meetingAt, "en")} (time not announced)`
    : `${formatDate(m.meetingAt, "en")}, ${formatTimeTrt(m.meetingAt)} TRT`;
}

/** İngilizcede ondalık ayıracı noktadır; yüzde işareti sayıdan sonra gelir. */
export function numEn(n: number): string {
  return n.toFixed(2);
}

/** Fed aralık ilan eder ("3.75–4.00%"); diğerleri tek oran. */
export function rateEn(m: Meeting): string {
  const upper = numEn(m.decisionRate!);
  return m.decisionRateLower === undefined ? `${upper}%` : `${numEn(m.decisionRateLower)}–${upper}%`;
}

/** "Fed raised its rate by 25 bps to 3.75%". Karar oranı dolu olmalı. */
export function resultTitleEn(m: Meeting): string {
  const bank = BANKS[m.bankCode];
  const bps = Math.round((m.decisionRate! - m.previousRate!) * 100);
  if (bps === 0) return `${bank.shortEn} kept its rate unchanged at ${rateEn(m)}`;
  const verb = bps > 0 ? "raised" : "cut";
  return `${bank.shortEn} ${verb} its rate by ${Math.abs(bps)} bps to ${rateEn(m)}`;
}
