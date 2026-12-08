import assert from "node:assert/strict";
import { once } from "node:events";
import { get } from "node:http";
import { mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorkBridge } from "../public/work/moaon-work.mjs";
import { openJournal } from "../public/work/moaon-desktop.mjs";

const root = await mkdtemp(join(tmpdir(), "moaon-work-bridge-"));
const origin = "https://work.example";
const extension = "chrome-extension://" + "a".repeat(32);
const event = { provider: "chatgpt", runId: "task-1", phase: "start", at: 1770000000000, title: "분석",
  conversationId: "web-chat-1", conversationTitle: "집중 기록 개선" };
const bridge = await createWorkBridge(root, origin);
try {
  bridge.server.listen(0, "127.0.0.1");
  await once(bridge.server, "listening");
  const url = "http://127.0.0.1:" + bridge.server.address().port;
  const headers = { Authorization: "Bearer " + bridge.key, Origin: origin };
  const post = (record, override = {}) => fetch(url + "/events", {
    method: "POST", headers: { ...headers, "Content-Type": "application/json", ...override }, body: JSON.stringify(record),
  });
  const list = async () => {
    const res = await fetch(url + "/work", { headers });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), origin);
    return (await res.json()).events;
  };
  const preflight = (route, source, method) => fetch(url + route, {
    method: "OPTIONS", headers: {
      Origin: source, "Access-Control-Request-Method": method, "Access-Control-Request-Headers": "Authorization, Content-Type",
      "Access-Control-Request-Private-Network": "true",
    },
  });
  assert.equal((await fetch(url + "/work")).status, 401);
  const rebound = await new Promise((resolve, reject) => {
    get(url + "/work", { headers: { ...headers, Host: "other.example" } }, res => {
      res.resume();
      resolve(res.statusCode);
    }).on("error", reject);
  });
  assert.equal(rebound, 403);
  const forbidden = await fetch(url + "/work", { headers: { ...headers, Origin: "https://other.example" } });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.headers.get("access-control-allow-origin"), null);
  assert.equal((await fetch(url + "/work", { headers: { ...headers, Origin: extension } })).status, 403);
  assert.equal((await fetch(url + "/work?key=test", { headers })).status, 404);
  assert.equal((await fetch(url + "/events", { headers })).status, 405);
  assert.equal((await post(event, { Authorization: "Bearer wrong" })).status, 401);
  assert.equal((await post({ ...event, phase: "arbitrary", at: -1 })).status, 400);
  assert.equal((await post({ ...event, durationKnown: false })).status, 400);
  assert.equal((await post({ ...event, phase: "complete", durationKnown: "false" })).status, 400);
  assert.equal((await post({ ...event, conversationId: "" })).status, 400);
  assert.equal((await post({ ...event, conversationTitle: "x".repeat(161) })).status, 400);
  assert.equal((await post({ ...event, title: "x".repeat(9000) })).status, 413);
  assert.equal((await post(event, { "Content-Type": "text/plain" })).status, 415);
  assert.deepEqual(await list(), []);
  const allowed = await preflight("/events", extension, "POST");
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-private-network"), "true");
  assert.equal((await preflight("/work", origin, "GET")).status, 204);
  assert.equal((await preflight("/work", extension, "GET")).status, 403);
  const registered = async () => (await (await fetch(url + "/work", { headers })).json()).registeredProviders;
  assert.deepEqual(await registered(), []);
  const id = "eb62f91e-126a-4c46-bc75-8db5265c60f5", secondId = id.replace(/^e/, "c");
  const toggle = (instance, enabled, auth = headers.Authorization) => fetch(url + "/chatgpt-registration", {
    method: "POST", headers: { Authorization: auth, Origin: extension, "Content-Type": "application/json" },
    body: JSON.stringify({ instance, enabled }),
  });
  assert.equal((await toggle(id, true, "wrong")).status, 401);
  assert.equal((await toggle(id + "/invalid", true)).status, 400);
  assert.equal((await toggle(id, true)).status, 200);
  assert.equal((await toggle(secondId, true)).status, 200);
  assert.deepEqual(await registered(), ["chatgpt"]);
  assert.equal((await toggle(id, false)).status, 200);
  assert.deepEqual(await registered(), ["chatgpt"]);
  await utimes(join(root, "registrations", "web-" + secondId), 1, 1);
  assert.deepEqual(await registered(), []);
  await toggle(secondId, true);
  await toggle(secondId, false);
  await openJournal(root, id);
  assert.deepEqual(await registered(), ["chatgpt-desktop"]);
  await rm(join(root, "desktop"), { recursive: true });
  assert.deepEqual(await registered(), []);
  assert.deepEqual(await list(), []);

  const starts = await Promise.all(Array.from({ length: 5 }, () => post(event, { Origin: extension })));
  assert.deepEqual(starts.map(r => r.status).sort(), [200, 200, 200, 200, 201]);
  const terminal = { ...event, phase: "complete", at: event.at + 5000, tokens: 14 };
  assert.equal((await post(terminal)).status, 201);
  assert.equal((await post({ ...terminal, phase: "cancelled", at: event.at + 7000 })).status, 200);
  assert.deepEqual(await list(), [event, terminal]);
  const hook = { provider: "gemini", phase: "start", runId: "task-2", at: event.at + 6000 };
  const recovered = { ...hook, phase: "cancelled", at: hook.at + 10000, durationKnown: false };
  const dir = join(root, "events");
  await writeFile(join(dir, "hook.json"), JSON.stringify({ ...hook, extra: "unrelated" }));
  await writeFile(join(dir, "recovered.json"), JSON.stringify(recovered));
  await writeFile(join(dir, "broken.json"), "not JSON");
  await writeFile(join(dir, ".temporary"), JSON.stringify({ ...hook, runId: "unfinished" }));
  assert.deepEqual(await list(), [event, terminal, hook, recovered]);
  const restarts = await Promise.all([createWorkBridge(root, origin), createWorkBridge(root, origin)]);
  assert.ok(restarts.every(b => b.key === bridge.key));
  const otherSite = await createWorkBridge(root, "https://another.example");
  assert.notEqual(otherSite.key, bridge.key);
  const otherToken = await fetch(url + "/work", { headers: { ...headers, Authorization: "Bearer " + otherSite.key } });
  assert.equal(otherToken.status, 401);
  assert.notEqual((await readFile(join(root, "pairing-key"), "utf8")).trim(), bridge.key);
  assert.equal((await readdir(dir)).filter(f => /^[a-f0-9]{64}\.json$/.test(f)).length, 2);
  console.log("Work bridge passed origin, pairing, validation, replay, persistence and hook ingestion checks.");
} finally {
  bridge.server.closeAllConnections();
  if (bridge.server.listening) await new Promise(resolve => bridge.server.close(resolve));
  await rm(root, { recursive: true, force: true });
}
