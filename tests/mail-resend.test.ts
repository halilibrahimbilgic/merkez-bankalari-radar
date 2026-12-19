import { test } from "node:test";
import assert from "node:assert/strict";
import { MailError } from "../src/lib/mail/mailer";
import { createResendMailer } from "../src/lib/mail/resend";

const MESSAGE = { to: "okur@example.com", subject: "Konu", text: "metin", html: "<p>metin</p>" };

/** Verilen yanıtı dönen ve gelen isteği kaydeden sahte fetch. */
function fakeFetch(respond: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    return respond();
  }) as typeof fetch;
  return { impl, calls };
}

const mailer = (impl: typeof fetch) =>
  createResendMailer({ apiKey: "re_test_key", from: "Faiz Radar <karar@bildirim.faizradar.com>" }, impl);

async function failure(impl: typeof fetch): Promise<MailError> {
  try {
    await mailer(impl).send(MESSAGE);
  } catch (err) {
    assert.ok(err instanceof MailError);
    return err;
  }
  throw new Error("hata bekleniyordu");
}

test("başarılı gönderim: uç, yetki ve gövde", async () => {
  const { impl, calls } = fakeFetch(() => Response.json({ id: "abc" }));
  await mailer(impl).send({ ...MESSAGE, idempotencyKey: "delivery-42" });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.authorization, "Bearer re_test_key");
  assert.equal(headers["idempotency-key"], "delivery-42");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    from: "Faiz Radar <karar@bildirim.faizradar.com>",
    to: ["okur@example.com"],
    subject: "Konu",
    text: "metin",
    html: "<p>metin</p>",
  });
});

test("ek başlıklar e-postanın başlığı olarak gövdede gider", async () => {
  const { impl, calls } = fakeFetch(() => Response.json({ id: "abc" }));
  const headers = { "List-Unsubscribe": "<https://www.faizradar.com/api/unsubscribe?t=a.b>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
  await mailer(impl).send({ ...MESSAGE, headers });
  assert.deepEqual(JSON.parse(String(calls[0].init.body)).headers, headers);
});

test("anahtar verilmezse idempotency başlığı gönderilmez", async () => {
  const { impl, calls } = fakeFetch(() => Response.json({ id: "abc" }));
  await mailer(impl).send(MESSAGE);
  assert.ok(!("idempotency-key" in (calls[0].init.headers as Record<string, string>)));
});

test("429 ve 5xx geçici, diğer 4xx kalıcı hatadır", async () => {
  const status = (code: number, name?: string) => fakeFetch(() => Response.json({ name }, { status: code })).impl;

  assert.equal((await failure(status(429, "rate_limit_exceeded"))).transient, true);
  assert.equal((await failure(status(500))).transient, true);
  assert.equal((await failure(status(503))).transient, true);
  assert.equal((await failure(status(422, "validation_error"))).transient, false);
  assert.equal((await failure(status(401, "invalid_api_key"))).transient, false);
  assert.equal((await failure(status(403))).transient, false);
});

test("ağ hatası geçicidir", async () => {
  const err = await failure((async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch);
  assert.equal(err.transient, true);
});

// Günlükler herkese açık olabilir: iletiye adres ya da anahtar girmemeli.
test("hata iletisi alıcıyı ve anahtarı sızdırmaz", async () => {
  const { impl } = fakeFetch(() =>
    Response.json({ name: "validation_error", message: "Invalid `to`: okur@example.com" }, { status: 422 }),
  );
  const err = await failure(impl);
  assert.equal(err.message, "Resend: HTTP 422 validation_error");
  assert.ok(!err.message.includes("@"));
  assert.ok(!err.message.includes("re_test_key"));
});
