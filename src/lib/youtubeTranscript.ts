import { loadCompanionSettings } from './companionClient';

export interface TranscriptCue {
  id: string;
  startMs: number;
  durationMs: number;
  text: string;
}

export interface TranscriptTrackInfo {
  languageCode: string;
  name: string;
  isAuto: boolean;
}

export interface SavedWatchVideo {
  videoId: string;
  title: string;
  author?: string;
  thumbnailUrl: string;
  durationSec: number;
  lastPositionSec: number;
  languageCode: string;
  cues: TranscriptCue[];
  updatedAt: number;
}

export interface FetchTranscriptResponse {
  ok: boolean;
  videoId: string;
  title: string;
  author: string;
  durationSec: number;
  languageCode: string;
  isAuto: boolean;
  availableTracks: TranscriptTrackInfo[];
  cues: TranscriptCue[];
  error?: string;
}

const HISTORY_STORAGE_KEY = 'philia_watch_learn_history_v1';
const PREFS_STORAGE_KEY = 'philia_watch_learn_prefs_v1';
const MAX_SAVED_VIDEOS = 24;

export interface WatchLearnPrefs {
  lang: 'ja' | 'en' | 'de';
  showFurigana: boolean;
  autoScroll: boolean;
  subtitleScale: number;
}

export const DEFAULT_WATCH_PREFS: WatchLearnPrefs = {
  lang: 'ja',
  showFurigana: true,
  autoScroll: true,
  subtitleScale: 100,
};

export function loadWatchPrefs(): WatchLearnPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_WATCH_PREFS;
    const parsed = JSON.parse(raw) as Partial<WatchLearnPrefs>;
    return {
      lang:
        parsed.lang === 'en' || parsed.lang === 'de' || parsed.lang === 'ja'
          ? parsed.lang
          : 'ja',
      showFurigana:
        typeof parsed.showFurigana === 'boolean' ? parsed.showFurigana : true,
      autoScroll:
        typeof parsed.autoScroll === 'boolean' ? parsed.autoScroll : true,
      subtitleScale:
        typeof parsed.subtitleScale === 'number' &&
        parsed.subtitleScale >= 80 &&
        parsed.subtitleScale <= 150
          ? parsed.subtitleScale
          : 100,
    };
  } catch {
    return DEFAULT_WATCH_PREFS;
  }
}

export function saveWatchPrefs(prefs: WatchLearnPrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota errors
  }
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/i
  );
  return match ? match[1] : null;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function parseClockToMs(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  return Math.round((parts[0] || 0) * 1000);
}

function stripSubtitleMarkup(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\{[^}]+\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSubtitleText(raw: string): TranscriptCue[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  // ASS / SSA dialogue lines
  if (/^Dialogue:/m.test(normalized)) {
    const cues: TranscriptCue[] = [];
    for (const line of normalized.split('\n')) {
      if (!line.startsWith('Dialogue:')) continue;
      const body = line.slice('Dialogue:'.length);
      const parts = body.split(',');
      if (parts.length < 10) continue;
      const startMs = parseClockToMs(parts[1]);
      const endMs = parseClockToMs(parts[2]);
      const text = stripSubtitleMarkup(
        parts.slice(9).join(',').replace(/\\N/g, ' ').replace(/\\n/g, ' ')
      );
      if (!text) continue;
      cues.push({
        id: `cue-${cues.length}-${startMs}`,
        startMs,
        durationMs: Math.max(500, endMs - startMs),
        text,
      });
    }
    return cues.sort((a, b) => a.startMs - b.startMs);
  }

  // SRT / WebVTT blocks
  const timeRangeRe =
    /((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3})/;
  if (timeRangeRe.test(normalized)) {
    const blocks = normalized
      .replace(/^WEBVTT[^\n]*\n+/i, '')
      .split(/\n\s*\n/);
    const cues: TranscriptCue[] = [];
    for (const block of blocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) continue;
      const timeIdx = lines.findIndex((l) => timeRangeRe.test(l));
      if (timeIdx === -1) continue;
      const match = lines[timeIdx].match(timeRangeRe);
      if (!match) continue;
      const startMs = parseClockToMs(match[1]);
      const endMs = parseClockToMs(match[2]);
      const text = stripSubtitleMarkup(lines.slice(timeIdx + 1).join(' '));
      if (!text) continue;
      cues.push({
        id: `cue-${cues.length}-${startMs}`,
        startMs,
        durationMs: Math.max(500, endMs - startMs),
        text,
      });
    }
    return cues;
  }

  // Plain text fallback (one line per cue, synthetic 4s pacing)
  return normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((text, idx) => ({
      id: `cue-plain-${idx}`,
      startMs: idx * 4000,
      durationMs: 4000,
      text,
    }));
}

export function loadWatchHistory(): SavedWatchVideo[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedWatchVideo =>
        item &&
        typeof item === 'object' &&
        typeof item.videoId === 'string' &&
        Array.isArray(item.cues)
    );
  } catch {
    return [];
  }
}

export function saveWatchHistory(items: SavedWatchVideo[]): void {
  try {
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_SAVED_VIDEOS))
    );
  } catch {
    // fallback: trim cues from oldest items if storage is full
    try {
      const trimmed = items.slice(0, 8).map((v, i) => ({
        ...v,
        cues: i < 3 ? v.cues.slice(0, 1200) : v.cues.slice(0, 200),
      }));
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore
    }
  }
}

export function upsertWatchHistoryItem(
  item: SavedWatchVideo
): SavedWatchVideo[] {
  const prev = loadWatchHistory().filter((v) => v.videoId !== item.videoId);
  const next = [{ ...item, updatedAt: Date.now() }, ...prev].slice(
    0,
    MAX_SAVED_VIDEOS
  );
  saveWatchHistory(next);
  return next;
}

export function updateWatchProgress(
  videoId: string,
  lastPositionSec: number
): SavedWatchVideo[] {
  const list = loadWatchHistory();
  const next = list.map((v) =>
    v.videoId === videoId
      ? {
          ...v,
          lastPositionSec: Math.max(0, Math.floor(lastPositionSec)),
          updatedAt: Date.now(),
        }
      : v
  );
  saveWatchHistory(next);
  return next;
}

export function removeWatchHistoryItem(videoId: string): SavedWatchVideo[] {
  const next = loadWatchHistory().filter((v) => v.videoId !== videoId);
  saveWatchHistory(next);
  return next;
}

export async function fetchYouTubeTranscriptViaCompanion(
  videoId: string,
  lang: string = 'ja'
): Promise<FetchTranscriptResponse> {
  const baseUrl = (
    loadCompanionSettings().url || 'http://127.0.0.1:41937'
  ).replace(/\/+$/, '');
  const endpoint = `${baseUrl}/youtube-transcript?videoId=${encodeURIComponent(
    videoId
  )}&lang=${encodeURIComponent(lang)}`;

  const res = await fetch(endpoint, { method: 'GET' });
  const data = (await res.json()) as Partial<FetchTranscriptResponse> & {
    error?: string;
    cues?: Array<{ startMs: number; durationMs: number; text: string }>;
  };

  if (!res.ok || !data.ok) {
    throw new Error(
      data.error ||
        'Gagal mengambil transkrip dari Companion lokal. Pastikan tracker-agent sedang aktif.'
    );
  }

  return {
    ok: true,
    videoId: String(data.videoId || videoId),
    title: String(data.title || `YouTube ${videoId}`),
    author: String(data.author || ''),
    durationSec: Number(data.durationSec || 0),
    languageCode: String(data.languageCode || lang),
    isAuto: Boolean(data.isAuto),
    availableTracks: Array.isArray(data.availableTracks)
      ? data.availableTracks
      : [],
    cues: Array.isArray(data.cues)
      ? data.cues.map((c, idx) => ({
          id: `yt-${videoId}-${idx}-${c.startMs}`,
          startMs: Math.max(0, Math.round(Number(c.startMs || 0))),
          durationMs: Math.max(500, Math.round(Number(c.durationMs || 2500))),
          text: String(c.text || ''),
        }))
      : [],
  };
}
