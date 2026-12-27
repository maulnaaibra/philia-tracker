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

export function publishReaderPresence(
  payload: PhiliaReaderPresencePayload
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  window.__PHILIA_PRESENCE__ = payload;

  let el = document.getElementById(PHILIA_PRESENCE_BRIDGE_ID);
  if (!el) {
    el = document.createElement('div');
    el.id = PHILIA_PRESENCE_BRIDGE_ID;
    el.hidden = true;
    el.setAttribute('aria-hidden', 'true');
    el.style.display = 'none';
    document.body.appendChild(el);
  }

  try {
    el.setAttribute('data-philia-presence', JSON.stringify(payload));
  } catch {
    // ignore serialization error
  }

  window.dispatchEvent(
    new CustomEvent(PHILIA_PRESENCE_EVENT, { detail: payload })
  );
}

export function clearReaderPresence(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const inactive: PhiliaReaderPresencePayload = { active: false };
  window.__PHILIA_PRESENCE__ = inactive;

  const el = document.getElementById(PHILIA_PRESENCE_BRIDGE_ID);
  if (el) {
    try {
      el.setAttribute('data-philia-presence', JSON.stringify(inactive));
    } catch {
      // ignore serialization error
    }
    window.dispatchEvent(
      new CustomEvent(PHILIA_PRESENCE_EVENT, { detail: inactive })
    );
    el.removeAttribute('data-philia-presence');
    el.remove();
  } else {
    window.dispatchEvent(
      new CustomEvent(PHILIA_PRESENCE_EVENT, { detail: inactive })
    );
  }

  delete window.__PHILIA_PRESENCE__;
}
