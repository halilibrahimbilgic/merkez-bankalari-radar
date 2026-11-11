import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { accountsEnabled } from "@/lib/db";
import { L, localePath, type Lang } from "@/lib/i18n";

/**
 * Oturumsuz kimlik sayfaları: kayıt, giriş, şifre sıfırlama isteği ve yeni
 * şifre. Statik üretilir (çerez okumaz); form istemci bileşenidir. Arama
 * sonucu olmamalı: noindex, site haritasında yok. Hesap veritabanı tanımlı
 * değilse (özellik kapalı) 404.
 */

type Page = "signup" | "signin" | "reset-request" | "reset";

function texts(page: Page, lang: Lang): { title: string; intro: string } {
  const t = L(lang);
  switch (page) {
    case "signup":
      return {
        title: t("Kayıt ol", "Sign up"),
        intro: t(
          "Takip ettiğiniz merkez bankalarının faiz kararlarını e-postayla almak için hesap oluşturun.",
          "Create an account to get the rate decisions of the central banks you follow by email.",
        ),
      };
    case "signin":
      return { title: t("Giriş yap", "Sign in"), intro: t("Hesabınıza giriş yapın.", "Sign in to your account.") };
    case "reset-request":
      return {
        title: t("Şifremi unuttum", "Forgot password"),
        intro: t(
          "E-posta adresinizi yazın; şifrenizi yenilemeniz için bir bağlantı gönderelim.",
          "Enter your email address and we will send you a link to set a new password.",
        ),
      };
    case "reset":
      return {
        title: t("Yeni şifre belirle", "Set a new password"),
        intro: t("Hesabınız için yeni bir şifre yazın.", "Enter a new password for your account."),
      };
  }
}

export function authMetadata(page: Page, lang: Lang): Metadata {
  return { title: texts(page, lang).title, robots: { index: false, follow: false } };
}

export function AuthPage({ page, lang }: { page: Page; lang: Lang }) {
  if (!accountsEnabled()) notFound();
  const t = L(lang);
  const { title, intro } = texts(page, lang);
  const link = (path: string, label: string) => (
    <Link href={localePath(lang, path)} className="text-accent underline">
      {label}
    </Link>
  );

  return (
    <div className="mx-auto max-w-md space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-muted">{intro}</p>
      </header>

      <noscript>
        <p className="rounded-md border border-hawk/40 bg-hawk/5 p-3 text-sm">
          {t(
            "Bu form JavaScript gerektirir. Tarayıcınızda JavaScript'i açıp sayfayı yenileyin.",
            "This form requires JavaScript. Enable JavaScript in your browser and reload the page.",
          )}
        </p>
      </noscript>

      <AuthForm mode={page} lang={lang} />

      <div className="space-y-2 text-sm text-muted">
        {page === "signup" && (
          <p>
            {t("Zaten hesabınız var mı?", "Already have an account?")} {link("/giris", t("Giriş yapın", "Sign in"))}
          </p>
        )}
        {page === "signin" && (
          <>
            <p>{link("/sifre-sifirla", t("Şifremi unuttum", "Forgot password"))}</p>
            <p>
              {t("Hesabınız yok mu?", "No account yet?")} {link("/kayit", t("Kayıt olun", "Sign up"))}
            </p>
          </>
        )}
        {(page === "reset-request" || page === "reset") && <p>{link("/giris", t("Girişe dön", "Back to sign in"))}</p>}
      </div>
    </div>
  );
}
