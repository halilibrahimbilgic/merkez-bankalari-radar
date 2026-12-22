import "server-only";
import { after } from "next/server";
import { getAccountsPool } from "../db";
import { getMailer } from "../mail/mailer";
import { SITE_URL } from "../site";
import { createAuth, type Auth } from "./config";

/**
 * Uygulamanın kimlik doğrulama örneği. Hesap veritabanı tanımlı değilse
 * (ACCOUNTS_DATABASE_URL yok) null döner: özellik kapalıdır, çağıran 404 verir.
 * İlk çağrıda kurulur — modül yüklenirken kurulsaydı veritabanı olmayan
 * ortamda derleme kırılırdı.
 */
let auth: Auth | null | undefined;

export function getAuth(): Auth | null {
  if (auth !== undefined) return auth;

  const pool = getAccountsPool();
  auth = pool
    ? createAuth({
        pool,
        mailer: getMailer(),
        baseURL: process.env.BETTER_AUTH_URL ?? SITE_URL,
        secret: process.env.BETTER_AUTH_SECRET,
        // Yerelde kapalı (üç kayıt/saat geliştirmeyi kilitler);
        // AUTH_RATE_LIMIT=1 ile denenebilir.
        rateLimit: process.env.NODE_ENV === "production" || process.env.AUTH_RATE_LIMIT === "1",
        background: (work) => after(() => work),
      })
    : null;
  return auth;
}
