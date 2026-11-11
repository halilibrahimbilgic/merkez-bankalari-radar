import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { accountsEnabled } from "@/lib/db";
import { L, localePath, type Lang } from "@/lib/i18n";

/**
 * Kayıt ve giriş sayfaları. Statik üretilir (çerez okumaz); form istemci
 * bileşenidir. Arama sonucu olmamalı: noindex, site haritasında yok.
 * Hesap veritabanı tanımlı değilse (özellik kapalı) 404.
 */

type Mode = "signup" | "signin";

export function authMetadata(mode: Mode, lang: Lang): Metadata {
  const t = L(lang);
  return {
    title: mode === "signup" ? t("Kayıt ol", "Sign up") : t("Giriş yap", "Sign in"),
    robots: { index: false, follow: false },
  };
}

export function AuthPage({ mode, lang }: { mode: Mode; lang: Lang }) {
  if (!accountsEnabled()) notFound();
  const t = L(lang);
  const signup = mode === "signup";

  return (
    <div className="mx-auto max-w-md space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          {signup ? t("Kayıt ol", "Sign up") : t("Giriş yap", "Sign in")}
        </h1>
        <p className="mt-2 text-muted">
          {signup
            ? t(
                "Takip ettiğiniz merkez bankalarının faiz kararlarını e-postayla almak için hesap oluşturun.",
                "Create an account to get the rate decisions of the central banks you follow by email.",
              )
            : t("Hesabınıza giriş yapın.", "Sign in to your account.")}
        </p>
      </header>

      <noscript>
        <p className="rounded-md border border-hawk/40 bg-hawk/5 p-3 text-sm">
          {t(
            "Bu form JavaScript gerektirir. Tarayıcınızda JavaScript'i açıp sayfayı yenileyin.",
            "This form requires JavaScript. Enable JavaScript in your browser and reload the page.",
          )}
        </p>
      </noscript>

      <AuthForm mode={mode} lang={lang} />

      <p className="text-sm text-muted">
        {signup ? t("Zaten hesabınız var mı?", "Already have an account?") : t("Hesabınız yok mu?", "No account yet?")}{" "}
        <Link href={localePath(lang, signup ? "/giris" : "/kayit")} className="text-accent underline">
          {signup ? t("Giriş yapın", "Sign in") : t("Kayıt olun", "Sign up")}
        </Link>
      </p>
    </div>
  );
}
