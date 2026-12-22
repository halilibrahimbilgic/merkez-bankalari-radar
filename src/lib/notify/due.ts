import { trtDayKey } from "../time";
import type { Meeting } from "../types";

/**
 * Hangi toplantı için hangi e-posta bildiriminin zamanı geldi? Saf fonksiyon:
 * veritabanı, ağ ve saat okumaz ("şimdi" parametredir).
 *
 * Kurallar Telegram'daki duePosts() ile aynıdır (scripts/post-telegram.ts);
 * iki yerde durduğu için birini değiştiren diğerine de bakmalı. Tek fark
 * sonucun tazelik sınırı: kanalda 4 gün, e-postada 24 saat.
 */
export type NotifyKind = "reminder" | "result";

export interface DueNotification {
  meeting: Meeting;
  kind: NotifyKind;
}

const DAY = 86_400_000;

/**
 * Bundan eski kararın sonucu e-postayla gönderilmez. Karar metni okunamazsa
 * oran resmî seriden günler sonra gelir; iki gün gecikmiş "karar açıklandı"
 * e-postası bildirim değildir.
 */
export const RESULT_MAX_AGE_MS = DAY;

/** Zamanı gelmiş bildirimler, toplantı sırasıyla. Kime gideceği burada bilinmez. */
export function dueNotifications(meetings: Meeting[], now: Date): DueNotification[] {
  const today = trtDayKey(now.toISOString());
  const tomorrow = trtDayKey(new Date(now.getTime() + DAY).toISOString());
  const due: DueNotification[] = [];

  for (const meeting of [...meetings].sort((a, b) => a.meetingAt.localeCompare(b.meetingAt))) {
    if (meeting.status === "cancelled") continue;
    const at = Date.parse(meeting.meetingAt);
    const day = trtDayKey(meeting.meetingAt);

    // Bir gün önce: günlük iş 08:00 TRT'de çalışır, RBA ve BoJ kararları o
    // saatten önce açıklanır. O gün kaçtıysa (iş çalışmadıysa) karar henüz
    // açıklanmamışsa aynı gün.
    if (at > now.getTime() && (day === tomorrow || day === today)) due.push({ meeting, kind: "reminder" });

    if (
      meeting.decisionRate !== undefined &&
      meeting.previousRate !== undefined &&
      at <= now.getTime() &&
      now.getTime() - at < RESULT_MAX_AGE_MS
    ) {
      due.push({ meeting, kind: "result" });
    }
  }
  return due;
}
