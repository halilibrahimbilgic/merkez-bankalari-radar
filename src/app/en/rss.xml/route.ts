import { decisionRss } from "@/lib/data/rss-feed";

export const revalidate = 3600;

/** İngilizce karar akışı: aynı kararlar, İngilizce başlık/açıklama ve ayrı GUID. */
export async function GET() {
  return new Response(await decisionRss("en"), {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
