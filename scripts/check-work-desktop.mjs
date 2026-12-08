import assert from "node:assert/strict";
import { appendFile, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDesktop, openJournal, sync, turnMetadataReader, turnModelReader } from "../public/work/moaon-desktop.mjs";

const directory = await mkdtemp(join(tmpdir(), "moaon-desktop-test-"));
const id = "10000000-0000-7000-8000-100000000000";
const ids = n => "10000000-0000-7000-8000-" + String(n).padStart(12, "0");
const inputDate = new Date(2025, 5, 2, 10, 0, 0);
const start = inputDate.getTime() / 1000;
const turn = (n, changes = {}) => ({
  id: ids(n), startedAt: start, completedAt: start + 3, durationMs: 2724,
  status: "completed", items: [], itemsView: "notLoaded", ...changes,
});
let desktop;
try {
  const journal = await openJournal(directory, id, inputDate);
  async function events() {
    const names = (await readdir(journal.events)).sort();
    return Promise.all(names.map(async name => JSON.parse(await readFile(join(journal.events, name), "utf8"))));
  }
  const lookupLog = join(directory, "item-lookups.log");
  async function itemLookups() {
    try { return (await readFile(lookupLog, "utf8")).trim().split("\n").filter(Boolean); }
    catch (error) { if (error.code === "ENOENT") return []; throw error; }
  }
  const titles = { [ids(1)]: "이번 주 계획 정리", [ids(2)]: "달력 레이아웃 개선" };
  assert.equal(journal.since, new Date(2025, 5, 2).getTime());
  assert.equal((await openJournal(directory, id, new Date(2025, 5, 7))).since, journal.since);
  await assert.rejects(() => openJournal(directory, "../invalid"));
  // Exercise the actual stdio protocol in an isolated child with synthetic metadata.
  const script = `
    const rl=require("node:readline").createInterface({input:process.stdin});
    let initialized=false;
    rl.on("line",line=>{
      const p=JSON.parse(line);
      if(p.method==="initialized"){initialized=true;return}
      let result;
      if(p.method==="initialize")result={};
      else if(initialized&&p.method==="thread/turns/list"&&p.params.threadId===${JSON.stringify(id)}&&p.params.itemsView==="notLoaded"&&p.params.sortDirection==="desc"){
        result=p.params.cursor?{data:[${JSON.stringify(turn(3,{ startedAt: start-86400 }))}],nextCursor:"never"}:{data:[
          ${JSON.stringify(turn(1))},${JSON.stringify(turn(2,{status:"interrupted",completedAt:null,durationMs:null}))}
        ],nextCursor:"page-2"};
      } else if(initialized && p.method==="thread/read") {
        if(p.params.threadId!==${JSON.stringify(id)} || p.params.includeTurns!==false) process.exit(9);
        result={thread:{id:p.params.threadId,name:"모아온 작업 기록",model:"thread-default-not-per-turn",preview:"unrelated preview",turns:[]}};
      } else if(initialized && p.method==="thread/items/list") {
        const {threadId,turnId,limit,sortDirection,deferOutput}=p.params;
        require("node:fs").appendFileSync(${JSON.stringify(lookupLog)},turnId+"\\n");
        if(threadId!==${JSON.stringify(id)} || limit!==1 || sortDirection!=="asc" ||
           !deferOutput?.commandExecution || !deferOutput?.mcpToolCall || p.params.cursor) process.exit(8);
        if(turnId===${JSON.stringify(ids(13))}) {
          console.log(JSON.stringify({id:p.id,error:{code:-32000,message:"Title unavailable"}}));
          return;
        }
        const titles=${JSON.stringify(titles)};
        let entry={turnId,item:{type:"userMessage",content:[{type:"text",text:titles[turnId] || "Title from an unexpected row"}]}};
        if(turnId===${JSON.stringify(ids(11))}) entry.turnId=${JSON.stringify(ids(1))};
        if(turnId===${JSON.stringify(ids(12))}) entry.item={type:"agentMessage",text:"Agent reply"};
        result={data:[entry]};
      } else {process.exit(7)}
      console.log(JSON.stringify({id:p.id,result}));
    });
  `;
  desktop = openDesktop(process.execPath, ["-e", script]);
  await desktop.init();
  assert.deepEqual(await sync(journal, desktop.list), { added: 3, newest: start * 1000 });
  assert.equal((await sync(journal, desktop.list)).added, 0);
  assert.deepEqual(await itemLookups(), [], "Timing-only mode must not read items");
  const replay = async () => ({
    data: [turn(2,{status:"failed",durationMs:null}), turn(4,{status:"inProgress",durationMs:null,completedAt:null}),
      turn(5,{status:"interrupted",durationMs:null}), turn(6,{durationMs:null,completedAt:start-1})],
  });
  const concurrent = await Promise.all([sync(journal, replay), sync(journal, replay)]);
  assert.equal(concurrent[0].added + concurrent[1].added, 5);
  const fsEvents = await events();
  const completed = fsEvents.find(e => e.phase==="complete");
  assert.equal(fsEvents.length, 8);
  assert.ok(fsEvents.every(e => e.provider === "chatgpt-desktop" && !("tokens" in e)));
  assert.match(journal.conversationId, /^[a-f0-9]{64}$/);
  assert.ok(fsEvents.every(e => e.conversationId === journal.conversationId && !("conversationTitle" in e)));
  assert.ok(fsEvents.filter(e=>e.phase==="start").every(e=>/^데스크톱 작업 · \d\d:\d\d$/.test(e.title)));
  assert.equal(completed.at - fsEvents.find(e => e.phase === "start" && e.runId === completed.runId).at, 2724);
  assert.equal(fsEvents.find(e => e.phase==="failed").at, (start+3)*1000);
  assert.equal(fsEvents.find(e => e.phase==="cancelled").at, (start+3)*1000);
  await assert.rejects(()=>sync(journal,async()=>({data:[turn(8,{itemsView:"summary"})]})));
  await assert.rejects(()=>sync(journal,async()=>({data:[turn(9,{items:["forbidden"]})]})));

  // Upgrade existing starts by their original turn ID without adding runs or changing timing.
  const timingOnly = rows => rows.map(({title, ...event}) => event);
  assert.equal((await sync(journal, desktop.list, journal.since, desktop.title)).added, 0);
  const upgraded = await events();
  assert.deepEqual(timingOnly(upgraded), timingOnly(fsEvents));
  assert.equal(upgraded.find(e => e.phase === "start" && e.runId === completed.runId).title, titles[ids(1)]);
  const failed = fsEvents.find(e => e.phase === "failed");
  assert.equal(upgraded.find(e => e.phase === "start" && e.runId === failed.runId).title, titles[ids(2)]);
  assert.deepEqual(await itemLookups(), [ids(1), ids(2)], "Only eligible turns should be opened");
  const reopened = await openJournal(directory, id, inputDate);
  await sync(reopened, desktop.list, reopened.since, desktop.title);
  assert.deepEqual(await itemLookups(), [ids(1), ids(2)], "Saved titles survive restarts and need no further lookups");

  // Wrong-turn, non-user and unavailable first items must leave timing available immediately.
  const unavailable = [11, 12, 13];
  const listUnavailable = async () => ({ data: unavailable.map(n => turn(n)) });
  assert.equal((await sync(journal, listUnavailable, journal.since, desktop.title)).added, 6);
  const knownRunIds = new Set(upgraded.map(e => e.runId));
  const remaining = (await events()).filter(e => !knownRunIds.has(e.runId));
  assert.equal(remaining.length, 6);
  for (const entry of remaining.filter(e => e.phase === "start")) {
    assert.match(entry.title, /^데스크톱 작업 · \d\d:\d\d$/);
    const end = remaining.find(e => e.phase === "complete" && e.runId === entry.runId);
    assert.equal(end.at - entry.at, 2724);
  }
  assert.deepEqual(await itemLookups(), [ids(1), ids(2), ...unavailable.map(ids)]);

  // Simulate historical files, including a saved terminal event which the current RPC
  // no longer supplies. Both phases acquire a chat identity without opening prompts.
  const targets = new Set([completed.runId, failed.runId]);
  const saved = (await events()).filter(e => targets.has(e.runId));
  const beforeLookups = await itemLookups();
  for (const name of await readdir(journal.events)) {
    const path = join(journal.events, name);
    const row = JSON.parse(await readFile(path, "utf8"));
    if (!targets.has(row.runId)) continue;
    delete row.conversationId;
    await writeFile(path, JSON.stringify(row));
  }
  assert.equal((await sync(reopened, desktop.list)).added, 0);
  assert.deepEqual((await events()).filter(e => targets.has(e.runId)), saved);
  const { name } = await desktop.metadata(id, true);
  assert.equal(name, "모아온 작업 기록");
  assert.equal((await sync(reopened, desktop.list, reopened.since, desktop.title, name)).added, 0);
  const getNamed = async () => (await events()).filter(e => targets.has(e.runId));
  assert.deepEqual(await getNamed(), saved.map(e => ({ ...e, conversationTitle: name })));
  await sync(reopened, desktop.list); // Timing-only collector preserves the opted-in name.
  assert.ok((await getNamed()).every(e => e.conversationTitle === name));
  await sync(reopened, desktop.list, reopened.since, desktop.title, "새 채팅 이름");
  assert.ok((await getNamed()).every(e => e.conversationTitle === "새 채팅 이름"));
  await sync(reopened, desktop.list, reopened.since, desktop.title, null);
  assert.deepEqual(await getNamed(), saved);
  assert.deepEqual(await itemLookups(), beforeLookups);
  const secondChat = await openJournal(directory, ids(100), inputDate);
  assert.notEqual(secondChat.conversationId, journal.conversationId);
  await sync(secondChat, async () => ({ data: [turn(1)] }));
  const other = (await events()).filter(e => e.conversationId === secondChat.conversationId);
  assert.equal(other.length, 2);
  assert.notEqual(other[0].runId, completed.runId);
  assert.deepEqual(await getNamed(), saved);
  // Opted-in model metadata comes only from the exact chat's turn_context entries.
  const lookupModels = turnModelReader(id, journal.since);
  const log = join(directory, "rollout-test-" + id + ".jsonl");
  const packet = (type, payload, at = start) => JSON.stringify({timestamp: new Date(at * 1000).toISOString(), ordinal: 0, type, payload}) + "\n";
  const session = packet("session_meta", {note: "metadata".repeat(10000), id});
  const context = (n, model, at) => packet("turn_context", { turn_id: ids(n), model }, at);
  const partial = context(2, "model-B");
  await writeFile(log, session + context(1, "model-A") + context(1, "model-A") + context(4, "older", start - 86400)
    + packet("response_item", {text: context(1, "fake-in-user-input") + "x".repeat(200000)})
    + partial.slice(0, -2));
  assert.deepEqual(await desktop.metadata(id, false), { name: undefined, path: undefined });
  assert.equal(await lookupModels(join(directory, "wrong-file.jsonl")), undefined);
  assert.deepEqual(await lookupModels(log), new Map([[ids(1), "model-A"]]));
  await appendFile(log, partial.slice(-2));
  const index = await lookupModels(log);
  assert.deepEqual(index, new Map([[ids(1),"model-A"], [ids(2),"model-B"]]));
  await sync(reopened, desktop.list, reopened.since, undefined, undefined, index);
  const modeled = await getNamed();
  assert.deepEqual(modeled.map(({model,modelFromTurnContext,...e}) => e), saved);
  assert.ok(modeled.every(e => e.model === (e.runId === completed.runId ? "model-A" : "model-B")));
  // A later conflicting context removes only our own inference and preserves
  // independently recorded model names. Timing-only runs do not query or erase models.
  for (const file of await readdir(journal.events)) {
    const path = join(journal.events, file), row = JSON.parse(await readFile(path, "utf8"));
    if (row.runId !== completed.runId || row.phase === "start") continue;
    row.model = "independently-reported";
    delete row.modelFromTurnContext;
    await writeFile(path, JSON.stringify(row));
  }
  await appendFile(log, context(1,"routed-model") + context(3,"bad\nvalue"));
  const conflict = await lookupModels(log);
  assert.deepEqual(conflict, new Map([[ids(1),null], [ids(2),"model-B"]]));
  await sync(reopened, desktop.list, reopened.since, undefined, undefined, conflict);
  assert.equal((await getNamed()).find(e=>e.runId===completed.runId && e.phase==="start").model, undefined);
  assert.equal((await getNamed()).find(e=>e.runId===completed.runId && e.phase==="complete").model, "independently-reported");
  assert.ok((await getNamed()).filter(e=>e.runId===failed.runId).every(e=>e.model==="model-B"));
  await rename(log, log + ".old");
  await writeFile(log, packet("session_meta", {id:ids(99)}) + context(1, "wrong chat"));
  assert.equal(await lookupModels(log), undefined);
  await writeFile(log, session + context(6, "new-model"));
  assert.deepEqual(await lookupModels(log), new Map([[ids(6), "new-model"]]));
  // A response can appear more than once. Only its explicit turn cumulative total
  // belongs on the request, and only after the app has reported a terminal event.
  const usage = (n, total, changes = {}, at = start) => packet("token_usage_record", {
    thread_id: id, turn_id: ids(n), root_turn_id: ids(n), session_id: id, response_id: "response-" + n + "-" + total,
    usage: { total_tokens: 9 }, turn_token_usage: { total_tokens: total },
    thread_token_usage: { total_tokens: 9000 }, ...changes,
  }, at);
  const totals = turnMetadataReader(id, journal.since, { models: false, tokens: true });
  const readBoth = turnMetadataReader(id, journal.since, { models: true, tokens: true });
  const modelsOnly = turnMetadataReader(id, journal.since, { models: true, tokens: false });
  await rename(log, log + ".models");
  await writeFile(log, session + context(1, "captured-model")
    + usage(1, 40) + usage(1, 100) + usage(1, 100) + usage(2, 0) + usage(4, 90)
    + usage(5, 900, { thread_id: ids(100) }) + usage(5, 900, { turn_id: null })
    + usage(5, -1) + usage(5, 1.5) + usage(5, Number.MAX_SAFE_INTEGER + 1)
    + usage(5, 900, { turn_token_usage: undefined }) + usage(5, 900, {}, start - 86400)
    + packet("event_msg", { type: "token_count", turn_id: ids(5), info: { total_token_usage: { total_tokens: 8000 } } })
    + packet("response_item", { text: usage(5, 3000) }));
  const firstTotals = new Map([[ids(1), 100], [ids(2), 0], [ids(4), 90]]);
  const tokensOnly = await totals(log);
  assert.deepEqual(tokensOnly.tokens, firstTotals);
  assert.ok(!tokensOnly.models?.size);
  assert.ok(!(await modelsOnly(log)).tokens?.size);
  const both = await readBoth(log);
  assert.deepEqual(both.models, new Map([[ids(1), "captured-model"]]));
  assert.deepEqual(both.tokens, firstTotals);
  assert.equal(await totals(join(directory, "unrelated.jsonl")), undefined);

  const existing = await events();
  const listAll = async () => ({ data: [turn(1), ...((await replay()).data)] });
  async function reconcile(tokenIndex) {
    return sync(reopened, listAll, reopened.since, undefined, undefined, undefined, tokenIndex);
  }
  assert.equal((await reconcile(firstTotals)).added, 0);
  const afterTokens = await events();
  assert.equal(afterTokens.length, existing.length);
  for (const [i, entry] of afterTokens.entries()) {
    const before = existing[i];
    for (const key of Object.keys(before)) assert.deepEqual(entry[key], before[key]);
    if (entry.runId === completed.runId && entry.phase === "complete") assert.equal(entry.tokens, 100);
    else if (entry.runId === failed.runId && entry.phase === "failed") assert.equal(entry.tokens, 0);
    else assert.equal(entry.tokens, undefined);
  }
  const last = usage(1, 160);
  await appendFile(log, last.slice(0, -2));
  assert.deepEqual((await totals(log)).tokens, firstTotals);
  await appendFile(log, last.slice(-2) + usage(1, 100));
  const updated = (await totals(log)).tokens;
  assert.equal(updated.get(ids(1)), 160);
  await reconcile(updated);
  await reconcile(updated);
  await reconcile(firstTotals);
  await reconcile(undefined);
  const finalEvents = await events();
  assert.equal(finalEvents.length, existing.length);
  assert.equal(finalEvents.find(e => e.runId === completed.runId && e.phase === "complete").tokens, 160);
  assert.deepEqual(finalEvents.filter(e => e.phase === "start"), existing.filter(e => e.phase === "start"));
  await rename(log, log + ".tokens");
  await writeFile(log, packet("session_meta", {id: ids(99)}) + usage(1, 999));
  assert.equal(await totals(log), undefined);
  console.log("Desktop work metadata passed scoped reads, timing, replay, titles, chat migration, per-turn model and token attribution.");
} finally {
  desktop?.stop();
  await rm(directory, { recursive: true, force: true });
}
