import { isDeepStrictEqual } from "node:util";

const methods = new Map([
  ["chatgpt-desktop", "desktop-bridge"], ["chatgpt", "browser-extension"],
  ["gemini", "cli-hook"], ["claude", "cli-hook"], ["codex", "cli-hook"],
]);
const phases = new Set(["start", "complete", "failed", "cancelled"]);

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function transaction(db, writing, operation) {
  db.exec(writing ? "BEGIN IMMEDIATE" : "BEGIN");
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function list(value, limit) {
  if (!Array.isArray(value)) fail("기록 목록의 형식을 확인해 주세요.");
  if (value.length > limit) fail("한 번에 보낼 수 있는 기록 수를 초과했어요.", 413);
  return value;
}

function text(value, limit, allowEmpty = false) {
  if (typeof value !== "string" || (!allowEmpty && !value.trim()) || value.length > limit || /[\u0000-\u001f\u007f]/u.test(value)) {
    fail("기록의 텍스트 형식을 확인해 주세요.");
  }
  return value;
}

function number(value, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isFinite(value) || value < 0 || value > max) fail("기록의 숫자 범위를 확인해 주세요.");
  return value;
}

function integer(value, max) {
  if (!Number.isSafeInteger(value)) fail("기록의 정수 값을 확인해 주세요.");
  return number(value, max);
}

function timestamp(value) {
  return integer(value, 8640000000000000);
}

function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail("유효한 기록 날짜가 필요해요.");
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail("기록 날짜를 확인해 주세요.");
  return date;
}

function normalizeLife(data) {
  const routines = list(data?.routines, 1000).map(routine => ({
    id: text(routine?.id, 256), name: text(routine.name, 1024), minutes: number(routine.minutes),
    icon: integer(routine.icon), color: text(routine.color, 100, true),
  }));
  const ids = new Set(routines.map(routine => routine.id));
  if (ids.size !== routines.length || routines.some(routine => routine.minutes <= 0)) fail("루틴 ID와 목표 시간을 확인해 주세요.");

  const logs = list(data.logs, 60000).map(log => {
    validDay(log?.date);
    return { id: text(log.id, 256), routineId: text(log.routineId, 256), name: text(log.name, 1024, true),
      seconds: number(log.seconds), date: log.date, mode: text(log.mode, 128, true) };
  });
  if (new Set(logs.map(log => log.id)).size !== logs.length) fail("중복된 Life 기록 ID가 있어요.");

  let timer = null;
  if (data.timer != null) {
    const active = data.timer;
    if (!ids.has(active.routineId)) fail("측정 중인 루틴을 확인해 주세요.");
    timer = { routineId: active.routineId, elapsed: number(active.elapsed), started: active.started === null ? null : timestamp(active.started) };
    if (active.firstStarted != null) timer.firstStarted = timestamp(active.firstStarted);
  }

  const past = data.pastGoals ?? {};
  if (typeof past !== "object" || Array.isArray(past)) fail("주간 목표 기록을 확인해 주세요.");
  const pastGoals = {};
  for (const [week, value] of list(Object.entries(past), 10000)) {
    if (validDay(week).getUTCDay() !== 1) fail("주간 목표 날짜는 월요일이어야 해요.");
    pastGoals[week] = number(value);
  }
  return { routines, logs, timer, pastGoals, selectedMissionId: ids.has(data.selectedMissionId) ? data.selectedMissionId : null };
}

function lifeSnapshot(db, owner) {
  const state = db.prepare("SELECT life_revision, selected_routine_id FROM account_record_state WHERE user_id = ?").get(owner);
  const revision = state?.life_revision ?? 0;
  const routines = db.prepare(`SELECT id, name, weekly_goal_minutes AS minutes, icon, color FROM routines
    WHERE user_id = ? AND archived_at_ms IS NULL ORDER BY sort_order, rowid`).all(owner).map(row => ({ ...row }));
  const logs = db.prepare(`SELECT id, routine_id AS routineId, routine_name AS name, seconds, record_date AS date, mode FROM routine_logs
    WHERE user_id = ? ORDER BY sort_order, rowid DESC`).all(owner).map(row => ({ ...row }));
  const goals = db.prepare("SELECT week_start, goal_minutes FROM weekly_goal_snapshots WHERE user_id = ?").all(owner);
  const active = db.prepare("SELECT * FROM active_timers WHERE user_id = ?").get(owner);
  if (!revision && !routines.length && !logs.length && !goals.length && !active) return { revision, data: null };
  const timer = active ? { routineId: active.routine_id, elapsed: active.elapsed_seconds, started: active.started_at_ms } : null;
  if (active?.first_started_at_ms != null) timer.firstStarted = active.first_started_at_ms;
  return { revision, data: { routines, logs, timer, pastGoals: Object.fromEntries(goals.map(row => [row.week_start, row.goal_minutes])),
    selectedMissionId: state?.selected_routine_id ?? null } };
}

export function readLife(db, owner) {
  return transaction(db, false, () => lifeSnapshot(db, owner));
}

export function saveLife(db, owner, body) {
  const revision = integer(body?.revision);
  const data = normalizeLife(body.data);
  return transaction(db, true, () => {
    const current = lifeSnapshot(db, owner);
    if (isDeepStrictEqual(current.data, data)) return current;
    if (revision !== current.revision) fail("다른 기기에서 Life 기록을 변경했어요. 최신 기록을 다시 불러와 주세요.", 409);
    const now = Date.now();
    db.prepare("UPDATE routines SET archived_at_ms = ? WHERE user_id = ? AND archived_at_ms IS NULL").run(now, owner);
    const saveRoutine = db.prepare(`INSERT INTO routines (user_id, id, name, weekly_goal_minutes, icon, color, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, id) DO UPDATE SET name=excluded.name,
      weekly_goal_minutes=excluded.weekly_goal_minutes, icon=excluded.icon, color=excluded.color, sort_order=excluded.sort_order, archived_at_ms=NULL`);
    data.routines.forEach((r, index) => saveRoutine.run(owner, r.id, r.name, r.minutes, r.icon, r.color, index));

    db.prepare("DELETE FROM routine_logs WHERE user_id = ?").run(owner);
    const knownRoutines = new Set(data.routines.map(r => r.id));
    const archive = db.prepare("INSERT INTO routines (user_id, id, name, archived_at_ms) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, id) DO NOTHING");
    const saveLog = db.prepare("INSERT INTO routine_logs (user_id,id,routine_id,routine_name,seconds,record_date,mode,sort_order) VALUES (?,?,?,?,?,?,?,?)");
    data.logs.forEach((log, index) => {
      if (!knownRoutines.has(log.routineId)) {
        archive.run(owner, log.routineId, log.name.trim() || "루틴", now);
        knownRoutines.add(log.routineId);
      }
      saveLog.run(owner, log.id, log.routineId, log.name, log.seconds, log.date, log.mode, index);
    });
    db.prepare("DELETE FROM active_timers WHERE user_id = ?").run(owner);
    if (data.timer) {
      const t = data.timer;
      db.prepare("INSERT INTO active_timers (user_id,routine_id,elapsed_seconds,started_at_ms,first_started_at_ms) VALUES (?,?,?,?,?)")
        .run(owner, t.routineId, t.elapsed, t.started, t.firstStarted ?? null);
    }
    db.prepare("DELETE FROM weekly_goal_snapshots WHERE user_id = ?").run(owner);
    const saveWeek = db.prepare("INSERT INTO weekly_goal_snapshots (user_id, week_start, goal_minutes) VALUES (?,?,?)");
    for (const [week, minutes] of Object.entries(data.pastGoals)) saveWeek.run(owner, week, minutes);
    const next = revision + 1;
    db.prepare(`INSERT INTO account_record_state (user_id,life_revision,selected_routine_id) VALUES (?,?,?)
      ON CONFLICT (user_id) DO UPDATE SET life_revision=excluded.life_revision, selected_routine_id=excluded.selected_routine_id`)
      .run(owner, next, data.selectedMissionId);
    return { revision: next, data };
  });
}

function providerName(provider) {
  if (!methods.has(provider)) fail("지원하는 에이전트를 확인해 주세요.");
  return provider;
}

function normalizeEvent(input) {
  const provider = providerName(input?.provider);
  const runId = text(input.runId, 256);
  if (!phases.has(input.phase)) fail("요청의 진행 상태를 확인해 주세요.");
  const event = { provider, runId, phase: input.phase, at: timestamp(input.at) };
  for (const [field, max] of [["title", 160], ["model", 128], ["conversationId", 256], ["conversationTitle", 160]]) {
    if (input[field] !== undefined) event[field] = text(input[field], max);
  }
  if (input.tokens !== undefined) event.tokens = integer(input.tokens);
  if (input.durationKnown !== undefined) {
    if (input.phase === "start" || typeof input.durationKnown !== "boolean") fail("요청의 측정 상태를 확인해 주세요.");
    event.durationKnown = input.durationKnown;
  }
  return event;
}

function workSnapshot(db, owner) {
  const state = db.prepare("SELECT work_synced_at_ms FROM account_record_state WHERE user_id = ?").get(owner);
  const connections = db.prepare("SELECT provider, last_synced_at_ms, revoked_at_ms FROM agent_connections WHERE user_id = ? ORDER BY provider").all(owner);
  const rows = db.prepare(`SELECT a.provider, e.run_id, e.phase, e.at_ms, e.title, e.model, e.tokens, e.duration_known,
    e.conversation_id, c.title AS conversation_title FROM work_events e
    JOIN agent_connections a ON a.user_id=e.user_id AND a.id=e.connection_id
    LEFT JOIN work_conversations c ON c.user_id=e.user_id AND c.connection_id=e.connection_id AND c.id=e.conversation_id
    WHERE e.user_id=? ORDER BY e.at_ms,e.run_id,e.phase`).all(owner);
  const events = rows.map(row => {
    const event = { provider: row.provider, runId: row.run_id, phase: row.phase, at: row.at_ms };
    if (row.title !== null) event.title = row.title;
    if (row.model !== null) event.model = row.model;
    if (row.tokens !== null) event.tokens = row.tokens;
    if (row.duration_known !== null) event.durationKnown = Boolean(row.duration_known);
    if (row.conversation_id !== null) event.conversationId = row.conversation_id;
    if (row.conversation_title !== null) event.conversationTitle = row.conversation_title;
    return event;
  });
  const synced = connections.reduce((stamp, c) => Math.max(stamp, c.last_synced_at_ms ?? 0), state?.work_synced_at_ms ?? 0);
  return { events, registeredProviders: [...new Set(connections.filter(c => c.revoked_at_ms === null).map(c => c.provider))],
    synced: synced || events.at(-1)?.at || 0 };
}

export function readWork(db, owner) {
  return transaction(db, false, () => workSnapshot(db, owner));
}

export function saveWork(db, owner, body) {
  const providers = new Set(list(body?.registeredProviders, methods.size).map(providerName));
  const events = list(body?.events, 60000).map(normalizeEvent);
  for (const event of events) providers.add(event.provider);
  return transaction(db, true, () => {
    const now = Date.now();
    // A bridge snapshot identifies its streams by provider. Bind them within the authenticated account.
    const connections = new Map();
    const lookup = db.prepare(`SELECT id FROM agent_connections WHERE user_id=? AND provider=? AND revoked_at_ms IS NULL
      ORDER BY created_at_ms, id LIMIT 2`);
    const upsert = db.prepare(`INSERT INTO agent_connections (user_id,id,provider,method,last_synced_at_ms)
      VALUES (?,?,?,?,?) ON CONFLICT (user_id,id) DO UPDATE SET last_synced_at_ms=excluded.last_synced_at_ms
      WHERE agent_connections.provider=excluded.provider AND agent_connections.revoked_at_ms IS NULL`);
    for (const provider of providers) {
      const links = lookup.all(owner, provider);
      const id = links.length === 1 ? links[0].id : "bridge/" + provider;
      if (!upsert.run(owner, id, provider, methods.get(provider), now).changes) fail("해제된 에이전트 연결을 확인해 주세요.", 409);
      connections.set(provider, id);
    }

    const saveChat = db.prepare(`INSERT INTO work_conversations (user_id,connection_id,id,title) VALUES (?,?,?,?)
      ON CONFLICT (user_id,connection_id,id) DO UPDATE SET title=coalesce(excluded.title,work_conversations.title)`);
    const saveEvent = db.prepare(`INSERT INTO work_events (user_id,connection_id,run_id,phase,at_ms,conversation_id,title,model,tokens,duration_known)
      VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET
      conversation_id=coalesce(excluded.conversation_id,work_events.conversation_id),
      title=coalesce(excluded.title,work_events.title), model=coalesce(excluded.model,work_events.model),
      tokens=coalesce(excluded.tokens,work_events.tokens), duration_known=coalesce(excluded.duration_known,work_events.duration_known)
      WHERE work_events.phase=excluded.phase`);
    for (const e of events) {
      const connection = connections.get(e.provider);
      if (e.conversationId !== undefined) saveChat.run(owner, connection, e.conversationId, e.conversationTitle ?? null);
      saveEvent.run(owner, connection, e.runId, e.phase, e.at, e.conversationId ?? null, e.title ?? null,
        e.model ?? null, e.tokens ?? null, e.durationKnown === undefined ? null : Number(e.durationKnown));
    }
    db.prepare(`INSERT INTO account_record_state (user_id,work_synced_at_ms) VALUES (?,?)
      ON CONFLICT (user_id) DO UPDATE SET work_synced_at_ms=excluded.work_synced_at_ms`).run(owner, now);
    return workSnapshot(db, owner);
  });
}
