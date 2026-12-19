import { icsResponse } from "@/lib/data/ics-feed";

export const revalidate = 3600;

/** Türkçe iCalendar akışı. Üretim iki dilde paylaşılıyor; UID korunuyor. */
export async function GET(request: Request) {
  return icsResponse(request, "tr");
}
