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
