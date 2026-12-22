import type { Metadata } from "next";
import { AuthForm } from "@/components/account/AuthForm";
import { PreferencesForm } from "@/components/account/PreferencesForm";
import { SignOutButton } from "@/components/account/SignOutButton";
import { Callout } from "@/components/ui";
import { getPreferences } from "@/lib/account/preferences";
import { requireUser } from "@/lib/auth/session";
import { ALL_BANKS, bankFullName, bankName } from "@/lib/banks";
import { getAccountsPool } from "@/lib/db";
import { L, localePath, type Lang } from "@/lib/i18n";

/**
 * Hesap sayfası. Oturumu okuduğu için sitedeki tek dinamik (isteğe özel)
 * sayfadır; oturum yoksa girişe yönlendirir.
 */

export function accountMetadata(lang: Lang): Metadata {
  return { title: L(lang)("Hesabım", "My account"), robots: { index: false, follow: false } };
}

export async function AccountPage({ lang }: { lang: Lang }) {
  const user = await requireUser(lang);
  const t = L(lang);
  // requireUser hesap özelliği kapalıyken 404 verir; buraya gelindiyse havuz vardır.
  const { emailBlocked, ...prefs } = await getPreferences(getAccountsPool()!, user.id, lang);
  const banks = ALL_BANKS.map((b) => ({ code: b.code, name: bankName(b, lang), detail: bankFullName(b, lang) }));

  return (
    <div className="mx-auto max-w-md space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t("Hesabım", "My account")}</h1>
        <p className="mt-2 break-words text-muted">
          {t("Giriş yapılan adres:", "Signed in as:")} <span className="text-foreground">{user.email}</span>
        </p>
      </header>

      <section aria-labelledby="bildirim">
        <h2 id="bildirim" className="mb-3 text-lg font-semibold">
          {t("Takip ve bildirimler", "Following and notifications")}
        </h2>
        {emailBlocked && (
          <div className="mb-3">
            <Callout tone="warn" title={t("Bildirimler durduruldu", "Notifications are paused")}>
              {emailBlocked === "bounce"
                ? t(
                    "Adresinize gönderdiğimiz e-posta geri döndü. Adresin çalıştığından emin olup bize yazın.",
                    "An email we sent to your address bounced. Make sure the address works, then contact us.",
                  )
                : t(
                    "E-postamız gereksiz (spam) olarak işaretlendi; bu yüzden gönderimi durdurduk. Yeniden almak isterseniz bize yazın.",
                    "Our email was marked as spam, so we stopped sending. Contact us if you want to receive emails again.",
                  )}
            </Callout>
          </div>
        )}
        <PreferencesForm lang={lang} initial={prefs} banks={banks} />
      </section>

      <section aria-labelledby="sifre">
        <h2 id="sifre" className="mb-3 text-lg font-semibold">
          {t("Şifre değiştir", "Change password")}
        </h2>
        <AuthForm mode="change-password" lang={lang} />
      </section>

      <section aria-labelledby="oturum">
        <h2 id="oturum" className="mb-3 text-lg font-semibold">
          {t("Oturum", "Session")}
        </h2>
        <SignOutButton label={t("Çıkış yap", "Sign out")} redirectTo={localePath(lang, "/giris")} />
      </section>
    </div>
  );
}
