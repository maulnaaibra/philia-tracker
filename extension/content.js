/* Philia Tracker Extension v2.1 - Content Script
 * 1) Semua frame (termasuk iframe pemutar anime): melacak <video> playing.
 * 2) Top frame (Bettermelon watch): parsing animeId + episode + judul untuk auto-sync.
 * 3) Top frame (non-Philia): deteksi situs anime/manga/novel, hitung karakter &
 *    kata Jepang live (Intl.Segmenter), deteksi OCR Mokuro/Manatan/clipboard, dan
 *    tampilkan Floating HUD pill yang bisa digeser & disimpan 1-klik.
 * 4) Top frame (halaman Philia): jembatan postMessage <-> service worker.
 */

const EXT_VERSION =
  (typeof chrome !== 'undefined' &&
    chrome.runtime &&
    chrome.runtime.getManifest &&
    chrome.runtime.getManifest().version) ||
  '2.7.3';

const BLOCKED_HOST_RE =
  /(^|\.)(discord\.com|discordapp\.com|whatsapp\.com|telegram\.org|slack\.com|teams\.microsoft\.com|meet\.google\.com|zoom\.us|messenger\.com|facebook\.com|instagram\.com|threads\.net|x\.com|twitter\.com|tiktok\.com|reddit\.com|linkedin\.com|pinterest\.com|github\.com|gitlab\.com|bitbucket\.org|cloudflare\.com|supabase\.com|supabase\.co|vercel\.com|netlify\.com|render\.com|railway\.app|mail\.google\.com|docs\.google\.com|drive\.google\.com|sheets\.google\.com|slides\.google\.com|calendar\.google\.com|gemini\.google\.com|chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|perplexity\.ai|notion\.so|figma\.com|canva\.com|trello\.com|linear\.app|stackoverflow\.com|npmjs\.com|bing\.com|duckduckgo\.com|search\.brave\.com|shopee\.co\.id|tokopedia\.com|lazada\.co\.id|bukalapak\.com|blibli\.com|philiatracker\.my\.id)$/i;

function isBlockedTopHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h === '127.0.0.1') return true;
  if (/^(www\.)?google\.(com|co\.id|co\.jp)$/i.test(h)) return true;
  return BLOCKED_HOST_RE.test(h);
}

function detectBrowserName() {
  const ua = navigator.userAgent || '';
  if (/Edg\//i.test(ua)) return 'edge';
  if (/OPR\//i.test(ua)) return 'opera';
  if (/Firefox\//i.test(ua)) return 'firefox';
  if (typeof navigator.brave !== 'undefined' || /Brave/i.test(ua)) {
    return 'brave';
  }
  return 'chrome';
}

/* ---------------- 1. Video Frame Detector (all_frames: true) ---------------- */
(() => {
  const host = location.hostname;
  const isPhiliaHost =
    /(^|\.)philiatracker\.my\.id$/i.test(host) ||
    ((host === 'localhost' || host === '127.0.0.1') &&
      document.title.toLowerCase().includes('philia tracker'));
  if (isPhiliaHost) return;
  if (window === window.top && isBlockedTopHost(host)) return;

  const browser = detectBrowserName();
  const isYouTubeHost = /(^|\.)(youtube\.com|youtu\.be)$/i.test(host);
  let ytPausedSince = 0;
  let ytClearSent = false;

  function pickVideo() {
    const videos = Array.from(document.querySelectorAll('video'));
    if (!videos.length) return null;
    return (
      videos.find(
        (v) => !v.paused && !v.ended && v.readyState >= 2 && v.currentTime > 0
      ) || videos[0]
    );
  }

  function sendYouTubeClear(reason) {
    if (!isYouTubeHost || ytClearSent) return;
    ytClearSent = true;
    try {
      chrome.runtime.sendMessage({
        type: 'philia-youtube-rpc-clear',
        reason: reason || 'youtube-idle',
      });
    } catch {
      // extension context invalidated
    }
  }

  let lastSig = '';
  let lastYtActiveState = null;
  function reportVideo(force = false) {
    const video = pickVideo();
    const paused = !video || Boolean(video.paused || video.ended || video.readyState < 2);
    const hidden = Boolean(document.hidden);
    const playing = isYouTubeHost ? Boolean(!paused && !hidden) : !paused;

    if (isYouTubeHost) {
      if (paused || hidden) {
        if (!ytPausedSince) ytPausedSince = Date.now();
        // Immediately stop YouTube RPC heartbeat and clear when paused or hidden
        sendYouTubeClear(hidden ? 'hidden' : 'paused');
        const ytStateKey = `${playing}|${paused}|${hidden}`;
        if (!force && ytStateKey === lastYtActiveState) {
          return;
        }
        lastYtActiveState = ytStateKey;
      } else {
        ytPausedSince = 0;
        ytClearSent = false;
        lastYtActiveState = `${playing}|${paused}|${hidden}`;
      }
    }

    const sig = `${playing}|${paused}|${hidden}|${video ? Math.floor(video.currentTime) : -1}`;
    if (!force && sig === lastSig && !playing) return;
    lastSig = sig;
    try {
      chrome.runtime.sendMessage({
        type: 'philia-frame-video',
        payload: {
          playing,
          paused,
          hidden,
          time: video ? Number(video.currentTime) || 0 : 0,
          duration:
            video && Number.isFinite(video.duration)
              ? Number(video.duration)
              : 0,
          title: document.title || '',
          url: location.href,
          browser,
        },
      });
    } catch {
      // extension context invalidated
    }
  }

  document.addEventListener(
    'play',
    (e) => {
      if (e.target && e.target.tagName === 'VIDEO') reportVideo(true);
    },
    true
  );
  document.addEventListener(
    'pause',
    (e) => {
      if (e.target && e.target.tagName === 'VIDEO') reportVideo(true);
    },
    true
  );
  document.addEventListener(
    'ended',
    (e) => {
      if (e.target && e.target.tagName === 'VIDEO') reportVideo(true);
    },
    true
  );
  document.addEventListener('visibilitychange', () => reportVideo(true));
  window.addEventListener('pagehide', () => {
    if (isYouTubeHost) {
      sendYouTubeClear('pagehide');
    }
  });

  setInterval(() => reportVideo(false), 3000);
  reportVideo(true);
})();

/* ---------------- 2. Top-Frame Manga/Reader/Site Tracker + HUD ---------------- */
(() => {
  if (window !== window.top) return;

  const host = location.hostname.toLowerCase();
  const isPhiliaSite =
    /(^|\.)philiatracker\.my\.id$/i.test(host) ||
    host === 'localhost' ||
    host === '127.0.0.1';

  if (isPhiliaSite) {
    const WEB_SOURCE = 'philia-tracker-web';
    const EXT_SOURCE = 'philia-extension';

    try {
      document.documentElement.setAttribute('data-philia-ext-anki', 'true');
      document.documentElement.setAttribute('data-philia-ext-version', EXT_VERSION);
    } catch {
      // ignore DOM attribute errors
    }

    function reply(payload) {
      window.postMessage({ source: EXT_SOURCE, ...payload }, location.origin);
    }

    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      const data = event.data;
      if (data && data.type === 'PHILIA_ANKI_REQUEST' && data.id) {
        try {
          chrome.runtime.sendMessage(
            {
              action: 'ankiConnectRequest',
              ankiAction: data.ankiAction || data.action,
              params: data.params && typeof data.params === 'object' ? data.params : {},
              version: Number(data.version) || 6,
              url: data.url || 'http://127.0.0.1:8765',
              apiKey: data.apiKey,
              timeoutMs: data.timeoutMs,
            },
            (res) => {
              if (chrome.runtime.lastError) {
                window.postMessage(
                  {
                    type: 'PHILIA_ANKI_RESPONSE',
                    id: data.id,
                    ok: false,
                    error: chrome.runtime.lastError.message,
                  },
                  location.origin
                );
                return;
              }
              window.postMessage(
                {
                  type: 'PHILIA_ANKI_RESPONSE',
                  id: data.id,
                  ...(res || {
                    ok: false,
                    error: 'Tidak ada respons dari ekstensi Philia',
                  }),
                },
                location.origin
              );
            }
          );
        } catch (err) {
          window.postMessage(
            {
              type: 'PHILIA_ANKI_RESPONSE',
              id: data.id,
              ok: false,
              error: String(err),
            },
            location.origin
          );
        }
        return;
      }

      if (!data || data.source !== WEB_SOURCE) return;

      if (data.kind === 'ping') {
        reply({ kind: 'pong', ok: true, id: data.id, version: EXT_VERSION });
        return;
      }

      const passthroughTypes = {
        'get-live-state': 'philia-get-live-state',
        'flush-live-session': 'philia-flush-session',
        'claim-ext-logs': 'philia-claim-logs',
        'claim-ext-episodes': 'philia-claim-episodes',
      };

      if (data.kind && passthroughTypes[data.kind]) {
        try {
          chrome.runtime.sendMessage(
            { type: passthroughTypes[data.kind] },
            (res) => {
              if (chrome.runtime.lastError) {
                reply({
                  kind: `${data.kind}-response`,
                  id: data.id,
                  ok: false,
                  error: chrome.runtime.lastError.message,
                });
                return;
              }
              reply({
                kind: `${data.kind}-response`,
                id: data.id,
                ...(res || { ok: false }),
              });
            }
          );
        } catch (err) {
          reply({
            kind: `${data.kind}-response`,
            id: data.id,
            ok: false,
            error: String(err),
          });
        }
        return;
      }

      if (data.kind === 'ack-ext-logs') {
        try {
          chrome.runtime.sendMessage(
            { type: 'philia-ack-logs', ids: data.ids || [] },
            (res) => {
              reply({
                kind: 'ack-ext-logs-response',
                id: data.id,
                ...(res || { ok: true }),
              });
            }
          );
        } catch {
          reply({ kind: 'ack-ext-logs-response', id: data.id, ok: false });
        }
        return;
      }

      if (data.kind === 'ack-ext-episodes') {
        try {
          chrome.runtime.sendMessage(
            { type: 'philia-ack-episodes', ids: data.ids || [] },
            (res) => {
              reply({
                kind: 'ack-ext-episodes-response',
                id: data.id,
                ...(res || { ok: true }),
              });
            }
          );
        } catch {
          reply({ kind: 'ack-ext-episodes-response', id: data.id, ok: false });
        }
        return;
      }

      if (data.kind === 'ankiconnect-store-media' && data.id) {
        try {
          chrome.runtime.sendMessage(
            {
              type: 'philia-ankiconnect-store-media',
              url: data.url,
              mediaUrl: data.mediaUrl,
              mediaKind: data.mediaKind,
              filenamePrefix: data.filenamePrefix,
              apiKey: data.apiKey,
              timeoutMs: data.timeoutMs,
            },
            (res) => {
              if (chrome.runtime.lastError) {
                reply({
                  kind: 'ankiconnect-store-media-response',
                  id: data.id,
                  ok: false,
                  error: chrome.runtime.lastError.message,
                });
                return;
              }
              reply({
                kind: 'ankiconnect-store-media-response',
                id: data.id,
                ...(res || { ok: false, error: 'Tidak ada respons dari background' }),
              });
            }
          );
        } catch (err) {
          reply({
            kind: 'ankiconnect-store-media-response',
            id: data.id,
            ok: false,
            error: String(err),
          });
        }
        return;
      }

      if (data.kind === 'ankiconnect' && data.id) {
        try {
          chrome.runtime.sendMessage(
            {
              type: 'philia-ankiconnect-request',
              url: data.url,
              action: data.action,
              params: data.params,
              apiKey: data.apiKey,
              timeoutMs: data.timeoutMs,
            },
            (res) => {
              if (chrome.runtime.lastError) {
                reply({
                  kind: 'ankiconnect-response',
                  id: data.id,
                  ok: false,
                  error: chrome.runtime.lastError.message,
                });
                return;
              }
              reply({
                kind: 'ankiconnect-response',
                id: data.id,
                ...(res || { ok: false, error: 'Tidak ada respons' }),
              });
            }
          );
        } catch (err) {
          reply({
            kind: 'ankiconnect-response',
            id: data.id,
            ok: false,
            error: String(err),
          });
        }
        return;
      }

      if (data.kind !== 'http' || !data.id) return;

      try {
        chrome.runtime.sendMessage(
          {
            type: 'philia-local-request',
            url: data.url,
            method: data.method,
            headers: data.headers,
            body: data.body,
            timeoutMs: data.timeoutMs,
          },
          (res) => {
            if (chrome.runtime.lastError) {
              reply({
                kind: 'http-response',
                id: data.id,
                ok: false,
                error: chrome.runtime.lastError.message,
              });
              return;
            }
            reply({
              kind: 'http-response',
              id: data.id,
              ...(res || { ok: false, error: 'Tidak ada respons' }),
            });
          }
        );
      } catch (err) {
        reply({
          kind: 'http-response',
          id: data.id,
          ok: false,
          error: String(err),
        });
      }
    });
    return;
  }

  // ---- Non-Philia Site: Live Video + Manga/Reading Counter & Floating HUD ----
  const browser = detectBrowserName();
  const JP_CHAR_RE =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
  const WORD_LIKE_RE =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}0-9a-zA-Z]/;

  let segmenter = null;
  try {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
    }
  } catch {
    segmenter = null;
  }

  function countJaStats(text) {
    const raw = String(text || '');
    const chars = (raw.match(JP_CHAR_RE) || []).length;
    if (!chars) return { chars: 0, words: 0 };
    let words = 0;
    if (segmenter) {
      for (const seg of segmenter.segment(raw)) {
        if (seg.isWordLike && WORD_LIKE_RE.test(seg.segment)) {
          words += 1;
        }
      }
    } else {
      words = Math.max(1, Math.round(chars / 2.6));
    }
    return { chars, words };
  }

  const SITE_RULES = [
    { re: /bettermelon/i, site: 'bettermelon', label: 'Bettermelon', category: 'anime', mode: 'video' },
    { re: /samehadaku/i, site: 'samehadaku', label: 'Samehadaku', category: 'anime', mode: 'video' },
    { re: /anoboy/i, site: 'bettermelon', label: 'Anoboy', category: 'anime', mode: 'video' },
    { re: /animelon|crunchyroll|hianime|miruro|animepahe|aniwatch|aniwave|gogoanime|otakudesu|kuramanime|kusonime|nontonanimeid/i, site: 'browser', label: 'Anime Stream', category: 'anime', mode: 'video' },
    { re: /netflix|disneyplus|primevideo|vidio\.com|iq\.com|wetv\.vip|viu\.com/i, site: 'netflix', label: 'Streaming', category: 'anime', mode: 'video' },
    { re: /music\.youtube/i, site: 'youtube', label: 'YouTube Music', category: 'audio', mode: 'video' },
    { re: /youtube|youtu\.be/i, site: 'youtube', label: 'YouTube', category: 'video', mode: 'video' },
    { re: /twitch\.tv|kick\.com/i, site: 'twitch', label: 'Live Stream', category: 'video', mode: 'video' },
    { re: /nicovideo|niconico/i, site: 'browser', label: 'Niconico', category: 'video', mode: 'video' },
    { re: /bilibili/i, site: 'browser', label: 'Bilibili', category: 'anime', mode: 'video' },
    { re: /abema|tver|viki\.com|dramacool|kissasian|asbplayer/i, site: 'browser', label: 'JP TV / Drama', category: 'video', mode: 'video' },
    { re: /mokuro|manatan/i, site: 'mokuro', label: 'Mokuro OCR', category: 'manga', mode: 'reading' },
    { re: /mangadex/i, site: 'mangadex', label: 'MangaDex', category: 'manga', mode: 'reading' },
    { re: /rawkuma|comick|mangaplus|shonenjump|comic-walker|tonarinoyj|cmoa|pixiv\.net\/user|comic\.pixiv/i, site: 'mangadex', label: 'Manga Reader', category: 'manga', mode: 'reading' },
    { re: /yatsu\.moe/i, site: 'yatsu', label: 'Yatsu Reader', category: 'light_novel', mode: 'reading' },
    { re: /ttsu|epub\.moe|syosetu|kakuyomu|aozora|tmw|satorireader|bookwalker|read\.amazon|nhk\.or\.jp\/news\/easy|pixiv\.net\/novel/i, site: 'reader', label: 'Novel / Reading', category: 'light_novel', mode: 'reading' },
    { re: /open\.spotify|soundcloud\.com|podcasts\.apple\.com|pocketcasts\.com|radiko\.jp|voicy\.jp/i, site: 'spotify', label: 'Audio / Podcast', category: 'audio', mode: 'video' },
    { re: /wanikani|jpdb|bunpro|renshuu|marumori|ankiweb/i, site: 'anki', label: 'SRS Study', category: 'study', mode: 'reading' },
  ];

  function detectSiteProfile() {
    if (isBlockedTopHost(location.hostname)) return null;
    const target = `${location.hostname} ${location.pathname}`;
    for (const rule of SITE_RULES) {
      if (rule.re.test(target)) return rule;
    }
    if (document.querySelector('.textBox, .pageContainer')) {
      return { site: 'mokuro', label: 'Mokuro OCR', category: 'manga', mode: 'reading' };
    }
    return null;
  }

  function cleanPageTitle(rawTitle) {
    return String(rawTitle || '')
      .replace(/^\(\d+\)\s+/, '')
      .replace(/\s+[-—|]\s+(YouTube|Netflix|Crunchyroll|Bettermelon|MangaDex|Google Chrome|Brave|Microsoft Edge|Mozilla Firefox).*$/i, '')
      .trim();
  }

  function extractChapterOrEpisode(text) {
    const mCh = String(text || '').match(/(?:chapter|ch\.?|bab|第\s*)(\d{1,4})(?:\s*[章話話]|[^\d]|$)/i);
    if (mCh) return Number(mCh[1]) || null;
    const mEp = String(text || '').match(/(?:episode|ep\.?|S\d+E)(\d{1,4})/i);
    return mEp ? Number(mEp[1]) || null : null;
  }

  function parseBettermelonWatch() {
    if (!/(^|\.)bettermelon\.ru$/i.test(location.hostname)) return null;
    const match = String(location.pathname || '').match(
      /^\/watch\/(\d+)(?:\/(\d+))?\/?$/i
    );
    if (!match) return null;
    const anilistId = Number(match[1]);
    const episode = Number(match[2] || 1);
    if (!Number.isFinite(anilistId) || anilistId <= 0) return null;
    if (!Number.isFinite(episode) || episode <= 0) return null;
    return {
      anilistId,
      episode,
      mediaId: `bm-${anilistId}`,
    };
  }

  function extractBettermelonAnimeTitle(anilistId) {
    try {
      const scripts = document.querySelectorAll('script:not([src])');
      const needle = `\\"anime\\":{\\"id\\":${anilistId},`;
      for (const sc of scripts) {
        const text = sc.textContent || '';
        const idx = text.indexOf(needle);
        if (idx < 0) continue;
        const segment = text.slice(idx, idx + 1200);
        const tl = segment.match(
          /\\"title\\":\{\\"english\\":\\"([^"\\]*)\\",\\"romaji\\":\\"([^"\\]*)\\"/
        );
        if (tl) {
          const title = (tl[1] || tl[2] || '').trim();
          if (title) return title;
        }
        const romaji = segment.match(/\\"romaji\\":\\"([^"\\]*)\\"/);
        if (romaji && romaji[1].trim()) return romaji[1].trim();
      }
    } catch {
      // ignore parse failures
    }
    try {
      const og = document.querySelector('meta[property="og:title"]');
      const ogContent = og && og.getAttribute('content');
      if (ogContent && ogContent.trim()) return ogContent.trim();
    } catch {
      // ignore
    }
    const docTitle = String(document.title || '')
      .replace(/^\s*\(\d+\)\s*/, '')
      .replace(/\s*[-—|]\s*bettermelon.*$/i, '')
      .trim();
    if (docTitle && docTitle.toLowerCase() !== 'bettermelon') return docTitle;
    return '';
  }

  const seenHashes = new Set();
  let totalCharsRead = 0;
  let totalWordsRead = 0;
  let totalPagesRead = 0;
  let lastSeenPageKey = '';
  let lastInputAt = Date.now();
  let manualPinned = false;
  let hudHiddenByUser = false;

  const bumpActivity = () => {
    lastInputAt = Date.now();
  };
  ['mousemove', 'scroll', 'keydown', 'wheel', 'pointerdown', 'touchstart'].forEach(
    (evt) => {
      window.addEventListener(evt, bumpActivity, { passive: true });
    }
  );

  function addJapaneseTextSample(rawText) {
    const clean = String(rawText || '').trim();
    if (clean.length < 2) return;
    const key = clean.slice(0, 120);
    if (seenHashes.has(key)) return;
    const st = countJaStats(clean);
    if (st.chars < 1) return;
    seenHashes.add(key);
    totalCharsRead += st.chars;
    totalWordsRead += st.words;
    lastInputAt = Date.now();
  }

  // Count copied OCR/Yomitan lookups as read text on manga/novel sites
  document.addEventListener('copy', () => {
    const sel = String(window.getSelection?.()?.toString() || '').trim();
    if (sel) addJapaneseTextSample(sel);
  });

  const READABLE_SELECTORS =
    '.textBox, [class*="textBox"], [class*="ocr"], [data-ocr], .p-novel__text, .widget-episodeBody p, .book-content p, article p, .reader-content p';

  let visibleObserver = null;
  if (typeof IntersectionObserver !== 'undefined') {
    visibleObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
            const text = entry.target.textContent || '';
            addJapaneseTextSample(text);
          }
        }
      },
      { threshold: 0.35 }
    );
  }

  function scanReadableElements() {
    const prof = detectSiteProfile();
    if (!prof || prof.mode !== 'reading') return;
    const nodes = document.querySelectorAll(READABLE_SELECTORS);
    for (const el of nodes) {
      if (el.dataset.philiaObserved === '1') continue;
      el.dataset.philiaObserved = '1';
      if (visibleObserver) {
        visibleObserver.observe(el);
      } else {
        addJapaneseTextSample(el.textContent || '');
      }
    }

    // Track Mokuro / Manga reader page progress
    const pageBadge = document.querySelector(
      '#pageIdxInput, .pageNumber, [class*="page-number"], [aria-label*="Page"]'
    );
    const pageText =
      (pageBadge && ('value' in pageBadge ? pageBadge.value : pageBadge.textContent)) ||
      location.hash ||
      location.pathname;
    const pageMatch = String(pageText || '').match(/(\d{1,4})/);
    if (pageMatch && pageMatch[1] !== lastSeenPageKey) {
      lastSeenPageKey = pageMatch[1];
      totalPagesRead = Math.max(totalPagesRead, Number(pageMatch[1]) || 1);
    }
  }

  const mo = new MutationObserver(() => {
    scanReadableElements();
  });
  if (document.body) {
    mo.observe(document.body, { childList: true, subtree: true });
  }
  scanReadableElements();

  // ---- Shadow-DOM Floating Live HUD Pill ----
  let hudHost = null;
  let hudTitleEl = null;
  let hudMetaEl = null;
  let hudTimerEl = null;
  let hudStatsEl = null;
  let hudCollapsed = false;
  let latestRemoteSession = null;

  function formatSec(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function shouldSuppressHud() {
    if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(location.hostname)) return true;
    try {
      if (document.fullscreenElement) return true;
    } catch {
      // ignore
    }
    const prof = detectSiteProfile();
    if (prof && prof.mode === 'video') return true;
    try {
      const vids = document.querySelectorAll('video');
      for (const v of vids) {
        if (!v.paused && !v.ended && v.readyState >= 2) return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  function removeHudIfPresent() {
    if (hudHost) {
      try {
        hudHost.remove();
      } catch {
        // ignore
      }
      hudHost = null;
      hudTitleEl = null;
      hudMetaEl = null;
      hudTimerEl = null;
      hudStatsEl = null;
    }
    const stray = document.getElementById('philia-live-hud-host');
    if (stray) {
      try {
        stray.remove();
      } catch {
        // ignore
      }
    }
  }

  function ensureHud() {
    if (shouldSuppressHud()) {
      removeHudIfPresent();
      return;
    }
    if (hudHost || hudHiddenByUser || !document.body) return;
    hudHost = document.createElement('div');
    hudHost.id = 'philia-live-hud-host';
    hudHost.style.cssText =
      'position:fixed;bottom:16px;right:16px;z-index:2147483647;font-family:system-ui,-apple-system,sans-serif;';
    const shadow = hudHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .pill {
          background: rgba(11, 18, 28, 0.92);
          color: #f8fafc;
          border: 1px solid rgba(56, 189, 248, 0.35);
          border-radius: 14px;
          padding: 9px 12px;
          box-shadow: 0 10px 28px rgba(0,0,0,0.42);
          backdrop-filter: blur(10px);
          isolation: isolate;
          overflow: hidden;
          min-width: 225px;
          max-width: 300px;
          font-size: 12px;
          user-select: none;
        }
        .row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
        .dot { width:8px; height:8px; border-radius:99px; background:#10b981; display:inline-block; box-shadow:0 0 8px #10b981; }
        .title { font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:175px; }
        .meta { font-size:10px; color:#94a3b8; margin-top:2px; }
        .timer { font-family:monospace; font-weight:800; font-size:14px; color:#38bdf8; }
        .stats { font-size:11px; color:#cbd5e1; margin-top:5px; font-family:monospace; }
        .actions { display:flex; gap:6px; margin-top:7px; }
        button {
          background: rgba(255,255,255,0.08);
          color: #f8fafc;
          border: 1px solid rgba(255,255,255,0.14);
          border-radius: 8px;
          padding: 3px 8px;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }
        button:hover { background: rgba(56, 189, 248, 0.25); }
        button.primary { background: #e11d48; border-color: #e11d48; }
        button.icon { padding: 1px 6px; font-size: 10px; }
      </style>
      <div class="pill" id="pill">
        <div class="row" style="cursor:grab;" id="dragBar">
          <div class="row" style="gap:6px;min-width:0;">
            <span class="dot"></span>
            <span class="title" id="hudTitle">Philia Live</span>
          </div>
          <div class="row" style="gap:4px;">
            <span class="timer" id="hudTimer">00:00</span>
            <button type="button" class="icon" id="btnCollapse">-</button>
            <button type="button" class="icon" id="btnClose">x</button>
          </div>
        </div>
        <div id="hudBody">
          <div class="meta" id="hudMeta">Tracking aktif</div>
          <div class="stats" id="hudStats"></div>
          <div class="actions">
            <button type="button" id="btnPage">+1 Hal</button>
            <button type="button" class="primary" id="btnSave">Simpan ke Log</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(hudHost);

    hudTitleEl = shadow.getElementById('hudTitle');
    hudMetaEl = shadow.getElementById('hudMeta');
    hudTimerEl = shadow.getElementById('hudTimer');
    hudStatsEl = shadow.getElementById('hudStats');
    const hudBody = shadow.getElementById('hudBody');
    const dragBar = shadow.getElementById('dragBar');

    shadow.getElementById('btnCollapse').addEventListener('click', () => {
      hudCollapsed = !hudCollapsed;
      hudBody.style.display = hudCollapsed ? 'none' : 'block';
    });
    shadow.getElementById('btnClose').addEventListener('click', () => {
      hudHiddenByUser = true;
      hudHost?.remove();
      hudHost = null;
    });
    shadow.getElementById('btnPage').addEventListener('click', () => {
      totalPagesRead += 1;
      pushPageState(true);
    });
    shadow.getElementById('btnSave').addEventListener('click', () => {
      try {
        chrome.runtime.sendMessage({ type: 'philia-flush-session' }, () => {
          hudMetaEl.textContent = 'Tersimpan! Cek tab Overview / Activity Philia.';
          totalCharsRead = 0;
          totalWordsRead = 0;
        });
      } catch {
        // ignore
      }
    });

    // Basic drag support
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let origRight = 16;
    let origBottom = 16;
    dragBar.addEventListener('mousedown', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      origRight = parseInt(hudHost.style.right || '16', 10) || 16;
      origBottom = parseInt(hudHost.style.bottom || '16', 10) || 16;
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging || !hudHost) return;
      const dx = startX - e.clientX;
      const dy = startY - e.clientY;
      hudHost.style.right = `${Math.max(8, origRight + dx)}px`;
      hudHost.style.bottom = `${Math.max(8, origBottom + dy)}px`;
    });
    window.addEventListener('mouseup', () => {
      dragging = false;
    });
  }

  function updateHud(stateRes) {
    if (shouldSuppressHud()) {
      removeHudIfPresent();
      return;
    }
    if (!stateRes || !stateRes.settings || stateRes.settings.showHud !== true) {
      removeHudIfPresent();
      return;
    }
    const sess = stateRes.tabSession || stateRes.liveSession;
    if (!sess || !sess.active || sess.mode === 'video') {
      removeHudIfPresent();
      return;
    }
    ensureHud();
    if (!hudHost) return;
    hudHost.style.display = 'block';
    latestRemoteSession = sess;
    if (hudTitleEl) hudTitleEl.textContent = sess.title || cleanPageTitle(document.title);
    if (hudMetaEl) {
      hudMetaEl.textContent = `${sess.site || sess.category} • ${sess.browser || browser}`;
    }
    if (hudTimerEl) {
      hudTimerEl.textContent = formatSec(sess.activeSeconds || 0);
    }
    if (hudStatsEl) {
      const parts = [];
      if (sess.chars > 0) parts.push(`${sess.chars.toLocaleString('id-ID')} kar`);
      if (sess.words > 0) parts.push(`${sess.words.toLocaleString('id-ID')} kata`);
      if (sess.pages > 0) parts.push(`Hal ${sess.pages}`);
      hudStatsEl.textContent = parts.join(' • ');
      hudStatsEl.style.display = parts.length > 0 ? 'block' : 'none';
    }
  }

  function extractLiveThumbnailUrl() {
    try {
      // YouTube SPA: resolve video ID directly from location FIRST so navigation
      // never flashes stale mediaSession/og:image artwork from the previous video.
      const ytHost = location.hostname.toLowerCase();
      if (ytHost.includes('youtube.com')) {
        const vId = new URLSearchParams(location.search).get('v') || '';
        if (/^[a-zA-Z0-9_-]{11}$/.test(vId)) {
          return `https://i.ytimg.com/vi/${vId}/hqdefault.jpg`;
        }
        const segs = location.pathname.split('/').filter(Boolean);
        if (
          (segs[0] === 'shorts' || segs[0] === 'live') &&
          /^[a-zA-Z0-9_-]{11}$/.test(segs[1] || '')
        ) {
          return `https://i.ytimg.com/vi/${segs[1]}/hqdefault.jpg`;
        }
      }
      const msArt = navigator.mediaSession?.metadata?.artwork;
      if (Array.isArray(msArt) && msArt.length > 0) {
        const sorted = [...msArt].filter(
          (a) => a && typeof a.src === 'string' && /^https?:\/\//i.test(a.src)
        );
        sorted.sort((a, b) => {
          const aw = Number(String(a.sizes || '').split('x')[0]) || 0;
          const bw = Number(String(b.sizes || '').split('x')[0]) || 0;
          return bw - aw;
        });
        if (sorted[0]?.src) return sorted[0].src.slice(0, 580);
      }
      const og = document.querySelector(
        'meta[property="og:image"], meta[name="twitter:image"], meta[property="og:image:secure_url"]'
      );
      const ogUrl = og?.getAttribute('content') || '';
      if (/^https?:\/\//i.test(ogUrl)) return ogUrl.slice(0, 580);
    } catch {
      // ignore DOM/metadata errors
    }
    return '';
  }

  function pushPageState(forceRefreshHud = false) {
    scanReadableElements();
    const prof = detectSiteProfile();
    if (!prof && !manualPinned) return;
    const isYouTube = prof?.site === 'youtube';
    let ytVideoPlaying = true;
    if (isYouTube) {
      const vids = Array.from(document.querySelectorAll('video'));
      ytVideoPlaying = vids.some((v) => !v.paused && !v.ended && v.readyState >= 2);
    }
    const isActive =
      !document.hidden &&
      (!isYouTube || ytVideoPlaying) &&
      Date.now() - lastInputAt < 65000;
    if (isYouTube && !isActive) {
      try {
        chrome.runtime.sendMessage({
          type: 'philia-youtube-rpc-clear',
          reason: document.hidden ? 'hidden' : 'paused',
        });
      } catch {
        // extension invalidated
      }
    }
    const bettermelon = parseBettermelonWatch();
    const bettermelonTitle = bettermelon
      ? extractBettermelonAnimeTitle(bettermelon.anilistId)
      : '';
    const cleanTitle = bettermelon
      ? bettermelonTitle || 'Bettermelon'
      : cleanPageTitle(document.title);
    const num = bettermelon
      ? bettermelon.episode
      : extractChapterOrEpisode(`${cleanTitle} ${location.pathname}`);
    const liveThumbUrl = extractLiveThumbnailUrl();
    const payload = {
      url: location.href,
      thumbnailUrl: liveThumbUrl || null,
      title: cleanTitle,
      browser,
      site: prof?.site || 'browser',
      category: prof?.category || 'manga',
      mode: prof?.mode || 'reading',
      active: isActive,
      chars: totalCharsRead,
      words: totalWordsRead,
      pages: totalPagesRead,
      episode: bettermelon
        ? bettermelon.episode
        : prof?.category === 'anime'
          ? num
          : null,
      chapter: prof?.category === 'manga' || prof?.category === 'light_novel' ? num : null,
      manualPinned,
      anilistId: bettermelon ? bettermelon.anilistId : null,
      mediaId: bettermelon ? bettermelon.mediaId : null,
      watchTitle: bettermelonTitle || null,
    };

    try {
      chrome.runtime.sendMessage({ type: 'philia-page-state', payload });
      if (forceRefreshHud || isActive) {
        chrome.runtime.sendMessage({ type: 'philia-get-live-state' }, (res) => {
          if (!chrome.runtime.lastError && res) updateHud(res);
        });
      }
    } catch {
      // extension invalidated
    }
  }

  setInterval(() => pushPageState(false), 3500);
  setInterval(() => {
    if (latestRemoteSession && latestRemoteSession.active && hudTimerEl) {
      latestRemoteSession.activeSeconds =
        (latestRemoteSession.activeSeconds || 0) + 1;
      hudTimerEl.textContent = formatSec(latestRemoteSession.activeSeconds);
    }
  }, 1000);

  document.addEventListener('fullscreenchange', () => {
    if (shouldSuppressHud()) removeHudIfPresent();
  });
  document.addEventListener('yt-navigate-start', removeHudIfPresent, true);
  window.addEventListener('pagehide', removeHudIfPresent);
  document.addEventListener('visibilitychange', () => pushPageState(true));
  if (shouldSuppressHud()) removeHudIfPresent();
  pushPageState(true);
})();
