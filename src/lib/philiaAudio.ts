const PHILIA_AUDIO_BASE = 'https://audio.philiaspace.my.id';

export interface PhiliaAudioSource {
  name: string;
  url: string;
}

const wordAudioCache = new Map<string, PhiliaAudioSource[]>();

/** Endpoint kamus audio: /?term=食べる&reading=たべる */
export function buildPhiliaAudioLookupUrl(
  term: string,
  reading?: string
): string {
  const params = new URLSearchParams();
  params.set('term', term.trim());
  params.set('reading', (reading || term).trim());
  return `${PHILIA_AUDIO_BASE}/?${params.toString()}`;
}

/** Endpoint TTS umum: /audio?text=...&speed=... */
export function buildPhiliaAudioTtsUrl(text: string, speed = 1): string {
  const params = new URLSearchParams();
  params.set('text', text.trim());
  params.set('speed', String(Math.min(2, Math.max(0.5, speed))));
  return `${PHILIA_AUDIO_BASE}/audio?${params.toString()}`;
}

export async function fetchPhiliaAudioSources(
  term: string,
  reading?: string,
  signal?: AbortSignal
): Promise<PhiliaAudioSource[]> {
  const cleanTerm = term.trim();
  if (!cleanTerm) return [];
  const cleanReading = (reading || cleanTerm).trim();
  const cacheKey = `${cleanTerm}|${cleanReading}`;
  const cached = wordAudioCache.get(cacheKey);
  if (cached) return cached;

  const res = await fetch(buildPhiliaAudioLookupUrl(cleanTerm, cleanReading), {
    signal,
  });
  if (!res.ok) {
    throw new Error(`Audio kamus HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    type?: string;
    audioSources?: Array<{ name?: unknown; url?: unknown }>;
  };
  const sources = (json.audioSources ?? [])
    .filter(
      (s): s is { name?: string; url: string } =>
        Boolean(s && typeof s.url === 'string' && s.url)
    )
    .map((s) => ({
      name: typeof s.name === 'string' ? s.name : 'Audio',
      url: s.url,
    }));
  if (sources.length > 0) wordAudioCache.set(cacheKey, sources);
  return sources;
}

/**
 * Ambil URL audio terbaik untuk kata: utamakan rekaman kamus
 * (NHK/SMK/Forvo), kalau nggak ada pakai local TTS dari server.
 */
export async function resolvePhiliaWordAudioUrl(
  term: string,
  reading?: string,
  signal?: AbortSignal
): Promise<string | null> {
  const sources = await fetchPhiliaAudioSources(term, reading, signal);
  if (sources.length === 0) return null;
  const preferred =
    sources.find((s) => !/local\s*tts/i.test(s.name)) ?? sources[0];
  return preferred.url || null;
}
