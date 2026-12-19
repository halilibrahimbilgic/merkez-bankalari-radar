/**
 * Karar bildirimi e-postalarını gönderir: bankayı takip edenlere karardan
 * bir gün önce hatırlatma, karar açıklanınca sonuç.
 *
 *   npm run notify:send                       # iki tür
 *   npm run notify:send -- --kind=reminder    # günlük iş (08:00 TRT)
 *   npm run notify:send -- --kind=result      # haber işi (30 dk'da bir)
 *   npm run notify:send -- --dry-run          # yalnızca sayılar; satır yazılmaz, e-posta gitmez
 *   npm run notify:send -- --dry-run --now=2026-12-08T05:00:00Z
 *
 * ACCOUNTS_DATABASE_URL yoksa adım atlanır (hesap özelliği kapalı), işi
 * düşürmez. Sürücü MAIL_DRIVER'dan; günlük tavan DAILY_SEND_CAP (varsayılan 90);
 * çıkış bağlantılarının imzası için UNSUBSCRIBE_SECRET gerekir.
 *
 * Akış: planla (dueNotifications) → kuyruğa al → zamanı geçeni ele → gönder
 * → özetle. Betik üst üste kaç kez çalışırsa çalışsın kişi başına tek
 * e-posta gider (src/lib/notify/outbox.ts). İki kopyası aynı anda çalışmaz:
 * günlük iş ve haber işi aynı `concurrency` grubundadır.
 *
 * Günlüğe yalnızca sayılar yazılır: adres, kullanıcı kimliği, sağlayıcı
 * yanıtı yok (Actions günlükleri herkese açık olabilir). Bu yüzden `console`
 * sürücüsüyle yalnızca yerelde çalıştırın — o sürücü adresi terminale yazar.
 */
import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import { getAccountsPool } from "../src/lib/db";
import { getMailer } from "../src/lib/mail/mailer";
import { dueNotifications, type NotifyKind } from "../src/lib/notify/due";
import { drain, enqueue, expire, pendingCounts, sentLastDay } from "../src/lib/notify/outbox";
import type { Meeting } from "../src/lib/types";

config({ path: [".env.local", ".env"], quiet: true });

const MEETINGS = path.join(process.cwd(), "data", "seed", "meetings.json");
/** Resend'in ücretsiz katmanı günde ~100; kalan pay doğrulama ve sıfırlama e-postalarına. */
const DEFAULT_DAILY_CAP = 90;
const KINDS: NotifyKind[] = ["reminder", "result"];

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const kindArg = process.argv.find((a) => a.startsWith("--kind="))?.slice(7);
  if (kindArg !== undefined && !KINDS.includes(kindArg as NotifyKind)) {
    throw new Error(`--kind "reminder" ya da "result" olmalı: ${kindArg}`);
  }
  const kinds = kindArg ? [kindArg as NotifyKind] : KINDS;
  const nowArg = process.argv.find((a) => a.startsWith("--now="))?.slice(6);
  const now = nowArg ? new Date(nowArg) : new Date();
  const dailyCap = Number(process.env.DAILY_SEND_CAP ?? DEFAULT_DAILY_CAP);
  if (!Number.isFinite(dailyCap)) throw new Error("DAILY_SEND_CAP sayı olmalı.");

  const pool = getAccountsPool();
  if (!pool) {
    console.log("ACCOUNTS_DATABASE_URL yok — bildirim adımı atlandı.");
    return;
  }

  // Her bildirim kişiye özel çıkış bağlantısı taşır; anahtar olmadan gönderilmez.
  const unsubscribeSecret = process.env.UNSUBSCRIBE_SECRET;
  if (!dryRun && !unsubscribeSecret) throw new Error("UNSUBSCRIBE_SECRET tanımlı değil.");

  try {
    const { meetings } = JSON.parse(await readFile(MEETINGS, "utf8")) as { meetings: Meeting[] };
    // Eleme tam listeyle yapılır: --kind=result koşusu, zamanı gelmiş bir
    // hatırlatmayı "listede yok" diye eleyemesin.
    const allDue = dueNotifications(meetings, now);
    const due = allDue.filter((d) => kinds.includes(d.kind));

    if (dryRun) {
      // Aynı sorgular, geri alınan bir transaction içinde: sayılar gerçek, iz yok.
      const client = await pool.connect();
      try {
        await client.query("begin");
        const queued = await enqueue(client, due);
        const skipped = await expire(client, allDue);
        const pending = await pendingCounts(client);
        const waiting = kinds.reduce((n, k) => n + pending[k], 0);
        const room = Math.max(0, dailyCap - (await sentLastDay(client, now)));
        await report(
          `Bildirim (deneme, gönderilmedi): planlanan ${due.length}, kuyruğa ${queued}, elenen ${skipped}, ` +
            `gönderilecek ${Math.min(waiting, room)}, tavana takılan ${Math.max(0, waiting - room)}`,
        );
      } finally {
        await client.query("rollback");
        client.release();
      }
      return;
    }

    const queued = await enqueue(pool, due);
    const skipped = await expire(pool, allDue);
    const pending = await pendingCounts(pool);
    if (kinds.every((k) => pending[k] === 0)) {
      await report(`Bildirim: planlanan ${due.length}, elenen ${skipped} — gönderilecek yok.`);
      return;
    }

    const res = await drain(pool, {
      mailer: getMailer(),
      due,
      now,
      kinds,
      dailyCap,
      unsubscribeSecret: unsubscribeSecret!,
    });
    await report(
      `Bildirim: planlanan ${due.length}, kuyruğa ${queued}, elenen ${skipped}, giden ${res.sent}, ` +
        `yeniden denenecek ${res.retry}, hata ${res.failed}, tavana takılan ${res.capped}`,
    );

    // Kota yetmedi: sonuç e-postası bekletilemez, sağlayıcı kararının işareti.
    if (res.capped > 0 && (await pendingCounts(pool)).result > 0) {
      console.log(`::warning::Günlük e-posta tavanı (${dailyCap}) doldu; kuyrukta sonuç bildirimi kaldı.`);
    }
    if (res.failed > 0) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

async function report(line: string) {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n`);
}

main().catch((err) => {
  // Hata iletisi yeter; yığın izi bağlantı adresini taşıyabilir. Bağlantı
  // hatasının iletisi boş olabiliyor (AggregateError); o zaman kodu yazılır.
  const { message, code, name } = err as Error & { code?: string };
  console.error(`✗  bildirim: ${message || code || name}`);
  process.exit(1);
});
