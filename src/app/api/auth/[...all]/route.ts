import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth/auth";

/**
 * Kimlik uçlarının hepsi (kayıt, giriş, doğrulama, şifre sıfırlama, oturum)
 * tek rotadan Better Auth'a gider; liste BACKEND_SPEC.md §4.1'de.
 *
 * Hesap veritabanı tanımlı değilse özellik kapalıdır: 404.
 */
async function handler(request: Request): Promise<Response> {
  const auth = getAuth();
  if (!auth) {
    return Response.json(
      { error: { status: 404, code: "accounts_disabled", message: "Not found" } },
      { status: 404, headers: { "cache-control": "no-store" } },
    );
  }
  return auth.handler(request);
}

export const { GET, POST } = toNextJsHandler(handler);
