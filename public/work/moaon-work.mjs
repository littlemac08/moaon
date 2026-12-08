#!/usr/bin/env node
// Local-only Work connector. Requires Node.js 20+; no dependencies or AI credentials.
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { constants } from "node:fs";
import { link, mkdir, open, opendir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const providers = new Set(["gemini", "claude", "codex", "chatgpt", "chatgpt-desktop"]);
const phases = new Set(["start", "complete", "failed", "cancelled"]);
const eventBytes = 8192;
const defaultOrigin = "http://localhost:3000";
const listenPort = 43123;
const webLease = 30 * 86400000;
const instanceId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function normalizeOrigin(input) {
  const url = new URL(input);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash || url.origin === "null") {
    throw new Error("모아온의 웹 주소(예: http://localhost:3000)만 입력해 주세요.");
  }
  return url.origin;
}

function validString(value, max) {
  return typeof value === "string" && value.length <= max && value.trim().length > 0 &&
    !/[\u0000-\u001f\u007f]/u.test(value);
}

function readEvent(data) {
  if (!data || typeof data !== "object" || !providers.has(data.provider) || !phases.has(data.phase) ||
      !validString(data.runId, 256) || !Number.isSafeInteger(data.at) || data.at < 0 ||
      data.at > 8640000000000000) return null;
  const event = { provider: data.provider, runId: data.runId, phase: data.phase, at: data.at };
  for (const [field, max] of [["title", 160], ["model", 128], ["conversationId", 256], ["conversationTitle", 160]]) {
    if (data[field] === undefined) continue;
    if (!validString(data[field], max)) return null;
    event[field] = data[field];
  }
  if (data.tokens !== undefined) {
    if (!Number.isSafeInteger(data.tokens) || data.tokens < 0) return null;
    event.tokens = data.tokens;
  }
  if (data.durationKnown !== undefined) {
    if (data.phase === "start" || typeof data.durationKnown !== "boolean") return null;
    event.durationKnown = data.durationKnown;
  }
  return event;
}

function eventIdentity(event) {
  return JSON.stringify([event.provider, event.runId, event.phase === "start" ? "start" : "end"]);
}

// Publish only complete files. Competing processes and replays never replace an existing entry.
async function createOnce(directory, name, contents) {
  const temp = join(directory, "." + randomUUID() + ".tmp");
  await writeFile(temp, contents, { flag: "wx", mode: 0o600 });
  try {
    await link(temp, join(directory, name));
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  } finally {
    await unlink(temp);
  }
}

async function getKey(directory) {
  const path = join(directory, "pairing-key");
  let key;
  try {
    key = await readFile(path, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await createOnce(directory, "pairing-key", randomBytes(32).toString("base64url") + "\n");
    key = await readFile(path, "utf8");
  }
  key = key.trim();
  if (!/^[a-zA-Z0-9_-]{43}$/.test(key)) throw new Error("저장된 Work 연결 키를 읽을 수 없습니다.");
  return key;
}

async function collectEvents(directory) {
  const events = new Map();
  for await (const file of await opendir(directory)) {
    if (!file.isFile() || !file.name.endsWith(".json")) continue;
    let handle;
    try {
      handle = await open(join(directory, file.name), constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
      if ((await handle.stat()).size > eventBytes) continue;
      const event = readEvent(JSON.parse(await handle.readFile("utf8")));
      if (!event) continue;
      const id = eventIdentity(event);
      if (!events.has(id) || events.get(id).at > event.at) events.set(id, event);
    } catch (error) {
      // Interrupted temp files are unpublished; tolerate a removed or malformed local event.
      if (!(error instanceof SyntaxError) && error.code !== "ENOENT" && error.code !== "ELOOP") throw error;
    } finally {
      await handle?.close();
    }
  }
  return [...events.values()].sort((a, b) => a.at - b.at || a.runId.localeCompare(b.runId));
}

function reply(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

async function readBody(req, res) {
  if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(res, 415, { error: "Expected application/json" });
  }
  if (Number(req.headers["content-length"]) > eventBytes) return reply(res, 413, { error: "Event too large" });
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > eventBytes) return reply(res, 413, { error: "Event too large" });
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* invalid payload */ }
  if (!data || typeof data !== "object") return reply(res, 400, { error: "Expected JSON object" });
  return data;
}

async function receiveEvent(res, directory, data) {
  const event = readEvent(data);
  if (!event) return reply(res, 400, { error: "Invalid Work event" });
  const name = createHash("sha256").update(eventIdentity(event)).digest("hex") + ".json";
  const created = await createOnce(directory, name, JSON.stringify(event));
  reply(res, created ? 201 : 200, { stored: created });
}

async function updateWebRegistration(res, directory, data) {
  if (typeof data.instance !== "string" || !instanceId.test(data.instance) || typeof data.enabled !== "boolean") {
    return reply(res, 400, { error: "Invalid registration" });
  }
  const path = join(directory, "web-" + data.instance.toLowerCase());
  if (data.enabled) {
    const handle = await open(path, constants.O_CREAT | constants.O_WRONLY | (constants.O_NOFOLLOW || 0), 0o600);
    try { const now = new Date(); await handle.utimes(now, now); }
    finally { await handle.close(); }
  } else await unlink(path).catch(error => { if (error.code !== "ENOENT") throw error; });
  reply(res, 200, { registered: data.enabled });
}

async function installedHooks(directory, registrations) {
  const runtime = join(directory, "moaon-hooks.mjs");
  if (!(await stat(runtime).catch(() => null))?.isFile()) return [];
  const quoted = process.platform === "win32" ? '"' + runtime.replaceAll("\\", "/") + '"'
    : "'" + runtime.replaceAll("'", "'\\''") + "'";
  const home = homedir();
  const configs = [
    ["claude", join(process.env.CLAUDE_CONFIG_DIR || join(home, ".claude"), "settings.json"), "UserPromptSubmit"],
    ["gemini", join(process.env.GEMINI_CLI_HOME || home, ".gemini", "settings.json"), "BeforeAgent"],
    ["codex", join(process.env.CODEX_HOME || join(home, ".codex"), "hooks.json"), "UserPromptSubmit"],
  ];
  const matches = await Promise.all(configs.map(async ([provider, fallback, start]) => {
    // Installers record custom config paths. Older installations use the same default hook command.
    const path = await readFile(join(registrations, "hooks-" + provider), "utf8").catch(() => fallback);
    try {
      const settings = JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
      const groups = settings?.hooks?.[start];
      return Array.isArray(groups) && groups.some(group => Array.isArray(group?.hooks) &&
        group.hooks.some(hook => hook?.type === "command" && typeof hook.command === "string"
          && hook.command.endsWith(" " + quoted + " capture " + provider))) ? provider : undefined;
    } catch { return undefined; }
  }));
  return matches.filter(Boolean);
}

async function registeredAgents(directory, registrations) {
  const [hooks, journals, webFiles] = await Promise.all([
    installedHooks(directory, registrations),
    readdir(join(directory, "desktop"), { withFileTypes: true }).catch(() => []),
    readdir(registrations, { withFileTypes: true }),
  ]);
  if (journals.some(file => file.isFile() && /^[a-f0-9]{64}\.json$/.test(file.name))) hooks.push("chatgpt-desktop");
  for (const file of webFiles) {
    if (!file.isFile() || !file.name.startsWith("web-") || !instanceId.test(file.name.slice(4))) continue;
    const stamp = await stat(join(registrations, file.name)).catch(() => undefined);
    if (stamp && stamp.mtimeMs > Date.now() - webLease) { hooks.push("chatgpt"); break; }
  }
  return hooks;
}

export async function createWorkBridge(directory, allowedOrigin = defaultOrigin) {
  const origin = normalizeOrigin(allowedOrigin);
  const eventsDirectory = join(directory, "events");
  const registrations = join(directory, "registrations");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await mkdir(eventsDirectory, { recursive: true, mode: 0o700 });
  await mkdir(registrations, { recursive: true, mode: 0o700 });
  // Re-pair on a different web origin. A token from a previous site cannot read
  // the journal after the user changes --origin, even outside a browser.
  const key = createHmac("sha256", await getKey(directory)).update(origin).digest("base64url");
  const bearer = Buffer.from("Bearer " + key);
  let cachedWork;
  let lastChange;
  let cacheExpiresAt = 0;

  async function route(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Vary", "Origin");
    const port = req.socket.localPort;
    if (req.headers.host !== "127.0.0.1:" + port && req.headers.host !== "localhost:" + port) {
      return reply(res, 403, { error: "Local host required" });
    }
    // No query strings, tokens in URLs, or dynamic filesystem paths.
    if (!["/work", "/events", "/chatgpt-registration"].includes(req.url)) return reply(res, 404, { error: "Unknown route" });
    const method = req.url === "/work" ? "GET" : "POST";
    const source = req.headers.origin;
    const extension = source && /^chrome-extension:\/\/[a-p]{32}$/.test(source);
    if (source && source !== origin && !(extension && method === "POST")) {
      return reply(res, 403, { error: "Origin not paired" });
    }
    if (source) res.setHeader("Access-Control-Allow-Origin", source);
    if (req.method === "OPTIONS") {
      if (!source || req.headers["access-control-request-method"] !== method) {
        return reply(res, 403, { error: "Invalid preflight" });
      }
      res.setHeader("Access-Control-Allow-Methods", method);
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      if (req.headers["access-control-request-private-network"] === "true") {
        res.setHeader("Access-Control-Allow-Private-Network", "true");
      }
      res.writeHead(204);
      return res.end();
    }
    if (req.method !== method) {
      res.setHeader("Allow", method + ", OPTIONS");
      return reply(res, 405, { error: "Unsupported method" });
    }
    const supplied = Buffer.from(req.headers.authorization || "");
    if (supplied.length !== bearer.length || !timingSafeEqual(supplied, bearer)) {
      return reply(res, 401, { error: "Pairing key required" });
    }
    if (method === "POST") {
      const data = await readBody(req, res);
      if (!data) return;
      return req.url === "/events" ? receiveEvent(res, eventsDirectory, data) : updateWebRegistration(res, registrations, data);
    }
    // Hooks also append files while the connector is offline; invalidate on directory changes.
    const { mtimeNs } = await stat(eventsDirectory, { bigint: true });
    if (!cachedWork || lastChange !== mtimeNs || Date.now() >= cacheExpiresAt) {
      const next = JSON.stringify(await collectEvents(eventsDirectory));
      cachedWork = next;
      lastChange = mtimeNs;
      cacheExpiresAt = Date.now() + 30000;
    }
    const registered = await registeredAgents(directory, registrations);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end('{"registeredProviders":' + JSON.stringify(registered) + ',"events":' + cachedWork + '}');
  }

  const server = createServer({ headersTimeout: 10000, requestTimeout: 15000, maxHeaderSize: 8192 }, (req, res) => {
    route(req, res).catch(() => {
      if (!res.headersSent && !res.destroyed) reply(res, 500, { error: "Work storage unavailable" });
      else res.destroy();
    });
  });
  server.maxHeadersCount = 40;
  return { server, origin, key };
}

async function main() {
  const args = process.argv.slice(2);
  let origin = defaultOrigin, pairFile;
  while (args.length) {
    const flag = args.shift(), value = args.shift();
    if (!value || value.startsWith("--") || !["--origin", "--pair-file"].includes(flag)) {
      throw new Error("사용법: node moaon-work.mjs [--origin https://모아온주소] [--pair-file 파일경로]");
    }
    if (flag === "--origin") origin = value;
    else pairFile = value;
  }
  const bridge = await createWorkBridge(join(homedir(), ".moaon", "work"), origin);
  bridge.server.once("error", (error) => {
    console.error(error.code === "EADDRINUSE" ? "43123 포트가 이미 사용 중입니다. 실행 중인 Work 연결기를 확인해 주세요." : error.message);
    process.exitCode = 1;
  });
  bridge.server.listen(listenPort, "127.0.0.1", async () => {
    console.log("모아온 Work 연결기 · " + bridge.origin);
    if (pairFile) {
      try {
        await writeFile(pairFile, JSON.stringify({ kind: "moaon-work-pair", origin: bridge.origin, key: bridge.key }), { flag: "wx", mode: 0o600 });
        console.log("Work의 연결 파일 선택에서 지정한 파일을 여세요.");
      } catch {
        console.error("연결 파일을 새로 만들 수 없습니다. 다른 파일 경로를 지정하세요.");
        bridge.server.close(); process.exitCode = 1; return;
      }
    } else console.log("연결 키: " + bridge.key);
    console.log("연결기를 종료하려면 Ctrl+C를 누르세요.");
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
