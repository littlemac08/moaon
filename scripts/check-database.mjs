import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { backupDatabase, databaseStatus, openDatabase } from "../server/db/database.mjs";

const directory = mkdtempSync(join(tmpdir(), "moaon-sqlite-"));
const path = join(directory, "records.sqlite");
const snapshot = join(directory, "backup.sqlite");
let db;
try {
  assert.throws(() => databaseStatus(path));
  assert.equal(existsSync(path), false);
  assert.throws(() => openDatabase(fileURLToPath(new URL("../public/records.sqlite", import.meta.url))), /outside/);
  db = openDatabase(path);
  assert.equal(databaseStatus(path).ready, true);
  assert.equal(statSync(path).mode & 0o077, 0);

  db.exec(`
    INSERT INTO users (id) VALUES ('a'), ('b');
    INSERT INTO auth_identities (issuer, subject, user_id) VALUES ('test-site', 'visitor', 'a');
    INSERT INTO routines (user_id, id, name, weekly_goal_minutes, icon, color)
      VALUES ('a', 'read', '책', 30, 0, 'green');
    INSERT INTO agent_connections (user_id, id, provider, method)
      VALUES ('a', 'desktop', 'chatgpt-desktop', 'desktop-bridge'),
             ('b', 'desktop', 'chatgpt-desktop', 'desktop-bridge');
    INSERT INTO work_conversations (user_id, connection_id, id) VALUES ('a', 'desktop', 'chat');
  `);
  assert.throws(() => db.prepare("INSERT INTO auth_identities VALUES (?, ?, ?)").run("test-site", "visitor", "b"), /UNIQUE/);
  const timer = db.prepare("INSERT INTO active_timers (user_id, routine_id) VALUES (?, ?)");
  timer.run("a", "read");
  assert.throws(() => timer.run("b", "read"), /FOREIGN KEY/);
  assert.throws(() => timer.run("a", "read"), /UNIQUE/);

  const event = db.prepare(`INSERT INTO work_events
    (user_id, connection_id, conversation_id, run_id, phase, at_ms, tokens)
    VALUES (?, 'desktop', ?, 'req', ?, ?, ?)`);
  assert.throws(() => event.run("b", "chat", "start", 1000, null), /FOREIGN KEY/);
  event.run("a", "chat", "complete", 2000, 0);
  event.run("a", "chat", "start", 1000, null);
  event.run("b", null, "failed", 2000, null);
  assert.throws(() => event.run("a", "chat", "failed", 2000, null), /UNIQUE/);
  db.prepare("UPDATE agent_connections SET revoked_at_ms = 3000 WHERE user_id = ?").run("a");
  backupDatabase(snapshot, path);
  assert.throws(() => backupDatabase(snapshot, path), /EEXIST/);
  db.close();
  db = undefined;

  for (const file of [path, snapshot]) {
    db = openDatabase(file);
    assert.deepEqual(db.prepare("SELECT tokens FROM work_events WHERE user_id = ? ORDER BY at_ms")
      .all("a").map(row => row.tokens), [null, 0]);
    assert.equal(db.prepare("SELECT revoked_at_ms FROM agent_connections WHERE user_id = ?").get("a").revoked_at_ms, 3000);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    db.close();
    db = undefined;
  }
  console.log("PASS: SQLite migrations, account and connection isolation, event replay, restart and backup restore.");
} finally {
  db?.close();
  rmSync(directory, { recursive: true, force: true });
}
