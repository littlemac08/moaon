import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { once } from "node:events";
import { createWorkBridge } from "../public/work/moaon-work.mjs";

const installer = fileURLToPath(new URL("../public/work/moaon-hooks.mjs", import.meta.url));
const home = await mkdtemp(join(tmpdir(), "moaon hook's space-"));
const config = {
  gemini: join(home, ".gemini", "settings.json"),
  claude: join(home, ".claude", "settings.json"),
  codex: join(home, ".codex", "hooks.json"),
};
const env = { ...process.env, HOME: home, USERPROFILE: home, GEMINI_CLI_HOME: home, CLAUDE_CONFIG_DIR: join(home, ".claude"), CODEX_HOME: join(home, ".codex") };
const exec = promisify(execFile);
const run = (action, provider, ...options) => exec(process.execPath, [installer, action, provider, ...options], { env });
const commands = {};
const previous = { retained: true, hooks: { Stop: [{ hooks: [{ type: "command", command: "retained" }] }] } };
const t = "2026-01-07T10:00:";
const work = join(home, ".moaon", "work");
const bridge = await createWorkBridge(work);
try {
  for (const [provider, path] of Object.entries(config)) {
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, JSON.stringify(previous));
    await run("install", provider);
    const first = await readFile(path, "utf8");
    await run("install", provider);
    assert.equal(await readFile(path, "utf8"), first);
    if (provider === "codex") {
      assert.ok(!JSON.parse(first).hooks.PostModelRequest);
      await run("install", provider, "--tokens");
    }
    commands[provider] = JSON.parse(await readFile(path, "utf8")).hooks;
  }
  bridge.server.listen(0, "127.0.0.1");
  await once(bridge.server, "listening");
  const snapshot = async () => (await fetch("http://127.0.0.1:" + bridge.server.address().port + "/work", {
    headers: { Authorization: "Bearer " + bridge.key },
  })).json();
  assert.deepEqual((await snapshot()).registeredProviders.sort(), ["claude", "codex", "gemini"]);
  assert.deepEqual((await snapshot()).events, []);
  // An older installation has a valid hook command without a registration file.
  process.env.GEMINI_CLI_HOME = home;
  await rm(join(work, "registrations", "hooks-gemini"));
  assert.ok((await snapshot()).registeredProviders.includes("gemini"));
  async function send(provider, event, data = {}) {
    const hook = commands[provider][event].at(-1).hooks.at(-1);
    const child = spawn(hook.command, { shell: true, env, stdio: ["pipe", "pipe", "pipe"] });
    const output = [], errors = [];
    child.stdout.on("data", chunk => output.push(chunk));
    child.stderr.on("data", chunk => errors.push(chunk));
    const exit = new Promise((resolve, reject) => { child.once("exit", resolve); child.once("error", reject); });
    child.stdin.end(JSON.stringify({ session_id: "session", hook_event_name: event, ...data }));
    assert.equal(await exit, 0);
    assert.equal(Buffer.concat(errors).toString(), "");
    assert.deepEqual(JSON.parse(Buffer.concat(output).toString()), {});
  }

  const codex = { turn_id: "a", prompt: "배너 개선\nprivate whole prompt", model: "fixture-model" };
  await Promise.all([send("codex", "UserPromptSubmit", codex), send("codex", "UserPromptSubmit", codex)]);
  await send("codex", "UserPromptSubmit", { ...codex, turn_id: "b", prompt: "동시 작업" });
  const usage = { ...codex, request_id: "req1", response_id: "resp1", token_usage: { total_tokens: 23 } };
  await Promise.all([send("codex", "PostModelRequest", usage), send("codex", "PostModelRequest", usage)]);
  await send("codex", "PostModelRequest", { ...codex, request_id: "req2", token_usage: { total_tokens: 7 } });
  await send("codex", "PostModelRequest", { ...codex, request_id: "req3", token_usage: null });
  await send("codex", "Stop", codex);
  await send("codex", "Interrupt", { turn_id: "b" });
  await send("codex", "Stop", codex);
  await send("claude", "UserPromptSubmit", { prompt: "실패 처리" });
  await send("claude", "StopFailure");
  await send("claude", "UserPromptSubmit", { prompt_id: "c", prompt: "새 작업" });
  await send("claude", "Stop");
  await send("gemini", "BeforeAgent", { timestamp: t + "00Z", prompt: "질문 1" });
  await send("gemini", "AfterAgent", { timestamp: t + "18Z", prompt: "질문 1", prompt_response: "private whole reply" });
  await send("gemini", "BeforeAgent", { timestamp: t + "20Z", prompt: "질문 2" });
  await send("gemini", "BeforeAgent", { timestamp: t + "00Z", prompt: "질문 1" });
  await send("gemini", "AfterAgent", { timestamp: t + "18Z", prompt: "질문 1" });
  await send("gemini", "SessionEnd", { timestamp: t + "35Z" });

  const eventsDir = join(home, ".moaon", "work", "events");
  const files = await readdir(eventsDir);
  const events = await Promise.all(files.map(async file => JSON.parse(await readFile(join(eventsDir, file), "utf8"))));
  assert.equal(events.length, 12);
  assert.ok(!JSON.stringify(events).includes("private whole"));
  const runs = new Map();
  for (const event of events) {
    if (!runs.has(event.runId)) runs.set(event.runId, []);
    runs.get(event.runId).push(event);
  }
  assert.equal(runs.size, 6);
  assert.ok([...runs.values()].every(pair => pair.length === 2 && pair.some(event => event.phase === "start")));
  assert.equal(events.filter(e => e.phase === "failed").length, 1);
  assert.equal(events.filter(e => e.phase === "cancelled").length, 2);
  assert.deepEqual(events.filter(e => e.tokens !== undefined).map(e => e.tokens), [30]);
  assert.equal(events.filter(e => e.durationKnown === false).length, 1);
  const gemini = [...runs.values()].find(pair => pair.some(e => e.title === "질문 1")).sort((a, b) => a.at - b.at);
  assert.equal(gemini[1].at - gemini[0].at, 18000);
  const sessionId = (agent, id) => createHash("sha256").update(agent + ":" + id).digest("hex");
  assert.ok(events.every(e => e.conversationId === sessionId(e.provider, "session")));
  // Simulate upgrading after a legacy hook has already recorded the start.
  await send("claude", "UserPromptSubmit", { session_id: "another-chat", prompt: "첫 요청" });
  const startFile = (await readdir(eventsDir)).find(file => !files.includes(file));
  const startPath = join(eventsDir, startFile);
  const legacy = JSON.parse(await readFile(startPath, "utf8"));
  delete legacy.conversationId;
  await writeFile(startPath, JSON.stringify(legacy));
  await send("claude", "Stop", { session_id: "another-chat" });
  const finalEvents = await Promise.all((await readdir(eventsDir)).map(async file => JSON.parse(await readFile(join(eventsDir, file), "utf8"))));
  const terminal = finalEvents.find(e => e.runId === legacy.runId && e.phase === "complete");
  assert.equal(terminal.conversationId, sessionId("claude", "another-chat"));
  assert.notEqual(terminal.conversationId, sessionId("claude", "session"));
  for (const [provider, path] of Object.entries(config)) {
    await run("uninstall", provider);
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")), previous);
    assert.ok(!(await snapshot()).registeredProviders.includes(provider));
  }
  await writeFile(config.claude, "not JSON");
  await assert.rejects(() => run("install", "claude"));
  assert.equal(await readFile(config.claude, "utf8"), "not JSON");
  console.log("Work hooks verified in isolated agent settings: concurrent and sequential runs, chat identity, legacy starts, replay and removal.");
} finally {
  bridge.server.closeAllConnections();
  if (bridge.server.listening) await new Promise(resolve => bridge.server.close(resolve));
  await rm(home, { recursive: true, force: true });
}
