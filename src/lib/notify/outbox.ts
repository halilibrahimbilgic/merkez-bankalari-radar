import type { Pool, PoolClient } from "pg";
import type { Lang } from "../i18n";
import { MailError, type Mailer } from "../mail/mailer";
import type { DueNotification, NotifyKind } from "./due";
import { reminderEmail, resultEmail } from "./emails";
import { signToken, unsubscribeApiUrl, unsubscribePageUrl } from "./unsubscribe";

/**
 * Bildirim kuyruğu (outbox): email_deliveries tablosu (db/migrations/006).
 * Kişi × toplantı × tür başına tek satır; satır önce 'pending' yazılır,
 * e-posta gider, sonra 'sent' olur. Gönderimle işaretleme arasında iş ölürse
 * sonraki koşu aynı satırı yeniden dener; sağlayıcıya giden
 * `delivery-<id>` anahtarı ikinci isteği yok saydırır.
 *
 * Satır kilitleme yok: betiğin iki kopyası aynı anda çalışmaz (iki iş aynı
 * `concurrency` grubunda). Bu varsayım bozulursa `for update skip locked` gerekir.
 *
 * Günlüğe hiçbir şey yazmaz; `last_error` adres taşımaz.
 */
type Db = Pool | PoolClient;

/** Bu kadar geçici hatadan sonra satır 'failed' olur. */
export const MAX_ATTEMPTS = 3;

/**
 * Bildirimi alabilecek kullanıcı: bankayı takip ediyor (f), e-postası
 * doğrulanmış (u), o türün anahtarı açık ve adresi engelli değil (s; satır
 * yoksa varsayılanlar: ikisi açık). `due.kind` türü verir.
 */
const ELIGIBLE = `
  u."emailVerified"
  and s.email_blocked is null
  and case due.kind when 'reminder' then coalesce(s.notify_reminder, true)
                    else coalesce(s.notify_result, true) end`;

/** Zamanı gelen (toplantı, tür, banka) üçlüleri sorguya üç dizi olarak gider. */
function dueArrays(due: DueNotification[]): [string[], string[], string[]] {
  return [due.map((d) => d.meeting.id), due.map((d) => d.kind), due.map((d) => d.meeting.bankCode)];
}

/**
 * Zamanı gelen her bildirim için alabilecek kullanıcılara satır açar; var
 * olan satıra dokunmaz. Her koşuda yeniden çağrılır: karardan bir saat önce
 * bankayı takibe alan da sonucu alır. Dönen: yeni açılan satır sayısı.
 */
export async function enqueue(db: Db, due: DueNotification[]): Promise<number> {
  if (due.length === 0) return 0;
  const res = await db.query(
    `insert into email_deliveries (user_id, meeting_id, kind)
     select f.user_id, due.meeting_id, due.kind
     from unnest($1::text[], $2::text[], $3::text[]) as due (meeting_id, kind, bank_code)
     join bank_follows f on f.bank_code = due.bank_code
     join "user" u on u.id = f.user_id
     left join user_settings s on s.user_id = f.user_id
     where ${ELIGIBLE}
     on conflict do nothing`,
    dueArrays(due),
  );
  return res.rowCount ?? 0;
}

/**
 * Artık gönderilmemesi gereken bekleyenleri 'skipped' yapar: zamanı geçmiş
 * (saati geçen hatırlatma, 24 saati aşan sonuç — yani `due`'da olmayan) ya
 * da kullanıcısı bu arada takibi bırakmış, anahtarı kapatmış, engellenmiş.
 * `due` süzülmemiş tam liste olmalı. Dönen: elenen satır sayısı.
 */
export async function expire(db: Db, due: DueNotification[]): Promise<number> {
  const res = await db.query(
    `update email_deliveries d set status = 'skipped'
     where d.status = 'pending' and not exists (
       select 1
       from unnest($1::text[], $2::text[], $3::text[]) as due (meeting_id, kind, bank_code)
       join bank_follows f on f.bank_code = due.bank_code and f.user_id = d.user_id
       join "user" u on u.id = d.user_id
       left join user_settings s on s.user_id = d.user_id
       where due.meeting_id = d.meeting_id and due.kind = d.kind and ${ELIGIBLE}
     )`,
    dueArrays(due),
  );
  return res.rowCount ?? 0;
}

/** Son 24 saatte giden bildirim sayısı — günlük tavanın harcanan kısmı. */
export async function sentLastDay(db: Db, now: Date): Promise<number> {
  const res = await db.query<{ n: number }>(
    "select count(*)::int as n from email_deliveries where status = 'sent' and sent_at > $1::timestamptz - interval '24 hours'",
    [now],
  );
  return res.rows[0].n;
}

/** Bekleyen satır sayısı, türe göre. */
export async function pendingCounts(db: Db): Promise<Record<NotifyKind, number>> {
  const res = await db.query<{ kind: NotifyKind; n: number }>(
    "select kind, count(*)::int as n from email_deliveries where status = 'pending' group by kind",
  );
  const out: Record<NotifyKind, number> = { reminder: 0, result: 0 };
  for (const row of res.rows) out[row.kind] = row.n;
  return out;
}

export interface DrainOptions {
  mailer: Mailer;
  /** Zamanı gelenler; bekleyen satırın toplantısı buradan bulunur. */
  due: DueNotification[];
  now: Date;
  /** Yalnızca bu türler gönderilir. */
  kinds: NotifyKind[];
  /** Sağlayıcının günlük kotasına göre tavan (son 24 saatte gidenler dahil). */
  dailyCap: number;
  /** Kişiye özel çıkış belirtecinin imza anahtarı (UNSUBSCRIBE_SECRET). */
  unsubscribeSecret: string;
}

export interface DrainResult {
  sent: number;
  /** Geçici hata: satır bekliyor, sonraki koşu yeniden dener. */
  retry: number;
  failed: number;
  /** Tavan dolduğu için bu koşuda gönderilemeyenler. */
  capped: number;
}

/**
 * Bekleyenleri sırayla gönderir; sıra en eski hesaptan başlar (tavan
 * dolduğunda kimin kaldığı öngörülebilir olsun). expire() sonrasında
 * çağrılır: toplantısı `due`'da olmayan satır atlanır.
 */
export async function drain(db: Db, opts: DrainOptions): Promise<DrainResult> {
  const pending = await db.query<{
    id: string;
    user_id: string;
    meeting_id: string;
    kind: NotifyKind;
    email: string;
    locale: Lang | null;
  }>(
    `select d.id, d.user_id, d.meeting_id, d.kind, u.email, s.locale
     from email_deliveries d
     join "user" u on u.id = d.user_id
     left join user_settings s on s.user_id = d.user_id
     where d.status = 'pending' and d.kind = any($1::text[])
     order by u."createdAt", d.id`,
    [opts.kinds],
  );

  const meetings = new Map(opts.due.map((d) => [`${d.meeting.id}/${d.kind}`, d.meeting]));
  const result: DrainResult = { sent: 0, retry: 0, failed: 0, capped: 0 };
  let room = opts.dailyCap - (await sentLastDay(db, opts.now));

  for (const row of pending.rows) {
    const meeting = meetings.get(`${row.meeting_id}/${row.kind}`);
    if (!meeting) continue;
    if (room <= 0) {
      result.capped++;
      continue;
    }

    const lang = row.locale ?? "tr";
    const build = row.kind === "reminder" ? reminderEmail : resultEmail;
    const token = signToken(row.user_id, opts.unsubscribeSecret);
    const email = build({ lang, meeting, now: opts.now, unsubscribeUrl: unsubscribePageUrl(token, lang) });

    try {
      await opts.mailer.send({
        to: row.email,
        ...email,
        idempotencyKey: `delivery-${row.id}`,
        // Posta istemcisinin kendi "abonelikten çık" düğmesi (RFC 8058): Gmail
        // ve Yahoo toplu gönderimde arıyor. Düğme bu adrese POST eder.
        headers: {
          "List-Unsubscribe": `<${unsubscribeApiUrl(token)}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      });
    } catch (err) {
      // Sürücünün iletisi adres taşımaz (resend.ts); bilinmeyen hatanın
      // iletisi taşıyabilir, yalnızca adı yazılır ve kalıcı sayılır.
      const transient = err instanceof MailError && err.transient;
      const message = err instanceof MailError ? err.message : (err as Error).name;
      const updated = await db.query<{ status: string }>(
        `update email_deliveries
         set attempts = attempts + 1,
             last_error = $2,
             status = case when $3::boolean and attempts + 1 < $4 then 'pending' else 'failed' end
         where id = $1
         returning status`,
        [row.id, message, transient, MAX_ATTEMPTS],
      );
      if (updated.rows[0].status === "failed") result.failed++;
      else result.retry++;
      continue;
    }

    await db.query(
      "update email_deliveries set status = 'sent', sent_at = $2, attempts = attempts + 1, last_error = null where id = $1",
      [row.id, opts.now],
    );
    result.sent++;
    room--;
  }
  return result;
}
