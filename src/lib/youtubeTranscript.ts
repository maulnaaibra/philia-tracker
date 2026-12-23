import { loadCompanionSettings } from './companionClient';
import { supabase } from './supabase';

export interface TranscriptWordTiming {
  text: string;
  startMs: number;
  endMs: number;
}

export interface TranscriptCue {
  id: string;
  startMs: number;
  durationMs: number;
  text: string;
  translation?: string;
  /** Timestamp per-kata asli dari YouTube timedtext (<s t="..."> / tOffsetMs). */
  words?: TranscriptWordTiming[];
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

export interface SavedWatchSentence {
  id: string;
  videoId: string;
  videoTitle: string;
  startMs: number;
  text: string;
  translation?: string;
  savedAt: number;
}

export interface WatchPracticeLog {
  /** YYYY-MM-DD -> seconds practiced */
  dailySeconds: Record<string, number>;
  totalSeconds: number;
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
const PREFS_STORAGE_KEY = 'philia_watch_learn_prefs_v2';
const SENTENCES_STORAGE_KEY = 'philia_watch_learn_sentences_v1';
const PRACTICE_STORAGE_KEY = 'philia_watch_learn_practice_v1';
const JA_ID_TRANS_CACHE_KEY = 'philia_watch_learn_ja_id_cache_v1';
const MAX_SAVED_VIDEOS = 24;
const MAX_SAVED_SENTENCES = 200;

export interface WatchLearnPrefs {
  lang: 'ja' | 'en';
  pausePerSentence: boolean;
  repeatForever: boolean;
  showFurigana: boolean;
  showJlpt: boolean;
  showTranslation: boolean;
  showChunkBreakdown: boolean;
  showGlossInline: boolean;
  pauseOnWordClick: boolean;
  showTimestampOnSub: boolean;
  colorizeWords: boolean;
  highlightActiveReading: boolean;
  activeHighlightColor: string;
  largeText: boolean;
  autoScroll: boolean;
  playbackRate: number;
}

export const DEFAULT_WATCH_PREFS: WatchLearnPrefs = {
  lang: 'ja',
  pausePerSentence: false,
  repeatForever: false,
  showFurigana: true,
  showJlpt: true,
  showTranslation: true,
  showChunkBreakdown: true,
  showGlossInline: false,
  pauseOnWordClick: false,
  showTimestampOnSub: false,
  colorizeWords: true,
  highlightActiveReading: true,
  activeHighlightColor: '#2dd4bf',
  largeText: false,
  autoScroll: true,
  playbackRate: 1,
};

export function loadWatchPrefs(): WatchLearnPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_WATCH_PREFS;
    const parsed = JSON.parse(raw) as Partial<WatchLearnPrefs>;
    return {
      lang: parsed.lang === 'en' ? 'en' : 'ja',
      pausePerSentence: Boolean(parsed.pausePerSentence),
      repeatForever: Boolean(parsed.repeatForever),
      showFurigana:
        typeof parsed.showFurigana === 'boolean' ? parsed.showFurigana : true,
      showJlpt: typeof parsed.showJlpt === 'boolean' ? parsed.showJlpt : true,
      showTranslation:
        typeof parsed.showTranslation === 'boolean'
          ? parsed.showTranslation
          : true,
      showChunkBreakdown:
        typeof parsed.showChunkBreakdown === 'boolean'
          ? parsed.showChunkBreakdown
          : true,
      showGlossInline: Boolean(parsed.showGlossInline),
      pauseOnWordClick: Boolean(parsed.pauseOnWordClick),
      showTimestampOnSub: Boolean(parsed.showTimestampOnSub),
      colorizeWords:
        typeof parsed.colorizeWords === 'boolean' ? parsed.colorizeWords : true,
      highlightActiveReading:
        typeof parsed.highlightActiveReading === 'boolean'
          ? parsed.highlightActiveReading
          : true,
      activeHighlightColor:
        typeof parsed.activeHighlightColor === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(parsed.activeHighlightColor)
          ? parsed.activeHighlightColor
          : '#2dd4bf',
      largeText: Boolean(parsed.largeText),
      autoScroll:
        typeof parsed.autoScroll === 'boolean' ? parsed.autoScroll : true,
      playbackRate:
        typeof parsed.playbackRate === 'number' &&
        parsed.playbackRate >= 0.5 &&
        parsed.playbackRate <= 2
          ? parsed.playbackRate
          : 1,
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

/** Pasangkan subtitle Indonesia (opsional) ke cue asli berdasarkan kedekatan waktu. */
export function mergeTranslationCues(
  baseCues: TranscriptCue[],
  idCues: TranscriptCue[]
): TranscriptCue[] {
  if (idCues.length === 0) return baseCues;
  return baseCues.map((cue) => {
    const cueEnd = cue.startMs + cue.durationMs;
    const overlapping = idCues.filter((t) => {
      const tEnd = t.startMs + t.durationMs;
      return t.startMs < cueEnd && tEnd > cue.startMs;
    });
    if (overlapping.length > 0) {
      return {
        ...cue,
        translation: overlapping.map((o) => o.text).join(' '),
      };
    }
    return cue;
  });
}

// ---------- JA -> ID Auto-Translation Cache ----------
let transCache: Record<string, string> | null = null;
function loadTransCache(): Record<string, string> {
  if (transCache) return transCache;
  try {
    transCache = JSON.parse(
      localStorage.getItem(JA_ID_TRANS_CACHE_KEY) || '{}'
    ) as Record<string, string>;
  } catch {
    transCache = {};
  }
  return transCache;
}

function persistTransCache(): void {
  if (!transCache) return;
  try {
    const keys = Object.keys(transCache);
    if (keys.length > 1500) {
      const trimmed: Record<string, string> = {};
      for (const k of keys.slice(-1000)) {
        trimmed[k] = transCache[k];
      }
      transCache = trimmed;
    }
    localStorage.setItem(JA_ID_TRANS_CACHE_KEY, JSON.stringify(transCache));
  } catch {
    // ignore
  }
}

export async function translateTextToIndonesian(
  text: string,
  sourceLang: string = 'auto'
): Promise<string | null> {
  const clean = text.trim();
  if (!clean) return null;
  const normalizedLang = (sourceLang || 'auto').slice(0, 2).toLowerCase();
  if (normalizedLang === 'id') return clean;
  const cache = loadTransCache();
  const cacheKey = `${normalizedLang}:${clean}`;
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const url =
      'https://translate.googleapis.com/translate_a/single?client=gtx' +
      `&sl=${encodeURIComponent(normalizedLang)}&tl=id&dt=t&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    const first = Array.isArray(data) ? (data[0] as unknown) : null;
    if (!Array.isArray(first)) return null;
    const out = (first as Array<Array<unknown>>)
      .map((chunk) => (Array.isArray(chunk) ? String(chunk[0] ?? '') : ''))
      .join('')
      .trim();
    if (!out || out === clean) return null;
    cache[cacheKey] = out;
    persistTransCache();
    return out;
  } catch {
    return null;
  }
}

/** Terjemahkan sekumpulan kalimat sekaligus memakai pemisah baris. */
export async function translateBatchToIndonesian(
  texts: string[],
  sourceLang: string = 'auto'
): Promise<Array<string | null>> {
  if (texts.length === 0) return [];
  const normalizedLang = (sourceLang || 'auto').slice(0, 2).toLowerCase();
  if (normalizedLang === 'id') return texts;
  const cache = loadTransCache();
  const results: Array<string | null> = texts.map(
    (t) => cache[`${normalizedLang}:${t.trim()}`] ?? null
  );
  const missingIdx: number[] = [];
  for (let i = 0; i < texts.length; i += 1) {
    if (!results[i] && texts[i].trim()) missingIdx.push(i);
  }
  if (missingIdx.length === 0) return results;

  try {
    const joined = missingIdx.map((i) => texts[i].trim()).join('\n');
    const url =
      'https://translate.googleapis.com/translate_a/single?client=gtx' +
      `&sl=${encodeURIComponent(normalizedLang)}&tl=id&dt=t&q=${encodeURIComponent(joined)}`;
    const res = await fetch(url);
    if (!res.ok) return results;
    const data = (await res.json()) as unknown;
    const first = Array.isArray(data) ? (data[0] as unknown) : null;
    if (!Array.isArray(first)) return results;
    const translatedJoined = (first as Array<Array<unknown>>)
      .map((chunk) => (Array.isArray(chunk) ? String(chunk[0] ?? '') : ''))
      .join('');
    const lines = translatedJoined.split('\n');
    if (lines.length === missingIdx.length) {
      for (let k = 0; k < missingIdx.length; k += 1) {
        const idx = missingIdx[k];
        const out = (lines[k] || '').trim();
        if (out) {
          results[idx] = out;
          cache[`${normalizedLang}:${texts[idx].trim()}`] = out;
        }
      }
      persistTransCache();
      return results;
    }
  } catch {
    // fallback per item below
  }

  for (const idx of missingIdx.slice(0, 6)) {
    results[idx] = await translateTextToIndonesian(texts[idx], normalizedLang);
  }
  return results;
}

// ---------- History ("Lanjutkan menonton") ----------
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

export function clearAllWatchData(): void {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
    localStorage.removeItem(SENTENCES_STORAGE_KEY);
    localStorage.removeItem(PRACTICE_STORAGE_KEY);
    localStorage.removeItem(JA_ID_TRANS_CACHE_KEY);
    transCache = null;
  } catch {
    // ignore
  }
}

// ---------- Saved Sentences ("Simpan kalimat ini ke Kata Saya") ----------
export function loadSavedSentences(): SavedWatchSentence[] {
  try {
    const raw = localStorage.getItem(SENTENCES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleSaveSentence(
  entry: Omit<SavedWatchSentence, 'id' | 'savedAt'>
): { list: SavedWatchSentence[]; added: boolean } {
  const prev = loadSavedSentences();
  const matchIdx = prev.findIndex(
    (s) => s.text === entry.text && s.videoId === entry.videoId
  );
  let next: SavedWatchSentence[];
  let added = false;
  if (matchIdx >= 0) {
    next = prev.filter((_, i) => i !== matchIdx);
  } else {
    added = true;
    next = [
      {
        ...entry,
        id: `sent-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        savedAt: Date.now(),
      },
      ...prev,
    ].slice(0, MAX_SAVED_SENTENCES);
  }
  try {
    localStorage.setItem(SENTENCES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return { list: next, added };
}

export function removeSavedSentence(id: string): SavedWatchSentence[] {
  const next = loadSavedSentences().filter((s) => s.id !== id);
  try {
    localStorage.setItem(SENTENCES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

// ---------- Practice Stats (streak, today/total minutes, 7-day chart) ----------
function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadWatchPracticeLog(): WatchPracticeLog {
  try {
    const raw = localStorage.getItem(PRACTICE_STORAGE_KEY);
    if (!raw) return { dailySeconds: {}, totalSeconds: 0 };
    const parsed = JSON.parse(raw) as Partial<WatchPracticeLog>;
    return {
      dailySeconds:
        parsed.dailySeconds && typeof parsed.dailySeconds === 'object'
          ? parsed.dailySeconds
          : {},
      totalSeconds:
        typeof parsed.totalSeconds === 'number' ? parsed.totalSeconds : 0,
    };
  } catch {
    return { dailySeconds: {}, totalSeconds: 0 };
  }
}

export function addWatchPracticeSeconds(seconds: number): WatchPracticeLog {
  const log = loadWatchPracticeLog();
  const key = getTodayKey();
  const next: WatchPracticeLog = {
    dailySeconds: {
      ...log.dailySeconds,
      [key]: (log.dailySeconds[key] || 0) + Math.max(0, Math.round(seconds)),
    },
    totalSeconds: log.totalSeconds + Math.max(0, Math.round(seconds)),
  };
  try {
    localStorage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function computeWatchPracticeSummary(log: WatchPracticeLog): {
  streakDays: number;
  todayMinutes: number;
  totalMinutes: number;
  last7Days: Array<{ label: string; minutes: number }>;
} {
  const dayNames = ['M', 'S', 'S', 'R', 'K', 'J', 'S'];
  const now = new Date();
  const last7Days: Array<{ label: string; minutes: number }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(d.getDate()).padStart(2, '0')}`;
    last7Days.push({
      label: dayNames[d.getDay()],
      minutes: Math.round((log.dailySeconds[k] || 0) / 60),
    });
  }

  let streakDays = 0;
  for (let i = 0; i < 365; i += 1) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(d.getDate()).padStart(2, '0')}`;
    if ((log.dailySeconds[k] || 0) > 0) {
      streakDays += 1;
    } else if (i === 0) {
      continue;
    } else {
      break;
    }
  }

  return {
    streakDays,
    todayMinutes: Math.round((log.dailySeconds[getTodayKey()] || 0) / 60),
    totalMinutes: Math.round(log.totalSeconds / 60),
    last7Days,
  };
}

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  durationText: string;
  viewsText: string;
  thumbnailUrl: string;
}

/**
 * Katalog video asli (terverifikasi) untuk fallback saat Companion lokal tidak
 * aktif (mis. dibuka dari HP, Linux, atau perangkat lain tanpa tracker-agent).
 */
export const CURATED_VIDEOS_BY_LANG: Record<'ja' | 'en', YouTubeSearchResult[]> = {
  ja: [
    {
      videoId: 'SmxSCZzV7j0',
      title: '自然な日本語ってなに？ Japanese Listening Practice N3・N2向け Ep.622',
      channel: 'Bite Size Japanese',
      durationText: '24:20',
      viewsText: '68万回視聴',
      thumbnailUrl: 'https://i.ytimg.com/vi/SmxSCZzV7j0/hqdefault.jpg',
    },
    {
      videoId: 'C9VabhxOPbA',
      title: '会話のアドバイス / Get better slowly (Japanese Podcast for Listening Practice)',
      channel: 'YUYUの日本語Podcast',
      durationText: '17:13',
      viewsText: '94万回視聴',
      thumbnailUrl: 'https://i.ytimg.com/vi/C9VabhxOPbA/hqdefault.jpg',
    },
    {
      videoId: 'J_1p8pCcFPU',
      title: 'EP017 (N2-N1) | Natural Japanese Speaking Style | 自然な話し方',
      channel: 'Easy Japanese',
      durationText: '15:42',
      viewsText: '12万回視聴',
      thumbnailUrl: 'https://i.ytimg.com/vi/J_1p8pCcFPU/hqdefault.jpg',
    },
    {
      videoId: 'lXcXkOa5LAU',
      title: '【N5】Easy Japanese Conversation Podcast with @OkkeiJapanese',
      channel: 'Japanese with Shun',
      durationText: '13:40',
      viewsText: '57万回視聴',
      thumbnailUrl: 'https://i.ytimg.com/vi/lXcXkOa5LAU/hqdefault.jpg',
    },
    {
      videoId: 'notJC37E6vA',
      title: '【N5-N4】Easy Japanese Listening with YUYU NIHONGO',
      channel: 'Japanese with Shun',
      durationText: '9:04',
      viewsText: '41万回視聴',
      thumbnailUrl: 'https://i.ytimg.com/vi/notJC37E6vA/hqdefault.jpg',
    },
    {
      videoId: 'XkJ2qeynXgM',
      title: '【Japanese Listening】ビジネスの挨拶 | N2 level podcast with subtitle',
      channel: 'HINA Japanese',
      durationText: '10:29',
      viewsText: '3.2万回視聴',
      thumbnailUrl: 'https://i.ytimg.com/vi/XkJ2qeynXgM/hqdefault.jpg',
    },
    {
      videoId: 'ufNTZZ2zX2E',
      title: 'Casual talk in Japanese - Feeling behind in life 【Japanese listening practice】',
      channel: 'FujiのJapanese Podcast',
      durationText: '14:26',
      viewsText: '34万回視聴',
      thumbnailUrl: 'https://i.ytimg.com/vi/ufNTZZ2zX2E/hqdefault.jpg',
    },
    {
      videoId: 'GUqFU5u7rLQ',
      title: 'Japanese Listening Practice With A Story #1 | Family [Beginner Level 1]',
      channel: "Japarrot!- Let's Learn Japanese",
      durationText: '6:21',
      viewsText: '272万回視聴',
      thumbnailUrl: 'https://i.ytimg.com/vi/GUqFU5u7rLQ/hqdefault.jpg',
    },
  ],
  en: [
    {
      videoId: 'b9OVPcW1gfY',
      title: 'Slow English Podcast #1 | Listen and learn clear, slow, natural English',
      channel: 'Volka English',
      durationText: '12:44',
      viewsText: '2.4M views',
      thumbnailUrl: 'https://i.ytimg.com/vi/b9OVPcW1gfY/hqdefault.jpg',
    },
    {
      videoId: 'VGoJrwil_7c',
      title: 'Slow English Podcast: My Trip to New York City Level B1',
      channel: 'Miss Honey',
      durationText: '25:35',
      viewsText: '993K views',
      thumbnailUrl: 'https://i.ytimg.com/vi/VGoJrwil_7c/hqdefault.jpg',
    },
    {
      videoId: 'h_obRl-ouzs',
      title: 'Slow English Podcast Speaking Practice | You become what you think',
      channel: 'LEP - Learn English Podcast',
      durationText: '17:48',
      viewsText: '539K views',
      thumbnailUrl: 'https://i.ytimg.com/vi/h_obRl-ouzs/hqdefault.jpg',
    },
    {
      videoId: 'aNYEtGxjGVc',
      title: 'Learn English with Podcast | Slow English Listening & Fluency A1 & A2',
      channel: 'English Unleashed: The Podcast',
      durationText: '19:01',
      viewsText: '15M views',
      thumbnailUrl: 'https://i.ytimg.com/vi/aNYEtGxjGVc/hqdefault.jpg',
    },
    {
      videoId: 'gejjMrJMxYs',
      title: 'Learn English with Stories | Slow English Podcast for Fluency & Shadowing',
      channel: 'English Unleashed: The Podcast',
      durationText: '22:16',
      viewsText: '1.6M views',
      thumbnailUrl: 'https://i.ytimg.com/vi/gejjMrJMxYs/hqdefault.jpg',
    },
    {
      videoId: 'elOvSr5FyxE',
      title: 'What we do at Christmas time | Improve your listening with Real Easy English',
      channel: 'BBC Learning English',
      durationText: '8:09',
      viewsText: '240K views',
      thumbnailUrl: 'https://i.ytimg.com/vi/elOvSr5FyxE/hqdefault.jpg',
    },
    {
      videoId: '24bcC4CoMGI',
      title: 'Slow English Podcast for Beginner | Listen and Speak',
      channel: 'Slow English Time',
      durationText: '16:02',
      viewsText: '1.4M views',
      thumbnailUrl: 'https://i.ytimg.com/vi/24bcC4CoMGI/hqdefault.jpg',
    },
    {
      videoId: 'MmUDYpfNJQU',
      title: 'Slow English Podcast to listen -- WHILE YOU SLEEP',
      channel: 'Miss Honey',
      durationText: '44:34',
      viewsText: '1.5M views',
      thumbnailUrl: 'https://i.ytimg.com/vi/MmUDYpfNJQU/hqdefault.jpg',
    },
  ],
};

const FAV_CHANNELS_STORAGE_KEY = 'philia_watch_fav_channels_v1';

export function loadFavoriteChannels(): string[] {
  try {
    const raw = localStorage.getItem(FAV_CHANNELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function saveFavoriteChannels(channels: string[]): void {
  try {
    const clean = Array.from(
      new Set(channels.map((c) => c.trim()).filter(Boolean))
    ).slice(0, 20);
    localStorage.setItem(FAV_CHANNELS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore
  }
}

const GROQ_KEY_STORAGE_KEY = 'philia_watch_groq_api_key_v1';

export function loadGroqApiKey(): string {
  try {
    return localStorage.getItem(GROQ_KEY_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGroqApiKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) localStorage.setItem(GROQ_KEY_STORAGE_KEY, clean);
    else localStorage.removeItem(GROQ_KEY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

async function invokeYouTubeProxy<T>(
  body: Record<string, unknown>
): Promise<T | null> {
  try {
    const { data, error } = await supabase.functions.invoke('youtube-proxy', {
      body,
    });
    if (error || !data) return null;
    return data as T;
  } catch {
    return null;
  }
}

export async function saveYouTubeTranscriptToCloudCache(payload: {
  videoId: string;
  title: string;
  author?: string;
  durationSec?: number;
  languageCode: string;
  isAuto?: boolean;
  cues: TranscriptCue[];
}): Promise<void> {
  if (!payload.videoId || payload.cues.length === 0) return;
  await invokeYouTubeProxy({
    action: 'cache_save',
    videoId: payload.videoId,
    title: payload.title,
    author: payload.author || '',
    durationSec: payload.durationSec || 0,
    lang: (payload.languageCode || 'ja').slice(0, 2).toLowerCase(),
    isAuto: Boolean(payload.isAuto),
    cues: payload.cues,
  });
}

export async function searchYouTubeViaCompanion(
  query: string,
  lang: 'ja' | 'en' = 'ja'
): Promise<YouTubeSearchResult[]> {
  // 1) Utamakan Supabase Edge Function (berjalan di HP/Android/iPhone/Linux tanpa Companion lokal)
  const cloud = await invokeYouTubeProxy<{
    ok?: boolean;
    items?: YouTubeSearchResult[];
  }>({
    action: 'search',
    query,
    lang,
  });
  if (cloud?.ok && Array.isArray(cloud.items) && cloud.items.length > 0) {
    return cloud.items;
  }

  // 2) Fallback ke Companion lokal bila tersedia
  const baseUrl = (
    loadCompanionSettings().url || 'http://127.0.0.1:41937'
  ).replace(/\/+$/, '');
  const res = await fetch(
    `${baseUrl}/youtube-search?q=${encodeURIComponent(query)}&lang=${encodeURIComponent(lang)}`,
    { signal: AbortSignal.timeout?.(5000) }
  );
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    items?: YouTubeSearchResult[];
  };
  if (!res.ok || !data.ok) {
    throw new Error(
      data.error ||
        'Pencarian YouTube sedang tidak tersedia. Coba beberapa saat lagi.'
    );
  }
  return Array.isArray(data.items) ? data.items : [];
}

export async function transcribeYouTubeWithGroqViaCompanion(
  videoId: string,
  lang: 'ja' | 'en' = 'ja',
  groqApiKey?: string
): Promise<TranscriptCue[]> {
  const baseUrl = (
    loadCompanionSettings().url || 'http://127.0.0.1:41937'
  ).replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/youtube-ai-transcribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      videoId,
      lang,
      groqApiKey: (groqApiKey ?? loadGroqApiKey()).trim(),
    }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    cues?: TranscriptCue[];
  };
  if (!res.ok || !data.ok) {
    throw new Error(
      data.error ||
        'Transkrip AI gagal. Pastikan Groq API Key sudah diisi & companion aktif.'
    );
  }
  const cues = Array.isArray(data.cues) ? data.cues : [];
  if (cues.length > 0) {
    void saveYouTubeTranscriptToCloudCache({
      videoId,
      title: `YouTube ${videoId}`,
      languageCode: lang,
      isAuto: true,
      cues,
    });
  }
  return cues;
}

// ---------- Cloud-First + Companion YouTube Transcript Fetch ----------
export async function fetchYouTubeTranscriptViaCompanion(
  videoId: string,
  lang: string = 'ja'
): Promise<FetchTranscriptResponse> {
  const langCode = (lang || 'ja').slice(0, 2).toLowerCase();

  // 1) Utamakan Supabase Edge Function (cache bersama + Supadata cloud bila aktif)
  // sehingga iPhone/Android/Linux langsung jalan tanpa `npm run tracker`.
  const cloud = await invokeYouTubeProxy<
    Partial<FetchTranscriptResponse> & {
      cues?: Array<{
        startMs: number;
        durationMs: number;
        text: string;
        translation?: string;
        words?: TranscriptWordTiming[];
      }>;
    }
  >({
    action: 'transcript',
    videoId,
    lang: langCode,
  });

  if (cloud?.ok && Array.isArray(cloud.cues) && cloud.cues.length > 0) {
    return {
      ok: true,
      videoId: String(cloud.videoId || videoId),
      title: String(cloud.title || `YouTube ${videoId}`),
      author: String(cloud.author || ''),
      durationSec: Number(cloud.durationSec || 0),
      languageCode: String(cloud.languageCode || langCode),
      isAuto: Boolean(cloud.isAuto),
      availableTracks: Array.isArray(cloud.availableTracks)
        ? cloud.availableTracks
        : [],
      cues: cloud.cues.map((c, idx) => ({
        id: `yt-${videoId}-${idx}-${c.startMs}`,
        startMs: Math.max(0, Math.round(Number(c.startMs || 0))),
        durationMs: Math.max(500, Math.round(Number(c.durationMs || 2500))),
        text: String(c.text || ''),
        ...(typeof c.translation === 'string' && c.translation.trim()
          ? { translation: c.translation.trim() }
          : {}),
        ...(Array.isArray(c.words) && c.words.length > 0
          ? {
              words: c.words.map((w) => ({
                text: String(w.text || ''),
                startMs: Math.max(0, Math.round(Number(w.startMs || 0))),
                endMs: Math.max(0, Math.round(Number(w.endMs || 0))),
              })),
            }
          : {}),
      })),
    };
  }

  // 2) Fallback ke Companion lokal (jika sedang aktif di PC ini)
  const baseUrl = (
    loadCompanionSettings().url || 'http://127.0.0.1:41937'
  ).replace(/\/+$/, '');
  const endpoint = `${baseUrl}/youtube-transcript?videoId=${encodeURIComponent(
    videoId
  )}&lang=${encodeURIComponent(langCode)}`;

  const res = await fetch(endpoint, {
    method: 'GET',
    signal: AbortSignal.timeout?.(12000),
  });
  const data = (await res.json()) as Partial<FetchTranscriptResponse> & {
    error?: string;
    cues?: Array<{
      startMs: number;
      durationMs: number;
      text: string;
      translation?: string;
      words?: TranscriptWordTiming[];
    }>;
  };

  if (!res.ok || !data.ok) {
    throw new Error(
      data.error ||
        'Transkrip otomatis untuk video ini belum tersedia di server.'
    );
  }

  const parsed: FetchTranscriptResponse = {
    ok: true,
    videoId: String(data.videoId || videoId),
    title: String(data.title || `YouTube ${videoId}`),
    author: String(data.author || ''),
    durationSec: Number(data.durationSec || 0),
    languageCode: String(data.languageCode || langCode),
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
          ...(typeof c.translation === 'string' && c.translation.trim()
            ? { translation: c.translation.trim() }
            : {}),
          ...(Array.isArray(c.words) && c.words.length > 0
            ? {
                words: c.words.map((w) => ({
                  text: String(w.text || ''),
                  startMs: Math.max(0, Math.round(Number(w.startMs || 0))),
                  endMs: Math.max(0, Math.round(Number(w.endMs || 0))),
                })),
              }
            : {}),
        }))
      : [],
  };

  // Simpan otomatis ke cache cloud Supabase supaya bisa langsung dibuka di HP/browser lain!
  if (parsed.cues.length > 0) {
    void saveYouTubeTranscriptToCloudCache({
      videoId: parsed.videoId,
      title: parsed.title,
      author: parsed.author,
      durationSec: parsed.durationSec,
      languageCode: langCode,
      isAuto: parsed.isAuto,
      cues: parsed.cues,
    });
  }

  return parsed;
}
