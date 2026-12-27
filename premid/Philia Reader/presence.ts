interface PhiliaPresenceMetadata {
  active?: boolean;
  title?: string;
  chapter?: number;
  totalChapters?: number;
  state?: 'reading' | 'paused';
  startTimestamp?: number;
  coverUrl?: string;
}

declare global {
  interface Window {
    __PHILIA_PRESENCE__?: PhiliaPresenceMetadata;
  }
}

const DEFAULT_LOGO =
  'https://cdn.discordapp.com/app-assets/1577000048607105204/1586750966890234121.png';

const presence = new Presence({
  clientId: '1577000048607105204',
});

function readPhiliaPresence(): PhiliaPresenceMetadata | null {
  try {
    const direct = window.__PHILIA_PRESENCE__;
    if (direct && typeof direct === 'object') {
      return direct;
    }
  } catch {
    // ignore cross-world read error
  }

  try {
    const el = document.getElementById('philia-presence-bridge');
    const raw = el?.getAttribute('data-philia-presence');
    if (raw) {
      const parsed = JSON.parse(raw) as PhiliaPresenceMetadata;
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    }
  } catch {
    // ignore malformed metadata JSON
  }

  return null;
}

presence.on('UpdateData', async () => {
  const data = readPhiliaPresence();
  if (!data || data.active !== true) {
    presence.clearActivity();
    return;
  }

  const isReading = data.state !== 'paused';
  const statusLabel = isReading ? 'Reading' : 'Paused';
  const chapter =
    typeof data.chapter === 'number' && Number.isFinite(data.chapter) && data.chapter > 0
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

  const cover =
    typeof data.coverUrl === 'string' && data.coverUrl.trim().startsWith('https://')
      ? data.coverUrl.trim()
      : DEFAULT_LOGO;

  const presenceData: PresenceData = {
    details: (data.title || 'Philia Reader').trim().slice(0, 128),
    state: stateText,
    largeImageKey: cover,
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

  presence.setActivity(presenceData);
});
