#!/usr/bin/env node
// Install from a downloaded copy. CLI hooks use the copy in ~/.moaon/work
// and write only local Work events. No credentials or transcripts are read.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const home = homedir();
const work = join(home, ".moaon", "work");
const runtime = join(work, "moaon-hooks.mjs");
const sources = {
  gemini: {
    path: join(process.env.GEMINI_CLI_HOME || home, ".gemini", "settings.json"),
    start: "BeforeAgent", finish: { AfterAgent: "complete", SessionEnd: "cancelled" },
  },
  claude: {
    path: join(process.env.CLAUDE_CONFIG_DIR || join(home, ".claude"), "settings.json"),
    start: "UserPromptSubmit", finish: { Stop: "complete", StopFailure: "failed", SessionEnd: "cancelled" },
  },
  codex: {
    path: join(process.env.CODEX_HOME || join(home, ".codex"), "hooks.json"),
    start: "UserPromptSubmit", finish: { Stop: "complete", Interrupt: "cancelled", SessionEnd: "cancelled" },
  },
};
const providers = Object.keys(sources);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const makeDir = (path) => mkdirSync(path, { recursive: true, mode: 0o700 });

function readOptional(path) {
  try { return readFileSync(path, "utf8"); }
  catch (e) { if (e.code === "ENOENT") return null; throw e; }
}

function atomicWrite(path, contents, exclusive = false) {
  makeDir(dirname(path));
  const tmp = join(dirname(path), "." + randomUUID() + ".tmp");
  try {
    writeFileSync(tmp, contents, { flag: "wx", mode: 0o600 });
    // A hard link publishes a complete new event without replacing one on replay.
    if (exclusive) linkSync(tmp, path);
    else renameSync(tmp, path);
  } catch (e) {
    if (!exclusive || e.code !== "EEXIST") throw e;
  } finally { rmSync(tmp, { force: true }); }
}

async function withLock(key, action) {
  const dir = join(work, "locks");
  makeDir(dir);
  const path = join(dir, digest(key));
  for (let attempt = 0; attempt < 60; attempt++) {
    try { writeFileSync(path, String(process.pid), { flag: "wx", mode: 0o600 }); }
    catch (e) {
      if (e.code !== "EEXIST") throw e;
      // Recover a lock left by an interrupted, already exited hook process.
      const owner = Number(readOptional(path));
      if (Number.isSafeInteger(owner) && owner > 0) {
        try { process.kill(owner, 0); }
        catch (error) {
          if (error.code === "ESRCH" && readOptional(path) === String(owner)) rmSync(path, { force: true });
        }
      } else {
        try { if (Date.now() - statSync(path).mtimeMs > 30000) rmSync(path, { force: true }); }
        catch (error) { if (error.code !== "ENOENT") throw error; }
      }
      await delay(20 + Math.random() * 20);
      continue;
    }
    try { return action(); }
    finally { rmSync(path, { force: true }); }
  }
  throw new Error("다른 모아온 프로세스가 기록 중입니다. 다시 시도하세요.");
}

function quote(arg) {
  if (process.platform === "win32") {
    if (/[%"!\r\n]/u.test(arg)) throw new Error("이 Windows 설치 경로는 훅 명령에서 사용할 수 없습니다.");
    return '"' + arg.replaceAll("\\", "/") + '"';
  }
  return "'" + arg.replaceAll("'", "'\\''") + "'";
}

function object(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function configure(provider, install, trackTokens) {
  const source = sources[provider];
  const path = existsSync(source.path) ? realpathSync(source.path) : resolve(source.path);
  const commandTail = quote(runtime) + " capture " + provider;
  // Windows hook hosts use different shells. The executable name works in cmd, Git Bash and PowerShell.
  const command = (process.platform === "win32" ? "node" : quote(process.execPath)) + " " + commandTail;
  await withLock(path, () => {
    const original = readOptional(path);
    const registration = join(work, "registrations", "hooks-" + provider);
    if (!install && original === null) {
      rmSync(registration, { force: true });
      return;
    }
    let settings;
    try { settings = JSON.parse((original ?? "{}").replace(/^\uFEFF/, "")); }
    catch { throw new Error(path + " 설정을 JSON으로 읽을 수 없습니다. 기존 설정은 그대로 보존했습니다."); }
    if (!object(settings) || (settings.hooks !== undefined && !object(settings.hooks))) {
      throw new Error(path + "에 올바른 hooks 객체가 필요합니다.");
    }
    const hooks = settings.hooks ?? {};
    let changed = false;
    const events = [source.start, ...Object.keys(source.finish)];
    if (provider === "codex") events.push("PostModelRequest");
    for (const name of events) {
      const enable = install && (name !== "PostModelRequest" || trackTokens);
      const groups = hooks[name] ?? [];
      if (!Array.isArray(groups) || groups.some(group => !object(group) || !Array.isArray(group.hooks))) {
        throw new Error(path + "의 " + name + " 훅 설정을 읽을 수 없습니다.");
      }
      const isOurs = hook => hook?.type === "command" && typeof hook.command === "string" && hook.command.endsWith(" " + commandTail);
      const ours = groups.flatMap(group => group.hooks.filter(isOurs));
      if (enable && ours.length === 1 && ours[0].command === command) continue;
      if (!enable && ours.length === 0) continue;
      const next = groups.flatMap(group => {
        if (!group.hooks.some(isOurs)) return [group];
        const kept = group.hooks.filter(hook => !isOurs(hook));
        return kept.length ? [{ ...group, hooks: kept }] : [];
      });
      if (enable) next.push({ hooks: [{ type: "command", command }] });
      if (next.length) hooks[name] = next;
      else delete hooks[name];
      changed = true;
    }
    if (install) {
      const code = readFileSync(fileURLToPath(import.meta.url), "utf8");
      if (readOptional(runtime) !== code) atomicWrite(runtime, code);
    }
    if (changed) {
      if (Object.keys(hooks).length) settings.hooks = hooks;
      else delete settings.hooks;
      if (readOptional(path) !== original) throw new Error("설정이 변경되었습니다. 다시 실행해 주세요.");
      atomicWrite(path, JSON.stringify(settings, null, 2) + "\n");
    }
    if (install) atomicWrite(registration, path);
    else rmSync(registration, { force: true });
  });
  console.log(install ? provider + " 기록 훅을 설정했습니다. 새 세션부터 적용됩니다." : provider + " 기록 훅을 해제했습니다.");
  if (install && provider === "codex") console.log("Codex의 /hooks 또는 설정 > Hooks에서 모아온 훅을 검토하고 허용하세요.");
  if (trackTokens) console.log("토큰 집계에는 PostModelRequest를 지원하는 Codex 버전이 필요합니다.");
  if (install && provider === "gemini") console.log("훅을 지원하는 Gemini CLI에서 /hooks panel로 설치 상태를 확인하세요. 오래된 CLI는 업데이트가 필요합니다.");
}

function eventFile(provider, runId, phase) {
  const id = digest(JSON.stringify([provider, runId, phase === "start" ? "start" : "end"]));
  return join(work, "events", id + ".json");
}

function displayText(raw, max) {
  if (typeof raw !== "string") return undefined;
  return raw.split(/[\r\n]/, 1)[0].replace(/[\u0000-\u001f\u007f]/gu, " ").trim().slice(0, max) || undefined;
}

async function capture(provider, input) {
  const source = sources[provider], name = input.hook_event_name;
  const usageEvent = provider === "codex" && name === "PostModelRequest";
  if (typeof input.session_id !== "string" || !input.session_id || (!Object.hasOwn(source.finish, name) && name !== source.start && !usageEvent)) return;
  const session = digest(provider + ":" + input.session_id);
  function emit(runId, phase, at, details) {
    const event = { provider, runId, phase, at, ...details, conversationId: session };
    atomicWrite(eventFile(provider, runId, phase), JSON.stringify(event), true);
  }
  const statePath = join(work, "sessions", session + ".json");
  const turn = input.turn_id || input.prompt_id;
  const explicitKey = typeof turn === "string" && turn ? digest(session + ":" + turn) : null;
  // Older hosts only identify the session. They execute user turns serially within that session.
  const key = explicitKey ?? "current";
  const prompt = typeof input.prompt === "string" ? input.prompt : "";
  const promptHash = digest(prompt);
  const stamp = provider === "gemini" && typeof input.timestamp === "string" ? Date.parse(input.timestamp) : NaN;
  const at = Number.isFinite(stamp) && stamp >= 0 ? stamp : Date.now();
  await withLock(session, () => {
    const active = JSON.parse(readOptional(statePath) ?? "{}");
    const run = active[key];
    // State is committed before the public start event. A subsequent hook can
    // finish publishing it if the CLI killed the previous process mid-write.
    for (const item of Object.values(active)) {
      if (!existsSync(eventFile(provider, item.id, "start"))) emit(item.id, "start", item.at, item.details);
    }
    if (name === source.start) {
      if (explicitKey && (run || existsSync(eventFile(provider, explicitKey, "end")))) return;
      if (run && run.fingerprint === promptHash && (stamp === run.at || !Number.isFinite(stamp))) return;
      const id = explicitKey ?? (Number.isFinite(stamp) ? digest(session + ":" + at + ":" + promptHash) : randomUUID());
      if (existsSync(eventFile(provider, id, "end")) || (run && at < run.at)) return;
      if (run) emit(run.id, "cancelled", at, { durationKnown: false });
      const details = { title: displayText(prompt, 100), model: displayText(input.model, 128) };
      active[key] = { id, at, fingerprint: promptHash, details };
      atomicWrite(statePath, JSON.stringify(active));
      emit(id, "start", at, details);
      return;
    } else if (name === "SessionEnd") {
      // A missing terminal event cannot tell us when an interrupted turn stopped.
      // Avoid attributing the full idle time before closing the session to the AI.
      for (const item of Object.values(active)) emit(item.id, "cancelled", at, { durationKnown: false });
      rmSync(statePath, { force: true });
      return;
    } else if (usageEvent) {
      // PostModelRequest is once per request attempt, not per streaming chunk.
      // Ignore uncorrelated background tasks and missing or unreported usage.
      const request = input.response_id || input.request_id;
      const count = input.token_usage?.total_tokens;
      if (!run || typeof request !== "string" || !request || !Number.isSafeInteger(count) || count < 0) return;
      run.usage ??= {};
      run.usage[digest(request)] = count;
    } else {
      // Hosts may supply a prompt id on submission and only a session id on stop.
      const keys = Object.keys(active);
      // Either side can omit the id on older clients. Only match the single
      // outstanding anonymous turn, never another turn with a different id.
      const singleFallback = keys.length === 1 && (!explicitKey || keys[0] === "current");
      const matchingKey = run ? key : (singleFallback ? keys[0] : null);
      const match = matchingKey && active[matchingKey];
      if (!match || at < match.at || (provider === "gemini" && prompt && match.fingerprint !== promptHash)) return;
      const total = match.usage && Object.values(match.usage).reduce((sum, count) => sum + count, 0);
      emit(match.id, source.finish[name], at, {
        model: displayText(input.model, 128), tokens: Number.isSafeInteger(total) ? total : undefined,
      });
      delete active[matchingKey];
    }
    if (Object.keys(active).length) atomicWrite(statePath, JSON.stringify(active));
    else rmSync(statePath, { force: true });
  });
}

const [action, provider, option, ...rest] = process.argv.slice(2);
try {
  if (!providers.includes(provider)) throw new Error("사용법: node moaon-hooks.mjs install|uninstall gemini|claude|codex");
  if (rest.length || (option && !(action === "install" && provider === "codex" && option === "--tokens"))) {
    throw new Error("토큰 추적 옵션 사용법: node moaon-hooks.mjs install codex --tokens");
  }
  if (action === "capture") {
    let bytes = 0;
    const chunks = [];
    for await (const chunk of process.stdin) {
      bytes += chunk.length;
      if (bytes <= 16 * 1024 * 1024) chunks.push(chunk);
    }
    if (bytes <= 16 * 1024 * 1024) await capture(provider, JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } else if (action === "install" || action === "uninstall") {
    await configure(provider, action === "install", option === "--tokens");
  } else throw new Error("사용법: node moaon-hooks.mjs install|uninstall gemini|claude|codex");
} catch (error) {
  // An unavailable recorder must not interrupt the agent or log its prompt.
  if (action === "capture") console.error("모아온 Work가 이 이벤트를 기록하지 못했습니다.");
  else { console.error(error.message); process.exitCode = 1; }
} finally {
  // Empty JSON is a pass-through for all configured Gemini, Claude and Codex hooks.
  if (action === "capture") process.stdout.write("{}\n");
}
