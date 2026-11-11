import { test } from "node:test";
import assert from "node:assert/strict";
import { authErrorKind } from "../src/lib/auth/form-errors";

// Durum ve kodlar kitaplığın gerçek yanıtlarıdır (Better Auth 1.7.20;
// tests/db/auth.test.ts aynı durum kodlarını uçtan uca doğrular).
test("kimlik hatası formdaki duruma çevrilir", () => {
  assert.equal(authErrorKind(401, "INVALID_EMAIL_OR_PASSWORD"), "credentials");
  assert.equal(authErrorKind(403, "EMAIL_NOT_VERIFIED"), "unverified");
  assert.equal(authErrorKind(400, "PASSWORD_TOO_SHORT"), "password");
  assert.equal(authErrorKind(400, "INVALID_EMAIL"), "email");
  assert.equal(authErrorKind(400, "INVALID_TOKEN"), "token");
  assert.equal(authErrorKind(400, "INVALID_PASSWORD"), "credentials");
  assert.equal(authErrorKind(500), "generic");
});

test("istek sınırı koddan önce gelir, bilinmeyen 401 yine 'hatalı' der", () => {
  assert.equal(authErrorKind(429, "INVALID_EMAIL_OR_PASSWORD"), "rate");
  assert.equal(authErrorKind(401, "YENI_BIR_KOD"), "credentials");
  // 403 tek başına "doğrulanmamış" sayılmaz: CSRF reddi de 403'tür.
  assert.equal(authErrorKind(403), "generic");
});
