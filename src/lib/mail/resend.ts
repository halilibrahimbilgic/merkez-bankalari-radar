import { MailError, type Mailer } from "./mailer";

const ENDPOINT = "https://api.resend.com/emails";

/**
 * Resend sürücüsü: SDK yok, tek bir HTTP çağrısı.
 *
 * Hata iletisi yalnızca durum kodunu ve sağlayıcının hata adını taşır;
 * alıcının adresi ya da yanıt gövdesi iletiye girmez (günlükler herkese açık
 * olabilir — GitHub Actions).
 */
export function createResendMailer(
  { apiKey, from }: { apiKey: string; from: string },
  // Testler sahte fetch verir.
  fetchImpl: typeof fetch = fetch,
): Mailer {
  return {
    async send({ to, subject, text, html, idempotencyKey, headers }) {
      let res: Response;
      try {
        res = await fetchImpl(ENDPOINT, {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
            // Aynı anahtarla ikinci istek sağlayıcıda yok sayılır: gönderimle
            // "gönderildi" kaydı arasında kesilen iş yeniden denediğinde
            // e-posta iki kez gitmez.
            ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
          },
          body: JSON.stringify({ from, to: [to], subject, text, html, headers }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch (err) {
        // Ağ hatası ya da zaman aşımı: yeniden denenebilir.
        throw new MailError(`Resend: ${(err as Error).name}`, true);
      }
      if (res.ok) return;

      const data = (await res.json().catch(() => null)) as { name?: string } | null;
      // 429 (kota/hız) ve 5xx geçicidir; diğer 4xx (geçersiz adres, doğrulanmamış
      // alan adı, hatalı anahtar) yeniden denemekle düzelmez.
      const transient = res.status === 429 || res.status >= 500;
      throw new MailError(`Resend: HTTP ${res.status}${data?.name ? ` ${data.name}` : ""}`, transient);
    },
  };
}
