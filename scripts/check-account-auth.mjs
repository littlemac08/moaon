import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../server/db/database.mjs";
import { appOrigin, sessionCookie } from "../server/account/auth.mjs";
import { handleAccountRequest } from "../server/account/handler.mjs";

const origin = "https://moaon.example";
const dir = mkdtempSync(join(tmpdir(), "moaon-auth-"));
const path = join(dir, "test.sqlite");
let db = openDatabase(path);
async function call(action, { method = "GET", cookie, id, body, source = origin } = {}) {
  const headers = new Headers();
  if (source) headers.set("Origin", source);
  if (cookie) headers.set("Cookie", cookie);
  if (id) headers.set("X-Moaon-Account", id);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const request = new Request(origin + "/api/account/" + action, { method, headers, body: JSON.stringify(body) });
  const res = await handleAccountRequest(request, { db, origin });
  assert.match(res.headers.get("Cache-Control"), /no-store/);
  const rawCookie = res.headers.get("Set-Cookie");
  return { status: res.status, data: await res.json(), rawCookie, cookie: rawCookie?.split(";")[0] };
}
try {
  assert.equal(appOrigin("http://work-preview.localhost:3002"), "http://work-preview.localhost:3002");
  assert.throws(() => appOrigin("http://moaon.example"));
  assert.match(sessionCookie("http://localhost:3000", "test"), /^moaon-session=/);
  const alice = { email: "Alice@example.test", password: "test-only passphrase 37" };
  assert.deepEqual((await call("session")).data, { user: null });
  assert.equal((await call("register", { method: "POST", body: alice, source: null })).status, 403);
  assert.equal((await call("register", { method: "POST", body: alice, source: "https://other.example" })).status, 403);
  assert.equal((await call("register", { method: "POST", body: { ...alice, password: "x" } })).status, 400);
  const a = await call("register", { method: "POST", body: alice });
  assert.equal(a.status, 201);
  assert.match(a.rawCookie, /^__Host-moaon-session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure$/);
  assert.equal(a.data.user.email, alice.email.toLowerCase());
  assert.equal((await call("register", { method: "POST", body: alice })).status, 409);
  const userId = a.data.user.id;
  const b = await call("register", { method: "POST", body: { ...alice, email: "bob@example.test" } });
  assert.equal(b.status, 201);
  assert.notEqual(userId, b.data.user.id);
  const salts = db.prepare("SELECT salt FROM account_passwords").all();
  assert.notDeepEqual(salts[0].salt, salts[1].salt);
  for (const [endpoint, method] of [["life", "GET"], ["life", "PUT"], ["work", "GET"], ["work", "POST"], ["logout", "POST"]]) {
    const stale = await call(endpoint, { method, cookie: b.cookie, id: userId });
    assert.equal(stale.status, 409);
    assert.equal(stale.data.code, "account_changed");
    assert.equal((await call(endpoint, { method })).status, 401);
  }

  db.close();
  db = openDatabase(path);
  assert.deepEqual((await call("session", { cookie: a.cookie })).data, a.data);
  const login = await call("login", { method: "POST", cookie: a.cookie, body: alice });
  assert.equal(login.status, 200);
  assert.deepEqual(login.data, a.data);
  assert.notEqual(login.cookie, a.cookie);
  assert.equal((await call("session", { cookie: a.cookie })).data.user, null);
  assert.equal((await call("life", { cookie: login.cookie, id: userId })).status, 200);
  const failed = await call("login", { method: "POST", body: { ...alice, password: "not that one" } });
  const missing = await call("login", { method: "POST", body: { ...alice, email: "none@example.test" } });
  assert.equal(failed.status, 401);
  assert.deepEqual(failed.data, missing.data);
  const logout = await call("logout", { method: "POST", cookie: login.cookie, id: userId });
  assert.equal(logout.status, 200);
  assert.match(logout.rawCookie, /Max-Age=0/);
  assert.equal((await call("work", { cookie: login.cookie, id: userId })).status, 401);
  assert.deepEqual((await call("session", { cookie: b.cookie })).data, b.data);
  db.prepare("UPDATE account_sessions SET expires_at_ms=0 WHERE user_id=?").run(b.data.user.id);
  assert.equal((await call("session", { cookie: b.cookie })).data.user, null);
  console.log("PASS: sign-up, login, cookie persistence and rotation, logout, expiry, and account-scoped requests.");
} finally {
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
