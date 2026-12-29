/* Philia Tracker Extension — Tokenless Reader Presence Bridge
 * Reads local DOM/global reading metadata published by Philia Reader
 * (#philia-presence-bridge / window.__PHILIA_PRESENCE__) and forwards it
 * to the extension background service worker. Never touches any user token.
 */
(() => {
  if (window !== window.top) return;

  const BRIDGE_ID = 'philia-presence-bridge';
  const PRESENCE_EVENT = 'philia:presence-updated';

  let lastSentJson = '';

  function readPresence() {
    try {
      const el = document.getElementById(BRIDGE_ID);
      if (el && el.hasAttribute('data-philia-presence')) {
        const raw = el.getAttribute('data-philia-presence');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            return parsed;
          }
        }
      }
    } catch {
      // ignore malformed JSON
    }

    try {
      const globalVal = window.__PHILIA_PRESENCE__;
      if (globalVal && typeof globalVal === 'object') {
        return globalVal;
      }
    } catch {
      // ignore inaccessible global
    }

    return { active: false };
  }

  function normalizePresence(raw) {
    if (!raw || raw.active !== true) {
      return { active: false };
    }
    const payload = {
      active: true,
      appMode: raw.appMode === 'tracker' ? 'tracker' : 'reader',
      ...(typeof raw.source === 'string' && raw.source.trim()
        ? { source: raw.source.trim().toLowerCase() }
        : {}),
      title: typeof raw.title === 'string' ? raw.title.trim().slice(0, 128) : 'Philia Reader',
      state: raw.state === 'paused' ? 'paused' : 'reading',
    };
    if (typeof raw.chapter === 'number' && Number.isFinite(raw.chapter) && raw.chapter > 0) {
      payload.chapter = Math.floor(raw.chapter);
    }
    if (
      typeof raw.totalChapters === 'number' &&
      Number.isFinite(raw.totalChapters) &&
      raw.totalChapters > 0
    ) {
      payload.totalChapters = Math.floor(raw.totalChapters);
    }
    if (
      payload.state === 'reading' &&
      typeof raw.startTimestamp === 'number' &&
      Number.isFinite(raw.startTimestamp) &&
      raw.startTimestamp > 0
    ) {
      payload.startTimestamp = Math.floor(raw.startTimestamp);
    }
    if (typeof raw.coverUrl === 'string' && raw.coverUrl.trim().startsWith('https://')) {
      payload.coverUrl = raw.coverUrl.trim();
    }
    return payload;
  }

  function sendPresence(raw) {
    const presence = normalizePresence(raw);
    const json = JSON.stringify(presence);
    if (json === lastSentJson) return;
    lastSentJson = json;
    console.debug('[Philia Presence Bridge] forward', presence);

    try {
      chrome.runtime.sendMessage(
        { type: 'philia-reader-presence-update', presence },
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch {
      // extension context invalidated
    }
  }

  function syncPresence() {
    sendPresence(readPresence());
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes' && m.target && m.target.id === BRIDGE_ID) {
        syncPresence();
        return;
      }
      if (m.type === 'childList') {
        for (const node of m.addedNodes) {
          if (node && node.id === BRIDGE_ID) {
            syncPresence();
            return;
          }
        }
        for (const node of m.removedNodes) {
          if (node && node.id === BRIDGE_ID) {
            sendPresence({ active: false });
            return;
          }
        }
      }
    }
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-philia-presence'],
    });
  }

  window.addEventListener(PRESENCE_EVENT, (ev) => {
    if (ev && ev.detail && typeof ev.detail === 'object') {
      sendPresence(ev.detail);
    } else {
      syncPresence();
    }
  });
  document.addEventListener('visibilitychange', syncPresence);
  window.addEventListener('pagehide', () => sendPresence({ active: false }));

  /* ---- v2.6: Sync subtitle/lookup preferences & optional Jitendex bridge ---- */
  const SUB_PREFS_KEY = 'philiaSubSettings';

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'PHILIA_SUB_PREFS_GET' && data.id) {
      try {
        chrome.runtime.sendMessage({ type: 'philia-get-sub-prefs' }, (res) => {
          window.postMessage(
            {
              type: 'PHILIA_SUB_PREFS_RESPONSE',
              id: data.id,
              ok: Boolean(res && res.ok),
              prefs: (res && res.prefs) || null,
            },
            location.origin
          );
        });
      } catch {
        window.postMessage(
          { type: 'PHILIA_SUB_PREFS_RESPONSE', id: data.id, ok: false, prefs: null },
          location.origin
        );
      }
      return;
    }

    if (data.type === 'PHILIA_SUB_PREFS_SET' && data.id) {
      try {
        chrome.runtime.sendMessage(
          { type: 'philia-set-sub-prefs', prefs: data.prefs || {} },
          (res) => {
            window.postMessage(
              {
                type: 'PHILIA_SUB_PREFS_RESPONSE',
                id: data.id,
                ok: Boolean(res && res.ok),
                prefs: (res && res.prefs) || null,
              },
              location.origin
            );
          }
        );
      } catch {
        window.postMessage(
          { type: 'PHILIA_SUB_PREFS_RESPONSE', id: data.id, ok: false, prefs: null },
          location.origin
        );
      }
      return;
    }
  });

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[SUB_PREFS_KEY]) {
        window.postMessage(
          {
            type: 'PHILIA_SUB_PREFS_CHANGED',
            prefs: changes[SUB_PREFS_KEY].newValue || null,
          },
          location.origin
        );
      }
    });
  } catch {
    // ignore
  }

  // Forward optional Jitendex JP-ID lookup requests from background worker to Web Philia
  try {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || msg.type !== 'philia-web-jitendex-lookup') return false;
      const reqId = 'jtd-' + Date.now() + '-' + Math.random().toString(16).slice(2);
      const timer = setTimeout(() => {
        window.removeEventListener('message', onReply);
        sendResponse({ ok: false, entries: [] });
      }, 360);
      function onReply(ev) {
        if (ev.source !== window || !ev.data) return;
        if (ev.data.type !== 'PHILIA_WEB_JITENDEX_RESPONSE' || ev.data.id !== reqId) return;
        clearTimeout(timer);
        window.removeEventListener('message', onReply);
        sendResponse({
          ok: Boolean(ev.data.ok),
          entries: Array.isArray(ev.data.entries) ? ev.data.entries : [],
        });
      }
      window.addEventListener('message', onReply);
      window.postMessage(
        {
          type: 'PHILIA_WEB_JITENDEX_REQUEST',
          id: reqId,
          text: msg.text,
          candidates: msg.candidates,
        },
        location.origin
      );
      return true;
    });
  } catch {
    // ignore
  }

  syncPresence();
})();
