import { icsResponse } from "@/lib/data/ics-feed";

export const revalidate = 3600;

/** İngilizce iCalendar akışı: aynı toplantılar, İngilizce etkinlik metinleri. */
export async function GET(request: Request) {
  return icsResponse(request, "en");
}
