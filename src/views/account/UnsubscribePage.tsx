import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UnsubscribeForm } from "@/components/account/UnsubscribeForm";
import { accountsEnabled } from "@/lib/db";
import { L, type Lang } from "@/lib/i18n";

/**
 * E-postadaki "bu bildirimleri durdur" bağlantısının açtığı onay sayfası.
 * Statik üretilir; belirteci (?t=) istemci okur. Sayfayı açmak hiçbir şeyi
 * değiştirmez — e-posta tarayıcıları bağlantıları önceden açar; bildirimler
 * düğmeye basılınca kapanır. Oturum istemez.
 */
export function unsubscribeMetadata(lang: Lang): Metadata {
  return { title: L(lang)("Bildirimleri durdur", "Stop notifications"), robots: { index: false, follow: false } };
}

export function UnsubscribePage({ lang }: { lang: Lang }) {
  if (!accountsEnabled()) notFound();
  const t = L(lang);

  return (
    <div className="mx-auto max-w-md space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t("Bildirimleri durdur", "Stop notifications")}</h1>
        <p className="mt-2 text-muted">
          {t(
            "Faiz kararı hatırlatmalarını ve sonuç e-postalarını durdurmak üzeresiniz. Hesabınız ve takip ettiğiniz bankalar silinmez; bildirimleri hesap sayfanızdan yeniden açabilirsiniz.",
            "You are about to stop rate decision reminders and result emails. Your account and the banks you follow are kept; you can turn notifications back on from your account page.",
          )}
        </p>
      </header>

      <noscript>
        <p className="rounded-md border border-hawk/40 bg-hawk/5 p-3 text-sm">
          {t(
            "Bu düğme JavaScript gerektirir. Tarayıcınızda JavaScript'i açıp sayfayı yenileyin.",
            "This button requires JavaScript. Enable JavaScript in your browser and reload the page.",
          )}
        </p>
      </noscript>

      <UnsubscribeForm lang={lang} />
    </div>
  );
}
