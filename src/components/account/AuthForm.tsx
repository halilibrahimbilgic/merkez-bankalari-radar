"use client";

import { useId, useState, type FormEvent } from "react";
import { authErrorKind, type AuthErrorKind } from "@/lib/auth/form-errors";
import { L, localePath, type Lang } from "@/lib/i18n";

/** Sunucudaki kuralla aynı (src/lib/auth/config.ts). */
const MIN_PASSWORD = 10;

type State =
  | { step: "idle" | "submitting" }
  | { step: "error"; kind: AuthErrorKind }
  /** Kayıt ya da yeniden gönderim sonrası: "gelen kutunuza bakın". */
  | { step: "sent"; email: string };

async function post(path: string, body: unknown): Promise<{ ok: boolean; status: number; code?: string }> {
  const res = await fetch(`/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return { ok: true, status: res.status };
  const data = (await res.json().catch(() => null)) as { code?: string } | null;
  return { ok: false, status: res.status, code: data?.code };
}

/**
 * Kayıt ve giriş formu. Kimlik uçlarına (/api/auth) aynı kaynaktan JSON
 * gönderir; şifre yalnızca istek gövdesinde taşınır.
 */
export function AuthForm({ mode, lang }: { mode: "signup" | "signin"; lang: Lang }) {
  const t = L(lang);
  const id = useId();
  const [state, setState] = useState<State>({ step: "idle" });
  const [email, setEmail] = useState("");
  const busy = state.step === "submitting";
  // Doğrulama bağlantısı kullanıcıyı kendi dilindeki hesap sayfasına döndürür;
  // e-postanın dili de buradan okunur (src/lib/mail/templates.ts).
  const accountPath = localePath(lang, "/hesap");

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
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));

    // Bal küpü: insan bu alanı görmez, bot doldurur. Bota başarı gösterilir.
    if (form.get("website")) {
      setState({ step: "sent", email });
      return;
    }

    void run(async () => {
      if (mode === "signup") {
        const res = await post("/sign-up/email", { email, password, name: "", callbackURL: accountPath });
        // Adres zaten kayıtlıysa da yanıt aynıdır: kayıtlı olduğu sızmaz.
        return res.ok ? { step: "sent", email } : { step: "error", kind: authErrorKind(res.status, res.code) };
      }
      const res = await post("/sign-in/email", { email, password });
      if (!res.ok) return { step: "error", kind: authErrorKind(res.status, res.code) };
      // Tam sayfa geçiş: oturum çerezi yeni istekte sunucuya ulaşsın.
      window.location.assign(accountPath);
      return { step: "submitting" };
    });
  }

  function resend() {
    void run(async () => {
      const res = await post("/send-verification-email", { email, callbackURL: accountPath });
      return res.ok ? { step: "sent", email } : { step: "error", kind: authErrorKind(res.status, res.code) };
    });
  }

  if (state.step === "sent") {
    return (
      <div role="status" className="card p-5">
        <h2 className="text-lg font-semibold">{t("Gelen kutunuza bakın", "Check your inbox")}</h2>
        <p className="mt-2 text-muted">
          {t(
            `${state.email} adresine bir doğrulama bağlantısı gönderdik. Bağlantı 1 saat geçerlidir.`,
            `We sent a verification link to ${state.email}. The link is valid for 1 hour.`,
          )}
        </p>
        <p className="mt-2 text-sm text-muted">
          {t(
            "E-posta birkaç dakika içinde gelmezse gereksiz (spam) klasörüne bakın.",
            "If the email does not arrive within a few minutes, check your spam folder.",
          )}
        </p>
      </div>
    );
  }

  const messages: Record<AuthErrorKind, string> = {
    credentials: t("E-posta ya da şifre hatalı.", "Incorrect email or password."),
    unverified: t(
      "E-posta adresiniz henüz doğrulanmamış. Size gönderdiğimiz bağlantıya tıklayın.",
      "Your email address is not verified yet. Click the link we sent you.",
    ),
    password: t(
      `Şifre en az ${MIN_PASSWORD}, en çok 128 karakter olmalı.`,
      `The password must be between ${MIN_PASSWORD} and 128 characters.`,
    ),
    email: t("Geçerli bir e-posta adresi yazın.", "Enter a valid email address."),
    rate: t(
      "Çok fazla deneme yapıldı. Birkaç dakika sonra yeniden deneyin.",
      "Too many attempts. Try again in a few minutes.",
    ),
    generic: t("Bir sorun oluştu. Biraz sonra yeniden deneyin.", "Something went wrong. Try again shortly."),
  };
  const error = state.step === "error" ? state.kind : null;

  const input =
    "mt-1 block w-full min-h-11 rounded-md border border-border-strong bg-surface px-3 text-base text-foreground";

  return (
    // method="post": betik yüklenmeden gönderilirse şifre adres çubuğuna (GET sorgusuna) düşmesin.
    <form method="post" onSubmit={onSubmit} className="card space-y-4 p-5" aria-describedby={error ? `${id}-error` : undefined}>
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

      <div>
        <label htmlFor={`${id}-password`} className="text-sm font-medium">
          {t("Şifre", "Password")}
        </label>
        <input
          id={`${id}-password`}
          name="password"
          type="password"
          required
          minLength={mode === "signup" ? MIN_PASSWORD : undefined}
          maxLength={128}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          aria-describedby={mode === "signup" ? `${id}-hint` : undefined}
          className={input}
        />
        {mode === "signup" && (
          <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
            {t(
              `En az ${MIN_PASSWORD} karakter. Uzun bir cümle, karmaşık kısa bir şifreden güvenlidir.`,
              `At least ${MIN_PASSWORD} characters. A long phrase is safer than a short complex password.`,
            )}
          </p>
        )}
      </div>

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
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={busy}
        // text-background: vurgu rengi koyu temada açıktır, beyaz yazı okunmaz
        // (2,5:1). Solukluk (opacity) da kontrastı düşürdüğü için kullanılmaz.
        className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 text-base font-semibold text-background disabled:cursor-wait"
      >
        {busy
          ? t("Gönderiliyor…", "Sending…")
          : mode === "signup"
            ? t("Hesap oluştur", "Create account")
            : t("Giriş yap", "Sign in")}
      </button>
    </form>
  );
}
