/**
 * Cron'da skorlama birikimini denetler: skorsuz konuşma kaldıysa işi kırmızıya
 * çevirir. Skorlama adımlarındaki `continue-on-error` kaldırıldığı için model
 * ya da içe aktarma hatası zaten kırmızı; bu adım, token hiç tanımlı değilken
 * (adımlar tümüyle atlanırken) oluşan sessiz birikimi yakalar.
 *
 *   npm run score:check
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Speech } from "../src/lib/types";

const SEED = path.join(process.cwd(), "data", "seed", "speeches.json");

async function main() {
  const store = JSON.parse(await readFile(SEED, "utf8")) as { speeches: Speech[] };
  const pending = store.speeches.filter((s) => s.hawkDoveScore === undefined);

  if (pending.length === 0) {
    console.log(`✓ Tüm konuşmalar skorlu (${store.speeches.length}).`);
    return;
  }

  const reason =
    process.env.HAS_CLAUDE_TOKEN === "true"
      ? "Skorlama adımları çalıştı ama skorsuz konuşmalar kaldı."
      : "CLAUDE_CODE_OAUTH_TOKEN tanımlı değil; skorlama adımları atlandı.";
  const sample = pending.slice(0, 5).map((s) => `- ${s.id}`).join("\n");
  console.log(`::error title=Skorlama birikti::${pending.length} konuşma skorsuz. ${reason}`);
  console.log(`${pending.length} skorsuz konuşma:\n${sample}${pending.length > 5 ? `\n… +${pending.length - 5}` : ""}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
