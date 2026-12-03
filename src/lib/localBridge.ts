/**
 * Jembatan ke ekstensi Philia (postMessage <-> background service worker).
 *
 * Dipakai supaya web tetap bisa memanggil 127.0.0.1:8765 (AnkiConnect) dan
 * 127.0.0.1:41937 (agent) walau browser memblokir "local network access"
 * (Chrome 141+). Ekstensi punya host permission jadi tidak kena blokir.
 */

const WEB_SOURCE = 'philia-tracker-web';
const EXT_SOURCE = 'philia-extension';

export interface BridgeResponse {
  ok: boolean;
  status?: number;
  text?: string;
  error?: string;
}

interface PendingResolver {
  resolve: (value: BridgeResponse | null) => void;
}

const waiters = new Map<string, PendingResolver>();
let listening = false;
let available: boolean | null = null;
let lastCheck = 0;

function isLoopbackUrl(url: string): boolean {
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(url);
}

function ensureListener(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as
      | { source?: string; kind?: string; id?: string }
      | null;
    if (!data || data.source !== EXT_SOURCE) return;
    const id = data.id;
    if (!id) return;
    const waiter = waiters.get(id);
    if (!waiter) return;
    waiters.delete(id);
    waiter.resolve(data as unknown as BridgeResponse);
  });
}

function send(payload: Record<string, unknown>, timeoutMs: number): Promise<BridgeResponse | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  ensureListener();
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiters.delete(id);
      resolve(null);
    }, timeoutMs);

    waiters.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
    });

    window.postMessage({ source: WEB_SOURCE, id, ...payload }, window.location.origin);
  });
}

/** Cek apakah ekstensi Philia terpasang (di-cache sebentar). */
export async function hasPhiliaExtension(force = false): Promise<boolean> {
  if (available === true && !force) return true;
  if (available === false && !force && Date.now() - lastCheck < 30_000) {
    return false;
  }
  const res = await send({ kind: 'ping' }, 800);
  lastCheck = Date.now();
  available = Boolean(res && res.ok);
  return available;
}

/**
 * Jalankan request ke localhost lewat ekstensi.
 * Mengembalikan null kalau ekstensi tidak ada / tidak menjawab.
 */
export async function bridgeFetch(
  url: string,
  init?: RequestInit,
  timeoutMs = 15_000
): Promise<BridgeResponse | null> {
  if (!isLoopbackUrl(url)) return null;
  if (!(await hasPhiliaExtension())) return null;

  const headers: Record<string, string> = {};
  const rawHeaders = init?.headers;
  if (rawHeaders) {
    if (rawHeaders instanceof Headers) {
      rawHeaders.forEach((value, key) => {
        headers[key] = value;
      });
    } else if (Array.isArray(rawHeaders)) {
      for (const [key, value] of rawHeaders) headers[key] = value;
    } else {
      Object.assign(headers, rawHeaders as Record<string, string>);
    }
  }

  const body =
    typeof init?.body === 'string' ? init.body : undefined;

  return send(
    {
      kind: 'http',
      url,
      method: init?.method || 'GET',
      headers,
      body,
    },
    timeoutMs
  );
}
