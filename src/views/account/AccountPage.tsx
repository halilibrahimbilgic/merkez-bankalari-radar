import type { Metadata } from "next";
import { AuthForm } from "@/components/account/AuthForm";
import { SignOutButton } from "@/components/account/SignOutButton";
import { requireUser } from "@/lib/auth/session";
import { L, localePath, type Lang } from "@/lib/i18n";

/**
 * Hesap sayfası. Oturumu okuduğu için sitedeki tek dinamik (isteğe özel)
 * sayfadır; oturum yoksa girişe yönlendirir. Banka takibi ve bildirim
 * tercihleri bu sayfaya eklenecek (BACKEND_SPEC.md Adım 8).
 */

export function accountMetadata(lang: Lang): Metadata {
  return { title: L(lang)("Hesabım", "My account"), robots: { index: false, follow: false } };
}

export async function AccountPage({ lang }: { lang: Lang }) {
  const user = await requireUser(lang);
  const t = L(lang);

  return (
    <div className="mx-auto max-w-md space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t("Hesabım", "My account")}</h1>
        <p className="mt-2 break-words text-muted">
          {t("Giriş yapılan adres:", "Signed in as:")} <span className="text-foreground">{user.email}</span>
        </p>
      </header>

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
