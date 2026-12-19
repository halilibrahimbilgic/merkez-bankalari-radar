import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const src = (rel: string) => readFileSync(path.join(process.cwd(), "src", rel), "utf8");

// Denetim 8.1/8.3: Recharts'ın varsayılan katmanı SVG'ye role="application"
// veriyor ama anlamlı ad taşımıyordu. Grafiklerin erişilebilir adı sarmalayıcıda.
test("grafiklerde Recharts erişilebilirlik katmanı kapalı", () => {
  for (const file of [
    "components/TimeSeriesChart.tsx",
    "components/CycleChart.tsx",
    "components/ProbabilityChart.tsx",
    "components/ExpectedPathChart.tsx",
  ]) {
    const code = src(file);
    assert.match(code, /accessibilityLayer=\{false\}/, file);
  }
  const figure = src("components/ChartFigure.tsx");
  assert.match(figure, /role="img"/);
  assert.match(figure, /aria-label=\{label\}/);
  assert.match(figure, /<caption/);
});

test("İngilizce gezinmede 'Rate probabilities' standardı", () => {
  const shell = src("views/SiteShell.tsx");
  assert.match(shell, /"Rate probabilities"/);
  assert.doesNotMatch(shell, /"Rate odds"/);
});

test("reel faiz girdileri görünür ve yeniden üretilebilir", () => {
  const page = src("views/RealRatesPage.tsx");
  assert.match(page, /fmtPercent\(r\.inflation\.yoy, lang, 2\)/);
  assert.match(page, /tam baz puan ortası/);
});

test("veri tazeliğinde göreli sürenin yanında mutlak damga", () => {
  const freshness = src("components/DataFreshness.tsx");
  assert.match(freshness, /formatSyncStamp\(/);
  assert.match(freshness, /son senkronizasyon/);
});
