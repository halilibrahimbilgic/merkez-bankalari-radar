import { test } from "node:test";
import assert from "node:assert/strict";
import { assertSameOrigin, handle, HttpError, json, readJson } from "../src/lib/http";

const req = (headers: Record<string, string>, body?: string) =>
  new Request("http://localhost:3000/api/account/preferences", { method: "PUT", headers, body });

test("aynı kaynaktan gelen istek geçer, başkası 403", () => {
  assertSameOrigin(req({ origin: "https://www.faizradar.com", host: "www.faizradar.com" }));
  assertSameOrigin(req({ origin: "http://localhost:3000", host: "localhost:3000" }));

  const rejected: Record<string, string>[] = [
    { origin: "https://evil.example", host: "www.faizradar.com" },
    // Alt alan adı ve port farkı da başka kaynaktır.
    { origin: "https://faizradar.com", host: "www.faizradar.com" },
    { origin: "http://localhost:4000", host: "localhost:3000" },
    { origin: "null", host: "www.faizradar.com" },
    // Origin yoksa (tarayıcı dışı ya da eski istemci) reddedilir.
    { host: "www.faizradar.com" },
  ];
  for (const headers of rejected) {
    assert.throws(() => assertSameOrigin(req(headers)), (e) => e instanceof HttpError && e.status === 403);
  }
});

test("gövde yalnızca JSON olarak okunur", async () => {
  assert.deepEqual(await readJson(req({ "content-type": "application/json; charset=utf-8" }, '{"a":1}')), { a: 1 });

  // HTML formunun gönderebildiği türler reddedilir.
  await assert.rejects(readJson(req({ "content-type": "application/x-www-form-urlencoded" }, "a=1")), (e) =>
    e instanceof HttpError && e.status === 415,
  );
  await assert.rejects(readJson(req({ "content-type": "text/plain" }, '{"a":1}')), (e) =>
    e instanceof HttpError && e.status === 415,
  );
  await assert.rejects(readJson(req({ "content-type": "application/json" }, "{bozuk")), (e) =>
    e instanceof HttpError && e.status === 400,
  );
});

test("yanıtlar önbelleğe alınmaz", () => {
  const res = json({ ok: true });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("bilinen hata JSON'a çevrilir", async () => {
  const res = await handle(async () => {
    throw new HttpError(401, "unauthenticated", "Sign in required");
  })(req({}));
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), {
    error: { status: 401, code: "unauthenticated", message: "Sign in required" },
  });
});

test("beklenmeyen hata ayrıntı sızdırmadan 500 döner", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const res = await handle(async () => {
    throw new Error('relation "user" does not exist — select * from "user" where email = \'okur@example.com\'');
  })(req({}));

  assert.equal(res.status, 500);
  const body = JSON.stringify(await res.json());
  assert.ok(!body.includes("select"));
  assert.ok(!body.includes("okur@example.com"));
  // Ayrıntı günlüğe yazılır, kullanıcıya değil.
  assert.equal(logged.mock.callCount(), 1);
});
