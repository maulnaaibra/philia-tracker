/* Philia Tracker — content script
 * Mengirim status video yang sedang diputar ke agent lokal.
 */
(() => {
  const AGENT_URL = 'http://127.0.0.1:41937/media-state';

  function pickVideo() {
    const videos = Array.from(document.querySelectorAll('video'));
    if (!videos.length) return null;
    return (
      videos.find(
        (v) => !v.paused && !v.ended && v.readyState >= 2 && v.currentTime > 0
      ) || videos[0]
    );
  }

  function collect() {
    const video = pickVideo();
    const playing = Boolean(
      video && !video.paused && !video.ended && video.readyState >= 2
    );
    return {
      playing,
      title: document.title,
      url: location.href,
      time: video ? Number(video.currentTime) || 0 : 0,
      duration:
        video && Number.isFinite(video.duration) ? Number(video.duration) : 0,
      ts: Date.now(),
    };
  }

  let lastSignature = '';

  function report(force = false) {
    const payload = collect();
    const signature = `${payload.playing}|${payload.title}|${Math.floor(
      payload.time
    )}`;
    if (!force && signature === lastSignature) return;
    lastSignature = signature;
    try {
      chrome.runtime.sendMessage({ type: 'philia-media-state', payload });
    } catch {
      // extension context invalidated
    }
  }

  setInterval(() => report(false), 4000);
  document.addEventListener('visibilitychange', () => report(true));
  window.addEventListener('beforeunload', () => report(true));
  report(true);
})();

/* ------------------------------------------------------------------
 * Jembatan AnkiConnect / agent untuk halaman web Philia Tracker.
 * Halaman mengirim postMessage, lalu diteruskan ke service worker
 * (punya izin host ke 127.0.0.1) supaya tidak kena blokir local network.
 * ------------------------------------------------------------------ */
(() => {
  const host = location.hostname;
  const isPhiliaSite =
    /(^|\.)philiatracker\.my\.id$/i.test(host) ||
    host === 'localhost' ||
    host === '127.0.0.1';
  if (!isPhiliaSite) return;

  const WEB_SOURCE = 'philia-tracker-web';
  const EXT_SOURCE = 'philia-extension';
  const EXT_VERSION = '1.1.0';

  function reply(payload) {
    window.postMessage({ source: EXT_SOURCE, ...payload }, location.origin);
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== WEB_SOURCE) return;

    if (data.kind === 'ping') {
      reply({ kind: 'pong', ok: true, id: data.id, version: EXT_VERSION });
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
})();