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
const POS_STORAGE_KEY = 'philia_watch_pos_v1';
const PREFS_STORAGE_KEY = 'philia_watch_learn_prefs_v2';
const SENTENCES_STORAGE_KEY = 'philia_watch_learn_sentences_v1';
const PRACTICE_STORAGE_KEY = 'philia_watch_learn_practice_v1';
const JA_ID_TRANS_CACHE_KEY = 'philia_watch_learn_ja_id_cache_v1';
const MAX_SAVED_VIDEOS = 12;
const MAX_SAVED_SENTENCES = 200;

export type WatchSubtitleFontId = 'default' | 'mincho' | 'maru' | 'kaku';
export type WatchSubtitleShadowId = 'none' | 'soft' | 'strong';
export type WatchSubtitleMaskMode = 'blur' | 'solid';

export interface WatchSubtitleMaskRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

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
  autoResumeAfterLookup: boolean;
  showTimestampOnSub: boolean;
  colorizeWords: boolean;
  highlightActiveReading: boolean;
  activeHighlightColor: string;
  largeText: boolean;
  subtitleFont: WatchSubtitleFontId;
  subtitleFontSize: number;
  subtitleSingleLine: boolean;
  subtitleLetterSpacing: number;
  subtitleOverlayOnVideo: boolean;
  subtitleOverlayBackground: boolean;
  subtitleBgOpacity: number;
  subtitleBottomOffsetPx: number;
  subtitleNormalBottomOffsetPx: number;
  subtitleTextColor: string;
  subtitleFuriganaColor: string;
  subtitleShadow: WatchSubtitleShadowId;
  subtitleOutlineWidth: number;
  hideSubtitle: boolean;
  subtitleMaskEnabled: boolean;
  subtitleMaskMode: WatchSubtitleMaskMode;
  subtitleMaskBlur: number;
  subtitleMaskRect: WatchSubtitleMaskRect;
  autoScroll: boolean;
  playbackRate: number;
}

export const DEFAULT_WATCH_MASK_RECT: WatchSubtitleMaskRect = {
  left: 0,
  top: 0.74,
  width: 1,
  height: 0.22,
};

export interface WatchMaskPreset {
  id: 'full-bottom' | 'wide-bottom' | 'left-bottom' | 'full-top';
  label: string;
  rect: WatchSubtitleMaskRect;
}

export const WATCH_MASK_PRESETS: WatchMaskPreset[] = [
  {
    id: 'full-bottom',
    label: 'Bawah Penuh',
    rect: { left: 0, top: 0.74, width: 1, height: 0.22 },
  },
  {
    id: 'wide-bottom',
    label: 'Bawah Lebar',
    rect: { left: 0, top: 0.66, width: 1, height: 0.30 },
  },
  {
    id: 'left-bottom',
    label: 'Bawah Kiri',
    rect: { left: 0, top: 0.70, width: 0.62, height: 0.26 },
  },
  {
    id: 'full-top',
    label: 'Atas Penuh',
    rect: { left: 0, top: 0.03, width: 1, height: 0.20 },
  },
];

const MASK_PROFILES_STORAGE_KEY = 'philia_watch_mask_profiles_v1';

export interface WatchMaskProfile {
  rect: WatchSubtitleMaskRect;
  blur: number;
  updatedAt: number;
}

function clampMaskRect(raw: WatchSubtitleMaskRect): WatchSubtitleMaskRect {
  const width = Math.min(1, Math.max(0.06, Number(raw.width) || DEFAULT_WATCH_MASK_RECT.width));
  const height = Math.min(1, Math.max(0.04, Number(raw.height) || DEFAULT_WATCH_MASK_RECT.height));
  const left = Math.min(1 - width, Math.max(0, Number(raw.left) || 0));
  const top = Math.min(1 - height, Math.max(0, Number(raw.top) || 0));
  return {
    left: Math.round(left * 10000) / 10000,
    top: Math.round(top * 10000) / 10000,
    width: Math.round(width * 10000) / 10000,
    height: Math.round(height * 10000) / 10000,
  };
}

export function normalizeMaskChannelKey(channel?: string | null): string {
  const clean = String(channel || '').trim().toLowerCase();
  if (!clean || clean === 'youtube' || clean === 'local' || clean === 'unknown') {
    return '';
  }
  return clean.slice(0, 120);
}

function readAllMaskProfiles(): Record<string, WatchMaskProfile> {
  try {
    const raw = localStorage.getItem(MASK_PROFILES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, WatchMaskProfile>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadWatchMaskProfile(opts: {
  videoId?: string | null;
  channel?: string | null;
}): WatchMaskProfile | null {
  try {
    const all = readAllMaskProfiles();
    const vid = String(opts.videoId || '').trim();
    const chKey = normalizeMaskChannelKey(opts.channel);
    const hit =
      (vid && all[`video:${vid}`]) ||
      (chKey && all[`channel:${chKey}`]) ||
      null;
    if (!hit || !hit.rect) return null;
    const blur = Number.isFinite(Number(hit.blur))
      ? Math.round(Math.min(32, Math.max(4, Number(hit.blur))))
      : DEFAULT_WATCH_PREFS.subtitleMaskBlur;
    return {
      rect: clampMaskRect(hit.rect),
      blur,
      updatedAt: Number(hit.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

export function saveWatchMaskProfile(opts: {
  videoId?: string | null;
  channel?: string | null;
  rect: WatchSubtitleMaskRect;
  blur: number;
}): void {
  try {
    const all = readAllMaskProfiles();
    const now = Date.now();
    const profile: WatchMaskProfile = {
      rect: clampMaskRect(opts.rect),
      blur: Math.round(Math.min(32, Math.max(4, Number(opts.blur) || DEFAULT_WATCH_PREFS.subtitleMaskBlur))),
      updatedAt: now,
    };
    const vid = String(opts.videoId || '').trim();
    const chKey = normalizeMaskChannelKey(opts.channel);
    if (vid) all[`video:${vid}`] = profile;
    if (chKey) all[`channel:${chKey}`] = profile;
    const entries = Object.entries(all).sort(
      (a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0)
    );
    const trimmed = Object.fromEntries(entries.slice(0, 120));
    localStorage.setItem(MASK_PROFILES_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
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
  autoResumeAfterLookup: true,
  showTimestampOnSub: false,
  colorizeWords: true,
  highlightActiveReading: true,
  activeHighlightColor: '#2dd4bf',
  largeText: false,
  subtitleFont: 'default',
  subtitleFontSize: 18,
  subtitleSingleLine: false,
  subtitleLetterSpacing: 0,
  subtitleOverlayOnVideo: false,
  subtitleOverlayBackground: true,
  subtitleBgOpacity: 75,
  subtitleBottomOffsetPx: 76,
  subtitleNormalBottomOffsetPx: 24,
  subtitleTextColor: 'auto',
  subtitleFuriganaColor: 'auto',
  subtitleShadow: 'soft',
  subtitleOutlineWidth: 0,
  hideSubtitle: false,
  subtitleMaskEnabled: false,
  subtitleMaskMode: 'blur',
  subtitleMaskBlur: 14,
  subtitleMaskRect: DEFAULT_WATCH_MASK_RECT,
  autoScroll: true,
  playbackRate: 1,
};

const VALID_SUBTITLE_FONTS: WatchSubtitleFontId[] = [
  'default',
  'mincho',
  'maru',
  'kaku',
];

export function loadWatchPrefs(): WatchLearnPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_WATCH_PREFS;
    const parsed = JSON.parse(raw) as Partial<WatchLearnPrefs>;
    const legacyLarge = Boolean(parsed.largeText);
    const subtitleFont: WatchSubtitleFontId =
      typeof parsed.subtitleFont === 'string' &&
      VALID_SUBTITLE_FONTS.includes(parsed.subtitleFont as WatchSubtitleFontId)
        ? (parsed.subtitleFont as WatchSubtitleFontId)
        : 'default';
    const rawSize = Number(parsed.subtitleFontSize);
    const subtitleFontSize =
      Number.isFinite(rawSize) && rawSize > 0
        ? Math.round(Math.min(52, Math.max(18, rawSize)))
        : legacyLarge
          ? 24
          : DEFAULT_WATCH_PREFS.subtitleFontSize;
    const rawSpacing = Number(parsed.subtitleLetterSpacing);
    const subtitleLetterSpacing = Number.isFinite(rawSpacing)
      ? Math.round(Math.min(0.25, Math.max(-0.02, rawSpacing)) * 100) / 100
      : DEFAULT_WATCH_PREFS.subtitleLetterSpacing;
    const subtitleShadow: WatchSubtitleShadowId =
      parsed.subtitleShadow === 'none' ||
      parsed.subtitleShadow === 'soft' ||
      parsed.subtitleShadow === 'strong'
        ? parsed.subtitleShadow
        : DEFAULT_WATCH_PREFS.subtitleShadow;
    const rawOutline = Number(parsed.subtitleOutlineWidth);
    const subtitleOutlineWidth = Number.isFinite(rawOutline)
      ? Math.round(Math.min(4, Math.max(0, rawOutline)) * 2) / 2
      : DEFAULT_WATCH_PREFS.subtitleOutlineWidth;
    const subtitleOverlayBackground =
      typeof parsed.subtitleOverlayBackground === 'boolean'
        ? parsed.subtitleOverlayBackground
        : true;
    const rawBgOpacity =
      parsed.subtitleBgOpacity !== undefined
        ? Number(parsed.subtitleBgOpacity)
        : subtitleOverlayBackground
          ? DEFAULT_WATCH_PREFS.subtitleBgOpacity
          : 0;
    const subtitleBgOpacity = Number.isFinite(rawBgOpacity)
      ? Math.round(Math.min(100, Math.max(0, rawBgOpacity)) / 5) * 5
      : DEFAULT_WATCH_PREFS.subtitleBgOpacity;
    const rawBlur = Number(parsed.subtitleMaskBlur);
    const subtitleMaskBlur = Number.isFinite(rawBlur)
      ? Math.round(Math.min(32, Math.max(4, rawBlur)))
      : DEFAULT_WATCH_PREFS.subtitleMaskBlur;
    const rawRect = parsed.subtitleMaskRect;
    const maskW =
      rawRect && Number.isFinite(Number(rawRect.width))
        ? Math.min(1, Math.max(0.06, Number(rawRect.width)))
        : DEFAULT_WATCH_MASK_RECT.width;
    const maskH =
      rawRect && Number.isFinite(Number(rawRect.height))
        ? Math.min(1, Math.max(0.04, Number(rawRect.height)))
        : DEFAULT_WATCH_MASK_RECT.height;
    const maskL =
      rawRect && Number.isFinite(Number(rawRect.left))
        ? Math.min(1 - maskW, Math.max(0, Number(rawRect.left)))
        : DEFAULT_WATCH_MASK_RECT.left;
    const maskT =
      rawRect && Number.isFinite(Number(rawRect.top))
        ? Math.min(1 - maskH, Math.max(0, Number(rawRect.top)))
        : DEFAULT_WATCH_MASK_RECT.top;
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
      autoResumeAfterLookup:
        typeof parsed.autoResumeAfterLookup === 'boolean'
          ? parsed.autoResumeAfterLookup
          : true,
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
      largeText: legacyLarge,
      subtitleFont,
      subtitleFontSize,
      subtitleSingleLine:
        typeof parsed.subtitleSingleLine === 'boolean'
          ? parsed.subtitleSingleLine
          : DEFAULT_WATCH_PREFS.subtitleSingleLine,
      subtitleLetterSpacing,
      subtitleOverlayOnVideo: Boolean(parsed.subtitleOverlayOnVideo),
      subtitleOverlayBackground,
      subtitleBgOpacity,
      subtitleBottomOffsetPx:
        typeof parsed.subtitleBottomOffsetPx === 'number' &&
        Number.isFinite(parsed.subtitleBottomOffsetPx)
          ? Math.min(320, Math.max(16, Math.round(parsed.subtitleBottomOffsetPx)))
          : DEFAULT_WATCH_PREFS.subtitleBottomOffsetPx,
      subtitleNormalBottomOffsetPx:
        typeof parsed.subtitleNormalBottomOffsetPx === 'number' &&
        Number.isFinite(parsed.subtitleNormalBottomOffsetPx)
          ? Math.min(180, Math.max(8, Math.round(parsed.subtitleNormalBottomOffsetPx)))
          : DEFAULT_WATCH_PREFS.subtitleNormalBottomOffsetPx,
      subtitleTextColor:
        typeof parsed.subtitleTextColor === 'string' &&
        (parsed.subtitleTextColor === 'auto' ||
          /^#[0-9a-fA-F]{6}$/.test(parsed.subtitleTextColor))
          ? parsed.subtitleTextColor
          : 'auto',
      subtitleFuriganaColor:
        typeof parsed.subtitleFuriganaColor === 'string' &&
        (parsed.subtitleFuriganaColor === 'auto' ||
          /^#[0-9a-fA-F]{6}$/.test(parsed.subtitleFuriganaColor))
          ? parsed.subtitleFuriganaColor
          : 'auto',
      subtitleShadow,
      subtitleOutlineWidth,
      hideSubtitle: Boolean(parsed.hideSubtitle),
      subtitleMaskEnabled: Boolean(parsed.subtitleMaskEnabled),
      subtitleMaskMode: parsed.subtitleMaskMode === 'solid' ? 'solid' : 'blur',
      subtitleMaskBlur,
      subtitleMaskRect: {
        left: Math.round(maskL * 10000) / 10000,
        top: Math.round(maskT * 10000) / 10000,
        width: Math.round(maskW * 10000) / 10000,
        height: Math.round(maskH * 10000) / 10000,
      },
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

let transCachePersistTimer: number | null = null;

function persistTransCache(): void {
  if (!transCache) return;
  if (transCachePersistTimer !== null) return;
  transCachePersistTimer = window.setTimeout(() => {
    transCachePersistTimer = null;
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
  }, 2000);
}

const JP_CHAR_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/;

function detectTranslateSourceLang(text: string, hint: string): string {
  const norm = (hint || 'auto').slice(0, 2).toLowerCase();
  if (JP_CHAR_RE.test(text)) return 'ja';
  if (norm === 'ja' && !JP_CHAR_RE.test(text)) return 'auto';
  return norm === 'id' ? 'id' : norm || 'auto';
}

const endpointBlockedUntil: Record<string, number> = {};
const RATE_LIMIT_COOLDOWN_MS = 60_000;

function isEndpointAvailable(key: string): boolean {
  return Date.now() >= (endpointBlockedUntil[key] || 0);
}

function blockEndpoint(key: string, ms = RATE_LIMIT_COOLDOWN_MS): void {
  endpointBlockedUntil[key] = Date.now() + ms;
}

type TranslateProviderResult =
  | { status: 'ok'; text: string }
  | { status: 'rate_limited' }
  | { status: 'error' };

async function callTranslateProvider(
  provider: 'clients5' | 'at' | 'gtx',
  text: string,
  sl: string
): Promise<TranslateProviderResult> {
  if (!isEndpointAvailable(provider)) return { status: 'rate_limited' };
  const encSl = encodeURIComponent(sl);
  const encQ = encodeURIComponent(text);
  const url =
    provider === 'clients5'
      ? `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encSl}&tl=id&q=${encQ}`
      : provider === 'at'
        ? `https://translate.googleapis.com/translate_a/single?client=at&sl=${encSl}&tl=id&dt=t&q=${encQ}`
        : `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encSl}&tl=id&dt=t&q=${encQ}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout?.(7000) });
    if (res.status === 429 || res.status === 403) {
      blockEndpoint(provider);
      return { status: 'rate_limited' };
    }
    if (!res.ok) return { status: 'error' };
    const data = (await res.json()) as unknown;
    let out = '';
    if (provider === 'clients5') {
      if (Array.isArray(data) && typeof data[0] === 'string') {
        out = data[0];
      } else if (Array.isArray(data) && Array.isArray(data[0]) && typeof data[0][0] === 'string') {
        out = data[0][0];
      }
    } else {
      const first = Array.isArray(data) ? (data[0] as unknown) : null;
      if (Array.isArray(first)) {
        out = (first as Array<Array<unknown>>)
          .map((chunk) => (Array.isArray(chunk) ? String(chunk[0] ?? '') : ''))
          .join('');
      }
    }
    return out ? { status: 'ok', text: out } : { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

async function fetchGoogleTranslateText(
  text: string,
  sl: string
): Promise<{ text: string | null; rateLimitedAll: boolean }> {
  const providers: Array<'clients5' | 'at' | 'gtx'> = ['clients5', 'at', 'gtx'];
  let sawRateLimit = false;
  let sawAttempt = false;
  for (const p of providers) {
    if (!isEndpointAvailable(p)) {
      sawRateLimit = true;
      continue;
    }
    sawAttempt = true;
    const r = await callTranslateProvider(p, text, sl);
    if (r.status === 'ok') {
      return { text: r.text, rateLimitedAll: false };
    }
    if (r.status === 'rate_limited') sawRateLimit = true;
  }
  return { text: null, rateLimitedAll: sawRateLimit && !sawAttempt ? true : sawRateLimit };
}

async function fetchMyMemoryTranslateText(
  text: string,
  sl: string
): Promise<string | null> {
  if (!isEndpointAvailable('mymemory')) return null;
  try {
    const pairSl = sl === 'auto' ? (JP_CHAR_RE.test(text) ? 'ja' : 'en') : sl;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text.slice(0, 480)
    )}&langpair=${encodeURIComponent(`${pairSl}|id`)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout?.(7000) });
    if (res.status === 429 || res.status === 403) {
      blockEndpoint('mymemory');
      return null;
    }
    if (!res.ok) return null;
    const data = (await res.json()) as {
      responseData?: { translatedText?: string };
      responseStatus?: number;
    };
    const out = String(data?.responseData?.translatedText || '').trim();
    if (!out || out === text || /MYMEMORY WARNING/i.test(out)) return null;
    return out;
  } catch {
    return null;
  }
}

/** Ambil terjemahan Sub Indo dari cache memori/localStorage secara sinkron (0ms). */
export function getCachedIndonesianTranslation(
  text: string,
  sourceLang: string = 'auto'
): string | null {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  const normalizedLang = detectTranslateSourceLang(clean, sourceLang);
  if (normalizedLang === 'id') return clean;
  const cache = loadTransCache();
  return cache[`${normalizedLang}:${clean}`] ?? cache[`${normalizedLang}:${text.trim()}`] ?? null;
}

export async function translateTextToIndonesian(
  text: string,
  sourceLang: string = 'auto'
): Promise<string | null> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  const normalizedLang = detectTranslateSourceLang(clean, sourceLang);
  if (normalizedLang === 'id') return clean;
  const cache = loadTransCache();
  const cacheKey = `${normalizedLang}:${clean}`;
  if (cache[cacheKey]) return cache[cacheKey];

  const g = await fetchGoogleTranslateText(clean, normalizedLang);
  const rawOut =
    (g.text && g.text.trim() !== clean ? g.text.trim() : null) ||
    (await fetchMyMemoryTranslateText(clean, normalizedLang));
  if (!rawOut) return null;
  cache[cacheKey] = rawOut;
  persistTransCache();
  return rawOut;
}

async function translateJoinedChunk(
  items: string[],
  normalizedLang: string
): Promise<Array<string | null>> {
  if (items.length === 0) return [];
  if (items.length === 1) {
    return [await translateTextToIndonesian(items[0], normalizedLang)];
  }
  const joined = items.join('\n');
  const g = await fetchGoogleTranslateText(joined, normalizedLang);
  if (g.text) {
    const lines = g.text.split('\n');
    if (lines.length === items.length) {
      return lines.map((line, i) => {
        const out = line.trim();
        return out && out !== items[i] ? out : null;
      });
    }
    // Line-count mismatch on a 200 OK response: bisect cleanly instead of dropping all.
    if (items.length <= 2) {
      return await Promise.all(
        items.map((t) => translateTextToIndonesian(t, normalizedLang))
      );
    }
    const mid = Math.ceil(items.length / 2);
    const [left, right] = await Promise.all([
      translateJoinedChunk(items.slice(0, mid), normalizedLang),
      translateJoinedChunk(items.slice(mid), normalizedLang),
    ]);
    return [...left, ...right];
  }
  // Never spam-bisect when providers are rate-limiting (HTTP 429) or unreachable.
  return items.map(() => null);
}

/** Terjemahkan sekumpulan kalimat dengan chunk aman (bebas HTTP 414, anti-429, fallback multi-endpoint). */
export async function translateBatchToIndonesian(
  texts: string[],
  sourceLang: string = 'auto'
): Promise<Array<string | null>> {
  if (texts.length === 0) return [];
  const cleanedTexts = texts.map((t) => t.replace(/\s+/g, ' ').trim());
  const sample = cleanedTexts.find(Boolean) || '';
  const normalizedLang = detectTranslateSourceLang(sample, sourceLang);
  if (normalizedLang === 'id') return texts;
  const cache = loadTransCache();
  const results: Array<string | null> = cleanedTexts.map((clean, idx) =>
    clean
      ? cache[`${normalizedLang}:${clean}`] ??
        cache[`${normalizedLang}:${texts[idx].trim()}`] ??
        null
      : null
  );
  const missingIdx: number[] = [];
  for (let i = 0; i < cleanedTexts.length; i += 1) {
    if (!results[i] && cleanedTexts[i]) missingIdx.push(i);
  }
  if (missingIdx.length === 0) return results;

  // Group into safe GET chunks (<= 25 lines and encoded query <= 3000 bytes).
  const subChunks: number[][] = [];
  let cur: number[] = [];
  let curEncoded = 0;
  for (const idx of missingIdx) {
    const encLen = encodeURIComponent(cleanedTexts[idx]).length + 3;
    if (cur.length > 0 && (cur.length >= 25 || curEncoded + encLen > 3000)) {
      subChunks.push(cur);
      cur = [];
      curEncoded = 0;
    }
    cur.push(idx);
    curEncoded += encLen;
  }
  if (cur.length > 0) subChunks.push(cur);

  let filled = 0;
  // Run sub-chunks sequentially to avoid tripping Google/MyMemory HTTP 429 limits.
  for (let cIdx = 0; cIdx < subChunks.length; cIdx += 1) {
    const idxs = subChunks[cIdx];
    const outs = await translateJoinedChunk(
      idxs.map((i) => cleanedTexts[i]),
      normalizedLang
    );
    idxs.forEach((origIdx, k) => {
      const out = outs[k];
      if (out) {
        results[origIdx] = out;
        cache[`${normalizedLang}:${cleanedTexts[origIdx]}`] = out;
        filled += 1;
      }
    });
    if (cIdx + 1 < subChunks.length) {
      await new Promise((r) => window.setTimeout(r, 80));
    }
  }

  if (filled > 0) persistTransCache();
  return results;
}

// ---------- History ("Lanjutkan menonton") ----------
function readWatchPositions(): Record<string, number> {
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeWatchPosition(videoId: string, sec: number): void {
  try {
    const map = readWatchPositions();
    map[videoId] = Math.max(0, Math.floor(sec));
    const keys = Object.keys(map);
    if (keys.length > 80) {
      for (const k of keys.slice(0, keys.length - 80)) {
        delete map[k];
      }
    }
    localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadWatchHistory(): SavedWatchVideo[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const posMap = readWatchPositions();
    return parsed
      .filter(
        (item): item is SavedWatchVideo =>
          item &&
          typeof item === 'object' &&
          typeof item.videoId === 'string' &&
          Array.isArray(item.cues)
      )
      .map((item) =>
        typeof posMap[item.videoId] === 'number'
          ? { ...item, lastPositionSec: posMap[item.videoId] }
          : item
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
  writeWatchPosition(item.videoId, item.lastPositionSec || 0);
  const prev = loadWatchHistory().filter((v) => v.videoId !== item.videoId);
  const next = [{ ...item, updatedAt: Date.now() }, ...prev].slice(
    0,
    MAX_SAVED_VIDEOS
  );
  saveWatchHistory(next);
  return next;
}

/**
 * Lightweight playback timestamp writer (< 1 KB JSON key) so the 8s save
 * during video playback NEVER parses/stringifies megabytes of cues!
 */
export function updateWatchProgress(
  videoId: string,
  lastPositionSec: number
): void {
  writeWatchPosition(videoId, lastPositionSec);
}

export function removeWatchHistoryItem(videoId: string): SavedWatchVideo[] {
  try {
    const map = readWatchPositions();
    delete map[videoId];
    localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  const next = loadWatchHistory().filter((v) => v.videoId !== videoId);
  saveWatchHistory(next);
  return next;
}

export function clearAllWatchData(): void {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
    localStorage.removeItem(POS_STORAGE_KEY);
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
  publishedText?: string;
  thumbnailUrl: string;
}

/**
 * Katalog video asli (terverifikasi) untuk fallback saat Companion lokal tidak
 * aktif (mis. dibuka dari HP, Linux, atau perangkat lain tanpa tracker-agent).
 */
export const CURATED_VIDEOS_BY_LANG: Record<'ja' | 'en', YouTubeSearchResult[]> = {
  ja: [
    {
      videoId: "SmxSCZzV7j0",
      title: "自然な日本語ってなに？ Japanese Listening Practice N3・N2向け Ep.622",
      channel: "Bite Size Japanese",
      durationText: "24:20",
      viewsText: "68万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/SmxSCZzV7j0/hqdefault.jpg",
    },
    {
      videoId: "C9VabhxOPbA",
      title: "会話のアドバイス / Get better slowly (Japanese Podcast for Listening Practice)",
      channel: "YUYUの日本語Podcast",
      durationText: "17:13",
      viewsText: "94万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/C9VabhxOPbA/hqdefault.jpg",
    },
    {
      videoId: "J_1p8pCcFPU",
      title: "EP017 (N2-N1) | Natural Japanese Speaking Style | 自然な話し方",
      channel: "Easy Japanese",
      durationText: "15:42",
      viewsText: "12万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/J_1p8pCcFPU/hqdefault.jpg",
    },
    {
      videoId: "lXcXkOa5LAU",
      title: "【N5】Easy Japanese Conversation Podcast with @OkkeiJapanese",
      channel: "Japanese with Shun",
      durationText: "13:40",
      viewsText: "57万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/lXcXkOa5LAU/hqdefault.jpg",
    },
    {
      videoId: "notJC37E6vA",
      title: "【N5-N4】Easy Japanese Listening with YUYU NIHONGO",
      channel: "Japanese with Shun",
      durationText: "9:04",
      viewsText: "41万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/notJC37E6vA/hqdefault.jpg",
    },
    {
      videoId: "XkJ2qeynXgM",
      title: "【Japanese Listening】ビジネスの挨拶 | N2 level podcast with subtitle",
      channel: "HINA Japanese",
      durationText: "10:29",
      viewsText: "3.2万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/XkJ2qeynXgM/hqdefault.jpg",
    },
    {
      videoId: "ufNTZZ2zX2E",
      title: "Casual talk in Japanese - Feeling behind in life 【Japanese listening practice】",
      channel: "FujiのJapanese Podcast",
      durationText: "14:26",
      viewsText: "34万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/ufNTZZ2zX2E/hqdefault.jpg",
    },
    {
      videoId: "GUqFU5u7rLQ",
      title: "Japanese Listening Practice With A Story #1 | Family [Beginner Level 1]",
      channel: "Japarrot!- Let's Learn Japanese",
      durationText: "6:21",
      viewsText: "272万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/GUqFU5u7rLQ/hqdefault.jpg",
    },
    {
      videoId: "yKINx0VaC-Y",
      title: "【Japanese Podcast #39】「また今度」の本当の意味⁉️ / 日本人の断り方",
      channel: "peko peko vlog",
      durationText: "27:29",
      viewsText: "",
      thumbnailUrl: "https://i.ytimg.com/vi/yKINx0VaC-Y/hqdefault.jpg",
    },
    {
      videoId: "noeWBLBSp-U",
      title: "クリスマスについて話そう！ Japanese Listening Practice N3・N2レベル【中級】Ep.753",
      channel: "Bite Size Japanese",
      durationText: "25:54",
      viewsText: "3.1万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/noeWBLBSp-U/hqdefault.jpg",
    },
    {
      videoId: "67-fAdvRpSA",
      title: "【1hour Podcast】😣運動も勉強もできない…だらしない…、僕の人生の失敗について (Japanese Podcast for Listening practice- intermedio)",
      channel: "YUYUの日本語Podcast",
      durationText: "1:00:51",
      viewsText: "8.3万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/67-fAdvRpSA/hqdefault.jpg",
    },
    {
      videoId: "As-lAVefGIU",
      title: "I finally met けんさん in Taiwan!! / Easy Japanese Listening Practice (N4-N3)",
      channel: "Japanese with Shun",
      durationText: "1:01:14",
      viewsText: "6.7万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/As-lAVefGIU/hqdefault.jpg",
    },
    {
      videoId: "4NCO7TES0lA",
      title: "雑談！1hour Immersion Japanese Listening Practice N3・N2レベル【中級】Ep.663",
      channel: "Bite Size Japanese",
      durationText: "59:09",
      viewsText: "35万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/4NCO7TES0lA/hqdefault.jpg",
    },
    {
      videoId: "bGSIxgnNITk",
      title: "仕事と人生 Japanese Listening Practice N3・N2レベル【中級】Ep.681",
      channel: "Bite Size Japanese",
      durationText: "28:19",
      viewsText: "9.4万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/bGSIxgnNITk/hqdefault.jpg",
    },
    {
      videoId: "mnNZyX7UIpA",
      title: "自然な日本語、不自然な日本語 (Japanese Podcast for Listening practice)",
      channel: "YUYUの日本語Podcast",
      durationText: "44:31",
      viewsText: "4.1万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/mnNZyX7UIpA/hqdefault.jpg",
    },
    {
      videoId: "tf3YjF1DdOc",
      title: "旅行の話をしよう！好きな旅行とか旅行のトラブルとか😅🧳 Japanese Listening Practice N3・N2レベル【中級】Ep.731",
      channel: "Bite Size Japanese",
      durationText: "32:13",
      viewsText: "7.7万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/tf3YjF1DdOc/hqdefault.jpg",
    },
    {
      videoId: "Vl9xPl93HgE",
      title: "[N5 - N4] 78-minute SIMPLE Japanese listening practice | Daily life of Japanese girl|",
      channel: "Learn Easy Japanese with Kaneko",
      durationText: "1:18:11",
      viewsText: "18万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/Vl9xPl93HgE/hqdefault.jpg",
    },
    {
      videoId: "x-KklMb9FAw",
      title: "Talking About Japanese Breakfast (日本の朝ごはん) | Japanese Daily Podcast",
      channel: "Japanese Daily Podcast",
      durationText: "16:23",
      viewsText: "21万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/x-KklMb9FAw/hqdefault.jpg",
    },
    {
      videoId: "Ky39V29HUrk",
      title: "日本人の日常会話の話し方 Japanese Listening Practice N3・N2レベル【中級】Ep.661",
      channel: "Bite Size Japanese",
      durationText: "21:30",
      viewsText: "8.3万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/Ky39V29HUrk/hqdefault.jpg",
    },
    {
      videoId: "tCsYiUNq2Qk",
      title: "Learn Japanese in Your Sleep: 500 Daily Phrases (N5–N4)",
      channel: "30s Japanese Conversation Every Day",
      durationText: "1:11:11",
      viewsText: "34万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/tCsYiUNq2Qk/hqdefault.jpg",
    },
    {
      videoId: "Frz7O9ztDRk",
      title: "[N5-N4]  15-minute simple Japanese listening practice | Your First Day in Tokyo",
      channel: "tokiwa-japanese",
      durationText: "16:41",
      viewsText: "32万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/Frz7O9ztDRk/hqdefault.jpg",
    },
    {
      videoId: "LGohXvPEjK4",
      title: "🇯🇵 JAPANESE Listening Practice for Beginners ||16 Easy Conversations You Need to Know!|| JLPT N5–N4",
      channel: "Talk in Tokyo",
      durationText: "43:09",
      viewsText: "2490回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/LGohXvPEjK4/hqdefault.jpg",
    },
    {
      videoId: "K0Jnud4tpBE",
      title: "1 Hour N4 Japanese Listening Practice! Immersion Learning! #171",
      channel: "けんさんおかえり Japanese",
      durationText: "1:02:19",
      viewsText: "9.1万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/K0Jnud4tpBE/hqdefault.jpg",
    },
    {
      videoId: "Ami_8Iqqc4g",
      title: "Slow Japanese Listening Practice | 20 Min Compilation for Beginners (JLPT N5)",
      channel: "Tokyo Slow Japanese",
      durationText: "21:36",
      viewsText: "38万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/Ami_8Iqqc4g/hqdefault.jpg",
    },
    {
      videoId: "Yhc0NAj6Qjk",
      title: "[N4 - N5] Daily Life Japanese Conversation Practice || Podcast #1",
      channel: "JLPT Japanese",
      durationText: "11:48",
      viewsText: "3.3万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/Yhc0NAj6Qjk/hqdefault.jpg",
    },
    {
      videoId: "TJm40zSjzqM",
      title: "[N5-N4] 20-minute simple Japanese listening practice | Kyoto & Osaka by Shinkansen",
      channel: "tokiwa-japanese",
      durationText: "21:56",
      viewsText: "6万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/TJm40zSjzqM/hqdefault.jpg",
    },
    {
      videoId: "7vv2YNmlROc",
      title: "JLPT N4 JAPANESE LISTENING PRACTICE TEST 2025 WITH ANSWERS ちょうかい",
      channel: "The Nihongo Nook",
      durationText: "36:03",
      viewsText: "42万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/7vv2YNmlROc/hqdefault.jpg",
    },
    {
      videoId: "4K10HB3-bdk",
      title: "[N5 - N4] 25-minute simple Japanese listening | My week as a Japanese student |",
      channel: "Learn Easy Japanese with Kaneko",
      durationText: "25:04",
      viewsText: "58万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/4K10HB3-bdk/hqdefault.jpg",
    },
    {
      videoId: "0V2y7VVfumI",
      title: "1 Hour Easy Japanese Immersion | Comprehensible Japanese Listening N5-N3",
      channel: "けんさんおかえり Japanese",
      durationText: "1:03:30",
      viewsText: "9.3万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/0V2y7VVfumI/hqdefault.jpg",
    },
    {
      videoId: "ApkeAa11Qr0",
      title: "【N5-N4】Moving to a New apartment in Nagoya / Easy Japanese listening practice",
      channel: "Japanese with Shun",
      durationText: "25:55",
      viewsText: "3.6万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/ApkeAa11Qr0/hqdefault.jpg",
    },
    {
      videoId: "JMvZY2D6eMs",
      title: "[N5 - N4] 45-minute simple Japanese listening | Rainy Days & Family Trip to Kyoto",
      channel: "Learn Easy Japanese with Kaneko",
      durationText: "43:44",
      viewsText: "8.7万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/JMvZY2D6eMs/hqdefault.jpg",
    },
    {
      videoId: "JB3uJfkZtxM",
      title: "久しぶりの再会と日常会話｜Japanese Listening Practice｜JLPT N5–N4｜Long Time No See – Daily Japanese Conversation",
      channel: "Japanese DaiSuki",
      durationText: "1:01:56",
      viewsText: "11万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/JB3uJfkZtxM/hqdefault.jpg",
    },
    {
      videoId: "cG3TfQRy-2E",
      title: "EP046 (N3-N2)| Learn Japanese Through an Airport Conversation | 空港で聞くやさしい言葉",
      channel: "Easy Japanese",
      durationText: "15:17",
      viewsText: "2.2万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/cG3TfQRy-2E/hqdefault.jpg",
    },
    {
      videoId: "YPrDGmDt3cI",
      title: "人間関係について|友達は少なくていい？Japanese Listening Practice N3・N2レベル【中級】Ep.685",
      channel: "Bite Size Japanese",
      durationText: "27:45",
      viewsText: "9.5万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/YPrDGmDt3cI/hqdefault.jpg",
    },
    {
      videoId: "2xLImLhGzv0",
      title: "ふるさと・家について話そう！ Japanese Listening Practice N3・N2レベル【中級】Ep.744",
      channel: "Bite Size Japanese",
      durationText: "26:00",
      viewsText: "4.3万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/2xLImLhGzv0/hqdefault.jpg",
    },
    {
      videoId: "bhBDf8Q80ao",
      title: "日本人はどう愛を伝える？(家族やパートナー、友達) Japanese Listening Practice N3・N2レベル【中級】Ep.727",
      channel: "Bite Size Japanese",
      durationText: "20:52",
      viewsText: "6.8万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/bhBDf8Q80ao/hqdefault.jpg",
    },
    {
      videoId: "Fwj3tH4Uls8",
      title: "私が苦手な人のタイプ Japanese Listening Practice N3・N2レベル【中級】Ep.729",
      channel: "Bite Size Japanese",
      durationText: "23:17",
      viewsText: "8.2万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/Fwj3tH4Uls8/hqdefault.jpg",
    },
    {
      videoId: "J7BXhKSqH6o",
      title: "私のこれまでの人生 Japanese Listening Practice N3・N2レベル【中級】Ep.633",
      channel: "Bite Size Japanese",
      durationText: "25:06",
      viewsText: "11万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/J7BXhKSqH6o/hqdefault.jpg",
    },
    {
      videoId: "UXX2p47i5Jo",
      title: "私が日本を出た理由 Japanese Listening Practice N3・N2レベル【中級】Ep.714",
      channel: "Bite Size Japanese",
      durationText: "24:58",
      viewsText: "5万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/UXX2p47i5Jo/hqdefault.jpg",
    },
    {
      videoId: "QYDaQJcCmpQ",
      title: "人生を楽しく生きる方法 Japanese Listening Practice N3・N2レベル【中級】Ep.692",
      channel: "Bite Size Japanese",
      durationText: "27:08",
      viewsText: "6.7万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/QYDaQJcCmpQ/hqdefault.jpg",
    },
    {
      videoId: "az04VAeCbWs",
      title: "1 hour Immersion! 日本語でおしゃべり（夫の新しい仕事や妹のこと）Japanese Listening Practice N3・N2レベル【中級】Ep.728",
      channel: "Bite Size Japanese",
      durationText: "56:44",
      viewsText: "10万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/az04VAeCbWs/hqdefault.jpg",
    },
    {
      videoId: "JooCVz3wFaE",
      title: "時間の使い方を考える Japanese Listening Practice N3・N2レベル【中級】Ep.624",
      channel: "Bite Size Japanese",
      durationText: "21:45",
      viewsText: "13万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/JooCVz3wFaE/hqdefault.jpg",
    },
    {
      videoId: "TMBSF8AXdoM",
      title: "会話のコツ！人と話すと疲れない？ Japanese Listening Practice N3・N2レベル【中級】Ep.737",
      channel: "Bite Size Japanese",
      durationText: "18:06",
      viewsText: "4.2万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/TMBSF8AXdoM/hqdefault.jpg",
    },
    {
      videoId: "fNAmqQy9U8k",
      title: "日本語教師15年、ついに「日本語を話すための教科書」を作りました！ / I'm Finally Publishing My Own Textbook!",
      channel: "YUYUの日本語Podcast",
      durationText: "22:45",
      viewsText: "3.4万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/fNAmqQy9U8k/hqdefault.jpg",
    },
    {
      videoId: "FepyVI7dBQ8",
      title: "日本人は1000年前から紅葉が好きだった？紅葉狩りの歴史と文学 / Why Have Japanese People Loved Autumn Leaves for 1,000 Years?",
      channel: "YUYUの日本語Podcast",
      durationText: "40:28",
      viewsText: "4.9万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/FepyVI7dBQ8/hqdefault.jpg",
    },
    {
      videoId: "FVnhw0mVH_Q",
      title: "なぜ会話レッスンを受けても、日本語会話ができないのか？ / Why Japanese Conversation Lessons Aren’t Enough",
      channel: "YUYUの日本語Podcast",
      durationText: "25:57",
      viewsText: "6.1万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/FVnhw0mVH_Q/hqdefault.jpg",
    },
    {
      videoId: "Z_XodUTweew",
      title: "JLPTが終わった今、何を勉強すれば日本語が話せるようになるのか？ / What to Do After the JLPT to Actually Speak Japanese",
      channel: "YUYUの日本語Podcast",
      durationText: "16:23",
      viewsText: "5.5万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/Z_XodUTweew/hqdefault.jpg",
    },
    {
      videoId: "KJblreFQ2R8",
      title: "日本語は「ペラペラ」なほどいい？言語ルッキズムについて考える / Is Fluent Japanese Better? The Problem with “Native-Like” Japanese",
      channel: "YUYUの日本語Podcast",
      durationText: "36:48",
      viewsText: "6.4万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/KJblreFQ2R8/hqdefault.jpg",
    },
    {
      videoId: "X3GtklmP2Rc",
      title: "日本語を話すのが怖いとき、どうすればいい？/ How to Speak Japanese Without Fear (Japanese Radio for Listening practice )",
      channel: "YUYUの日本語Podcast",
      durationText: "32:27",
      viewsText: "16万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/X3GtklmP2Rc/hqdefault.jpg",
    },
    {
      videoId: "1PPLx2N_YTE",
      title: "【1hour Podcast】本名は？結婚してる？苦手なことは？YUYUについて話しました！ (Japanese Radio for Listening practice)",
      channel: "YUYUの日本語Podcast",
      durationText: "1:10:05",
      viewsText: "11万回視聴",
      thumbnailUrl: "https://i.ytimg.com/vi/1PPLx2N_YTE/hqdefault.jpg",
    },
  ],
  en: [
    {
      videoId: "b9OVPcW1gfY",
      title: "Slow English Podcast #1 | Listen and learn clear, slow, natural English",
      channel: "Volka English",
      durationText: "12:44",
      viewsText: "2.4M views",
      thumbnailUrl: "https://i.ytimg.com/vi/b9OVPcW1gfY/hqdefault.jpg",
    },
    {
      videoId: "VGoJrwil_7c",
      title: "Slow English Podcast: My Trip to New York City Level B1",
      channel: "Miss Honey",
      durationText: "25:35",
      viewsText: "993K views",
      thumbnailUrl: "https://i.ytimg.com/vi/VGoJrwil_7c/hqdefault.jpg",
    },
    {
      videoId: "h_obRl-ouzs",
      title: "Slow English Podcast Speaking Practice | You become what you think",
      channel: "LEP - Learn English Podcast",
      durationText: "17:48",
      viewsText: "539K views",
      thumbnailUrl: "https://i.ytimg.com/vi/h_obRl-ouzs/hqdefault.jpg",
    },
    {
      videoId: "aNYEtGxjGVc",
      title: "Learn English with Podcast | Slow English Listening & Fluency A1 & A2",
      channel: "English Unleashed: The Podcast",
      durationText: "19:01",
      viewsText: "15M views",
      thumbnailUrl: "https://i.ytimg.com/vi/aNYEtGxjGVc/hqdefault.jpg",
    },
    {
      videoId: "gejjMrJMxYs",
      title: "Learn English with Stories | Slow English Podcast for Fluency & Shadowing",
      channel: "English Unleashed: The Podcast",
      durationText: "22:16",
      viewsText: "1.6M views",
      thumbnailUrl: "https://i.ytimg.com/vi/gejjMrJMxYs/hqdefault.jpg",
    },
    {
      videoId: "elOvSr5FyxE",
      title: "What we do at Christmas time | Improve your listening with Real Easy English",
      channel: "BBC Learning English",
      durationText: "8:09",
      viewsText: "240K views",
      thumbnailUrl: "https://i.ytimg.com/vi/elOvSr5FyxE/hqdefault.jpg",
    },
    {
      videoId: "24bcC4CoMGI",
      title: "Slow English Podcast for Beginner | Listen and Speak",
      channel: "Slow English Time",
      durationText: "16:02",
      viewsText: "1.4M views",
      thumbnailUrl: "https://i.ytimg.com/vi/24bcC4CoMGI/hqdefault.jpg",
    },
    {
      videoId: "MmUDYpfNJQU",
      title: "Slow English Podcast to listen -- WHILE YOU SLEEP",
      channel: "Miss Honey",
      durationText: "44:34",
      viewsText: "1.5M views",
      thumbnailUrl: "https://i.ytimg.com/vi/MmUDYpfNJQU/hqdefault.jpg",
    },
    {
      videoId: "8wCOUqByLm0",
      title: "Slow English Podcast | Natural English Listening Practice for A1–B2",
      channel: "Volka English",
      durationText: "24:16",
      viewsText: "64K views",
      thumbnailUrl: "https://i.ytimg.com/vi/8wCOUqByLm0/hqdefault.jpg",
    },
    {
      videoId: "Z2CZ8mkECpU",
      title: "Slow English Podcast #2 | Eating, Talking, and Learning Natural English",
      channel: "Volka English",
      durationText: "25:25",
      viewsText: "1.1M views",
      thumbnailUrl: "https://i.ytimg.com/vi/Z2CZ8mkECpU/hqdefault.jpg",
    },
    {
      videoId: "-SyVeZYXuy8",
      title: "SLOW English Podcast for High Beginners! A2-B1 — My Trip to the USA! 🇺🇸(comprehensible input)",
      channel: "Miss Honey 🍯",
      durationText: "12:33",
      viewsText: "203K views",
      thumbnailUrl: "https://i.ytimg.com/vi/-SyVeZYXuy8/hqdefault.jpg",
    },
    {
      videoId: "bBN_A0ajBns",
      title: "Slow English Podcast for Listening | How to deal with overthinking? | Learn English Podcast",
      channel: "LEP - Learn English Podcast",
      durationText: "17:12",
      viewsText: "70K views",
      thumbnailUrl: "https://i.ytimg.com/vi/bBN_A0ajBns/hqdefault.jpg",
    },
    {
      videoId: "zmBWacJ6CQk",
      title: "Slow English Conversations (A1+ comprehensible input)",
      channel: "Miss Honey 🍯",
      durationText: "39:21",
      viewsText: "547K views",
      thumbnailUrl: "https://i.ytimg.com/vi/zmBWacJ6CQk/hqdefault.jpg",
    },
    {
      videoId: "8fFqTwJq3f4",
      title: "Slow English Podcast #3 | Listen and Learn Clear, Natural English",
      channel: "Volka English",
      durationText: "24:33",
      viewsText: "70K views",
      thumbnailUrl: "https://i.ytimg.com/vi/8fFqTwJq3f4/hqdefault.jpg",
    },
    {
      videoId: "CJoVQHh4H2E",
      title: "Slow English Podcast - My day! A2 Listening Practice🎧",
      channel: "Miss Honey 🍯",
      durationText: "11:42",
      viewsText: "506K views",
      thumbnailUrl: "https://i.ytimg.com/vi/CJoVQHh4H2E/hqdefault.jpg",
    },
    {
      videoId: "5QOcANSJyUE",
      title: "The SCARIEST BEACH DAY! 🏖️ — Slow English Podcast for A1-A2 Beginners (comprehensible input)",
      channel: "Miss Honey 🍯",
      durationText: "14:59",
      viewsText: "113K views",
      thumbnailUrl: "https://i.ytimg.com/vi/5QOcANSJyUE/hqdefault.jpg",
    },
    {
      videoId: "KYzvJOgu23U",
      title: "slow english podcast #48 (Learn English with Stories)",
      channel: "Miss Honey 🍯",
      durationText: "21:31",
      viewsText: "149K views",
      thumbnailUrl: "https://i.ytimg.com/vi/KYzvJOgu23U/hqdefault.jpg",
    },
    {
      videoId: "2QsxCYPZ-6o",
      title: "English Listening Practice for Beginners: My Weekend! (A1-A2)",
      channel: "Miss Honey 🍯",
      durationText: "14:37",
      viewsText: "368K views",
      thumbnailUrl: "https://i.ytimg.com/vi/2QsxCYPZ-6o/hqdefault.jpg",
    },
    {
      videoId: "mrcLQA8wPJU",
      title: "My daily routine | SIMPLE BEGINNER ENGLISH A1 A2 daily listening practice",
      channel: "Miss Jean Teaches",
      durationText: "10:19",
      viewsText: "246K views",
      thumbnailUrl: "https://i.ytimg.com/vi/mrcLQA8wPJU/hqdefault.jpg",
    },
    {
      videoId: "Z8w-AXNvAgg",
      title: "🎧📚 1.45 Hours of Slow English Listening podcast for Beginners (A1-A2) 📚 | 50 Lessons 🎯",
      channel: "I Love English - The Podcast",
      durationText: "1:44:52",
      viewsText: "552K views",
      thumbnailUrl: "https://i.ytimg.com/vi/Z8w-AXNvAgg/hqdefault.jpg",
    },
    {
      videoId: "v3NMUQNc-ng",
      title: "1-Hour English Listening Practice for Beginners | Easy English Podcast for Beginners (A1–A2 Level)",
      channel: "English Unleashed: The Podcast",
      durationText: "41:38",
      viewsText: "292K views",
      thumbnailUrl: "https://i.ytimg.com/vi/v3NMUQNc-ng/hqdefault.jpg",
    },
    {
      videoId: "4EtXW3nnfPI",
      title: "English Listening Practice: Daily Life Easy Conversations for Beginners | English Learning Podcast",
      channel: "English in Comfort",
      durationText: "20:52",
      viewsText: "1.9M views",
      thumbnailUrl: "https://i.ytimg.com/vi/4EtXW3nnfPI/hqdefault.jpg",
    },
    {
      videoId: "kVNYOW3eMk4",
      title: "Slow English for Beginners (A1 Listening Practice)",
      channel: "Miss Honey 🍯",
      durationText: "4:39",
      viewsText: "425K views",
      thumbnailUrl: "https://i.ytimg.com/vi/kVNYOW3eMk4/hqdefault.jpg",
    },
    {
      videoId: "yKYVBIYhwDw",
      title: "English Listening Practice: 1-Hour Real Story | Improve Your English – Speak Fluently (A1A2) Podcast",
      channel: "English Unleashed: The Podcast",
      durationText: "41:19",
      viewsText: "597K views",
      thumbnailUrl: "https://i.ytimg.com/vi/yKYVBIYhwDw/hqdefault.jpg",
    },
    {
      videoId: "s2EYIDY8wSM",
      title: "Learning English Podcast for Beginners | A1 English Listening Practice",
      channel: "English Easy Practice",
      durationText: "8:55",
      viewsText: "3.6M views",
      thumbnailUrl: "https://i.ytimg.com/vi/s2EYIDY8wSM/hqdefault.jpg",
    },
    {
      videoId: "v6Y05_zxoic",
      title: "Slow English Listening for Beginners (A1-A2) - Introducing Myself 1/20",
      channel: "English with Maria",
      durationText: "4:43",
      viewsText: "137K views",
      thumbnailUrl: "https://i.ytimg.com/vi/v6Y05_zxoic/hqdefault.jpg",
    },
    {
      videoId: "z0BGdkr69yI",
      title: "Travel English for Beginners ✈️ Slow English Listening Practice (A1-A2)",
      channel: "English Walking Podcast",
      durationText: "33:05",
      viewsText: "224K views",
      thumbnailUrl: "https://i.ytimg.com/vi/z0BGdkr69yI/hqdefault.jpg",
    },
    {
      videoId: "XSxZGrBn0Vo",
      title: "50 Simple English Conversations for Beginners: Real English Dialogues (A1-A2)",
      channel: "Enjoy English Practice",
      durationText: "1:19:25",
      viewsText: "2.5M views",
      thumbnailUrl: "https://i.ytimg.com/vi/XSxZGrBn0Vo/hqdefault.jpg",
    },
    {
      videoId: "_WPdR2KoAyQ",
      title: "🍽️COOKING & FOOD🥘 Beginner English Listening Practice A1 / A2",
      channel: "Elephant English Podcasts",
      durationText: "3:39",
      viewsText: "201K views",
      thumbnailUrl: "https://i.ytimg.com/vi/_WPdR2KoAyQ/hqdefault.jpg",
    },
    {
      videoId: "mGmI9kGA_fA",
      title: "English Listening Practice | Shopping at a market and cafe in Melbourne",
      channel: "Everyday Australian English with Lauren",
      durationText: "18:09",
      viewsText: "733K views",
      thumbnailUrl: "https://i.ytimg.com/vi/mGmI9kGA_fA/hqdefault.jpg",
    },
    {
      videoId: "CUZgrI0ISc8",
      title: "30 Minutes of Easy Conversations to Practice English Speaking and Listening for Beginners",
      channel: "Learn English with Jessica",
      durationText: "30:04",
      viewsText: "1.3M views",
      thumbnailUrl: "https://i.ytimg.com/vi/CUZgrI0ISc8/hqdefault.jpg",
    },
    {
      videoId: "kO3lA0P0Yr4",
      title: "From B1 to B2 English Listening Practice: Deeper Conversations",
      channel: "High Level Listening Advanced English Podcast",
      durationText: "24:14",
      viewsText: "553K views",
      thumbnailUrl: "https://i.ytimg.com/vi/kO3lA0P0Yr4/hqdefault.jpg",
    },
    {
      videoId: "3_GArpphEFw",
      title: "Daily Life English | B1–B2 Listening Practice | English Podcast for Easy English Conversation",
      channel: "Leo English Podcast",
      durationText: "22:21",
      viewsText: "35K views",
      thumbnailUrl: "https://i.ytimg.com/vi/3_GArpphEFw/hqdefault.jpg",
    },
    {
      videoId: "OACLOAZilBE",
      title: "30 Minutes of English Listening Practice | Intermediate B1-B2!",
      channel: "Max & Mia Podcast",
      durationText: "30:28",
      viewsText: "84K views",
      thumbnailUrl: "https://i.ytimg.com/vi/OACLOAZilBE/hqdefault.jpg",
    },
    {
      videoId: "TLFdzxD7dWY",
      title: "Build a Healthy Brain | B1/B2 English Listening Practice | Learn English Podcast",
      channel: "Learn English In Real Life",
      durationText: "10:00",
      viewsText: "99K views",
      thumbnailUrl: "https://i.ytimg.com/vi/TLFdzxD7dWY/hqdefault.jpg",
    },
    {
      videoId: "B3sP6CVEpls",
      title: "How to Speak Easily in Public | B1/B2 English Listening Practice | Podcast For Learn English",
      channel: "Learn English In Real Life",
      durationText: "10:01",
      viewsText: "3.3K views",
      thumbnailUrl: "https://i.ytimg.com/vi/B3sP6CVEpls/hqdefault.jpg",
    },
    {
      videoId: "kjNYNPqDSlQ",
      title: "1-Hour B2 English Listening Practice 🎧 || Improve Your English Listening Skills",
      channel: "Learn English Lab",
      durationText: "1:05:25",
      viewsText: "447K views",
      thumbnailUrl: "https://i.ytimg.com/vi/kjNYNPqDSlQ/hqdefault.jpg",
    },
    {
      videoId: "k2AQfG-ziP8",
      title: "Improve Your English 10x Faster with Real Dialogues! (B1–B2 Learners)",
      channel: "Max & Mia Podcast",
      durationText: "34:04",
      viewsText: "823K views",
      thumbnailUrl: "https://i.ytimg.com/vi/k2AQfG-ziP8/hqdefault.jpg",
    },
    {
      videoId: "t_Hq2r3aUe8",
      title: "English Listening Practice You Actually Need | 40 Minutes of Real English Listening Practice (B1–B2)",
      channel: "Speak English with David & Alice",
      durationText: "43:46",
      viewsText: "325K views",
      thumbnailUrl: "https://i.ytimg.com/vi/t_Hq2r3aUe8/hqdefault.jpg",
    },
    {
      videoId: "Jud16ixx3qw",
      title: "English Podcast For Easy English Conversation | B1 English Listening Practice | Truth Or Dare",
      channel: "Speak English With Class",
      durationText: "25:48",
      viewsText: "699K views",
      thumbnailUrl: "https://i.ytimg.com/vi/Jud16ixx3qw/hqdefault.jpg",
    },
    {
      videoId: "_jKDHpfZ8wM",
      title: "The ONLY English Listening Practice You Need | 40-Minute Podcast (B1–B2)",
      channel: "Speak English with David & Alice",
      durationText: "40:45",
      viewsText: "670K views",
      thumbnailUrl: "https://i.ytimg.com/vi/_jKDHpfZ8wM/hqdefault.jpg",
    },
    {
      videoId: "L_UH47eYIUE",
      title: "(32-Minute) Train Your Ears to Understand English || B1–B2 Listening Practice",
      channel: "Learn English Lab",
      durationText: "32:02",
      viewsText: "8.5K views",
      thumbnailUrl: "https://i.ytimg.com/vi/L_UH47eYIUE/hqdefault.jpg",
    },
    {
      videoId: "O3kZ1rbCacg",
      title: "B1,B2 English Listening Practice | Everyday English Speaking Fluency Practice | English Podcast",
      channel: "English In Minutes",
      durationText: "1:30:05",
      viewsText: "638K views",
      thumbnailUrl: "https://i.ytimg.com/vi/O3kZ1rbCacg/hqdefault.jpg",
    },
    {
      videoId: "3d1RP1DwOos",
      title: "B1 English Listening Practice | English Podcast | The Truth About Money and Happiness",
      channel: "Speak English With Class",
      durationText: "16:51",
      viewsText: "956K views",
      thumbnailUrl: "https://i.ytimg.com/vi/3d1RP1DwOos/hqdefault.jpg",
    },
    {
      videoId: "XGyeRnscpYA",
      title: "Intermediate English Conversations! | Daily English Podcast for Learners!",
      channel: "Max & Mia Podcast",
      durationText: "22:43",
      viewsText: "1M views",
      thumbnailUrl: "https://i.ytimg.com/vi/XGyeRnscpYA/hqdefault.jpg",
    },
    {
      videoId: "3vrJKNOUeK4",
      title: "40 Minutes of Real English Listening Practice for B1-B2 | Improve Your English Just by Listening",
      channel: "Speak English with David & Alice",
      durationText: "37:24",
      viewsText: "1.1M views",
      thumbnailUrl: "https://i.ytimg.com/vi/3vrJKNOUeK4/hqdefault.jpg",
    },
    {
      videoId: "_5siHrpPnmw",
      title: "The health benefits of apples ⏲️ 6 Minute English",
      channel: "BBC Learning English",
      durationText: "6:23",
      viewsText: "1.2M views",
      thumbnailUrl: "https://i.ytimg.com/vi/_5siHrpPnmw/hqdefault.jpg",
    },
    {
      videoId: "FZDImEiPgMk",
      title: "Feed your brain ⏲️ 6 Minute English",
      channel: "BBC Learning English",
      durationText: "6:20",
      viewsText: "1.8M views",
      thumbnailUrl: "https://i.ytimg.com/vi/FZDImEiPgMk/hqdefault.jpg",
    },
    {
      videoId: "H5BVbrZ64bQ",
      title: "Are we getting more allergic to things? ⏲️ 6 Minute English",
      channel: "BBC Learning English",
      durationText: "6:14",
      viewsText: "274K views",
      thumbnailUrl: "https://i.ytimg.com/vi/H5BVbrZ64bQ/hqdefault.jpg",
    },
    {
      videoId: "pjFlVc-EDzc",
      title: "What should you eat for a better night’s sleep? ⏲️ 6 Minute English",
      channel: "BBC Learning English",
      durationText: "6:33",
      viewsText: "453K views",
      thumbnailUrl: "https://i.ytimg.com/vi/pjFlVc-EDzc/hqdefault.jpg",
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

export async function listCachedYouTubeVideos(
  lang: 'ja' | 'en' = 'ja'
): Promise<YouTubeSearchResult[]> {
  const cloud = await invokeYouTubeProxy<{
    ok?: boolean;
    items?: YouTubeSearchResult[];
  }>({
    action: 'list_cached',
    lang,
  });
  if (cloud?.ok && Array.isArray(cloud.items) && cloud.items.length > 0) {
    return cloud.items;
  }
  return CURATED_VIDEOS_BY_LANG[lang];
}

export interface YouTubeSearchPage {
  items: YouTubeSearchResult[];
  continuation: string | null;
}

export async function searchYouTubePageViaCompanion(
  query: string,
  lang: 'ja' | 'en' = 'ja',
  continuation?: string | null,
  sort?: 'relevance' | 'latest' | 'popular'
): Promise<YouTubeSearchPage> {
  // 1) Utamakan Supabase Edge Function (berjalan di HP/Android/iPhone/Linux tanpa Companion lokal)
  const cloud = await invokeYouTubeProxy<{
    ok?: boolean;
    items?: YouTubeSearchResult[];
    continuation?: string | null;
  }>({
    action: 'search',
    query,
    lang,
    ...(sort && sort !== 'relevance' ? { sort } : {}),
    ...(continuation ? { continuation } : {}),
  });
  if (cloud?.ok && Array.isArray(cloud.items)) {
    return {
      items: cloud.items,
      continuation: cloud.continuation || null,
    };
  }
  if (continuation) {
    return { items: [], continuation: null };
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
  return {
    items: Array.isArray(data.items) ? data.items : [],
    continuation: null,
  };
}

export async function searchYouTubeViaCompanion(
  query: string,
  lang: 'ja' | 'en' = 'ja',
  sort?: 'relevance' | 'latest' | 'popular'
): Promise<YouTubeSearchResult[]> {
  const page = await searchYouTubePageViaCompanion(query, lang, null, sort);
  return page.items;
}

export const AI_SYNC_WORKER_URL = (
  (import.meta.env.VITE_AI_SYNC_WORKER_URL as string | undefined) ||
  'https://ibrauhuy-1.tailabb513.ts.net'
)
  .trim()
  .replace(/\/+$/, '');

export async function transcribeYouTubeWithGroqViaCompanion(
  videoId: string,
  lang: 'ja' | 'en' = 'ja',
  groqApiKey?: string,
  meta?: { title?: string; author?: string; durationSec?: number },
  onEngine?: (engine: string) => void
): Promise<TranscriptCue[]> {
  const userKey = (groqApiKey ?? loadGroqApiKey()).trim();
  const validUserKey = userKey.startsWith('gsk_') && userKey.length >= 20 ? userKey : '';

  // 1) Public Home Server worker (BYOK Groq -> Shared Groq -> Unlimited Local Whisper fallback!)
  if (AI_SYNC_WORKER_URL) {
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    if (!token) {
      throw new Error('Login akun Philia Tracker dulu untuk menggunakan Sync AI.');
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
    if (validUserKey) {
      headers['x-groq-user-key'] = validUserKey;
    }
    const res = await fetch(`${AI_SYNC_WORKER_URL}/youtube-ai-transcribe`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        videoId,
        lang,
        title: meta?.title,
        author: meta?.author,
        durationSec: meta?.durationSec,
      }),
      signal: AbortSignal.timeout?.(600_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      engine?: string;
      cues?: TranscriptCue[];
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Sync AI worker error (HTTP ${res.status}).`);
    }
    if (data.engine && onEngine) onEngine(data.engine);
    return Array.isArray(data.cues) ? data.cues : [];
  }

  // 2) Fallback: local Companion on admin PC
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
  if (cues.length > 0 && meta?.title) {
    void saveYouTubeTranscriptToCloudCache({
      videoId,
      title: meta.title,
      author: meta.author || '',
      durationSec: meta.durationSec || 0,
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

  // 2) Fallback otomatis ke Home Server yt-dlp worker (CC/auto-CC YouTube asli,
  // 0 kuota Groq, langsung tersimpan ke cache Supabase untuk semua pengguna!)
  if (AI_SYNC_WORKER_URL) {
    try {
      const wRes = await fetch(
        `${AI_SYNC_WORKER_URL}/youtube-transcript?videoId=${encodeURIComponent(
          videoId
        )}&lang=${encodeURIComponent(langCode)}`,
        { signal: AbortSignal.timeout?.(22000) }
      );
      if (wRes.ok) {
        const wData = (await wRes.json().catch(() => ({}))) as Partial<FetchTranscriptResponse> & {
          cues?: Array<{
            startMs: number;
            durationMs: number;
            text: string;
            translation?: string;
            words?: TranscriptWordTiming[];
          }>;
        };
        if (wData?.ok && Array.isArray(wData.cues) && wData.cues.length > 0) {
          return {
            ok: true,
            videoId: String(wData.videoId || videoId),
            title: String(wData.title || `YouTube ${videoId}`),
            author: String(wData.author || ''),
            durationSec: Number(wData.durationSec || 0),
            languageCode: String(wData.languageCode || langCode),
            isAuto: Boolean(wData.isAuto),
            availableTracks: Array.isArray(wData.availableTracks)
              ? wData.availableTracks
              : [],
            cues: wData.cues.map((c, idx) => ({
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
      }
    } catch {
      // continue to local Companion fallback below
    }
  }

  // 3) Fallback ke Companion lokal (jika sedang aktif di PC ini)
  const baseUrl = (
    loadCompanionSettings().url || 'http://127.0.0.1:41937'
  ).replace(/\/+$/, '');
  const endpoint = `${baseUrl}/youtube-transcript?videoId=${encodeURIComponent(
    videoId
  )}&lang=${encodeURIComponent(langCode)}`;

  const res = await fetch(endpoint, {
    method: 'GET',
    signal: AbortSignal.timeout?.(4000),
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
