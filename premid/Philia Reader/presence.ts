interface PhiliaPresenceMetadata {
  active?: boolean;
  title?: string;
  chapter?: number;
  totalChapters?: number;
  state?: 'reading' | 'paused';
  startTimestamp?: number;
  coverUrl?: string;
}

const DEFAULT_LOGO = 'https://philiatracker.my.id/philia-reader-logo.png';
const BRIDGE_ELEMENT_ID = 'philia-presence-bridge';
const LOG_PREFIX = '[Philia Reader Presence]';

const presence = new Presence({
  clientId: '1577000048607105204',
});

let lastLoggedSignature = '';

function parsePresenceJson(raw: string | null): PhiliaPresenceMetadata | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as PhiliaPresenceMetadata;
    }
  } catch {
    // ignore malformed metadata JSON
  }
  return null;
}

function readPhiliaPresence(): {
  data: PhiliaPresenceMetadata | null;
  source: 'dom' | 'window' | 'none';
} {
  // 1) DOM bridge first: it is shared between the page and the isolated world
  // used by PreMiD's content script, so window.__PHILIA_PRESENCE__ is not
  // always visible there.
  try {
    const el = document.getElementById(BRIDGE_ELEMENT_ID);
    const fromDom = parsePresenceJson(
      el?.getAttribute('data-philia-presence') ?? null
    );
    if (fromDom) return { data: fromDom, source: 'dom' };
  } catch {
    // ignore DOM read errors
  }

  // 2) Fallback: page global, when the presence runs in the main world.
  try {
    const direct = (
      window as unknown as { __PHILIA_PRESENCE__?: unknown }
    ).__PHILIA_PRESENCE__;
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return { data: direct as PhiliaPresenceMetadata, source: 'window' };
    }
  } catch {
    // ignore cross-world read errors
  }

  return { data: null, source: 'none' };
}

function normalizeCoverUrl(raw?: string): string {
  if (typeof raw !== 'string') return DEFAULT_LOGO;
  const trimmed = raw.trim();
  if (!trimmed || !/^https:\/\//i.test(trimmed)) return DEFAULT_LOGO;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return DEFAULT_LOGO;
    return trimmed;
  } catch {
    return DEFAULT_LOGO;
  }
}

presence.on('UpdateData', async () => {
  const { data, source } = readPhiliaPresence();

  if (!data || data.active !== true) {
    const reason = data ? 'active=false' : 'no-data';
    const clearSignature = `clear:${reason}`;
    if (clearSignature !== lastLoggedSignature) {
      lastLoggedSignature = clearSignature;
      console.debug(`${LOG_PREFIX} clearActivity (${reason})`);
    }
    presence.clearActivity();
    return;
  }

  const isReading = data.state !== 'paused';
  const statusLabel = isReading ? 'Reading' : 'Paused';
  const chapter =
    typeof data.chapter === 'number' &&
    Number.isFinite(data.chapter) &&
    data.chapter > 0
      ? Math.floor(data.chapter)
      : 0;
  const totalChapters =
    typeof data.totalChapters === 'number' &&
    Number.isFinite(data.totalChapters) &&
    data.totalChapters > 0
      ? Math.floor(data.totalChapters)
      : 0;

  let stateText = statusLabel;
  if (chapter > 0 && totalChapters > 0) {
    stateText = `Bab ${chapter}/${totalChapters} · ${statusLabel}`;
  } else if (chapter > 0) {
    stateText = `Bab ${chapter} · ${statusLabel}`;
  }

  const title =
    typeof data.title === 'string' && data.title.trim()
      ? data.title.trim()
      : 'Philia Reader';

  const presenceData: PresenceData = {
    details: title.slice(0, 128),
    state: stateText.slice(0, 128),
    largeImageKey: normalizeCoverUrl(data.coverUrl),
    largeImageText: 'Philia Reader',
  };

  if (
    isReading &&
    typeof data.startTimestamp === 'number' &&
    Number.isFinite(data.startTimestamp) &&
    data.startTimestamp > 0
  ) {
    presenceData.startTimestamp =
      data.startTimestamp > 1e12
        ? Math.floor(data.startTimestamp / 1000)
        : Math.floor(data.startTimestamp);
  }

  const signature = `${source}|${JSON.stringify(presenceData)}`;
  if (signature !== lastLoggedSignature) {
    lastLoggedSignature = signature;
    console.debug(`${LOG_PREFIX} setActivity`, presenceData, `(source: ${source})`);
  }

  try {
    await presence.setActivity(presenceData);
  } catch (err) {
    console.debug(`${LOG_PREFIX} setActivity failed`, err);
  }
});
