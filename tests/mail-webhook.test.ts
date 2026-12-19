import { test } from "node:test";
import assert from "node:assert/strict";
import { blockEventFrom, verifyWebhook } from "../src/lib/mail/webhook";

// Svix belgesindeki test vektörü (docs.svix.com/receiving/verifying-payloads/how-manual).
const SECRET = "whsec_plJ3nmyCDGBKInavdOK15jsl";
const BODY = '{"event_type":"ping","data":{"success":true}}';
const ID = "msg_loFOjxBNrRLzqYUf";
const TIMESTAMP = "1731705121";
const SIGNATURE = "v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=";
const NOW = new Date(Number(TIMESTAMP) * 1000 + 30_000);

const headers = (over: Record<string, string | undefined> = {}) => {
  const h = new Headers();
  const all = { "svix-id": ID, "svix-timestamp": TIMESTAMP, "svix-signature": SIGNATURE, ...over };
  for (const [k, v] of Object.entries(all)) if (v !== undefined) h.set(k, v);
  return h;
};

test("belgedeki test vektörü doğrulanır", () => {
  assert.equal(verifyWebhook(SECRET, headers(), BODY, NOW), true);
});

test("gövde, kimlik, zaman ya da anahtar değişirse imza tutmaz", () => {
  assert.equal(verifyWebhook(SECRET, headers(), BODY.replace("true", "false"), NOW), false);
  assert.equal(verifyWebhook(SECRET, headers({ "svix-id": "msg_baska" }), BODY, NOW), false);
  assert.equal(verifyWebhook(SECRET, headers({ "svix-timestamp": String(Number(TIMESTAMP) + 1) }), BODY, NOW), false);
  assert.equal(verifyWebhook("whsec_YmFza2EtYW5haHRhcg==", headers(), BODY, NOW), false);
  assert.equal(verifyWebhook(SECRET, headers({ "svix-signature": "v1,AAAA" }), BODY, NOW), false);
});

test("eksik başlık reddedilir", () => {
  for (const name of ["svix-id", "svix-timestamp", "svix-signature"]) {
    assert.equal(verifyWebhook(SECRET, headers({ [name]: undefined }), BODY, NOW), false, name);
  }
});

test("anahtar değişiminde listedeki imzalardan biri tutarsa yeter; v1 dışı sürüm sayılmaz", () => {
  const other = "v1,bm9ldHUjKzFob2VudXRob2VodWUzMjRvdWVvdW9ldQo=";
  assert.equal(verifyWebhook(SECRET, headers({ "svix-signature": `${other} ${SIGNATURE}` }), BODY, NOW), true);
  assert.equal(verifyWebhook(SECRET, headers({ "svix-signature": SIGNATURE.replace("v1,", "v2,") }), BODY, NOW), false);
});

test("beş dakikadan eski ya da ileri tarihli istek reddedilir (yeniden oynatma)", () => {
  const at = (seconds: number) => new Date((Number(TIMESTAMP) + seconds) * 1000);
  assert.equal(verifyWebhook(SECRET, headers(), BODY, at(299)), true);
  assert.equal(verifyWebhook(SECRET, headers(), BODY, at(301)), false);
  assert.equal(verifyWebhook(SECRET, headers(), BODY, at(-301)), false);
});

// Resend belgesindeki örnek gövdeler (resend.com/docs/webhooks/emails/bounced, …/complained), kısaltılmış.
const bounced = (bounce: object) => ({
  type: "email.bounced",
  created_at: "2026-11-22T23:41:12.126Z",
  data: { email_id: "56761188-7520-42d8-8898-ff6fc54ce618", to: ["delivered@resend.dev"], subject: "x", bounce },
});

test("kalıcı geri dönüş ve spam şikâyeti adresi engeller", () => {
  assert.deepEqual(blockEventFrom(bounced({ type: "Permanent", subType: "Suppressed", message: "…" })), {
    reason: "bounce",
    emails: ["delivered@resend.dev"],
  });
  assert.deepEqual(
    blockEventFrom({ type: "email.complained", created_at: "2026-02-22T23:41:12.126Z", data: { to: ["a@example.com", "b@example.com"] } }),
    { reason: "complaint", emails: ["a@example.com", "b@example.com"] },
  );
});

test("geçici geri dönüş, başka olaylar ve bozuk gövde engellemez", () => {
  assert.equal(blockEventFrom(bounced({ type: "Temporary", subType: "MailboxFull" })), null);
  assert.equal(blockEventFrom({ type: "email.delivered", data: { to: ["a@example.com"] } }), null);
  assert.equal(blockEventFrom({ type: "email.bounced", data: {} }), null);
  assert.equal(blockEventFrom(null), null);
  assert.equal(blockEventFrom("email.bounced"), null);
});
