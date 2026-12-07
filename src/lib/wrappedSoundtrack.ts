import { parseLogSourceAndMeta } from './mediaLogos';
import type { WrappedMediaItem } from './wrappedAnalytics';
import type { ImmersionLog } from '../types';

export interface WrappedSoundtrackTrack {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  previewUrl: string;
  sourceTitle: string;
  sourceReason: string;
  durationMs?: number;
}

export interface SoundtrackQueryCandidate {
  query: string;
  sourceTitle: string;
  reason: string;
}

const GENERIC_MEDIA_NAME_RE =
  /^(?:spotify(?:\s*[–-]\s*web player(?:\s*:\s*music for everyone)?)?|youtube(?:\s*music)?|apple\s*music|netflix|crunchyroll|bilibili|unknown|idle|browser|desktop|anki\s*review|podcast|audio)$/i;

function cleanAudioSearchTerm(rawTitle: string): string {
  return String(rawTitle || '')
    .replace(/\s*\((?:episode|eps?\.?|chapter|ch\.?|bab|official[^)]*|mv|lyric[^)]*|audio|live[^)]*)\)\s*/gi, ' ')
    .replace(/\s*\[[^\]]+\]\s*/g, ' ')
    .replace(/\s*[–|-]\s*(?:youtube|spotify|web player|music\.youtube|soundcloud).*$/i, '')
    .replace(/\s*:\s*listen to music.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractSoundtrackQueries(
  logs: ImmersionLog[],
  topMedia: WrappedMediaItem[]
): SoundtrackQueryCandidate[] {
  const candidates: SoundtrackQueryCandidate[] = [];
  const seenQuery = new Set<string>();

  const addCandidate = (
    query: string,
    sourceTitle: string,
    reason: string
  ) => {
    const clean = cleanAudioSearchTerm(query);
    if (!clean || clean.length < 2) return;
    if (GENERIC_MEDIA_NAME_RE.test(clean)) return;
    const key = clean.toLowerCase();
    if (seenQuery.has(key)) return;
    seenQuery.add(key);
    candidates.push({ query: clean, sourceTitle: sourceTitle || clean, reason });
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
  for (const item of topAudioLogs) {
    addCandidate(item.title, item.title, 'Audio yang sering kamu dengar');
  }

  // Priority 2: Top immersion media OSTs / themes
  for (const media of topMedia.slice(0, 3)) {
    if (GENERIC_MEDIA_NAME_RE.test(media.title)) continue;
    addCandidate(
      `${media.title} OST`,
      media.title,
      `Soundtrack ${media.title}`
    );
    addCandidate(media.title, media.title, `Soundtrack ${media.title}`);
  }

  // Priority 3: Calm Japanese ambient / iconic soundtrack fallbacks
  addCandidate('RADWIMPS Theme of Mitsuha', 'Theme of Mitsuha', 'Suasana Wrapped Jepang');
  addCandidate('back number', 'back number', 'Rekomendasi musik Jepang');
  addCandidate('Japanese lofi chill', 'Lo-Fi Jepang', 'Soundtrack fokus malam');

  return candidates.slice(0, 6);
}

interface ItunesSearchResultItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}

const SESSION_CACHE_KEY = 'philia_wrapped_tracks_v1';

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
    return {
      id: String(match.trackId ?? candidate.query),
      title: match.trackName || candidate.sourceTitle,
      artist: match.artistName || 'Soundtrack',
      artworkUrl: match.artworkUrl100
        ? match.artworkUrl100.replace('100x100bb', '200x200bb')
        : null,
      previewUrl: match.previewUrl,
      sourceTitle: candidate.sourceTitle,
      sourceReason: candidate.reason,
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
  topMedia: WrappedMediaItem[]
): Promise<WrappedSoundtrackTrack[]> {
  const candidates = extractSoundtrackQueries(logs, topMedia);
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

  for (const cand of candidates) {
    if (resolved.length >= 4) break;
    const track = await fetchItunesTrack(cand);
    if (track && !seenPreview.has(track.previewUrl)) {
      seenPreview.add(track.previewUrl);
      resolved.push(track);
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

export class WrappedSoundtrackPlayer {
  private audio: HTMLAudioElement | null = null;
  private tracks: WrappedSoundtrackTrack[] = [];
  private currentIndex = 0;
  private muted = true;
  private active = false;
  private fadeTimer: number | null = null;
  private listeners = new Set<(track: WrappedSoundtrackTrack | null, idx: number) => void>();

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
    const sameFirst =
      tracks[0]?.previewUrl &&
      this.tracks[0]?.previewUrl === tracks[0].previewUrl;
    this.tracks = tracks;
    if (!sameFirst) {
      this.currentIndex = 0;
      if (this.active && !this.muted && tracks.length > 0) {
        void this.playIndex(0);
      }
    }
    this.notify();
  }

  public getCurrentTrack(): WrappedSoundtrackTrack | null {
    return this.tracks[this.currentIndex] ?? null;
  }

  public hasTracks(): boolean {
    return this.tracks.length > 0;
  }

  private fadeVolumeTo(target: number): void {
    const el = this.audio;
    if (!el) return;
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    const startVol = el.volume;
    const steps = 12;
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
      this.fadeVolumeTo(0.36);
      return true;
    } catch {
      return false;
    }
  }

  public async startPlayback(): Promise<boolean> {
    this.active = true;
    this.muted = false;
    return this.playIndex(this.currentIndex);
  }

  public stopPlayback(): void {
    this.active = false;
    if (this.audio) {
      this.fadeVolumeTo(0);
    }
  }

  public async setMuted(muted: boolean): Promise<boolean> {
    this.muted = muted;
    const el = this.audio;
    if (muted) {
      if (el) {
        this.fadeVolumeTo(0);
        window.setTimeout(() => {
          if (this.muted && this.audio) this.audio.pause();
        }, 420);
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
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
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
