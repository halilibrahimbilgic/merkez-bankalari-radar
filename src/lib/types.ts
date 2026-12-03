import type { TextLicense } from "./text-license";
export type BankCode = "fed" | "ecb" | "tcmb" | "boe" | "boj" | "rba";

export interface CentralBank {
  code: BankCode;
  /** Kısa ad (Türkçe arayüz): "TCMB", "Fed". */
  nameTr: string;
  /** Kısa ad (İngilizce arayüz): TCMB İngilizcede "CBRT" diye bilinir. */
  shortEn: string;
  /** Tam resmî ad, Türkçe: "Türkiye Cumhuriyet Merkez Bankası". */
  fullTr: string;
  /** Tam resmî ad, İngilizce. */
  nameEn: string;
  countryTr: string;
  countryEn: string;
  timezone: string;
  rateNameTr: string;
  rateNameEn: string;
  websiteUrl: string;
  sortOrder: number;
}

/**
 * "minutes" hiçbir kaynak tarafından üretilmiyor; veritabanı CHECK'inde
 * (db/migrations/001_init.sql) ve haftalık kart/Telegram süzgeçlerinde
 * savunma olarak duruyor — kaldırmak göç ve üç dosya demek.
 */
export type MeetingType = "rate_decision" | "minutes" | "projections";
/** "cancelled" bugün hiçbir betik yazmaz (iptal kaynaktan düşer); elle yazılırsa okuyucular yok sayar. */
export type MeetingStatus = "scheduled" | "done" | "cancelled";

export interface Meeting {
  id: string;
  bankCode: BankCode;
  /** Karar anı, UTC ISO-8601. Saat belli değilse gün başı + timeTbd=true. */
  meetingAt: string;
  timeTbd: boolean;
  type: MeetingType;
  status: MeetingStatus;
  /** Fed için hedef aralığın üst sınırı; tek oranlı bankalarda oranın kendisi. */
  decisionRate?: number;
  /** Yalnızca aralık ilan eden bankalarda (Fed) dolu. */
  decisionRateLower?: number;
  previousRate?: number;
  decisionNoteTr?: string;
  sourceUrl?: string;
}

export type ScoredVia = "api" | "session" | "claude-code" | "assistant";

export interface Speech {
  id: string;
  bankCode: BankCode;
  speakerName: string;
  speakerRoleTr?: string;
  title: string;
  /** YYYY-MM-DD */
  speechDate: string;
  sourceUrl: string;
  /** Eski seed alanı; artık yazılmıyor (bkz. scripts/speech-text.ts). */
  rawText?: string;
  /**
   * BIS beslemesindeki İngilizce tanıtım cümlesi: konuşmacının kurumu, etkinlik
   * ve yer. Tam metnin yayımlanabilirliği buradaki kurumdan belirlenir.
   */
  contextEn?: string;
  /** Tam metin sitede yayımlanabiliyorsa lisansı (src/lib/text-license.ts). */
  textLicense?: TextLicense;
  summaryTr?: string;
  /** Başlığın Türkçesi (kaynak başlık İngilizce). Yoksa arayüz İngilizce başlığa düşer. */
  titleTr?: string;
  /** contextEn'in Türkçesi. */
  contextTr?: string;
  /** İngilizce arayüz için özet ve gerekçe. */
  summaryEn?: string;
  scoreRationaleEn?: string;
  /** -10 (çok güvercin) .. +10 (çok şahin) */
  hawkDoveScore?: number;
  /**
   * Konuşma para politikası duruşuna dair sinyal taşıyor mu?
   * Düzenleme/denetim konuşmaları 0 puan alır ama bu "nötr duruş" değildir —
   * banka ortalamalarına katılmazlar.
   */
  hasPolicySignal?: boolean;
  scoreRationaleTr?: string;
  model?: string;
  /** Skorun hangi prompt sürümüyle üretildiği — karşılaştırılabilirlik için. */
  promptVersion?: string;
  scoredAt?: string;
  /**
   * Skorun nasıl üretildiği. "api" = score:speeches script'i,
   * "session" = Claude Code oturumunda elle üretildi (API kredisi yokken),
   * "claude-code" = günlük cron'da Claude aboneliğiyle (claude-code-action).
   */
  scoredVia?: ScoredVia;
  /** BIS bazı konuşmaların yalnızca girişini HTML'de yayımlar; tam metin PDF'tedir. */
  textIsExcerpt?: boolean;
}

export interface RateProbability {
  bankCode: BankCode;
  meetingId: string;
  /** Baz puan: -50, -25, 0, 25 ... */
  scenarioBps: number;
  probabilityPct: number;
  calculatedAt: string;
  sourceNoteTr?: string;
}
