/** Deterministic orchestration tests; no browser, server, upload, or real encoding.
 * Run: node scripts/check-browser-export.mjs
 * Real codec compatibility, rendered pixels and output timing still need browser QA.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import { momentThemes } from '../lib/moment-design.mjs';
import { coverSvgAt, planMomentTimeline } from '../lib/moment-timeline.mjs';
import { cutTransitions } from '../lib/cut-transitions.mjs';
import { chapterOverlay } from '../lib/moment-chapter.mjs';

const source = await readFile(new URL('../lib/browser-export.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const corePaths = ['aa', 'ab', 'ac', 'ad'].map(s => `/ffmpeg/core.wasm.part-${s}`).concat('/ffmpeg/core.js');
const clip = (start, end) => ({ start, end, file: new File(['local-video'], 'clip.mp4', { type: 'video/mp4' }) });
const option = (args, key) => args[args.indexOf(key) + 1];

function harness(failure = '') {
  const state = { commands: [], writes: new Map(), deleted: [], urls: new Set(), requests: [], listeners: new Set(), terminated: 0, frames: 0 };
  class FFmpeg {
    async load(options) {
      assert.ok(state.urls.has(options.coreURL));
      assert.ok(state.urls.has(options.wasmURL));
      if (failure === 'load') throw new Error('load failed');
    }
    async writeFile(name, bytes) { state.writes.set(name, bytes); }
    async deleteFile(name) { state.deleted.push(name); }
    on(event, listener) { assert.equal(event, 'log'); state.listeners.add(listener); }
    off(event, listener) { assert.equal(event, 'log'); state.listeners.delete(listener); }
    async exec(args) {
      state.commands.push(Array.from(args));
      if (args.length === 2 && args[0] === '-i') {
        // FFmpeg probe returns nonzero without an output; this must not fail export.
        if (args[1] === 'input-0') for (const listener of state.listeners) listener({ message: 'Stream #0:1: Audio: aac' });
        return 1;
      }
      return failure === 'encode' ? 1 : 0;
    }
    async readFile(name) {
      assert.equal(name, 'result.mp4');
      return failure === 'read' ? 'unexpected string' : new Uint8Array([0, 0, 0, 24]);
    }
    terminate() { state.terminated++; }
  }
  let serial = 0;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    exports: module.exports, module, Blob, File, Uint8Array, TextEncoder,
    require(name) {
      if (name === '@ffmpeg/ffmpeg') return { FFmpeg };
      if (name === './moment-design.mjs') return { momentThemes };
      if (name === './moment-timeline.mjs') return { coverSvgAt, planMomentTimeline };
      if (name === './moment-chapter.mjs') return { chapterOverlay };
      if (name === './cut-transitions.mjs') return { cutTransitions };
      throw new Error(`Unexpected dependency: ${name}`);
    },
    async fetch(path, init) {
      // Any media upload, remote request or API call fails immediately.
      assert.ok(corePaths.includes(path), `Unexpected network request: ${path}`);
      assert.ok(!init?.body, 'The browser exporter must never upload a body');
      assert.ok(!init?.method || init.method === 'GET');
      state.requests.push(path);
      return { ok: failure !== 'fetch', arrayBuffer: async () => new ArrayBuffer(1), text: async () => '/* core */' };
    },
    URL: {
      createObjectURL() { const url = `blob:test-${serial++}`; state.urls.add(url); return url; },
      revokeObjectURL(url) { assert.ok(state.urls.delete(url), `Missing or duplicate URL cleanup: ${url}`); },
    },
    Image: class {
      set src(url) {
        assert.ok(state.urls.has(url));
        if (failure === 'image') this.onerror(); else this.onload();
      }
    },
    document: {
      createElement(kind) {
        assert.equal(kind, 'canvas');
        return {
          getContext: () => failure === 'canvas' ? null : {
            clearRect() {}, drawImage() { state.frames++; },
          },
          toBlob(callback, type) { assert.equal(type, 'image/png'); callback(failure === 'png' ? null : new Blob(['png'])); },
        };
      },
    },
  }, { filename: 'browser-export.test.cjs' });
  return { state, renderVideo: module.exports.renderVideo };
}

const { state, renderVideo } = harness();
// At the limit every output second belongs to one of the two selected source ranges.
const result = await renderVideo([clip(2, 32), clip(4, 34)], { theme: 'night' });
assert.equal(result.type, 'video/mp4');
assert.equal(result.size, 4);
assert.deepEqual(state.requests.slice().sort(), corePaths.slice().sort());
const cuts = state.commands.filter(args => /^cut-\d+\.mp4$/.test(args.at(-1)));
assert.equal(cuts.length, 2);
for (const [i, args] of cuts.entries()) {
  assert.equal(option(args, '-ss'), String([2, 4][i]));
  assert.equal(option(args, '-t'), '30');
  assert.equal(option(args, '-c:v'), 'libx264');
  assert.equal(option(args, '-pix_fmt'), 'yuv420p');
  assert.equal(option(args, '-c:a'), 'aac');
  assert.equal(option(args, '-ar'), '44100');
  assert.equal(option(args, '-ac'), '2');
  assert.match(option(args, '-af'), i === 0 ? /afade=t=out/ : /afade=t=in/);
  assert.match(option(args, '-filter_complex'), i === 0 ? /fade=t=out/ : /fade=t=in/);
  assert.match(option(args, '-filter_complex'), /scale=720:1280.*setsar=1,fps=30/);
  const maps = args.flatMap((arg, index) => arg === '-map' ? [args[index + 1]] : []);
  assert.deepEqual(maps, ['[layer1]', i === 0 ? '0:a:0' : '1:a:0']);
  assert.equal(args.includes('anullsrc=channel_layout=stereo:sample_rate=44100'), i === 1);
}
for (const [i, kind, seconds] of [[0, 'intro', 3], [1, 'outro', 2]]) {
  const args = cuts[i];
  assert.ok(args.includes(`${kind}-%03d.png`));
  assert.equal(option(args, '-framerate'), '15');
  assert.equal([...state.writes.keys()].filter(name => name.startsWith(`${kind}-`)).length, seconds * 15);
  assert.equal(state.deleted.filter(name => name.startsWith(`${kind}-`)).length, seconds * 15);
}
assert.match(option(cuts[1], '-filter_complex'), /setpts=PTS-STARTPTS\+28\/TB/);
assert.match(option(cuts[1], '-filter_complex'), /gte\(t,28\)\*lt\(t,30\)/);
assert.equal(state.commands.filter(args => args.includes('-ss')).length, 2, 'each source trim is encoded once');
assert.ok(!state.commands.some(args => args.includes('-stream_loop')));
assert.equal(state.frames, 75);
assert.equal(new TextDecoder().decode(state.writes.get('list.txt')), "file 'cut-0.mp4'\nfile 'cut-1.mp4'");
const concat = state.commands.at(-1);
assert.equal(option(concat, '-t'), '60');
assert.equal(option(concat, '-c'), 'copy');
assert.equal(option(concat, '-movflags'), '+faststart');
assert.ok(state.deleted.includes('input-0') && state.deleted.includes('input-1'));
assert.equal(state.listeners.size, 0);
assert.equal(state.urls.size, 0);
assert.equal(state.terminated, 1);

{
  const { state, renderVideo } = harness();
  await renderVideo([clip(0, 1)], { theme: 'sage', muteAudio: true });
  const cut = state.commands.find(args => args.at(-1) === 'cut-0.mp4');
  assert.match(option(cut, '-af'), /(?:^|,)volume=0(?:,|$)/);
}
{
  const high = harness();
  await high.renderVideo([clip(0, 1)], { theme: 'sage', resolution: '1080' });
  const cut = high.state.commands.find(args => args.at(-1) === 'cut-0.mp4');
  assert.match(option(cut, '-filter_complex'), /scale=1080:1920.*flags=lanczos/);
  assert.equal(option(cut, '-crf'), '20');
  assert.equal(option(cut, '-b:a'), '192k');
}
{
  const chapters = harness();
  const body = [
    { ...clip(0, 6), routineId: 'read', routineName: '책 & <음악>' },
    { ...clip(0, 2), routineId: 'read', routineName: '책 & <음악>' },
    { ...clip(0, 2), routineId: null, routineName: '기타' },
    { ...clip(2.2, 2.3), routineId: 'rest', routineName: '마음에 쉼표' },
  ];
  assert.match(chapterOverlay('책 & <음악>'), /책 &amp; &lt;음악&gt;/);
  assert.match(chapterOverlay('긴'.repeat(40)), /…<\/text>/);
  await chapters.renderVideo(body, { theme: 'night' });
  const out = name => chapters.state.commands.find(command => command.at(-1) === name);
  const graph = option(out('cut-0.mp4'), '-filter_complex');
  assert.match(graph, /gte\(t,3\)\*lt\(t,4.5\)/, 'chapter follows the opening cover in a sufficiently long part');
  assert.match(graph, /\[layer1\]\[graphic1\]overlay/, 'chapter is applied on top of the cover');
  assert.equal(out('cut-1.mp4').includes('chapter.png'), false);
  assert.equal(out('cut-2.mp4').includes('chapter.png'), false);
  assert.ok(out('cut-3.mp4').includes('chapter.png'), 'the short last part retains its chapter');
  assert.equal(chapters.state.deleted.filter(name => name === 'chapter.png').length, 2);
  assert.equal(chapters.state.urls.size, 0);
}
{
  const single = harness();
  await single.renderVideo([clip(7, 7.1)], { theme: 'night' });
  const encodes = single.state.commands.filter(args => args.includes('-ss'));
  assert.equal(encodes.length, 1);
  const args = encodes[0];
  assert.equal(option(args, '-ss'), '7');
  assert.ok(Math.abs(Number(option(args, '-t')) - 0.1) < 1e-6);
  assert.ok(args.includes('intro-%03d.png') && args.includes('outro-%03d.png'));
  assert.ok(!args.includes('-stream_loop'));
  assert.equal(new TextDecoder().decode(single.state.writes.get('list.txt')), "file 'cut-0.mp4'");
}
for (const failure of ['fetch', 'load', 'encode', 'canvas', 'image', 'png', 'read']) {
  const { state, renderVideo } = harness(failure);
  await assert.rejects(() => renderVideo([clip(0, 1)], { theme: 'sage' }));
  assert.equal(state.terminated, 1, `${failure}: worker termination`);
  assert.equal(state.urls.size, 0, `${failure}: object URL cleanup`);
  assert.equal(state.listeners.size, 0, `${failure}: probe listener cleanup`);
}
// Metadata-only size fixtures keep this fast without allocating 250 MB of media.
function sizedClip(size) {
  const value = clip(0, 1);
  Object.defineProperty(value.file, 'size', { value: size });
  return value;
}
const maxBytes = 250 * 1024 * 1024;
for (const [name, clips, design] of [
  ['empty list', [], {}],
  ['13 clips', Array.from({ length: 13 }, () => clip(0, 1)), {}],
  ['non-File input', [{ start: 0, end: 1, file: new Blob(['video']) }], {}],
  ['negative start', [clip(-1, 1)], {}],
  ['reversed range', [clip(2, 1)], {}],
  ['zero length', [clip(0, 0)], {}],
  ['under 0.1 second', [clip(0, 0.099)], {}],
  ['NaN start', [clip(NaN, 1)], {}],
  ['infinite end', [clip(0, Infinity)], {}],
  ['over 60 second budget', [clip(0, 60.002)], {}],
  ['single oversized file', [sizedClip(maxBytes + 1)], {}],
  ['aggregate oversized files', [sizedClip(maxBytes / 2), sizedClip(maxBytes / 2 + 1)], {}],
  ['unknown theme', [clip(0, 1)], { theme: 'unknown' }],
]) {
  const { state, renderVideo } = harness();
  await assert.rejects(() => renderVideo(clips, design), name);
  assert.equal(state.requests.length, 0, `${name}: reject before loading assets`);
  assert.equal(state.commands.length, 0, `${name}: reject before encoding`);
}
for (const [name, clips, design] of [
  ['minimum duration', [clip(0, 0.1)], {}],
  ['12 clips', Array.from({ length: 12 }, () => clip(0, 1)), { theme: 'warm' }],
  ['exact size limit', [sizedClip(maxBytes)], { theme: 'sage' }],
  ['rounding tolerance', [clip(0, 60.0005)], { theme: 'night' }],
]) {
  const { state, renderVideo } = harness();
  const result = await renderVideo(clips, design);
  assert.equal(result.type, 'video/mp4', name);
  assert.equal(state.urls.size, 0, `${name}: object URL cleanup`);
  assert.equal(state.terminated, 1, `${name}: worker termination`);
}
console.log('PASS browser export: continuous source trims, original audio through covers, short single-cut overlays, 60s cap, local-only assets, seven failure cleanup paths, and input validation boundaries.');
console.log('Scope: mocked orchestration only; real browser encoding, pixels and decoded timing are not asserted.');

// Cancelling during preparation must terminate the worker and release generated URLs.
{
  const cancelled = harness();
  const controller = new AbortController();
  await assert.rejects(cancelled.renderVideo([clip(0, 1)], { theme: 'night' }, {
    signal: controller.signal,
    onStage() { controller.abort(); },
  }), /취소/);
  assert.equal(cancelled.state.terminated, 1);
  assert.equal(cancelled.state.urls.size, 0);
  console.log('PASS: cancellation terminates the worker and releases temporary URLs.');
}
