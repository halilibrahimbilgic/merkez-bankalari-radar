import { test } from "node:test";
import assert from "node:assert/strict";
import { signToken, unsubscribeApiUrl, unsubscribePageUrl, verifyToken } from "../src/lib/notify/unsubscribe";
import { SITE_URL } from "../src/lib/site";

const SECRET = "bir-gizli-anahtar";
// Better Auth kimlikleri bu biçimdedir (32 karakter, harf ve rakam).
const USER = "Xk3mPq9vLr2tYw8sBn5cHd7fJg1aZe4u";

test("imzalanan belirteç doğrulanır ve kullanıcı kimliğini verir", () => {
  const token = signToken(USER, SECRET);
  assert.equal(verifyToken(token, SECRET), USER);
  // Adrese kaçışsız girebilmeli.
  assert.match(token, /^[\w-]+\.[\w-]+$/);
  // Aynı kullanıcı için hep aynı belirteç: saklanmaz, yeniden üretilir.
  assert.equal(signToken(USER, SECRET), token);
});

test("tek karakteri değişen belirteç reddedilir", () => {
  const token = signToken(USER, SECRET);
  for (let i = 0; i < token.length; i++) {
    if (token[i] === ".") continue;
    const tampered = token.slice(0, i) + (token[i] === "A" ? "B" : "A") + token.slice(i + 1);
    assert.equal(verifyToken(tampered, SECRET), null, `konum ${i}`);
  }
});

test("başka kullanıcının kimliğiyle imza tutmaz", () => {
  const [, signature] = signToken(USER, SECRET).split(".");
  const other = Buffer.from("baska-kullanici").toString("base64url");
  assert.equal(verifyToken(`${other}.${signature}`, SECRET), null);
});

test("başka anahtarla imzalanmış ve bozuk biçimli belirteçler reddedilir", () => {
  assert.equal(verifyToken(signToken(USER, "baska-anahtar"), SECRET), null);
  const token = signToken(USER, SECRET);
  for (const bad of ["", ".", "abc", "abc.", ".abc", `${token}.fazla`, token.split(".")[0], `${token}=`]) {
    assert.equal(verifyToken(bad, SECRET), null, JSON.stringify(bad));
  }
});

test("adresler: gövdede onay sayfası (dile göre), başlıkta çıkış ucu", () => {
  assert.equal(unsubscribePageUrl("a.b", "tr"), `${SITE_URL}/abonelik?t=a.b`);
  assert.equal(unsubscribePageUrl("a.b", "en"), `${SITE_URL}/en/abonelik?t=a.b`);
  assert.equal(unsubscribeApiUrl("a.b"), `${SITE_URL}/api/unsubscribe?t=a.b`);
});
