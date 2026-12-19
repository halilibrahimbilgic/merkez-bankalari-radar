import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

/**
 * Model/abonelik hatası yeşil gizlenmesin: workflow'larda Claude adımlarının
 * `continue-on-error` değeri yok; eksik çıktı ::warning:: / ::error:: ile
 * görünür. (PDF denetimi sonrası V-2 / alarm görünürlüğü.)
 */
test("Claude model adımları continue-on-error ile gizlenmiyor", () => {
  const news = root(".github/workflows/news.yml");
  const daily = root(".github/workflows/fetch-meetings.yml");
  for (const [name, text] of [
    ["news.yml", news],
    ["fetch-meetings.yml", daily],
  ] as const) {
    const blocks = text.split(/^      - name: /m).slice(1);
    for (const block of blocks.filter((b) => /Claude ile/.test(b.split("\n")[0]))) {
      assert.doesNotMatch(block, /continue-on-error:\s*true/, `${name}: ${block.split("\n")[0]}`);
    }
  }
});

test("eksik model çıktıları workflow'da görünür uyarı verir", () => {
  const news = root(".github/workflows/news.yml");
  const daily = root(".github/workflows/fetch-meetings.yml");
  assert.match(daily, /::warning title=Konuşma skoru eksik/);
  assert.match(news, /::warning title=Haber özeti eksik/);
  assert.match(news, /::warning title=Karar özeti eksik/);
  assert.match(news, /::warning title=Tutanak özeti eksik/);
});

test("Telegram haber penceresi 24 saat (12 saatlik sessiz düşüş yok)", () => {
  const code = root("scripts/post-telegram.ts");
  assert.match(code, /const NEWS_MAX_AGE_HOURS = 24;/);
});

test("workflow dosya adı sabit:news.yml harici cron tetikleyicisi", () => {
  const news = root(".github/workflows/news.yml");
  assert.match(news, /cron: "7,37 \* \* \* \*"/);
  assert.match(news, /workflow_dispatch:/);
});
