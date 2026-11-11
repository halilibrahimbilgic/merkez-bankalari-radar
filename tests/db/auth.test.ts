import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createAuth, type Auth } from "../../src/lib/auth/config";
import { createMemoryMailer } from "../../src/lib/mail/mailer";
import { freshDb, NO_DB, type TestDb } from "./helpers";

/**
 * Kimlik akışı uçtan uca, HTTP katmanından (auth.handler) ve gerçek
 * Postgres'le: kayıt → doğrulama e-postası → doğrulama → giriş → şifre
 * sıfırlama. Tarayıcı ve Next yok; e-postalar bellek içi sürücüde toplanır.
 */

const BASE = "http://localhost:3000";
const EMAIL = "okur@example.com";
const PASSWORD = "dogru-at-pil-zimba";
const NEW_PASSWORD = "yeni-dogru-at-pil-zimba";

let db: TestDb;
let auth: Auth;
const mail = createMemoryMailer();

before(async () => {
  if (NO_DB) return;
  db = await freshDb();
  auth = createAuth({
    pool: db.pool,
    mailer: mail.mailer,
    baseURL: BASE,
    secret: "test-secret-0123456789abcdefghijklmnopqrstuv",
    rateLimit: false,
  });
});
after(async () => {
  await db?.drop();
});

/** Kimlik ucuna tarayıcının yapacağı gibi istek atar. */
function call(a: Auth, path: string, init: { body?: unknown; cookie?: string; ip?: string } = {}) {
  const headers: Record<string, string> = { origin: BASE };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  if (init.ip) headers["x-forwarded-for"] = init.ip;
  return a.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: init.body === undefined ? "GET" : "POST",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      redirect: "manual",
    }),
  );
}

const signIn = (password: string) => call(auth, "/sign-in/email", { body: { email: EMAIL, password } });

/** Yanıtın kurduğu çerezleri bir sonraki isteğe taşınacak biçime çevirir. */
const cookieOf = (res: Response) =>
  res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

/** Son e-postadaki bağlantının site içi yolu ("/verify-email?token=…"). */
function lastLink(): string {
  const text = mail.sent.at(-1)!.text;
  const url = /https?:\/\/\S+/.exec(text)![0];
  return url.slice(`${BASE}/api/auth`.length);
}

test("kayıt: hesap açılır, doğrulama e-postası gider, oturum açılmaz", { skip: NO_DB }, async () => {
  const res = await call(auth, "/sign-up/email", {
    body: { email: EMAIL, password: PASSWORD, name: "", callbackURL: "/hesap" },
  });
  assert.equal(res.status, 200);
  assert.equal(cookieOf(res), "", "kayıt oturum çerezi kurmamalı");

  assert.equal(mail.sent.length, 1);
  assert.equal(mail.sent[0].to, EMAIL);
  assert.match(mail.sent[0].subject, /doğrulayın/);

  const { rows } = await db.pool.query('select "emailVerified" from "user" where email = $1', [EMAIL]);
  assert.deepEqual(rows, [{ emailVerified: false }]);
});

test("şifre düz metin saklanmaz", { skip: NO_DB }, async () => {
  const { rows } = await db.pool.query<{ password: string }>(
    `select password from account where "providerId" = 'credential'`,
  );
  assert.equal(rows.length, 1);
  assert.ok(!rows[0].password.includes(PASSWORD));
});

test("doğrulanmamış hesap giriş yapamaz", { skip: NO_DB }, async () => {
  const res = await signIn(PASSWORD);
  assert.equal(res.status, 403);
  assert.equal(cookieOf(res), "");
});

test("kayıtlı adresle yeniden kayıt aynı yanıtı verir, e-posta gitmez", { skip: NO_DB }, async () => {
  const before = mail.sent.length;
  const res = await call(auth, "/sign-up/email", {
    body: { email: EMAIL, password: "baska-bir-sifre-123", name: "" },
  });
  // Adresin kayıtlı olduğu yanıttan anlaşılmamalı.
  assert.equal(res.status, 200);
  assert.equal(mail.sent.length, before);
  const { rows } = await db.pool.query('select count(*)::int as n from "user"');
  assert.equal(rows[0].n, 1);
});

test("kısa şifre reddedilir", { skip: NO_DB }, async () => {
  const res = await call(auth, "/sign-up/email", {
    body: { email: "kisa@example.com", password: "dokuzhane", name: "" },
  });
  assert.equal(res.status, 400);
});

test("doğrulama bağlantısı hesabı doğrular ve oturum açar", { skip: NO_DB }, async () => {
  const res = await call(auth, lastLink());
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/hesap");

  const { rows } = await db.pool.query('select "emailVerified" from "user" where email = $1', [EMAIL]);
  assert.deepEqual(rows, [{ emailVerified: true }]);

  const session = await call(auth, "/get-session", { cookie: cookieOf(res) });
  assert.equal((await session.json()).user.email, EMAIL);
});

test("giriş: doğru şifre oturum çerezi kurar, yanlış şifre kurmaz", { skip: NO_DB }, async () => {
  const wrong = await signIn("yanlis-sifre-123");
  assert.equal(wrong.status, 401);
  assert.equal(cookieOf(wrong), "");

  const ok = await signIn(PASSWORD);
  assert.equal(ok.status, 200);
  const setCookie = ok.headers.getSetCookie().join("\n");
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);

  const session = await call(auth, "/get-session", { cookie: cookieOf(ok) });
  assert.equal((await session.json()).user.email, EMAIL);
});

test("çerezsiz istekte oturum yok", { skip: NO_DB }, async () => {
  const res = await call(auth, "/get-session");
  assert.equal(await res.json(), null);
});

test("şifre sıfırlama: kayıtlı ve kayıtsız adrese aynı yanıt", { skip: NO_DB }, async () => {
  const before = mail.sent.length;
  const unknown = await call(auth, "/request-password-reset", {
    body: { email: "yok@example.com", redirectTo: "/sifre-yenile" },
  });
  const known = await call(auth, "/request-password-reset", {
    body: { email: EMAIL, redirectTo: "/en/sifre-yenile" },
  });
  assert.equal(unknown.status, 200);
  assert.equal(known.status, 200);
  assert.deepEqual(await unknown.json(), await known.json());

  // Yalnızca kayıtlı adrese gider; dili dönüş sayfasından (/en/…) gelir.
  assert.equal(mail.sent.length, before + 1);
  assert.equal(mail.sent.at(-1)!.to, EMAIL);
  assert.match(mail.sent.at(-1)!.subject, /password reset/);
});

test("şifre sıfırlama: eski oturum kapanır, belirteç ikinci kez çalışmaz", { skip: NO_DB }, async () => {
  const oldSession = cookieOf(await signIn(PASSWORD));

  // E-postadaki bağlantı belirteci yeni şifre sayfasına taşır.
  const redirect = await call(auth, lastLink());
  assert.equal(redirect.status, 302);
  const token = new URL(redirect.headers.get("location")!, BASE).searchParams.get("token");
  assert.ok(token);

  const reset = await call(auth, "/reset-password", { body: { token, newPassword: NEW_PASSWORD } });
  assert.equal(reset.status, 200);

  const stale = await call(auth, "/get-session", { cookie: oldSession });
  assert.equal(await stale.json(), null, "sıfırlamadan önceki oturum kapanmalı");

  assert.equal((await signIn(PASSWORD)).status, 401);
  assert.equal((await signIn(NEW_PASSWORD)).status, 200);

  const again = await call(auth, "/reset-password", { body: { token, newPassword: "ucuncu-bir-sifre-123" } });
  assert.equal(again.status, 400);
});

test("başka kaynaktan gelen çerezli istek reddedilir (CSRF)", { skip: NO_DB }, async () => {
  const cookie = cookieOf(await signIn(NEW_PASSWORD));
  const res = await auth.handler(
    new Request(`${BASE}/api/auth/sign-out`, {
      method: "POST",
      headers: { origin: "https://evil.example", cookie, "content-type": "application/json" },
      body: "{}",
    }),
  );
  assert.equal(res.status, 403);
});

test("şifre değiştirme: mevcut şifre şart, diğer oturumlar kapanır", { skip: NO_DB }, async () => {
  const here = cookieOf(await signIn(NEW_PASSWORD));
  const elsewhere = cookieOf(await signIn(NEW_PASSWORD));
  const change = (currentPassword: string) =>
    call(auth, "/change-password", {
      cookie: here,
      body: { currentPassword, newPassword: "degismis-uzun-bir-sifre", revokeOtherSessions: true },
    });

  const wrong = await change("yanlis-sifre-123");
  assert.equal(wrong.status, 400);
  // Form bu kodu "mevcut şifre hatalı" diye gösterir (form-errors.ts).
  assert.equal((await wrong.json()).code, "INVALID_PASSWORD");

  assert.equal((await change(NEW_PASSWORD)).status, 200);
  const other = await call(auth, "/get-session", { cookie: elsewhere });
  assert.equal(await other.json(), null, "başka cihazdaki oturum kapanmalı");

  // Oturumsuz istek şifre değiştiremez.
  const anon = await call(auth, "/change-password", {
    body: { currentPassword: "degismis-uzun-bir-sifre", newPassword: "bir-baska-uzun-sifre" },
  });
  assert.equal(anon.status, 401);
});

test("istek sınırı: dakikada beşten fazla giriş denemesi 429", { skip: NO_DB }, async () => {
  const limited = createAuth({
    pool: db.pool,
    mailer: mail.mailer,
    baseURL: BASE,
    secret: "test-secret-0123456789abcdefghijklmnopqrstuv",
    rateLimit: true,
  });
  const attempt = () =>
    call(limited, "/sign-in/email", { body: { email: EMAIL, password: "yanlis-sifre-123" }, ip: "203.0.113.7" });

  for (let i = 0; i < 5; i++) assert.equal((await attempt()).status, 401);
  const sixth = await attempt();
  assert.equal(sixth.status, 429);
  // Kitaplık standart Retry-After yerine bu başlığı kullanır (1.7.20).
  assert.ok(Number(sixth.headers.get("x-retry-after")) > 0);

  // Sayaç adres başınadır: başka bir IP etkilenmez.
  const other = await call(limited, "/sign-in/email", {
    body: { email: EMAIL, password: "yanlis-sifre-123" },
    ip: "198.51.100.9",
  });
  assert.equal(other.status, 401);
});
