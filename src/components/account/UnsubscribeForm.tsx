"use client";

import Link from "next/link";
import { useState } from "react";
import { L, localePath, type Lang } from "@/lib/i18n";

type State = "idle" | "submitting" | "done" | "invalid" | "error";

/** Onay düğmesi: adresteki belirteci (?t=) çıkış ucuna POST eder. */
export function UnsubscribeForm({ lang }: { lang: Lang }) {
  const t = L(lang);
  const [state, setState] = useState<State>("idle");

  async function submit() {
    const token = new URLSearchParams(window.location.search).get("t");
    if (!token) return setState("invalid");
    setState("submitting");
    try {
      const res = await fetch(`/api/unsubscribe?t=${encodeURIComponent(token)}`, { method: "POST" });
      setState(res.ok ? "done" : res.status === 400 ? "invalid" : "error");
    } catch {
      setState("error");
    }
  }

  const account = (
    <Link href={localePath(lang, "/hesap")} className="mt-2 inline-flex min-h-6 items-center font-medium text-accent underline">
      {t("Bildirim ayarları", "Notification settings")}
    </Link>
  );

  return (
    <div className="space-y-4">
      {/* Bölgeler hep sayfada durur: içeriği değişince ekran okuyucu duyurur. */}
      <div role="alert">
        {(state === "invalid" || state === "error") && (
          <div className="rounded-md border border-hawk/40 bg-hawk/5 p-3 text-sm">
            <p>
              {state === "invalid"
                ? t(
                    "Bu bağlantı geçersiz ya da eksik. Bildirimleri hesap sayfanızdan kapatabilirsiniz.",
                    "This link is invalid or incomplete. You can turn notifications off from your account page.",
                  )
                : t("Bir sorun oluştu. Biraz sonra yeniden deneyin.", "Something went wrong. Try again in a moment.")}
            </p>
            {state === "invalid" && account}
          </div>
        )}
      </div>

      <div role="status">
        {state === "done" && (
          <div className="rounded-md border border-border bg-accent-soft p-3 text-sm">
            <p>
              {t(
                "Bildirimler durduruldu. Size artık karar e-postası göndermeyeceğiz.",
                "Notifications are stopped. We will no longer send you decision emails.",
              )}
            </p>
            {account}
          </div>
        )}
      </div>

      {state !== "done" && (
        <button
          type="button"
          onClick={submit}
          disabled={state === "submitting"}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 text-base font-semibold text-background disabled:cursor-wait"
        >
          {state === "submitting" ? t("Gönderiliyor…", "Sending…") : t("Bildirimleri durdur", "Stop notifications")}
        </button>
      )}
    </div>
  );
}
