import { parseLogSourceAndMeta } from './mediaLogos';
import type {
  WrappedMediaItem,
  WrappedSlideId,
  WrappedSummary,
} from './wrappedAnalytics';
import type { ImmersionLog } from '../types';

export type WrappedTrackCueKind =
  | 'signature'
  | 'audio-favorite'
  | 'media-ost'
  | 'ambient';

export interface WrappedSoundtrackTrack {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  previewUrl: string;
  sourceTitle: string;
  sourceReason: string;
  matchKeys: string[];
  cueKind: WrappedTrackCueKind;
  durationMs?: number;
}

export interface SoundtrackQueryCandidate {
  query: string;
  sourceTitle: string;
  reason: string;
  cueKind: WrappedTrackCueKind;
}

const GENERIC_MEDIA_NAME_RE =
  /^(?:spotify(?:\s*[–-]\s*web player(?:\s*:\s*music for everyone)?)?|youtube(?:\s*music)?|apple\s*music|netflix|crunchyroll|bilibili|unknown|idle|browser|desktop|anki(?:\s*review)?|podcast|audio)$/i;

function cleanAudioSearchTerm(rawTitle: string): string {
  return String(rawTitle || '')
    .replace(
      /\s*\((?:episode|eps?\.?|chapter|ch\.?|bab|official[^)]*|mv|lyric[^)]*|audio|live[^)]*|vol\.?\s*\d+)\)\s*/gi,
      ' '
    )
    .replace(/\s*\[[^\]]+\]\s*/g, ' ')
    .replace(
      /\s*[–|-]\s*(?:youtube|spotify|web player|music\.youtube|soundcloud).*$/i,
      ''
    )
    .replace(/\s*:\s*listen to music.*$/i, '')
    .replace(/\bvol\.?\s*\d+\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMatchText(raw: string): string {
  return cleanAudioSearchTerm(raw)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildMatchKeys(
  sourceTitle: string,
  trackName?: string,
  artistName?: string
): string[] {
  const keys = new Set<string>();
  const add = (val?: string) => {
    if (!val) return;
    const norm = normalizeMatchText(val);
    if (norm.length >= 2) keys.add(norm);
    const shortColon = norm.split(':')[0]?.trim();
    if (shortColon && shortColon.length >= 3) keys.add(shortColon);
  };
  add(sourceTitle);
  add(trackName);
  add(artistName);
  return Array.from(keys);
}

export function extractSoundtrackQueries(
  logs: ImmersionLog[],
  topMedia: WrappedMediaItem[],
  extras?: { firstLogTitle?: string; twinRecTitle?: string }
): SoundtrackQueryCandidate[] {
  const candidates: SoundtrackQueryCandidate[] = [];
  const seenQuery = new Set<string>();

  const addCandidate = (
    query: string,
    sourceTitle: string,
    reason: string,
    cueKind: WrappedTrackCueKind
  ) => {
    const clean = cleanAudioSearchTerm(query);
    if (!clean || clean.length < 2) return;
    if (GENERIC_MEDIA_NAME_RE.test(clean)) return;
    const key = clean.toLowerCase();
    if (seenQuery.has(key)) return;
    seenQuery.add(key);
    candidates.push({
      query: clean,
      sourceTitle: cleanAudioSearchTerm(sourceTitle) || clean,
      reason,
      cueKind,
    });
  };

  // Priority 1: Audio / Listening / Spotify / YouTube Music logs sorted by minutes
  const audioScoreMap = new Map<string, { title: string; minutes: number }>();
  for (const log of logs) {
    const parsed = parseLogSourceAndMeta(log);
    const notesLower = (log.notes || '').toLowerCase();
    const isAudioLike =
      log.category === 'audio' ||
      log.category === 'listening' ||
      parsed.appId === 'spotify' ||
      parsed.siteId === 'spotify' ||
      notesLower.includes('spotify') ||
      notesLower.includes('music') ||
      notesLower.includes('podcast') ||
      notesLower.includes('lagu');

    if (!isAudioLike) continue;
    const cleaned = cleanAudioSearchTerm(log.title);
    if (!cleaned || GENERIC_MEDIA_NAME_RE.test(cleaned)) continue;

    const k = cleaned.toLowerCase();
    const prev = audioScoreMap.get(k);
    audioScoreMap.set(k, {
      title: prev?.title ?? cleaned,
      minutes: (prev?.minutes ?? 0) + Math.max(1, log.duration_minutes || 0),
    });
  }

  const topAudioLogs = Array.from(audioScoreMap.values())
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 3);
  topAudioLogs.forEach((item, idx) => {
    addCandidate(
      item.title,
      item.title,
      idx === 0 ? 'Audio paling sering kamu dengar' : 'Favorit audio dari riwayatmu',
      idx === 0 ? 'signature' : 'audio-favorite'
    );
  });

  // Priority 2: Top immersion media OSTs / themes
  for (const media of topMedia.slice(0, 4)) {
    const cleanMedia = cleanAudioSearchTerm(media.title);
    if (!cleanMedia || GENERIC_MEDIA_NAME_RE.test(cleanMedia)) continue;
    if (media.category === 'audio' || media.category === 'listening') {
      addCandidate(cleanMedia, cleanMedia, `Soundtrack ${cleanMedia}`, 'media-ost');
    } else {
      addCandidate(
        `${cleanMedia} OST`,
        cleanMedia,
        `Soundtrack ${cleanMedia}`,
        'media-ost'
      );
      addCandidate(cleanMedia, cleanMedia, `Soundtrack ${cleanMedia}`, 'media-ost');
    }
  }

  // Priority 3: First logged media & community twin recommendation
  if (extras?.firstLogTitle) {
    const cleanFirst = cleanAudioSearchTerm(extras.firstLogTitle);
    if (cleanFirst && !GENERIC_MEDIA_NAME_RE.test(cleanFirst)) {
      addCandidate(
        `${cleanFirst} OST`,
        cleanFirst,
        `Tema pembuka: ${cleanFirst}`,
        'media-ost'
      );
    }
  }
  if (extras?.twinRecTitle) {
    const cleanTwin = cleanAudioSearchTerm(extras.twinRecTitle);
    if (cleanTwin && !GENERIC_MEDIA_NAME_RE.test(cleanTwin)) {
      addCandidate(
        `${cleanTwin} OP`,
        cleanTwin,
        `Rekomendasi kembaran: ${cleanTwin}`,
        'media-ost'
      );
    }
  }

  // Priority 4: Calm Japanese ambient / iconic soundtrack fallbacks
  addCandidate(
    'RADWIMPS Theme of Mitsuha',
    'Theme of Mitsuha',
    'Suasana Wrapped Jepang',
    'ambient'
  );
  addCandidate(
    'back number',
    'back number',
    'Rekomendasi musik Jepang',
    'ambient'
  );
  addCandidate(
    'Japanese lofi chill',
    'Lo-Fi Jepang',
    'Soundtrack fokus malam',
    'ambient'
  );

  return candidates.slice(0, 9);
}

interface ItunesSearchResultItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}

const SESSION_CACHE_KEY = 'philia_wrapped_tracks_v2';

async function fetchItunesTrack(
  candidate: SoundtrackQueryCandidate
): Promise<WrappedSoundtrackTrack | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      candidate.query
    )}&media=music&entity=song&limit=3`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: ItunesSearchResultItem[] };
    const match = (json.results || []).find(
      (item) =>
        typeof item.previewUrl === 'string' &&
        item.previewUrl.startsWith('https://')
    );
    if (!match || !match.previewUrl) return null;
    const title = match.trackName || candidate.sourceTitle;
    const artist = match.artistName || 'Soundtrack';
    return {
      id: String(match.trackId ?? candidate.query),
      title,
      artist,
      artworkUrl: match.artworkUrl100
        ? match.artworkUrl100.replace('100x100bb', '200x200bb')
        : null,
      previewUrl: match.previewUrl,
      sourceTitle: candidate.sourceTitle,
      sourceReason: candidate.reason,
      matchKeys: buildMatchKeys(candidate.sourceTitle, title, artist),
      cueKind: candidate.cueKind,
      durationMs: match.trackTimeMillis,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function resolveWrappedSoundtracks(
  logs: ImmersionLog[],
  topMedia: WrappedMediaItem[],
  extras?: { firstLogTitle?: string; twinRecTitle?: string }
): Promise<WrappedSoundtrackTrack[]> {
  const candidates = extractSoundtrackQueries(logs, topMedia, extras);
  if (candidates.length === 0) return [];

  const cacheSignature = candidates.map((c) => c.query).join('|');
  try {
    const rawCache = window.sessionStorage.getItem(SESSION_CACHE_KEY);
    if (rawCache) {
      const parsed = JSON.parse(rawCache) as {
        sig: string;
        tracks: WrappedSoundtrackTrack[];
      };
      if (parsed && parsed.sig === cacheSignature && Array.isArray(parsed.tracks)) {
        return parsed.tracks;
      }
    }
  } catch {
    // ignore cache error
  }

  const resolved: WrappedSoundtrackTrack[] = [];
  const seenPreview = new Set<string>();

  for (let i = 0; i < candidates.length && resolved.length < 6; i += 3) {
    const batch = candidates.slice(i, i + 3);
    const settled = await Promise.all(batch.map((cand) => fetchItunesTrack(cand)));
    for (const track of settled) {
      if (resolved.length >= 6) break;
      if (track && !seenPreview.has(track.previewUrl)) {
        seenPreview.add(track.previewUrl);
        resolved.push(track);
      }
    }
  }

  if (resolved.length > 0) {
    try {
      window.sessionStorage.setItem(
        SESSION_CACHE_KEY,
        JSON.stringify({ sig: cacheSignature, tracks: resolved })
      );
    } catch {
      // ignore cache write error
    }
  }

  return resolved;
}

export function findMatchingTrack(
  tracks: WrappedSoundtrackTrack[],
  rawTitle?: string | null
): WrappedSoundtrackTrack | null {
  if (!rawTitle || tracks.length === 0) return null;
  const target = normalizeMatchText(rawTitle);
  if (!target || GENERIC_MEDIA_NAME_RE.test(target)) return null;

  const targetTokens = target.split(' ').filter((w) => w.length >= 3);

  for (const track of tracks) {
    for (const key of track.matchKeys) {
      if (key === target || target.includes(key) || key.includes(target)) {
        return track;
      }
    }
  }

  if (targetTokens.length > 0) {
    for (const track of tracks) {
      const hay = `${track.matchKeys.join(' ')} ${track.sourceTitle.toLowerCase()} ${track.title.toLowerCase()} ${track.artist.toLowerCase()}`;
      if (targetTokens.some((tok) => hay.includes(tok))) {
        return track;
      }
    }
  }

  return null;
}

export interface WrappedSoundtrackCueInput {
  slideId: WrappedSlideId;
  packStage?: 'sealed' | 'ripping' | 'deck' | 'grid';
  activeCardTitle?: string | null;
  spotlightMediaTitle?: string | null;
  summary: WrappedSummary;
}

export interface WrappedTrackCueDecision {
  track: WrappedSoundtrackTrack;
  cueLabel: string;
}

/** Pilih soundtrack secara pintar sesuai konteks slide & media yang sedang disorot. */
export function pickTrackForWrappedCue(
  tracks: WrappedSoundtrackTrack[],
  cue: WrappedSoundtrackCueInput
): WrappedTrackCueDecision | null {
  if (tracks.length === 0) return null;

  if (cue.spotlightMediaTitle) {
    const spotlightMatch = findMatchingTrack(tracks, cue.spotlightMediaTitle);
    if (spotlightMatch) {
      return {
        track: spotlightMatch,
        cueLabel: `Diputar: ${cleanAudioSearchTerm(cue.spotlightMediaTitle)}`,
      };
    }
  }

  const primaryTopMedia =
    cue.summary.topMedia.find((m) => !GENERIC_MEDIA_NAME_RE.test(m.title))
      ?.title ?? cue.summary.topMedia[0]?.title;

  switch (cue.slideId) {
    case 'intro':
    case 'minutes':
    case 'quiz':
      return {
        track: tracks[0],
        cueLabel: 'Lagu Andalanmu',
      };

    case 'categories':
    case 'reading': {
      const act2 =
        tracks.find((t, idx) => idx > 0 && t.cueKind === 'audio-favorite') ??
        tracks[1] ??
        tracks[0];
      return {
        track: act2,
        cueLabel: 'Babak Persona & Baca',
      };
    }

    case 'top-media': {
      const topTrack =
        findMatchingTrack(tracks, primaryTopMedia) ??
        tracks.find((t) => t.cueKind === 'media-ost') ??
        tracks[1] ??
        tracks[0];
      return {
        track: topTrack,
        cueLabel: primaryTopMedia
          ? `OST ${cleanAudioSearchTerm(primaryTopMedia)}`
          : 'Menyesuaikan #1 Media',
      };
    }

    case 'pack-rip': {
      if (cue.packStage === 'deck' && cue.activeCardTitle) {
        const cardMatch = findMatchingTrack(tracks, cue.activeCardTitle);
        if (!cardMatch) {
          // Pertahankan lagu saat ini tanpa restart jika kartu tidak punya OST khusus
          return null;
        }
        return {
          track: cardMatch,
          cueLabel: `Tema Kartu: ${cleanAudioSearchTerm(cue.activeCardTitle)}`,
        };
      }
      const packTrack =
        findMatchingTrack(tracks, primaryTopMedia) ??
        tracks.find((t) => t.cueKind === 'media-ost') ??
        tracks[0];
      return {
        track: packTrack,
        cueLabel: 'Tema Paket Koleksi',
      };
    }

    case 'twin': {
      const twinMatch = findMatchingTrack(
        tracks,
        cue.summary.communityTwin.recommendationTitle
      );
      if (twinMatch) {
        return {
          track: twinMatch,
          cueLabel: `Rekomendasi ${cue.summary.communityTwin.name}`,
        };
      }
      const chillTrack =
        tracks.find((t) => t.cueKind === 'ambient') ??
        tracks[2] ??
        tracks[1] ??
        tracks[0];
      return {
        track: chillTrack,
        cueLabel: 'Nuansa Kilas Balik',
      };
    }

    case 'atmosphere':
    case 'time-machine': {
      const midChapterTrack =
        tracks.find((t, idx) => idx >= 2 && t.cueKind === 'media-ost') ??
        tracks.find((t) => t.cueKind === 'ambient') ??
        tracks[2] ??
        tracks[1] ??
        tracks[0];
      return {
        track: midChapterTrack,
        cueLabel: 'Nuansa Kilas Balik',
      };
    }

    case 'summary':
      return {
        track: tracks[0],
        cueLabel: 'Anthem Penutup',
      };

    default:
      return {
        track: tracks[0],
        cueLabel: tracks[0].sourceReason,
      };
  }
}

export class WrappedSoundtrackPlayer {
  private audio: HTMLAudioElement | null = null;
  private tracks: WrappedSoundtrackTrack[] = [];
  private currentIndex = 0;
  private muted = true;
  private active = false;
  private fadeTimer: number | null = null;
  private swapTimer: number | null = null;
  private switchToken = 0;
  private listeners = new Set<
    (track: WrappedSoundtrackTrack | null, idx: number) => void
  >();

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      return null;
    }
    if (!this.audio) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.volume = 0;
      el.addEventListener('ended', () => {
        if (this.active && !this.muted && this.tracks.length > 0) {
          this.next();
        }
      });
      this.audio = el;
    }
    return this.audio;
  }

  private notify(): void {
    const track = this.getCurrentTrack();
    for (const cb of this.listeners) {
      cb(track, this.currentIndex);
    }
  }

  public onTrackChange(
    cb: (track: WrappedSoundtrackTrack | null, idx: number) => void
  ): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public setTracks(tracks: WrappedSoundtrackTrack[]): void {
    const prevUrl = this.tracks[this.currentIndex]?.previewUrl;
    this.tracks = tracks;
    if (prevUrl) {
      const keepIdx = tracks.findIndex((t) => t.previewUrl === prevUrl);
      if (keepIdx >= 0) {
        this.currentIndex = keepIdx;
        this.notify();
        return;
      }
    }
    this.currentIndex = 0;
    if (this.active && !this.muted && tracks.length > 0) {
      void this.playIndex(0);
    }
    this.notify();
  }

  public getCurrentTrack(): WrappedSoundtrackTrack | null {
    return this.tracks[this.currentIndex] ?? null;
  }

  public hasTracks(): boolean {
    return this.tracks.length > 0;
  }

  private fadeVolumeTo(target: number, durationMs = 420): void {
    const el = this.audio;
    if (!el) return;
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    const startVol = el.volume;
    const steps = Math.max(4, Math.round(durationMs / 35));
    let step = 0;
    this.fadeTimer = window.setInterval(() => {
      step += 1;
      const ratio = step / steps;
      el.volume = Math.max(
        0,
        Math.min(1, startVol + (target - startVol) * ratio)
      );
      if (step >= steps) {
        if (this.fadeTimer !== null) {
          window.clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
        if (target === 0 && !this.active) {
          el.pause();
        }
      }
    }, 35);
  }

  public async playIndex(index: number): Promise<boolean> {
    if (this.tracks.length === 0) return false;
    this.switchToken += 1;
    if (this.swapTimer !== null) {
      window.clearTimeout(this.swapTimer);
      this.swapTimer = null;
    }

    this.currentIndex =
      ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    const track = this.tracks[this.currentIndex];
    const el = this.ensureAudio();
    if (!el || !track) return false;

    if (el.src !== track.previewUrl) {
      el.src = track.previewUrl;
      el.load();
    }
    this.notify();

    if (this.muted || !this.active) return true;
    try {
      el.volume = 0.04;
      await el.play();
      this.fadeVolumeTo(0.36, 420);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Berpindah ke lagu tertentu secara halus (crossfade) tanpa merestart lagu yang sama.
   */
  public async switchToTrack(trackId: string): Promise<boolean> {
    if (this.tracks.length === 0) return false;
    const targetIdx = this.tracks.findIndex((t) => t.id === trackId);
    if (targetIdx < 0) return false;

    const targetTrack = this.tracks[targetIdx];
    const el = this.ensureAudio();
    if (!el || !targetTrack) return false;

    if (
      targetIdx === this.currentIndex &&
      el.src === targetTrack.previewUrl
    ) {
      if (this.active && !this.muted && el.paused) {
        try {
          el.volume = 0.04;
          await el.play();
          this.fadeVolumeTo(0.36, 360);
        } catch {
          return false;
        }
      }
      return true;
    }

    const token = ++this.switchToken;
    if (this.swapTimer !== null) {
      window.clearTimeout(this.swapTimer);
      this.swapTimer = null;
    }

    // Jika sedang mute atau belum aktif, cukup sinkronkan lagu agar pill tetap relevan
    if (this.muted || !this.active || el.paused) {
      this.currentIndex = targetIdx;
      if (el.src !== targetTrack.previewUrl) {
        el.src = targetTrack.previewUrl;
        el.load();
      }
      this.notify();
      return true;
    }

    this.fadeVolumeTo(0, 210);
    await new Promise<void>((resolve) => {
      this.swapTimer = window.setTimeout(() => {
        this.swapTimer = null;
        resolve();
      }, 220);
    });

    if (token !== this.switchToken || this.muted || !this.active) {
      return false;
    }

    this.currentIndex = targetIdx;
    if (el.src !== targetTrack.previewUrl) {
      el.src = targetTrack.previewUrl;
      el.load();
    }
    this.notify();

    try {
      el.volume = 0.04;
      await el.play();
      this.fadeVolumeTo(0.36, 420);
      return true;
    } catch {
      return false;
    }
  }

  public async startPlayback(initialTrackId?: string): Promise<boolean> {
    this.active = true;
    this.muted = false;
    if (initialTrackId) {
      const idx = this.tracks.findIndex((t) => t.id === initialTrackId);
      if (idx >= 0) {
        this.currentIndex = idx;
      }
    }
    return this.playIndex(this.currentIndex);
  }

  public stopPlayback(): void {
    this.active = false;
    this.switchToken += 1;
    if (this.swapTimer !== null) {
      window.clearTimeout(this.swapTimer);
      this.swapTimer = null;
    }
    if (this.audio) {
      this.fadeVolumeTo(0, 320);
    }
  }

  public async setMuted(muted: boolean): Promise<boolean> {
    this.muted = muted;
    const el = this.audio;
    if (muted) {
      if (el) {
        this.fadeVolumeTo(0, 360);
        window.setTimeout(() => {
          if (this.muted && this.audio) this.audio.pause();
        }, 400);
      }
      return true;
    }
    this.active = true;
    return this.playIndex(this.currentIndex);
  }

  public next(): void {
    if (this.tracks.length === 0) return;
    void this.playIndex(this.currentIndex + 1);
  }

  public prev(): void {
    if (this.tracks.length === 0) return;
    void this.playIndex(this.currentIndex - 1);
  }

  public dispose(): void {
    this.active = false;
    this.switchToken += 1;
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (this.swapTimer !== null) {
      window.clearTimeout(this.swapTimer);
      this.swapTimer = null;
    }
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      this.audio = null;
    }
    this.listeners.clear();
  }
}
