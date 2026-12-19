import { isBankCode } from "../banks";
import { buildIcs } from "../ics-feed";
import type { Lang } from "../i18n";
import type { BankCode } from "../types";
import { getUpcomingMeetings } from "./meetings";

/** `?banka=...` tüm aboneliği, `?toplanti=...` tek etkinliği filtreler. */
export async function icsResponse(request: Request, lang: Lang): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const raw = params.get("banka") ?? undefined;
  const bankCode: BankCode | undefined = raw && isBankCode(raw) ? raw : undefined;
  const id = params.get("toplanti") ?? undefined;

  let meetings = await getUpcomingMeetings({ bankCode });
  if (id) {
    meetings = meetings.filter((m) => m.id === id);
    if (meetings.length === 0) {
      return new Response(lang === "en" ? "Meeting not found." : "Toplantı bulunamadı.", { status: 404 });
    }
  }
  const filename = id
    ? `${id}.ics`
    : bankCode
      ? `${bankCode}-${lang === "en" ? "meetings" : "toplantilari"}.ics`
      : lang === "en"
        ? "central-bank-meetings.ics"
        : "merkez-bankalari.ics";

  return new Response(buildIcs(meetings, lang), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "public, max-age=3600",
    },
  });
}
