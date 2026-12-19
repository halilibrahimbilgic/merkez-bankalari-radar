import type { Metadata } from "next";
import { NotFoundPage } from "@/views/NotFoundPage";
import { SiteShell } from "@/views/SiteShell";

// Hiçbir rotaya uymayan adres (/asdfgh) kök düzenlerin ikisine de girmez;
// Next bu dosyayı düzen çalıştırmadan, statik üretir. İstek adresi bu aşamada
// yok, bu yüzden dil seçilemez: Türkçe sayfa + İngilizce kısa not.
export const metadata: Metadata = { title: "Sayfa bulunamadı · Page not found" };

export default function GlobalNotFound() {
  return (
    <SiteShell lang="tr">
      <div className="space-y-8">
        <NotFoundPage lang="tr" />
        <section lang="en" className="border-t border-border pt-6">
          <h2 className="text-lg font-semibold">Page not found</h2>
          <p className="prose-width mt-2 text-muted">
            The address you opened does not exist or may have been removed.
          </p>
          <a href="/en" className="mt-4 inline-block rounded border border-border px-3 py-1.5 text-sm hover:bg-surface">
            English home page
          </a>
        </section>
      </div>
    </SiteShell>
  );
}
