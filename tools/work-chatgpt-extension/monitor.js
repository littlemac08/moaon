// Observe composer controls and the canonical chat ID. No page text or URL is sent.
(() => {
  const stopSelector = '[data-testid="stop-button"], button[aria-label="Stop generating" i], button[aria-label="Stop streaming" i], button[aria-label="Stop response" i], button[aria-label="응답 중지"], button[aria-label="생성 중지"], button[aria-label="응답 생성 중지"], button[aria-label="스트리밍 중지"]';
  const sendSelector = '[data-testid="send-button"], button[aria-label="Send prompt" i], button[aria-label="Send message" i], button[aria-label="프롬프트 보내기"], button[aria-label="메시지 보내기"]';
  const editorSelector = '#prompt-textarea, [data-testid="composer-text-input"]';
  const errorSelector = '[data-testid="conversation-turn-error"], [data-testid="message-error"], [data-testid="error-message"]';
  const chatId = path => /(?:^|\/)c\/([\w-]{1,128})\/?$/.exec(path)?.[1];
  const newThread = path => /^\/(?:g\/[\w-]+(?:\/project)?\/?)?$/.test(path);
  const visible = selector => [...document.querySelectorAll(selector)].find(el => el.getClientRects().length);
  const send = message => chrome.runtime.sendMessage(message).catch(() => undefined);
  let enabled = false;
  let intent = null;
  let active = null;
  let finishTimer;
  let scheduled = false;
  let revision = 0;

  function finish(phase, at = Date.now()) {
    clearTimeout(finishTimer);
    finishTimer = undefined;
    intent = null;
    if (active) void send({ type: 'end', runId: active.runId, phase, at, chatId: chatId(active.path) });
    active = null;
  }

  function configuration(on) {
    enabled = on;
    if (!enabled) finish('cancelled');
  }

  function observe() {
    if (!enabled) return;
    const path = location.pathname;
    const observed = active || intent;
    if (observed && path !== observed.path) {
      // The first prompt in a new chat creates its canonical conversation URL.
      const id = chatId(path);
      if (!newThread(observed.path) || !id || observed.navigating) return finish('cancelled');
      observed.path = path;
      if (active) void send({ type: 'identify', runId: active.runId, at: Date.now(), chatId: id });
    }
    const stop = visible(stopSelector);
    if (!active && intent) {
      if (Date.now() - intent.at > 30000) intent = null;
      else if (stop) {
        active = { runId: crypto.randomUUID(), path, previousError: intent.previousError };
        void send({ type: 'begin', runId: active.runId, at: intent.at, chatId: chatId(path), awaitingChat: newThread(path) });
        intent = null;
      }
    }
    if (!active) return;
    const error = visible(errorSelector);
    if (error && error !== active.previousError) return finish('failed');
    if (stop) {
      clearTimeout(finishTimer);
      finishTimer = undefined;
      delete active.idleAt;
    } else if (!finishTimer) {
      const at = Date.now();
      active.idleAt = at;
      // React can replace the stop button during rendering. Require a stable
      // ready composer on the same page before reporting normal completion.
      finishTimer = setTimeout(() => {
        finishTimer = undefined;
        if (location.pathname !== active?.path) return observe();
        if (!visible(stopSelector) && visible(editorSelector)) finish('complete', at);
      }, 450);
    }
  }

  function schedule() {
    if (!enabled || scheduled || (!intent && !active)) return;
    scheduled = true;
    queueMicrotask(() => { scheduled = false; observe(); });
  }

  function arm() {
    if (!enabled || visible(stopSelector)) return;
    if (active && active.path === location.pathname) finish('complete', active.idleAt || Date.now());
    if (active) return;
    intent = { at: Date.now(), path: location.pathname, previousError: visible(errorSelector) };
    schedule();
  }
  document.addEventListener('click', event => {
    if (!enabled || !event.isTrusted || !(event.target instanceof Element)) return;
    const link = event.target.closest('a[href]');
    if (link && (active || intent) && new URL(link.href, location.href).pathname !== location.pathname) {
      (active || intent).navigating = true;
    }
    const button = event.target.closest('button, [role="menuitem"], [role="button"]');
    if (!button || button.disabled) return;
    if (button.matches(stopSelector)) return finish('cancelled');
    const label = button.getAttribute('aria-label') || button.getAttribute('title') ||
      (button.matches('[role="menuitem"]') ? button.textContent.trim() : '');
    if (button.matches(sendSelector) || /^(regenerate( response)?|try again|retry|다시 생성|재생성|다시 시도)$/i.test(label)) arm();
  }, true);
  document.addEventListener('keydown', event => {
    if (!enabled || !event.isTrusted || !(event.target instanceof Element)) return;
    if (event.key === 'Enter' && !event.isComposing && !event.repeat && !event.shiftKey && event.target.closest(editorSelector)) arm();
  }, true);
  document.addEventListener('submit', event => {
    if (event.isTrusted && event.target instanceof Element && event.target.querySelector(editorSelector)) arm();
  }, true);
  new MutationObserver(schedule).observe(document.documentElement, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label', 'data-testid', 'disabled', 'hidden'],
  });
  window.addEventListener('popstate', () => {
    const observed = active || intent;
    if (observed && observed.path !== location.pathname) return finish('cancelled');
    observe();
  });
  window.addEventListener('pagehide', () => finish('cancelled'));
  chrome.runtime.onMessage.addListener(message => {
    if (message.type === 'configuration') {
      revision++;
      configuration(message.enabled);
    }
  });
  void send({ type: 'hello' }).then(reply => { if (revision === 0) configuration(Boolean(reply?.enabled)); });
})();
