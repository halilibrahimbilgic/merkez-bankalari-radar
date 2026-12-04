/**
 * Cron'da haber akışının sessizce durmasını yakalar: en yeni haber 48 saatten
 * eskiyse işi kırmızıya çevirir. news.yml model hatasını `continue-on-error`
 * ile tolere ediyor (30 dakikada bir kırmızıya dönmesin diye); bu yüzden
 * alarm burada, günlük işte bir kez verilir.
 *
 *   npm run news:check
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NewsStore } from "../src/lib/news";

const NEWS = path.join(process.cwd(), "data", "news", "news.json");
/**
 * Akışlar günlük yayımlıyor; son 30 günde en uzun sessizlik ~30 saat.
 * 48 saat, geçici bir sakinliği değil gerçek bir arızayı yakalar.
 */
const MAX_AGE_HOURS = 48;

async function main() {
  const store = JSON.parse(await readFile(NEWS, "utf8")) as NewsStore;
  const newest = store.items.reduce(
    (a, b) => (b.publishedAt > a.publishedAt ? b : a),
    store.items[0],
  );

  if (!newest) {
    console.log(`::error title=Haber akışı boş::${store.items.length} haber kaydı yok.`);
    process.exit(1);
  }

  const ageHours = (Date.now() - Date.parse(newest.publishedAt)) / 3_600_000;
  if (ageHours <= MAX_AGE_HOURS) {
    console.log(
      `✓ En yeni haber ${Math.round(ageHours)} saatlik (${newest.publishedAt}): ${newest.titleTr}`,
    );
    return;
  }

  console.log(
    `::error title=Haber akışı durdu::En yeni haber ${Math.round(ageHours)} saat önce ` +
      `(${newest.publishedAt}). Özetleme ya da akışlar kırılmış olabilir; ` +
      `news.yml sonuçlarına ve CLAUDE_CODE_OAUTH_TOKEN / ANTHROPIC_API_KEY durumuna bakın.`,
  );
  console.log(`Son haber: ${newest.titleTr} — ${newest.url}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
