import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../lib/moment-parts.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2019 },
}).outputText;
const { arrangeMomentParts, addMomentSources } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const clip = (id, routineId, duration) => ({ id, routineId, duration, start: 0, end: duration });
const ticks = clip => Math.round(10 * clip.end) - Math.round(10 * clip.start);
const sum = clips => clips.reduce((total, clip) => total + ticks(clip), 0);

assert.deepEqual(arrangeMomentParts([], ['unused']), []);
const single = clip('z', 'reading', 0.1);
assert.deepEqual(arrangeMomentParts([single], []), [single]);
assert.deepEqual(arrangeMomentParts([clip('long', 'reading', 20)], []), [{ id: 'long', routineId: 'reading', duration: 20, start: 7, end: 13 }]);

// Unattached routines have no effect. Unlisted routines stay in first-seen order, including null.
const mixed = [clip('a', null, 1.29), clip('b', 'rest', 2), clip('c', 'walk', 3), clip('d', 'rest', 1), clip('e', 'other', 2)];
const copy = structuredClone(mixed);
const ordered = arrangeMomentParts(mixed, ['walk', 'absent', 'rest', 'walk']);
assert.deepEqual(ordered.map(c => c.id), ['c', 'b', 'd', 'a', 'e']);
assert.deepEqual(mixed, copy);
assert.equal(sum(ordered), 92);

// 4:6:2 sources share 60 seconds at the PART level, leaving 12s to the shortest part
// and 24s each to the others. Inner rounding differs by no more than one tick.
const crowded = ['read', 'move', 'rest'].flatMap((routine, i) =>
  Array.from({ length: [4, 6, 2][i] }, (_, j) => clip(`${routine}${j}`, routine, 20)));
const planned = arrangeMomentParts(crowded, ['read', 'move', 'rest']);
assert.equal(sum(planned), 600);
for (const [routine, expectedTicks] of [['read', 240], ['move', 240], ['rest', 120]]) {
  const group = planned.filter(c => c.routineId === routine);
  assert.equal(sum(group), expectedTicks);
  const durations = group.map(ticks);
  assert.ok(Math.max(...durations) - Math.min(...durations) <= 1);
}
assert.deepEqual(arrangeMomentParts(planned, ['read', 'move', 'rest']), planned);
const uneven = arrangeMomentParts([clip('short', 'read', 0.19), ...crowded.slice(1)], ['read', 'move', 'rest']);
assert.equal(sum(uneven), 600);
assert.equal(uneven[0].start, 0);
assert.equal(uneven[0].end, 0.1);
assert.ok(uneven.every(c => c.start >= 0 && c.end <= c.duration && ticks(c) >= 1 && ticks(c) <= 60));
assert.throws(() => arrangeMomentParts([clip('broken', null, NaN)], []), RangeError);
console.log('PASS: part order, short sources, evenly shared part and clip budgets, centered trims, and 60s limit.');

const edited = [
  { ...clip('walk1', 'move', 5), start: 1, end: 3 },
  { ...clip('turn', 'read', 8), start: 2, end: 3 },
  { ...clip('walk2', 'move', 6), start: 3, end: 5 },
];
const additions = [clip('shelf', 'read', 8), clip('run', 'move', 7), clip('rest', null, 3), clip('mark', 'read', 2)];
const beforeAdd = structuredClone([edited, additions]);
const extended = addMomentSources(edited, additions);
assert.deepEqual(extended.map(c => c.id), ['walk1', 'turn', 'shelf', 'mark', 'walk2', 'run', 'rest']);
assert.deepEqual([edited, additions], beforeAdd);
assert.deepEqual(extended.filter(c => edited.includes(c)), edited);
assert.deepEqual(extended.slice(1, 4).map(c => [c.start, c.end]), [[2, 3], [1, 7], [0, 2]]);

const nearlyFull = [{ ...clip('long', 'read', 65), start: 3, end: 62.15 }];
const twoNew = [clip('a', 'read', 8), clip('b', 'rest', 8)];
assert.deepEqual(addMomentSources(nearlyFull, twoNew).slice(1).map(ticks), [4, 4]);
for (const existing of [
  [clip('full', 'read', 60)],
  [clip('short-on-space', 'read', 59.9)],
  [{ ...clip('invalid-range', 'read', 5), start: 3, end: 2 }],
]) {
  const result = addMomentSources(existing, twoNew);
  assert.equal(result[0], existing[0]);
  assert.deepEqual(result.slice(1).map(ticks), [60, 60]);
}
assert.throws(() => addMomentSources(planned, [single]), RangeError);
console.log('PASS: attached sources preserve manual cuts and sequence, use remaining time, and handle full edits.');

const { planMomentTimeline, coverFrameAt, locateMomentTime } = await import('../lib/moment-timeline.mjs');
const named = (start, end, routineId = 'reading') => ({ start, end, routineId, routineName: routineId });
const sequence = planMomentTimeline([named(1, 6), named(1, 7), named(2, 6)]);
assert.equal(sequence.total, 15);
assert.deepEqual(sequence.cuts.map(({ start, end, intro, outro }) => [start, end, intro, outro]), [[0, 5, 3, 0], [5, 11, 0, 0], [11, 15, 0, 2]]);
assert.equal(coverFrameAt(sequence.cuts[0], 3), null);
assert.equal(coverFrameAt(sequence.cuts[2], 1.9), null);
assert.equal(coverFrameAt(sequence.cuts[2], 2).kind, 'outro');
assert.equal(coverFrameAt(sequence.cuts[2], 4), null);
const short = planMomentTimeline([named(0, .1)]).cuts[0];
assert.deepEqual([short.intro, short.outro], [.06, .04]);
assert.equal(coverFrameAt(short, .059).kind, 'intro');
assert.equal(coverFrameAt(short, .06).kind, 'outro');
assert.deepEqual(planMomentTimeline([]), { total: 0, cuts: [] });
const chapter = planMomentTimeline([named(0, 3), named(0, 1), named(0, 2), named(0, 1, 'walk')]).cuts;
assert.deepEqual(chapter.map(c => [c.chapterName, c.chapterStart, c.chapterEnd]), [['', 0, 0], ['reading', 0, 1], ['reading', 0, .5], ['walk', 0, 1]]);
console.log('PASS: continuous cover and chapter timing for trimmed, short, single and adjacent cuts.');

const reordered = [named(3.5, 5), named(10, 12), named(1, 1.25)];
const seekTimeline = planMomentTimeline(reordered);
for (const [target, index, sourceTime] of [
  [3.6, 2, 1.1], [1.5, 1, 10], [1.49, 0, 4.99], [3.5, 2, 1], [0, 0, 3.5],
]) {
  const seek = locateMomentTime(seekTimeline, target);
  assert.equal(seek.time, target);
  assert.equal(seek.index, index);
  assert.ok(Math.abs(reordered[index].start + seek.localTime - sourceTime) < 1e-9);
}

const zeroAndShort = planMomentTimeline([named(1, 1), named(2, 2.1), named(3, 3), named(4, 4.1), named(5, 5)]);
assert.deepEqual(locateMomentTime(zeroAndShort, -2), { index: 1, time: 0, localTime: 0 });
assert.deepEqual(locateMomentTime(zeroAndShort, .3 - .2), { index: 3, time: .1, localTime: 0 });
const almostEnd = locateMomentTime(zeroAndShort, .1999999);
assert.equal(almostEnd.index, 3);
assert.ok(Math.abs(almostEnd.localTime - .0999999) < 1e-10);
const end = { index: 3, time: .2, localTime: .1 - 1 / 30 };
assert.deepEqual(locateMomentTime(zeroAndShort, .2), end);
assert.deepEqual(locateMomentTime(zeroAndShort, 99), end);
assert.deepEqual(locateMomentTime(planMomentTimeline([named(7, 7.1)]), .1), { ...end, index: 0, time: .1 });
for (const cuts of [[], [named(8, 8)]]) {
  assert.deepEqual(locateMomentTime(planMomentTimeline(cuts), 1), { index: -1, time: 0, localTime: 0 });
}
console.log('PASS: seeking in output time across reordered trims, cut boundaries, zero-length cuts and the final frame.');
