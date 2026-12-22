/**
 * Kendi API uçlarımızın (/api/account/…) ortak parçaları: hata biçimi, gövde
 * okuma, kaynak denetimi. Kimlik uçları (/api/auth) kitaplığındır, buradan
 * geçmez.
 *
 * Hata biçimi açık API'yle (/api/v1, apiError) aynı kalıptadır, bir `code`
 * alanıyla: { "error": { "status": 401, "code": "unauthenticated", "message": "…" } }
 */

/** Bilinen, kullanıcıya gösterilebilir hata. Uçlar bunu fırlatır. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

// Kişiye özel yanıt hiçbir önbellekte (CDN, tarayıcı) saklanmamalı.
const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: HEADERS });
}

/**
 * Durum değiştiren istek aynı kaynaktan gelmeli (CSRF: başka bir sitenin,
 * kullanıcının çereziyle istek yaptırması). Oturum çerezi SameSite=Lax olduğu
 * için başka siteden gelen POST/PUT'ta zaten gönderilmez; bu ikinci hattır.
 * Tarayıcılar GET dışındaki fetch isteklerinde Origin'i her zaman gönderir.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = origin ? new URL(origin).host : null;
  } catch {
    // Geçersiz Origin: aşağıda reddedilir.
  }
  if (!originHost || originHost !== host) throw new HttpError(403, "bad_origin", "Cross-origin request rejected");
}

/**
 * JSON gövdeyi okur. Yalnızca application/json kabul edilir: düz bir HTML
 * formu (başka siteden gönderilebilen tek gövde türü) JSON gönderemez.
 */
export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new HttpError(415, "unsupported_media_type", "Content-Type must be application/json");
  }
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "invalid_json", "Body is not valid JSON");
  }
}

/**
 * Uç işleyicisini sarar: HttpError JSON yanıta çevrilir; beklenmeyen hata
 * günlüğe yazılır ve kullanıcıya ayrıntısız 500 döner (yığın izi ya da SQL
 * metni sızmaz).
 */
export function handle(fn: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      return await fn(request);
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ error: { status: err.status, code: err.code, message: err.message } }, err.status);
      }
      console.error(`${request.method} ${new URL(request.url).pathname}:`, err);
      return json({ error: { status: 500, code: "internal", message: "Internal error" } }, 500);
    }
  };
}
