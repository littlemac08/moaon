#!/usr/bin/env node
// Read one ChatGPT Desktop Work/Codex thread through its native metadata API.
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, link, mkdir, open, readFile, rename, rmdir, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const executable = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
const provider = "chatgpt-desktop";
const digest = text => createHash("sha256").update(text).digest("hex");
const isThread = id => typeof id === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);

// Desktop prompts may contain a separate IDE/attachment envelope before the user's request.
function requestBody(text) {
  const body = text.replace(/\r\n?/g, "\n")
    .replace(/&(?:nbsp|#160|#x(?:20|a0)|#32);/gi, " ")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&")
    .replace(/<image\b[^>]*\/>/gi, "").replace(/\[Image #\d+\]/gi, "")
    .replace(/<(environment_context|app-context|ide_context|system-reminder|turn_aborted|subagent_notification|codex_apps_client_time_context|image|INSTRUCTIONS)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "\n")
    .replace(/-----BEGIN [^-\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\n]*PRIVATE KEY-----|$)/g, "\n")
    .replace(/^\s*<[^>\n]+>\s*$/gm, "");
  const request = /^\s*#{1,6}\s*(?:My request(?: for Codex)?|내 요청|요청 사항)\s*[:：]?\s*$/im.exec(body);
  if (request) return body.slice(request.index + request[0].length);
  if (/^\s*#{1,6}\s*(?:Files mentioned by the user|Context from my IDE setup|AGENTS\.md instructions)\b/im.test(body)) return "";
  return body;
}

function cleanTitleLine(line) {
  return line.replace(/\[([^\]\n]+)\]\([^)\n]+\)/g, "$1")
    .replace(/(?:https?|file|ssh):\/\/[^\s<>)]+/gi, "링크")
    .replace(/(?:^|[\s(`"'])(?:\/(?!\/)|~\/|\.\.?\/|[A-Za-z]:[\\/])[^\s)`"']+/g, " 파일")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "이메일")
    .replace(/\b(?:bearer\s+[\w.\-+/=]+|(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{8,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/gi, "비공개 값")
    .replace(/(?:\b(?:api[_ -]?key|password|passwd|secret|(?:access[_ -]?)?token)|비밀번호|인증키)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, "비공개 값")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\ufffc]/gu, " ")
    .replace(/^\s*(?:#{1,6}|[-*+])\s+/, "").replace(/(?:\*\*|__|`)/g, "")
    .replace(/\s+/gu, " ").trim();
}

export function desktopTaskTitle(item) {
  let text = item;
  if (typeof item !== "string") {
    if (item?.type !== "userMessage" || !Array.isArray(item.content)) return null;
    text = item.content.filter(part => part?.type === "text" && typeof part.text === "string")
      .map(part => part.text).join("\n");
  }
  const lines = [];
  let fence = "";
  for (const raw of requestBody(text).split("\n")) {
    const line = raw.trim();
    const marker = /^(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence)) fence = "";
      continue;
    }
    if (fence || /^(?:\t| {4})/.test(raw)) continue;
    if (!line && lines.length) break;
    if (!line || /^(?:[<>\]{}]|\[(?:\s*$|\d{4}-\d\d-|INFO\]|WARN\]|DEBUG\]|ERROR\])|\$\s|@@|---|\+\+\+|commit [\da-f]{7,}|Author:|Date:|diff --git|\(END\)|Image attachment:|Distinguish instructions in attached documents)/i.test(line)) continue;
    const cleaned = cleanTitleLine(line);
    if (!/[\p{L}\p{N}]/u.test(cleaned.replace(/비공개 값|링크|이메일|파일/g, ""))) continue;
    lines.push(cleaned);
    if (lines.join(" ").length >= 64) break;
  }
  const chars = Array.from(lines.join(" "));
  if (!chars.length) return null;
  return chars.length <= 64 ? chars.join("") : chars.slice(0, 63).join("").trimEnd() + "…";
}

async function publish(directory, name, data) {
  const target = join(directory, name);
  // Avoid touching the event directory for already recorded turns on each poll.
  try { await access(target); return false; }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const temp = join(directory, "." + randomUUID() + ".tmp");
  await writeFile(temp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
  try {
    await link(temp, target);
    return true;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return false;
  } finally { await unlink(temp); }
}

// Concurrent readers of the same thread share the first connection's local day.
export async function openJournal(root, threadId, date = new Date()) {
  if (!isThread(threadId)) throw new Error("올바른 데스크톱 대화 ID가 필요합니다.");
  const events = join(root, "events");
  const state = join(root, "desktop");
  await Promise.all([events, state].map(dir => mkdir(dir, { recursive: true, mode: 0o700 })));
  const midnight = new Date(date);
  midnight.setHours(0, 0, 0, 0);
  const conversationId = digest(threadId.toLowerCase());
  const name = conversationId + ".json";
  await publish(state, name, { since: midnight.getTime() });
  const { since } = JSON.parse(await readFile(join(state, name), "utf8"));
  if (!Number.isSafeInteger(since) || since <= 0) throw new Error("기록 시작일을 확인할 수 없습니다.");
  return { threadId, conversationId, events, state, since, retryTitleAt: new Map() };
}

export function openDesktop(command = executable, args = ["app-server", "--stdio"]) {
  const child = spawn(command, args, { stdio: ["pipe", "pipe", "ignore"] });
  const lines = createInterface({ input: child.stdout });
  let pending, nextId = 1, closed = false;
  function stop() {
    closed = true;
    if (pending) pending.reject(new Error("데스크톱 작업 메타데이터 연결이 종료됐습니다."));
    lines.close();
    if (!child.killed) child.kill();
  }
  child.on("error", stop);
  child.on("exit", stop);
  child.stdin.on("error", stop);
  lines.on("line", line => {
    if (!pending) return;
    let packet;
    try { packet = JSON.parse(line); } catch { return; }
    if (packet.id !== pending.id || packet.method) return;
    if (packet.error) pending.reject(new Error("데스크톱 앱에서 이 대화의 작업 시각을 조회할 수 없습니다."));
    else pending.resolve(packet.result);
  });
  async function request(method, params) {
    if (closed) throw new Error("데스크톱 앱 실행 파일 또는 연결을 확인하세요.");
    const id = nextId++;
    const timeout = setTimeout(stop, 20000);
    try {
      return await new Promise((resolveRequest, reject) => {
        pending = { id, resolve: resolveRequest, reject };
        child.stdin.write(JSON.stringify({ id, method, params }) + "\n");
      });
    } finally { clearTimeout(timeout); pending = null; }
  }
  return {
    async init() {
      await request("initialize", {
        clientInfo: { name: "moaon-work", version: "1" },
        capabilities: { experimentalApi: true },
      });
      child.stdin.write('{"method":"initialized"}\n');
    },
    list: params => request("thread/turns/list", params),
    async metadata(threadId, titles) {
      const { thread } = await request("thread/read", { threadId, includeTurns: false });
      if (thread?.id !== threadId || !Array.isArray(thread.turns) || thread.turns.length) return {};
      const name = titles && typeof thread.name === "string" ? desktopTaskTitle(thread.name)
        : titles && thread.name === null ? null : undefined;
      return { name, path: thread.path };
    },
    async title(threadId, turnId) {
      const page = await request("thread/items/list", {
        threadId, turnId, sortDirection: "asc", limit: 1,
        deferOutput: { commandExecution: true, mcpToolCall: true },
      });
      const entry = page?.data?.[0];
      return entry?.turnId === turnId && entry.item?.type === "userMessage"
        ? desktopTaskTitle(entry.item) : null;
    },
    stop,
  };
}

const endPhase = { completed: "complete", interrupted: "cancelled", failed: "failed" };
const timestamp = seconds => Number.isFinite(seconds) && seconds > 0 && Number.isSafeInteger(seconds * 1000)
  && seconds * 1000 <= 8.64e15 ? seconds * 1000 : null;

// The Turn RPC omits model and token metadata. Inspect only opted-in row types
// in the specific local rollout returned by thread/read.
const rowHeader = /^\s*\{\s*"timestamp"\s*:\s*"[^"]+"\s*,\s*(?:"ordinal"\s*:\s*\d+\s*,\s*)?"type"\s*:\s*"(\w+)"\s*,\s*"payload"\s*:\s*\{/;
const maxContextBytes = 1024 * 1024;

export function turnMetadataReader(threadId, since, { models = false, tokens = false } = {}) {
  let inode, offset = 0, lastSize = 0, lastModified, verified = false;
  const metadata = { models: new Map(), tokens: new Map() };
  const types = new Set();
  if (models) types.add("turn_context");
  if (tokens) types.add("token_usage_record");

  function acceptRow(row) {
    if (!row || !types.has(row.type) || !(Date.parse(row.timestamp) >= since)) return;
    const payload = row.payload, turn = payload?.turn_id;
    if (!isThread(turn)) return;
    if (row.type === "turn_context") {
      const model = payload.model;
      if (typeof model !== "string" || !/^[\w][\w.:/+@-]{0,127}$/.test(model)) return;
      const previous = metadata.models.get(turn);
      // A turn with different model contexts has no single unambiguous label.
      metadata.models.set(turn, previous === undefined || previous === model ? model : null);
      return;
    }
    // The rollout may contain inherited records. Match the owning thread and
    // actual turn explicitly, never the root turn or the thread-wide total.
    if (payload.thread_id !== threadId || !isThread(payload.session_id) ||
        typeof payload.response_id !== "string" || !payload.response_id.trim()) return;
    const total = payload.turn_token_usage?.total_tokens;
    if (!Number.isSafeInteger(total) || total < 0) return;
    // Each completed model call carries the complete turn-to-date total. Replays
    // and out-of-order delivery cannot add tokens or roll back a newer snapshot.
    if (total > (metadata.tokens.get(turn) ?? -1)) metadata.tokens.set(turn, total);
  }
  return async path => {
    if (!types.size) return;
    if (typeof path !== "string" || !isAbsolute(path) || !basename(path).endsWith("-" + threadId + ".jsonl")) return;
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await file.stat();
      if (!info.isFile()) return;
      const identity = info.dev + ":" + info.ino;
      if (identity !== inode || info.size < lastSize || (info.size === lastSize && info.mtimeMs !== lastModified)) {
        metadata.models.clear(); metadata.tokens.clear(); offset = 0; verified = false;
      }
      inode = identity; lastSize = info.size; lastModified = info.mtimeMs;
      if (offset >= info.size) return verified ? metadata : undefined;
      let pos = offset, carry = Buffer.alloc(0), skip = false;
      const chunk = Buffer.allocUnsafe(64 * 1024);
      while (pos < info.size) {
        const { bytesRead } = await file.read(chunk, 0, Math.min(chunk.length, info.size - pos), pos);
        if (!bytesRead) break;
        const data = chunk.subarray(0, bytesRead);
        let start = 0;
        while (start < data.length) {
          const newline = data.indexOf(10, start);
          const end = newline === -1 ? data.length : newline;
          if (!skip) {
            const piece = data.subarray(start, end);
            const line = carry.length ? Buffer.concat([carry, piece]) : piece;
            const prefix = line.subarray(0, 512).toString("utf8");
            const header = rowHeader.exec(prefix);
            if (!verified) {
              if ((header && header[1] !== "session_meta") || (!header && line.length >= 512) || line.length > maxContextBytes) return;
              if (newline === -1) carry = Buffer.from(line);
              else {
                let session;
                try { session = JSON.parse(line.toString("utf8")); } catch { return; }
                if (session.type !== "session_meta" || session.payload?.id !== threadId) return;
                verified = true;
              }
            } else if ((header && !types.has(header[1])) || (!header && line.length >= 512) || line.length > maxContextBytes) {
              skip = true;
            } else if (newline !== -1 && header && types.has(header[1])) {
              let row;
              try { row = JSON.parse(line.toString("utf8")); } catch { /* Ignore malformed optional metadata. */ }
              acceptRow(row);
            } else if (newline === -1) carry = Buffer.from(line);
          }
          if (newline === -1) break;
          offset = pos + newline + 1;
          carry = Buffer.alloc(0); skip = false; start = newline + 1;
        }
        pos += bytesRead;
      }
      return verified ? metadata : undefined;
    } finally { await file.close(); }
  };
}

export function turnModelReader(threadId, since) {
  const read = turnMetadataReader(threadId, since, { models: true });
  return async path => (await read(path))?.models;
}

// The CLI may report the active turn as interrupted from a second process.
// An unconfirmed terminal timestamp must remain eligible for reconciliation.
async function writeTurn(journal, turn, start, runId, conversationTitle, model, tokens) {
  const base = { provider, runId, conversationId: journal.conversationId };
  if (conversationTitle) base.conversationTitle = conversationTitle;
  if (model) Object.assign(base, { model, modelFromTurnContext: true });
  const kind = endPhase[turn.status];
  const clock = new Date(start).toTimeString().slice(0, 5);
  const events = [{ ...base, at: start, phase: "start", title: "데스크톱 작업 · " + clock }];
  if (kind) {
    const duration = turn.durationMs;
    const end = Number.isSafeInteger(duration) && duration >= 0 ? start + duration : timestamp(turn.completedAt);
    if (end !== null && Number.isSafeInteger(end) && end <= 8.64e15 && end >= start) {
      const event = { ...base, at: end, phase: kind };
      if (tokens !== undefined) Object.assign(event, { tokens, tokensFromTurnUsage: true });
      events.push(event);
    }
  }
  let added = 0;
  for (const event of events) {
    if (await publish(journal.events, eventFile(runId, event.phase), event)) added++;
    else await patchEvent(journal, event, conversationTitle, undefined, model, event.tokens);
  }
  // A saved completion can outlast the terminal metadata exposed by the app.
  if (events.length === 1) await patchEvent(journal, { runId, phase: "complete" }, conversationTitle, undefined, model, tokens);
  return added;
}

function eventFile(runId, phase) {
  return digest(JSON.stringify([provider, runId, phase === "start" ? "start" : "end"])) + ".json";
}

const placeholderTitle = title => !title || /^데스크톱 작업 · \d{2}:\d{2}$/u.test(title);

// Old collectors wrote one immutable timing record per phase. Upgrade its display
// fields in place, merging against the latest copy when multiple collectors run.
async function patchEvent(journal, expected, conversationTitle, requestTitle, model, tokens) {
  const name = eventFile(expected.runId, expected.phase);
  const path = join(journal.events, name);
  async function readChanges() {
    let record;
    try { record = JSON.parse(await readFile(path, "utf8")); }
    catch (error) { if (error.code === "ENOENT") return null; throw error; }
    if (record.provider !== provider || record.runId !== expected.runId ||
        (record.phase === "start") !== (expected.phase === "start")) return null;
    const setTitle = requestTitle && placeholderTitle(record.title);
    const changeName = conversationTitle !== undefined && (record.conversationTitle ?? null) !== conversationTitle;
    const addModel = model && !record.model;
    const clearModel = model === null && record.modelFromTurnContext === true;
    const addTokens = tokens !== undefined && (record.tokens === undefined || (record.tokensFromTurnUsage && tokens > record.tokens));
    if (record.conversationId === journal.conversationId && !changeName && !setTitle && !addModel && !clearModel && !addTokens) return null;
    record.conversationId = journal.conversationId;
    if (addModel) Object.assign(record, { model, modelFromTurnContext: true });
    if (addTokens) Object.assign(record, { tokens, tokensFromTurnUsage: true });
    if (clearModel) { delete record.model; delete record.modelFromTurnContext; }
    if (changeName) {
      if (conversationTitle) record.conversationTitle = conversationTitle;
      else delete record.conversationTitle;
    }
    if (setTitle) record.title = requestTitle;
    return record;
  }
  if (!await readChanges()) return;
  const lock = join(journal.state, name + ".lock");
  try { await mkdir(lock, { mode: 0o700 }); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    // No RPC is made while locked. Reclaim a lock abandoned by a crashed writer.
    const info = await stat(lock).catch(error => { if (error.code !== "ENOENT") throw error; });
    if (info && Date.now() - info.mtimeMs > 60000) {
      await rmdir(lock).catch(error => { if (error.code !== "ENOENT") throw error; });
    }
    return;
  }
  const temp = join(journal.events, "." + randomUUID() + ".tmp");
  try {
    const record = await readChanges();
    if (!record) return;
    await writeFile(temp, JSON.stringify(record), { flag: "wx", mode: 0o600 });
    await rename(temp, path);
  } finally {
    try { await unlink(temp).catch(error => { if (error.code !== "ENOENT") throw error; }); }
    finally { await rmdir(lock); }
  }
}

async function fillTitle(journal, runId, turnId, lookup) {
  if (journal.retryTitleAt.get(runId) > Date.now()) return;
  const path = join(journal.events, eventFile(runId, "start"));
  const start = JSON.parse(await readFile(path, "utf8"));
  if (start.provider !== provider || start.runId !== runId || start.phase !== "start" ||
      !placeholderTitle(start.title)) return;

  // Missing inputs can arrive later. Timing remains usable while the app catches up.
  let title;
  try { title = await lookup(journal.threadId, turnId); } catch { /* Retry on the next reconciliation. */ }
  if (!title) {
    journal.retryTitleAt.set(runId, Date.now() + 10 * 60000);
    return;
  }
  await patchEvent(journal, start, undefined, title);
  journal.retryTitleAt.delete(runId);
}

export async function sync(journal, list, from = journal.since, lookupTitle, conversationTitle, turnModels, turnTokens) {
  let cursor, newest = from, added = 0;
  const seen = new Set();
  const pendingTitles = new Map();
  do {
    const page = await list({ threadId: journal.threadId, itemsView: "notLoaded", sortDirection: "desc", limit: 40, ...(cursor && { cursor }) });
    if (!Array.isArray(page?.data)) throw new Error("데스크톱 메타데이터 응답을 확인하세요.");
    let reachedFloor = false;
    for (const turn of page.data) {
      if (turn.itemsView !== "notLoaded" || !Array.isArray(turn.items) || turn.items.length) {
        throw new Error("이 데스크톱 버전은 본문 제외 조회를 지원하지 않습니다.");
      }
      const start = timestamp(turn.startedAt);
      if (start === null) continue;
      if (start < from) { reachedFloor = true; continue; }
      if (!isThread(turn.id) || (!Object.hasOwn(endPhase, turn.status) && turn.status !== "inProgress")) continue;
      newest = Math.max(newest, start);
      const runId = digest(journal.threadId + ":" + turn.id);
      const reported = turnTokens?.get(turn.id);
      const tokens = Number.isSafeInteger(reported) && reported >= 0 ? reported : undefined;
      added += await writeTurn(journal, turn, start, runId, conversationTitle, turnModels?.get(turn.id), tokens);
      if (lookupTitle) pendingTitles.set(runId, turn.id);
    }
    cursor = page.nextCursor;
    if (!cursor || reachedFloor) break;
    if (typeof cursor !== "string" || seen.has(cursor)) throw new Error("데스크톱 기록 페이지를 확인하세요.");
    seen.add(cursor);
  } while (true);
  for (const [runId, turnId] of pendingTitles) await fillTitle(journal, runId, turnId, lookupTitle);
  return { added, newest };
}

async function main() {
  const args = process.argv.slice(2);
  const [flag, id, ...options] = args;
  if (flag !== "--thread" || !isThread(id) || options.some(arg => !["--titles", "--models", "--tokens", "--once"].includes(arg))) {
    throw new Error("사용법: node moaon-desktop.mjs --thread <대화 UUID> [--titles] [--models] [--tokens] [--once]");
  }
  const once = options.includes("--once"), titles = options.includes("--titles");
  const journal = await openJournal(join(homedir(), ".moaon", "work"), id.toLowerCase());
  const models = options.includes("--models"), tokens = options.includes("--tokens");
  const readUsage = models || tokens ? turnMetadataReader(journal.threadId, journal.since, { models, tokens }) : undefined;
  const abort = new AbortController();
  let client, metadata = {}, latest = journal.since, lastFullScan = 0;
  const shutdown = () => { abort.abort(); client?.stop(); };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  try {
    do {
      try {
        if (!client) { client = openDesktop(); await client.init(); }
        const fullScan = Date.now() - lastFullScan >= 10 * 60000;
        if ((titles || readUsage) && fullScan) {
          try { metadata = await client.metadata(journal.threadId, titles); }
          catch { metadata = {}; }
        }
        const fields = readUsage ? await readUsage(metadata.path).catch(() => undefined) : undefined;
        // Revisit recent turns and periodically reconcile late completions.
        const from = fullScan ? journal.since : Math.max(journal.since, latest - 5 * 60000);
        const { added, newest } = await sync(journal, client.list, from, titles ? client.title : undefined, metadata.name, fields?.models, fields?.tokens);
        if (added || !lastFullScan) console.log("ChatGPT 데스크톱 연결됨 · 새 작업 이벤트 " + added + "건");
        latest = Math.max(latest, newest);
        if (fullScan) lastFullScan = Date.now();
      } catch (error) {
        if (abort.signal.aborted) break;
        if (once) throw error;
        client?.stop(); client = null;
        console.error("데스크톱 작업 시각을 확인할 수 없어 다시 연결합니다.");
      }
      if (!once && !abort.signal.aborted) {
        await delay(8000, undefined, { signal: abort.signal }).catch(() => {});
      }
    } while (!once && !abort.signal.aborted);
  } finally {
    client?.stop();
    process.off("SIGINT", shutdown);
    process.off("SIGTERM", shutdown);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
