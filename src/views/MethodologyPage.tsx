import type { Metadata } from "next";
import Link from "next/link";
import { IN_LINE_BP, SURPRISE_BP } from "@/lib/expectation-history";
import { L, languageAlternates, localePath, type Lang } from "@/lib/i18n";
import { CLAUDE_CODE_MODEL, PROMPT_VERSION, SCORING_MODEL } from "@/lib/score";

/**
 * Tek kanonik metodoloji sayfası (PDF denetimi P1): skor, olasılık ve reel
 * faiz yüzeylerinin formülü, veri tarihi, örneklemi, model sürümü ve
 * belirsizliği bir arada. Kaynakların tam listesi /hakkinda'da kalır.
 */
export function methodologyMetadata(lang: Lang): Metadata {
  const t = L(lang);
  return {
    title: t("Metodoloji", "Methodology"),
    description: t(
      "Skorlama, faiz olasılığı ve reel faiz hesaplarının formülleri, veri tarihleri, örneklem sınırları ve belirsizlikleri.",
      "Formulas, data dates, sample limits and uncertainty behind the scoring, rate probability and real rate figures.",
    ),
    alternates: languageAlternates(lang, "/metodoloji"),
  };
}

const SCALE: { band: string; tr: string; en: string }[] = [
  { band: "+7 … +10", tr: "Çok şahin", en: "Very hawkish" },
  { band: "+3 … +6", tr: "Şahin", en: "Hawkish" },
  { band: "+1 … +2", tr: "Hafif şahin", en: "Slightly hawkish" },
  { band: "0", tr: "Dengeli / nötr ya da sinyalsiz", en: "Balanced / neutral or no signal" },
  { band: "−1 … −2", tr: "Hafif güvercin", en: "Slightly dovish" },
  { band: "−3 … −6", tr: "Güvercin", en: "Dovish" },
  { band: "−7 … −10", tr: "Çok güvercin", en: "Very dovish" },
];

export function MethodologyPage({ lang }: { lang: Lang }) {
  const t = L(lang);
  const p = (path: string) => localePath(lang, path);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t("Metodoloji", "Methodology")}</h1>
        <p className="mt-2 max-w-2xl text-muted">
          {t(
            "Buradaki her sayının nasıl üretildiğini, hangi veriye dayandığını ve nereye kadar güvenilebileceğini tek yerde açıklıyoruz. Kaynakların tam listesi ayrı bir sayfada.",
            "This page explains in one place how each figure is produced, which data it rests on and how far it can be trusted. The full source list lives on a separate page.",
          )}
        </p>
        <p className="mt-2 text-sm text-muted">
          <Link href={p("/hakkinda")} className="text-accent hover:underline">
            {t("Kaynaklar ve veri güncelleme sıklığı", "Sources and update frequency")}
          </Link>{" "}
          ·{" "}
          <Link href={p("/rehber")} className="text-accent hover:underline">
            {t("Terimler rehberi", "Glossary and guides")}
          </Link>
        </p>
      </header>

      <section>
        <h2 className="mb-3 text-lg font-semibold">
          {t("Ortak kurallar: saat, veri tarihi ve tazelik", "Common rules: time, data date and freshness")}
        </h2>
        <div className="prose-width space-y-3 text-muted">
          <p>
            {t(
              "Toplantı anları kaynağın yerel saatinden UTC'ye çevrilir, arayüzde Türkiye saatiyle (TRT, UTC+3) gösterilir. Saati duyurulmayan toplantılar gün olarak gösterilir; geri sayım karar açıklamasına yöneliktir.",
              "Meeting times are converted from the source's local time to UTC and shown in Turkey time (TRT, UTC+3). Meetings without an announced time are shown as a day; the countdown refers to the decision announcement.",
            )}
          </p>
          <p>
            {t(
              "Her tablo satırı tek bir veri anına (as-of) aittir: piyasa kapanışı, anket toplama tarihi, öncü enflasyon ya da gerçekleşmiş enflasyon. Farklı tarih ve veri türleri aynı ekranda yan yana görünebilir; bu eşzamanlı bir karşılaştırma anlamına gelmez. Altbilgideki göreli sürelerin yanında mutlak senkronizasyon damgası (ör. “19 Aralık 2026 05:01 TRT (UTC+3)”) verilir.",
              "Each table row belongs to a single data vintage (as-of): a market close, a survey collection date, preliminary inflation or realised inflation. Different dates and data types can appear side by side; that is not a synchronous comparison. The footer pairs relative times with an absolute synchronisation stamp (e.g. “19 December 2026 05:01 TRT (UTC+3)”).",
            )}
          </p>
          <p>
            {t(
              "Takvim günlük, haberler yarım saatte bir, konuşmalar ve skorlar günlük işlerle güncellenir; sayfalar en fazla bir saat önbellekle sunulur. Kaynak gecikirse veya iş başarısız olursa eski veri görünür kalabilir — tazelik göstergesine bakın.",
              "The calendar is refreshed daily, news every half hour, speeches and scores by daily jobs; pages are served with at most one hour of cache. If a source is late or a job fails, older data may remain visible — check the freshness indicator.",
            )}
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">{t("Şahin / güvercin skoru", "Hawk / dove score")}</h2>
        <div className="prose-width space-y-3 text-muted">
          <p>
            {t(
              "Konuşmalar ve karar metinleri aynı −10…+10 ölçeğinde puanlanır. Ölçek basamakları prompt içinde açıkça tanımlıdır; sadece para politikası sinyali taşıyan metinler puanlanır.",
              "Speeches and statements are scored on the same −10…+10 scale. Each step is defined explicitly in the prompt; only texts carrying a monetary policy signal are scored.",
            )}
          </p>
          <dl className="grid gap-1 rounded border border-border p-3 text-sm sm:grid-cols-2">
            {SCALE.map((row) => (
              <div key={row.band} className="flex gap-2">
                <dt className="w-20 shrink-0 font-medium tabular text-foreground">{row.band}</dt>
                <dd>{lang === "en" ? row.en : row.tr}</dd>
              </div>
            ))}
          </dl>
          <p>
            {t(
              `Model ve prompt sürümü her kayda yazılır: API ile üretilen kayıtlarda model=${SCORING_MODEL}, abonelik/cron yolunda model=${CLAUDE_CODE_MODEL} (takma ad), prompt sürümü v${PROMPT_VERSION}. Prompt değişirse eski ve yeni skorlar ayrıştırılır; v3'te ölçek v2 ile aynıdır, yalnızca iki dilli çıktı eklenmiştir. Çalıştırma zamanı (scoredAt) ve yol (scoredVia) kayıtta tutulur.`,
              `Every record stores its model and prompt version: ${SCORING_MODEL} for API-scored records, ${CLAUDE_CODE_MODEL} (alias) for the subscription/cron path, prompt version v${PROMPT_VERSION}. If the prompt changes, old and new scores remain distinguishable; the scale in v3 is unchanged from v2, only bilingual output was added. The run time (scoredAt) and path (scoredVia) are stored too.`,
            )}
          </p>
          <p>
            {t(
              "Sıfır iki anlama gelebilir: dengeli duruş ya da hiç sinyal yok. Bunlar ayrı tutulur; sinyalsiz kayıtlar banka ortalamalarına katılmaz. Finansal istikrar veya denetim konulu konuşmalar genellikle bu kategoriye girer.",
              "Zero can mean either a balanced stance or no signal at all. We keep them apart: no-signal records are excluded from bank averages. Speeches on financial stability or supervision usually fall into this category.",
            )}
          </p>
          <p>
            <strong className="text-foreground">
              {t("Belirsizlik ve sınırlamalar", "Uncertainty and limitations")}
            </strong>{" "}
            {t(
              "Skorlamada insan kodlayıcı doğrulaması, kalibrasyon ölçümü veya yayımlanmış güven aralığı yoktur. Koşullu ifadeler (“if”, “expect”, “depending on data”) gerekçede bazen daha kesin görünebilir. Puanlar ölçülmüş bir endeks değil, otomatik üretilmiş bir yön göstergesidir. Banka ortalamasında N<5 ise örneklem yetersiz sayılır; tek bir kayıt komite eğilimi olarak okunmamalıdır.",
              "There is no human coder validation, calibration measurement or published confidence interval. Conditional wording (“if”, “expect”, “depending on data”) can appear more certain in the rationale. Scores are an automatically generated directional indicator, not a measured index. A bank average with N<5 is an insufficient sample; a single record should not be read as a committee tendency.",
            )}
          </p>
          <p>
            {t(
              "Her kayıt gerekçesi ve kaynak bağlantısıyla birlikte sunulur; özet özgün metnin yerini tutmaz. BIS bazı konuşmaların yalnızca girişini yayımlar, bu kayıtlar işaretlenir.",
              "Each record is shown with its rationale and a link to the source; the summary does not replace the original text. BIS publishes only the introduction of some speeches, and those records are flagged.",
            )}
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">{t("Faiz olasılığı ve sürpriz", "Rate probabilities and surprise")}</h2>
        <div className="prose-width space-y-3 text-muted">
          <p>
            {t(
              "İki veri türü birbirine karıştırılmaz: Atlanta Fed'in Market Probability Tracker dağılımları CME 3 aylık SOFR opsiyonlarından türetilir ve üç aylık ortalama faize aittir — tek bir FOMC toplantısının 25 baz puanlık adım olasılığı değildir. BoE için günlük SONIA OIS forward eğrisi kullanılır: toplantılar arası ortalama forward, o günün gerçekleşen SONIA'sı üzerine eklenir; 25 baz puanlık adım varsayımıyla yaklaşık olasılık üretilir. Anketler (TCMB PKA, ECB SMA, NY Fed SME) piyasa fiyatlaması değil, katılımcı beklentisidir.",
              "Two data types are kept separate: the Atlanta Fed Market Probability Tracker distributions are derived from CME three-month SOFR options and refer to the three-month average rate — not to the probability of a 25 bp move at a single FOMC meeting. For the BoE we use the daily SONIA OIS forward curve: the average forward between meetings is added to that day's realised SONIA, and an approximate probability is derived assuming 25 bp steps. Surveys (CBRT PKA, ECB SMA, NY Fed SME) reflect participants' expectations, not market pricing.",
            )}
          </p>
          <p>
            {t(
              `"Yön özeti"ndeki artış/sabit/indirim yüzdeleri birbirini tamamlar. Dağılım bantlarının yüzdeleri uç kutuları kapsamadığından toplamı %100'den küçük olabilir; eksik kısım uç değerlerdir. İki gösterim aynı evreni anlatmaz.`,
              `The hike/hold/cut percentages in the "direction" summary add up to 100%. Distribution bands can sum to less than 100% because tail buckets are not shown; the difference belongs to the extremes. The two displays do not describe the same universe.`,
            )}
          </p>
          <p>
            {t(
              `Karar sürprizi, bir önceki karardan sonra ve bu karardan önce oluşmuş son beklentiyle karşılaştırılır. Fark baz puandır: ${IN_LINE_BP} bp'den küçükse “beklentiyle uyumlu”, ${SURPRISE_BP} bp ve üzeri “sürpriz”, arası “biraz şahin/güvercin”. BoJ ve RBA için yeniden yayımlanabilir beklenti kaynağı olmadığından sürpriz hesaplanmaz.`,
              `A decision is compared with the latest expectation formed after the previous decision and before this one. The gap is in basis points: below ${IN_LINE_BP} bp is "in line", ${SURPRISE_BP} bp or more a "surprise", in between "slightly hawkish/dovish". No surprise is computed for the BoJ or RBA because there is no republishable expectation source.`,
            )}
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">
          {t("Reel faiz: basit, Fisher ve ileri dönük", "Real rates: simple, Fisher and forward-looking")}
        </h2>
        <div className="prose-width space-y-3 text-muted">
          <p>
            {t(
              "Politika faizi Fed'de aralığın orta noktası (ör. %3,75–4,00 → %3,875), diğer bankalarda tek orandır. Basit reel faiz = politika − yıllık enflasyon. Fisher reel faiz = ((1 + politika/100) ÷ (1 + enflasyon/100) − 1) × 100. İleri dönük reel faiz, aynı iki formülle beklenen enflasyon kullanılarak hesaplanır (TCMB kartı).",
              "The policy rate is the midpoint of the range for the Fed (e.g. 3.75–4.00% → 3.875%) and a single rate for the other banks. Simple real rate = policy − annual inflation. Fisher real rate = ((1 + policy/100) ÷ (1 + inflation/100) − 1) × 100. The forward-looking real rate uses the same formulas with expected inflation (CBRT card).",
            )}
          </p>
          <p>
            {t(
              "Yüksek enflasyonda basit fark ile bileşik Fisher sonucu maddeten ayrışır; ikisi ayrı sütunlar olarak gösterilir. Ham enflasyon girdisi en az iki ondalık yazılır; Fed orta noktası yuvarlanmadan hesaba girer, sonuç iki ondalıkta sunulur. Her değerin yöntemi ve veri tarihi satırda belirtilir; öncü enflasyon ile gerçekleşmiş enflasyon aynı tür veri değildir.",
              "At high inflation the simple difference and the compounded Fisher result materially diverge; both are shown as separate columns. The raw inflation input is displayed with at least two decimals; the Fed midpoint enters the calculation unrounded and the result is shown to two decimals. Each value carries its method and data date; preliminary and realised inflation are not the same kind of data.",
            )}
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">{t("Sorumluluk reddi", "Disclaimer")}</h2>
        <p className="prose-width text-muted">
          {t(
            "Bu site kişisel kullanım ve eğitim amaçlıdır; hiçbir içerik yatırım tavsiyesi değildir. Veriler otomatik derlenir, lisans ve yayımcı şartları nedeniyle bazı metinler gösterilmez. Hata veya gecikme olabilir; karar vermeden önce merkez bankalarının kendi duyurularını esas alın.",
            "This site is for personal and educational use; nothing here is investment advice. Data is compiled automatically and some texts cannot be shown due to licences and publisher terms. Errors and delays are possible; rely on the central banks' own announcements before making any decision.",
          )}
        </p>
      </section>
    </div>
  );
}
