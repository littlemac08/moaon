const store = chrome.storage.local;
const storageKey = 'work';
const retryAlarm = 'moaon-work-retry';
const endpoint = 'http://127.0.0.1:43123/events';
const popupUrl = chrome.runtime.getURL('popup.html');
let writing = Promise.resolve();
let uploading;
let registration = Promise.resolve();
const trustedStorage = store.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

async function read() {
  await trustedStorage;
  const saved = (await store.get(storageKey))[storageKey];
  return saved || { key: '', enabled: false, title: '', active: {}, queue: [], error: '', uploadedAt: 0 };
}

// Serialize storage updates from all tabs without holding the lock for network
// requests. A queued event is removed only after the bridge acknowledges it.
function change(update) {
  const next = writing.then(async () => {
    const state = await read();
    const result = await update(state);
    await store.set({ [storageKey]: state });
    return result;
  });
  writing = next.catch(() => {});
  return next;
}

// Each extension profile owns a separate registration. Renew it while enabled so a removed
// extension expires without letting one profile disconnect another.
function syncRegistration() {
  registration = registration.catch(() => {}).then(async () => {
    await writing;
    const state = await read();
    if (!state.key || (!state.enabled && !state.instance)) return;
    if (state.registered === state.enabled && (!state.enabled || Date.now() - state.registeredAt < 86400000)) return;
    const instance = state.instance || await change(current => current.instance ||= crypto.randomUUID());
    let error = '';
    try {
      const res = await fetch('http://127.0.0.1:43123/chatgpt-registration', {
        method: 'POST', redirect: 'error', credentials: 'omit',
        headers: { Authorization: 'Bearer ' + state.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ instance, enabled: state.enabled }), signal: AbortSignal.timeout(3500),
      });
      if (res.status === 401 || res.status === 403) error = '연결 키를 확인해주세요.';
      else if (!res.ok && res.status !== 404) error = '에이전트 등록을 다시 시도할게요.';
      // Older bridges accept events and don't support a separate registration.
    } catch { error = '로컬 연결기를 실행하면 자동으로 연결합니다.'; }
    await change(current => {
      if (state.key !== current.key || current.enabled !== state.enabled) return;
      current.registrationError = error;
      if (!error) { current.registered = state.enabled; current.registeredAt = Date.now(); }
    });
  });
  return registration;
}

async function conversationId(id) {
  if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id)) return undefined;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('chatgpt:' + id));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function queueStart(state, run) {
  if (!run.pendingStart) return;
  if (run.conversationId) run.pendingStart.conversationId = run.conversationId;
  state.queue.push(run.pendingStart);
  delete run.pendingStart;
}

function endTab(state, tabId, phase, at, durationKnown = true) {
  const run = state.active[tabId];
  if (!run) return;
  queueStart(state, run);
  const event = { provider: 'chatgpt', runId: run.runId, phase, at: Math.max(run.at, at) };
  if (run.conversationId) event.conversationId = run.conversationId;
  if (!durationKnown) event.durationKnown = false;
  state.queue.push(event);
  delete state.active[tabId];
}

function drain() {
  if (uploading) return uploading;
  uploading = (async () => {
    for (let count = 0; count < 50; count++) {
      await writing;
      const state = await read();
      const head = state.queue[0];
      if (!head || !state.key) return;
      let error = '';
      try {
        const response = await fetch(endpoint, {
          method: 'POST', redirect: 'error', credentials: 'omit',
          headers: { Authorization: 'Bearer ' + state.key, 'Content-Type': 'application/json' },
          body: JSON.stringify(head), signal: AbortSignal.timeout(3500),
        });
        if (response.status === 401 || response.status === 403) error = '연결 키를 확인해주세요.';
        else if (!response.ok) error = '연결기가 기록을 받지 못했어요 (' + response.status + ').';
      } catch {
        error = '로컬 연결기를 실행하면 자동으로 전송합니다.';
      }
      await change(current => {
        if (current.key !== state.key) return;
        current.error = error;
        const queued = current.queue[0];
        if (!error && queued?.runId === head.runId && queued.phase === head.phase) {
          current.queue.shift();
          current.uploadedAt = Date.now();
        }
      });
      if (error) return;
    }
  })().finally(() => { uploading = undefined; });
  return uploading;
}

function popupState(state) {
  return { enabled: state.enabled, hasKey: Boolean(state.key), title: state.title,
    pending: state.queue.length, active: Object.keys(state.active).length,
    uploadedAt: state.uploadedAt, error: state.error || state.registrationError || '' };
}

function validRun(value) {
  return typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
}

async function handle(message, sender) {
  if (sender.url === popupUrl && !sender.tab) {
    if (message.type === 'settings') {
      await change(state => {
        const key = String(message.key || '').trim();
        if (key && (key.length > 512 || /[^\x21-\x7E]/.test(key))) throw Error('연결 키를 확인해주세요.');
        if (key && key !== state.key) { state.key = key; delete state.registered; }
        if (message.enabled && !state.key) throw Error('연결 키를 먼저 입력해주세요.');
        if (state.enabled !== Boolean(message.enabled)) delete state.registered;
        state.enabled = Boolean(message.enabled);
        state.title = String(message.title || '').trim().slice(0, 100);
        if (!state.enabled) {
          for (const tab of Object.keys(state.active)) endTab(state, tab, 'cancelled', Date.now());
        }
        state.error = '';
      });
      const tabs = await chrome.tabs.query({ url: 'https://chatgpt.com/*' });
      await Promise.all(tabs.map(tab => chrome.tabs.sendMessage(tab.id, {type:'configuration', enabled: Boolean(message.enabled)}).catch(() => undefined)));
    } else if (message.type !== 'status' && message.type !== 'retry') return;
    if (message.type !== 'status') await Promise.all([drain(), syncRegistration()]);
    await writing;
    return popupState(await read());
  }
  if (!sender.tab || sender.frameId !== 0 || new URL(sender.url).origin !== 'https://chatgpt.com') return;
  const tab = String(sender.tab.id);
  const documentId = sender.documentId;
  if (message.type === 'hello') {
    const enabled = await change(state => {
      if (state.active[tab] && state.active[tab].documentId !== documentId) endTab(state, tab, 'cancelled', Date.now(), false);
      return state.enabled;
    });
    void drain();
    return { enabled };
  }
  if (!validRun(message.runId) || !Number.isSafeInteger(message.at)) return;
  const at = Math.min(Date.now(), message.at);
  if (message.type === 'begin') {
    await change(async state => {
      if (!state.enabled || at <= 0 || state.active[tab]?.runId === message.runId) return;
      if (state.queue.length >= 20000) {
        state.error = '전송 대기 중인 기록이 많아요. 연결기를 켠 뒤 새 작업을 시작해주세요.';
        return;
      }
      endTab(state, tab, 'cancelled', at, false);
      const run = {
        runId: message.runId, at, documentId, conversationId: await conversationId(message.chatId),
        pendingStart: { provider: 'chatgpt', runId: message.runId, phase: 'start', at, title: state.title || 'ChatGPT 웹 작업' },
      };
      state.active[tab] = run;
      // On the first prompt the canonical ID often arrives just after generation starts.
      // Preserve the observed start until identification, completion or browser recovery.
      if (run.conversationId || !message.awaitingChat) queueStart(state, run);
    });
  } else if (message.type === 'identify' || (message.type === 'end' && ['complete', 'failed', 'cancelled'].includes(message.phase))) {
    await change(async state => {
      const run = state.active[tab];
      if (run?.runId !== message.runId || run.documentId !== documentId) return;
      if (!run.conversationId) run.conversationId = await conversationId(message.chatId);
      if (message.type === 'end') endTab(state, tab, message.phase, at);
      else if (run.conversationId) queueStart(state, run);
    });
  } else return;
  void drain();
  return { saved: true };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  handle(message, sender).then(respond, err => respond({ error: err.message }));
  return true;
});
chrome.tabs.onRemoved.addListener(tab => {
  void change(state => endTab(state, String(tab), 'cancelled', Date.now())).then(drain);
});
chrome.runtime.onStartup.addListener(() => {
  void change(state => {
    // After a crash, the actual interruption time is unknown. Do not credit
    // the interval while the browser was closed as AI processing time.
    const recoveredAt = Date.now();
    for (const tab of Object.keys(state.active)) endTab(state, tab, 'cancelled', recoveredAt, false);
  }).then(() => Promise.all([drain(), syncRegistration()]));
});
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === retryAlarm) { void drain(); void syncRegistration(); }
});
void chrome.alarms.get(retryAlarm).then(alarm => {
  if (!alarm) return chrome.alarms.create(retryAlarm, { periodInMinutes: 1 });
});
