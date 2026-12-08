import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, randomUUID, webcrypto } from 'node:crypto';
import vm from 'node:vm';

const sources = new URL('../tools/work-chatgpt-extension/', import.meta.url);
const monitor = await readFile(new URL('monitor.js', sources), 'utf8');
const worker = await readFile(new URL('worker.js', sources), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

// Exercise the shipped content script with representative composer controls.
// The fixture deliberately exposes no prompt or answer text.
function composerFixture() {
  const documentEvents = {}, windowEvents = {};
  let observer, configure, timeout;
  let now = 100000;
  let busy = false;
  const messages = [];
  const location = { pathname: '/', href: 'https://chatgpt.com/' };
  class Control {
    constructor(selector) { this.selector = selector; }
    matches(selectors) { return selectors.includes(this.selector); }
    closest(selectors) { return this.matches(selectors) || (this !== editor && selectors.startsWith('button,')) ? this : null; }
    getClientRects() { return [{}]; }
    getAttribute() { return ''; }
  }
  const editor = new Control('#prompt-textarea'), stop = new Control('[data-testid="stop-button"]');
  const send = new Control('[data-testid="send-button"]');
  const document = {
    documentElement: {},
    querySelectorAll(selectors) {
      if (editor.matches(selectors)) return [editor];
      if (busy && stop.matches(selectors)) return [stop];
      return [];
    },
    addEventListener(type, callback) { documentEvents[type] = callback; },
  };
  const chrome = {runtime:{
    async sendMessage(message) { messages.push(message); return { enabled: true }; },
    onMessage: { addListener(fn) { configure = fn; } },
  }};
  vm.runInNewContext(monitor, {
    document, location, chrome, crypto: {randomUUID}, queueMicrotask, URL, Element: Control,
    Date: { now: () => ++now },
    window: { addEventListener(type, callback) { windowEvents[type] = callback; } },
    MutationObserver: class { constructor(fn) { observer = fn; } observe() {} },
    setTimeout(fn) { timeout = fn; return 1; }, clearTimeout() { timeout = null; },
  });
  return {
    location, messages, windowEvents, configure: enabled => configure({type:'configuration', enabled}),
    press(extra = {}) { documentEvents.keydown({ isTrusted:true, target:editor, key:'Enter', ...extra }); },
    click(control) { documentEvents.click({isTrusted:true, target:control === 'send' ? send : stop}); },
    async busy(value) { busy = value; observer(); await tick(); },
    settle() { timeout?.(); },
    phases() { return messages.filter(m => m.type === 'begin' || m.type === 'end').map(m => m.phase || m.type); },
  };
}
const page = composerFixture();
await tick();
page.press({shiftKey:true}); await page.busy(true); await page.busy(false); page.settle();
assert.deepEqual(page.phases(), []);
page.click('send'); await page.busy(true);
page.location.pathname = '/c/first'; await page.busy(true); // First prompt creates a conversation.
await page.busy(false); await page.busy(true); page.settle(); // React transient stop replacement.
await page.busy(false); page.settle();
assert.deepEqual(page.phases(), ['begin','complete']);
const first = page.messages.filter(m => m.runId);
assert.deepEqual(first.map(m => [m.type, m.chatId]), [['begin',undefined], ['identify','first'], ['end','first']]);
assert.ok(first.every(m => m.runId === first[0].runId));
page.press(); await page.busy(true); page.click('stop'); await page.busy(false); page.settle();
page.press(); await page.busy(true);
page.location.pathname = '/c/other'; page.windowEvents.popstate(); await page.busy(false); page.settle();
assert.deepEqual(page.phases(), ['begin','complete','begin','cancelled','begin','cancelled']);
assert.equal(page.messages.at(-1).chatId, 'first');
page.location.pathname = '/'; page.press(); await page.busy(true);
page.location.pathname = '/c/unrelated'; page.windowEvents.popstate(); await page.busy(false);
assert.equal(page.messages.at(-1).phase, 'cancelled');
assert.equal(page.messages.at(-1).chatId, undefined);
page.configure(false); page.press(); await page.busy(true);
assert.equal(page.phases().length, 8);

// Run the production worker against an offline/online bridge and persistent
// storage, including a complete worker restart while an upload is outstanding.
const data = {};
const requests = [];
const registrations = [];
let online = false;
let keyUsed = '';
const hook = () => ({ addListener(fn) { this.callback = fn; } });
function startWorker() {
  const chrome = {
    runtime: {getURL: name => 'chrome-extension://test/' + name, onMessage:hook(), onStartup:hook()},
    tabs: {onRemoved:hook(), query:async () => [], sendMessage:async () => {}},
    alarms: {get:async () => ({}), create:async () => {}, onAlarm:hook()},
    storage: {local: {
      setAccessLevel:async () => {}, get:async () => structuredClone(data),
      set:async update => Object.assign(data, structuredClone(update)),
    }},
  };
  vm.runInNewContext(worker, {
    chrome, URL, AbortSignal, TextEncoder, crypto: webcrypto,
    fetch: async (url, options) => {
      if (!online) throw Error('offline');
      keyUsed = options.headers.Authorization;
      if (url === 'http://127.0.0.1:43123/chatgpt-registration') registrations.push(JSON.parse(options.body));
      else {
        assert.equal(url, 'http://127.0.0.1:43123/events');
        requests.push(JSON.parse(options.body));
      }
      return {status:200, ok:true};
    },
  });
  const send = (msg, sender) => new Promise(resolve => chrome.runtime.onMessage.callback(msg, sender, resolve));
  send.startup = () => chrome.runtime.onStartup.callback();
  return send;
}
let message = startWorker();
const popup = { url:'chrome-extension://test/popup.html' };
const content = {tab:{id:1}, frameId:0, documentId:'a', url:'https://chatgpt.com/c/test'};
const runId = randomUUID(), at = Date.now() - 2000;
let state = await message({type:'status'}, popup);
assert.equal(state.enabled, false);
await message({type:'settings', enabled:true, title:'테스트 작업', key:'TEST_KEY'}, popup);
const hello = await message({type:'hello'}, content);
assert.equal(hello.enabled, true);
assert.equal(hello.key, undefined);
assert.equal(await message({type:'status'}, content), undefined);
await message({type:'begin', runId, at, awaitingChat:true}, content);
await message({type:'begin', runId, at, awaitingChat:true}, content); // Same tab delivery retry.
await message({type:'identify', runId, at:at+100, chatId:'test'}, {...content,documentId:'stale'});
assert.equal((await message({type:'status'}, popup)).pending, 0);
await message({type:'identify', runId, at:at+200, chatId:'test'}, content);
await message({type:'end', runId, at:at+1200, phase:'complete', chatId:'other-chat'}, content);
await message({type:'retry'}, popup);
state = await message({type:'status'}, popup);
assert.equal(state.active, 0);
assert.equal(state.pending, 2);
assert.ok(state.error);
message = startWorker();
online = true;
state = await message({type:'retry'}, popup);
assert.equal(state.pending, 0);
assert.equal(state.error, '');
assert.equal(keyUsed, 'Bearer TEST_KEY');
assert.equal(registrations.at(-1).enabled, true);
const instance = registrations.at(-1).instance;
assert.match(instance, /^[a-f0-9-]{36}$/);
const conversationId = createHash('sha256').update('chatgpt:test').digest('hex');
assert.deepEqual(requests, [
  { provider:'chatgpt', runId, phase:'start', at, title:'테스트 작업', conversationId },
  { provider:'chatgpt', runId, phase:'complete', at:at+1200, conversationId },
]);
await message({type:'begin', runId:randomUUID(), at:Date.now(), chatId:'test'}, content);
await message({type:'settings', enabled:false}, popup);
assert.deepEqual(registrations.at(-1), { instance, enabled: false });
await message({type:'retry'}, popup);
assert.equal(requests.at(-1).phase, 'cancelled');
assert.notEqual(requests.at(-1).durationKnown, false);
assert.equal(requests.at(-1).conversationId, conversationId);
await message({type:'settings', enabled:true}, popup);
assert.deepEqual(registrations.at(-1), { instance, enabled: true });
const lost = randomUUID(), beforeRecovery = Date.now();
await message({type:'begin', runId:lost, at:beforeRecovery - 50000, awaitingChat:true}, content);
await message({type:'retry'}, popup);
message = startWorker();
message.startup();
await message({type:'status'}, popup);
await message({type:'retry'}, popup);
const recovered = requests.at(-1);
assert.equal(recovered.runId, lost);
assert.equal(recovered.phase, 'cancelled');
assert.equal(recovered.durationKnown, false);
assert.ok(recovered.at >= beforeRecovery);
assert.deepEqual(requests.filter(e => e.runId === lost).map(e => [e.phase, e.conversationId]), [
  ['start', undefined], ['cancelled', undefined],
]);
// Real identity may arrive only with the terminal event after a content script upgrade.
const previous = randomUUID();
await message({type:'begin', runId:previous, at}, content);
await message({type:'end', runId:previous, at:at+200, phase:'complete', chatId:'test'}, content);
await message({type:'retry'}, popup);
assert.deepEqual(requests.filter(e => e.runId === previous).map(e => [e.phase, e.conversationId]), [
  ['start', undefined], ['complete', conversationId],
]);
console.log('ChatGPT composer timing, new and existing chats, navigation, opt-in, offline queue and replay checks passed.');
