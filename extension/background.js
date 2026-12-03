/* Philia Tracker - background service worker
 * 1) Meneruskan status pemutaran video ke agent lokal.
 * 2) Jembatan request ke localhost (AnkiConnect / agent) supaya tidak kena
 *    blokir "Local Network Access" di Chrome 141+.
 */
const AGENT_URL = 'http://127.0.0.1:41937/media-state';
const LOCAL_URL_RE = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i;
const FETCH_TIMEOUT_MS = 15000;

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

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message) return false;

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
      message.headers && typeof message.headers === 'object' ? message.headers : {};
    const options = { method, headers };
    if (typeof message.body === 'string' && method !== 'GET' && method !== 'HEAD') {
      options.body = message.body;
    }
    localRequest(String(message.url || ''), options).then(sendResponse);
    return true;
  }

  return false;
});
