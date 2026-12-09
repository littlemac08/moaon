import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

async function transpile(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}
const asModule = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const workModule = asModule(await transpile("../lib/work-activity.ts"));
const homeModule = (await transpile("../app/components/home-briefing.ts"))
  .replace("../../lib/work-activity", workModule)
  .replace("../../lib/weekly.mjs", new URL("../lib/weekly.mjs", import.meta.url).href);
const { dailyGhostProgress, dayBalance, homeBriefing, questionTopic, unpairedLifeMood, weeklyDockBalance, weeklyWorkStatus } = await import(asModule(homeModule));
const conversationModule = (await transpile("../app/components/yuri-conversation.ts")).replace("./home-briefing", asModule(homeModule));
const { getYuriReply } = await import(asModule(conversationModule));

const hour = 3_600_000;
const todayKey = "2026-12-09";
const routine = { weekSeconds: 3600, weekSessions: 1, days: [0, 3600, 0, 0, 0, 0, 0], timerState: null };
const noLife = { ...routine, weekSeconds: 0, weekSessions: 0, days: Array(7).fill(0) };
const work = { state: "online", hasData: true, activeMs: 2 * hour, totalMs: 4 * hour, requests: 2,
  measuredRequests: 2, durationKnown: true, synced: new Date("2026-12-09T12:00:00").getTime(), tokens: 12,
  days: [0, 0, 4 * hour, 0, 0, 0, 0], activeDays: [0, 0, 2 * hour, 0, 0, 0, 0], daysWithUnknownDuration: Array(7).fill(false) };
const noWork = { ...work, activeMs: 0, totalMs: 0, requests: 0, measuredRequests: 0, days: Array(7).fill(0), activeDays: Array(7).fill(0) };
for (const [life, work, status] of [
  [60, 40, "balanced"], [40, 60, "balanced"], [50, 50, "balanced"], [39, 61, "work"], [61, 39, "life"],
  [3_000, 85 * 60_000, "work"], [85 * 60_000, 3_000, "life"],
  [1, 0, "life"], [0, 1, "work"], [0, 0, "empty"], [null, 1, "unknown"], [1, null, "unknown"],
]) assert.equal(dayBalance(life, work, false), status);
assert.equal(dayBalance(0, 50, true), "unknown");
assert.equal(dayBalance(50, 0, true), "unknown");
assert.equal(dayBalance(50, 50, true), "unknown");

assert.equal(dailyGhostProgress("work", 0.07, 196), 100);
assert.equal(dailyGhostProgress("life", 0.07, null), 0.07);
assert.equal(dailyGhostProgress("balanced", 20, 196), 60);
assert.equal(dailyGhostProgress("balanced", 0, 0), 0);
assert.equal(dailyGhostProgress("balanced", null, 30), null);
assert.equal(dailyGhostProgress("work", 50, null), null);
assert.equal(dailyGhostProgress("empty", null, null), 0);
assert.equal(dailyGhostProgress("unknown", 100, 100), null);

// Weekly characters reflect the dominant share beyond the inclusive 40–60% band.
for (const [lifeMs, activeMs, expected] of [
  [4 * hour, 6 * hour, "balanced"], [6 * hour, 4 * hour, "balanced"], [2 * hour, 2 * hour, "balanced"],
  [4 * hour - 1, 6 * hour, "work"], [6 * hour, 4 * hour - 1, "life"],
  [0, hour, "work"], [hour, 0, "life"], [0, 0, "empty"],
]) assert.equal(weeklyDockBalance(lifeMs, { ...work, activeMs }, todayKey), expected);
assert.equal(weeklyDockBalance(2 * hour, work, todayKey), "balanced"); // Overlapping requests add up to 4h but occupy only 2h.
assert.equal(weeklyDockBalance(hour, { ...noWork, state: "offline" }, todayKey), "life");
assert.equal(weeklyDockBalance(null, work, todayKey), "unknown");
for (const missing of [
  { state: "unpaired" }, { state: "loading", hasData: false }, { hasData: false },
  { durationKnown: false }, { measuredRequests: 1 }, { state: "offline", synced: new Date("2026-12-08T23:59:00").getTime() },
  { synced: new Date("2026-12-06T12:00:00").getTime() },
]) assert.equal(weeklyDockBalance(hour, { ...work, ...missing }, todayKey), "unknown");

const data = { ready: true, routineError: false, todayKey, routine, work };
const reflect = changes => homeBriefing("overview", { ...data, ...changes });

// A signed-in phone can read server records even without a local agent bridge.
const accountWork = { ...work, state: "saved" };
assert.equal(weeklyWorkStatus(accountWork, todayKey).activeMs, 2 * hour);
assert.equal(weeklyDockBalance(2 * hour, accountWork, todayKey), "balanced");
assert.match(homeBriefing("workTime", { ...data, work: accountWork }).title, /2시간/);

// A phone with two saved Life sessions can show its character without estimating desktop Work.
const unpaired = { ...noWork, state: "unpaired", hasData: false, synced: 0 };
assert.deepEqual([7000, 0, 4000, 11000, null].map(ms => unpairedLifeMood(ms, unpaired.state)),
  ["life", "empty", "life", "life", null]);
for (const state of ["loading", "online", "offline"]) assert.equal(unpairedLifeMood(11000, state), null);
assert.equal(weeklyDockBalance(11000, unpaired, todayKey), "unknown");
assert.equal(weeklyWorkStatus(unpaired, todayKey).activeMs, null);
const phoneCard = reflect({ work: unpaired, routine: { ...routine, weekSeconds: 11, weekSessions: 2,
  days: [7, 0, 4, 0, 0, 0, 0], highlight: { name: "가볍게 움직이기", seconds: 11 } } });
assert.match(phoneCard.title, /2일/);
assert.match(phoneCard.body, /가볍게 움직이기.*11초/);
assert.doesNotMatch(phoneCard.body, /AI를 연결|고르게|일한 시간보다/);

assert.match(reflect({}).title, /일한 시간이 더 길/);
assert.match(reflect({ routine: { ...routine, weekSeconds: 3 * 3600 } }).title, /나를 위한 시간이 더 길/);
assert.match(reflect({ routine: { ...routine, weekSeconds: 2 * 3600 } }).title, /같았/);
assert.match(reflect({ routine: noLife }).title, /일한 시간만 기록/);
assert.match(reflect({ routine: { ...noLife, timerState: "running" } }).body, /저장하면/);
assert.match(reflect({ work: noWork }).body, /AI 작업 기록은 아직 없/);
assert.match(reflect({ routine: noLife, work: noWork }).title, /기록된 시간이 없/);
assert.match(reflect({ routineError: true }).title, /확인할 수 없/);
assert.match(reflect({ ready: false }).title, /불러오고/);

for (const state of ["loading", "offline", "unpaired"]) {
  assert.equal(weeklyWorkStatus({ ...noWork, state, hasData: false }, todayKey).activeMs, null);
}
const stale = { ...work, state: "offline" };
assert.equal(weeklyWorkStatus(stale, todayKey).activeMs, 2 * hour);
assert.match(reflect({ work: stale }).body, /동기화/);
assert.equal(weeklyWorkStatus({ ...stale, synced: new Date("2026-12-06T23:59:59").getTime() }, todayKey).activeMs, null);
const older = { ...stale, synced: new Date("2026-12-08T17:00:00").getTime(),
  activeDays: [hour, 0, 0, 0, 0, 0, 0], daysWithUnknownDuration: [false, true, false, false, false, false, false] };
assert.match(homeBriefing("todayWork", { ...data, work: older }).title, /동기화 대기/);
const peak = homeBriefing("workTimePeak", { ...data, work: older });
assert.match(peak.body, /월요일/);
assert.deepEqual(peak.days.map(d => d.detail), ["1시간", "시간 미확인", "동기화 대기", "집계 전", "집계 전", "집계 전", "집계 전"]);
assert.match(reflect({ routine: { ...routine, highlight: {name: "독서", seconds: 2700} } }).body, /독서.*45분/);
const unknown = { ...noWork, requests: 2, durationKnown: false };
assert.equal(weeklyWorkStatus(unknown, todayKey).activeMs, null);
assert.match(reflect({ work: unknown }).body, /2건.*소요 시간/);
assert.match(reflect({ work: { ...work, measuredRequests: 1 } }).body, /2건 중.*1건/);
assert.equal(weeklyWorkStatus(noWork, todayKey).activeMs, 0);
assert.match(homeBriefing("workTime", data).title, /2시간/);
assert.match(homeBriefing("work", data).title, /4시간/);
assert.match(homeBriefing("todayWork", { ...data, work: { ...work, daysWithUnknownDuration: [false, false, true, false, false, false, false] } }).title, /시간 미확인/);

for (const [input, topic] of [
  ["이번 주에 일만 했나?", "overview"], ["일과 나의 시간 비교", "overview"],
  ["나를 위해 쓴 시간은?", "lifeTime"], ["이번 주 일한 시간은?", "workTime"],
  ["내 루틴 목표 얼마나 남았어?", "routine"], ["AI 요청별 누적 시간은?", "work"],
  ["오늘 얼마나 일했어?", "todayWork"], ["오늘 나를 위해 쓴 시간은?", "todayLife"],
  ["가장 오래 일한 날은?", "workTimePeak"], ["이번 주 AI를 가장 많이 쓴 날은?", "workPeak"],
  ["지난주에 일만 했나?", "help"],
]) assert.equal(questionTopic(input), topic, input);
console.log("PASS: weekly Life/Work reflection, data availability, overlap-excluded time and Korean questions.");

const chatData = { ...data, routine: { ...routine, todaySeconds: 900 } };
const ask = (input, previous = null, changes = {}) => getYuriReply(input, previous, { ...chatData, ...changes });
const balanceReply = ask("이번 주 균형은 어때?");
assert.equal(balanceReply.topic, "balance");
assert.match(balanceReply.card.body, /1시간.*AI.*2시간/);
assert.match(balanceReply.card.body, /5분/);
assert.equal(balanceReply.card.actions[0].id, "#life");
assert.match(ask("왜?", balanceReply.topic).card.body, /40~60%/);
assert.equal(ask("나를 위해서만 시간을 썼나?", null).topic, "balance");
assert.match(ask("어떻게 균형 맞출까?", null, { work: noWork }).card.body, /루틴/);
assert.match(ask("밸런스", null, { work: { ...work, measuredRequests: 1 } }).card.body, /2건 중.*1건/);
assert.doesNotMatch(ask("밸런스", null, { work: older }).card.title, /기울|고르게|더 길/);
assert.match(ask("밸런스", null, { work: { ...work, state: "unpaired", hasData: false } }).card.body, /AI를 연결/);
assert.match(ask("오늘은?", balanceReply.topic).card.body, /15분.*2시간/);
assert.doesNotMatch(ask("오늘은?", "balance", { work: older }).card.body, /AI의 오늘 작업 시간은/);
for (const [input, previous, topic] of [
  ["그럼 오늘은?", "workTime", "todayWork"], ["그럼 나를 위해서는?", "todayWork", "todayLife"],
  ["일은?", "todayLife", "todayWork"], ["이번 주는?", "todayLife", "lifeTime"],
  ["가장 오래한 날은?", "lifeTime", "routinePeak"], ["언제?", "workTime", "workTimePeak"],
  ["오늘은?", null, "todayOverview"], ["일은?", "balance", "workTime"],
  ["이번 주 일한 시간은?", "todayLife", "workTime"], ["그럼 어제는?", "workTime", "help"],
  ["이번 주 일 몇 시간 했어?", null, "workTime"], ["고마워", "todayLife", "todayLife"],
  ["지난 주에는 균형이 어땠어?", "balance", "help"], ["오늘의 날씨는?", "todayWork", "help"],
  ["오늘은?", "tokens", "help"], ["오늘 두 영역의 균형은?", "tokens", "todayOverview"],
]) assert.equal(ask(input, previous).topic, topic, input);
console.log("PASS: Yuri conversation follow-ups, period changes, balance coaching and unavailable records.");
