export const PHILIA_PRESENCE_BRIDGE_ID = 'philia-presence-bridge';
export const PHILIA_PRESENCE_EVENT = 'philia:presence-updated';

export interface PhiliaReaderPresencePayload {
  active: boolean;
  title?: string;
  chapter?: number;
  totalChapters?: number;
  state?: 'reading' | 'paused';
  startTimestamp?: number;
  coverUrl?: string;
}

declare global {
  interface Window {
    __PHILIA_PRESENCE__?: PhiliaReaderPresencePayload;
  }
}

export function sanitizeHttpsCoverUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (
    trimmed.startsWith('/') &&
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:'
  ) {
    return `${window.location.origin}${trimmed}`;
  }
  return undefined;
}

function ensurePresenceBridgeElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;

  let el = document.getElementById(PHILIA_PRESENCE_BRIDGE_ID);
  if (el) return el;

  const parent = document.body || document.documentElement;
  if (!parent) return null;

  el = document.createElement('div');
  el.id = PHILIA_PRESENCE_BRIDGE_ID;
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true');
  el.style.display = 'none';
  parent.appendChild(el);
  return el;
}

function writePresenceSnapshot(payload: PhiliaReaderPresencePayload): void {
  window.__PHILIA_PRESENCE__ = payload;

  // Keep the DOM attribute in sync every time. PreMiD/content scripts may run
  // in an isolated world where window.__PHILIA_PRESENCE__ is not visible, but
  // the shared DOM node and its attribute are.
  const el = ensurePresenceBridgeElement();
  if (el) {
    try {
      el.setAttribute('data-philia-presence', JSON.stringify(payload));
    } catch {
      // ignore serialization error
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PHILIA_PRESENCE_EVENT, { detail: payload })
    );
  }
}

export function publishReaderPresence(
  payload: PhiliaReaderPresencePayload
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  writePresenceSnapshot(payload);
}

export function clearReaderPresence(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // Keep the hidden bridge node in the DOM with an explicit inactive payload
  // so PreMiD's DOM reader and the extension bridge always see a consistent
  // latest state (active: false) instead of racing against node removal.
  writePresenceSnapshot({ active: false });
}
