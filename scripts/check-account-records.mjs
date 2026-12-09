import assert from "node:assert/strict";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../server/db/database.mjs";
import { readLife, readWork, saveLife, saveWork } from "../server/account/records.mjs";

const directory = mkdtempSync(join(tmpdir(), "moaon-account-records-"));
const file = join(directory, "records.sqlite");
const badRequest = error => error.status === 400;
let db;
try {
  closeSync(openSync(file, "wx", 0o600));
  db = new DatabaseSync(file);
  db.exec(readFileSync(new URL("../server/db/migrations/001-initial.sql", import.meta.url), "utf8"));
  db.exec(`PRAGMA user_version=1; PRAGMA application_id=0x4D4F414F;
    INSERT INTO users (id) VALUES ('a'), ('b');
    INSERT INTO routines (user_id,id,name,weekly_goal_minutes,icon,color) VALUES ('a','read','읽기',20,0,'green');
    INSERT INTO agent_connections (user_id,id,provider,method) VALUES ('a','existing','claude','cli-hook');
    INSERT INTO work_events (user_id,connection_id,run_id,phase,at_ms) VALUES ('a','existing','old','start',10);`);
  db.close();
  db = openDatabase(file);
  const legacy = readLife(db, "a");
  assert.equal(legacy.revision, 0);
  assert.equal(legacy.data.routines[0].name, "읽기");
  assert.equal(readWork(db, "a").events[0].runId, "old");
  assert.deepEqual(readLife(db, "b"), { revision: 0, data: null });
  assert.deepEqual(readWork(db, "b"), { events: [], registeredProviders: [], synced: 0 });

  const data = {
    routines: legacy.data.routines,
    logs: [{ id: "latest", date: "2026-12-09", routineId: "deleted", name: "예전 이름", mode: "타이머", seconds: 0.3 },
      { id: "first", date: "2026-12-09", routineId: "read", name: "읽기", mode: "직접 기록", seconds: 60 }],
    timer: { routineId: "read", elapsed: 0.75, started: null }, pastGoals: { "2026-12-07": 20.5 }, selectedMissionId: "read",
  };
  const expected = { revision: 1, data };
  assert.deepEqual(saveLife(db, "a", { revision: 0, data }), expected);
  assert.deepEqual(readLife(db, "a"), expected);
  assert.deepEqual(saveLife(db, "a", { revision: 0, data }), expected, "retried PUT");
  const other = { ...data, routines: data.routines.map(r => ({ ...r, name: "다른 계정" })), timer: null };
  assert.throws(() => saveLife(db, "a", { revision: 0, data: other }), e => e.status === 409);
  assert.throws(() => saveLife(db, "a", { revision: 1, data: { ...data, logs: [{ ...data.logs[0], date: "2026-02-30" }] } }), badRequest);
  assert.throws(() => saveLife(db, "a", { revision: 1, data: { ...data, timer: { routineId: "unknown" } } }), badRequest);
  saveLife(db, "b", { revision: 0, data: other });
  assert.equal(readLife(db, "b").data.routines[0].name, "다른 계정");
  assert.deepEqual(readLife(db, "a"), expected);

  const provider = "claude";
  const old = { provider, runId: "old", phase: "start", at: 10 };
  const ended = { provider, runId: "old", phase: "complete", at: 14, tokens: 0, durationKnown: false, conversationId: "chat", conversationTitle: "내 작업" };
  const body = { events: [ended, old], registeredProviders: [provider, "codex"] };
  const imported = saveWork(db, "a", body);
  assert.deepEqual(imported.events, [old, ended]);
  assert.deepEqual(imported.registeredProviders, ["claude", "codex"]);
  assert.ok(imported.synced > 0);
  assert.equal(saveWork(db, "a", body).events.length, 2);
  saveWork(db, "a", { registeredProviders: [], events: [{ ...ended, model: "reported-model" }] });
  saveWork(db, "a", { registeredProviders: [provider], events: [{ provider, runId: "old", phase: "complete", at: 14 }] });
  assert.deepEqual(readWork(db, "a").events[1], { ...ended, model: "reported-model" });
  assert.throws(() => saveWork(db, "a", { events: [old, { ...ended, tokens: -1 }], registeredProviders: ["codex"] }), badRequest);
  saveWork(db, "b", { events: [{ ...ended, title: "별도", conversationTitle: "다른 채팅" }], registeredProviders: [provider] });
  assert.equal(readWork(db, "b").events[0].conversationTitle, "다른 채팅");
  assert.equal(readWork(db, "a").events[1].conversationTitle, "내 작업");
  assert.deepEqual(readLife(db, "a"), expected);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  db.close();
  db = openDatabase(file);
  assert.equal(readLife(db, "b").revision, 1);
  assert.deepEqual(readWork(db, "a").events[1], { ...ended, model: "reported-model" });
  console.log("PASS: account-scoped Life/Work records, v1 migration, stale writes, retries and optional usage metadata.");
} finally {
  db?.close();
  rmSync(directory, { recursive: true, force: true });
}
