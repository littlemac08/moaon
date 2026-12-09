import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../lib/work-activity.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { agentNames, isWorkEvent, groupWork, workSummary, groupConversations, weeklyWorkUsage, weeklyWorkReport, workdayEstimate, humanWorkdayMs, workRunModels, workDateKey, workDayBounds, workOnDay, parseWorkTaskRoute, peakDayIndices } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
const minute = 60000;
const today = new Date(2026, 11, 8).getTime();
const weekStart = new Date(2026, 11, 2).getTime();
const now = today + 12 * 60 * minute;
const event = (provider, runId, phase, at, tokens) => ({ provider, runId, phase, at, tokens });
const ended = event('gemini', 'same-id', 'complete', today + 10 * minute, 12);
const began = event('gemini', 'same-id', 'start', today - 10 * minute, 99);
const events = [
  ended, began, { ...ended }, { ...began }, // Replayed, out of order.
  event('claude', 'same-id', 'start', today + 5 * minute),
  event('claude', 'same-id', 'cancelled', today + 15 * minute, 30),
  event('codex', 'failure', 'start', today + 8 * minute),
  event('codex', 'failure', 'failed', today + 12 * minute, 0),
  event('chatgpt', 'unpaired-end', 'complete', today + 20 * minute, 4),
  event('chatgpt', 'open', 'start', today + 30 * minute),
  event('gemini', 'week-boundary', 'start', weekStart - 2 * minute),
  event('gemini', 'week-boundary', 'complete', weekStart + 3 * minute, 2),
  event('claude', 'older', 'start', weekStart - 50 * minute),
  event('claude', 'older', 'cancelled', weekStart - 40 * minute, 5),
  event('codex', 'future', 'start', now + minute),
];

const runs = groupWork(events);
assert.equal(runs.length, 8);
assert.deepEqual(groupWork([...events].reverse()), runs);
function expectSummary(period, provider, count, totalMinutes, activeMinutes, tokens) {
  const summary = workSummary(runs, period, provider, now);
  assert.equal(summary.visible.length, count);
  assert.equal(summary.total, totalMinutes * minute, period + ' / ' + provider + ' elapsed');
  assert.equal(summary.active, activeMinutes * minute, period + ' / ' + provider + ' union');
  assert.equal(summary.tokens, tokens);
  return summary;
}

// Today's three measured intervals overlap. The first started yesterday, and
// its completion (including its full reported usage) belongs to today.
const daily = expectSummary('today', 'all', 5, 24, 15, 46);
assert.deepEqual(daily.visible.map(run => run.key), [
  'chatgpt/open', 'chatgpt/unpaired-end', 'claude/same-id', 'codex/failure', 'gemini/same-id',
]);
expectSummary('today', 'gemini', 1, 10, 10, 12);
expectSummary('today', 'claude', 1, 10, 10, 30);
expectSummary('today', 'codex', 1, 4, 4, 0);
expectSummary('today', 'chatgpt', 2, 0, 0, 4);
expectSummary('week', 'all', 6, 37, 28, 48);
expectSummary('all', 'all', 7, 49, 40, 53);

const macStart = event('chatgpt-desktop', 'open', 'start', today + 30 * minute);
const macEnd = event('chatgpt-desktop', 'open', 'complete', today + 32 * minute);
assert.ok(isWorkEvent(macStart) && isWorkEvent(macEnd));
assert.equal(agentNames[macStart.provider], 'ChatGPT 데스크톱');
const mixed = groupWork([...events, macStart, macEnd]);
const mac = workSummary(mixed, 'today', 'chatgpt-desktop', now);
assert.deepEqual([mac.visible.length, mac.total, mac.active, mac.tokens], [1, 2 * minute, 2 * minute, null]);
assert.equal(workSummary(mixed, 'today', 'chatgpt', now).visible.length, 2);

// An interrupted interval or a missing start/end must not grow until "now".
// Time and tokens are independently known: in particular, missing usage is
// distinct from the valid zero-token terminal event above.
const partial = groupWork([
  event('gemini', 'open', 'start', today),
  event('claude', 'missing-start', 'cancelled', today),
  event('chatgpt', 'lost-observation', 'start', today),
  { ...event('chatgpt', 'lost-observation', 'cancelled', today + 90 * minute), durationKnown: false },
]);
for (const list of [[], partial]) {
  const summary = workSummary(list, 'today', 'all', now);
  assert.deepEqual([summary.total, summary.active, summary.tokens], [0, 0, null]);
}
console.log('PASS: Work daily and 7-day boundaries, overlapping and cancelled jobs, incomplete pairs, duplicate deliveries and provider filters.');

const chatEvents = [
  { ...event('chatgpt-desktop', 'p0', 'start', today - 2 * minute), conversationId: 'a', title: '처음 보낸 요청' },
  { ...event('chatgpt-desktop', 'p0', 'complete', today + minute), conversationId: 'a' },
  { ...event('chatgpt-desktop', 'p1', 'start', today + minute), title: '두 번째 요청' },
  { ...event('chatgpt-desktop', 'p1', 'complete', today + 5 * minute), conversationId: 'a' },
  { ...event('chatgpt-desktop', 'p2', 'start', today + 7 * minute), conversationId: 'b', title: '처음 보낸 요청' },
  { ...event('codex', 'q1', 'start', today + 3 * minute), conversationId: 'a', conversationTitle: '개발 대화' },
  event('codex', 'old', 'complete', today + 2 * minute),
];
assert.ok(chatEvents.every(isWorkEvent));
assert.equal(isWorkEvent({ ...chatEvents[0], conversationId: [] }), false);
assert.equal(isWorkEvent({ ...chatEvents[0], conversationTitle: 'x'.repeat(161) }), false);
const chatRuns = groupWork([...chatEvents, chatEvents[1]]);
const chats = groupConversations(chatRuns, 'today', 'all', now);
assert.deepEqual(chats.map(c => [c.key, c.requests.length, c.total]), [
  ['chatgpt-desktop/chat/b', 1, 0], ['chatgpt-desktop/chat/a', 2, 5 * minute],
  ['codex/chat/a', 1, 0], ['codex/unassigned', 1, 0],
]);
assert.equal(chats[0].title, chats[1].title);  // Equal text does not merge two different chats.
assert.deepEqual(chats[1].requests.map(r => r.start.title), ['두 번째 요청', '처음 보낸 요청']);
assert.equal(chats[3].identified, false);
const tokenEvents = chatEvents.map(e => ({ ...e, tokens: e.runId === 'p0' && e.phase === 'complete' ? 45000
  : e.runId === 'p1' && e.phase === 'complete' ? 24001 : e.runId === 'old' ? 0 : undefined }));
const byChat = new Map(groupConversations(groupWork([...tokenEvents, tokenEvents[1]]), 'today', 'all', now)
  .map(chat => [chat.key, chat.tokens]));
assert.equal(byChat.get('chatgpt-desktop/chat/a'), 69001);
assert.equal(byChat.get('chatgpt-desktop/chat/b'), null);
assert.equal(byChat.get('codex/unassigned'), 0);
const named = groupWork(chatEvents.map(e => e.runId === 'p1' && e.phase === 'complete'
  ? { ...e, conversationTitle: '모아온 디자인' } : e));
const desktopChats = groupConversations(named, 'all', 'chatgpt-desktop', now);
assert.equal(desktopChats.length, 2);
assert.equal(desktopChats[1].title, '모아온 디자인');
assert.equal(desktopChats[1].total, 7 * minute);
assert.equal(chats.reduce((sum, chat) => sum + chat.total, 0), workSummary(chatRuns, 'today', 'all', now).total);
console.log('PASS: Chat identity, late association, legacy records, per-chat request order and filtered time totals.');

const weekJobs = groupWork([...events,
  event('gemini', 'unfinished', 'start', today),
  event('gemini', 'unfinished', 'complete', now + minute),
  event('gemini', 'uncertain', 'start', today),
  { ...event('gemini', 'uncertain', 'cancelled', today + 5 * minute), durationKnown: false },
  event('gemini', 'invalid', 'start', today + 5 * minute),
  event('gemini', 'invalid', 'complete', today + minute),
]);
const calendar = weeklyWorkUsage(weekJobs, 'all', now);
assert.deepEqual(calendar.map(d => new Date(d.start).getDay()), [1, 2, 3, 4, 5, 6, 0]);
assert.deepEqual(calendar.map(d => d.total / minute), [10, 24, 0, 0, 0, 0, 0]);
assert.deepEqual(calendar.map(d => d.active / minute), [10, 15, 0, 0, 0, 0, 0]);
assert.deepEqual(calendar.map(d => d.durationPartial), [false, true, false, false, false, false, false]);
assert.deepEqual(weeklyWorkUsage(weekJobs, 'gemini', now).map(d => d.total / minute), [10, 10, 0, 0, 0, 0, 0]);
assert.deepEqual(weeklyWorkUsage(weekJobs, 'gemini', now).map(d => d.active / minute), [10, 10, 0, 0, 0, 0, 0]);
assert.equal(weeklyWorkUsage(weekJobs, 'all', now, -1)[6].end, calendar[0].start);

// A request finishing on Monday at midnight belongs entirely to Sunday.
const monday = new Date(2026, 11, 28).getTime();
const nextSunday = new Date(2027, 0, 3, 12).getTime();
const atWeekBoundary = groupWork([event('codex', 'late-sunday', 'start', monday - 3 * minute),
  event('codex', 'late-sunday', 'complete', monday)]);
assert.equal(weeklyWorkUsage(atWeekBoundary, 'all', nextSunday, -1)[6].total, 3 * minute);
const yearEnd = weeklyWorkUsage(atWeekBoundary, 'all', nextSunday);
assert.deepEqual(yearEnd.map(d => new Date(d.start).getDate()), [28, 29, 30, 31, 1, 2, 3]);
assert.deepEqual(yearEnd.map(d => d.total), [0, 0, 0, 0, 0, 0, 0]);

// Check actual local-midnight lengths across both US daylight-saving transitions.
for (const month of [2, 10]) {
  const sunday = month === 2 ? 8 : 1;
  const start = new Date(2026, month, sunday).getTime();
  const end = new Date(2026, month, sunday + 1).getTime();
  const jobs = groupWork([
    event('codex', 'sunday', 'start', start), event('codex', 'sunday', 'complete', end),
    event('claude', 'overlap', 'start', start + minute), event('claude', 'overlap', 'complete', start + 11 * minute),
  ]);
  assert.deepEqual(weeklyWorkUsage(jobs, 'all', end, -1)[6],
    { start, end, total: end - start + 10 * minute, active: end - start, durationKnown: true, durationPartial: false });
}
console.log('PASS: Monday–Sunday usage, midnight allocation, provider filters, parallel requests and local date boundaries.');

const crossing = groupWork([
  event('codex', 'overnight', 'start', monday - 20 * minute),
  event('codex', 'overnight', 'complete', monday + 10 * minute, 18),
  event('gemini', 'overlap', 'start', monday - 15 * minute),
  event('gemini', 'overlap', 'complete', monday - 5 * minute, 0),
  event('codex', 'unfinished', 'start', monday),
  event('codex', 'unfinished', 'complete', nextSunday + minute, 999),
  event('gemini', 'unpaired', 'cancelled', monday),
]);
for (const [offset, provider, total, active, requests, tokens] of [
  [-1, 'all', 30, 20, 2, 0], [0, 'all', 10, 10, 3, 18],
  [-1, 'codex', 20, 20, 1, null], [0, 'gemini', 0, 0, 1, null],
  [0, 'claude', 0, 0, 0, null],
]) {
  const week = weeklyWorkReport(crossing, provider, nextSunday, offset);
  assert.deepEqual([week.total / minute, week.active / minute, week.requests, week.tokens], [total, active, requests, tokens]);
  assert.equal(week.total, week.days.reduce((sum, day) => sum + day.total, 0));
  assert.equal(week.active, week.days.reduce((sum, day) => sum + day.active, 0));
}
console.log('PASS: Selected calendar week clips cumulative and active times and assigns reported tokens to the completion week.');

// A real zero-duration completion is measurable. A received request with a
// missing endpoint is still meaningful activity but cannot establish a time.
const zero = groupWork([event('gemini', 'instant', 'start', today), event('gemini', 'instant', 'complete', today)]);
for (const [jobs, requests, measured, known, dayPartial] of [
  [[], 0, 0, true, false], [partial, 3, 0, false, false],
  [zero, 1, 1, true, false], [[...partial, ...zero], 4, 1, true, true],
]) {
  const report = weeklyWorkReport(jobs, 'all', now);
  assert.deepEqual([report.requests, report.measuredRequests, report.durationKnown, report.active], [requests, measured, known, 0]);
  assert.equal(report.days[1].durationKnown, known);
  assert.equal(report.days[1].durationPartial, dayPartial);
  assert.equal(report.days[0].durationKnown, true);
}
assert.equal(weeklyWorkReport(atWeekBoundary, 'all', nextSunday).measuredRequests, 1);
console.log('PASS: AI work coverage distinguishes missing durations, known zero and empty weeks.');

const sundayBounds = workDayBounds("2026-12-27");
const mondayBounds = workDayBounds("2026-12-28");
assert.equal(workDateKey(monday), "2026-12-28");
assert.equal(sundayBounds.end, mondayBounds.start);
assert.equal(workDayBounds("2026-02-31"), undefined);
assert.deepEqual(parseWorkTaskRoute("#work/tasks/2026-12-27/chat/codex%2Fchat%2Fa%23b"),
  { taskDay: "2026-12-27", chatKey: "codex/chat/a#b" });
assert.deepEqual(parseWorkTaskRoute("#work/tasks/2026-02-31"), { chatKey: "" });
assert.deepEqual(peakDayIndices([0, 4, 3, 4, 0]), [1, 3]);
assert.deepEqual(peakDayIndices([0, 0]), []);
for (const [day, provider, total, tokens, requests] of [
  [sundayBounds, "codex", 20, null, 1], [sundayBounds, "all", 30, 0, 2],
  [mondayBounds, "codex", 10, 18, 2], [mondayBounds, "all", 10, 18, 3],
]) {
  const list = groupConversations(crossing, day, provider, nextSunday);
  assert.equal(list.reduce((sum, chat) => sum + chat.total, 0), total * minute);
  assert.equal(list.reduce((sum, chat) => chat.tokens === null ? sum : (sum ?? 0) + chat.tokens, null), tokens);
  assert.equal(list.flatMap(chat => chat.requests).length, requests);
}
const span = workOnDay(atWeekBoundary[0], mondayBounds, nextSunday);
assert.equal(span.visible, true);
assert.equal(span.elapsed, 0);
const summerDay = workDayBounds("2026-03-08");
assert.equal(summerDay.end, workDayBounds("2026-03-09").start);
console.log('PASS: Calendar day routes, peak ties, conversation totals and midnight token allocation.');

assert.deepEqual(workdayEstimate(0), { humanMs: 0, percent: 0, fill: 0 });
assert.deepEqual(workdayEstimate(humanWorkdayMs / 11), { humanMs: 8 * 60 * minute, percent: 100, fill: 100 });
assert.deepEqual(workdayEstimate(60 * minute, 2), { humanMs: 120 * minute, percent: 25, fill: 25 });
assert.deepEqual(workdayEstimate(2 * humanWorkdayMs, 1), { humanMs: 2 * humanWorkdayMs, percent: 200, fill: 100 });
assert.ok(workdayEstimate(1000).percent > 0 && workdayEstimate(1000).percent < 1);
console.log('PASS: Eight-hour workday conversion, custom scenario, small usage and over-target fill.');

const modelRuns = groupWork(chatEvents.map(e => ({ ...e,
  model: e.runId === 'p1' ? (e.phase === 'start' ? 'model-a' : 'model-b') : e.runId === 'p0' ? 'model-a' : undefined })));
assert.deepEqual(workRunModels(modelRuns.find(r => r.start?.runId === 'p1')), ['model-a', 'model-b']);
assert.deepEqual(workRunModels(modelRuns.find(r => r.end?.runId === 'p0')), ['model-a']);
const modelChats = groupConversations(modelRuns, 'all', 'chatgpt-desktop', now);
assert.deepEqual(modelChats.map(c => c.models), [[], ['model-a', 'model-b']]);
