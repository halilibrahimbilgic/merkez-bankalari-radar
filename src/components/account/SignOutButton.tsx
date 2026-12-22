"use client";

import { useState } from "react";

/** Oturumu sunucuda kapatır (satır silinir, çerez temizlenir) ve giriş sayfasına gider. */
export function SignOutButton({ label, redirectTo }: { label: string; redirectTo: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await fetch("/api/auth/sign-out", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          });
        } finally {
          // İstek başarısız olsa da giriş sayfası gerçek durumu gösterir.
          window.location.assign(redirectTo);
        }
      }}
      className="inline-flex min-h-11 items-center rounded-md border border-border-strong px-4 text-sm font-medium hover:bg-surface-sunken disabled:cursor-wait"
    >
      {label}
    </button>
  );
}
