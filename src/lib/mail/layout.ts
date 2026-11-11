import { L, type Lang } from "../i18n";
import { SITE_URL } from "../site";

/** HTML'e giren her değişken buradan geçer. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface EmailContent {
  lang: Lang;
  subject: string;
  /** Gövde paragrafları, düz metin (HTML'de kaçışlanır). */
  paragraphs: string[];
  /** Ana eylem: düğme (HTML) ve açık adres (düz metin). */
  action?: { label: string; url: string };
  /** Eylemden sonra gelen küçük notlar (ör. "bu isteği siz yapmadıysanız"). */
  notes?: string[];
  /** Notlardan sonra gelen küçük bağlantılar (ör. bildirim ayarları, çıkış). */
  links?: { label: string; url: string }[];
}

/**
 * Bütün e-postaların ortak iskeleti: aynı içerikten düz metin ve HTML üretir,
 * böylece ikisi birbirinden ayrışamaz. HTML tablo düzeni ve satır içi stil
 * kullanır (e-posta istemcileri modern CSS'i desteklemez); görsel ve izleme
 * pikseli yoktur.
 */
export function renderEmail(c: EmailContent): { subject: string; text: string; html: string } {
  const t = L(c.lang);
  const footer = t(
    `Faiz Radar — ${SITE_URL}\nYatırım tavsiyesi değildir.`,
    `Faiz Radar — ${SITE_URL}\nNot investment advice.`,
  );

  const text = [
    ...c.paragraphs,
    ...(c.action ? [`${c.action.label}:\n${c.action.url}`] : []),
    ...(c.notes ?? []),
    ...(c.links ?? []).map((l) => `${l.label}:\n${l.url}`),
    `--\n${footer}`,
  ].join("\n\n");

  const p = (s: string, style: string) =>
    `<p style="margin:0 0 16px;${style}">${escapeHtml(s).replace(/\n/g, "<br>")}</p>`;
  const body = "font-size:16px;line-height:1.5;color:#111827;";
  const small = "font-size:13px;line-height:1.5;color:#4b5563;";

  const html = `<!doctype html>
<html lang="${c.lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(c.subject)}</title></head>
<body style="margin:0;padding:24px 16px;background:#f3f4f6;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;"><tr><td style="padding:32px;">
<p style="margin:0 0 24px;font-size:14px;font-weight:600;color:#111827;">Faiz Radar</p>
${c.paragraphs.map((s) => p(s, body)).join("\n")}
${
  c.action
    ? `<p style="margin:24px 0;"><a href="${escapeHtml(c.action.url)}" style="display:inline-block;padding:12px 20px;background:#1d4ed8;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none;border-radius:6px;">${escapeHtml(c.action.label)}</a></p>
${p(t("Düğme çalışmazsa bu adresi tarayıcınıza yapıştırın:", "If the button does not work, paste this address into your browser:") + "\n" + c.action.url, small + "word-break:break-all;")}`
    : ""
}
${(c.notes ?? []).map((s) => p(s, small)).join("\n")}
${
  c.links?.length
    ? `<p style="margin:0 0 16px;${small}">${c.links
        .map((l) => `<a href="${escapeHtml(l.url)}" style="color:#1d4ed8;">${escapeHtml(l.label)}</a>`)
        .join(" · ")}</p>`
    : ""
}
<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0 16px;">
${p(footer, small)}
</td></tr></table>
</td></tr></table>
</body>
</html>`;

  return { subject: c.subject, text, html };
}
