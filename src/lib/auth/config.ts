import { betterAuth } from "better-auth";
import type { Pool } from "pg";
import type { Mailer } from "../mail/mailer";
import { langFromLink, resetPassword, verifyEmail } from "../mail/templates";

/**
 * Kimlik doğrulamanın yapılandırması (Better Auth 1.7.20 — sürüm sabit;
 * yükseltirken seçenek ve uç nokta adlarını yeniden doğrulayın).
 *
 * Bağımlılıklar parametredir ve dosya "server-only" değildir: testler aynı
 * yapılandırmayı test veritabanı ve bellek içi e-posta sürücüsüyle kurar.
 * Uygulamanın kullandığı tekil örnek ./auth.ts'tedir.
 *
 * Tablolar: db/migrations/005_auth.sql.
 */
export interface AuthDeps {
  pool: Pool;
  mailer: Mailer;
  /** Sitenin kanonik adresi; çerez ve e-posta bağlantıları buna göre kurulur. */
  baseURL: string;
  secret: string | undefined;
  /** İstek sınırı açık mı (üretimde her zaman). */
  rateLimit: boolean;
  /**
   * Yanıttan sonra tamamlanacak işi (e-posta gönderimi) platforma devreder.
   * Verilmezse iş yanıttan önce beklenir (testler).
   */
  background?: (work: Promise<unknown>) => void;
}

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

export function createAuth({ pool, mailer, baseURL, secret, rateLimit, background }: AuthDeps) {
  return betterAuth({
    appName: "Faiz Radar",
    baseURL,
    secret,
    database: pool,

    emailAndPassword: {
      enabled: true,
      // Doğrulanmamış adresle oturum açılmaz: aksi halde site, başkasının
      // adresine e-posta yollatmak için kullanılabilirdi. Bu ayar açıkken
      // kayıt ucu kayıtlı bir adres için de aynı yanıtı döner (adresin
      // kayıtlı olup olmadığı sızmaz).
      requireEmailVerification: true,
      autoSignIn: false,
      // Uzunluk, bileşim kuralından ("büyük harf + simge") değerlidir.
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: HOUR,
      // Şifresini sıfırlayan, hesabı ele geçirilmiş biri olabilir: açık
      // oturumların hepsi kapanır.
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await mailer.send({ to: user.email, ...resetPassword(langFromLink(url), url) });
      },
    },

    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: HOUR,
      sendVerificationEmail: async ({ user, url }) => {
        await mailer.send({ to: user.email, ...verifyEmail(langFromLink(url), url) });
      },
    },

    session: {
      // Veritabanı oturumu: şifre değişince ya da hesap silinince anında
      // iptal edilebilir. 30 gün, kullanıldıkça (günde en çok bir kez) uzar.
      expiresIn: 30 * DAY,
      updateAge: DAY,
    },

    rateLimit: {
      enabled: rateLimit,
      // Bellek içi sayaç sunucusuz ortamda işe yaramaz: her fonksiyon
      // örneğinin belleği ayrıdır.
      storage: "database",
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: HOUR, max: 3 },
        "/request-password-reset": { window: HOUR, max: 3 },
        "/send-verification-email": { window: HOUR, max: 3 },
      },
    },

    advanced: {
      // E-posta yanıttan sonra gönderilir: kayıtlı ve kayıtsız adresin yanıt
      // süresi ayırt edilemesin.
      ...(background ? { backgroundTasks: { handler: background } } : {}),
    },

    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
