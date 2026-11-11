"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { authErrorKind, type AuthErrorKind } from "@/lib/auth/form-errors";
import { L, localePath, type Lang } from "@/lib/i18n";

/** Sunucudaki kuralla aynı (src/lib/auth/config.ts). */
const MIN_PASSWORD = 10;

/**
 * Formun beş hâli; hangi alanların göründüğünü ve hangi uca gidildiğini belirler.
 *
 *   signup           e-posta + yeni şifre   → doğrulama e-postası
 *   signin           e-posta + şifre        → /hesap
 *   reset-request    e-posta                → sıfırlama e-postası
 *   reset            yeni şifre             → şifre değişir (belirteç adreste)
 *   change-password  şifre + yeni şifre     → şifre değişir (oturum açıkken)
 */
export type AuthMode = "signup" | "signin" | "reset-request" | "reset" | "change-password";

type State =
  | { step: "idle" | "submitting" }
  | { step: "error"; kind: AuthErrorKind }
  /** İş bitti: e-posta gönderildi ya da şifre değişti. */
  | { step: "done" };

async function post(path: string, body: unknown): Promise<State> {
  const res = await fetch(`/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return { step: "done" };
  const data = (await res.json().catch(() => null)) as { code?: string } | null;
  return { step: "error", kind: authErrorKind(res.status, data?.code) };
}

/**
 * Kimlik formlarının ortak gövdesi. Kimlik uçlarına (/api/auth) aynı
 * kaynaktan JSON gönderir; şifre yalnızca istek gövdesinde taşınır.
 */
export function AuthForm({ mode, lang }: { mode: AuthMode; lang: Lang }) {
  const t = L(lang);
  const id = useId();
  const [state, setState] = useState<State>({ step: "idle" });
  const [email, setEmail] = useState("");
  const busy = state.step === "submitting";
  const p = (path: string) => localePath(lang, path);
  // Doğrulama bağlantısı kullanıcıyı kendi dilindeki hesap sayfasına döndürür;
  // e-postanın dili de buradan okunur (src/lib/mail/templates.ts).
  const accountPath = p("/hesap");

  const hasEmail = mode === "signup" || mode === "signin" || mode === "reset-request";
  const hasCurrent = mode === "signin" || mode === "change-password";
  const hasNew = mode === "signup" || mode === "reset" || mode === "change-password";

  async function run(action: () => Promise<State>) {
    setState({ step: "submitting" });
    try {
      setState(await action());
    } catch {
      setState({ step: "error", kind: "generic" });
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const current = String(form.get("password") ?? "");
    const next = String(form.get("new-password") ?? "");

    // Bal küpü: insan bu alanı görmez, bot doldurur. Bota başarı gösterilir.
    if (form.get("website")) {
      setState({ step: "done" });
      return;
    }

    void run(async () => {
      switch (mode) {
        case "signup":
          // Adres zaten kayıtlıysa da yanıt aynıdır: kayıtlı olduğu sızmaz.
          return post("/sign-up/email", { email, password: next, name: "", callbackURL: accountPath });
        case "signin": {
          const res = await post("/sign-in/email", { email, password: current });
          if (res.step !== "done") return res;
          // Tam sayfa geçiş: oturum çerezi yeni istekte sunucuya ulaşsın.
          window.location.assign(accountPath);
          return { step: "submitting" };
        }
        case "reset-request":
          return post("/request-password-reset", { email, redirectTo: p("/sifre-yenile") });
        case "reset": {
          // Belirteci e-postadaki bağlantı adrese yazar. Sayfa statik kalsın
          // diye sunucuda değil burada okunur.
          const token = new URLSearchParams(window.location.search).get("token");
          if (!token) return { step: "error", kind: "token" };
          return post("/reset-password", { token, newPassword: next });
        }
        case "change-password": {
          const res = await post("/change-password", {
            currentPassword: current,
            newPassword: next,
            // Şifresini değiştiren, başka cihazdaki oturumdan kuşkulanıyor olabilir.
            revokeOtherSessions: true,
          });
          if (res.step === "done") formEl.reset();
          return res;
        }
      }
    });
  }

  function resend() {
    void run(() => post("/send-verification-email", { email, callbackURL: accountPath }));
  }

  // Kayıt, sıfırlama isteği ve yeni şifre: form yerini sonuç kutusuna bırakır.
  // (Şifre değiştirmede form kalır, sonuç altında duyurulur.)
  if (state.step === "done" && mode !== "change-password") {
    const sent = mode !== "reset";
    return (
      <div role="status" className="card p-5">
        <h2 className="text-lg font-semibold">
          {sent ? t("Gelen kutunuza bakın", "Check your inbox") : t("Şifreniz değişti", "Your password has been changed")}
        </h2>
        <p className="mt-2 text-muted">
          {mode === "reset"
            ? t(
                "Diğer cihazlardaki oturumlarınız kapatıldı. Yeni şifrenizle giriş yapabilirsiniz.",
                "Your sessions on other devices have been closed. You can sign in with your new password.",
              )
            : mode === "reset-request"
              ? t(
                  `${email} adresi kayıtlıysa şifre sıfırlama bağlantısı gönderdik. Bağlantı 1 saat geçerlidir.`,
                  `If ${email} is registered, we sent a password reset link. The link is valid for 1 hour.`,
                )
              : t(
                  `${email} adresine bir doğrulama bağlantısı gönderdik. Bağlantı 1 saat geçerlidir.`,
                  `We sent a verification link to ${email}. The link is valid for 1 hour.`,
                )}
        </p>
        {sent ? (
          <p className="mt-2 text-sm text-muted">
            {t(
              "E-posta birkaç dakika içinde gelmezse gereksiz (spam) klasörüne bakın.",
              "If the email does not arrive within a few minutes, check your spam folder.",
            )}
          </p>
        ) : (
          <p className="mt-3">
            <Link href={p("/giris")} className="font-medium text-accent underline">
              {t("Giriş yap", "Sign in")}
            </Link>
          </p>
        )}
      </div>
    );
  }

  const messages: Record<AuthErrorKind, string> = {
    credentials:
      mode === "change-password"
        ? t("Mevcut şifre hatalı.", "The current password is incorrect.")
        : t("E-posta ya da şifre hatalı.", "Incorrect email or password."),
    unverified: t(
      "E-posta adresiniz henüz doğrulanmamış. Size gönderdiğimiz bağlantıya tıklayın.",
      "Your email address is not verified yet. Click the link we sent you.",
    ),
    password: t(
      `Şifre en az ${MIN_PASSWORD}, en çok 128 karakter olmalı.`,
      `The password must be between ${MIN_PASSWORD} and 128 characters.`,
    ),
    email: t("Geçerli bir e-posta adresi yazın.", "Enter a valid email address."),
    token: t(
      "Bu bağlantı geçersiz ya da süresi dolmuş. Yeni bir sıfırlama bağlantısı isteyin.",
      "This link is invalid or has expired. Request a new reset link.",
    ),
    rate: t(
      "Çok fazla deneme yapıldı. Birkaç dakika sonra yeniden deneyin.",
      "Too many attempts. Try again in a few minutes.",
    ),
    generic: t("Bir sorun oluştu. Biraz sonra yeniden deneyin.", "Something went wrong. Try again shortly."),
  };
  const error = state.step === "error" ? state.kind : null;

  const submitLabel: Record<AuthMode, string> = {
    signup: t("Hesap oluştur", "Create account"),
    signin: t("Giriş yap", "Sign in"),
    "reset-request": t("Sıfırlama bağlantısı gönder", "Send reset link"),
    reset: t("Şifreyi değiştir", "Change password"),
    "change-password": t("Şifreyi değiştir", "Change password"),
  };

  const input =
    "mt-1 block w-full min-h-11 rounded-md border border-border-strong bg-surface px-3 text-base text-foreground";

  return (
    // method="post": betik yüklenmeden gönderilirse şifre adres çubuğuna (GET sorgusuna) düşmesin.
    <form method="post" onSubmit={onSubmit} className="card space-y-4 p-5" aria-describedby={error ? `${id}-error` : undefined}>
      {hasEmail && (
        <div>
          <label htmlFor={`${id}-email`} className="text-sm font-medium">
            {t("E-posta", "Email")}
          </label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={input}
          />
        </div>
      )}

      {hasCurrent && (
        <div>
          <label htmlFor={`${id}-password`} className="text-sm font-medium">
            {mode === "change-password" ? t("Mevcut şifre", "Current password") : t("Şifre", "Password")}
          </label>
          <input
            id={`${id}-password`}
            name="password"
            type="password"
            required
            maxLength={128}
            autoComplete="current-password"
            className={input}
          />
        </div>
      )}

      {hasNew && (
        <div>
          <label htmlFor={`${id}-new`} className="text-sm font-medium">
            {mode === "signup" ? t("Şifre", "Password") : t("Yeni şifre", "New password")}
          </label>
          <input
            id={`${id}-new`}
            name="new-password"
            type="password"
            required
            minLength={MIN_PASSWORD}
            maxLength={128}
            autoComplete="new-password"
            aria-describedby={`${id}-hint`}
            className={input}
          />
          <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
            {t(
              `En az ${MIN_PASSWORD} karakter. Uzun bir cümle, karmaşık kısa bir şifreden güvenlidir.`,
              `At least ${MIN_PASSWORD} characters. A long phrase is safer than a short complex password.`,
            )}
          </p>
        </div>
      )}

      {mode === "signup" && (
        // Bal küpü alanı: ekran okuyucudan ve klavye sırasından da gizli.
        <div aria-hidden="true" className="hidden">
          <label>
            Website
            <input name="website" type="text" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
      )}

      {/* Bölge hep sayfada durur: içeriği değişince ekran okuyucu duyurur. */}
      <div id={`${id}-error`} role="alert">
        {error && (
          <div className="rounded-md border border-hawk/40 bg-hawk/5 p-3 text-sm">
            <p>{messages[error]}</p>
            {error === "unverified" && (
              <button type="button" onClick={resend} className="mt-2 min-h-6 font-medium text-accent underline">
                {t("Doğrulama e-postasını yeniden gönder", "Resend the verification email")}
              </button>
            )}
            {error === "token" && (
              <Link href={p("/sifre-sifirla")} className="mt-2 inline-flex min-h-6 items-center font-medium text-accent underline">
                {t("Yeni bağlantı iste", "Request a new link")}
              </Link>
            )}
          </div>
        )}
      </div>

      <div role="status">
        {state.step === "done" && (
          <p className="rounded-md border border-border bg-accent-soft p-3 text-sm">
            {t(
              "Şifreniz değişti. Diğer cihazlardaki oturumlarınız kapatıldı.",
              "Your password has been changed. Your sessions on other devices have been closed.",
            )}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={busy}
        // text-background: vurgu rengi koyu temada açıktır, beyaz yazı okunmaz
        // (2,5:1). Solukluk (opacity) da kontrastı düşürdüğü için kullanılmaz.
        className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 text-base font-semibold text-background disabled:cursor-wait"
      >
        {busy ? t("Gönderiliyor…", "Sending…") : submitLabel[mode]}
      </button>
    </form>
  );
}
