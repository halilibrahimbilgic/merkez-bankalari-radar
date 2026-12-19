import { decisionRss } from "@/lib/data/rss-feed";

export const revalidate = 3600;

/**
 * Karar hatırlatma ve sonuç akışı (Türkçe). Üretim mantığı iki dil arasında
 * paylaşılıyor; TR GUID'leri ve öğe metinleri korunuyor.
 */
export async function GET() {
  return new Response(await decisionRss("tr"), {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
