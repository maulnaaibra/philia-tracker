/* Philia Tracker v2.0 - Background Service Worker
 * 1) Menggabungkan state video (termasuk iframe) + bacaan manga/novel per tab.
 * 2) Menyimpan sesi live & pending logs di chrome.storage.local (jalan walau tanpa agent PC).
 * 3) Meneruskan state tab pemenang ke agent PC (127.0.0.1:41937) bila aktif.
 * 4) Jembatan request ke localhost (AnkiConnect / agent) untuk Chrome 141+.
 */

const AGENT_URL = 'http://127.0.0.1:41937/media-state';
const LOCAL_URL_RE = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i;
const FETCH_TIMEOUT_MS = 12000;
const EXT_VERSION = '2.0.0';
const TAB_STALE_MS = 35000;

const DEFAULT_SETTINGS = {
  autoVideo: true,
  autoReading: true,
  showHud: true,
};

const tabStates = new Map();
let settings = { ...DEFAULT_SETTINGS };
let liveSession = null;
let pendingLogs = [];
let agentOnline = false;
let agentLastOkAt = 0;
let storageLoaded = false;

function getTodayDateString() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function ensureStorageLoaded() {
  if (storageLoaded) return;
  try {
    const res = await chrome.storage.local.get([
      'philia_settings',
      'philia_live_session',
      'philia_pending_logs',
    ]);
    if (res.philia_settings && typeof res.philia_settings === 'object') {
      settings = { ...DEFAULT_SETTINGS, ...res.philia_settings };
    }
    if (res.philia_live_session && typeof res.philia_live_session === 'object') {
      liveSession = res.philia_live_session;
    }
    if (Array.isArray(res.philia_pending_logs)) {
      pendingLogs = res.philia_pending_logs;
    }
  } catch {
    // ignore storage errors
  }
  storageLoaded = true;
}

async function persistLiveAndPending() {
  try {
    await chrome.storage.local.set({
      philia_live_session: liveSession,
      philia_pending_logs: pendingLogs.slice(-100),
      philia_settings: settings,
    });
  } catch {
    // ignore storage quota errors
  }
}

async function localRequest(url, options) {
  if (!LOCAL_URL_RE.test(url)) {
    return { ok: false, error: 'URL lokal tidak diizinkan' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return { ok: true, status: res.status, text: await res.text() };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    clearTimeout(timer);
  }
}

function getTabRecord(tabId) {
  const prev = tabStates.get(tabId);
  if (prev) return prev;
  const fresh = {
    tabId,
    url: '',
    title: '',
    browser: 'chrome',
    site: '',
    category: 'anime',
    mode: 'idle',
    chars: 0,
    words: 0,
    pages: 0,
    episode: null,
    chapter: null,
    active: false,
    manualPinned: false,
    video: { playing: false, currentTime: 0, duration: 0, ts: 0 },
    pageTs: 0,
    updatedAt: 0,
  };
  tabStates.set(tabId, fresh);
  return fresh;
}

function computeTabSnapshot(rec, now) {
  const videoFresh =
    rec.video && rec.video.ts && now - rec.video.ts < TAB_STALE_MS;
  const pageFresh = rec.pageTs && now - rec.pageTs < TAB_STALE_MS;
  const videoPlaying = Boolean(videoFresh && rec.video.playing);
  const pageActive = Boolean(pageFresh && rec.active);
  const effectiveMode = videoPlaying
    ? 'video'
    : rec.mode === 'reading' && (pageActive || rec.manualPinned)
      ? 'reading'
      : rec.manualPinned && pageFresh
        ? rec.mode || 'reading'
        : 'idle';

  return {
    tabId: rec.tabId,
    url: rec.url,
    title: rec.title,
    browser: rec.browser || 'chrome',
    site: rec.site || '',
    category: videoPlaying
      ? ['movie', 'video', 'anime'].includes(rec.category)
        ? rec.category
        : 'anime'
      : rec.category || 'manga',
    mode: effectiveMode,
    playing: videoPlaying,
    active: videoPlaying || pageActive || Boolean(rec.manualPinned),
    chars: Math.max(0, Math.round(Number(rec.chars) || 0)),
    words: Math.max(0, Math.round(Number(rec.words) || 0)),
    pages: Math.max(0, Math.round(Number(rec.pages) || 0)),
    episode: rec.episode || null,
    chapter: rec.chapter || null,
    manualPinned: Boolean(rec.manualPinned),
    currentTime: rec.video?.currentTime || 0,
    duration: rec.video?.duration || 0,
    updatedAt: Math.max(rec.video?.ts || 0, rec.pageTs || 0),
  };
}

async function selectWinningTabSnapshot() {
  const now = Date.now();
  for (const [id, rec] of tabStates.entries()) {
    const latest = Math.max(rec.video?.ts || 0, rec.pageTs || 0);
    if (now - latest > 90000) {
      tabStates.delete(id);
    }
  }

  let activeTabId = null;
  try {
    const activeTabs = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (activeTabs && activeTabs[0] && typeof activeTabs[0].id === 'number') {
      activeTabId = activeTabs[0].id;
    }
  } catch {
    // ignore tab query failures
  }

  const candidates = [];
  for (const rec of tabStates.values()) {
    const snap = computeTabSnapshot(rec, now);
    if (!snap.title || snap.mode === 'idle') continue;
    if (snap.mode === 'video' && !settings.autoVideo && !snap.manualPinned) {
      continue;
    }
    if (snap.mode === 'reading' && !settings.autoReading && !snap.manualPinned) {
      continue;
    }
    candidates.push(snap);
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    // 1) Playing video takes priority
    if (a.playing !== b.playing) return a.playing ? -1 : 1;
    // 2) Active focused tab takes priority
    const aFocused = a.tabId === activeTabId;
    const bFocused = b.tabId === activeTabId;
    if (aFocused !== bFocused) return aFocused ? -1 : 1;
    // 3) Manual pinned or reading active
    if (a.manualPinned !== b.manualPinned) return a.manualPinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });

  return candidates[0];
}

function formatSessionTitle(snap) {
  let cleanTitle = String(snap.title || '').trim() || 'Sesi Browser';
  const unit = ['manga', 'light_novel', 'book'].includes(snap.category)
    ? 'Chapter'
    : 'Episode';
  const unitNum = unit === 'Chapter' ? snap.chapter : snap.episode;
  if (
    unitNum &&
    unitNum > 0 &&
    !new RegExp(`(?:episode|chapter|bab)\\s*${unitNum}`, 'i').test(cleanTitle)
  ) {
    cleanTitle = `${cleanTitle} (${unit} ${unitNum})`;
  }
  return cleanTitle;
}

function enqueueExtensionPendingLog(entry) {
  if (!entry || (!entry.durationMinutes && !entry.chars)) return null;
  const safeMinutes = Math.max(1, Math.min(240, Math.round(entry.durationMinutes || 0)));
  const today = getTodayDateString();
  const idx = pendingLogs.findIndex(
    (p) =>
      p.logged_date === today &&
      p.category === entry.category &&
      p.title === entry.title &&
      p.appId === entry.browser &&
      p.siteId === entry.site
  );
  if (idx >= 0) {
    pendingLogs[idx].duration_minutes = Math.min(
      1440,
      (pendingLogs[idx].duration_minutes || 0) + safeMinutes
    );
    pendingLogs[idx].chars = Math.max(pendingLogs[idx].chars || 0, entry.chars || 0);
    pendingLogs[idx].words = Math.max(pendingLogs[idx].words || 0, entry.words || 0);
    pendingLogs[idx].pages = Math.max(pendingLogs[idx].pages || 0, entry.pages || 0);
    pendingLogs[idx].updated_at = Date.now();
    return pendingLogs[idx];
  }
  const item = {
    id: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: entry.title,
    category: entry.category,
    duration_minutes: safeMinutes,
    chars: Math.max(0, Math.round(entry.chars || 0)),
    words: Math.max(0, Math.round(entry.words || 0)),
    pages: Math.max(0, Math.round(entry.pages || 0)),
    appId: entry.browser || 'chrome',
    siteId: entry.site || '',
    logged_date: today,
    updated_at: Date.now(),
  };
  pendingLogs.push(item);
  return item;
}

function commitLiveSessionDelta(force) {
  if (!liveSession) return null;
  const uncheckpointedSec = Math.max(
    0,
    (liveSession.activeSeconds || 0) - (liveSession.checkpointedSeconds || 0)
  );
  const minThresholdSec = force ? 10 : 60;
  if (uncheckpointedSec < minThresholdSec && (!force || (liveSession.chars || 0) < 10)) {
    return null;
  }

  const mins = Math.max(1, Math.round(uncheckpointedSec / 60));
  const shouldStoreStandalone = force || !agentOnline || liveSession.mode === 'reading';
  let created = null;
  if (shouldStoreStandalone) {
    created = enqueueExtensionPendingLog({
      title: liveSession.title,
      category: liveSession.category,
      durationMinutes: mins,
      chars: liveSession.chars || 0,
      words: liveSession.words || 0,
      pages: liveSession.pages || 0,
      browser: liveSession.browser || 'chrome',
      site: liveSession.site || '',
    });
  }
  liveSession.checkpointedSeconds = liveSession.activeSeconds;
  return created;
}

async function syncAgentMediaState(winningSnap) {
  const payload = winningSnap
    ? {
        tabId: winningSnap.tabId,
        playing: winningSnap.playing,
        active: winningSnap.active,
        mode: winningSnap.mode,
        title: formatSessionTitle(winningSnap),
        rawTitle: winningSnap.title,
        url: winningSnap.url,
        site: winningSnap.site,
        browser: winningSnap.browser,
        category: winningSnap.category,
        chars: liveSession ? liveSession.chars : winningSnap.chars,
        words: liveSession ? liveSession.words : winningSnap.words,
        pages: liveSession ? liveSession.pages : winningSnap.pages,
        episode: winningSnap.episode,
        chapter: winningSnap.chapter,
        activeSeconds: liveSession ? liveSession.activeSeconds : 0,
        time: winningSnap.currentTime,
        duration: winningSnap.duration,
        ts: Date.now(),
      }
    : {
        playing: false,
        active: false,
        mode: 'idle',
        title: '',
        url: '',
        ts: Date.now(),
      };

  const res = await localRequest(AGENT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    agentOnline = true;
    agentLastOkAt = Date.now();
  } else if (Date.now() - agentLastOkAt > 20000) {
    agentOnline = false;
  }
}

async function runTicker() {
  await ensureStorageLoaded();
  const now = Date.now();
  const winner = await selectWinningTabSnapshot();

  if (winner) {
    const formattedTitle = formatSessionTitle(winner);
    const sameSession =
      liveSession &&
      liveSession.tabId === winner.tabId &&
      liveSession.category === winner.category &&
      (liveSession.site === winner.site || liveSession.title === formattedTitle);

    if (sameSession) {
      const dt = Math.min(
        10,
        Math.max(1, Math.round((now - (liveSession.lastTickAt || now)) / 1000))
      );
      liveSession.title = formattedTitle;
      liveSession.url = winner.url;
      liveSession.mode = winner.mode;
      liveSession.playing = winner.playing;
      liveSession.active = true;
      liveSession.chars = Math.max(liveSession.chars || 0, winner.chars || 0);
      liveSession.words = Math.max(liveSession.words || 0, winner.words || 0);
      liveSession.pages = Math.max(liveSession.pages || 0, winner.pages || 0);
      liveSession.episode = winner.episode;
      liveSession.chapter = winner.chapter;
      liveSession.activeSeconds = (liveSession.activeSeconds || 0) + dt;
      liveSession.lastTickAt = now;
      liveSession.updatedAt = now;

      if (
        liveSession.activeSeconds - (liveSession.checkpointedSeconds || 0) >=
        60
      ) {
        commitLiveSessionDelta(false);
      }
    } else {
      if (liveSession) {
        commitLiveSessionDelta(true);
      }
      liveSession = {
        tabId: winner.tabId,
        title: formattedTitle,
        category: winner.category,
        site: winner.site,
        browser: winner.browser,
        mode: winner.mode,
        playing: winner.playing,
        active: true,
        chars: winner.chars || 0,
        words: winner.words || 0,
        pages: winner.pages || 0,
        episode: winner.episode,
        chapter: winner.chapter,
        url: winner.url,
        startedAt: now,
        lastTickAt: now,
        updatedAt: now,
        activeSeconds: 3,
        checkpointedSeconds: 0,
      };
    }
  } else if (liveSession) {
    liveSession.active = false;
    liveSession.playing = false;
    const staleMs = now - (liveSession.updatedAt || liveSession.lastTickAt || now);
    if (staleMs > 120000) {
      commitLiveSessionDelta(true);
      liveSession = null;
    }
  }

  await persistLiveAndPending();
  await syncAgentMediaState(winner);
}

setInterval(() => {
  void runTicker();
}, 4000);

chrome.tabs.onRemoved.addListener((tabId) => {
  tabStates.delete(tabId);
  if (liveSession && liveSession.tabId === tabId) {
    void (async () => {
      await ensureStorageLoaded();
      commitLiveSessionDelta(true);
      liveSession = null;
      await persistLiveAndPending();
    })();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return false;

  const senderTabId = sender?.tab?.id;

  if (message.type === 'philia-frame-video' && typeof senderTabId === 'number') {
    const rec = getTabRecord(senderTabId);
    const p = message.payload || {};
    rec.video = {
      playing: Boolean(p.playing),
      currentTime: Number(p.time) || 0,
      duration: Number(p.duration) || 0,
      ts: Date.now(),
    };
    if (!rec.title && p.title) rec.title = String(p.title).slice(0, 300);
    if (!rec.url && p.url) rec.url = String(p.url).slice(0, 500);
    if (p.browser) rec.browser = String(p.browser);
    rec.updatedAt = Date.now();
    if (p.playing) {
      void runTicker();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'philia-page-state' && typeof senderTabId === 'number') {
    const rec = getTabRecord(senderTabId);
    const p = message.payload || {};
    rec.url = String(p.url || rec.url || '').slice(0, 500);
    rec.title = String(p.title || rec.title || '').slice(0, 300);
    rec.browser = String(p.browser || rec.browser || 'chrome');
    rec.site = String(p.site || '');
    rec.category = String(p.category || 'manga');
    rec.mode = String(p.mode || 'idle');
    rec.active = Boolean(p.active);
    rec.chars = Math.max(rec.chars || 0, Math.round(Number(p.chars) || 0));
    rec.words = Math.max(rec.words || 0, Math.round(Number(p.words) || 0));
    rec.pages = Math.max(rec.pages || 0, Math.round(Number(p.pages) || 0));
    if (p.episode) rec.episode = Number(p.episode);
    if (p.chapter) rec.chapter = Number(p.chapter);
    if (typeof p.manualPinned === 'boolean') rec.manualPinned = p.manualPinned;
    rec.pageTs = Date.now();
    rec.updatedAt = Date.now();
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'philia-get-live-state') {
    void (async () => {
      await ensureStorageLoaded();
      let hudInfo = null;
      if (typeof senderTabId === 'number' && tabStates.has(senderTabId)) {
        const snap = computeTabSnapshot(tabStates.get(senderTabId), Date.now());
        if (snap.mode !== 'idle') {
          hudInfo = {
            ...snap,
            title: formatSessionTitle(snap),
            activeSeconds:
              liveSession && liveSession.tabId === senderTabId
                ? liveSession.activeSeconds
                : 0,
            chars:
              liveSession && liveSession.tabId === senderTabId
                ? Math.max(liveSession.chars || 0, snap.chars)
                : snap.chars,
            words:
              liveSession && liveSession.tabId === senderTabId
                ? Math.max(liveSession.words || 0, snap.words)
                : snap.words,
            pages:
              liveSession && liveSession.tabId === senderTabId
                ? Math.max(liveSession.pages || 0, snap.pages)
                : snap.pages,
          };
        }
      }
      sendResponse({
        ok: true,
        version: EXT_VERSION,
        liveSession,
        tabSession: hudInfo,
        pendingCount: pendingLogs.length,
        settings,
        agentOnline,
      });
    })();
    return true;
  }

  if (message.type === 'philia-flush-session') {
    void (async () => {
      await ensureStorageLoaded();
      const committed = commitLiveSessionDelta(true);
      if (liveSession) {
        liveSession.activeSeconds = 0;
        liveSession.checkpointedSeconds = 0;
        liveSession.chars = 0;
        liveSession.words = 0;
      }
      await persistLiveAndPending();
      sendResponse({
        ok: true,
        committed,
        pendingCount: pendingLogs.length,
      });
    })();
    return true;
  }

  if (message.type === 'philia-claim-logs') {
    void (async () => {
      await ensureStorageLoaded();
      sendResponse({
        ok: true,
        logs: pendingLogs.slice(),
      });
    })();
    return true;
  }

  if (message.type === 'philia-ack-logs') {
    void (async () => {
      await ensureStorageLoaded();
      const ackIds = new Set(Array.isArray(message.ids) ? message.ids : []);
      pendingLogs = pendingLogs.filter((l) => !ackIds.has(l.id));
      await persistLiveAndPending();
      sendResponse({ ok: true, remaining: pendingLogs.length });
    })();
    return true;
  }

  if (message.type === 'philia-manual-track-tab') {
    void (async () => {
      await ensureStorageLoaded();
      const tabs = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      const tab = tabs?.[0];
      if (!tab || typeof tab.id !== 'number') {
        sendResponse({ ok: false, error: 'Tab aktif tidak ditemukan' });
        return;
      }
      const rec = getTabRecord(tab.id);
      rec.title = String(tab.title || rec.title || 'Sesi Browser').slice(0, 300);
      rec.url = String(tab.url || rec.url || '').slice(0, 500);
      rec.category = String(message.category || rec.category || 'manga');
      rec.mode = 'reading';
      rec.active = true;
      rec.manualPinned = true;
      rec.pageTs = Date.now();
      rec.updatedAt = Date.now();
      await runTicker();
      sendResponse({ ok: true, liveSession });
    })();
    return true;
  }

  if (message.type === 'philia-update-settings') {
    void (async () => {
      await ensureStorageLoaded();
      settings = { ...settings, ...(message.settings || {}) };
      await persistLiveAndPending();
      sendResponse({ ok: true, settings });
    })();
    return true;
  }

  if (message.type === 'philia-media-state') {
    localRequest(AGENT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message.payload || {}),
    })
      .then((res) => sendResponse({ ok: res.ok }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'philia-local-request') {
    const method = String(message.method || 'GET').toUpperCase();
    const headers =
      message.headers && typeof message.headers === 'object'
        ? message.headers
        : {};
    const options = { method, headers };
    if (typeof message.body === 'string' && method !== 'GET' && method !== 'HEAD') {
      options.body = message.body;
    }
    localRequest(String(message.url || ''), options).then(sendResponse);
    return true;
  }

  return false;
});
