export const DEFAULT_VOICEVOX_URL = 'http://127.0.0.1:50021';
export const VOICEVOX_CONFIG_KEY = 'philia_kaiwa_voicevox_v1';

export type KaiwaTtsEngine = 'browser' | 'voicevox';

export interface VoicevoxStyleOption {
  id: number;
  speakerName: string;
  styleName: string;
  label: string;
}

export interface VoicevoxConfig {
  engine: KaiwaTtsEngine;
  url: string;
  speakerId: number;
  speedScale: number;
  cachedStyles: VoicevoxStyleOption[];
}

export const DEFAULT_VOICEVOX_CONFIG: VoicevoxConfig = {
  engine: 'browser',
  url: DEFAULT_VOICEVOX_URL,
  speakerId: 3, // Zundamon Normal default ID when present
  speedScale: 1.0,
  cachedStyles: [],
};

interface RawVoicevoxSpeaker {
  name?: string;
  styles?: Array<{
    name?: string;
    id?: number;
  }>;
}

function normalizeUrl(raw?: string): string {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '');
  return cleaned || DEFAULT_VOICEVOX_URL;
}

function makeTimeoutSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void; didTimeout: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onAbort);
      }
    },
  };
}

function formatVoicevoxError(err: unknown, didTimeout: boolean): Error {
  if (err instanceof Error && err.name === 'AbortError' && !didTimeout) {
    return err;
  }
  if (didTimeout) {
    return new Error(
      'VOICEVOX timeout. Pastikan VOICEVOX Engine aktif dan tidak sedang sibuk.'
    );
  }
  const msg = err instanceof Error ? err.message : '';
  if (msg && !/failed to fetch|networkerror|load failed|fetch/i.test(msg)) {
    return new Error(msg);
  }
  return new Error(
    'Gagal terhubung ke VOICEVOX lokal (http://127.0.0.1:50021). Pastikan VOICEVOX terbuka & CORS diaktifkan (contoh: --cors_policy_mode all atau menu Engine → CORS).'
  );
}

export function loadVoicevoxConfig(): VoicevoxConfig {
  try {
    const raw = localStorage.getItem(VOICEVOX_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_VOICEVOX_CONFIG };
    const parsed = JSON.parse(raw) as Partial<VoicevoxConfig>;
    const engine: KaiwaTtsEngine =
      parsed.engine === 'voicevox' ? 'voicevox' : 'browser';
    const speedRaw = Number(parsed.speedScale);
    const speedScale =
      Number.isFinite(speedRaw) && speedRaw >= 0.5 && speedRaw <= 1.6
        ? speedRaw
        : 1.0;
    const cachedStyles = Array.isArray(parsed.cachedStyles)
      ? parsed.cachedStyles.filter(
          (s): s is VoicevoxStyleOption =>
            Boolean(
              s &&
                typeof s.id === 'number' &&
                typeof s.label === 'string' &&
                typeof s.speakerName === 'string' &&
                typeof s.styleName === 'string'
            )
        )
      : [];
    return {
      engine,
      url:
        typeof parsed.url === 'string' && parsed.url.trim()
          ? parsed.url.trim()
          : DEFAULT_VOICEVOX_URL,
      speakerId:
        typeof parsed.speakerId === 'number' && Number.isFinite(parsed.speakerId)
          ? parsed.speakerId
          : DEFAULT_VOICEVOX_CONFIG.speakerId,
      speedScale,
      cachedStyles,
    };
  } catch {
    return { ...DEFAULT_VOICEVOX_CONFIG };
  }
}

export function saveVoicevoxConfig(config: VoicevoxConfig): void {
  try {
    localStorage.setItem(VOICEVOX_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export async function fetchVoicevoxSpeakers(
  baseUrl: string,
  externalSignal?: AbortSignal
): Promise<VoicevoxStyleOption[]> {
  const cleanUrl = normalizeUrl(baseUrl);
  const { signal, cleanup, didTimeout } = makeTimeoutSignal(5000, externalSignal);

  try {
    const res = await fetch(`${cleanUrl}/speakers`, {
      method: 'GET',
      signal,
    });
    if (!res.ok) {
      throw new Error(`VOICEVOX /speakers HTTP ${res.status}`);
    }
    const raw = (await res.json()) as RawVoicevoxSpeaker[];
    if (!Array.isArray(raw)) {
      throw new Error('Format /speakers VOICEVOX tidak dikenali.');
    }

    const styles: VoicevoxStyleOption[] = [];
    for (const sp of raw) {
      const speakerName = (sp.name ?? '').trim();
      if (!speakerName || !Array.isArray(sp.styles)) continue;
      for (const st of sp.styles) {
        if (typeof st.id !== 'number') continue;
        const styleName = (st.name ?? 'Normal').trim();
        styles.push({
          id: st.id,
          speakerName,
          styleName,
          label: `${speakerName} — ${styleName}`,
        });
      }
    }

    if (styles.length === 0) {
      throw new Error('Daftar karakter VOICEVOX kosong.');
    }
    return styles;
  } catch (err) {
    throw formatVoicevoxError(err, didTimeout());
  } finally {
    cleanup();
  }
}

export async function synthesizeVoicevoxWav(
  text: string,
  opts: {
    baseUrl: string;
    speakerId: number;
    speedScale?: number;
    signal?: AbortSignal;
  }
): Promise<Blob> {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error('Teks kosong.');
  }
  const cleanUrl = normalizeUrl(opts.baseUrl);
  const speakerId = opts.speakerId;
  const speedScale = Math.min(1.6, Math.max(0.5, opts.speedScale ?? 1.0));

  // Step 1: audio_query
  const qTimer = makeTimeoutSignal(6000, opts.signal);
  let audioQuery: Record<string, unknown>;
  try {
    const qRes = await fetch(
      `${cleanUrl}/audio_query?text=${encodeURIComponent(cleanText)}&speaker=${encodeURIComponent(String(speakerId))}`,
      {
        method: 'POST',
        signal: qTimer.signal,
      }
    );
    if (!qRes.ok) {
      throw new Error(`VOICEVOX /audio_query HTTP ${qRes.status}`);
    }
    audioQuery = (await qRes.json()) as Record<string, unknown>;
  } catch (err) {
    throw formatVoicevoxError(err, qTimer.didTimeout());
  } finally {
    qTimer.cleanup();
  }

  audioQuery.speedScale = speedScale;

  // Step 2: synthesis -> WAV Blob
  const sTimer = makeTimeoutSignal(12000, opts.signal);
  try {
    const sRes = await fetch(
      `${cleanUrl}/synthesis?speaker=${encodeURIComponent(String(speakerId))}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(audioQuery),
        signal: sTimer.signal,
      }
    );
    if (!sRes.ok) {
      throw new Error(`VOICEVOX /synthesis HTTP ${sRes.status}`);
    }
    const blob = await sRes.blob();
    if (blob.size === 0) {
      throw new Error('VOICEVOX mengembalikan audio kosong.');
    }
    return blob;
  } catch (err) {
    throw formatVoicevoxError(err, sTimer.didTimeout());
  } finally {
    sTimer.cleanup();
  }
}
