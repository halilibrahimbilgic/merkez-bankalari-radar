import { createResendMailer } from "./resend";

/**
 * E-posta gönderiminin tek kapısı. Sağlayıcı bu arayüzün arkasındadır:
 * değişirse (ör. günlük kota yetmezse) yalnızca sürücü değişir.
 *
 * "server-only" değildir: scripts/ altındaki işler ve testler de içe aktarır.
 */
export interface MailMessage {
  to: string;
  subject: string;
  /** Düz metin gövde — HTML göstermeyen istemciler ve spam süzgeçleri için. */
  text: string;
  html: string;
  /** Aynı anahtarla yinelenen gönderim sağlayıcıda yok sayılır (bildirim kuyruğu). */
  idempotencyKey?: string;
  /** Ek e-posta başlıkları (bildirimlerde List-Unsubscribe). */
  headers?: Record<string, string>;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/**
 * Gönderim hatası. `transient` ise (ağ, 429, 5xx) yeniden denemek anlamlıdır;
 * değilse (geçersiz adres, hatalı yapılandırma) denemek sonucu değiştirmez.
 */
export class MailError extends Error {
  constructor(
    message: string,
    readonly transient: boolean,
  ) {
    super(message);
    this.name = "MailError";
  }
}

/**
 * Geliştirme sürücüsü: e-postayı göndermez, terminale yazar. Doğrulama ve
 * sıfırlama bağlantıları buradan kopyalanır.
 */
export const consoleMailer: Mailer = {
  async send({ to, subject, text }) {
    console.log(`\n--- e-posta (gönderilmedi) → ${to}\n${subject}\n\n${text}\n---\n`);
  },
};

/** Test sürücüsü: gönderilenleri dizide tutar. */
export function createMemoryMailer(): { mailer: Mailer; sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return {
    sent,
    mailer: {
      async send(message) {
        sent.push(message);
      },
    },
  };
}

/**
 * MAIL_DRIVER'a göre sürücü: "resend" (üretim) ya da "console". Üretimde
 * açıkça seçilmelidir: sessizce konsola düşmek, doğrulama bağlantılarını ve
 * adresleri sunucu günlüğüne yazardı.
 */
export function getMailer(): Mailer {
  const driver = process.env.MAIL_DRIVER ?? (process.env.NODE_ENV === "production" ? undefined : "console");
  if (driver === "console") return consoleMailer;
  if (driver === "resend") {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.MAIL_FROM;
    if (!apiKey || !from) throw new Error("MAIL_DRIVER=resend için RESEND_API_KEY ve MAIL_FROM gerekir.");
    return createResendMailer({ apiKey, from });
  }
  throw new Error(`MAIL_DRIVER geçersiz ya da tanımlı değil: ${driver ?? "(yok)"}`);
}
