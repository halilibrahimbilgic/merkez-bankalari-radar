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
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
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
 * MAIL_DRIVER'a göre sürücü. Üretimde açıkça seçilmelidir: sessizce konsola
 * düşmek, doğrulama bağlantılarını ve adresleri sunucu günlüğüne yazardı.
 */
export function getMailer(): Mailer {
  const driver = process.env.MAIL_DRIVER ?? (process.env.NODE_ENV === "production" ? undefined : "console");
  if (driver === "console") return consoleMailer;
  throw new Error(`MAIL_DRIVER geçersiz ya da tanımlı değil: ${driver ?? "(yok)"}`);
}
