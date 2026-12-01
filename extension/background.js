/* Philia Tracker — background service worker
 * Meneruskan status video ke agent lokal tanpa masalah CORS halaman.
 */
const AGENT_URL = 'http://127.0.0.1:41937/media-state';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== 'philia-media-state') return false;
  fetch(AGENT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message.payload || {}),
  })
    .then(() => sendResponse({ ok: true }))
    .catch(() => sendResponse({ ok: false }));
  return true;
});
