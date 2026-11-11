"use client";

import { useState, type FormEvent } from "react";
import type { Preferences } from "@/lib/account/preferences";
import { L, type Lang } from "@/lib/i18n";
import type { BankCode } from "@/lib/types";

type Status = "idle" | "saving" | "saved" | "error";

/**
 * Bildirim tercihleri: takip edilen bankalar, iki bildirim anahtarı ve
 * e-posta dili. Tek "Kaydet": form tercihlerin tamamını gönderir
 * (PUT /api/account/preferences), istek tekrarlansa da sonuç aynıdır.
 * Banka adları sunucudan gelir (sayfanın dilinde).
 */
export function PreferencesForm({
  lang,
  initial,
  banks,
}: {
  lang: Lang;
  initial: Preferences;
  banks: { code: BankCode; name: string; detail: string }[];
}) {
  const t = L(lang);
  const [prefs, setPrefs] = useState(initial);
  const [status, setStatus] = useState<Status>("idle");

  // Her değişiklik eski "kaydedildi" iletisini siler: ekrandaki durum kayıtlı
  // olanla aynı değilken "kaydedildi" yazmasın.
  const change = (patch: Partial<Preferences>) => {
    setPrefs((p) => ({ ...p, ...patch }));
    setStatus("idle");
  };
  const toggleBank = (code: BankCode, on: boolean) =>
    change({ banks: on ? [...prefs.banks, code] : prefs.banks.filter((b) => b !== code) });

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus("saving");
    try {
      const res = await fetch("/api/account/preferences", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(prefs),
      });
      // 401: oturum bu sırada kapanmış (ör. başka cihazda şifre değişti).
      if (res.status === 401) return window.location.reload();
      setStatus(res.ok ? "saved" : "error");
    } catch {
      setStatus("error");
    }
  }

  const check = "mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]";
  const row = "flex min-h-11 cursor-pointer items-start gap-3 py-2";

  return (
    <form onSubmit={onSubmit} className="card space-y-6 p-5">
      <fieldset>
        <legend className="font-medium">{t("Takip ettiğim bankalar", "Banks I follow")}</legend>
        <div className="mt-2 grid gap-x-4 sm:grid-cols-2">
          {banks.map((bank) => (
            <label key={bank.code} className={row}>
              <input
                type="checkbox"
                checked={prefs.banks.includes(bank.code)}
                onChange={(e) => toggleBank(bank.code, e.target.checked)}
                className={check}
              />
              <span>
                <span className="font-medium">{bank.name}</span>{" "}
                <span className="text-sm text-muted">{bank.detail}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-medium">{t("E-posta bildirimleri", "Email notifications")}</legend>
        <div className="mt-2">
          <label className={row}>
            <input
              type="checkbox"
              checked={prefs.notifyReminder}
              onChange={(e) => change({ notifyReminder: e.target.checked })}
              className={check}
            />
            <span>
              {t("Karardan bir gün önce hatırlat", "Remind me the day before a decision")}
            </span>
          </label>
          <label className={row}>
            <input
              type="checkbox"
              checked={prefs.notifyResult}
              onChange={(e) => change({ notifyResult: e.target.checked })}
              className={check}
            />
            <span>{t("Karar açıklanınca sonucu gönder", "Send me the result when a decision is announced")}</span>
          </label>
        </div>
        <p className="mt-1 text-sm text-muted">
          {t(
            "Yalnızca seçtiğiniz bankalar için e-posta gönderilir; banka seçmezseniz e-posta almazsınız.",
            "Emails are sent only for the banks you select; with no bank selected you receive no email.",
          )}
        </p>
      </fieldset>

      <div>
        <label htmlFor="pref-locale" className="font-medium">
          {t("E-posta dili", "Email language")}
        </label>
        <select
          id="pref-locale"
          value={prefs.locale}
          onChange={(e) => change({ locale: e.target.value as Lang })}
          className="mt-1 block min-h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-base text-foreground sm:w-auto"
        >
          <option value="tr">Türkçe</option>
          <option value="en">English</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={status === "saving"}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-background disabled:cursor-wait"
        >
          {status === "saving" ? t("Kaydediliyor…", "Saving…") : t("Kaydet", "Save")}
        </button>
        {/* Bölge hep sayfada durur: içeriği değişince ekran okuyucu duyurur. */}
        <p role="status" className="text-sm">
          {status === "saved" && t("Tercihleriniz kaydedildi.", "Your preferences have been saved.")}
        </p>
        <p role="alert" className="text-sm text-hawk">
          {status === "error" && t("Kaydedilemedi. Biraz sonra yeniden deneyin.", "Could not save. Try again shortly.")}
        </p>
      </div>
    </form>
  );
}
