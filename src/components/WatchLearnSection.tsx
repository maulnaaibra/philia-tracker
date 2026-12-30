import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  ClipboardPaste,
  Clock,
  FileText,
  Flame,
  GripVertical,
  Languages,
  Layers,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  ReaderDictPopup,
  type ActiveDictLookup,
} from './ReaderDictPopup';
import { ReaderDictionaryPanel } from './ReaderDictionaryPanel';
import { ReaderAnkiPanel } from './ReaderAnkiPanel';
import {
  ANKI_MINING_CONFIG_EVENT,
  clipSentenceToTarget,
  clipTranslationToSentence,
  loadAnkiMiningConfig,
  saveAnkiMiningConfig,
  type AnkiMiningConfig,
} from '../services/ankiConnect';
import {
  loadAppearanceSettings,
  subscribeAppearanceChanges,
} from '../lib/appearance';
import { saveLocalVideoThumbnail } from '../lib/mediaCovers';
import {
  loadYouTubeIframeApi,
  YT_PLAYER_STATE,
  type YTPlayer,
} from '../lib/youtubeIframeApi';
import {
  tokenizeJapaneseText,
  type JapaneseToken,
} from '../lib/japaneseTextAnalyzer';
import { katakanaToHiragana } from '../lib/japaneseCoreLexicon';
import { resolvePhiliaWordAudioUrl } from '../lib/philiaAudio';
import {
  VOCAB_CHANGED_EVENT,
  loadVocabStore,
  setWordVocabStatus,
  type VocabDictionaryMap,
  type VocabStatus,
} from '../lib/vocabTrackerStore';
import {
  DEFAULT_DICT_POPUP_PREFS,
  DICT_UPDATED_EVENT,
  ensureBuiltinDictionaries,
  listInstalledDictionaries,
  loadDictPrefs,
  lookupWordInDictionaries,
  saveDictPrefs,
  type DictImportProgress,
  type DictLookupResult,
  type DictPopupPositionMode,
  type DictPrefs,
  type InstalledDictionary,
} from '../lib/yomitanDictStore';
import {
  AI_SYNC_WORKER_URL,
  CURATED_VIDEOS_BY_LANG,
  DEFAULT_WATCH_MASK_RECT,
  DEFAULT_WATCH_PREFS,
  WATCH_MASK_PRESETS,
  addWatchPracticeSeconds,
  clearAllWatchData,
  computeWatchPracticeSummary,
  extractYouTubeVideoId,
  fetchYouTubeTranscriptViaCompanion,
  formatTimestamp,
  getYouTubeThumbnailUrl,
  listCachedYouTubeVideos,
  loadFavoriteChannels,
  loadSavedSentences,
  loadWatchHistory,
  loadWatchMaskProfile,
  loadWatchPracticeLog,
  loadWatchPrefs,
  mergeTranslationCues,
  parseSubtitleText,
  removeSavedSentence,
  removeWatchHistoryItem,
  loadGroqApiKey,
  saveFavoriteChannels,
  saveGroqApiKey,
  saveWatchMaskProfile,
  saveWatchPrefs,
  searchYouTubePageViaCompanion,
  searchYouTubeViaCompanion,
  toggleSaveSentence,
  transcribeYouTubeWithGroqViaCompanion,
  getCachedIndonesianTranslation,
  translateBatchToIndonesian,
  updateWatchProgress,
  upsertWatchHistoryItem,
  type SavedWatchSentence,
  type SavedWatchVideo,
  type TranscriptCue,
  type TranscriptTrackInfo,
  type WatchLearnPrefs,
  type WatchPracticeLog,
  type WatchSubtitleFontId,
  type WatchSubtitleMaskRect,
  type YouTubeSearchResult,
} from '../lib/youtubeTranscript';
import { detectVideoHardsubArea } from '../lib/hardsubDetector';
import {
  getExtensionSubPrefs,
  subscribeExtensionSubPrefs,
  syncExtensionSubPrefs,
} from '../lib/localBridge';
import {
  clearStoredYouTubeToken,
  fetchMyYouTubeLikedVideos,
  fetchMyYouTubePlaylists,
  fetchMyYouTubeSubscriptions,
  fetchPlaylistVideos,
  loadStoredYouTubeToken,
  requestYouTubeAccessTokenPopup,
  type YouTubePlaylistItem,
  type YouTubeSubscriptionItem,
} from '../lib/youtubeApi';
import { SUPABASE_ANON_KEY, supabase } from '../lib/supabase';
import {
  getFreshPhiliaAccessToken,
  READER_AI_RELAY_URL,
} from '../lib/audiobookEngine';
import {
  clearWatchPresence,
  publishWatchPresence,
} from '../lib/readerPresenceBridge';

const CATEGORY_KEYWORDS: Record<string, RegExp> = {
  'JLPT N5–N4': /\b(n5|n4|beginner|pemula|dasar|elementary|easy\s+japanese|slow\s+japanese)\b|初級|初心者|入門|やさしい/i,
  'JLPT N3–N2': /\b(n3|n2|intermediate|menengah)\b|中級|日常会話/i,
  'JLPT N1': /\b(n1|advanced|native|atas)\b|上級|ニュース|ラジオ|対談|解説/i,
  Podcast: /podcast|ラジオ|radio|雑談|talk|会話|listen/i,
  Berita: /news|nhk|berita|ニュース|経済|時事/i,
  'Vlog Jepang': /vlog|daily\s+life|routine|tokyo|kyoto|osaka|japan\s+life|travel|日常|旅行|カフェ|料理/i,
  'Beginner A1–A2': /\b(a1|a2|beginner|easy|slow\s+english|basic)\b/i,
  'Intermediate B1–B2': /\b(b1|b2|intermediate)\b/i,
  News: /news|bbc|6\s*minute\s*english|report/i,
  'Daily Vlog': /vlog|daily\s+life|routine|day\s+in\s+my\s+life/i,
};

function filterCachedCatalog(
  items: YouTubeSearchResult[],
  query: string,
  categoryLabel?: string
): YouTubeSearchResult[] {
  if (!items || items.length === 0) return [];
  if (categoryLabel) {
    const kw = CATEGORY_KEYWORDS[categoryLabel];
    if (kw) {
      return items.filter((it) => kw.test(`${it.title} ${it.channel}`));
    }
  }
  const q = query.trim().toLowerCase();
  if (!q) return items;
  const tokens = q.split(/\s+/).filter(Boolean);
  return items.filter((it) => {
    const hay = `${it.title} ${it.channel}`.toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  });
}

const ytOembedCache = new Map<string, { title: string; author: string }>();

type SideTab = 'transcript' | 'media' | 'vocab' | 'drill';
type DrillMode = 'menu' | 'dictation' | 'shadowing' | 'cloze';

const LANG_CHOICES: Array<{ id: WatchLearnPrefs['lang']; label: string }> = [
  { id: 'ja', label: 'JP' },
  { id: 'en', label: 'EN' },
];

const SPEED_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

const WATCH_SYNC_OFFSETS_KEY = 'philia_watch_sync_v1';

interface VideoSyncOffsets {
  subOffsetSec: number;
  wordOffsetMs: number;
}

function readAllVideoSyncOffsets(): Record<string, VideoSyncOffsets> {
  try {
    const raw = localStorage.getItem(WATCH_SYNC_OFFSETS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, VideoSyncOffsets>)
      : {};
  } catch {
    return {};
  }
}

function readVideoSyncOffsets(videoId: string | null | undefined): VideoSyncOffsets {
  if (!videoId) return { subOffsetSec: 0, wordOffsetMs: 0 };
  const entry = readAllVideoSyncOffsets()[videoId];
  if (!entry) return { subOffsetSec: 0, wordOffsetMs: 0 };
  const sub = Number(entry.subOffsetSec);
  const word = Number(entry.wordOffsetMs);
  return {
    subOffsetSec: Number.isFinite(sub) ? Math.max(-10, Math.min(10, Math.round(sub * 100) / 100)) : 0,
    wordOffsetMs: Number.isFinite(word) ? Math.max(-3000, Math.min(3000, Math.round(word))) : 0,
  };
}

function saveVideoSyncOffsets(
  videoId: string | null | undefined,
  subOffsetSec: number,
  wordOffsetMs: number
): void {
  if (!videoId) return;
  try {
    const all = readAllVideoSyncOffsets();
    const s = Math.round(subOffsetSec * 100) / 100;
    const w = Math.round(wordOffsetMs);
    if (s === 0 && w === 0) {
      delete all[videoId];
    } else {
      all[videoId] = { subOffsetSec: s, wordOffsetMs: w };
    }
    const keys = Object.keys(all);
    if (keys.length > 120) {
      for (const k of keys.slice(0, keys.length - 120)) {
        delete all[k];
      }
    }
    localStorage.setItem(WATCH_SYNC_OFFSETS_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

function formatSubOffsetSec(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  const sign = rounded >= 0 ? '+' : '';
  const hasHundredth = Math.abs(rounded * 10 - Math.round(rounded * 10)) > 0.01;
  return `${sign}${hasHundredth ? rounded.toFixed(2) : rounded.toFixed(1)}s`;
}

const POS_ACCENT_MAP: Record<string, string> = {
  noun: '#0ea5e9',
  verb: '#14b8a6',
  adjective: '#6366f1',
  adverb: '#8b5cf6',
};

const HIGHLIGHT_COLOR_PRESETS = [
  { id: 'teal', hex: '#2dd4bf', label: 'Teal' },
  { id: 'amber', hex: '#fbbf24', label: 'Amber' },
  { id: 'sky', hex: '#38bdf8', label: 'Sky' },
  { id: 'emerald', hex: '#34d399', label: 'Emerald' },
  { id: 'rose', hex: '#fb7185', label: 'Rose' },
  { id: 'violet', hex: '#a78bfa', label: 'Violet' },
];

const SUBTITLE_TEXT_COLOR_PRESETS = [
  { id: 'auto', value: 'auto', label: 'Otomatis', swatch: '#f5f5f5' },
  { id: 'white', value: '#ffffff', label: 'Putih', swatch: '#ffffff' },
  { id: 'cream', value: '#fef3c7', label: 'Krem', swatch: '#fef3c7' },
  { id: 'yellow', value: '#fde047', label: 'Kuning', swatch: '#fde047' },
  { id: 'cyan', value: '#e0f2fe', label: 'Biru', swatch: '#e0f2fe' },
];

const SUBTITLE_FURIGANA_COLOR_PRESETS = [
  { id: 'auto', value: 'auto', label: 'Otomatis', swatch: '#cbd5e1' },
  { id: 'white', value: '#f8fafc', label: 'Putih', swatch: '#f8fafc' },
  { id: 'amber', value: '#fcd34d', label: 'Amber', swatch: '#fcd34d' },
  { id: 'sky', value: '#7dd3fc', label: 'Sky', swatch: '#7dd3fc' },
  { id: 'emerald', value: '#6ee7b7', label: 'Hijau', swatch: '#6ee7b7' },
];

const QUICK_YT_CATEGORIES_BY_LANG: Record<
  WatchLearnPrefs['lang'],
  Array<{ label: string; query: string }>
> = {
  ja: [
    { label: 'Semua', query: 'Japanese listening podcast' },
    { label: 'JLPT N5–N4', query: 'Japanese listening practice N5 N4' },
    { label: 'JLPT N3–N2', query: 'Japanese listening podcast N3 N2' },
    { label: 'JLPT N1', query: '日本語 ラジオ 雑談 上級 JLPT N1' },
    { label: 'Podcast', query: 'YUYU Japanese podcast' },
    { label: 'Berita', query: 'NHK やさしいニュース 日本語' },
    { label: 'Vlog Jepang', query: 'daily vlog Japanese subtitle' },
  ],
  en: [
    { label: 'Semua', query: 'slow English listening podcast' },
    { label: 'Beginner A1–A2', query: 'English listening practice beginner A1 A2' },
    { label: 'Intermediate B1–B2', query: 'English listening practice intermediate B1 B2' },
    { label: 'Podcast', query: 'slow English podcast conversation subtitles' },
    { label: 'News', query: 'BBC Learning English 6 minute English' },
    { label: 'Daily Vlog', query: 'daily life vlog English subtitles' },
  ],
};

const RANDOM_DISCOVERY_QUERIES_BY_LANG: Record<WatchLearnPrefs['lang'], string[]> = {
  ja: [
    '日本語 ポッドキャスト 日常会話',
    'Tokyo daily life vlog Japanese subtitles',
    'Japanese street interview subtitles',
    '日本語 雑談 ラジオ 聞き流し',
    'Kyoto travel vlog Japanese',
    'Japanese cooking vlog 日本語',
    'NHK やさしいニュース 日本語',
    'Japanese story listening N4 N3',
    '日本語 ゲーム実況 雑談',
    'Japanese cafe vlog routine',
    'Easy Japanese conversation podcast',
    '日本語 アニメ 感想 トーク',
  ],
  en: [
    'English podcast casual conversation subtitles',
    'street interview English subtitles',
    'daily life vlog English subtitles',
    'BBC Learning English 6 minute English',
    'TED talk inspiring story subtitles',
    'travel vlog English narration',
    'cooking tutorial English subtitles',
    'science explainer video English',
    'storytime podcast English listening',
    'movie review discussion English',
    'productivity morning routine vlog English',
    'world news documentary short English',
  ],
};

const VIRAL_LATEST_QUERIES_BY_LANG: Record<WatchLearnPrefs['lang'], string[]> = {
  ja: [
    '日本 ニュース 最新',
    '日本 トレンド 話題',
    '東京 日常 vlog 最新',
    '日本語 ポッドキャスト 最新',
    '日本 人気 YouTuber',
    'アニメ 最新 情報',
  ],
  en: [
    'trending viral videos English',
    'latest popular podcast English',
    'world news today English',
    'trending documentary essay English',
    'popular daily vlog English',
    'science tech news latest English',
  ],
};

// Module-level cache so returning to Video Immersion never double-flashes/refetches
// the 1,000+ catalog, while still shuffling fresh order on every visit.
const cloudCatalogCache: Partial<Record<'ja' | 'en', YouTubeSearchResult[]>> = {};

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Lightweight markdown formatter for Tanya AI replies so raw `**bold**`,
 * `*bullet*`, `### heading`, and `` `code` `` render cleanly without stray asterisks.
 */
function renderFormattedAiText(raw: string): React.ReactNode {
  if (!raw) return null;
  const renderInline = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong
            key={`${keyPrefix}-${idx}`}
            className="font-semibold"
            style={{ color: 'var(--text-primary, #f1f3f5)' }}
          >
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <span
            key={`${keyPrefix}-${idx}`}
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              color: 'var(--text-primary, #f1f3f5)',
            }}
            className="px-1 py-0.5 rounded font-medium"
          >
            {part.slice(1, -1)}
          </span>
        );
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return (
          <em key={`${keyPrefix}-${idx}`} className="italic">
            {part.slice(1, -1)}
          </em>
        );
      }
      return part.replace(/\*\*/g, '');
    });
  };

  return raw.split(/\r?\n/).map((line, i) => {
    const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
    if (headingMatch) {
      return (
        <div
          key={`ai-l-${i}`}
          className="font-semibold pt-2 first:pt-0 text-[0.96em]"
          style={{ color: 'var(--text-primary, #f1f3f5)' }}
        >
          {renderInline(headingMatch[1], `ai-h-${i}`)}
        </div>
      );
    }
    const labelMatch = line.match(
      /^(Terjemahan natural|Poin penting|Kosakata kunci|Arti|Nuansa|Catatan)\s*:\s*(.*)$/i
    );
    if (labelMatch) {
      const rest = labelMatch[2]?.trim();
      return (
        <div key={`ai-l-${i}`} className="pt-1.5 first:pt-0">
          <span
            className="font-semibold"
            style={{ color: 'var(--text-primary, #f1f3f5)' }}
          >
            {labelMatch[1]}:
          </span>
          {rest ? (
            <span className="ml-1">{renderInline(rest, `ai-lbl-${i}`)}</span>
          ) : null}
        </div>
      );
    }
    const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bulletMatch) {
      return (
        <div key={`ai-l-${i}`} className="flex items-start gap-2 pl-0.5">
          <span
            style={{ color: 'var(--text-muted, #8e918f)' }}
            className="leading-relaxed select-none shrink-0"
          >
            –
          </span>
          <span className="flex-1 min-w-0">
            {renderInline(bulletMatch[1], `ai-b-${i}`)}
          </span>
        </div>
      );
    }
    if (!line.trim()) {
      return <div key={`ai-l-${i}`} className="h-1" />;
    }
    return <div key={`ai-l-${i}`}>{renderInline(line, `ai-p-${i}`)}</div>;
  });
}

const JP_SCRIPT_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/;
const OTHER_NON_LATIN_RE =
  /[\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0b80-\u0bff\u0e00-\u0e7f\uac00-\ud7af]/;
const JP_MARKER_RE =
  /\b(japanese\s*listening|japanese\s*podcast|learn\s*japanese|study\s*japanese|speak\s*japanese|easy\s*japanese|bite\s*size\s*japanese|miku\s*real\s*japanese|japanese\s*with\s*shun|yuyu|nihongo|jlpt|kanji|hiragana|katakana|genki|minna\s*no\s*nihongo|radwimps|back\s*number|yoasobi|kenshi\s*yonezu|aimyon|ado|king\s*gnu|j-?pop|vocaloid|nhk)\b/i;
const EN_NOISE_REGION_RE =
  /\b(tamil|hindi|telugu|malayalam|kannada|punjabi|bengali|urdu|tagalog|bahasa\s*indonesia|sub\s*indo|berita\s*terbaru|vlog\s*indonesia|malay)\b/i;

function isJapaneseMedia(title?: string, channel?: string): boolean {
  const t = title || '';
  const c = channel || '';
  return (
    JP_SCRIPT_RE.test(t) ||
    JP_SCRIPT_RE.test(c) ||
    JP_MARKER_RE.test(t) ||
    JP_MARKER_RE.test(c)
  );
}

function matchesTargetLanguage(
  item: { title?: string; channel?: string; author?: string; languageCode?: string },
  targetLang: WatchLearnPrefs['lang']
): boolean {
  const title = item.title || '';
  const channel = item.channel || item.author || '';
  const code = (item.languageCode || '').toLowerCase();
  if (targetLang === 'en') {
    if (code.startsWith('ja')) return false;
    if (isJapaneseMedia(title, channel)) return false;
    if (OTHER_NON_LATIN_RE.test(title)) return false;
    if (EN_NOISE_REGION_RE.test(title)) return false;
    return true;
  }
  // targetLang === 'ja'
  if (code.startsWith('en') && !JP_SCRIPT_RE.test(title)) return false;
  if (OTHER_NON_LATIN_RE.test(title) && !JP_SCRIPT_RE.test(title)) return false;
  return isJapaneseMedia(title, channel);
}

const VOCAB_BADGE: Record<VocabStatus, { label: string; className: string }> = {
  new: {
    label: 'Baru',
    className:
      'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-300/60 dark:border-slate-600/60',
  },
  learning: {
    label: 'Belajar',
    className:
      'bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] dark:text-[var(--db-accent,var(--accent,#a8c7fa))] border-[var(--db-border,var(--border-subtle,#333537))]',
  },
  due: {
    label: 'Ulas',
    className:
      'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  known: {
    label: 'Hafal',
    className:
      'bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] dark:text-[var(--db-accent,var(--accent,#a8c7fa))] border-[var(--db-border,var(--border-subtle,#333537))]',
  },
  ignored: {
    label: 'Lewat',
    className:
      'bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-400/30',
  },
};

const relatedVideosCache = new Map<string, YouTubeSearchResult[]>();

function extractEpisodeNumber(title: string): number | null {
  const m =
    title.match(/(?:#|＃)\s*(\d{1,4})\b/) ||
    title.match(/\b(?:ep\.?|episode|part|vol\.?)\s*(\d{1,4})\b/i) ||
    title.match(/第\s*(\d{1,4})\s*[話话集回]/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function buildRelatedVideoQuery(title: string, channelHint?: string): string {
  const cleanTitle = title.trim();
  const seriesMatch =
    cleanTitle.match(/《([^》]{2,48})》/) ||
    cleanTitle.match(/「([^」]{2,48})」/) ||
    cleanTitle.match(/『([^』]{2,48})』/);
  const bracketChannel = cleanTitle.match(/【([^】]{2,36})】/);
  const channel = (channelHint || bracketChannel?.[1] || '').trim();

  if (seriesMatch?.[1]) {
    const series = seriesMatch[1].trim();
    return channel && !series.toLowerCase().includes(channel.toLowerCase())
      ? `${series} ${channel}`
      : series;
  }

  const stripped = cleanTitle
    .replace(/[(（][^()（）]{0,40}[)）]/g, ' ')
    .replace(/\[[^\]]{0,32}\]/g, ' ')
    .replace(/【[^】]{0,36}】/g, ' ')
    .replace(/(?:#|＃)\s*\d{1,4}\b/g, ' ')
    .replace(/\b(?:ep\.?|episode|part|vol\.?)\s*\d{1,4}\b/gi, ' ')
    .replace(/第\s*\d{1,4}\s*[話话集回]/g, ' ')
    .replace(/[|｜/／·•—–]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const core = (stripped || cleanTitle).slice(0, 64).trim();
  if (channel && !core.toLowerCase().includes(channel.toLowerCase())) {
    return `${core} ${channel}`.slice(0, 80).trim();
  }
  return core;
}

function rankRelatedVideos(
  items: YouTubeSearchResult[],
  activeVideoId: string,
  activeTitle: string,
  channelHint?: string
): YouTubeSearchResult[] {
  const currentEp = extractEpisodeNumber(activeTitle);
  const seriesMatch =
    activeTitle.match(/《([^》]{2,48})》/) ||
    activeTitle.match(/「([^」]{2,48})」/) ||
    activeTitle.match(/『([^』]{2,48})』/);
  const seriesKey = (seriesMatch?.[1] || '').trim().toLowerCase();
  const bracketChannel = activeTitle.match(/【([^】]{2,36})】/);
  const channelKey = (channelHint || bracketChannel?.[1] || '')
    .trim()
    .toLowerCase();

  const seen = new Set<string>([activeVideoId]);
  const deduped: YouTubeSearchResult[] = [];
  for (const item of items) {
    if (!item.videoId || seen.has(item.videoId)) continue;
    seen.add(item.videoId);
    deduped.push(item);
  }

  return deduped
    .map((item, idx) => {
      let score = 0;
      const lowerTitle = (item.title || '').toLowerCase();
      const lowerChannel = (item.channel || '').toLowerCase();

      if (seriesKey && lowerTitle.includes(seriesKey)) {
        score += 300;
      }
      if (
        channelKey &&
        (lowerChannel.includes(channelKey) || lowerTitle.includes(channelKey))
      ) {
        score += 180;
      }
      if (currentEp !== null) {
        const ep = extractEpisodeNumber(item.title || '');
        if (ep !== null) {
          if (ep === currentEp + 1) score += 1000;
          else if (ep > currentEp && ep <= currentEp + 6) {
            score += 520 - (ep - currentEp) * 25;
          } else if (ep === currentEp - 1) {
            score += 220;
          } else if (ep !== currentEp) {
            score += 120;
          }
        }
      }
      return { item, score, idx };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
    .map((x) => x.item);
}

const YouTubeIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-3 shrink-0',
}) => (
  <svg
    viewBox="0 0 24 17"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M23.5 2.65a3.01 3.01 0 0 0-2.12-2.13C19.5 0 12 0 12 0S4.5 0 2.62.52A3.01 3.01 0 0 0 .5 2.65C0 4.54 0 8.5 0 8.5s0 3.96.5 5.85a3.01 3.01 0 0 0 2.12 2.13C4.5 17 12 17 12 17s7.5 0 9.38-.52a3.01 3.01 0 0 0 2.12-2.13C24 12.46 24 8.5 24 8.5s0-3.96-.5-5.85Z"
      fill="#FF0000"
    />
    <path d="M9.6 12.14 15.84 8.5 9.6 4.86v7.28Z" fill="#FFFFFF" />
  </svg>
);

function hasKanji(text: string): boolean {
  return /[\u4E00-\u9FAF\u3400-\u4DBF々ヶ]/.test(text);
}

const PURE_HIRA_RE = /^[\u3040-\u309Fー]+$/;
const SINGLE_PARTICLE_RE = /^(は|が|を|に|へ|で|と|も|の|や|か|ね|よ|わ|さ|な)$/;

function deriveSurfaceReading(
  surface: string,
  expression: string,
  dictReading: string
): string | null {
  const hiraReading = katakanaToHiragana(dictReading).trim();
  if (!hiraReading) return null;
  if (expression === surface) {
    return hiraReading !== surface ? hiraReading : null;
  }
  const kanjiMatches = Array.from(
    expression.matchAll(/[\u4E00-\u9FAF\u3400-\u4DBF々ヶ]/g)
  );
  if (kanjiMatches.length === 0) return null;
  const lastKanji = kanjiMatches[kanjiMatches.length - 1];
  const kanjiEnd = (lastKanji.index ?? 0) + lastKanji[0].length;
  const kanjiPrefix = expression.slice(0, kanjiEnd);
  if (!surface.startsWith(kanjiPrefix)) return null;

  const exprTailRaw = expression.slice(kanjiEnd);
  const surfTailRaw = surface.slice(kanjiEnd);
  if (hasKanji(exprTailRaw) || hasKanji(surfTailRaw)) return null;

  const exprTail = katakanaToHiragana(exprTailRaw);
  const surfTail = katakanaToHiragana(surfTailRaw);
  if (exprTail && !hiraReading.endsWith(exprTail)) return null;

  const stemReading = exprTail
    ? hiraReading.slice(0, hiraReading.length - exprTail.length)
    : hiraReading;
  if (!stemReading) return null;
  const derived = stemReading + surfTail;
  return derived !== surface ? derived : null;
}

const AI_FURIGANA_CACHE_KEY = 'philia_ai_furigana_cache_v1';
const PURE_FURIGANA_RE = /^[\u3040-\u309Fー]{1,24}$/;

function loadAiFuriganaCache(): Record<string, string> {
  try {
    const raw = localStorage.getItem(AI_FURIGANA_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && PURE_FURIGANA_RE.test(v)) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveAiFuriganaCache(map: Record<string, string>): void {
  try {
    const entries = Object.entries(map);
    const trimmed =
      entries.length > 2500
        ? Object.fromEntries(entries.slice(entries.length - 2500))
        : map;
    localStorage.setItem(AI_FURIGANA_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

type AiPanelPositionMode = 'right' | 'left' | 'bottom' | 'custom';

interface WatchAiPanelPrefs {
  position: AiPanelPositionMode;
  xPct: number;
  yPct: number;
  fontSizePx: number;
}

const WATCH_AI_PANEL_PREFS_KEY = 'philia_watch_ai_panel_v1';
const DEFAULT_WATCH_AI_PANEL_PREFS: WatchAiPanelPrefs = {
  position: 'right',
  xPct: 58,
  yPct: 8,
  fontSizePx: 12.5,
};

function loadWatchAiPanelPrefs(): WatchAiPanelPrefs {
  try {
    const raw = localStorage.getItem(WATCH_AI_PANEL_PREFS_KEY);
    if (!raw) return DEFAULT_WATCH_AI_PANEL_PREFS;
    const p = JSON.parse(raw) as Partial<WatchAiPanelPrefs>;
    const pos: AiPanelPositionMode =
      p.position === 'left' ||
      p.position === 'right' ||
      p.position === 'bottom' ||
      p.position === 'custom'
        ? p.position
        : 'right';
    const xPct =
      typeof p.xPct === 'number' && Number.isFinite(p.xPct)
        ? Math.max(0, Math.min(88, p.xPct))
        : DEFAULT_WATCH_AI_PANEL_PREFS.xPct;
    const yPct =
      typeof p.yPct === 'number' && Number.isFinite(p.yPct)
        ? Math.max(0, Math.min(80, p.yPct))
        : DEFAULT_WATCH_AI_PANEL_PREFS.yPct;
    const fontSizePx =
      typeof p.fontSizePx === 'number' && Number.isFinite(p.fontSizePx)
        ? Math.max(11, Math.min(18, p.fontSizePx))
        : DEFAULT_WATCH_AI_PANEL_PREFS.fontSizePx;
    return { position: pos, xPct, yPct, fontSizePx };
  } catch {
    return DEFAULT_WATCH_AI_PANEL_PREFS;
  }
}

function saveWatchAiPanelPrefs(next: WatchAiPanelPrefs): void {
  try {
    localStorage.setItem(WATCH_AI_PANEL_PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

async function speakJapanese(text: string, rate = 0.94): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  try {
    const audioUrl = await resolvePhiliaWordAudioUrl(clean);
    if (audioUrl) {
      const audio = new Audio(audioUrl);
      audio.playbackRate = rate;
      await audio.play();
      return;
    }
  } catch {
    // fallback below
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'ja-JP';
    u.rate = rate;
    window.speechSynthesis.speak(u);
  }
}

interface MemoTranscriptRowProps {
  cue: TranscriptCue;
  isActive: boolean;
  showTranslation: boolean;
  highlightColor: string;
  activeContent: React.ReactNode | null;
  rowRef?: React.RefObject<HTMLDivElement | null>;
  onSeek: (startSec: number) => void;
  renderStatic: (cue: TranscriptCue) => React.ReactNode;
  showFurigana: boolean;
  colorizeWords: boolean;
  isDarkMode: boolean;
  selectedForRow: string | null;
  dictReadingMap: Record<string, string>;
}

const MemoTranscriptRow = React.memo<MemoTranscriptRowProps>(
  ({
    cue,
    isActive,
    showTranslation,
    highlightColor: _highlightColor,
    activeContent,
    rowRef,
    onSeek,
    renderStatic,
  }) => (
    <div
      ref={isActive ? rowRef : undefined}
      style={
        isActive
          ? {
              backgroundColor: 'var(--db-surface-subtle)',
              borderLeft: '2px solid var(--db-accent)',
              paddingLeft: '10px',
            }
          : undefined
      }
      className={`py-2.5 px-2 -mx-2 rounded-[6px] transition-colors ${
        isActive ? '' : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={() => onSeek(cue.startMs / 1000)}
          style={{ color: isActive ? 'var(--db-ink)' : 'var(--db-ink-faint)' }}
          className="shrink-0 mt-0.5 text-[11px] tabular-nums font-medium hover:underline w-10 text-left cursor-pointer"
        >
          {formatTimestamp(cue.startMs / 1000)}
        </button>
        <div className="min-w-0 flex-1 space-y-1">
          <div
            data-watch-selectable="true"
            className="text-sm text-slate-900 dark:text-slate-100 leading-[1.9] select-text"
          >
            {isActive ? activeContent : renderStatic(cue)}
          </div>
          {showTranslation && cue.translation && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              {cue.translation}
            </p>
          )}
        </div>
      </div>
    </div>
  ),
  (prev, next) => {
    if (prev.isActive || next.isActive) return false;
    return (
      prev.cue.id === next.cue.id &&
      prev.cue.text === next.cue.text &&
      prev.cue.translation === next.cue.translation &&
      prev.showTranslation === next.showTranslation &&
      prev.showFurigana === next.showFurigana &&
      prev.colorizeWords === next.colorizeWords &&
      prev.isDarkMode === next.isDarkMode &&
      prev.selectedForRow === next.selectedForRow &&
      prev.dictReadingMap === next.dictReadingMap &&
      prev.renderStatic === next.renderStatic
    );
  }
);
MemoTranscriptRow.displayName = 'MemoTranscriptRow';

const SUBTITLE_FONT_OPTIONS: Array<{
  id: WatchSubtitleFontId;
  label: string;
  family: string;
}> = [
  {
    id: 'default',
    label: 'Bawaan',
    family: "'Noto Sans JP', 'Inter', system-ui, sans-serif",
  },
  {
    id: 'mincho',
    label: 'Mincho',
    family: "'Noto Serif JP', 'Shippori Mincho', serif",
  },
  {
    id: 'maru',
    label: 'Maru',
    family: "'Zen Maru Gothic', 'Noto Sans JP', sans-serif",
  },
  {
    id: 'kaku',
    label: 'Kaku',
    family: "'M PLUS 1p', 'BIZ UDPGothic', 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif",
  },
];

type PausedSuggestionItem = {
  videoId: string;
  title: string;
  channel: string;
  durationText: string;
  thumbnailUrl: string;
};

const PausedRelatedCarousel: React.FC<{
  suggestions: PausedSuggestionItem[];
  onSelectVideo: (videoId: string) => void;
}> = ({ suggestions, onSelectVideo }) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScrollLeft: 0, moved: false });
  const [isDragging, setIsDragging] = useState(false);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const syncArrows = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    syncArrows();
    const onScroll = () => syncArrows();
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta === 0) return;
      e.preventDefault();
      e.stopPropagation();
      el.scrollLeft += delta;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncArrows) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onWheel);
      ro?.disconnect();
    };
  }, [suggestions.length, syncArrows]);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = scrollerRef.current;
    if (!el) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active) return;
    const el = scrollerRef.current;
    if (!el) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 6) {
      drag.moved = true;
    }
    if (drag.moved) {
      el.scrollLeft = drag.startScrollLeft - dx;
    }
  };

  const endDrag = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
    // Keep dragRef.current.moved until after the click event fires in the same turn
    window.setTimeout(() => {
      dragRef.current.moved = false;
    }, 0);
  };

  const scrollByAmount = (dir: -1 | 1) => {
    scrollerRef.current?.scrollBy({ left: dir * 260, behavior: 'smooth' });
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="space-y-1 sm:space-y-1.5 min-w-0 cursor-default"
    >
      <div
        className="text-[10px] sm:text-[11px] font-semibold px-0.5"
        style={{ color: 'var(--text-secondary, #c4c7c5)' }}
      >
        Terkait dengan yang sedang ditonton
      </div>
      <div className="relative group/carousel">
        {canLeft && (
          <button
            type="button"
            aria-label="Geser ke kiri"
            onClick={(e) => {
              e.stopPropagation();
              scrollByAmount(-1);
            }}
            className="watch-related-arrow hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-full absolute left-1 top-1/2 -translate-y-1/2 z-10 opacity-0 group-hover/carousel:opacity-100 focus-visible:opacity-100 cursor-pointer shadow-md"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
        <div
          ref={scrollerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={endDrag}
          onMouseLeave={endDrag}
          onDragStart={(e) => e.preventDefault()}
          className={`watch-related-scroller flex gap-2 sm:gap-2.5 pb-1 select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {suggestions.map((item) => (
            <button
              key={item.videoId}
              type="button"
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                if (dragRef.current.moved) {
                  e.preventDefault();
                  return;
                }
                onSelectVideo(item.videoId);
              }}
              className="watch-related-card group w-28 sm:w-44 shrink-0 rounded-xl p-1 sm:p-1.5 text-left cursor-pointer select-none"
            >
              <div
                className="relative aspect-video w-full rounded-lg overflow-hidden"
                style={{ backgroundColor: 'var(--bg-elevated, #282a2c)' }}
              >
                <img
                  src={item.thumbnailUrl}
                  alt=""
                  loading="lazy"
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  className="w-full h-full object-cover pointer-events-none select-none group-hover:scale-105 transition-transform duration-200"
                />
                {item.durationText && (
                  <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-0.5 text-[8.5px] sm:text-[9px] font-semibold tabular-nums text-white pointer-events-none">
                    {item.durationText}
                  </span>
                )}
              </div>
              <div
                className="mt-1 sm:mt-1.5 text-[9.5px] sm:text-[10.5px] font-semibold line-clamp-1 sm:line-clamp-2 leading-snug"
                style={{ color: 'var(--text-primary, #e3e3e3)' }}
              >
                {item.title}
              </div>
              {item.channel && (
                <div
                  className="hidden sm:block text-[9.5px] truncate mt-0.5"
                  style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                >
                  {item.channel}
                </div>
              )}
            </button>
          ))}
        </div>
        {canRight && (
          <button
            type="button"
            aria-label="Geser ke kanan"
            onClick={(e) => {
              e.stopPropagation();
              scrollByAmount(1);
            }}
            className="watch-related-arrow hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-full absolute right-1 top-1/2 -translate-y-1/2 z-10 opacity-0 group-hover/carousel:opacity-100 focus-visible:opacity-100 cursor-pointer shadow-md"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};

export const WatchLearnSection: React.FC = () => {
  const [prefs, setPrefs] = useState<WatchLearnPrefs>(() =>
    typeof window !== 'undefined' ? loadWatchPrefs() : DEFAULT_WATCH_PREFS
  );
  const [subTypoOpen, setSubTypoOpen] = useState(false);
  const [fsSettingsOpen, setFsSettingsOpen] = useState(false);
  const [fsSettingsTab, setFsSettingsTab] = useState<'umum' | 'gaya' | 'kamus' | 'masker'>('umum');
  const [aiPanelPrefs, setAiPanelPrefs] = useState<WatchAiPanelPrefs>(() =>
    typeof window !== 'undefined'
      ? loadWatchAiPanelPrefs()
      : DEFAULT_WATCH_AI_PANEL_PREFS
  );
  const updateAiPanelPrefs = useCallback((patch: Partial<WatchAiPanelPrefs>) => {
    setAiPanelPrefs((prev) => {
      const next: WatchAiPanelPrefs = {
        ...prev,
        ...patch,
        fontSizePx:
          typeof patch.fontSizePx === 'number'
            ? Math.max(11, Math.min(18, Math.round(patch.fontSizePx * 2) / 2))
            : prev.fontSizePx,
        xPct:
          typeof patch.xPct === 'number'
            ? Math.max(0, Math.min(88, patch.xPct))
            : prev.xPct,
        yPct:
          typeof patch.yPct === 'number'
            ? Math.max(0, Math.min(80, patch.yPct))
            : prev.yPct,
      };
      saveWatchAiPanelPrefs(next);
      return next;
    });
  }, []);
  const aiPanelRef = useRef<HTMLDivElement | null>(null);
  const aiPanelDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
    stageW: number;
    stageH: number;
    panelW: number;
    panelH: number;
  } | null>(null);
  const [subTypoPos, setSubTypoPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 12,
  });
  const subTypoBtnRef = useRef<HTMLButtonElement | null>(null);
  const fsSubTypoBtnRef = useRef<HTMLButtonElement | null>(null);
  const subTypoPopoverRef = useRef<HTMLDivElement | null>(null);
  const fsSettingsBtnRef = useRef<HTMLButtonElement | null>(null);
  const fsSettingsPopoverRef = useRef<HTMLDivElement | null>(null);
  const captionAreaRef = useRef<HTMLDivElement | null>(null);
  const subtitleOverlayRef = useRef<HTMLDivElement | null>(null);
  const overlayJpLineRef = useRef<HTMLSpanElement | null>(null);
  const [singleLineScale, setSingleLineScale] = useState<{ x: number; y: number }>({
    x: 1,
    y: 1,
  });
  const playerStageRef = useRef<HTMLDivElement | null>(null);
  const lastNonZeroSubBgOpacityRef = useRef<number>(
    prefs.subtitleBgOpacity > 0 ? prefs.subtitleBgOpacity : 75
  );
  const [lookupAvoidRect, setLookupAvoidRect] = useState<{
    top: number;
    bottom: number;
    left: number;
    right: number;
  } | null>(null);
  const pausedByLookupRef = useRef(false);
  const extSyncingRef = useRef(false);
  const fsHideTimerRef = useRef<number | null>(null);
  const shieldTapRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const scrubberTrackRef = useRef<HTMLDivElement | null>(null);
  const scrubGestureRef = useRef<{
    pointerId: number;
    x0: number;
    y0: number;
    dragged: boolean;
    previewSec: number;
  } | null>(null);
  const seekBtnTapRef = useRef<{ x: number; y: number } | null>(null);
  const captionScrollGestureRef = useRef<{ x: number; y: number; moved: boolean }>({
    x: 0,
    y: 0,
    moved: false,
  });
  const maskDragRef = useRef<{
    dir: string;
    x0: number;
    y0: number;
    start: WatchSubtitleMaskRect;
    cw: number;
    ch: number;
    rotated: boolean;
    rect: WatchSubtitleMaskRect;
  } | null>(null);
  const [isPhiliaFullscreen, setIsPhiliaFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const [isRotatedLandscape, setIsRotatedLandscape] = useState(false);
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 720 }
  );
  const isAnyFullscreen = isPhiliaFullscreen || isPseudoFullscreen;
  const isMobileViewport = Math.min(viewportDims.w, viewportDims.h) < 768;
  const isViewportPortrait = viewportDims.h > viewportDims.w;
  const isRotatedLandscapeActive =
    isPseudoFullscreen && isRotatedLandscape && isViewportPortrait;
  const isLandscapeLayout =
    isAnyFullscreen && (!isViewportPortrait || isRotatedLandscapeActive);
  const localThumbCapturedRef = useRef<{ url: string; stage: 0 | 1 | 2 }>({
    url: '',
    stage: 0,
  });
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const [fsControlsVisible, setFsControlsVisible] = useState(true);
  const [scrubPreviewSec, setScrubPreviewSec] = useState<number | null>(null);
  const [maskEditing, setMaskEditing] = useState(false);
  const [maskDragRect, setMaskDragRect] = useState<WatchSubtitleMaskRect | null>(null);
  const [detectingHardsub, setDetectingHardsub] = useState(false);
  const [hardsubStatusMsg, setHardsubStatusMsg] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<SideTab>('media');
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [history, setHistory] = useState<SavedWatchVideo[]>(() =>
    typeof window !== 'undefined' ? loadWatchHistory() : []
  );
  const [activeVideo, setActiveVideo] = useState<SavedWatchVideo | null>(null);
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [localVideoName, setLocalVideoName] = useState('');
  const [localSubName, setLocalSubName] = useState('');
  const [localIdSubName, setLocalIdSubName] = useState('');
  const [tracks, setTracks] = useState<TranscriptTrackInfo[]>([]);

  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [videoDurationSec, setVideoDurationSec] = useState(0);
  const [subtitleOffsetSec, setSubtitleOffsetSec] = useState(0);
  const [wordHighlightOffsetMs, setWordHighlightOffsetMs] = useState(0);
  const [tapSyncMode, setTapSyncMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [ytWatchMeta, setYtWatchMeta] = useState<{
    videoId: string;
    title: string;
    author: string;
  } | null>(null);
  const watchStartTsRef = useRef<number>(Date.now());
  const watchVideoKeyRef = useRef<string>('');
  const wasWatchPlayingRef = useRef<boolean>(false);
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [batchTranslating, setBatchTranslating] = useState(false);
  const [translatePct, setTranslatePct] = useState(0);

  // In-app YouTube browser & AI fallback (Groq Whisper free tier)
  const [searchResults, setSearchResults] = useState<YouTubeSearchResult[]>([]);
  const [searchContinuation, setSearchContinuation] = useState<string | null>(null);
  const [loadingMoreSearch, setLoadingMoreSearch] = useState(false);
  const [searching, setSearching] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('Semua');
  const [browseQueryLabel, setBrowseQueryLabel] = useState<string>('');
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [browseMode, setBrowseMode] = useState<boolean>(true);
  const [favChannels, setFavChannels] = useState<string[]>(() =>
    typeof window !== 'undefined' ? loadFavoriteChannels() : []
  );
  // Official Google OAuth / YouTube Data API v3 state
  const [ytToken, setYtToken] = useState<string>(() =>
    typeof window !== 'undefined' ? loadStoredYouTubeToken() : ''
  );
  const [ytSubs, setYtSubs] = useState<YouTubeSubscriptionItem[]>([]);
  const [ytPlaylists, setYtPlaylists] = useState<YouTubePlaylistItem[]>([]);
  const [ytBusy, setYtBusy] = useState(false);
  const [aiTranscribing, setAiTranscribing] = useState(false);
  const [aiExplainBusy, setAiExplainBusy] = useState(false);
  const [aiExplainMap, setAiExplainMap] = useState<Record<string, string>>({});
  const [aiExplainOpenCueId, setAiExplainOpenCueId] = useState<string | null>(
    null
  );
  const [aiExplainQuote, setAiExplainQuote] = useState<string>('');
  const [aiExplainError, setAiExplainError] = useState<string>('');
  const [aiExplainTarget, setAiExplainTarget] = useState<{
    text: string;
    cacheKey: string;
    useCueContext: boolean;
  } | null>(null);
  const [aiChatMap, setAiChatMap] = useState<
    Record<string, Array<{ role: 'user' | 'assistant'; content: string }>>
  >({});
  const [aiChatInput, setAiChatInput] = useState('');
  const [aiChatBusy, setAiChatBusy] = useState(false);
  const aiChatScrollRef = useRef<HTMLDivElement | null>(null);
  const [dictReadingMap, setDictReadingMap] = useState<Record<string, string>>(() =>
    typeof window !== 'undefined' ? loadAiFuriganaCache() : {}
  );
  const dictReadingAttemptedRef = useRef<Set<string>>(new Set());
  const [aiFuriganaBusy, setAiFuriganaBusy] = useState(false);
  const aiFuriganaAttemptedRef = useRef<Set<string>>(new Set());
  const lastAiFuriganaAtRef = useRef<number>(0);
  const aiFuriganaInFlightRef = useRef<boolean>(false);
  const [selectedAiChip, setSelectedAiChip] = useState<{
    text: string;
    top: number;
    left: number;
  } | null>(null);
  const [groqApiKey, setGroqApiKey] = useState<string>(() => loadGroqApiKey());
  const initialFeedLoadedRef = useRef(false);
  const lastRandomQueryRef = useRef('');
  const [cloudCatalogCounts, setCloudCatalogCounts] = useState<Partial<Record<'ja' | 'en', number>>>(() => ({
    ...(cloudCatalogCache.ja ? { ja: cloudCatalogCache.ja.length } : {}),
    ...(cloudCatalogCache.en ? { en: cloudCatalogCache.en.length } : {}),
  }));
  const [gridVisibleCount, setGridVisibleCount] = useState(24);

  // Popovers & Modals
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [cleanMode, setCleanMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('philia_watch_clean_mode_v1') === '1';
    } catch {
      return false;
    }
  });
  const toggleCleanMode = useCallback(() => {
    setCleanMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('philia_watch_clean_mode_v1', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  const [dictSettingsOpen, setDictSettingsOpen] = useState(false);
  const [dictSettingsTab, setDictSettingsTab] = useState<'dict' | 'anki'>('dict');
  const [ankiConfig, setAnkiConfig] = useState<AnkiMiningConfig>(() =>
    loadAnkiMiningConfig()
  );
  const [pasteOpen, setPasteOpen] = useState(false);

  // Lock background page scroll (both <html> and <body>) while modal overlay is open
  useEffect(() => {
    if (!dictSettingsOpen && !pasteOpen) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [dictSettingsOpen, pasteOpen]);
  const [pasteText, setPasteText] = useState('');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() =>
    typeof window !== 'undefined' ? loadAppearanceSettings().darkMode : true
  );
  const [dictPrefs, setDictPrefs] = useState<DictPrefs>(() =>
    typeof window !== 'undefined' ? loadDictPrefs() : loadDictPrefs()
  );

  // File refs
  const localVideoRef = useRef<HTMLInputElement | null>(null);
  const localSubRef = useRef<HTMLInputElement | null>(null);
  const localIdSubRef = useRef<HTMLInputElement | null>(null);

  // Vocab, sentences, and Jitendex JP-ID dictionary state
  const [vocabMap, setVocabMap] = useState<VocabDictionaryMap>(() =>
    loadVocabStore()
  );
  const [savedSentences, setSavedSentences] = useState<SavedWatchSentence[]>(
    () => (typeof window !== 'undefined' ? loadSavedSentences() : [])
  );
  const [vocabSearch, setVocabSearch] = useState('');
  const [vocabFilter, setVocabFilter] = useState<'all' | VocabStatus>('all');
  const [activeLookup, setActiveLookup] = useState<ActiveDictLookup | null>(
    null
  );
  const [selectedTokenKey, setSelectedTokenKey] = useState<string | null>(null);

  const [installedDicts, setInstalledDicts] = useState<InstalledDictionary[]>(
    []
  );
  const [dictInstalling, setDictInstalling] = useState(false);
  const [dictProgress, setDictProgress] = useState<DictImportProgress | null>(
    null
  );

  // Drill modes
  const [drillMode, setDrillMode] = useState<DrillMode>('menu');
  const [practiceLog, setPracticeLog] = useState<WatchPracticeLog>(() =>
    typeof window !== 'undefined'
      ? loadWatchPracticeLog()
      : { dailySeconds: {}, totalSeconds: 0 }
  );
  const [dictationInput, setDictationInput] = useState('');
  const [dictationChecked, setDictationChecked] = useState(false);
  const [clozeIdx, setClozeIdx] = useState(0);
  const [clozeInput, setClozeInput] = useState('');
  const [clozeRevealed, setClozeRevealed] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Player & scroll refs
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const ytPlayerReadyRef = useRef<boolean>(false);
  const ytPlayerStateRef = useRef<number>(YT_PLAYER_STATE.UNSTARTED);
  const [ytPlayerState, setYtPlayerState] = useState<number>(
    YT_PLAYER_STATE.UNSTARTED
  );
  const [pauseDelayElapsed, setPauseDelayElapsed] = useState(false);
  const [dismissedPauseOverlay, setDismissedPauseOverlay] = useState(false);
  const [relatedVideos, setRelatedVideos] = useState<YouTubeSearchResult[]>([]);
  const [loadingRelatedVideos, setLoadingRelatedVideos] = useState(false);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeCueRef = useRef<HTMLDivElement | null>(null);
  const watchRootRef = useRef<HTMLDivElement | null>(null);
  const [scrollResetNonce, setScrollResetNonce] = useState(0);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSecRef = useRef<number>(0);
  const lastCueIdxRef = useRef<number>(-1);
  const pauseCooldownRef = useRef<number>(0);
  const practiceTimerRef = useRef<number | null>(null);
  const autoTransKeyRef = useRef<string>('');
  const inflightCueTransRef = useRef<Set<string>>(new Set());
  const activeVideoIdRef = useRef<string>('');
  activeVideoIdRef.current = activeVideo?.videoId ?? '';
  const activeVideoRef = useRef<SavedWatchVideo | null>(null);
  activeVideoRef.current = activeVideo;
  const isPlayingRef = useRef<boolean>(false);
  isPlayingRef.current = isPlaying;
  const currentTimeRef = useRef<number>(0);
  currentTimeRef.current = currentTimeSec;
  const activeCueIndexRef = useRef<number>(-1);
  const activeCueRefObj = useRef<TranscriptCue | null>(null);
  const subtitleOffsetRef = useRef<number>(0);
  subtitleOffsetRef.current = subtitleOffsetSec;
  const wordHighlightOffsetRef = useRef<number>(0);
  wordHighlightOffsetRef.current = wordHighlightOffsetMs;
  const highlightActiveRef = useRef<boolean>(prefs.highlightActiveReading);
  highlightActiveRef.current = prefs.highlightActiveReading;
  const cueWordRangesMapRef = useRef<
    Map<string, Array<{ startChar: number; endChar: number; startMs: number; endMs: number }>>
  >(new Map());
  const playbackRateRef = useRef<number>(prefs.playbackRate);
  playbackRateRef.current = prefs.playbackRate;
  const seekingUntilWallRef = useRef<number>(0);

  const updatePrefs = useCallback((patch: Partial<WatchLearnPrefs>) => {
    setPrefs((prev) => {
      const next: WatchLearnPrefs = { ...prev, ...patch };
      if (
        typeof patch.largeText === 'boolean' &&
        patch.subtitleFontSize === undefined
      ) {
        next.subtitleFontSize = patch.largeText ? 24 : 18;
      } else if (
        typeof patch.subtitleFontSize === 'number' &&
        patch.largeText === undefined
      ) {
        next.largeText = patch.subtitleFontSize >= 22;
      }
      saveWatchPrefs(next);
      return next;
    });
  }, []);

  const effectiveSubBgOpacity = prefs.subtitleOverlayBackground
    ? Math.max(0, Math.min(100, prefs.subtitleBgOpacity))
    : 0;

  const setSubtitleBgOpacity = useCallback(
    (nextOpacity: number) => {
      const clamped = Math.round(Math.min(100, Math.max(0, nextOpacity)) / 5) * 5;
      if (clamped > 0) {
        lastNonZeroSubBgOpacityRef.current = clamped;
        updatePrefs({
          subtitleBgOpacity: clamped,
          subtitleOverlayBackground: true,
        });
      } else {
        updatePrefs({
          subtitleBgOpacity: 0,
          subtitleOverlayBackground: false,
        });
      }
    },
    [updatePrefs]
  );

  const toggleSubtitleBg = useCallback(
    (nextOn: boolean) => {
      if (nextOn) {
        const restore =
          prefs.subtitleBgOpacity > 0
            ? prefs.subtitleBgOpacity
            : lastNonZeroSubBgOpacityRef.current || 75;
        lastNonZeroSubBgOpacityRef.current = restore;
        updatePrefs({
          subtitleOverlayBackground: true,
          subtitleBgOpacity: restore,
        });
      } else {
        if (prefs.subtitleBgOpacity > 0) {
          lastNonZeroSubBgOpacityRef.current = prefs.subtitleBgOpacity;
        }
        updatePrefs({ subtitleOverlayBackground: false });
      }
    },
    [prefs.subtitleBgOpacity, updatePrefs]
  );

  const activeSubtitleFontFamily = useMemo(() => {
    return (
      SUBTITLE_FONT_OPTIONS.find((f) => f.id === prefs.subtitleFont)?.family ??
      SUBTITLE_FONT_OPTIONS[0].family
    );
  }, [prefs.subtitleFont]);

  const translationFontSizePx = useMemo(
    () => Math.round(Math.max(13, Math.min(16, prefs.subtitleFontSize * 0.55))),
    [prefs.subtitleFontSize]
  );

  const isSubtitleTypoModified =
    prefs.subtitleFont !== DEFAULT_WATCH_PREFS.subtitleFont ||
    prefs.subtitleFontSize !== DEFAULT_WATCH_PREFS.subtitleFontSize ||
    prefs.subtitleSingleLine !== DEFAULT_WATCH_PREFS.subtitleSingleLine ||
    Math.abs(prefs.subtitleLetterSpacing) >= 0.005 ||
    prefs.subtitleBgOpacity !== DEFAULT_WATCH_PREFS.subtitleBgOpacity ||
    prefs.subtitleOverlayBackground !== DEFAULT_WATCH_PREFS.subtitleOverlayBackground;

  const activeSubtitleShadowCss = useMemo(() => {
    if (prefs.subtitleShadow === 'none') return 'none';
    if (prefs.subtitleShadow === 'strong') {
      return '0 0 3px #000, 0 2px 6px #000, 1px 1px 2px #000, -1px -1px 2px #000';
    }
    return '0 1px 3px rgba(0, 0, 0, 0.92), 0 0 8px rgba(0, 0, 0, 0.55)';
  }, [prefs.subtitleShadow]);

  const getDocFullscreenEl = () => {
    if (typeof document === 'undefined') return null;
    return (
      document.fullscreenElement ||
      (document as unknown as { webkitFullscreenElement?: Element | null })
        .webkitFullscreenElement ||
      null
    );
  };

  const captureLocalVideoFrame = useCallback(
    (video: HTMLVideoElement, urlKey: string, stage: 1 | 2) => {
      if (!urlKey) return;
      if (
        localThumbCapturedRef.current.url === urlKey &&
        localThumbCapturedRef.current.stage >= stage
      ) {
        return;
      }
      if (!video.videoWidth || !video.videoHeight) return;
      try {
        const targetW = Math.min(320, video.videoWidth);
        const targetH = Math.max(
          1,
          Math.round((video.videoHeight / video.videoWidth) * targetW)
        );
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        const label = localVideoName.trim() || activeVideoRef.current?.title || '';
        if (label && dataUrl.startsWith('data:image/jpeg')) {
          saveLocalVideoThumbnail(label, dataUrl);
          localThumbCapturedRef.current = { url: urlKey, stage };
        }
      } catch {
        // ignore tainted/unsupported video frame capture
      }
    },
    [localVideoName]
  );

  const tryLockLandscape = async () => {
    try {
      const ori = (
        screen as unknown as {
          orientation?: { lock?: (mode: string) => Promise<void> };
        }
      ).orientation;
      if (ori && typeof ori.lock === 'function') {
        await ori.lock('landscape');
      }
    } catch {
      // iOS Safari / desktop reject orientation lock silently
    }
  };

  const tryUnlockOrientation = () => {
    try {
      const ori = (
        screen as unknown as {
          orientation?: { unlock?: () => void };
        }
      ).orientation;
      if (ori && typeof ori.unlock === 'function') {
        ori.unlock();
      }
    } catch {
      // ignore unsupported unlock
    }
  };

  const togglePhiliaFullscreen = useCallback(async () => {
    const el = playerStageRef.current;
    if (!el || typeof document === 'undefined') return;
    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
      setIsRotatedLandscape(false);
      tryUnlockOrientation();
      return;
    }
    const mobileNow = Math.min(window.innerWidth, window.innerHeight) < 768;
    const portraitNow = window.innerHeight > window.innerWidth;
    try {
      const docWithWebkit = document as unknown as {
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      const elWithWebkit = el as unknown as {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (getDocFullscreenEl()) {
        setIsRotatedLandscape(false);
        tryUnlockOrientation();
        if (typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen();
        } else {
          await docWithWebkit.webkitExitFullscreen?.();
        }
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
        if (mobileNow) void tryLockLandscape();
      } else if (typeof elWithWebkit.webkitRequestFullscreen === 'function') {
        await elWithWebkit.webkitRequestFullscreen();
        if (mobileNow) void tryLockLandscape();
      } else {
        // iOS Safari / PWA fallback: CSS pseudo-fullscreen without error toast
        setIsPseudoFullscreen(true);
        if (mobileNow && portraitNow) setIsRotatedLandscape(true);
      }
    } catch {
      // Native fullscreen rejected or unsupported (iOS Safari/PWA) -> pseudo-fullscreen
      setIsPseudoFullscreen(true);
      if (mobileNow && portraitNow) setIsRotatedLandscape(true);
    }
  }, [isPseudoFullscreen]);

  // Keep viewport dimensions synced & auto-disable CSS 90° rotation when phone physically turns landscape
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewportDims({ w, h });
      if (w > h) {
        setIsRotatedLandscape(false);
      }
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  useEffect(() => {
    if (!isPseudoFullscreen || typeof document === 'undefined') return;
    const savedScrollY = window.scrollY;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.classList.add('philia-video-fullscreen');
    document.body.classList.add('philia-video-fullscreen');
    document.documentElement.setAttribute('data-philia-pseudo-fs', 'true');
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    setPortalContainer(playerStageRef.current || document.body);
    setFsControlsVisible(true);
    return () => {
      document.documentElement.classList.remove('philia-video-fullscreen');
      document.body.classList.remove('philia-video-fullscreen');
      document.documentElement.removeAttribute('data-philia-pseudo-fs');
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      tryUnlockOrientation();
      window.scrollTo(0, savedScrollY);
      const fsEl = getDocFullscreenEl();
      setPortalContainer(fsEl instanceof HTMLElement ? fsEl : document.body);
    };
  }, [isPseudoFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      const fsEl = getDocFullscreenEl();
      const active =
        Boolean(playerStageRef.current) && fsEl === playerStageRef.current;
      setIsPhiliaFullscreen(active);
      if (!active) {
        tryUnlockOrientation();
        setIsRotatedLandscape(false);
      }
      setPortalContainer(fsEl instanceof HTMLElement ? fsEl : document.body);
      setFsControlsVisible(true);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const hideFsControlsNow = useCallback(() => {
    if (fsHideTimerRef.current) {
      window.clearTimeout(fsHideTimerRef.current);
      fsHideTimerRef.current = null;
    }
    setSubTypoOpen(false);
    setFsSettingsOpen(false);
    setFsControlsVisible(false);
  }, []);

  const bumpFsControls = useCallback(() => {
    setFsControlsVisible(true);
    if (fsHideTimerRef.current) {
      window.clearTimeout(fsHideTimerRef.current);
      fsHideTimerRef.current = null;
    }
    if (
      isAnyFullscreen &&
      isPlaying &&
      !subTypoOpen &&
      !fsSettingsOpen &&
      !activeLookup &&
      !maskEditing
    ) {
      fsHideTimerRef.current = window.setTimeout(() => {
        setFsControlsVisible(false);
      }, 3500);
    }
  }, [isAnyFullscreen, isPlaying, subTypoOpen, fsSettingsOpen, activeLookup, maskEditing]);

  useEffect(() => {
    if (!isAnyFullscreen) {
      setFsSettingsOpen(false);
      if (fsHideTimerRef.current) {
        window.clearTimeout(fsHideTimerRef.current);
        fsHideTimerRef.current = null;
      }
    }
  }, [isAnyFullscreen]);

  // Keep controls visible while popovers/mask editing are open; when paused, do NOT force-show
  // so the user can manually hide/show HUD at any time (even while paused).
  useEffect(() => {
    if (!isAnyFullscreen) return;
    if (subTypoOpen || fsSettingsOpen || maskEditing) {
      if (fsHideTimerRef.current) {
        window.clearTimeout(fsHideTimerRef.current);
        fsHideTimerRef.current = null;
      }
      setFsControlsVisible(true);
      return;
    }
    if (!isPlaying) {
      if (fsHideTimerRef.current) {
        window.clearTimeout(fsHideTimerRef.current);
        fsHideTimerRef.current = null;
      }
      return;
    }
    if (fsControlsVisible && !activeLookup) {
      if (fsHideTimerRef.current) {
        window.clearTimeout(fsHideTimerRef.current);
      }
      fsHideTimerRef.current = window.setTimeout(() => {
        setFsControlsVisible(false);
      }, 3500);
    }
    return () => {
      if (fsHideTimerRef.current) {
        window.clearTimeout(fsHideTimerRef.current);
        fsHideTimerRef.current = null;
      }
    };
  }, [isAnyFullscreen, isPlaying, subTypoOpen, fsSettingsOpen, activeLookup, maskEditing, fsControlsVisible]);

  const applyAndSaveMask = useCallback(
    (rect: WatchSubtitleMaskRect, blur?: number, enable = true) => {
      const nextBlur = Math.round(
        Math.min(32, Math.max(4, blur ?? prefs.subtitleMaskBlur))
      );
      updatePrefs({
        subtitleMaskRect: rect,
        subtitleMaskBlur: nextBlur,
        ...(enable ? { subtitleMaskEnabled: true, subtitleMaskMode: 'blur' } : {}),
      });
      saveWatchMaskProfile({
        videoId: activeVideo?.videoId,
        channel: activeVideo?.author,
        rect,
        blur: nextBlur,
      });
    },
    [activeVideo?.author, activeVideo?.videoId, prefs.subtitleMaskBlur, updatePrefs]
  );

  // Auto-load saved per-video or per-channel Masker profile when switching videos
  useEffect(() => {
    if (!activeVideo) return;
    setHardsubStatusMsg(null);
    const saved = loadWatchMaskProfile({
      videoId: activeVideo.videoId,
      channel: activeVideo.author,
    });
    if (saved) {
      updatePrefs({
        subtitleMaskRect: saved.rect,
        subtitleMaskBlur: saved.blur,
      });
    }
  }, [activeVideo?.videoId, activeVideo?.author, updatePrefs]);

  const handleAutoDetectHardsub = useCallback(async () => {
    if (detectingHardsub) return;
    setDetectingHardsub(true);
    setHardsubStatusMsg('Memindai area teks...');
    try {
      const res = await detectVideoHardsubArea({
        videoId: localVideoUrl ? undefined : activeVideo?.videoId,
        timestampSec: currentTimeSec,
        localVideoEl: localVideoUrl ? htmlVideoRef.current : null,
      });
      if (res.found && res.rect) {
        applyAndSaveMask(res.rect, prefs.subtitleMaskBlur, true);
        setHardsubStatusMsg('Area teks terdeteksi');
        toast.success('Area teks terdeteksi');
      } else {
        setHardsubStatusMsg('Tidak ada teks bawaan terdeteksi');
        toast('Tidak ada teks bawaan terdeteksi');
      }
    } catch {
      setHardsubStatusMsg('Tidak ada teks bawaan terdeteksi');
    } finally {
      setDetectingHardsub(false);
    }
  }, [
    activeVideo?.videoId,
    applyAndSaveMask,
    currentTimeSec,
    detectingHardsub,
    localVideoUrl,
    prefs.subtitleMaskBlur,
  ]);

  const startMaskDrag = useCallback(
    (e: React.PointerEvent, dir: string) => {
      if (!maskEditing || !playerStageRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      const bounds = playerStageRef.current.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      const start = { ...prefs.subtitleMaskRect };
      maskDragRef.current = {
        dir,
        x0: e.clientX,
        y0: e.clientY,
        start,
        cw: isRotatedLandscapeActive ? bounds.height : bounds.width,
        ch: isRotatedLandscapeActive ? bounds.width : bounds.height,
        rotated: isRotatedLandscapeActive,
        rect: start,
      };
      setMaskDragRect(start);
    },
    [isRotatedLandscapeActive, maskEditing, prefs.subtitleMaskRect]
  );

  useEffect(() => {
    if (!maskEditing) return;
    const onMove = (e: PointerEvent) => {
      const d = maskDragRef.current;
      if (!d) return;
      const rawDx = e.clientX - d.x0;
      const rawDy = e.clientY - d.y0;
      const dx = (d.rotated ? rawDy : rawDx) / d.cw;
      const dy = (d.rotated ? -rawDx : rawDy) / d.ch;
      let left = d.start.left;
      let right = d.start.left + d.start.width;
      let top = d.start.top;
      let bottom = d.start.top + d.start.height;
      const minW = 0.06;
      const minH = 0.04;
      if (d.dir === 'move') {
        const l = Math.min(1 - d.start.width, Math.max(0, d.start.left + dx));
        const t = Math.min(1 - d.start.height, Math.max(0, d.start.top + dy));
        const next = {
          left: Math.round(l * 10000) / 10000,
          top: Math.round(t * 10000) / 10000,
          width: d.start.width,
          height: d.start.height,
        };
        d.rect = next;
        setMaskDragRect(next);
        return;
      }
      if (d.dir.includes('w')) left = Math.min(right - minW, Math.max(0, d.start.left + dx));
      if (d.dir.includes('e')) right = Math.max(left + minW, Math.min(1, right + dx));
      if (d.dir.includes('n')) top = Math.min(bottom - minH, Math.max(0, d.start.top + dy));
      if (d.dir.includes('s')) bottom = Math.max(top + minH, Math.min(1, bottom + dy));
      const next = {
        left: Math.round(left * 10000) / 10000,
        top: Math.round(top * 10000) / 10000,
        width: Math.round((right - left) * 10000) / 10000,
        height: Math.round((bottom - top) * 10000) / 10000,
      };
      d.rect = next;
      setMaskDragRect(next);
    };
    const onUp = () => {
      const d = maskDragRef.current;
      if (!d) return;
      const finalRect = d.rect;
      maskDragRef.current = null;
      setMaskDragRect(null);
      applyAndSaveMask(finalRect, prefs.subtitleMaskBlur, false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [applyAndSaveMask, maskEditing, prefs.subtitleMaskBlur]);

  // Bidirectional preference sync with Philia Chrome Extension (if installed)
  useEffect(() => {
    const applyFromExt = (ext: Record<string, unknown> | null) => {
      if (!ext) return;
      const patch: Partial<WatchLearnPrefs> = {};
      if (
        ext.font === 'default' ||
        ext.font === 'mincho' ||
        ext.font === 'maru' ||
        ext.font === 'kaku'
      ) {
        patch.subtitleFont = ext.font;
      }
      if (typeof ext.letterSpacing === 'number' && Number.isFinite(ext.letterSpacing)) {
        patch.subtitleLetterSpacing = ext.letterSpacing;
      }
      if (typeof ext.showBackground === 'boolean') {
        patch.subtitleOverlayBackground = ext.showBackground;
      }
      if (ext.shadow === 'none' || ext.shadow === 'soft' || ext.shadow === 'strong') {
        patch.subtitleShadow = ext.shadow;
      }
      if (typeof ext.outlineWidth === 'number' && Number.isFinite(ext.outlineWidth)) {
        patch.subtitleOutlineWidth = ext.outlineWidth;
      }
      if (typeof ext.hideSubtitle === 'boolean') patch.hideSubtitle = ext.hideSubtitle;
      if (typeof ext.maskEnabled === 'boolean') patch.subtitleMaskEnabled = ext.maskEnabled;
      if (ext.maskMode === 'blur' || ext.maskMode === 'solid') patch.subtitleMaskMode = ext.maskMode;
      if (typeof ext.maskBlur === 'number' && Number.isFinite(ext.maskBlur)) {
        patch.subtitleMaskBlur = ext.maskBlur;
      }
      if (ext.maskRect && typeof ext.maskRect === 'object') {
        const r = ext.maskRect as WatchSubtitleMaskRect;
        if (
          Number.isFinite(Number(r.left)) &&
          Number.isFinite(Number(r.top)) &&
          Number.isFinite(Number(r.width)) &&
          Number.isFinite(Number(r.height))
        ) {
          patch.subtitleMaskRect = {
            left: Number(r.left),
            top: Number(r.top),
            width: Number(r.width),
            height: Number(r.height),
          };
        }
      }
      if (typeof ext.autoPauseOnLookup === 'boolean') {
        patch.pauseOnWordClick = ext.autoPauseOnLookup;
      }
      if (typeof ext.autoResumeOnClose === 'boolean') {
        patch.autoResumeAfterLookup = ext.autoResumeOnClose;
      }
      if (Object.keys(patch).length > 0) {
        extSyncingRef.current = true;
        updatePrefs(patch);
        window.setTimeout(() => {
          extSyncingRef.current = false;
        }, 120);
      }
    };
    void getExtensionSubPrefs().then((p) => applyFromExt(p as Record<string, unknown> | null));
    return subscribeExtensionSubPrefs((p) => applyFromExt(p as Record<string, unknown>));
  }, [updatePrefs]);

  useEffect(() => {
    if (extSyncingRef.current) return;
    void syncExtensionSubPrefs({
      font: prefs.subtitleFont,
      letterSpacing: prefs.subtitleLetterSpacing,
      showBackground: prefs.subtitleOverlayBackground,
      shadow: prefs.subtitleShadow,
      outlineWidth: prefs.subtitleOutlineWidth,
      hideSubtitle: prefs.hideSubtitle,
      maskEnabled: prefs.subtitleMaskEnabled,
      maskMode: prefs.subtitleMaskMode,
      maskBlur: prefs.subtitleMaskBlur,
      maskRect: prefs.subtitleMaskRect,
      autoPauseOnLookup: prefs.pauseOnWordClick,
      autoResumeOnClose: prefs.autoResumeAfterLookup,
    });
  }, [
    prefs.subtitleFont,
    prefs.subtitleLetterSpacing,
    prefs.subtitleOverlayBackground,
    prefs.subtitleShadow,
    prefs.subtitleOutlineWidth,
    prefs.hideSubtitle,
    prefs.subtitleMaskEnabled,
    prefs.subtitleMaskMode,
    prefs.subtitleMaskBlur,
    prefs.subtitleMaskRect,
    prefs.pauseOnWordClick,
    prefs.autoResumeAfterLookup,
  ]);

  const updateSubTypoPopoverPosition = useCallback(() => {
    const btn = subTypoBtnRef.current;
    if (!btn || typeof window === 'undefined') return;
    const margin = 12;
    const popW = Math.min(256, window.innerWidth - margin * 2);
    const measuredH = subTypoPopoverRef.current?.offsetHeight || 205;
    const popH = Math.min(measuredH, Math.floor(window.innerHeight * 0.45), 260);
    const btnRect = btn.getBoundingClientRect();
    const subRect = captionAreaRef.current?.getBoundingClientRect() || null;

    if (window.innerWidth - btnRect.right >= popW + margin + 8) {
      // Desktop side dock: sits to the right of the header without covering player or subtitle
      const left = Math.min(window.innerWidth - popW - margin, btnRect.right + 8);
      const top = Math.max(margin, Math.min(window.innerHeight - popH - margin, btnRect.top));
      setSubTypoPos({ top, left });
      return;
    }

    // Narrow / mobile fallback: right-aligned below subtitle area, strictly clamped to viewport
    const left = Math.max(
      margin,
      Math.min(window.innerWidth - popW - margin, btnRect.right - popW)
    );
    const anchorBottom = Math.max(btnRect.bottom, subRect ? subRect.bottom : btnRect.bottom);
    const top = Math.max(
      margin,
      Math.min(window.innerHeight - popH - margin, anchorBottom + 8)
    );
    setSubTypoPos({ top, left });
  }, []);

  useEffect(() => {
    if (!subTypoOpen) return;
    updateSubTypoPopoverPosition();
    const rafId = window.requestAnimationFrame(() => updateSubTypoPopoverPosition());
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        subTypoPopoverRef.current?.contains(target) ||
        subTypoBtnRef.current?.contains(target) ||
        fsSubTypoBtnRef.current?.contains(target)
      ) {
        return;
      }
      setSubTypoOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSubTypoOpen(false);
      }
    };
    const onViewportChange = () => updateSubTypoPopoverPosition();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('scroll', onViewportChange, { capture: true, passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [subTypoOpen, updateSubTypoPopoverPosition]);

  useEffect(() => {
    if (!fsSettingsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        fsSettingsPopoverRef.current?.contains(target) ||
        fsSettingsBtnRef.current?.contains(target)
      ) {
        return;
      }
      setFsSettingsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [fsSettingsOpen]);

  useEffect(() => {
    return () => {
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    };
  }, [localVideoUrl]);

  useEffect(() => {
    return () => {
      if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
    };
  }, [recordedAudioUrl]);

  useEffect(() => {
    const onVocab = () => setVocabMap({ ...loadVocabStore() });
    window.addEventListener(VOCAB_CHANGED_EVENT, onVocab);
    return () => window.removeEventListener(VOCAB_CHANGED_EVENT, onVocab);
  }, []);

  // Follow Philia Tracker's real dark mode setting (not html.dark)
  useEffect(() => {
    return subscribeAppearanceChanges((settings) => {
      setIsDarkMode(settings.darkMode);
    });
  }, []);

  const handleUpdateDictPrefs = useCallback((next: DictPrefs) => {
    setDictPrefs(next);
    saveDictPrefs(next);
  }, []);

  useEffect(() => {
    const syncAnki = () => setAnkiConfig(loadAnkiMiningConfig());
    window.addEventListener(ANKI_MINING_CONFIG_EVENT, syncAnki);
    return () => window.removeEventListener(ANKI_MINING_CONFIG_EVENT, syncAnki);
  }, []);

  const handleUpdateAnkiConfig = useCallback((next: AnkiMiningConfig) => {
    setAnkiConfig(next);
    saveAnkiMiningConfig(next);
  }, []);

  // Track installed Yomitan dictionaries (Jitendex JP-ID 2026.12.21.0)
  const refreshDicts = useCallback(async () => {
    try {
      setInstalledDicts(await listInstalledDictionaries());
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshDicts();
    const onDict = () => void refreshDicts();
    window.addEventListener(DICT_UPDATED_EVENT, onDict);
    return () => window.removeEventListener(DICT_UPDATED_EVENT, onDict);
  }, [refreshDicts]);

  const jitendexInstalled = useMemo(
    () =>
      installedDicts.find(
        (d) => d.title.trim().toLowerCase() === 'jitendex jp-id'
      ) ?? null,
    [installedDicts]
  );
  const isJitendexReady =
    Boolean(jitendexInstalled) &&
    jitendexInstalled?.revision === '2026.12.21.0';

  // Allow Philia extension to tap local Jitendex JP-ID when this tab is open
  useEffect(() => {
    const onMsg = async (event: MessageEvent) => {
      if (event.source !== window) return;
      const d = event.data as Record<string, unknown> | null;
      if (!d || d.type !== 'PHILIA_WEB_JITENDEX_REQUEST' || !d.id) return;
      const reqId = String(d.id);
      if (!isJitendexReady) {
        window.postMessage(
          { type: 'PHILIA_WEB_JITENDEX_RESPONSE', id: reqId, ok: false, entries: [] },
          window.location.origin
        );
        return;
      }
      const query = String(d.text || '').trim();
      const cands = Array.isArray(d.candidates) ? (d.candidates as string[]) : [query];
      try {
        for (const c of cands.slice(0, 3)) {
          if (!c) continue;
          const res = await lookupWordInDictionaries(c, { maxResults: 4 });
          if (res.entries.length > 0) {
            const entries = res.entries.slice(0, 4).map((e) => ({
              word: e.expression || c,
              reading: e.reading || '',
              jlpt: e.tags.find((t) => /^n[1-5]$/i.test(t)) || '',
              partsOfSpeech: e.tags.slice(0, 3),
              meanings: e.glossary.slice(0, 4),
              englishMeanings: [],
            }));
            window.postMessage(
              { type: 'PHILIA_WEB_JITENDEX_RESPONSE', id: reqId, ok: true, entries },
              window.location.origin
            );
            return;
          }
        }
      } catch {
        // fallback handled by extension
      }
      window.postMessage(
        { type: 'PHILIA_WEB_JITENDEX_RESPONSE', id: reqId, ok: false, entries: [] },
        window.location.origin
      );
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [isJitendexReady]);

  const enDictInstalled = useMemo(
    () =>
      installedDicts.find(
        (d) =>
          d.title.trim().toLowerCase() === 'en-idict wty+ [2026-12-25]' ||
          d.sourceLang === 'en' ||
          /\ben-idict\b/i.test(d.title)
      ) ?? null,
    [installedDicts]
  );
  const isEnDictReady =
    Boolean(enDictInstalled) &&
    enDictInstalled?.revision === '2026.12.25.1';

  const isEnMode = prefs.lang === 'en';
  const activeDictInstalled = isEnMode ? enDictInstalled : jitendexInstalled;
  const isActiveDictReady = isEnMode ? isEnDictReady : isJitendexReady;

  const handleInstallActiveDict = useCallback(async () => {
    if (dictInstalling) return;
    const targetLang: 'ja' | 'en' = prefs.lang === 'en' ? 'en' : 'ja';
    const label =
      targetLang === 'en'
        ? 'EN-IDict WTY+ [2026-12-25]'
        : 'Jitendex JP-ID 2026.12.21.0';
    setDictInstalling(true);
    setDictProgress({
      phase: 'reading',
      message: `Menyiapkan ${label}...`,
      pct: 1,
      entriesSoFar: 0,
    });
    try {
      const done = await ensureBuiltinDictionaries(
        (p) => setDictProgress(p),
        { force: true, lang: targetLang }
      );
      await refreshDicts();
      toast.success(
        done.length > 0
          ? `Kamus ${done.map((d) => d.title).join(', ')} aktif!`
          : `${label} sudah terpasang.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : `Gagal memasang ${label}.`
      );
    } finally {
      setDictInstalling(false);
      setDictProgress(null);
    }
  }, [dictInstalling, prefs.lang, refreshDicts]);

  // Practice time tracking
  useEffect(() => {
    if (drillMode === 'menu') {
      if (practiceTimerRef.current) {
        window.clearInterval(practiceTimerRef.current);
        practiceTimerRef.current = null;
      }
      return;
    }
    practiceTimerRef.current = window.setInterval(() => {
      setPracticeLog(addWatchPracticeSeconds(15));
    }, 15000);
    return () => {
      if (practiceTimerRef.current) {
        window.clearInterval(practiceTimerRef.current);
        practiceTimerRef.current = null;
      }
    };
  }, [drillMode]);

  const isEmbeddableYouTube =
    Boolean(activeVideo) &&
    !localVideoUrl &&
    Boolean(activeVideo && !activeVideo.videoId.startsWith('local-'));

  const sendYtCommand = useCallback(
    (func: string, args: unknown[] = []) => {
      const p = ytPlayerRef.current;
      if (!ytPlayerReadyRef.current || !p) return;
      try {
        if (func === 'playVideo') {
          p.playVideo();
        } else if (func === 'pauseVideo') {
          p.pauseVideo();
        } else if (func === 'seekTo') {
          p.seekTo(Number(args[0]) || 0, args[1] !== false);
        } else if (func === 'setPlaybackRate') {
          p.setPlaybackRate(Number(args[0]) || 1);
        }
      } catch {
        // ignore transient iframe errors
      }
    },
    []
  );

  const pausePlayback = useCallback(() => {
    if (localVideoUrl && htmlVideoRef.current) {
      htmlVideoRef.current.pause();
    } else if (isEmbeddableYouTube) {
      sendYtCommand('pauseVideo');
    }
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, [localVideoUrl, isEmbeddableYouTube, sendYtCommand]);

  const resumePlayback = useCallback(() => {
    if (localVideoUrl && htmlVideoRef.current) {
      void htmlVideoRef.current.play();
    } else if (isEmbeddableYouTube) {
      // Wait for YouTube onStateChange(PLAYING) before setting isPlaying = true
      sendYtCommand('playVideo');
    }
  }, [localVideoUrl, isEmbeddableYouTube, sendYtCommand]);

  const togglePlayPause = useCallback(() => {
    if (isPlaying) pausePlayback();
    else resumePlayback();
  }, [isPlaying, pausePlayback, resumePlayback]);

  const seekToSeconds = useCallback(
    (sec: number, autoPlay = true) => {
      const safe = Math.max(0, sec);
      seekingUntilWallRef.current = performance.now() + 700;
      currentTimeRef.current = safe;
      setCurrentTimeSec(safe);
      if (localVideoUrl && htmlVideoRef.current) {
        htmlVideoRef.current.currentTime = safe;
        if (autoPlay) void htmlVideoRef.current.play();
      } else if (isEmbeddableYouTube) {
        sendYtCommand('seekTo', [safe, true]);
        if (autoPlay) sendYtCommand('playVideo');
      }
    },
    [localVideoUrl, isEmbeddableYouTube, sendYtCommand]
  );

  const setPlaybackRate = useCallback(
    (rate: number) => {
      const clamped = Math.max(0.5, Math.min(2, Number(rate) || 1));
      updatePrefs({ playbackRate: clamped });
      if (localVideoUrl && htmlVideoRef.current) {
        htmlVideoRef.current.playbackRate = clamped;
      } else if (isEmbeddableYouTube) {
        sendYtCommand('setPlaybackRate', [clamped]);
      }
    },
    [updatePrefs, localVideoUrl, isEmbeddableYouTube, sendYtCommand]
  );

  const cycleSpeed = useCallback(() => {
    const idx = SPEED_STEPS.indexOf(prefs.playbackRate);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    setPlaybackRate(next);
    toast(`Kecepatan ${next}×`, { duration: 900 });
  }, [prefs.playbackRate, setPlaybackRate]);

  // Show Pause/Ended overlay immediately when video ends (0), or after 5s of pause (2)
  useEffect(() => {
    if (ytPlayerState === 0) {
      setPauseDelayElapsed(true);
      return;
    }
    if (ytPlayerState === 2) {
      setPauseDelayElapsed(false);
      const timer = window.setTimeout(() => {
        setPauseDelayElapsed(true);
      }, 5000);
      return () => window.clearTimeout(timer);
    }
    setPauseDelayElapsed(false);
  }, [ytPlayerState, activeVideo?.videoId]);

  // Fetch real related YouTube videos/episodes matching the active video (used in Pause/Ended overlay & Media tab)
  useEffect(() => {
    const videoId = activeVideo?.videoId;
    const title = activeVideo?.title?.trim() || '';
    if (
      !isEmbeddableYouTube ||
      !videoId ||
      browseMode ||
      !title ||
      title === `YouTube (${videoId})`
    ) {
      setRelatedVideos([]);
      setLoadingRelatedVideos(false);
      return;
    }

    const cached = relatedVideosCache.get(videoId);
    if (cached && cached.length > 0) {
      setRelatedVideos(cached);
      setLoadingRelatedVideos(false);
      return;
    }

    let cancelled = false;
    setLoadingRelatedVideos(true);
    const activeSearchMeta = searchResults.find((v) => v.videoId === videoId);
    const channelHint = activeSearchMeta?.channel || '';
    const primaryQuery = buildRelatedVideoQuery(title, channelHint);
    const fallbackQuery = buildRelatedVideoQuery(title, '');
    const primaryLang: 'ja' | 'en' = prefs.lang === 'en' ? 'en' : 'ja';

    const fetchRelated = async () => {
      let items: YouTubeSearchResult[] = [];
      try {
        items = await searchYouTubeViaCompanion(primaryQuery, primaryLang);
      } catch {
        items = [];
      }
      if (items.length === 0 && fallbackQuery && fallbackQuery !== primaryQuery) {
        try {
          items = await searchYouTubeViaCompanion(fallbackQuery, primaryLang);
        } catch {
          items = [];
        }
      }
      if (items.length === 0 && primaryLang === 'ja') {
        try {
          items = await searchYouTubeViaCompanion(primaryQuery, 'en');
        } catch {
          items = [];
        }
      }
      if (cancelled) return;
      const ranked = rankRelatedVideos(
        items,
        videoId,
        title,
        channelHint
      ).slice(0, 12);
      if (ranked.length > 0) {
        relatedVideosCache.set(videoId, ranked);
      }
      setRelatedVideos(ranked);
    };

    void fetchRelated().finally(() => {
      if (!cancelled) setLoadingRelatedVideos(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    isEmbeddableYouTube,
    activeVideo?.videoId,
    activeVideo?.title,
    browseMode,
    prefs.lang,
    searchResults,
  ]);

  // Fetch YouTube oEmbed metadata fallback (title + channel author) when player getVideoData() isn't ready
  useEffect(() => {
    const videoId = activeVideo?.videoId;
    if (!isEmbeddableYouTube || !videoId || browseMode) return;
    const cached = ytOembedCache.get(videoId);
    if (cached) {
      setYtWatchMeta((prev) =>
        prev && prev.videoId === videoId && prev.title && prev.author
          ? prev
          : {
              videoId,
              title: prev?.videoId === videoId && prev.title ? prev.title : cached.title,
              author: prev?.videoId === videoId && prev.author ? prev.author : cached.author,
            }
      );
      return;
    }

    let cancelled = false;
    const fetchOembed = async () => {
      try {
        const res = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(
            `https://www.youtube.com/watch?v=${videoId}`
          )}&format=json`
        );
        if (!res.ok) return;
        const data = (await res.json()) as { title?: string; author_name?: string };
        const title = typeof data.title === 'string' ? data.title.trim() : '';
        const author =
          typeof data.author_name === 'string' ? data.author_name.trim() : '';
        if (!title && !author) return;
        ytOembedCache.set(videoId, { title, author });
        if (cancelled) return;
        setYtWatchMeta((prev) => ({
          videoId,
          title:
            prev?.videoId === videoId && prev.title
              ? prev.title
              : title,
          author:
            prev?.videoId === videoId && prev.author
              ? prev.author
              : author,
        }));
      } catch {
        // ignore transient oEmbed failures
      }
    };
    void fetchOembed();
    return () => {
      cancelled = true;
    };
  }, [isEmbeddableYouTube, activeVideo?.videoId, browseMode]);

  // Discord Rich Presence (Priority 2): Watching in Video Immersion (?tab=watch)
  useEffect(() => {
    const hasActiveWatch = (!browseMode && Boolean(activeVideo)) || Boolean(localVideoUrl);
    if (!hasActiveWatch) {
      watchVideoKeyRef.current = '';
      wasWatchPlayingRef.current = false;
      clearWatchPresence();
      return;
    }

    const vid = activeVideo?.videoId || '';
    const isRealYt = Boolean(activeVideo && !localVideoUrl && vid && !vid.startsWith('local-'));
    const videoKey = isRealYt ? vid : localVideoName || vid || 'local-video';

    const metaMatches = Boolean(vid && ytWatchMeta?.videoId === vid);
    const searchMatch = vid ? searchResults.find((v) => v.videoId === vid) : undefined;
    const rawActiveTitle = activeVideo?.title?.trim() || '';
    const isGenericActiveTitle =
      !rawActiveTitle || (vid && rawActiveTitle === `YouTube (${vid})`);

    const videoTitle = (
      (metaMatches ? ytWatchMeta?.title : '') ||
      (!isGenericActiveTitle ? rawActiveTitle : '') ||
      localVideoName.trim() ||
      'Video Immersion'
    ).trim();
    const channelName = (
      (metaMatches ? ytWatchMeta?.author : '') ||
      activeVideo?.author?.trim() ||
      searchMatch?.channel?.trim() ||
      ''
    ).trim();
    const coverUrl = isRealYt
      ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`
      : undefined;

    if (
      watchVideoKeyRef.current !== videoKey ||
      (isPlaying && !wasWatchPlayingRef.current)
    ) {
      watchStartTsRef.current =
        Date.now() - Math.max(0, Math.floor(currentTimeRef.current)) * 1000;
    }
    watchVideoKeyRef.current = videoKey;
    wasWatchPlayingRef.current = isPlaying;

    const pushWatch = () => {
      const statusWord = isPlaying ? 'Playing' : 'Paused';
      const timeSuffix =
        videoDurationSec > 0
          ? ` · ${formatTimestamp(currentTimeRef.current)} / ${formatTimestamp(
              videoDurationSec
            )}`
          : '';
      const statusText = channelName
        ? `${channelName} · ${statusWord}${timeSuffix}`
        : `Video Immersion · ${statusWord}${timeSuffix}`;
      const startTimestamp = isPlaying
        ? Date.now() - Math.max(0, Math.floor(currentTimeRef.current)) * 1000
        : undefined;
      if (startTimestamp) {
        watchStartTsRef.current = startTimestamp;
      }
      publishWatchPresence({
        active: true,
        appMode: 'tracker',
        source: 'watch',
        activityType: 3,
        title: videoTitle,
        statusText,
        state: isPlaying ? 'reading' : 'paused',
        largeText: videoTitle,
        smallText: 'Philia Tracker',
        ...(coverUrl ? { coverUrl } : {}),
        ...(startTimestamp ? { startTimestamp } : {}),
      });
    };

    pushWatch();
    if (!isPlaying) return;
    const timerId = window.setInterval(pushWatch, 8000);
    return () => {
      window.clearInterval(timerId);
    };
  }, [
    browseMode,
    activeVideo?.videoId,
    activeVideo?.title,
    activeVideo?.author,
    localVideoUrl,
    localVideoName,
    ytWatchMeta,
    searchResults,
    isPlaying,
    videoDurationSec,
  ]);

  useEffect(() => () => {
    clearWatchPresence();
  }, []);

  // Mount ONE CSP-safe DirectYouTubePlayer (isolated by event.source) into a
  // dedicated host <div>. Single source of truth: ONLY player.getCurrentTime()
  // polled at 180ms while YT_PLAYER_STATE.PLAYING updates the transcript/timer.
  useEffect(() => {
    ytPlayerRef.current = null;
    ytPlayerReadyRef.current = false;
    ytPlayerStateRef.current = YT_PLAYER_STATE.UNSTARTED;
    isPlayingRef.current = false;
    seekingUntilWallRef.current = 0;
    lastCueIdxRef.current = -1;
    currentTimeRef.current = 0;
    setIsPlaying(false);
    setCurrentTimeSec(0);
    setYtPlayerState(YT_PLAYER_STATE.UNSTARTED);
    setDismissedPauseOverlay(false);
    if (transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop = 0;
    }
    if (!isEmbeddableYouTube || !activeVideo?.videoId || browseMode) return;

    const videoId = activeVideo.videoId;
    let cancelled = false;
    let createdPlayer: YTPlayer | null = null;
    let lastCueKey = -999;
    let lastWordKey = -999;
    let lastWholeSec = -999;

    const syncFromPlayerTime = (rawTime: number, force = false) => {
      const t = Math.max(0, rawTime);
      const vid = activeVideoRef.current;
      const nowMs = (t + subtitleOffsetRef.current) * 1000;
      let cueIdx = -1;
      if (vid && vid.cues.length > 0) {
        const cues = vid.cues;
        for (let i = 0; i < cues.length; i += 1) {
          if (nowMs >= cues[i].startMs) cueIdx = i;
          else break;
        }
      }

      let wordIdx = -1;
      if (highlightActiveRef.current && vid && cueIdx >= 0) {
        const curCue = vid.cues[cueIdx];
        const wordNowMs = nowMs + wordHighlightOffsetRef.current;
        const ranges = cueWordRangesMapRef.current.get(curCue.id);
        if (ranges && ranges.length > 0) {
          for (let i = 0; i < ranges.length; i += 1) {
            if (wordNowMs >= ranges[i].startMs && wordNowMs < ranges[i].endMs) {
              wordIdx = i;
              break;
            }
          }
          if (wordIdx === -1 && wordNowMs >= ranges[0].startMs) {
            wordIdx = -2;
          }
        } else {
          const cueDur = Math.max(1, curCue.durationMs || 1000);
          const progress = Math.max(
            0,
            Math.min(1, (wordNowMs - curCue.startMs) / cueDur)
          );
          const tokenBuckets = Math.max(1, Math.min(24, curCue.text.trim().length || 1));
          wordIdx = 10000 + Math.floor(progress * tokenBuckets);
        }
      }

      const wholeSec = Math.floor(t);
      currentTimeRef.current = t;
      if (
        force ||
        cueIdx !== lastCueKey ||
        wordIdx !== lastWordKey ||
        wholeSec !== lastWholeSec
      ) {
        lastCueKey = cueIdx;
        lastWordKey = wordIdx;
        lastWholeSec = wholeSec;
        setCurrentTimeSec(t);
      }

      if (vid && Math.abs(t - lastSavedSecRef.current) >= 8) {
        lastSavedSecRef.current = t;
        updateWatchProgress(vid.videoId, t);
      }
    };

    void loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !ytHostRef.current) return;
      ytHostRef.current.innerHTML = '';
      const mountEl = document.createElement('div');
      mountEl.style.width = '100%';
      mountEl.style.height = '100%';
      ytHostRef.current.appendChild(mountEl);

      createdPlayer = new YT.Player(mountEl, {
        width: '100%',
        height: '100%',
        videoId,
        playerVars: {
          autoplay: 0,
          controls: 1,
          fs: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          start: 0,
          origin:
            typeof window !== 'undefined'
              ? window.location.origin
              : 'https://philiatracker.my.id',
        },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            ytPlayerRef.current = e.target;
            ytPlayerReadyRef.current = true;
            try {
              const dur = e.target.getDuration();
              if (Number.isFinite(dur) && dur > 0) {
                setVideoDurationSec(dur);
              }
              const vd = e.target.getVideoData?.();
              if (vd && (vd.title || vd.author)) {
                setYtWatchMeta((prev) => ({
                  videoId,
                  title: vd.title?.trim() || (prev?.videoId === videoId ? prev.title : ''),
                  author: vd.author?.trim() || (prev?.videoId === videoId ? prev.author : ''),
                }));
              }
              e.target.setPlaybackRate(playbackRateRef.current);
            } catch {
              // ignore
            }
          },
          onStateChange: (e) => {
            if (cancelled) return;
            const prevState = ytPlayerStateRef.current;
            ytPlayerStateRef.current = e.data;
            if (e.data !== prevState) {
              setYtPlayerState(e.data);
            }
            const nowPlaying = e.data === YT_PLAYER_STATE.PLAYING;
            if (nowPlaying) {
              setDismissedPauseOverlay(false);
            }
            isPlayingRef.current = nowPlaying;
            setIsPlaying(nowPlaying);
            try {
              const vd = e.target.getVideoData?.();
              if (vd && (vd.title || vd.author)) {
                setYtWatchMeta((prev) => {
                  const nextTitle =
                    vd.title?.trim() || (prev?.videoId === videoId ? prev.title : '');
                  const nextAuthor =
                    vd.author?.trim() || (prev?.videoId === videoId ? prev.author : '');
                  if (
                    prev &&
                    prev.videoId === videoId &&
                    prev.title === nextTitle &&
                    prev.author === nextAuthor
                  ) {
                    return prev;
                  }
                  return { videoId, title: nextTitle, author: nextAuthor };
                });
              }
            } catch {
              // ignore
            }

            if (nowPlaying || e.data === YT_PLAYER_STATE.PAUSED) {
              try {
                const t = e.target.getCurrentTime();
                if (typeof t === 'number' && Number.isFinite(t) && t >= 0) {
                  if (seekingUntilWallRef.current > 0) {
                    if (
                      Math.abs(t - currentTimeRef.current) < 0.4 ||
                      performance.now() >= seekingUntilWallRef.current
                    ) {
                      seekingUntilWallRef.current = 0;
                      syncFromPlayerTime(t, true);
                    }
                  } else {
                    syncFromPlayerTime(t, true);
                  }
                }
              } catch {
                // ignore
              }
            }
          },
        },
      });
      ytPlayerRef.current = createdPlayer;
    });

    // Single 180ms polling loop — advances ONLY while YouTube reports PLAYING.
    const pollId = window.setInterval(() => {
      if (cancelled || (typeof document !== 'undefined' && document.hidden)) {
        return;
      }
      if (!ytPlayerReadyRef.current || !ytPlayerRef.current) return;
      const p = ytPlayerRef.current;
      try {
        const dur = p.getDuration();
        if (Number.isFinite(dur) && dur > 0) {
          setVideoDurationSec((prev) => (Math.abs(prev - dur) > 0.5 ? dur : prev));
        }
        if (ytPlayerStateRef.current !== YT_PLAYER_STATE.PLAYING) return;

        const t = p.getCurrentTime();
        if (typeof t !== 'number' || !Number.isFinite(t) || t < 0) return;
        if (seekingUntilWallRef.current > 0) {
          if (
            Math.abs(t - currentTimeRef.current) < 0.4 ||
            performance.now() >= seekingUntilWallRef.current
          ) {
            seekingUntilWallRef.current = 0;
          } else {
            return;
          }
        }
        syncFromPlayerTime(t, false);
      } catch {
        // ignore transient iframe errors
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      ytPlayerReadyRef.current = false;
      ytPlayerRef.current = null;
      try {
        createdPlayer?.destroy();
      } catch {
        // ignore
      }
      if (ytHostRef.current) ytHostRef.current.innerHTML = '';
    };
  }, [activeVideo?.videoId, isEmbeddableYouTube, browseMode]);

  // Single source of truth: cue index derives directly from player.getCurrentTime().
  const ytLeadMs = 0;
  const activeCueIndex = useMemo(() => {
    if (!activeVideo || activeVideo.cues.length === 0) return -1;
    const nowMs = (currentTimeSec + subtitleOffsetSec) * 1000 + ytLeadMs;
    let found = -1;
    for (let i = 0; i < activeVideo.cues.length; i += 1) {
      if (nowMs >= activeVideo.cues[i].startMs) {
        found = i;
      } else {
        break;
      }
    }
    return found;
  }, [activeVideo, currentTimeSec, subtitleOffsetSec, ytLeadMs]);

  const activeCue =
    activeVideo && activeCueIndex >= 0
      ? activeVideo.cues[activeCueIndex]
      : null;
  activeCueIndexRef.current = activeCueIndex;
  activeCueRefObj.current = activeCue;

  useLayoutEffect(() => {
    if (!prefs.subtitleSingleLine) {
      setSingleLineScale((prev) =>
        Math.abs(prev.x - 1) > 0.005 || Math.abs(prev.y - 1) > 0.005
          ? { x: 1, y: 1 }
          : prev
      );
      return;
    }
    const stageEl = playerStageRef.current;
    const lineEl = overlayJpLineRef.current;
    if (!stageEl || !lineEl) return;
    const stageW = isRotatedLandscapeActive
      ? viewportDims.h
      : stageEl.clientWidth || viewportDims.w;
    const availableW = Math.max(160, stageW * 0.94 - 32);
    const naturalW = lineEl.scrollWidth;
    if (naturalW <= 0 || naturalW <= availableW) {
      setSingleLineScale((prev) =>
        Math.abs(prev.x - 1) > 0.005 || Math.abs(prev.y - 1) > 0.005
          ? { x: 1, y: 1 }
          : prev
      );
      return;
    }
    const ratio = availableW / naturalW;
    const nextX = Math.max(0.35, Math.min(1, ratio));
    const nextY = ratio >= 0.68 ? 1 : Math.max(0.62, Math.min(1, ratio / 0.68));
    setSingleLineScale((prev) =>
      Math.abs(prev.x - nextX) > 0.005 || Math.abs(prev.y - nextY) > 0.005
        ? { x: nextX, y: nextY }
        : prev
    );
  }, [
    prefs.subtitleSingleLine,
    activeCue?.id,
    activeCue?.text,
    prefs.subtitleFontSize,
    prefs.subtitleLetterSpacing,
    prefs.subtitleFont,
    prefs.showFurigana,
    isAnyFullscreen,
    isRotatedLandscapeActive,
    viewportDims.w,
    viewportDims.h,
  ]);

  useEffect(() => {
    if (!activeVideo || !isPlaying) return;
    const now = Date.now();
    if (
      lastCueIdxRef.current >= 0 &&
      activeCueIndex !== lastCueIdxRef.current
    ) {
      const prevCue = activeVideo.cues[lastCueIdxRef.current];
      const movedForward = activeCueIndex > lastCueIdxRef.current;
      if (prefs.repeatForever && prevCue && movedForward) {
        if (now > pauseCooldownRef.current) {
          pauseCooldownRef.current = now + 700;
          seekToSeconds(prevCue.startMs / 1000, true);
        }
        return;
      }
      if (prefs.pausePerSentence && movedForward) {
        // Ignore rapid iframe jitter right after resuming or pausing.
        if (now > pauseCooldownRef.current) {
          pauseCooldownRef.current = now + 900;
          lastCueIdxRef.current = activeCueIndex;
          pausePlayback();
        }
        return;
      }
    }
    lastCueIdxRef.current = activeCueIndex;
  }, [
    activeCueIndex,
    activeVideo,
    isPlaying,
    prefs.pausePerSentence,
    prefs.repeatForever,
    pausePlayback,
    seekToSeconds,
  ]);

  // Scroll ONLY the transcript panel (never scroll the main page / hide video).
  // Runs in rAF so layout settles after cue switch / content-visibility changes.
  useEffect(() => {
    if (!prefs.autoScroll || sideTab !== 'transcript') return;
    if (activeCueIndex < 0) return;
    const raf = window.requestAnimationFrame(() => {
      const container = transcriptScrollRef.current;
      const el = activeCueRef.current;
      if (!container || !el) return;
      if (activeCueIndex === 0 && container.scrollTop === 0) return;
      if (container.scrollHeight <= container.clientHeight + 4) return;
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const delta =
        elRect.top -
        containerRect.top -
        container.clientHeight / 2 +
        elRect.height / 2;
      if (Math.abs(delta) < 6) return;
      const targetTop = Math.max(0, container.scrollTop + delta);
      container.scrollTo({
        top: targetTop,
        behavior: Math.abs(delta) > container.clientHeight * 1.5 ? 'auto' : 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeCueIndex, prefs.autoScroll, sideTab]);

  // Keyboard shortcuts — read live values via refs so we attach ONCE instead
  // of tearing down & re-attaching the listener 10x/sec during playback.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
        if (activeVideoRef.current || localVideoUrl) {
          e.preventDefault();
          void togglePhiliaFullscreen();
        }
        return;
      }
      const vid = activeVideoRef.current;
      if (!vid) return;
      if (e.key === ' ') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key.toLowerCase() === 'j') {
        seekToSeconds(currentTimeRef.current - 3, isPlayingRef.current);
      } else if (e.key.toLowerCase() === 'r' && activeCueRefObj.current) {
        seekToSeconds(activeCueRefObj.current.startMs / 1000, true);
      } else if (e.key === 'ArrowLeft' && vid.cues.length > 0) {
        const prev = Math.max(0, activeCueIndexRef.current - 1);
        seekToSeconds(vid.cues[prev].startMs / 1000, isPlayingRef.current);
      } else if (e.key === 'ArrowRight' && vid.cues.length > 0) {
        const next = Math.min(vid.cues.length - 1, activeCueIndexRef.current + 1);
        seekToSeconds(vid.cues[next].startMs / 1000, isPlayingRef.current);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlayPause, seekToSeconds, togglePhiliaFullscreen, localVideoUrl]);

  // Lookahead-prefetch active cue + next 8 cues immediately on playback/seek
  // (NEVER blocked by background batchTranslating so jumping ahead shows Sub Indo right away).
  useEffect(() => {
    if (!prefs.showTranslation || !activeVideo || activeCueIndex < 0) return;
    const targetVideoId = activeVideo.videoId;
    const srcLang = activeVideo.languageCode || prefs.lang;
    const windowCues = activeVideo.cues.slice(
      activeCueIndex,
      Math.min(activeVideo.cues.length, activeCueIndex + 8)
    );
    const needed = windowCues.filter(
      (c) =>
        !c.translation &&
        c.text.trim() &&
        !inflightCueTransRef.current.has(`${targetVideoId}:${c.id}`)
    );
    if (needed.length === 0) return;

    // Apply any already-cached translations synchronously first.
    const cachedHits = new Map<string, string>();
    const toFetch: TranscriptCue[] = [];
    for (const c of needed) {
      const hit = getCachedIndonesianTranslation(c.text, srcLang);
      if (hit) cachedHits.set(c.id, hit);
      else toFetch.push(c);
    }
    if (cachedHits.size > 0) {
      setActiveVideo((prev) => {
        if (!prev || prev.videoId !== targetVideoId) return prev;
        return {
          ...prev,
          cues: prev.cues.map((c) =>
            cachedHits.has(c.id) && !c.translation
              ? { ...c, translation: cachedHits.get(c.id) }
              : c
          ),
        };
      });
    }
    if (toFetch.length === 0) return;

    for (const c of toFetch) {
      inflightCueTransRef.current.add(`${targetVideoId}:${c.id}`);
    }
    // Keep applying results even if activeCueIndex advances while fetching;
    // only ignore if the user switched to a different video.
    void translateBatchToIndonesian(
      toFetch.map((c) => c.text),
      srcLang
    )
      .then((translated) => {
        if (activeVideoIdRef.current !== targetVideoId) return;
        const map = new Map<string, string>();
        toFetch.forEach((c, idx) => {
          if (translated[idx]) map.set(c.id, translated[idx]!);
        });
        if (map.size === 0) return;
        setActiveVideo((prev) => {
          if (!prev || prev.videoId !== targetVideoId) return prev;
          return {
            ...prev,
            cues: prev.cues.map((c) =>
              map.has(c.id) && !c.translation
                ? { ...c, translation: map.get(c.id) }
                : c
            ),
          };
        });
      })
      .finally(() => {
        for (const c of toFetch) {
          inflightCueTransRef.current.delete(`${targetVideoId}:${c.id}`);
        }
      });
  }, [
    prefs.showTranslation,
    prefs.lang,
    activeVideo?.videoId,
    activeVideo?.languageCode,
    activeCueIndex,
  ]);

  // Batch translate entire transcript to Indonesian — prioritizes the active
  // playback window FIRST with zero delay, then runs remaining chunks with
  // concurrency=3 so Sub Indo fills almost instantly without blocking playback.
  const handleBatchTranslateAll = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!activeVideo || activeVideo.cues.length === 0 || batchTranslating) {
        return;
      }
      const targetVideoId = activeVideo.videoId;
      const srcLang = activeVideo.languageCode || prefs.lang;
      const allCues = activeVideo.cues;
      const anchor = Math.max(
        0,
        Math.min(allCues.length - 1, activeCueIndexRef.current >= 0 ? activeCueIndexRef.current : 0)
      );

      // Build missing index list ordered: [anchor .. end], then [anchor-1 .. 0] (closest first)
      const orderedMissing: TranscriptCue[] = [];
      for (let i = anchor; i < allCues.length; i += 1) {
        if (!allCues[i].translation && allCues[i].text.trim()) {
          orderedMissing.push(allCues[i]);
        }
      }
      for (let i = anchor - 1; i >= 0; i -= 1) {
        if (!allCues[i].translation && allCues[i].text.trim()) {
          orderedMissing.push(allCues[i]);
        }
      }
      if (orderedMissing.length === 0) {
        if (!opts?.silent) toast.success('Sub ID sudah lengkap');
        return;
      }

      setBatchTranslating(true);
      setTranslatePct(0);
      const updatedMap = new Map<string, string>();
      const chunkSize = 25;
      const chunks: TranscriptCue[][] = [];
      for (let i = 0; i < orderedMissing.length; i += chunkSize) {
        chunks.push(orderedMissing.slice(i, i + chunkSize));
      }

      const flushMap = (completed: number) => {
        setTranslatePct(
          Math.min(100, Math.round((completed / orderedMissing.length) * 100))
        );
        if (updatedMap.size === 0) return;
        setActiveVideo((prev) => {
          if (!prev || prev.videoId !== targetVideoId) return prev;
          return {
            ...prev,
            cues: prev.cues.map((c) =>
              !c.translation && updatedMap.has(c.id)
                ? { ...c, translation: updatedMap.get(c.id) }
                : c
            ),
          };
        });
      };

      const runChunk = async (chunk: TranscriptCue[]) => {
        if (activeVideoIdRef.current !== targetVideoId) return;
        const translated = await translateBatchToIndonesian(
          chunk.map((c) => c.text),
          srcLang
        );
        if (activeVideoIdRef.current !== targetVideoId) return;
        chunk.forEach((c, idx) => {
          if (translated[idx]) updatedMap.set(c.id, translated[idx]!);
        });
      };

      try {
        // Wave 0: translate active playback window immediately (0ms delay).
        let completed = 0;
        const firstChunk = chunks.shift();
        if (firstChunk) {
          await runChunk(firstChunk);
          completed += firstChunk.length;
          flushMap(completed);
        }

        // Remaining chunks: run sequentially with a gentle 120ms breather so
        // free translation endpoints never trigger HTTP 429 rate limits.
        for (let i = 0; i < chunks.length; i += 1) {
          if (activeVideoIdRef.current !== targetVideoId) return;
          const ch = chunks[i];
          await runChunk(ch);
          if (activeVideoIdRef.current !== targetVideoId) return;
          completed += ch.length;
          flushMap(completed);
          if (i + 1 < chunks.length) {
            await new Promise((r) => window.setTimeout(r, 120));
          }
        }

        // Persist history ONCE after translation finishes (never inside React state updater).
        const curVid = activeVideoRef.current;
        if (
          curVid &&
          curVid.videoId === targetVideoId &&
          !targetVideoId.startsWith('local-') &&
          updatedMap.size > 0
        ) {
          const mergedVid = {
            ...curVid,
            cues: curVid.cues.map((c) =>
              updatedMap.has(c.id)
                ? { ...c, translation: updatedMap.get(c.id) }
                : c
            ),
          };
          setHistory(upsertWatchHistoryItem(mergedVid));
        }
        if (!opts?.silent && updatedMap.size > 0) {
          toast.success(`Sub ID ditambahkan · ${updatedMap.size} baris`);
        }
      } catch {
        if (!opts?.silent) toast.error('Sebagian terjemahan gagal dimuat');
      } finally {
        setBatchTranslating(false);
      }
    },
    [activeVideo, batchTranslating, prefs.lang]
  );

  // Automatically load Indonesian translations right alongside the Japanese
  // transcript whenever a video opens with missing Sub Indo cues.
  useEffect(() => {
    if (!prefs.showTranslation || !activeVideo || activeVideo.cues.length === 0) {
      return;
    }
    const jobKey = `${activeVideo.videoId}:${activeVideo.cues.length}`;
    if (autoTransKeyRef.current === jobKey) return;
    const hasMissing = activeVideo.cues.some((c) => !c.translation);
    if (!hasMissing) {
      autoTransKeyRef.current = jobKey;
      return;
    }
    autoTransKeyRef.current = jobKey;
    void handleBatchTranslateAll({ silent: true });
  }, [activeVideo, prefs.showTranslation, handleBatchTranslateAll]);

  // Stable structural key for the current video's cues — ignores translation-only
  // updates so opening a 1,000+ cue video NEVER re-tokenizes 50 times in a row!
  const cueStructureKey = useMemo(() => {
    if (!activeVideo || activeVideo.cues.length === 0) return '';
    const first = activeVideo.cues[0];
    const last = activeVideo.cues[activeVideo.cues.length - 1];
    const wordsCount = activeVideo.cues.reduce(
      (n, c) => n + (Array.isArray(c.words) ? c.words.length : 0),
      0
    );
    return `${activeVideo.videoId}:${activeVideo.cues.length}:${wordsCount}:${first.startMs}:${last.startMs}:${first.text.slice(0, 12)}:${last.text.slice(0, 12)}`;
  }, [activeVideo?.videoId, activeVideo?.cues]);

  // Tokenize cues once per video structure (skipping pure-English lines completely).
  const tokenizedCues = useMemo(() => {
    const map = new Map<string, JapaneseToken[]>();
    const vid = activeVideoRef.current;
    if (!cueStructureKey || !vid) return map;
    for (const cue of vid.cues) {
      if (!JP_SCRIPT_RE.test(cue.text)) {
        map.set(cue.id, []);
        continue;
      }
      map.set(cue.id, tokenizeJapaneseText(cue.text));
    }
    return map;
  }, [cueStructureKey]);

  // Pre-compute whitespace-agnostic word timing char ranges once per video structure
  // and clamp/monotonicize word boundaries so YouTube ASR json3 tracks never
  // stretch words past the next cue or jump backwards.
  const cueWordRangesMap = useMemo(() => {
    const map = new Map<
      string,
      Array<{ startChar: number; endChar: number; startMs: number; endMs: number }>
    >();
    const vid = activeVideoRef.current;
    if (!cueStructureKey || !vid) return map;
    const cues = vid.cues;
    for (let ci = 0; ci < cues.length; ci += 1) {
      const cue = cues[ci];
      if (!cue.words || cue.words.length === 0) continue;
      // Reject corrupt word arrays where every word shares the exact same startMs.
      if (cue.words.length > 1) {
        const distinctStarts = new Set<number>();
        for (const w of cue.words) distinctStarts.add(Math.round(Number(w.startMs || 0)));
        if (distinctStarts.size <= 1) continue;
      }
      const nextCueStart =
        ci < cues.length - 1 ? cues[ci + 1].startMs : cue.startMs + cue.durationMs;
      const maxCueEnd = Math.max(
        cue.startMs + 400,
        nextCueStart > cue.startMs
          ? Math.min(cue.startMs + cue.durationMs + 200, nextCueStart)
          : cue.startMs + cue.durationMs
      );
      const cueHasJp = JP_SCRIPT_RE.test(cue.text);
      // Expand multi-word Latin/English segments (e.g. ">> I am" -> "I", "am")
      // so individual words highlight accurately instead of whole phrases.
      const expandedWords: Array<{ text: string; startMs: number; endMs: number }> = [];
      for (const rawW of cue.words) {
        const rawText = String(rawW.text || '')
          .replace(/^(?:>>|»)\s*/g, '')
          .trim();
        if (!rawText) continue;
        const ws = Number(rawW.startMs || cue.startMs);
        const we = Math.max(ws + 60, Number(rawW.endMs || ws + 120));
        if (!cueHasJp && /\s+/.test(rawText)) {
          const parts = rawText.split(/\s+/).filter(Boolean);
          const weights = parts.map((p) => Math.max(1, p.replace(/[^A-Za-z0-9]/g, '').length));
          const totalW = weights.reduce((a, b) => a + b, 0);
          let curMs = ws;
          for (let pi = 0; pi < parts.length; pi += 1) {
            const share = totalW > 0 ? ((we - ws) * weights[pi]) / totalW : (we - ws) / parts.length;
            const nextMs = pi === parts.length - 1 ? we : Math.round(curMs + share);
            expandedWords.push({
              text: parts[pi],
              startMs: Math.round(curMs),
              endMs: Math.max(Math.round(curMs) + 40, nextMs),
            });
            curMs = nextMs;
          }
        } else {
          expandedWords.push({ text: rawText, startMs: ws, endMs: we });
        }
      }
      if (expandedWords.length === 0) continue;

      let compactText = '';
      const compactToOrig: number[] = [];
      for (let i = 0; i < cue.text.length; i += 1) {
        if (!/\s/.test(cue.text[i])) {
          compactText += cue.text[i];
          compactToOrig.push(i);
        }
      }
      let compactCursor = 0;
      let prevValidStart = cue.startMs;
      const rawMatched: Array<{
        startChar: number;
        endChar: number;
        rawStart: number;
        rawEnd: number;
        isReset: boolean;
      }> = [];
      for (const w of expandedWords) {
        const cleanW = w.text.replace(/\s+/g, '');
        if (!cleanW) continue;
        const idx = compactText.indexOf(cleanW, compactCursor);
        // Guard against leaked next-cue chars matching far ahead in the sentence.
        if (idx >= 0 && idx - compactCursor <= 6) {
          const isReset =
            rawMatched.length > 0 && w.startMs < prevValidStart - 30;
          const clampedStart = Math.max(
            cue.startMs,
            Math.min(maxCueEnd - 40, w.startMs)
          );
          const clampedEnd = Math.max(
            clampedStart + 60,
            Math.min(maxCueEnd, w.endMs)
          );
          if (!isReset && clampedStart > prevValidStart) {
            prevValidStart = clampedStart;
          }
          rawMatched.push({
            startChar: compactToOrig[idx],
            endChar: compactToOrig[idx + cleanW.length - 1] + 1,
            rawStart: clampedStart,
            rawEnd: clampedEnd,
            isReset,
          });
          compactCursor = idx + cleanW.length;
        }
      }
      // Step 0: Fill missing leading fragment (found in 8 cached JP videos such as
      // 9sgdQO087vo & IkLJGoOboeQ where YouTube/AI leaked char 0 into the previous cue).
      if (rawMatched.length > 0 && rawMatched[0].startChar > 0) {
        const firstValidStart = Math.max(cue.startMs + 60, rawMatched[0].rawStart);
        rawMatched.unshift({
          startChar: 0,
          endChar: rawMatched[0].startChar,
          rawStart: cue.startMs,
          rawEnd: firstValidStart,
          isReset: false,
        });
      }
      // Step 1: Repair mid-sentence YouTube json3 tOffsetMs resets (83 cached videos)
      // by linearly interpolating reset words between their surrounding valid anchors.
      const repaired: Array<{
        startChar: number;
        endChar: number;
        startMs: number;
        endMs: number;
      }> = [];
      for (let i = 0; i < rawMatched.length; i += 1) {
        const cur = rawMatched[i];
        if (cur.isReset && repaired.length > 0) {
          const anchorStart = repaired[repaired.length - 1].startMs;
          let nextValidIdx = i + 1;
          while (
            nextValidIdx < rawMatched.length &&
            (rawMatched[nextValidIdx].isReset ||
              rawMatched[nextValidIdx].rawStart <= anchorStart)
          ) {
            nextValidIdx += 1;
          }
          const anchorEnd =
            nextValidIdx < rawMatched.length
              ? rawMatched[nextValidIdx].rawStart
              : maxCueEnd;
          const steps = nextValidIdx - i + 1;
          const interpStart = Math.round(
            anchorStart + ((anchorEnd - anchorStart) / steps)
          );
          repaired.push({
            startChar: cur.startChar,
            endChar: cur.endChar,
            startMs: Math.max(anchorStart, Math.min(maxCueEnd - 40, interpStart)),
            endMs: cur.rawEnd,
          });
        } else {
          repaired.push({
            startChar: cur.startChar,
            endChar: cur.endChar,
            startMs: cur.rawStart,
            endMs: cur.rawEnd,
          });
        }
      }
      // Step 2: Strictly monotonic, non-overlapping windows. Distribute tied
      // timestamps evenly up to the next valid anchor instead of cascading +60ms.
      for (let i = 0; i < repaired.length - 1; ) {
        if (repaired[i + 1].startMs <= repaired[i].startMs) {
          const tieStart = repaired[i].startMs;
          let j = i + 1;
          while (j < repaired.length && repaired[j].startMs <= tieStart) {
            j += 1;
          }
          const tieEnd =
            j < repaired.length
              ? Math.max(tieStart + (j - i) * 40, repaired[j].startMs)
              : maxCueEnd;
          const stepMs = Math.max(40, (tieEnd - tieStart) / (j - i));
          for (let k = i; k < j; k += 1) {
            const s = Math.min(maxCueEnd - 40, Math.round(tieStart + (k - i) * stepMs));
            const e = Math.min(
              maxCueEnd,
              Math.max(s + 40, Math.round(tieStart + (k - i + 1) * stepMs))
            );
            repaired[k].startMs = s;
            repaired[k].endMs = e;
          }
          i = j;
          continue;
        }
        repaired[i].endMs = Math.min(repaired[i].endMs, repaired[i + 1].startMs);
        if (repaired[i].endMs < repaired[i].startMs + 40) {
          repaired[i].endMs = Math.min(maxCueEnd, repaired[i].startMs + 60);
        }
        i += 1;
      }
      // Step 3: Merge only near-zero (< 45ms) glitches capped at <= 280ms so fast
      // Japanese words/particles highlight individually instead of 750ms blobs.
      // Also cap overlong holds (e.g. rolling-caption last word lasting 3-6s) so
      // silence clears the highlight cleanly instead of sticking on one word.
      const ranges: Array<{
        startChar: number;
        endChar: number;
        startMs: number;
        endMs: number;
      }> = [];
      for (let i = 0; i < repaired.length; i += 1) {
        const cur = repaired[i];
        const prev = ranges.length > 0 ? ranges[ranges.length - 1] : null;
        const curDur = cur.endMs - cur.startMs;
        if (
          prev &&
          (prev.endMs - prev.startMs < 45 || curDur < 45) &&
          cur.endMs - prev.startMs <= 280
        ) {
          prev.endChar = Math.max(prev.endChar, cur.endChar);
          prev.endMs = Math.max(prev.endMs, cur.endMs);
        } else {
          ranges.push({ ...cur });
        }
      }
      for (let i = 0; i < ranges.length; i += 1) {
        const r = ranges[i];
        const dur = r.endMs - r.startMs;
        if (dur > 2200) {
          const charLen = Math.max(1, r.endChar - r.startChar);
          const maxHold = cueHasJp
            ? Math.min(2200, Math.max(950, charLen * 280))
            : Math.min(2000, Math.max(850, charLen * 170));
          r.endMs = Math.min(r.endMs, r.startMs + maxHold);
        }
      }
      if (ranges.length > 0) map.set(cue.id, ranges);
    }
    return map;
  }, [cueStructureKey]);
  cueWordRangesMapRef.current = cueWordRangesMap;

  const vocabStats = useMemo(() => {
    const seen = new Set<string>();
    let known = 0;
    let learning = 0;
    for (const toks of tokenizedCues.values()) {
      for (const tok of toks) {
        if (!tok.isWord || tok.pos === 'particle' || tok.pos === 'other') {
          continue;
        }
        const key = tok.lemma || tok.surface;
        if (seen.has(key)) continue;
        seen.add(key);
        const st = vocabMap[key]?.status;
        if (st === 'known') known += 1;
        else if (st === 'learning' || st === 'due') learning += 1;
      }
    }
    const total = seen.size;
    const knownPct = total > 0 ? Math.round((known / total) * 100) : 0;
    const learningPct = total > 0 ? Math.round((learning / total) * 100) : 0;
    return {
      total,
      knownPct,
      learningPct,
      newPct: Math.max(0, 100 - knownPct - learningPct),
    };
  }, [tokenizedCues, vocabMap]);

  const filteredCues = useMemo(() => {
    if (!activeVideo) return [];
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return activeVideo.cues;
    return activeVideo.cues.filter(
      (c) =>
        c.text.toLowerCase().includes(q) ||
        (c.translation || '').toLowerCase().includes(q)
    );
  }, [activeVideo, transcriptQuery]);

  const resolveMissingFuriganaWithAi = useCallback(
    async (
      items: Array<{ surface: string; sentence: string }>,
      opts?: { manual?: boolean }
    ): Promise<number> => {
      if (items.length === 0) return 0;
      const isManual = Boolean(opts?.manual);
      if (!isManual) {
        if (aiFuriganaInFlightRef.current) return 0;
        if (Date.now() - lastAiFuriganaAtRef.current < 6500) return 0;
      }
      const uniqueMap = new Map<string, string>();
      const limit = isManual ? 30 : 25;
      for (const it of items) {
        const s = (it.surface || '').trim();
        if (!s || !hasKanji(s) || uniqueMap.has(s)) continue;
        uniqueMap.set(s, (it.sentence || '').trim().slice(0, 80));
        if (uniqueMap.size >= limit) break;
      }
      if (uniqueMap.size === 0) return 0;

      aiFuriganaInFlightRef.current = true;
      lastAiFuriganaAtRef.current = Date.now();
      if (isManual) setAiFuriganaBusy(true);
      try {
        let token = await getFreshPhiliaAccessToken(false);
        if (!token) {
          if (isManual) {
            toast.error('Login akun Philia dulu untuk melengkapi furigana AI.');
          }
          return 0;
        }
        const listText = Array.from(uniqueMap.entries())
          .map(([surface, sentence]) =>
            sentence ? `${surface} | ${sentence}` : surface
          )
          .join('\n');

        const sendReq = (tok: string) =>
          fetch(READER_AI_RELAY_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${tok}`,
            },
            body: JSON.stringify({
              model: 'deepseek-v4.1-flash',
              reasoning_effort: 'none',
              stream: false,
              temperature: 0,
              max_tokens: 600,
              messages: [
                {
                  role: 'system',
                  content:
                    'Kembalikan HANYA objek JSON valid yang memetakan setiap kata kanji Jepang persis ke bacaan hiragana sesuai konteks kalimatnya. Contoh: {"一言":"ひとこと","やる気":"やるき"}. Jangan tambah teks penjelasan atau markdown.',
                },
                { role: 'user', content: listText },
              ],
            }),
          });

        let res = await sendReq(token);
        if (res.status === 401) {
          const refreshed = await getFreshPhiliaAccessToken(true);
          if (refreshed) {
            token = refreshed;
            res = await sendReq(refreshed);
          }
        }
        if (!res.ok) return 0;
        const json = (await res.json()) as {
          choices?: Array<{
            message?: { content?: string; reasoning_content?: string };
          }>;
        };
        const rawText = (
          json?.choices?.[0]?.message?.content ||
          json?.choices?.[0]?.message?.reasoning_content ||
          ''
        )
          .replace(/```(?:json)?/gi, '')
          .replace(/```/g, '')
          .trim();
        const objMatch = rawText.match(/\{[\s\S]*\}/);
        if (!objMatch) return 0;
        const parsed = JSON.parse(objMatch[0]) as Record<string, unknown>;
        const additions: Record<string, string> = {};
        for (const [surface] of uniqueMap.entries()) {
          const val = parsed[surface];
          if (typeof val !== 'string') continue;
          const hira = katakanaToHiragana(val).trim();
          if (hira && hira !== surface && PURE_FURIGANA_RE.test(hira)) {
            additions[surface] = hira;
          }
        }
        const count = Object.keys(additions).length;
        if (count > 0) {
          setDictReadingMap((prev) => {
            const next = { ...prev, ...additions };
            saveAiFuriganaCache(next);
            return next;
          });
        }
        return count;
      } catch {
        return 0;
      } finally {
        aiFuriganaInFlightRef.current = false;
        if (isManual) setAiFuriganaBusy(false);
      }
    },
    []
  );

  const handleFillFuriganaWithAi = useCallback(async () => {
    const vid = activeVideoRef.current;
    if (!vid || vid.cues.length === 0) {
      toast('Belum ada subtitle aktif.');
      return;
    }
    const anchor = activeCueIndex >= 0 ? activeCueIndex : 0;
    const start = Math.max(0, anchor - 4);
    const end = Math.min(vid.cues.length, anchor + 24);
    const missing: Array<{ surface: string; sentence: string }> = [];
    const seen = new Set<string>();
    for (let i = start; i < end; i += 1) {
      const cue = vid.cues[i];
      const toks = tokenizedCues.get(cue.id) ?? [];
      for (const tok of toks) {
        if (!tok.isWord || !hasKanji(tok.surface)) continue;
        if (tok.reading !== tok.surface) continue;
        if (dictReadingMap[tok.surface]) continue;
        if (seen.has(tok.surface)) continue;
        seen.add(tok.surface);
        aiFuriganaAttemptedRef.current.delete(tok.surface);
        missing.push({ surface: tok.surface, sentence: cue.text });
      }
    }
    if (missing.length === 0) {
      toast.success('Semua kanji di sekitar baris ini sudah punya furigana.');
      return;
    }
    const added = await resolveMissingFuriganaWithAi(missing, { manual: true });
    if (added > 0) {
      toast.success(`${added} furigana kanji dilengkapi AI.`);
    } else {
      toast('Belum ada furigana baru yang bisa ditambahkan.');
    }
  }, [activeCueIndex, tokenizedCues, dictReadingMap, resolveMissingFuriganaWithAi]);

  // Resolve missing kanji readings from installed Jitendex JP-ID dictionary first,
  // then automatically fall back to AI for any kanji still missing a reading.
  useEffect(() => {
    const vid = activeVideoRef.current;
    if (
      !prefs.showFurigana ||
      !cueStructureKey ||
      !vid ||
      vid.cues.length === 0
    ) {
      return;
    }
    const targetVideoId = vid.videoId;
    const anchor = activeCueIndex >= 0 ? activeCueIndex : 0;
    const start = Math.max(0, anchor - 2);
    const end = Math.min(vid.cues.length, anchor + 14);
    const pending = new Map<string, string>();
    const contextBySurface = new Map<string, string>();
    const immediateMissingAi: Array<{ surface: string; sentence: string }> = [];

    for (let i = start; i < end; i += 1) {
      const cue = vid.cues[i];
      const toks = tokenizedCues.get(cue.id) ?? [];
      for (let j = 0; j < toks.length; j += 1) {
        const tok = toks[j];
        if (!tok.isWord || !hasKanji(tok.surface)) continue;
        if (tok.reading !== tok.surface) continue;
        if (dictReadingMap[tok.surface]) continue;
        if (!contextBySurface.has(tok.surface)) {
          contextBySurface.set(tok.surface, cue.text);
        }

        if (isJitendexReady && !dictReadingAttemptedRef.current.has(tok.surface)) {
          if (!pending.has(tok.surface)) {
            let combinedTail = '';
            for (let k = j + 1; k < Math.min(toks.length, j + 4); k += 1) {
              const nt = toks[k];
              if (!PURE_HIRA_RE.test(nt.surface)) break;
              if (k === j + 1 && SINGLE_PARTICLE_RE.test(nt.surface)) break;
              combinedTail += nt.surface;
              if (combinedTail.length >= 6) break;
            }
            pending.set(tok.surface, combinedTail);
          }
          if (pending.size >= 12) break;
        } else if (
          (!isJitendexReady || dictReadingAttemptedRef.current.has(tok.surface)) &&
          !aiFuriganaAttemptedRef.current.has(tok.surface)
        ) {
          aiFuriganaAttemptedRef.current.add(tok.surface);
          immediateMissingAi.push({ surface: tok.surface, sentence: cue.text });
        }
      }
      if (pending.size >= 12) break;
    }

    if (pending.size === 0) {
      if (immediateMissingAi.length > 0) {
        void resolveMissingFuriganaWithAi(immediateMissingAi);
      }
      return;
    }
    for (const s of pending.keys()) dictReadingAttemptedRef.current.add(s);

    void (async () => {
      const found: Record<string, string> = {};
      const unresolvedForAi: Array<{ surface: string; sentence: string }> = [
        ...immediateMissingAi,
      ];
      const entries = Array.from(pending.entries());
      for (let idx = 0; idx < entries.length; idx += 1) {
        if (activeVideoIdRef.current !== targetVideoId) return;
        const [surface, nextHira] = entries[idx];
        try {
          let resolved: string | null = null;
          if (nextHira && !/[\u3040-\u309F\u30A0-\u30FF]/.test(surface)) {
            const combined = surface + nextHira;
            const stemRes = await lookupWordInDictionaries(combined, {
              maxResults: 3,
              exactOnly: true,
              skipMeta: true,
            });
            for (const entry of stemRes.entries) {
              if (!entry?.expression || !entry.reading) continue;
              if (entry.expression === surface || entry.expression === combined) continue;
              const derivedCombined = deriveSurfaceReading(
                combined,
                entry.expression,
                entry.reading
              );
              if (
                derivedCombined &&
                derivedCombined.endsWith(nextHira) &&
                derivedCombined.length > nextHira.length
              ) {
                resolved = derivedCombined.slice(
                  0,
                  derivedCombined.length - nextHira.length
                );
                break;
              }
            }
          }

          if (!resolved) {
            const res = await lookupWordInDictionaries(surface, {
              maxResults: 3,
              exactOnly: true,
              skipMeta: true,
            });
            for (const entry of res.entries) {
              if (!entry?.expression || !entry.reading) continue;
              if (entry.expression === surface) {
                const hira = katakanaToHiragana(entry.reading).trim();
                if (hira && hira !== surface) {
                  resolved = hira;
                  break;
                }
              }
            }
            if (!resolved) {
              for (const entry of res.entries) {
                if (!entry?.expression || !entry.reading) continue;
                const derived = deriveSurfaceReading(
                  surface,
                  entry.expression,
                  entry.reading
                );
                if (derived) {
                  resolved = derived;
                  break;
                }
              }
            }
          }

          if (
            !resolved &&
            (surface.startsWith('ご') || surface.startsWith('お')) &&
            surface.length >= 2 &&
            hasKanji(surface.slice(1))
          ) {
            const base = surface.slice(1);
            const baseRes = await lookupWordInDictionaries(base, {
              maxResults: 2,
              exactOnly: true,
              skipMeta: true,
            });
            for (const entry of baseRes.entries) {
              if (entry?.expression === base && entry.reading) {
                const hira = katakanaToHiragana(entry.reading).trim();
                if (hira && hira !== base) {
                  resolved = `${surface[0]}${hira}`;
                  break;
                }
              }
            }
          }
          if (resolved) {
            found[surface] = resolved;
          } else if (!aiFuriganaAttemptedRef.current.has(surface)) {
            aiFuriganaAttemptedRef.current.add(surface);
            unresolvedForAi.push({
              surface,
              sentence: contextBySurface.get(surface) || '',
            });
          }
        } catch {
          // ignore single-word lookup failure
        }
        if (idx < entries.length - 1) {
          await new Promise((r) => window.setTimeout(r, 16));
        }
      }
      if (activeVideoIdRef.current !== targetVideoId) return;
      if (Object.keys(found).length > 0) {
        setDictReadingMap((prev) => ({ ...prev, ...found }));
      }
      if (unresolvedForAi.length > 0) {
        void resolveMissingFuriganaWithAi(unresolvedForAi);
      }
    })();
  }, [
    cueStructureKey,
    activeCueIndex,
    tokenizedCues,
    prefs.showFurigana,
    isJitendexReady,
    dictReadingMap,
    resolveMissingFuriganaWithAi,
  ]);

  const handleLoadYouTube = useCallback(
    async (raw?: string, overrideLang?: string) => {
      const input = (raw ?? urlInput).trim();
      const videoId = extractYouTubeVideoId(input);
      if (!videoId) {
        toast.error('URL atau ID YouTube tidak valid.');
        return;
      }
      if (localVideoUrl) {
        URL.revokeObjectURL(localVideoUrl);
        setLocalVideoUrl(null);
        setLocalVideoName('');
      }
      setLoading(true);
      setErrorMsg(null);
      const targetLang = overrideLang || prefs.lang;
      const existing = history.find((v) => v.videoId === videoId);
      const baseVideo: SavedWatchVideo = existing ?? {
        videoId,
        title: `YouTube (${videoId})`,
        thumbnailUrl: getYouTubeThumbnailUrl(videoId),
        durationSec: 0,
        lastPositionSec: 0,
        languageCode: targetLang,
        cues: [],
        updatedAt: Date.now(),
      };
      const initSec = 0;
      setActiveVideo(baseVideo);
      setBrowseMode(false);
      setScrollResetNonce((n) => n + 1);
      isPlayingRef.current = false;
      setIsPlaying(false);
      setVideoDurationSec(baseVideo.durationSec || 0);
      const savedSync = readVideoSyncOffsets(videoId);
      setSubtitleOffsetSec(savedSync.subOffsetSec);
      setWordHighlightOffsetMs(savedSync.wordOffsetMs);
      setTapSyncMode(false);
      seekingUntilWallRef.current = 0;
      lastCueIdxRef.current = -1;
      currentTimeRef.current = initSec;
      setCurrentTimeSec(initSec);
      lastSavedSecRef.current = initSec;
      if (transcriptScrollRef.current) {
        transcriptScrollRef.current.scrollTop = 0;
      }

      try {
        const res = await fetchYouTubeTranscriptViaCompanion(
          videoId,
          targetLang
        );
        const existingTransByText = new Map<string, string>();
        if (existing?.cues?.length) {
          for (const ec of existing.cues) {
            if (ec.translation && ec.text.trim()) {
              existingTransByText.set(ec.text.replace(/\s+/g, ' ').trim(), ec.translation);
            }
          }
        }
        const trackLang = res.languageCode || targetLang;
        let hydratedCues = res.cues.map((c) => {
          if (c.translation) return c;
          const clean = c.text.replace(/\s+/g, ' ').trim();
          const tr =
            existingTransByText.get(clean) ||
            getCachedIndonesianTranslation(c.text, trackLang);
          return tr ? { ...c, translation: tr } : c;
        });

        // Pre-translate the opening window (around initSec) right before rendering
        // so original subtitles & Sub Indo appear TOGETHER immediately (capped at 550ms
        // so slow connections never stall video opening).
        const resumePos = existing?.lastPositionSec ?? 0;
        if (prefs.showTranslation && hydratedCues.length > 0) {
          const startIdx = 0;
          const openingWindow = hydratedCues
            .slice(startIdx, Math.min(hydratedCues.length, startIdx + 14))
            .filter((c) => !c.translation && c.text.trim());
          if (openingWindow.length > 0) {
            const openResults = await Promise.race([
              translateBatchToIndonesian(
                openingWindow.map((c) => c.text),
                trackLang
              ).catch(() => [] as Array<string | null>),
              new Promise<Array<string | null>>((resolve) =>
                window.setTimeout(() => resolve([]), 550)
              ),
            ]);
            if (openResults.length > 0) {
              const openMap = new Map<string, string>();
              openingWindow.forEach((c, idx) => {
                if (openResults[idx]) openMap.set(c.id, openResults[idx]!);
              });
              if (openMap.size > 0) {
                hydratedCues = hydratedCues.map((c) =>
                  openMap.has(c.id) ? { ...c, translation: openMap.get(c.id) } : c
                );
              }
            }
          }
        }

        const saved: SavedWatchVideo = {
          videoId,
          title: res.title,
          author: res.author,
          thumbnailUrl: getYouTubeThumbnailUrl(videoId),
          durationSec: res.durationSec,
          lastPositionSec: resumePos,
          languageCode: res.languageCode,
          cues: hydratedCues,
          updatedAt: Date.now(),
        };
        aiFuriganaAttemptedRef.current.clear();
        setActiveVideo(saved);
        setTracks(res.availableTracks);
        setHistory(upsertWatchHistoryItem(saved));
        setSideTab('transcript');
        const idCount = hydratedCues.filter((c) => Boolean(c.translation)).length;
        toast.success(
          idCount > 0
            ? `${hydratedCues.length} baris transkrip · Sub ID`
            : `Transkrip dimuat · ${hydratedCues.length} baris`
        );
      } catch (err) {
        const rawMsg =
          err instanceof Error
            ? err.message
            : 'Transkrip otomatis belum tersedia.';
        const isNetworkErr = /failed to fetch|networkerror|load failed|timed out|abort/i.test(
          rawMsg
        );
        setErrorMsg(
          isNetworkErr
            ? 'Subtitle video ini belum ada di cache cloud. Klik tombol "Buat Subtitle AI" di bawah (atau unggah .srt/.vtt/.ass di tab Media).'
            : `${rawMsg} Klik "Buat Subtitle AI" di bawah atau unggah .srt/.vtt/.ass di tab Media.`
        );
        setHistory(upsertWatchHistoryItem(baseVideo));
        if (baseVideo.cues.length > 0) setSideTab('transcript');
      } finally {
        setLoading(false);
      }
    },
    [urlInput, prefs.lang, prefs.showTranslation, history, localVideoUrl]
  );

  const handleSearchYouTube = useCallback(
    async (
      rawQuery: string,
      opts?: {
        categoryLabel?: string;
        openHome?: boolean;
        silent?: boolean;
        shuffle?: boolean;
      }
    ) => {
      const q = rawQuery.trim();
      if (!q) return;
      setSearching(true);
      setBrowseError(null);
      setSearchContinuation(null);
      setGridVisibleCount(24);
      if (opts?.categoryLabel) setActiveCategory(opts.categoryLabel);
      else setActiveCategory('');
      setBrowseQueryLabel(opts?.categoryLabel ? '' : q);
      if (opts?.openHome !== false) setBrowseMode(true);
      const cachedMatches = filterCachedCatalog(
        cloudCatalogCache[prefs.lang] || [],
        q,
        opts?.categoryLabel
      );
      try {
        const page = await searchYouTubePageViaCompanion(q, prefs.lang);
        const filtered = opts?.categoryLabel
          ? page.items.filter((it) => matchesTargetLanguage(it, prefs.lang))
          : page.items;
        const remoteItems = filtered.length > 0 ? filtered : page.items;
        const seen = new Set<string>();
        const merged: YouTubeSearchResult[] = [];
        for (const it of [...cachedMatches, ...remoteItems]) {
          if (!seen.has(it.videoId)) {
            seen.add(it.videoId);
            merged.push(it);
          }
        }
        const finalItems = opts?.shuffle ? shuffleArray(merged) : merged;
        setSearchResults(finalItems);
        setSearchContinuation(page.continuation);
        if (finalItems.length === 0 && !opts?.silent) {
          toast('Video tidak ditemukan');
        }
      } catch {
        // Utamakan hasil filter dari katalog Siap Instan (1000+ video cache) bila pencarian live gagal.
        const fallback =
          cachedMatches.length > 0
            ? cachedMatches
            : cloudCatalogCache[prefs.lang] && cloudCatalogCache[prefs.lang]!.length > 0
              ? cloudCatalogCache[prefs.lang]!
              : CURATED_VIDEOS_BY_LANG[prefs.lang];
        setSearchResults(opts?.shuffle ? shuffleArray(fallback) : fallback);
        setSearchContinuation(null);
        setBrowseError(null);
        if (!opts?.silent && cachedMatches.length === 0) {
          toast('Menampilkan katalog Siap Instan');
        }
      } finally {
        setSearching(false);
      }
    },
    [prefs.lang]
  );

  const handleLoadMoreYouTube = useCallback(async () => {
    if (!searchContinuation || loadingMoreSearch) return;
    setLoadingMoreSearch(true);
    try {
      const page = await searchYouTubePageViaCompanion(
        browseQueryLabel || activeCategory || '',
        prefs.lang,
        searchContinuation
      );
      if (page.items.length > 0) {
        setSearchResults((prev) => {
          const seen = new Set(prev.map((x) => x.videoId));
          const merged = [...prev];
          for (const item of page.items) {
            if (!seen.has(item.videoId)) {
              seen.add(item.videoId);
              merged.push(item);
            }
          }
          return merged;
        });
        setGridVisibleCount((n) => n + page.items.length);
      }
      setSearchContinuation(page.continuation);
      if (page.items.length === 0 && !page.continuation) {
        toast('Tidak ada hasil tambahan dari YouTube.');
      }
    } catch {
      toast.error('Gagal memuat video tambahan dari YouTube.');
    } finally {
      setLoadingMoreSearch(false);
    }
  }, [searchContinuation, loadingMoreSearch, browseQueryLabel, activeCategory, prefs.lang]);

  const toggleFollowChannel = useCallback((channelName: string) => {
    const clean = channelName.trim();
    if (!clean) return;
    setFavChannels((prev) => {
      const exists = prev.some((c) => c.toLowerCase() === clean.toLowerCase());
      const next = exists
        ? prev.filter((c) => c.toLowerCase() !== clean.toLowerCase())
        : [...prev, clean].slice(0, 20);
      saveFavoriteChannels(next);
      toast.success(
        exists ? `Berhenti mengikuti ${clean}` : `Mengikuti ${clean}`
      );
      return next;
    });
  }, []);

  const handleLoadMyFeed = useCallback(async (opts?: { shuffle?: boolean }) => {
    const viralPool = shuffleArray(VIRAL_LATEST_QUERIES_BY_LANG[prefs.lang]);
    const latestQuery = viralPool[0];
    const popularQuery = viralPool[1] || viralPool[0];
    const discoveryPool = RANDOM_DISCOVERY_QUERIES_BY_LANG[prefs.lang];
    const candidates = discoveryPool.filter((q) => q !== lastRandomQueryRef.current);
    const discoveryQuery =
      candidates[Math.floor(Math.random() * candidates.length)] || discoveryPool[0];
    lastRandomQueryRef.current = discoveryQuery;

    setSearching(true);
    setBrowseError(null);
    setSearchContinuation(null);
    setGridVisibleCount(24);
    setActiveCategory('Semua');
    setBrowseQueryLabel('');
    setBrowseMode(true);
    try {
      const batches = await Promise.all([
        searchYouTubeViaCompanion(latestQuery, prefs.lang, 'latest').catch(() => []),
        searchYouTubeViaCompanion(popularQuery, prefs.lang, 'popular').catch(() => []),
        searchYouTubeViaCompanion(discoveryQuery, prefs.lang, 'latest').catch(() => []),
      ]);
      const seen = new Set<string>();
      const merged: YouTubeSearchResult[] = [];
      const maxLen = Math.max(0, ...batches.map((b) => b.length));
      for (let i = 0; i < maxLen; i += 1) {
        for (const list of batches) {
          const item = list[i];
          if (
            item &&
            !seen.has(item.videoId) &&
            matchesTargetLanguage(item, prefs.lang)
          ) {
            seen.add(item.videoId);
            merged.push(item);
          }
          if (merged.length >= 48) break;
        }
        if (merged.length >= 48) break;
      }
      setSearchResults(opts?.shuffle !== false ? shuffleArray(merged) : merged);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memuat beranda rekomendasi.';
      setBrowseError(msg);
    } finally {
      setSearching(false);
    }
  }, [prefs.lang]);

  const handleLoadReadyCatalog = useCallback(
    (langOverride?: WatchLearnPrefs['lang'], shuffle = true) => {
      const targetLang = langOverride ?? prefs.lang;
      const cached = cloudCatalogCache[targetLang];
      setActiveCategory('Siap Instan');
      setBrowseQueryLabel('');
      setBrowseError(null);
      setSearchContinuation(null);
      setUrlInput('');
      setBrowseMode(true);
      setGridVisibleCount(24);

      if (cached && cached.length > 0) {
        // Already loaded in this browser session: instant random shuffle, zero refetch/flicker.
        setSearchResults(shuffle ? shuffleArray(cached) : cached);
        return;
      }

      // First load only: fetch once cleanly with spinner (no flashing 50 curated -> 1014 replace).
      setSearching(true);
      void listCachedYouTubeVideos(targetLang)
        .then((liveItems) => {
          const finalItems =
            liveItems.length > 0 ? liveItems : CURATED_VIDEOS_BY_LANG[targetLang];
          cloudCatalogCache[targetLang] = finalItems;
          setCloudCatalogCounts((prev) => ({
            ...prev,
            [targetLang]: finalItems.length,
          }));
          setSearchResults(shuffle ? shuffleArray(finalItems) : finalItems);
        })
        .catch(() => {
          const fallback = CURATED_VIDEOS_BY_LANG[targetLang];
          setSearchResults(shuffle ? shuffleArray(fallback) : fallback);
        })
        .finally(() => {
          setSearching(false);
        });
    },
    [prefs.lang]
  );



  // Remember the active video across tab switches / page reloads, and clear any
  // stale local Groq key since Home Server handles AI sync securely.
  useEffect(() => {
    try {
      const lastVid = sessionStorage.getItem('philia_watch_active_vid_v1');
      if (lastVid && history.length > 0 && !activeVideo) {
        const match = history.find((v) => v.videoId === lastVid);
        if (match) {
          setActiveVideo(match);
          setBrowseMode(false);
          isPlayingRef.current = false;
          setIsPlaying(false);
          currentTimeRef.current = 0;
          setCurrentTimeSec(0);
          lastCueIdxRef.current = -1;
          lastSavedSecRef.current = 0;
          setUrlInput(`https://www.youtube.com/watch?v=${match.videoId}`);
          setSideTab(match.cues.length > 0 ? 'transcript' : 'media');
        }
      }
    } catch {
      // ignore storage errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore & persist per-video manual sync offsets (subtitle + word highlight).
  useEffect(() => {
    const vidId = activeVideo?.videoId;
    if (!vidId) return;
    const saved = readVideoSyncOffsets(vidId);
    setSubtitleOffsetSec(saved.subOffsetSec);
    setWordHighlightOffsetMs(saved.wordOffsetMs);
    setTapSyncMode(false);
  }, [activeVideo?.videoId]);

  const updateSubOffset = useCallback(
    (nextVal: number) => {
      const clamped = Math.max(-10, Math.min(10, Math.round(nextVal * 100) / 100));
      setSubtitleOffsetSec(clamped);
      saveVideoSyncOffsets(activeVideoRef.current?.videoId, clamped, wordHighlightOffsetRef.current);
    },
    []
  );

  const updateWordOffset = useCallback(
    (nextMs: number) => {
      const clamped = Math.max(-3000, Math.min(3000, Math.round(nextMs)));
      setWordHighlightOffsetMs(clamped);
      saveVideoSyncOffsets(activeVideoRef.current?.videoId, subtitleOffsetRef.current, clamped);
    },
    []
  );

  const handleTapSyncWord = useCallback(
    (cue: TranscriptCue, startChar: number, endChar: number, label: string) => {
      const ranges = cueWordRangesMapRef.current.get(cue.id) ?? [];
      let targetMs = cue.startMs;
      if (ranges.length > 0) {
        const hit =
          ranges.find((r) => endChar > r.startChar && startChar < r.endChar) ??
          ranges[0];
        targetMs = hit.startMs;
      } else {
        const idx = activeVideoRef.current?.cues.findIndex((c) => c.id === cue.id) ?? -1;
        const nextCue =
          idx >= 0 && activeVideoRef.current
            ? activeVideoRef.current.cues[idx + 1]
            : undefined;
        const rawEnd = cue.startMs + Math.max(400, cue.durationMs || 2500);
        const effEnd =
          nextCue && nextCue.startMs > cue.startMs
            ? Math.min(rawEnd, nextCue.startMs)
            : rawEnd;
        const ratio =
          cue.text.length > 0
            ? Math.max(0, Math.min(0.98, startChar / cue.text.length))
            : 0;
        targetMs = cue.startMs + ratio * Math.max(400, effEnd - cue.startMs);
      }
      const baseNowMs = (currentTimeRef.current + subtitleOffsetRef.current) * 1000;
      const nextOffset = Math.max(-3000, Math.min(3000, Math.round(targetMs - baseNowMs)));
      updateWordOffset(nextOffset);
      setTapSyncMode(false);
      toast.success(
        `Pewarnaan disinkronkan ke "${label}" (${nextOffset >= 0 ? '+' : ''}${nextOffset} ms)`
      );
    },
    [updateWordOffset]
  );

  useEffect(() => {
    try {
      if (!browseMode && activeVideo && !activeVideo.videoId.startsWith('local-')) {
        sessionStorage.setItem('philia_watch_active_vid_v1', activeVideo.videoId);
      } else if (browseMode) {
        sessionStorage.removeItem('philia_watch_active_vid_v1');
      }
    } catch {
      // ignore storage errors
    }
  }, [browseMode, activeVideo]);

  // Auto-log Video Immersion watch time to Supabase `immersion_logs`
  // (Activity / History / Stats / Log Komunitas) with YouTube URL so real
  // video thumbnails render automatically without duplicate 1-min spam rows.
  const watchPlayedSecRef = useRef(0);
  const watchLogIdRef = useRef<string | null>(null);
  const watchLogVidRef = useRef<string | null>(null);
  const watchLoggedMinRef = useRef(0);
  const watchFlushingRef = useRef(false);

  const flushWatchLog = useCallback(async (vid: SavedWatchVideo | null) => {
    if (!vid || watchFlushingRef.current) return;
    const totalMin = Math.floor(watchPlayedSecRef.current / 60);
    if (totalMin < 1 || totalMin <= watchLoggedMinRef.current) return;
    watchFlushingRef.current = true;
    try {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData?.user?.id;
      if (!userId) return;
      const now = new Date();
      const loggedDate = `${now.getFullYear()}-${String(
        now.getMonth() + 1
      ).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const isLocal = vid.videoId.startsWith('local-');
      const notes = isLocal
        ? 'Video Immersion [app:philia]'
        : `Video Immersion [app:philia] [site:youtube] [thumb:https://i.ytimg.com/vi/${vid.videoId}/hqdefault.jpg] https://www.youtube.com/watch?v=${vid.videoId}`;
      const cleanTitle = (vid.title || `YouTube ${vid.videoId}`)
        .replace(/^YouTube \([A-Za-z0-9_-]{11}\)$/, `YouTube ${vid.videoId}`)
        .trim()
        .slice(0, 180);

      if (watchLogIdRef.current && watchLogVidRef.current === vid.videoId) {
        await supabase
          .from('immersion_logs')
          .update({
            duration_minutes: totalMin,
            title: cleanTitle,
            notes,
          })
          .eq('id', watchLogIdRef.current);
      } else {
        const { data: inserted } = await supabase
          .from('immersion_logs')
          .insert({
            user_id: userId,
            title: cleanTitle,
            category: 'video',
            duration_minutes: totalMin,
            cards_mined: 0,
            characters_read: 0,
            logged_date: loggedDate,
            notes,
          })
          .select('id')
          .single();
        if (inserted?.id) {
          watchLogIdRef.current = String(inserted.id);
          watchLogVidRef.current = vid.videoId;
        }
      }
      watchLoggedMinRef.current = totalMin;
    } catch {
      // ignore transient network error; retry on next flush
    } finally {
      watchFlushingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (watchLogVidRef.current && activeVideo?.videoId !== watchLogVidRef.current) {
      watchPlayedSecRef.current = 0;
      watchLogIdRef.current = null;
      watchLogVidRef.current = null;
      watchLoggedMinRef.current = 0;
    }
  }, [activeVideo?.videoId]);

  useEffect(() => {
    if (!isPlaying || !activeVideo) return;
    const timer = window.setInterval(() => {
      watchPlayedSecRef.current += 1;
      if (watchPlayedSecRef.current >= 60 && watchPlayedSecRef.current % 60 === 0) {
        void flushWatchLog(activeVideo);
      }
    }, 1000);
    return () => {
      window.clearInterval(timer);
      void flushWatchLog(activeVideo);
    };
  }, [isPlaying, activeVideo, flushWatchLog]);

  // Clear stuck ytBusy spinner if iOS/mobile restores page from bfcache.
  useEffect(() => {
    const onPageShow = () => setYtBusy(false);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  const handleConnectYouTube = useCallback(async () => {
    setYtBusy(true);
    try {
      const token = await requestYouTubeAccessTokenPopup();
      setYtToken(token);
      toast.success('YouTube terhubung');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menghubungkan akun YouTube.';
      if (!/ditutup/i.test(msg)) {
        toast.error(msg);
      }
    } finally {
      setYtBusy(false);
    }
  }, []);

  const handleLoadYtLiked = useCallback(async () => {
    if (!ytToken) {
      await handleConnectYouTube();
      return;
    }
    setSearching(true);
    setBrowseError(null);
    setActiveCategory('Disukai');
    setBrowseQueryLabel('');
    setBrowseMode(true);
    try {
      const items = await fetchMyYouTubeLikedVideos(ytToken);
      setSearchResults(items);
      if (items.length === 0) toast('Belum ada video yang disukai.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat video disukai.';
      setBrowseError(msg);
      if (!loadStoredYouTubeToken()) setYtToken('');
      toast.error(msg, { id: 'yt-api-error' });
    } finally {
      setSearching(false);
    }
  }, [ytToken, handleConnectYouTube]);

  const handleLoadYtSubscriptions = useCallback(async () => {
    if (!ytToken) {
      await handleConnectYouTube();
      return;
    }
    setYtBusy(true);
    setBrowseError(null);
    setActiveCategory('Subscriptions');
    setBrowseMode(true);
    try {
      const subs = await fetchMyYouTubeSubscriptions(ytToken);
      setYtSubs(subs);
      if (subs.length > 0) {
        toast.success(`${subs.length} channel dimuat`);
      } else {
        toast('Tidak ditemukan subscription di akun YouTube ini.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat subscriptions.';
      setBrowseError(msg);
      if (!loadStoredYouTubeToken()) setYtToken('');
      toast.error(msg, { id: 'yt-api-error' });
    } finally {
      setYtBusy(false);
    }
  }, [ytToken, handleConnectYouTube]);

  const handleLoadYtPlaylists = useCallback(async () => {
    if (!ytToken) {
      await handleConnectYouTube();
      return;
    }
    setYtBusy(true);
    setBrowseError(null);
    setActiveCategory('Playlist');
    setBrowseMode(true);
    try {
      const pls = await fetchMyYouTubePlaylists(ytToken);
      setYtPlaylists(pls);
      if (pls.length === 0) toast('Belum ada playlist di akun YouTube ini.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat playlist.';
      setBrowseError(msg);
      if (!loadStoredYouTubeToken()) setYtToken('');
      toast.error(msg, { id: 'yt-api-error' });
    } finally {
      setYtBusy(false);
    }
  }, [ytToken, handleConnectYouTube]);

  const handleOpenYtPlaylist = useCallback(
    async (pl: YouTubePlaylistItem) => {
      if (!ytToken) return;
      setSearching(true);
      setBrowseError(null);
      setBrowseQueryLabel(`Playlist: ${pl.title}`);
      setActiveCategory('Playlist');
      try {
        const items = await fetchPlaylistVideos(ytToken, pl.playlistId);
        setSearchResults(items);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal memuat isi playlist.';
        setBrowseError(msg);
        toast.error(msg, { id: 'yt-api-error' });
      } finally {
        setSearching(false);
      }
    },
    [ytToken]
  );

  const isDarkModeRef = isDarkMode;
  void isDarkModeRef;
  const activeCategories = QUICK_YT_CATEGORIES_BY_LANG[prefs.lang];

  const handleRefreshRandomFeed = useCallback(() => {
    if (activeCategory === 'Siap Instan') {
      handleLoadReadyCatalog(prefs.lang, true);
      return;
    }
    if (activeCategory === 'Semua') {
      void handleLoadMyFeed({ shuffle: true });
      return;
    }
    if (activeCategory === 'Subscription') {
      void handleLoadYtSubscriptions();
      return;
    }
    if (activeCategory === 'Disukai') {
      void handleLoadYtLiked();
      return;
    }
    if (activeCategory === 'Playlist') {
      void handleLoadYtPlaylists();
      return;
    }
    const matchedCat = activeCategories.find((c) => c.label === activeCategory);
    if (matchedCat) {
      void handleSearchYouTube(matchedCat.query, {
        categoryLabel: matchedCat.label,
        openHome: true,
        shuffle: true,
      });
      return;
    }
    if (browseQueryLabel.trim()) {
      void handleSearchYouTube(browseQueryLabel.trim(), {
        openHome: true,
        shuffle: true,
      });
      return;
    }
    const pool = RANDOM_DISCOVERY_QUERIES_BY_LANG[prefs.lang];
    const candidates = pool.filter((q) => q !== lastRandomQueryRef.current);
    const nextQuery =
      candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
    lastRandomQueryRef.current = nextQuery;
    setUrlInput('');
    void handleSearchYouTube(nextQuery, {
      openHome: true,
      shuffle: true,
    });
  }, [
    activeCategory,
    activeCategories,
    browseQueryLabel,
    handleLoadReadyCatalog,
    handleLoadMyFeed,
    handleLoadYtSubscriptions,
    handleLoadYtLiked,
    handleLoadYtPlaylists,
    prefs.lang,
    handleSearchYouTube,
  ]);

  const handleSwitchLanguage = useCallback(
    (nextLang: WatchLearnPrefs['lang']) => {
      if (nextLang === prefs.lang) return;
      updatePrefs({ lang: nextLang });
      setBrowseQueryLabel('');
      setUrlInput('');
      if (browseMode) {
        handleLoadReadyCatalog(nextLang, true);
      } else if (activeVideo && !activeVideo.videoId.startsWith('local-')) {
        // Reload active video's transcript in the newly selected language
        void handleLoadYouTube(activeVideo.videoId, nextLang);
      }
      toast.success(
        nextLang === 'ja'
          ? 'Mode Bahasa Jepang (JP) aktif'
          : 'Mode Bahasa Inggris (EN) aktif'
      );
    },
    [prefs.lang, updatePrefs, browseMode, handleLoadReadyCatalog, activeVideo, handleLoadYouTube]
  );

  // Auto-load verified cached catalog (50 JP / 50 EN) on Beranda so every user
  // on HP & PC immediately clicks videos with instant transcripts.
  useEffect(() => {
    if (initialFeedLoadedRef.current) return;
    initialFeedLoadedRef.current = true;
    handleLoadReadyCatalog(prefs.lang, true);
  }, [handleLoadReadyCatalog, prefs.lang]);

  const handleSmartSubmit = useCallback(
    (raw?: string) => {
      const input = (raw ?? urlInput).trim();
      if (!input) return;
      if (extractYouTubeVideoId(input)) {
        void handleLoadYouTube(input);
      } else {
        void handleSearchYouTube(input);
      }
    },
    [urlInput, handleLoadYouTube, handleSearchYouTube]
  );

  const handleExplainText = useCallback(
    async (rawText: string, cacheKey: string, useCueContext = false) => {
      const targetText = rawText.trim();
      if (!targetText) return;
      setAiExplainQuote(targetText);
      setAiExplainTarget({ text: targetText, cacheKey, useCueContext });
      setAiExplainOpenCueId(cacheKey);
      setAiExplainError('');
      if (aiExplainMap[cacheKey]) return;

      setAiExplainBusy(true);
      try {
        let accessToken = await getFreshPhiliaAccessToken(false);
        if (!accessToken) {
          throw new Error('Login akun Philia dulu untuk memakai Jelaskan AI.');
        }
        const prevCue =
          useCueContext && activeCueIndex > 0 && activeVideo
            ? activeVideo.cues[activeCueIndex - 1]
            : undefined;
        const nextCue =
          useCueContext &&
          activeVideo &&
          activeCueIndex >= 0 &&
          activeCueIndex < activeVideo.cues.length - 1
            ? activeVideo.cues[activeCueIndex + 1]
            : undefined;
        const langLabel = prefs.lang === 'en' ? 'Inggris' : 'Jepang';
        const contextLines = [
          prevCue ? `Kalimat sebelumnya: ${prevCue.text}` : '',
          `Teks target: ${targetText}`,
          nextCue ? `Kalimat berikutnya: ${nextCue.text}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        const sendExplain = (token: string) =>
          fetch(READER_AI_RELAY_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              model: 'deepseek-v4.1-flash',
              reasoning_effort: 'none',
              stream: true,
              max_tokens: 2048,
              temperature: 0.3,
              messages: [
                {
                  role: 'system',
                  content: `Kamu tutor bahasa ${langLabel} untuk pelajar Indonesia. Jawab singkat, padat, rapi tanpa basa-basi. Format:\nTerjemahan natural: ...\nPoin penting:\n- ... (2-3 poin tata bahasa / nuansa)\nKosakata kunci:\n- kata (bacaan) = arti`,
                },
                { role: 'user', content: contextLines },
              ],
            }),
          });

        let res = await sendExplain(accessToken);
        if (res.status === 401) {
          const refreshed = await getFreshPhiliaAccessToken(true);
          if (refreshed) {
            accessToken = refreshed;
            res = await sendExplain(refreshed);
          }
        }
        if (!res.ok) {
          const errRaw = await res.text().catch(() => '');
          let errMsg = `Server AI error (HTTP ${res.status})`;
          try {
            const j = JSON.parse(errRaw) as {
              error?: { message?: string } | string;
            };
            errMsg =
              (typeof j?.error === 'string' ? j.error : j?.error?.message) ||
              errMsg;
          } catch {
            // keep HTTP message
          }
          throw new Error(errMsg);
        }

        const ctype = (res.headers.get('content-type') || '').toLowerCase();
        let text = '';

        if (!res.body || ctype.includes('application/json')) {
          const rawBody = await res.text();
          try {
            const json = JSON.parse(rawBody) as {
              choices?: Array<{
                finish_reason?: string;
                message?: { content?: string; reasoning_content?: string };
                delta?: { content?: string; reasoning_content?: string };
                text?: string;
              }>;
              error?: { message?: string } | string;
            };
            const choice = json?.choices?.[0];
            text = (
              choice?.message?.content ||
              choice?.delta?.content ||
              choice?.text ||
              choice?.message?.reasoning_content ||
              choice?.delta?.reasoning_content ||
              ''
            ).trim();
          } catch {
            // keep empty -> handled below with friendly message
          }
        } else {
          // Stream SSE chunks live into the Tanya AI panel (same path as Reader)
          const reader = res.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let buffer = '';
          let contentAcc = '';
          let reasonAcc = '';
          const processLine = (rawLine: string) => {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) return;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') return;
            try {
              const chunk = JSON.parse(payload) as {
                choices?: Array<{
                  delta?: { content?: string; reasoning_content?: string };
                  message?: { content?: string; reasoning_content?: string };
                }>;
              };
              const ch = chunk?.choices?.[0];
              const cPiece = ch?.delta?.content || ch?.message?.content || '';
              const rPiece =
                ch?.delta?.reasoning_content ||
                ch?.message?.reasoning_content ||
                '';
              if (cPiece) {
                contentAcc += cPiece;
                setAiExplainMap((prev) => ({ ...prev, [cacheKey]: contentAcc }));
              }
              if (rPiece) reasonAcc += rPiece;
            } catch {
              // partial SSE frame
            }
          };
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? '';
            for (const l of lines) processLine(l);
          }
          if (buffer.trim()) processLine(buffer);
          text = (contentAcc || reasonAcc).trim();
        }

        if (!text) {
          throw new Error('AI belum mengembalikan penjelasan. Coba klik Jelaskan lagi.');
        }
        setAiExplainMap((prev) => ({ ...prev, [cacheKey]: text }));
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : '';
        const friendlyMsg =
          /failed to fetch|failed to send|networkerror|load failed/i.test(rawMsg)
            ? 'Tidak dapat terhubung ke layanan AI. Periksa koneksi lalu coba lagi.'
            : rawMsg || 'Layanan AI sedang sibuk. Coba lagi sebentar.';
        setAiExplainError(friendlyMsg);
        toast.error(friendlyMsg, { id: 'watch-ai-explain-err' });
      } finally {
        setAiExplainBusy(false);
      }
    },
    [activeVideo, activeCueIndex, aiExplainMap, prefs.lang]
  );

  const handleExplainActiveCue = useCallback(() => {
    if (!activeCue) return;
    if (aiExplainOpenCueId === activeCue.id && aiExplainMap[activeCue.id]) {
      setAiExplainOpenCueId(null);
      return;
    }
    void handleExplainText(activeCue.text, activeCue.id, true);
  }, [activeCue, aiExplainOpenCueId, aiExplainMap, handleExplainText]);

  const handleSendAiFollowUp = useCallback(async () => {
    const key = aiExplainOpenCueId;
    const question = aiChatInput.trim();
    if (!key || !question || aiChatBusy) return;
    setAiChatInput('');
    setAiChatBusy(true);
    const prevTurns = aiChatMap[key] || [];
    const baseExplain = aiExplainMap[key] || '';
    const langLabel = prefs.lang === 'en' ? 'Inggris' : 'Jepang';

    setAiChatMap((prev) => ({
      ...prev,
      [key]: [
        ...(prev[key] || []),
        { role: 'user', content: question },
        { role: 'assistant', content: '' },
      ],
    }));
    window.setTimeout(() => {
      aiChatScrollRef.current?.scrollTo({
        top: aiChatScrollRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }, 30);

    try {
      let accessToken = await getFreshPhiliaAccessToken(false);
      if (!accessToken) {
        throw new Error('Login akun Philia dulu untuk melanjutkan chat AI.');
      }
      const messages = [
        {
          role: 'system',
          content: `Kamu tutor bahasa ${langLabel} untuk pelajar Indonesia. Jawab pertanyaan lanjutan dengan singkat, jelas, natural, dan langsung ke inti.`,
        },
        ...(aiExplainQuote
          ? [{ role: 'user', content: `Kalimat yang sedang dibahas: ${aiExplainQuote}` }]
          : []),
        ...(baseExplain
          ? [{ role: 'assistant', content: baseExplain }]
          : []),
        ...prevTurns.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: question },
      ];
      const sendFollowUp = (token: string) =>
        fetch(READER_AI_RELAY_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            model: 'deepseek-v4.1-flash',
            reasoning_effort: 'none',
            stream: true,
            max_tokens: 1600,
            temperature: 0.3,
            messages,
          }),
        });
      let res = await sendFollowUp(accessToken);
      if (res.status === 401) {
        const refreshed = await getFreshPhiliaAccessToken(true);
        if (refreshed) {
          accessToken = refreshed;
          res = await sendFollowUp(refreshed);
        }
      }
      if (!res.ok) {
        const errRaw = await res.text().catch(() => '');
        let errMsg = `Layanan AI sedang error (HTTP ${res.status}).`;
        try {
          const j = JSON.parse(errRaw) as {
            error?: { message?: string } | string;
          };
          errMsg =
            (typeof j?.error === 'string' ? j.error : j?.error?.message) ||
            errMsg;
        } catch {
          // keep clean Indonesian message
        }
        throw new Error(errMsg);
      }

      const updateLastAssistant = (text: string) => {
        setAiChatMap((prev) => {
          const list = [...(prev[key] || [])];
          if (list.length > 0 && list[list.length - 1].role === 'assistant') {
            list[list.length - 1] = { role: 'assistant', content: text };
          }
          return { ...prev, [key]: list };
        });
      };

      const ctype = (res.headers.get('content-type') || '').toLowerCase();
      let acc = '';
      let reasonAcc = '';
      if (!res.body || ctype.includes('application/json')) {
        const j = (await res.json()) as {
          choices?: Array<{
            message?: { content?: string; reasoning_content?: string };
          }>;
        };
        const ch = j?.choices?.[0];
        acc = (
          ch?.message?.content ||
          ch?.message?.reasoning_content ||
          ''
        ).trim();
        if (acc) updateLastAssistant(acc);
      } else {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        const processLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') return;
          try {
            const chunk = JSON.parse(payload) as {
              choices?: Array<{
                delta?: { content?: string; reasoning_content?: string };
                message?: { content?: string; reasoning_content?: string };
              }>;
            };
            const ch = chunk?.choices?.[0];
            const piece = ch?.delta?.content || ch?.message?.content || '';
            const rPiece =
              ch?.delta?.reasoning_content ||
              ch?.message?.reasoning_content ||
              '';
            if (piece) {
              acc += piece;
              updateLastAssistant(acc);
            }
            if (rPiece) reasonAcc += rPiece;
          } catch {
            // partial frame
          }
        };
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const l of lines) processLine(l);
        }
        if (buffer.trim()) processLine(buffer);
      }
      const finalFollowUp = (acc || reasonAcc).trim();
      if (!finalFollowUp) {
        updateLastAssistant('Maaf, AI tidak mengembalikan jawaban. Coba tanya lagi.');
      } else if (!acc.trim()) {
        updateLastAssistant(finalFollowUp);
      }
      window.setTimeout(() => {
        aiChatScrollRef.current?.scrollTo({
          top: aiChatScrollRef.current.scrollHeight,
          behavior: 'smooth',
        });
      }, 40);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const friendlyMsg =
        /failed to fetch|failed to send|networkerror|load failed/i.test(rawMsg)
          ? 'Tidak dapat terhubung ke layanan AI. Periksa koneksi lalu coba lagi.'
          : rawMsg || 'Gagal mengirim pertanyaan AI. Coba lagi sebentar.';
      toast.error(friendlyMsg, { id: 'watch-ai-chat-err' });
      setAiChatMap((prev) => {
        const list = [...(prev[key] || [])];
        if (
          list.length > 0 &&
          list[list.length - 1].role === 'assistant' &&
          !list[list.length - 1].content
        ) {
          list.pop();
        }
        return { ...prev, [key]: list };
      });
    } finally {
      setAiChatBusy(false);
    }
  }, [
    aiExplainOpenCueId,
    aiChatInput,
    aiChatBusy,
    aiChatMap,
    aiExplainMap,
    aiExplainQuote,
    prefs.lang,
  ]);

  // Show floating "Jelaskan AI" button whenever user selects/blocks text inside caption or transcript list
  useEffect(() => {
    let timer = 0;
    const readSelection = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
        if (!sel || sel.isCollapsed || text.length < 2 || text.length > 400) {
          setSelectedAiChip(null);
          return;
        }
        const anchorNode = sel.anchorNode;
        const anchorEl =
          anchorNode instanceof Element
            ? anchorNode
            : anchorNode?.parentElement ?? null;
        if (!anchorEl?.closest('[data-watch-selectable="true"]')) {
          setSelectedAiChip(null);
          return;
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (!rect.width && !rect.height) {
          setSelectedAiChip(null);
          return;
        }
        const left = Math.max(
          72,
          Math.min(window.innerWidth - 72, rect.left + rect.width / 2)
        );
        const top = Math.max(68, rect.top - 42);
        setSelectedAiChip({ text, top, left });
      }, 60);
    };
    document.addEventListener('mouseup', readSelection);
    document.addEventListener('touchend', readSelection);
    document.addEventListener('selectionchange', readSelection);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mouseup', readSelection);
      document.removeEventListener('touchend', readSelection);
      document.removeEventListener('selectionchange', readSelection);
    };
  }, []);

  const handleAiTranscribe = useCallback(async () => {
    if (!activeVideo || activeVideo.videoId.startsWith('local-')) {
      toast.error('Buka video YouTube terlebih dahulu.');
      return;
    }
    setAiTranscribing(true);
    setErrorMsg(null);
    try {
      let usedEngine = '';
      const cues = await transcribeYouTubeWithGroqViaCompanion(
        activeVideo.videoId,
        prefs.lang,
        groqApiKey,
        {
          title: activeVideo.title,
          author: activeVideo.author,
          durationSec: activeVideo.durationSec || videoDurationSec,
        },
        (eng) => {
          usedEngine = eng;
        }
      );
      if (cues.length === 0) {
        throw new Error('AI tidak menghasilkan baris transkrip.');
      }
      const next: SavedWatchVideo = {
        ...activeVideo,
        cues,
        languageCode: prefs.lang,
        updatedAt: Date.now(),
      };
      setActiveVideo(next);
      setHistory(upsertWatchHistoryItem(next));
      setSideTab('transcript');
      const engLabel =
        usedEngine === 'groq-byok'
          ? 'Groq Key Kamu'
          : usedEngine === 'local-whisper'
            ? 'Whisper Lokal (Tanpa Limit)'
            : 'Groq Server';
      toast.success(
        `Transkrip AI selesai via ${engLabel} (${cues.length} baris + timestamp per kata)!`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Transkrip AI gagal.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setAiTranscribing(false);
    }
  }, [activeVideo, groqApiKey, prefs.lang, videoDurationSec]);

  const handlePasteClipboard = useCallback(async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt.trim()) {
        setUrlInput(txt.trim());
        toast.success('Link ditempel');
      }
    } catch {
      toast.error('Tidak bisa membaca clipboard.');
    }
  }, []);

  const handleOpenSavedVideo = useCallback(
    (video: SavedWatchVideo) => {
      if (localVideoUrl) {
        URL.revokeObjectURL(localVideoUrl);
        setLocalVideoUrl(null);
      }
      const initSec = 0;
      aiFuriganaAttemptedRef.current.clear();
      setActiveVideo(video);
      setBrowseMode(false);
      setScrollResetNonce((n) => n + 1);
      isPlayingRef.current = false;
      setIsPlaying(false);
      setVideoDurationSec(video.durationSec || 0);
      const savedSync = readVideoSyncOffsets(video.videoId);
      setSubtitleOffsetSec(savedSync.subOffsetSec);
      setWordHighlightOffsetMs(savedSync.wordOffsetMs);
      setTapSyncMode(false);
      seekingUntilWallRef.current = 0;
      lastCueIdxRef.current = -1;
      setUrlInput(`https://www.youtube.com/watch?v=${video.videoId}`);
      currentTimeRef.current = initSec;
      setCurrentTimeSec(initSec);
      lastSavedSecRef.current = initSec;
      if (transcriptScrollRef.current) {
        transcriptScrollRef.current.scrollTop = 0;
      }
      setErrorMsg(null);
      setSideTab(video.cues.length > 0 ? 'transcript' : 'media');
    },
    [localVideoUrl]
  );

  const handlePickLocalVideo = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
      setLocalVideoUrl(URL.createObjectURL(file));
      setLocalVideoName(file.name);
      setBrowseMode(false);
      setScrollResetNonce((n) => n + 1);
      setActiveVideo((prev) => ({
        videoId: `local-${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        thumbnailUrl: '',
        durationSec: 0,
        lastPositionSec: 0,
        languageCode: prefs.lang,
        cues: prev?.cues ?? [],
        updatedAt: Date.now(),
      }));
      setErrorMsg(null);
      toast.success(`Video "${file.name}" dimuat`);
    },
    [localVideoUrl, prefs.lang]
  );

  const handlePickOriginalSub = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const cues = parseSubtitleText(await file.text());
      if (cues.length === 0) {
        toast.error('File subtitle tidak valid.');
        return;
      }
      setLocalSubName(file.name);
      setActiveVideo((prev) => {
        const next: SavedWatchVideo = prev
          ? { ...prev, cues, updatedAt: Date.now() }
          : {
              videoId: `local-${Date.now()}`,
              title: file.name.replace(/\.[^.]+$/, ''),
              thumbnailUrl: '',
              durationSec: Math.ceil(
                (cues[cues.length - 1].startMs +
                  cues[cues.length - 1].durationMs) /
                  1000
              ),
              lastPositionSec: 0,
              languageCode: prefs.lang,
              cues,
              updatedAt: Date.now(),
            };
        if (!next.videoId.startsWith('local-')) {
          setHistory(upsertWatchHistoryItem(next));
        }
        return next;
      });
      setErrorMsg(null);
      setSideTab('transcript');
      toast.success(`Subtitle "${file.name}" (${cues.length} baris)`);
    },
    [prefs.lang]
  );

  const handlePickIndonesianSub = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const idCues = parseSubtitleText(await file.text());
      if (idCues.length === 0) {
        toast.error('File Sub Indo tidak valid.');
        return;
      }
      setLocalIdSubName(file.name);
      setActiveVideo((prev) => {
        if (!prev || prev.cues.length === 0) {
          toast.error('Muat subtitle asli terlebih dahulu.');
          return prev;
        }
        const merged = mergeTranslationCues(prev.cues, idCues);
        const next = { ...prev, cues: merged, updatedAt: Date.now() };
        if (!next.videoId.startsWith('local-')) {
          setHistory(upsertWatchHistoryItem(next));
        }
        toast.success(`Sub Indo disinkronkan (${idCues.length} baris)`);
        return next;
      });
    },
    []
  );

  const handleApplyPastedTranscript = useCallback(() => {
    const cues = parseSubtitleText(pasteText);
    if (cues.length === 0) {
      toast.error('Teks masih kosong.');
      return;
    }
    setActiveVideo((prev) => {
      const next: SavedWatchVideo = prev
        ? { ...prev, cues, updatedAt: Date.now() }
        : {
            videoId: extractYouTubeVideoId(urlInput) || `local-${Date.now()}`,
            title: 'Transkrip Tempelan',
            thumbnailUrl: extractYouTubeVideoId(urlInput)
              ? getYouTubeThumbnailUrl(extractYouTubeVideoId(urlInput)!)
              : '',
            durationSec: Math.ceil(
              (cues[cues.length - 1].startMs +
                cues[cues.length - 1].durationMs) /
                1000
            ),
            lastPositionSec: 0,
            languageCode: prefs.lang,
            cues,
            updatedAt: Date.now(),
          };
      if (!next.videoId.startsWith('local-')) {
        setHistory(upsertWatchHistoryItem(next));
      }
      return next;
    });
    setPasteOpen(false);
    setPasteText('');
    setErrorMsg(null);
    setSideTab('transcript');
    toast.success(`Transkrip dimuat (${cues.length} baris)`);
  }, [pasteText, urlInput, prefs.lang]);

  const isSentenceSaved = useMemo(() => {
    if (!activeVideo || !activeCue) return false;
    return savedSentences.some(
      (s) => s.text === activeCue.text && s.videoId === activeVideo.videoId
    );
  }, [activeVideo, activeCue, savedSentences]);

  const handleToggleSentence = useCallback(() => {
    if (!activeVideo || !activeCue) return;
    const { list, added } = toggleSaveSentence({
      videoId: activeVideo.videoId,
      videoTitle: activeVideo.title,
      startMs: activeCue.startMs,
      text: activeCue.text,
      translation: activeCue.translation,
    });
    setSavedSentences(list);
    toast.success(
      added ? 'Kalimat disimpan ke Kosakata' : 'Kalimat dihapus'
    );
  }, [activeVideo, activeCue]);

  // Capture current video frame (local <video>) or thumbnail (YouTube) for Anki {picture}
  const captureActiveVideoPictureSrc = useCallback((): string | undefined => {
    if (localVideoUrl && htmlVideoRef.current) {
      const videoEl = htmlVideoRef.current;
      if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        try {
          const maxW = 1280;
          const scale = Math.min(1, maxW / videoEl.videoWidth);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(videoEl.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(videoEl.videoHeight * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/jpeg', 0.86);
          }
        } catch {
          // ignore tainted canvas errors
        }
      }
    }
    if (activeVideo?.thumbnailUrl) return activeVideo.thumbnailUrl;
    if (activeVideo?.videoId && !activeVideo.videoId.startsWith('local-')) {
      return getYouTubeThumbnailUrl(activeVideo.videoId);
    }
    return undefined;
  }, [localVideoUrl, activeVideo?.thumbnailUrl, activeVideo?.videoId]);

  // Word lookup via Jitendex JP-ID (2026.12.21.0) + JLPT
  const handleWordClick = useCallback(
    async (
      tok: JapaneseToken,
      domKey: string,
      e: React.MouseEvent<HTMLElement>,
      cue?: TranscriptCue
    ) => {
      e.stopPropagation();
      if (captionScrollGestureRef.current.moved) {
        captionScrollGestureRef.current.moved = false;
        return;
      }
      // Do not trigger dictionary popup when user just dragged to select a sentence for AI explain
      const selText = window.getSelection()?.toString().trim() || '';
      if (selText.length > 0) return;
      if (prefs.pauseOnWordClick && isPlaying) {
        pausedByLookupRef.current = true;
        pausePlayback();
      }
      setSelectedTokenKey(domKey);
      const rect = e.currentTarget.getBoundingClientRect();
      const key = tok.lemma || tok.surface;
      const existingStatus = vocabMap[key]?.status ?? 'new';

      let dictResult: DictLookupResult;
      try {
        dictResult = await lookupWordInDictionaries(tok.lemma || tok.surface, {
          maxResults: 10,
        });
      } catch {
        dictResult = {
          queryText: tok.surface,
          matchedText: tok.surface,
          candidates: [tok.surface],
          entries: [],
          elapsedMs: 0,
        };
      }

      if (dictResult.entries.length === 0) {
        const msg = isJitendexReady
          ? tok.meaning || 'Kata belum ditemukan di Jitendex JP-ID.'
          : 'Klik "Pasang Jitendex JP-ID" di toolbar untuk mengaktifkan kamus JP→ID lengkap.';
        dictResult = {
          ...dictResult,
          matchedText: tok.surface,
          entries: [
            {
              expression: tok.lemma || tok.surface,
              reading: tok.reading || tok.surface,
              matchedSurface: tok.surface,
              dictId: 'philia-core',
              dictTitle: 'Core Lexicon (Philia)',
              dictPriority: 0,
              tags: tok.pos ? [tok.pos] : [],
              rules: [],
              score: 0,
              glossary: [msg],
              display: {
                info: [],
                senses: [
                  {
                    tags: tok.pos ? [tok.pos] : [],
                    glosses: [msg],
                    notes: [],
                    examples: [],
                    xrefs: [],
                  },
                ],
                notes: [],
                examples: [],
                xrefs: [],
              },
              pitches: typeof tok.pitchNum === 'number' ? [tok.pitchNum] : [],
              freqs: [],
            },
          ],
        };
      }

      const targetCue = cue ?? activeCue;
      const rawSentence = targetCue?.text?.trim() || '';
      const rawTranslation = targetCue?.translation?.trim() || '';
      const contextSentence =
        clipSentenceToTarget(rawSentence, [tok.surface, tok.lemma || '']) ||
        undefined;
      const sentenceTranslation =
        clipTranslationToSentence(rawTranslation, rawSentence, [
          tok.surface,
          tok.lemma || '',
        ]) || undefined;
      const sourceTitle = activeVideo?.title?.trim() || undefined;

      const stageR =
        isAnyFullscreen && !isRotatedLandscapeActive && playerStageRef.current
          ? playerStageRef.current.getBoundingClientRect()
          : null;
      const anchorRect = isRotatedLandscapeActive
        ? {
            top: viewportDims.w - rect.right,
            left: rect.top,
            bottom: viewportDims.w - rect.left,
            width: rect.height,
          }
        : stageR
          ? {
              top: rect.top - stageR.top,
              left: rect.left - stageR.left,
              bottom: rect.bottom - stageR.top,
              width: rect.width,
            }
          : {
              top: rect.top,
              left: rect.left,
              bottom: rect.bottom,
              width: rect.width,
            };

      setActiveLookup({
        result:
          contextSentence && contextSentence.includes(tok.surface)
            ? { ...dictResult, matchedText: tok.surface }
            : dictResult,
        anchorRect,
        selectedStatus: existingStatus,
        lookupKey: `${domKey}:${key}`,
        contextSentence,
        sentenceTranslation,
        sourceTitle,
        pictureSrc: captureActiveVideoPictureSrc(),
      });
    },
    [
      prefs.pauseOnWordClick,
      isPlaying,
      pausePlayback,
      vocabMap,
      isJitendexReady,
      activeCue,
      activeVideo?.title,
      captureActiveVideoPictureSrc,
      isAnyFullscreen,
      isRotatedLandscapeActive,
      viewportDims.w,
    ]
  );

  // English word lookup via built-in EN-IDict WTY+ [2026-12-25]
  const handleEnglishWordClick = useCallback(
    async (
      rawWord: string,
      domKey: string,
      e: React.MouseEvent<HTMLElement>,
      cue?: TranscriptCue
    ) => {
      e.stopPropagation();
      if (captionScrollGestureRef.current.moved) {
        captionScrollGestureRef.current.moved = false;
        return;
      }
      const selText = window.getSelection()?.toString().trim() || '';
      if (selText.length > 0) return;
      const cleanWord = rawWord
        .trim()
        .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9'’-]+$/g, '');
      if (!cleanWord) return;
      if (prefs.pauseOnWordClick && isPlaying) {
        pausedByLookupRef.current = true;
        pausePlayback();
      }
      setSelectedTokenKey(domKey);
      const rect = e.currentTarget.getBoundingClientRect();
      const existingStatus = vocabMap[cleanWord.toLowerCase()]?.status ?? 'new';

      let dictResult: DictLookupResult;
      try {
        dictResult = await lookupWordInDictionaries(cleanWord, {
          maxResults: 10,
          lang: 'en',
        });
      } catch {
        dictResult = {
          queryText: cleanWord,
          matchedText: cleanWord,
          candidates: [cleanWord],
          entries: [],
          elapsedMs: 0,
        };
      }

      if (dictResult.entries.length === 0) {
        const msg = isEnDictReady
          ? `Kata "${cleanWord}" belum ditemukan di EN-IDict WTY+.`
          : 'Klik "Pasang EN-IDict" di bar atas untuk mengaktifkan kamus Inggris→Indonesia bawaan.';
        dictResult = {
          ...dictResult,
          matchedText: cleanWord,
          entries: [
            {
              expression: cleanWord,
              reading: '',
              matchedSurface: cleanWord,
              dictId: 'philia-en-hint',
              dictTitle: 'EN-IDict WTY+',
              dictPriority: 0,
              tags: [],
              rules: [],
              score: 0,
              glossary: [msg],
              display: {
                info: [],
                senses: [
                  {
                    tags: [],
                    glosses: [msg],
                    notes: [],
                    examples: [],
                    xrefs: [],
                  },
                ],
                notes: [],
                examples: [],
                xrefs: [],
              },
              pitches: [],
              freqs: [],
            },
          ],
        };
      }

      const targetCue = cue ?? activeCue;
      const rawSentence = targetCue?.text?.trim() || '';
      const rawTranslation = targetCue?.translation?.trim() || '';
      const contextSentence =
        clipSentenceToTarget(rawSentence, [cleanWord]) || undefined;
      const sentenceTranslation =
        clipTranslationToSentence(rawTranslation, rawSentence, [cleanWord]) ||
        undefined;
      const sourceTitle = activeVideo?.title?.trim() || undefined;

      const stageR =
        isAnyFullscreen && !isRotatedLandscapeActive && playerStageRef.current
          ? playerStageRef.current.getBoundingClientRect()
          : null;
      const anchorRect = isRotatedLandscapeActive
        ? {
            top: viewportDims.w - rect.right,
            left: rect.top,
            bottom: viewportDims.w - rect.left,
            width: rect.height,
          }
        : stageR
          ? {
              top: rect.top - stageR.top,
              left: rect.left - stageR.left,
              bottom: rect.bottom - stageR.top,
              width: rect.width,
            }
          : {
              top: rect.top,
              left: rect.left,
              bottom: rect.bottom,
              width: rect.width,
            };

      setActiveLookup({
        result:
          contextSentence && contextSentence.includes(cleanWord)
            ? { ...dictResult, matchedText: cleanWord }
            : dictResult,
        anchorRect,
        selectedStatus: existingStatus,
        lookupKey: `${domKey}:${cleanWord.toLowerCase()}`,
        contextSentence,
        sentenceTranslation,
        sourceTitle,
        pictureSrc: captureActiveVideoPictureSrc(),
      });
    },
    [
      prefs.pauseOnWordClick,
      isPlaying,
      pausePlayback,
      vocabMap,
      isEnDictReady,
      activeCue,
      activeVideo?.title,
      captureActiveVideoPictureSrc,
      isAnyFullscreen,
      isRotatedLandscapeActive,
      viewportDims.w,
    ]
  );

  const closeActiveLookup = useCallback(() => {
    setActiveLookup(null);
    setSelectedTokenKey(null);
    setLookupAvoidRect(null);
    if (pausedByLookupRef.current && prefs.autoResumeAfterLookup) {
      pausedByLookupRef.current = false;
      resumePlayback();
    } else {
      pausedByLookupRef.current = false;
    }
  }, [prefs.autoResumeAfterLookup, resumePlayback]);

  useLayoutEffect(() => {
    if (!activeLookup || !isAnyFullscreen) {
      setLookupAvoidRect(null);
      return;
    }
    const targetEl = subtitleOverlayRef.current;
    if (!targetEl) {
      setLookupAvoidRect(null);
      return;
    }
    const r = targetEl.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setLookupAvoidRect(null);
      return;
    }
    if (isRotatedLandscapeActive) {
      setLookupAvoidRect({
        top: viewportDims.w - r.right,
        bottom: viewportDims.w - r.left,
        left: r.top,
        right: r.bottom,
      });
      return;
    }
    if (playerStageRef.current) {
      const stageR = playerStageRef.current.getBoundingClientRect();
      setLookupAvoidRect({
        top: r.top - stageR.top,
        bottom: r.bottom - stageR.top,
        left: r.left - stageR.left,
        right: r.right - stageR.left,
      });
      return;
    }
    setLookupAvoidRect(null);
  }, [
    activeLookup,
    isAnyFullscreen,
    isRotatedLandscapeActive,
    prefs.subtitleBottomOffsetPx,
    prefs.subtitleFontSize,
    prefs.showTranslation,
    prefs.showFurigana,
    activeCue?.id,
    viewportDims.w,
    viewportDims.h,
  ]);

  useEffect(() => {
    if (
      !activeLookup &&
      !subTypoOpen &&
      !fsSettingsOpen &&
      !maskEditing &&
      !(isAnyFullscreen && aiExplainOpenCueId) &&
      !isPseudoFullscreen
    ) {
      return;
    }
    const onEscCapture = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activeLookup) {
        e.preventDefault();
        e.stopPropagation();
        closeActiveLookup();
      } else if (subTypoOpen) {
        e.preventDefault();
        e.stopPropagation();
        setSubTypoOpen(false);
      } else if (fsSettingsOpen) {
        e.preventDefault();
        e.stopPropagation();
        setFsSettingsOpen(false);
      } else if (maskEditing) {
        e.preventDefault();
        e.stopPropagation();
        setMaskEditing(false);
      } else if (isAnyFullscreen && aiExplainOpenCueId) {
        e.preventDefault();
        e.stopPropagation();
        setAiExplainOpenCueId(null);
      } else if (isPseudoFullscreen) {
        e.preventDefault();
        e.stopPropagation();
        setIsPseudoFullscreen(false);
      }
    };
    document.addEventListener('keydown', onEscCapture, true);
    return () => document.removeEventListener('keydown', onEscCapture, true);
  }, [
    activeLookup,
    subTypoOpen,
    fsSettingsOpen,
    maskEditing,
    isAnyFullscreen,
    isPseudoFullscreen,
    aiExplainOpenCueId,
    closeActiveLookup,
  ]);

  const handleSetVocabStatus = useCallback(
    (lemma: string, status: VocabStatus) => {
      const next = setWordVocabStatus(lemma, status);
      setVocabMap({ ...next });
      setActiveLookup((prev) =>
        prev ? { ...prev, selectedStatus: status } : null
      );
      toast.success(
        status === 'known'
          ? `"${lemma}" ditandai Hafal`
          : status === 'learning'
            ? `"${lemma}" disimpan ke Kosakata`
            : `Status "${lemma}" diperbarui`
      );
    },
    []
  );

  const renderTokens = (cue: TranscriptCue, mode: 'caption' | 'list', isOverlay = false) => {
    const tokens = tokenizedCues.get(cue.id) ?? [];
    const isCueActive = Boolean(activeCue) && activeCue?.id === cue.id;
    // Highlight spoken word in caption dock (and only the single active list row).
    const enableWordFollow = prefs.highlightActiveReading && isCueActive;
    const highlightHex = prefs.activeHighlightColor || '#2dd4bf';
    const baseTextColor =
      prefs.subtitleTextColor && prefs.subtitleTextColor !== 'auto'
        ? prefs.subtitleTextColor
        : isOverlay
          ? '#f5f5f5'
          : isDarkMode
            ? '#f1f5f9'
            : '#0f172a';
    const furiganaTextColor =
      prefs.subtitleFuriganaColor && prefs.subtitleFuriganaColor !== 'auto'
        ? prefs.subtitleFuriganaColor
        : isOverlay
          ? '#e2e8f0'
          : undefined;
    const nowMs =
      (currentTimeSec + subtitleOffsetSec) * 1000 +
      ytLeadMs +
      wordHighlightOffsetMs;

    // Use pre-computed word ranges (zero string scanning on playback ticks).
    const wordRanges = enableWordFollow
      ? cueWordRangesMap.get(cue.id) ?? []
      : [];

    // When real word timings exist, stay locked on the exact window [startMs, endMs).
    // If a trailing word was capped during silence, turn off cleanly instead of holding.
    let activeWordWindow: { startChar: number; endChar: number; startMs: number; endMs: number } | null = null;
    if (wordRanges.length > 0) {
      activeWordWindow =
        wordRanges.find((r) => nowMs >= r.startMs && nowMs < r.endMs) ?? null;
    }

    // Clamped cue end time capped by natural speech pace so manual subtitles that
    // linger on screen for 6-10s don't crawl slowly across silence.
    const nextCue =
      isCueActive && activeCueIndex >= 0 && activeVideo
        ? activeVideo.cues[activeCueIndex + 1]
        : undefined;
    const rawCueEndMs = cue.startMs + Math.max(400, cue.durationMs || 2500);
    const effectiveEndMs =
      nextCue && nextCue.startMs > cue.startMs
        ? Math.min(rawCueEndMs, nextCue.startMs)
        : rawCueEndMs;
    const hasJapaneseChars = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/.test(
      cue.text
    );
    const estSpeechMs = hasJapaneseChars
      ? Math.max(
          700,
          cue.text.replace(/\s+/g, '').length * 190 +
            (cue.text.match(/[、。？！…,.?!]/g)?.length ?? 0) * 260
        )
      : Math.max(
          700,
          cue.text.split(/\s+/).filter(Boolean).length * 320 +
            (cue.text.match(/[,.?!;:]/g)?.length ?? 0) * 240
        );
    const clampedCueDurMs = Math.max(
      400,
      Math.min(effectiveEndMs - cue.startMs, Math.max(1200, estSpeechMs * 1.35))
    );
    const fallbackProgress =
      enableWordFollow && wordRanges.length === 0
        ? nowMs - cue.startMs > clampedCueDurMs
          ? -1
          : Math.max(0, Math.min(0.9999, (nowMs - cue.startMs) / clampedCueDurMs))
        : -1;
    if (!hasJapaneseChars) {
      const words = cue.text.split(/\s+/).filter(Boolean);
      const enWeights = words.map(
        (w) => Math.max(1, w.replace(/[^A-Za-z0-9]/g, '').length) + (/[,.?!;:]/.test(w) ? 1.8 : 0)
      );
      const enTotalW = enWeights.reduce((a, b) => a + b, 0);
      let enActiveFallbackIdx = -1;
      if (fallbackProgress >= 0 && enTotalW > 0) {
        let acc = 0;
        for (let k = 0; k < enWeights.length; k += 1) {
          acc += enWeights[k];
          if (fallbackProgress <= acc / enTotalW) {
            enActiveFallbackIdx = k;
            break;
          }
        }
      }
      let cursor = 0;
      return words.map((word, idx) => {
        const pos = cue.text.indexOf(word, cursor);
        const startChar = pos >= 0 ? pos : cursor;
        const endChar = startChar + word.length;
        cursor = endChar;

        const isSpeakingNow =
          wordRanges.length > 0
            ? Boolean(activeWordWindow) &&
              endChar > activeWordWindow!.startChar &&
              startChar < activeWordWindow!.endChar
            : idx === enActiveFallbackIdx;

        const domKey = `${mode}-${cue.id}-en-${idx}`;
        const selected = selectedTokenKey === domKey && Boolean(activeLookup);

        return (
          <span
            key={domKey}
            role="button"
            tabIndex={0}
            data-dict-word-trigger="true"
            data-active-word={isSpeakingNow ? 'true' : undefined}
            onMouseDown={(e) => {
              if (e.button === 1) e.preventDefault();
            }}
            onClick={(e) => {
              if (tapSyncMode && isCueActive) {
                e.stopPropagation();
                handleTapSyncWord(cue, startChar, endChar, word);
                return;
              }
              void handleEnglishWordClick(word, domKey, e, cue);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.currentTarget.click();
              }
            }}
            style={{
              color: isSpeakingNow ? highlightHex : baseTextColor,
              backgroundColor: isSpeakingNow
                ? `${highlightHex}28`
                : 'transparent',
              borderBottom: isSpeakingNow
                ? `2px solid ${highlightHex}`
                : '2px solid transparent',
            }}
            className={`inline-flex items-baseline rounded px-1 mr-1 select-text cursor-pointer transition-colors duration-150 ${
              selected ? 'bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] ring-1 ring-[var(--db-accent,var(--accent,#a8c7fa))]/40' : 'hover:opacity-90'
            } ${mode === 'caption' ? 'leading-[1.75]' : 'leading-[1.6]'}`}
          >
            {word}
          </span>
        );
      });
    }

    // Mora-weighted single active token fallback for manual Japanese captions
    // (which lack YouTube <s t="..."> per-word offsets): uses hiragana reading
    // length + natural punctuation pauses, highlighting ONLY the active word.
    let jpActiveFallbackIdx = -1;
    if (fallbackProgress >= 0 && tokens.length > 0) {
      const jpWeights = tokens.map((t) => {
        if (!t.isWord) {
          return /[、。？！…,.?!]/.test(t.surface) ? 1.8 : 0.25;
        }
        const moraLen = (t.reading || t.surface).replace(/\s+/g, '').length;
        return Math.max(1, moraLen);
      });
      const jpTotalW = jpWeights.reduce((a, b) => a + b, 0);
      if (jpTotalW > 0) {
        let acc = 0;
        for (let k = 0; k < jpWeights.length; k += 1) {
          acc += jpWeights[k];
          if (fallbackProgress <= acc / jpTotalW) {
            if (tokens[k].isWord) {
              jpActiveFallbackIdx = k;
            } else {
              // snap to nearest word token without temporary array allocations
              let prevW = -1;
              for (let p = k - 1; p >= 0; p -= 1) {
                if (tokens[p].isWord) {
                  prevW = p;
                  break;
                }
              }
              jpActiveFallbackIdx = prevW;
            }
            break;
          }
        }
      }
    }

    return tokens.map((tok, i) => {
      const tokStart = tok.start;
      const tokEnd = tok.end;

      const isSpeakingNow =
        wordRanges.length > 0
          ? Boolean(activeWordWindow) &&
            tok.isWord &&
            tokEnd > activeWordWindow!.startChar &&
            tokStart < activeWordWindow!.endChar
          : tok.isWord && i === jpActiveFallbackIdx;

      if (!tok.isWord) {
        return (
          <span
            key={`${cue.id}-${i}`}
            style={{ color: baseTextColor }}
            className={`inline px-0.5 border-b-2 border-transparent font-inherit ${
              mode === 'caption' ? 'leading-[inherit]' : 'leading-[1.75]'
            }`}
          >
            {tok.surface}
          </span>
        );
      }
      const domKey = `${mode}-${cue.id}-${i}`;
      const selected = selectedTokenKey === domKey && Boolean(activeLookup);
      const resolvedReading =
        tok.reading !== tok.surface
          ? tok.reading
          : dictReadingMap[tok.surface] || tok.surface;
      const showRuby =
        prefs.showFurigana &&
        hasKanji(tok.surface) &&
        resolvedReading !== tok.surface &&
        !hasKanji(resolvedReading);
      const accent = prefs.colorizeWords ? POS_ACCENT_MAP[tok.pos] : undefined;

      const tokenStyle: React.CSSProperties = {
        color: isSpeakingNow ? highlightHex : baseTextColor,
        ...(accent && !isSpeakingNow
          ? { borderBottom: `2px solid ${accent}80` }
          : !isSpeakingNow
            ? { borderBottom: '2px solid transparent' }
            : {}),
        ...(isSpeakingNow
          ? {
              backgroundColor: `${highlightHex}28`,
              borderBottom: `2px solid ${highlightHex}`,
            }
          : {}),
      };

      return (
        <span
          key={domKey}
          role="button"
          tabIndex={0}
          data-dict-word-trigger="true"
          data-active-word={isSpeakingNow ? 'true' : undefined}
          onMouseDown={(e) => {
            if (e.button === 1) e.preventDefault();
          }}
          onClick={(e) => {
            if (tapSyncMode && isCueActive) {
              e.stopPropagation();
              handleTapSyncWord(cue, tokStart, tokEnd, tok.surface);
              return;
            }
            handleWordClick(tok, domKey, e, cue);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.currentTarget.click();
            }
          }}
          style={tokenStyle}
          className={`${
            tok.surface.length <= 10 ? 'inline-block whitespace-nowrap' : 'inline'
          } rounded px-0.5 select-text cursor-pointer transition-colors duration-150 ${
            selected
              ? 'bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] ring-1 ring-[var(--db-accent,var(--accent,#a8c7fa))]/40'
              : isSpeakingNow
                ? ''
                : 'hover:bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))]'
          } ${mode === 'caption' ? 'leading-[inherit]' : 'leading-[1.75]'}`}
        >
          {showRuby ? (
            <ruby
              style={{ rubyPosition: 'over', whiteSpace: 'nowrap' }}
              className="ruby-align-center whitespace-nowrap"
            >
              {tok.surface}
              <rt
                style={{
                  letterSpacing: '0em',
                  fontSize: '0.52em',
                  ...(furiganaTextColor ? { color: furiganaTextColor } : {}),
                }}
                className="leading-none font-medium text-slate-600 dark:text-slate-300 select-none"
              >
                {resolvedReading}
              </rt>
            </ruby>
          ) : (
            tok.surface
          )}
        </span>
      );
    });
  };

  const handleRowSeek = useCallback(
    (startSec: number) => seekToSeconds(startSec, true),
    [seekToSeconds]
  );

  // Stable renderer for INACTIVE list rows so 59 of 60 rows skip re-render on 10Hz ticks.
  const renderStaticListTokens = useCallback(
    (cue: TranscriptCue) => {
      const tokens = tokenizedCues.get(cue.id) ?? [];
      const hasJapaneseChars = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/.test(
        cue.text
      );
      if (!hasJapaneseChars) {
        const words = cue.text.split(/\s+/).filter(Boolean);
        return words.map((word, idx) => {
          const domKey = `list-${cue.id}-en-${idx}`;
          const selected = selectedTokenKey === domKey && Boolean(activeLookup);
          return (
            <span
              key={domKey}
              role="button"
              tabIndex={0}
              data-dict-word-trigger="true"
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault();
              }}
              onClick={(e) => void handleEnglishWordClick(word, domKey, e, cue)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.currentTarget.click();
                }
              }}
              style={{ color: isDarkMode ? '#f1f5f9' : '#0f172a' }}
              className={`inline-flex items-baseline rounded px-1 mr-1 select-text cursor-pointer border-b-2 border-transparent leading-[1.6] ${
                selected ? 'bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] ring-1 ring-[var(--db-accent,var(--accent,#a8c7fa))]/40' : 'hover:opacity-90'
              }`}
            >
              {word}
            </span>
          );
        });
      }
      return tokens.map((tok, i) => {
        if (!tok.isWord) {
          return (
            <span
              key={`${cue.id}-${i}`}
              className={`inline px-0.5 border-b-2 border-transparent font-inherit leading-[1.75] ${
                isDarkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              {tok.surface}
            </span>
          );
        }
        const domKey = `list-${cue.id}-${i}`;
        const selected = selectedTokenKey === domKey && Boolean(activeLookup);
        const resolvedReading =
          tok.reading !== tok.surface
            ? tok.reading
            : dictReadingMap[tok.surface] || tok.surface;
        const showRuby =
          prefs.showFurigana &&
          hasKanji(tok.surface) &&
          resolvedReading !== tok.surface &&
          !hasKanji(resolvedReading);
        const accent = prefs.colorizeWords ? POS_ACCENT_MAP[tok.pos] : undefined;
        return (
          <span
            key={domKey}
            role="button"
            tabIndex={0}
            data-dict-word-trigger="true"
            onMouseDown={(e) => {
              if (e.button === 1) e.preventDefault();
            }}
            onClick={(e) => handleWordClick(tok, domKey, e, cue)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.currentTarget.click();
              }
            }}
            style={{
              color: isDarkMode ? '#f1f5f9' : '#0f172a',
              borderBottom: accent
                ? `2px solid ${accent}80`
                : '2px solid transparent',
            }}
            className={`inline rounded px-0.5 select-text cursor-pointer leading-[1.75] ${
              selected ? 'bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] ring-1 ring-[var(--db-accent,var(--accent,#a8c7fa))]/40' : 'hover:bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))]'
            }`}
          >
            {showRuby ? (
              <ruby style={{ rubyPosition: 'over' }} className="ruby-align-center">
                {tok.surface}
                <rt className="text-[0.58em] leading-none font-medium text-slate-600 dark:text-slate-300 select-none">
                  {resolvedReading}
                </rt>
              </ruby>
            ) : (
              tok.surface
            )}
          </span>
        );
      });
    },
    [
      tokenizedCues,
      isDarkMode,
      prefs.showFurigana,
      prefs.colorizeWords,
      dictReadingMap,
      selectedTokenKey,
      activeLookup,
      handleWordClick,
      handleEnglishWordClick,
    ]
  );

  // Shadowing microphone
  const toggleRecording = useCallback(async () => {
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
        setRecordedAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
    } catch {
      toast.error('Izin mikrofon tidak tersedia.');
    }
  }, [isRecording, recordedAudioUrl]);

  const vocabEntries = useMemo(() => {
    const q = vocabSearch.trim().toLowerCase();
    return Object.entries(vocabMap)
      .filter(([, entry]) =>
        vocabFilter === 'all' ? true : entry.status === vocabFilter
      )
      .filter(([word, entry]) => {
        if (!q) return true;
        return (
          word.toLowerCase().includes(q) ||
          (entry.customMeaning || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  }, [vocabMap, vocabFilter, vocabSearch]);

  const clozeItems = useMemo(() => {
    if (!activeVideo) return [];
    const saved = Object.keys(vocabMap).filter(
      (w) => vocabMap[w]?.status === 'learning' || vocabMap[w]?.status === 'due'
    );
    const out: Array<{ word: string; sentence: string; blanked: string }> = [];
    for (const word of saved) {
      const hit = activeVideo.cues.find((c) => c.text.includes(word));
      if (hit) {
        out.push({
          word,
          sentence: hit.text,
          blanked: hit.text.replace(word, '＿＿＿＿'),
        });
      }
      if (out.length >= 20) break;
    }
    return out;
  }, [activeVideo, vocabMap]);

  const summary = useMemo(
    () => computeWatchPracticeSummary(practiceLog),
    [practiceLog]
  );
  const maxMin = Math.max(1, ...summary.last7Days.map((d) => d.minutes));
  const missingTranslationCount = activeVideo
    ? activeVideo.cues.filter((c) => !c.translation).length
    : 0;

  const scrollWatchPageToTop = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    } catch {
      window.scrollTo(0, 0);
    }
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
    let node = watchRootRef.current?.parentElement ?? null;
    while (node && node !== document.documentElement) {
      if (node.scrollTop > 0) {
        node.scrollTop = 0;
      }
      node = node.parentElement;
    }
  }, []);

  useLayoutEffect(() => {
    if (browseMode || (!activeVideo && !localVideoUrl)) return;
    scrollWatchPageToTop();
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      scrollWatchPageToTop();
      raf2 = window.requestAnimationFrame(scrollWatchPageToTop);
    });
    const timer = window.setTimeout(scrollWatchPageToTop, 120);
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
    };
  }, [browseMode, activeVideo?.videoId, localVideoUrl, scrollResetNonce, scrollWatchPageToTop]);

  const fullscreenPortalTarget = isAnyFullscreen
    ? playerStageRef.current || portalContainer || (typeof document !== 'undefined' ? document.body : null)
    : portalContainer || (typeof document !== 'undefined' ? document.body : null);

  return (
    <div ref={watchRootRef} data-philia-watch-root="true" className="space-y-4">
      {/* Clean Flat Studio Top Bar */}
      <div
        className={`pb-4 flex flex-col gap-3 ${
          !browseMode && cleanMode && !aiExplainOpenCueId
            ? 'max-w-4xl mx-auto w-full'
            : ''
        }`}
        style={{ borderBottom: '1px solid var(--db-border)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {!browseMode && (
              <button
                type="button"
                onClick={() => setBrowseMode(true)}
                className="db-btn-secondary shrink-0"
                title="Kembali ke Beranda YouTube"
              >
                <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Beranda</span>
              </button>
            )}
            <Clapperboard
              className="w-4 h-4 shrink-0"
              strokeWidth={1.5}
              style={{ color: 'var(--db-ink-muted)' }}
            />
            <div className="min-w-0">
              <h1
                className="text-base sm:text-lg font-bold tracking-tight leading-tight"
                style={{ color: 'var(--db-ink)' }}
              >
                Video Immersion
              </h1>
              <p className="db-muted truncate max-w-[320px]">
                {activeVideo
                  ? activeVideo.title
                  : isEnMode
                    ? 'Transkrip & lookup EN-IDict ID'
                    : 'Transkrip & lookup Jitendex JP-ID'}
              </p>
            </div>
          </div>

          {/* Right utility controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="db-segmented">
              {LANG_CHOICES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  data-active={prefs.lang === c.id ? 'true' : 'false'}
                  onClick={() => handleSwitchLanguage(c.id)}
                  className="db-segmented-item"
                >
                  {c.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={ytBusy}
              onClick={() => {
                if (ytToken) {
                  clearStoredYouTubeToken();
                  setYtToken('');
                  setYtSubs([]);
                  setYtPlaylists([]);
                  toast.success('Akun YouTube diputuskan.');
                } else {
                  void handleConnectYouTube();
                }
              }}
              className="db-btn-secondary"
              title={
                ytToken
                  ? 'Klik untuk memutuskan koneksi YouTube'
                  : 'Login Google resmi untuk akses Subscriptions, Video Disukai, & Playlist YouTube'
              }
            >
              {ytBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <YouTubeIcon className="w-3.5 h-2.5 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {ytToken ? 'YT terhubung' : 'Login YouTube'}
              </span>
              {ytToken && <span className="db-status-dot" />}
            </button>

            <button
              type="button"
              disabled={dictInstalling || isActiveDictReady}
              onClick={() => void handleInstallActiveDict()}
              className="db-btn-secondary"
              title={
                isEnMode
                  ? 'Status kamus EN-IDict WTY+ [2026-12-25] (Inggris→Indonesia)'
                  : 'Status kamus Jitendex JP-ID 2026.12.21.0'
              }
            >
              <span
                className="db-status-dot"
                data-tone={isActiveDictReady ? undefined : 'warn'}
              />
              {dictInstalling
                ? `Pasang ${dictProgress?.pct ?? 1}%`
                : isActiveDictReady
                  ? isEnMode
                    ? 'EN-IDict ID'
                    : 'Jitendex ID'
                  : activeDictInstalled
                    ? isEnMode
                      ? 'Update EN-IDict'
                      : 'Update kamus'
                    : isEnMode
                      ? 'Pasang EN-IDict'
                      : 'Pasang kamus'}
            </button>

            <button
              type="button"
              onClick={() => {
                setDictSettingsTab('dict');
                setDictSettingsOpen(true);
              }}
              className="db-btn-secondary"
              title="Pengaturan tampilan kamus lookup"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Atur kamus</span>
            </button>
          </div>
        </div>

        {/* Full-width Search / URL bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSmartSubmit();
          }}
          className="w-full flex items-center gap-2 min-w-0"
        >
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--db-ink-muted)' }}
            />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Cari video atau tempel link YouTube..."
              className="db-input w-full !pl-9 !pr-9 text-ellipsis"
            />
            <button
              type="button"
              onClick={handlePasteClipboard}
              className="db-icon-btn w-7 h-7 absolute right-1 top-1/2 -translate-y-1/2"
              title="Tempel link"
            >
              <ClipboardPaste className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </div>
          <button
            type="submit"
            disabled={loading || searching}
            className="db-btn-secondary shrink-0 px-4"
          >
            {loading || searching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : extractYouTubeVideoId(urlInput) ? (
              'Muat'
            ) : (
              'Cari'
            )}
          </button>
        </form>
      </div>

      {/* BERANDA (YouTube-style Home Feed) vs WATCH STUDIO */}
      {browseMode ? (
        <div className="space-y-4">
          {/* Compact cozy Japanese dusk hero banner */}
          <div
            className="relative rounded-2xl overflow-hidden border bg-black min-h-[168px] sm:min-h-[195px] flex items-end p-4 sm:p-6"
            style={{ borderColor: 'var(--border-subtle, #333537)' }}
          >
            <picture>
              <source
                media="(max-width: 639px)"
                srcSet={`${import.meta.env.BASE_URL}images/video-immersion-hero-mobile.jpg?v=2`}
              />
              <img
                src={`${import.meta.env.BASE_URL}images/video-immersion-hero.jpg?v=5`}
                alt="Video Immersion"
                className="absolute inset-0 w-full h-full object-cover object-[50%_55%] sm:object-center"
              />
            </picture>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-black/15" />
            <div className="relative z-10 w-full flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-1 max-w-xl">
                <h2 className="text-lg sm:text-2xl font-bold text-white tracking-tight">
                  {prefs.lang === 'en'
                    ? 'Jelajah video Inggris dengan transkrip'
                    : 'Jelajah video Jepang dengan transkrip'}
                </h2>
                <p className="text-xs text-white/80">
                  Pilih video di bawah, cari di bar atas, atau putar file lokal.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeVideo && (
                  <button
                    type="button"
                    onClick={() => {
                      setBrowseMode(false);
                      setScrollResetNonce((n) => n + 1);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-medium px-3.5 py-2 backdrop-blur-md cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    Kembali ke Video
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => localVideoRef.current?.click()}
                  style={{
                    backgroundColor: 'var(--accent, #a8c7fa)',
                    color: 'var(--accent-on, #062e6f)',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl hover:brightness-105 text-xs font-semibold px-3.5 py-2 cursor-pointer transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Video Lokal
                </button>
                <button
                  type="button"
                  onClick={() => localSubRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-black/55 hover:bg-black/70 border border-white/20 text-white text-xs font-medium px-3.5 py-2 backdrop-blur-md cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Upload .srt/.vtt
                </button>
              </div>
            </div>
          </div>

          {/* Resume strip ("Lanjutkan menonton") — filtered to active language */}
          {(() => {
            const langHistory = history
              .filter((v) => matchesTargetLanguage(v, prefs.lang))
              .slice(0, 4);
            if (langHistory.length === 0) return null;
            return (
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Lanjutkan Menonton
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {langHistory.map((v) => (
                  <div
                    key={v.videoId}
                    onClick={() => handleOpenSavedVideo(v)}
                    className="group card-pro rounded-xl overflow-hidden flex items-center gap-2.5 p-2 hover:border-[var(--db-border,var(--border-subtle,#333537))] cursor-pointer transition"
                  >
                    <div className="relative w-20 aspect-video rounded-lg overflow-hidden bg-[var(--bg-elevated,#282a2c)] shrink-0">
                      <img
                        src={v.thumbnailUrl}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 py-0.5 text-[9px] tabular-nums text-white">
                        {formatTimestamp(v.lastPositionSec)}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold line-clamp-2 leading-snug text-slate-900 dark:text-white">
                        {v.title}
                      </div>
                      <div
                        style={{ color: 'var(--app-accent-primary, #38bdf8)' }}
                        className="text-[10px] font-semibold mt-0.5"
                      >
                        {v.cues.length > 0 ? `${v.cues.length} baris sub` : 'Buka video'}
                      </div>
                    </div>
                  </div>
                ))}
                </div>
              </div>
            );
          })()}

          {/* Category filter pills + Followed Channels (YouTube-style single row!) */}
          <div className="flex items-center gap-2">
            <div
              onWheel={(e) => {
                const el = e.currentTarget;
                if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  el.scrollLeft += e.deltaY;
                }
              }}
              className="flex flex-1 min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-1.5 pt-0.5 scrollbar-thin"
            >
              <button
                type="button"
                onClick={() => handleLoadReadyCatalog(prefs.lang, true)}
                title="Video terverifikasi yang transkripnya sudah siap instan di semua perangkat"
                style={
                  activeCategory === 'Siap Instan'
                    ? {
                        backgroundColor: 'var(--accent, #a8c7fa)',
                        borderColor: 'var(--accent, #a8c7fa)',
                        color: 'var(--accent-on, #062e6f)',
                      }
                    : {
                        backgroundColor: 'var(--bg-surface, #1e1f20)',
                        borderColor: 'var(--border-subtle, #333537)',
                        color: 'var(--text-primary, #e3e3e3)',
                      }
                }
                className="shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium border transition cursor-pointer hover:opacity-90"
              >
                ✓ Siap Instan ({cloudCatalogCounts[prefs.lang] ?? CURATED_VIDEOS_BY_LANG[prefs.lang].length})
              </button>
              {ytToken && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleLoadYtSubscriptions()}
                    style={
                      activeCategory === 'Subscriptions'
                        ? {
                            backgroundColor: 'var(--accent, #a8c7fa)',
                            borderColor: 'var(--accent, #a8c7fa)',
                            color: 'var(--accent-on, #062e6f)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface, #1e1f20)',
                            borderColor: 'var(--border-subtle, #333537)',
                            color: 'var(--text-primary, #e3e3e3)',
                          }
                    }
                    className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium border transition cursor-pointer hover:opacity-90"
                  >
                    <YouTubeIcon className="w-3.5 h-2.5 shrink-0" />
                    Subscriptions
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLoadYtLiked()}
                    style={
                      activeCategory === 'Disukai'
                        ? {
                            backgroundColor: 'var(--accent, #a8c7fa)',
                            borderColor: 'var(--accent, #a8c7fa)',
                            color: 'var(--accent-on, #062e6f)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface, #1e1f20)',
                            borderColor: 'var(--border-subtle, #333537)',
                            color: 'var(--text-primary, #e3e3e3)',
                          }
                    }
                    className="shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium border transition cursor-pointer hover:opacity-90"
                  >
                    Disukai
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLoadYtPlaylists()}
                    style={
                      activeCategory === 'Playlist'
                        ? {
                            backgroundColor: 'var(--accent, #a8c7fa)',
                            borderColor: 'var(--accent, #a8c7fa)',
                            color: 'var(--accent-on, #062e6f)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface, #1e1f20)',
                            borderColor: 'var(--border-subtle, #333537)',
                            color: 'var(--text-primary, #e3e3e3)',
                          }
                    }
                    className="shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium border transition cursor-pointer hover:opacity-90"
                  >
                    Playlist
                  </button>
                </>
              )}
              {activeCategories.map((cat) => {
                const isActive = activeCategory === cat.label;
                return (
                  <button
                    key={cat.label}
                    type="button"
                    onClick={() => {
                      setUrlInput('');
                      if (cat.label === 'Semua') {
                        void handleLoadMyFeed({ shuffle: true });
                        return;
                      }
                      void handleSearchYouTube(cat.query, {
                        categoryLabel: cat.label,
                        openHome: true,
                      });
                    }}
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--accent, #a8c7fa)',
                            borderColor: 'var(--accent, #a8c7fa)',
                            color: 'var(--accent-on, #062e6f)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface, #1e1f20)',
                            borderColor: 'var(--border-subtle, #333537)',
                            color: 'var(--text-primary, #e3e3e3)',
                          }
                    }
                    className="shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium border transition cursor-pointer hover:opacity-90"
                  >
                    {cat.label}
                  </button>
                );
              })}
              {browseQueryLabel && (
                <span
                  style={{
                    backgroundColor: 'var(--app-accent-soft, rgba(56,189,248,0.16))',
                    borderColor: 'var(--app-accent-border, rgba(56,189,248,0.35))',
                    color: 'var(--app-accent-light, #7dd3fc)',
                  }}
                  className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold"
                >
                  Hasil: &ldquo;{browseQueryLabel}&rdquo;
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={searching}
              onClick={handleRefreshRandomFeed}
              title={
                activeCategory
                  ? `Muat ulang kategori ${activeCategory}`
                  : browseQueryLabel
                    ? `Muat ulang hasil "${browseQueryLabel}"`
                    : 'Cari media acak lain seperti beranda YouTube'
              }
              className="inline-flex items-center gap-1 pl-2.5 py-1 border-l border-slate-200/70 dark:border-[var(--border-subtle,#333537)]/70 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white disabled:opacity-60 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${searching ? 'animate-spin' : ''}`} />
              Muat ulang
            </button>
          </div>

          {/* Personal YouTube Playlists picker when Playlist tab active */}
          {activeCategory === 'Playlist' && ytPlaylists.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {ytPlaylists.map((pl) => (
                <button
                  key={pl.playlistId}
                  type="button"
                  onClick={() => void handleOpenYtPlaylist(pl)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/80 hover:border-red-500/50 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <span className="truncate max-w-[180px]">{pl.title}</span>
                  <span className="text-[10px] tabular-nums text-slate-400">
                    {pl.itemCount}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Personal YouTube Subscriptions strip */}
          {activeCategory === 'Subscriptions' && ytSubs.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {ytSubs.map((s) => (
                <button
                  key={s.channelId}
                  type="button"
                  onClick={() =>
                    void handleSearchYouTube(s.title, { openHome: true })
                  }
                  className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-[var(--border-subtle,#333537)] bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/80 hover:border-red-500/50 pl-1 pr-3 py-1 text-xs font-semibold cursor-pointer"
                >
                  {s.thumbnailUrl && (
                    <img
                      src={s.thumbnailUrl}
                      alt=""
                      className="w-5 h-5 rounded-full object-cover"
                    />
                  )}
                  <span className="truncate max-w-[140px]">{s.title}</span>
                </button>
              ))}
            </div>
          )}

          {/* Followed channels strip */}
          {favChannels.length > 0 && (
            <div
              onWheel={(e) => {
                const el = e.currentTarget;
                if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  el.scrollLeft += e.deltaY;
                }
              }}
              className="flex flex-nowrap items-center gap-1.5 text-[11px] overflow-x-auto pb-1.5 pt-0.5 scrollbar-thin"
            >
              <span className="shrink-0 whitespace-nowrap font-semibold text-slate-500 dark:text-slate-400 mr-1">
                Channel favorit:
              </span>
              {favChannels.map((ch) => (
                <span
                  key={ch}
                  className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)] border border-slate-200 dark:border-[var(--border-subtle,#333537)] pl-2.5 pr-1 py-0.5 text-slate-700 dark:text-slate-200"
                >
                  <button
                    type="button"
                    onClick={() =>
                      void handleSearchYouTube(ch, { openHome: true })
                    }
                    className="hover:text-[var(--db-accent,var(--accent,#a8c7fa))] font-semibold cursor-pointer"
                  >
                    {ch}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFollowChannel(ch)}
                    title={`Hapus ${ch}`}
                    className="p-0.5 rounded-full text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => {
                  setFavChannels([]);
                  saveFavoriteChannels([]);
                  toast.success('Daftar channel favorit dibersihkan.');
                }}
                title="Bersihkan semua channel favorit"
                className="shrink-0 whitespace-nowrap ml-1 text-[10px] font-semibold text-slate-400 hover:text-rose-500 cursor-pointer px-1.5 py-0.5 rounded-full transition-colors"
              >
                Bersihkan
              </button>
            </div>
          )}

          {/* YouTube-style 4-column video grid */}
          {searching ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="card-pro rounded-2xl overflow-hidden animate-pulse"
                >
                  <div className="aspect-video bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)]" />
                  <div className="p-3 space-y-2">
                    <div className="h-3.5 w-4/5 rounded bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)]" />
                    <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)]" />
                  </div>
                </div>
              ))}
            </div>
          ) : browseError ? (
            <div className="card-pro rounded-2xl p-8 text-center space-y-3">
              <Subtitles className="w-8 h-8 mx-auto text-amber-500" />
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Beranda YouTube belum bisa dimuat
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {browseError}
              </p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleSearchYouTube(activeCategories[0].query, {
                      categoryLabel: 'Semua',
                      openHome: true,
                    })
                  }
                  className="rounded-xl bg-[var(--db-accent,var(--accent,#a8c7fa))] hover:bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] text-xs font-bold px-4 py-2 cursor-pointer"
                >
                  Coba Lagi
                </button>
                <button
                  type="button"
                  onClick={() => localVideoRef.current?.click()}
                  className="rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] text-xs font-bold px-4 py-2 cursor-pointer"
                >
                  Putar Video Lokal
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {searchResults.slice(0, gridVisibleCount).map((v) => {
                const isFollowed = favChannels.some(
                  (c) => c.toLowerCase() === (v.channel || '').toLowerCase()
                );
                return (
                  <div
                    key={v.videoId}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setUrlInput(
                        `https://www.youtube.com/watch?v=${v.videoId}`
                      );
                      void handleLoadYouTube(v.videoId);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setUrlInput(
                          `https://www.youtube.com/watch?v=${v.videoId}`
                        );
                        void handleLoadYouTube(v.videoId);
                      }
                    }}
                    className="group card-pro rounded-2xl overflow-hidden text-left hover:border-[var(--db-border,var(--border-subtle,#333537))] hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[var(--bg-surface,#1e1f20)]">
                      <img
                        src={v.thumbnailUrl}
                        alt={v.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {v.durationText && (
                        <span className="absolute bottom-2 right-2 rounded-md bg-black/85 px-1.5 py-0.5 text-[10px] tabular-nums font-bold text-white">
                          {v.durationText}
                        </span>
                      )}
                      <div className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-black/30 flex items-center justify-center transition-opacity">
                        <span className="w-11 h-11 rounded-full bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] flex items-center justify-center shadow-xl">
                          <Play className="w-5 h-5 fill-slate-950 ml-0.5" />
                        </span>
                      </div>
                    </div>
                    <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
                      <h3 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug group-hover:text-[var(--db-accent,var(--accent,#a8c7fa))] dark:group-hover:text-[var(--db-accent,var(--accent,#a8c7fa))] transition-colors">
                        {v.title}
                      </h3>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {v.channel}
                          </div>
                          {(v.viewsText || v.publishedText) && (
                            <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                              {[v.viewsText, v.publishedText].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                        {v.channel && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFollowChannel(v.channel);
                            }}
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border transition cursor-pointer ${
                              isFollowed
                                ? 'bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] border-[var(--db-border,var(--border-subtle,#333537))] text-[var(--db-accent,var(--accent,#a8c7fa))] dark:text-[var(--db-accent,var(--accent,#a8c7fa))]'
                                : 'bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)] border-slate-300 dark:border-[var(--border-subtle,#333537)] text-slate-600 dark:text-slate-300 hover:border-[var(--db-border,var(--border-subtle,#333537))] hover:text-[var(--db-accent,var(--accent,#a8c7fa))]'
                            }`}
                          >
                            {isFollowed ? 'Diikuti' : '+ Ikuti'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>
              {(searchResults.length > gridVisibleCount || searchContinuation) && (
                <div className="flex justify-center gap-2 pt-1">
                  {searchResults.length > gridVisibleCount ? (
                    <button
                      type="button"
                      onClick={() => setGridVisibleCount((n) => n + 24)}
                      className="rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/80 hover:border-[var(--db-border,var(--border-subtle,#333537))] hover:text-[var(--db-accent,var(--accent,#a8c7fa))] px-5 py-2 text-xs font-bold cursor-pointer transition"
                    >
                      Tampilkan 24 lagi (sisa {searchResults.length - gridVisibleCount})
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={loadingMoreSearch}
                      onClick={() => void handleLoadMoreYouTube()}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/80 hover:border-[var(--app-accent-border)] hover:text-[var(--app-accent-text)] px-5 py-2 text-xs font-bold cursor-pointer transition disabled:opacity-60"
                    >
                      {loadingMoreSearch && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      {loadingMoreSearch
                        ? 'Memuat...'
                        : 'Muat lebih banyak dari YouTube'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
      /* Main Split Workspace (or Centered Focus Mode, shifting left when Tanya AI opens) */
      <div
        className={
          cleanMode && !aiExplainOpenCueId
            ? 'max-w-4xl mx-auto space-y-3'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start lg:items-stretch'
        }
      >
        {/* LEFT: Video Player + Caption Dock */}
        <div
          className={
            cleanMode && !aiExplainOpenCueId
              ? 'space-y-3 min-w-0'
              : 'lg:col-span-7 space-y-3 min-w-0'
          }
        >
          <div
            ref={playerStageRef}
            data-philia-watch-stage="true"
            onMouseMove={(e) => {
              if (
                isAnyFullscreen &&
                !isMobileViewport &&
                isPlaying &&
                (Math.abs(e.movementX) > 0 || Math.abs(e.movementY) > 0)
              ) {
                bumpFsControls();
              }
            }}
            style={
              isRotatedLandscapeActive
                ? {
                    position: 'fixed',
                    top: '50%',
                    left: '50%',
                    width: '100dvh',
                    height: '100dvw',
                    transform: 'translate(-50%, -50%) rotate(90deg)',
                    transformOrigin: 'center center',
                    zIndex: 99999,
                    backgroundColor: '#000',
                    borderRadius: 0,
                    margin: 0,
                    padding: 0,
                  }
                : isPseudoFullscreen
                  ? {
                      position: 'fixed',
                      inset: 0,
                      width: '100dvw',
                      height: '100dvh',
                      zIndex: 99999,
                      backgroundColor: '#000',
                      borderRadius: 0,
                      margin: 0,
                      padding: 0,
                    }
                  : undefined
            }
            className={
              isPseudoFullscreen
                ? 'flex items-center justify-center overflow-hidden bg-black'
                : isPhiliaFullscreen
                  ? 'relative w-screen h-screen bg-black flex items-center justify-center overflow-hidden'
                  : 'relative rounded-2xl overflow-hidden border border-slate-200 dark:border-[var(--border-subtle,#333537)] bg-[var(--bg-page,#131314)] shadow-sm'
            }
          >
            {localVideoUrl ? (
              <div
                className={
                  isLandscapeLayout
                    ? 'relative w-full h-full bg-black'
                    : isAnyFullscreen
                      ? 'relative aspect-video w-full bg-black'
                      : `relative aspect-video w-full mx-auto bg-black ${
                          cleanMode && !aiExplainOpenCueId ? 'max-h-[62vh]' : 'max-h-[52vh]'
                        }`
                }
              >
                <video
                  ref={htmlVideoRef}
                  src={localVideoUrl}
                  controls={!isAnyFullscreen}
                  controlsList="nofullscreen"
                  onLoadedMetadata={(e) => {
                    if (Number.isFinite(e.currentTarget.duration)) {
                      setVideoDurationSec(e.currentTarget.duration);
                    }
                  }}
                  onLoadedData={(e) => {
                    captureLocalVideoFrame(e.currentTarget, localVideoUrl, 1);
                  }}
                  onTimeUpdate={(e) => {
                    const t = e.currentTarget.currentTime;
                    setCurrentTimeSec(t);
                    if (t >= 2) {
                      captureLocalVideoFrame(e.currentTarget, localVideoUrl, 2);
                    }
                  }}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onRateChange={(e) =>
                    updatePrefs({
                      playbackRate: e.currentTarget.playbackRate,
                    })
                  }
                  className="w-full h-full object-contain"
                />
              </div>
            ) : isEmbeddableYouTube && activeVideo ? (
              <div
                className={
                  isLandscapeLayout
                    ? 'relative z-0 w-full h-full bg-black overflow-hidden'
                    : isAnyFullscreen
                      ? 'relative z-0 aspect-video w-full bg-black overflow-hidden'
                      : 'relative z-0 aspect-video w-full max-h-[52vh] mx-auto bg-[var(--bg-page,#131314)] overflow-hidden'
                }
              >
                <div
                  ref={ytHostRef}
                  className="absolute inset-0 z-0 w-full h-full [&>div]:w-full [&>div]:h-full [&>div>iframe]:w-full [&>div>iframe]:h-full [&>div>iframe]:border-0"
                />

                {/* In-app Pause (after 5s) / Ended (instant) overlay — hidden during lookup, popovers, or fullscreen */}
                {!dismissedPauseOverlay &&
                  !activeLookup &&
                  !subTypoOpen &&
                  !fsSettingsOpen &&
                  !isAnyFullscreen &&
                  (ytPlayerState === 0 || (ytPlayerState === 2 && pauseDelayElapsed)) && (() => {
                  const activeId = activeVideo.videoId;
                  const seen = new Set<string>([activeId]);
                  const suggestions: Array<{
                    videoId: string;
                    title: string;
                    channel: string;
                    durationText: string;
                    thumbnailUrl: string;
                  }> = [];

                  const pushItem = (item: YouTubeSearchResult) => {
                    if (!item.videoId || seen.has(item.videoId) || suggestions.length >= 8) return;
                    seen.add(item.videoId);
                    suggestions.push({
                      videoId: item.videoId,
                      title: item.title,
                      channel: item.channel,
                      durationText: item.durationText,
                      thumbnailUrl: item.thumbnailUrl || getYouTubeThumbnailUrl(item.videoId),
                    });
                  };

                  // 1) Real related episodes/videos fetched for the currently playing title
                  relatedVideos.forEach(pushItem);

                  // 2) Fallback ONLY to same-series / same-channel local matches (never unrelated random videos)
                  if (suggestions.length === 0 && !loadingRelatedVideos) {
                    const activeTitle = activeVideo.title || '';
                    const seriesMatch =
                      activeTitle.match(/《([^》]{2,48})》/) ||
                      activeTitle.match(/「([^」]{2,48})」/) ||
                      activeTitle.match(/『([^』]{2,48})』/);
                    const seriesKey = (seriesMatch?.[1] || '').trim().toLowerCase();
                    const activeSearchMeta = searchResults.find((v) => v.videoId === activeId);
                    const channelKey = (activeSearchMeta?.channel || '').trim().toLowerCase();
                    const matchedLocal = searchResults.filter((v) => {
                      const lt = (v.title || '').toLowerCase();
                      const lc = (v.channel || '').toLowerCase();
                      return (
                        (seriesKey && lt.includes(seriesKey)) ||
                        (channelKey && lc === channelKey)
                      );
                    });
                    rankRelatedVideos(
                      matchedLocal,
                      activeId,
                      activeTitle,
                      activeSearchMeta?.channel
                    ).forEach(pushItem);
                  }

                  const isEnded = ytPlayerState === 0;
                  return (
                    <div
                      onClick={() => setDismissedPauseOverlay(true)}
                      className="watch-pause-overlay absolute inset-0 z-20 flex flex-col justify-between gap-2 p-2.5 sm:p-4 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          onClick={(e) => e.stopPropagation()}
                          className="watch-pause-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] sm:text-[10.5px] font-medium shrink-0 cursor-default"
                        >
                          {isEnded ? 'Video selesai' : 'Video dijeda'}
                        </span>

                        {(suggestions.length > 0 || loadingRelatedVideos) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDismissedPauseOverlay(false);
                              if (isEnded) seekToSeconds(0, true);
                              else resumePlayback();
                            }}
                            style={{
                              backgroundColor: 'var(--accent, #a8c7fa)',
                              color: 'var(--accent-on, #062e6f)',
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg hover:brightness-105 font-semibold text-[11px] sm:text-xs px-3.5 sm:px-5 py-1.5 sm:py-2 transition cursor-pointer shrink-0"
                          >
                            {isEnded ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Putar Ulang</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span>Lanjutkan</span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDismissedPauseOverlay(true);
                          }}
                          title="Tutup overlay untuk melihat frame & kontrol YouTube"
                          aria-label="Tutup overlay"
                          className="watch-pause-icon-btn p-1.5 rounded-full cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {suggestions.length > 0 ? (
                        <PausedRelatedCarousel
                          suggestions={suggestions}
                          onSelectVideo={(videoId) => {
                            setDismissedPauseOverlay(false);
                            setUrlInput(`https://www.youtube.com/watch?v=${videoId}`);
                            void handleLoadYouTube(videoId);
                          }}
                        />
                      ) : loadingRelatedVideos ? (
                        <div
                          className="flex items-center justify-center gap-2 text-xs py-4"
                          style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                        >
                          <Loader2
                            className="w-4 h-4 animate-spin"
                            style={{ color: 'var(--accent, #a8c7fa)' }}
                          />
                          <span>Memuat episode &amp; video terkait...</span>
                        </div>
                      ) : (
                        <div className="flex-1 flex items-center justify-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDismissedPauseOverlay(false);
                              if (isEnded) seekToSeconds(0, true);
                              else resumePlayback();
                            }}
                            style={{
                              backgroundColor: 'var(--accent, #a8c7fa)',
                              color: 'var(--accent-on, #062e6f)',
                            }}
                            className="inline-flex items-center gap-2 rounded-full hover:brightness-105 font-bold text-xs sm:text-sm px-5 py-2.5 shadow-lg transition cursor-pointer"
                          >
                            {isEnded ? (
                              <>
                                <RotateCcw className="w-4 h-4" />
                                <span>Putar Ulang</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-4 h-4 fill-current" />
                                <span>Lanjutkan</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : (
              /* Empty watch stage */
              <div className="relative aspect-video w-full overflow-hidden bg-black flex flex-col items-center justify-end p-5 sm:p-8 text-center">
                <picture>
                  <source
                    media="(max-width: 639px)"
                    srcSet={`${import.meta.env.BASE_URL}images/video-immersion-hero-mobile.jpg?v=2`}
                  />
                  <img
                    src={`${import.meta.env.BASE_URL}images/video-immersion-hero.jpg?v=5`}
                    alt="Video Immersion"
                    className="absolute inset-0 w-full h-full object-cover object-[50%_55%] sm:object-center scale-[1.01] transition-transform duration-700"
                  />
                </picture>
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />

                {/* Bottom glass content dock */}
                <div className="relative z-10 w-full max-w-lg rounded-2xl bg-black/55 border border-white/15 backdrop-blur-md p-4 sm:p-5 space-y-3 shadow-2xl">
                  <div className="space-y-1">
                    <h2 className="text-base sm:text-xl font-bold text-white tracking-tight">
                      Mulai sesi Video Immersion
                    </h2>
                    <p className="text-xs text-white/80 leading-relaxed">
                      Tempel link YouTube di bar atas atau putar file lokal.
                    </p>
                  </div>

                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleOpenSavedVideo(history[0])}
                      className="w-full flex items-center gap-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 p-2 text-left transition cursor-pointer"
                    >
                      <img
                        src={history[0].thumbnailUrl}
                        alt=""
                        className="w-16 h-10 rounded-lg object-cover bg-[var(--bg-elevated,#282a2c)] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-semibold text-[var(--db-accent,var(--accent,#a8c7fa))] uppercase tracking-wider">
                          Lanjutkan · {formatTimestamp(history[0].lastPositionSec)}
                        </div>
                        <div className="text-xs font-bold text-white truncate">
                          {history[0].title}
                        </div>
                      </div>
                      <span className="w-8 h-8 rounded-lg bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] flex items-center justify-center shrink-0">
                        <Play className="w-4 h-4 fill-slate-950 ml-0.5" />
                      </span>
                    </button>
                  )}

                  <div className="flex flex-wrap justify-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => localVideoRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--db-accent,var(--accent,#a8c7fa))] hover:bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] text-xs font-extrabold px-4 py-2 transition shadow-lg shadow-none cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Video Lokal
                    </button>
                    <button
                      type="button"
                      onClick={() => localSubRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold px-4 py-2 transition cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Upload .srt / .vtt
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Transparent Fullscreen Touch Shield (blocks accidental YouTube timeline/double-tap seek & toggles HUD on single tap anytime) */}
            {isAnyFullscreen && (isEmbeddableYouTube || Boolean(localVideoUrl)) && (
              <div
                data-philia-touch-shield="true"
                className="absolute inset-0 z-[12] bg-transparent touch-none select-none"
                onPointerDown={(e) => {
                  if (e.button !== 0 && e.pointerType === 'mouse') return;
                  shieldTapRef.current = { x: e.clientX, y: e.clientY, active: true };
                }}
                onPointerMove={(e) => {
                  const s = shieldTapRef.current;
                  if (!s || !s.active) return;
                  if (Math.hypot(e.clientX - s.x, e.clientY - s.y) >= 10) {
                    s.active = false;
                  }
                }}
                onPointerUp={(e) => {
                  const s = shieldTapRef.current;
                  shieldTapRef.current = null;
                  if (!s || !s.active) return;
                  e.stopPropagation();
                  if (activeLookup) {
                    closeActiveLookup();
                  } else if (subTypoOpen || fsSettingsOpen) {
                    setSubTypoOpen(false);
                    setFsSettingsOpen(false);
                  } else if (!maskEditing) {
                    if (fsControlsVisible) hideFsControlsNow();
                    else bumpFsControls();
                  }
                }}
                onPointerCancel={() => {
                  shieldTapRef.current = null;
                }}
                onDoubleClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              />
            )}

            {/* Draggable / Resizable Subtitle Mask (covers hardsubs) */}
            {(prefs.subtitleMaskEnabled || maskEditing) && (() => {
              const mr = maskDragRect ?? prefs.subtitleMaskRect;
              return (
                <div
                  onPointerDown={(e) => startMaskDrag(e, 'move')}
                  style={{
                    left: `${mr.left * 100}%`,
                    top: `${mr.top * 100}%`,
                    width: `${mr.width * 100}%`,
                    height: `${mr.height * 100}%`,
                    backdropFilter:
                      prefs.subtitleMaskMode === 'blur'
                        ? `blur(${prefs.subtitleMaskBlur}px)`
                        : undefined,
                    WebkitBackdropFilter:
                      prefs.subtitleMaskMode === 'blur'
                        ? `blur(${prefs.subtitleMaskBlur}px)`
                        : undefined,
                    backgroundColor:
                      prefs.subtitleMaskMode === 'solid'
                        ? 'rgba(19, 19, 20, 0.90)'
                        : 'rgba(19, 19, 20, 0.16)',
                    outlineColor: maskEditing ? 'var(--accent, #a8c7fa)' : undefined,
                  }}
                  className={`absolute rounded-md ${
                    maskEditing
                      ? 'z-[42] pointer-events-auto touch-none cursor-move outline outline-2'
                      : 'z-[15] pointer-events-none'
                  }`}
                >
                  {maskEditing && (
                    <>
                      {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((dir) => {
                        const posCls: Record<string, string> = {
                          nw: '-top-1.5 -left-1.5 cursor-nwse-resize',
                          n: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
                          ne: '-top-1.5 -right-1.5 cursor-nesw-resize',
                          e: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize',
                          se: '-bottom-1.5 -right-1.5 cursor-nwse-resize',
                          s: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
                          sw: '-bottom-1.5 -left-1.5 cursor-nesw-resize',
                          w: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize',
                        };
                        return (
                          <span
                            key={dir}
                            onPointerDown={(e) => startMaskDrag(e, dir)}
                            style={{
                              backgroundColor: 'var(--accent, #a8c7fa)',
                              borderColor: 'var(--accent-on, #062e6f)',
                            }}
                            className={`absolute w-3 h-3 rounded-full border-2 ${posCls[dir]}`}
                          />
                        );
                      })}
                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{
                          backgroundColor: 'var(--bg-surface, #1e1f20)',
                          borderColor: 'var(--border-subtle, #333537)',
                        }}
                        className={`absolute ${
                          mr.top < 0.14 ? 'top-2' : '-top-10'
                        } left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-lg border px-2 py-1 shadow-xl whitespace-nowrap`}
                      >
                        <button
                          type="button"
                          onClick={() => applyAndSaveMask(DEFAULT_WATCH_MASK_RECT)}
                          style={{
                            backgroundColor: 'var(--bg-elevated, #282a2c)',
                            color: 'var(--text-primary, #e3e3e3)',
                          }}
                          className="px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer"
                        >
                          Reset
                        </button>
                        <button
                          type="button"
                          onClick={() => setMaskEditing(false)}
                          style={{
                            backgroundColor: 'var(--accent, #a8c7fa)',
                            color: 'var(--accent-on, #062e6f)',
                          }}
                          className="px-2.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer"
                        >
                          Selesai
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {/* Interactive Subtitle Overlay directly over the video */}
            {(prefs.subtitleOverlayOnVideo || isAnyFullscreen) &&
              !prefs.hideSubtitle &&
              activeVideo &&
              activeCue && (() => {
                const effH = isRotatedLandscapeActive ? viewportDims.w : viewportDims.h;
                const isCompactOverlay =
                  isAnyFullscreen && (isRotatedLandscapeActive || effH < 500);
                const jpCharLen = (activeCue.text || '').replace(/\s+/g, '').length;
                const aaScale =
                  prefs.subtitleFontSize / DEFAULT_WATCH_PREFS.subtitleFontSize;
                const baseCompactJp =
                  jpCharLen <= 18
                    ? Math.min(22, Math.max(17, effH * 0.046))
                    : jpCharLen <= 30
                      ? Math.min(18.5, Math.max(14.5, effH * 0.039))
                      : Math.min(16, Math.max(12.5, effH * 0.034));
                const overlayJpFontSize = isCompactOverlay
                  ? prefs.subtitleSingleLine
                    ? Math.round(Math.min(44, Math.max(16, prefs.subtitleFontSize * 0.95)) * 10) / 10
                    : Math.round(Math.min(34, Math.max(11.5, baseCompactJp * aaScale)) * 10) / 10
                  : isAnyFullscreen && isMobileViewport
                    ? prefs.subtitleSingleLine
                      ? Math.round(Math.min(44, Math.max(18, prefs.subtitleFontSize)))
                      : isLandscapeLayout
                        ? Math.round(Math.min(38, Math.max(16, Math.min(prefs.subtitleFontSize, effH * 0.085))))
                        : Math.round(Math.min(34, Math.max(14, Math.min(prefs.subtitleFontSize, viewportDims.w * 0.055))))
                    : isAnyFullscreen
                      ? Math.round(prefs.subtitleFontSize * 1.2)
                      : prefs.subtitleFontSize;
                const overlayTrFontSize = isCompactOverlay
                  ? Math.round(Math.min(14, Math.max(11, effH * 0.031)) * 10) / 10
                  : isAnyFullscreen && isMobileViewport
                    ? Math.round(Math.min(15, Math.max(12, overlayJpFontSize * 0.62)))
                    : translationFontSizePx;
                const stageH = isRotatedLandscapeActive
                  ? viewportDims.w
                  : playerStageRef.current?.clientHeight ||
                    (isAnyFullscreen ? viewportDims.h : 360);
                const maxSafeBottom = Math.max(40, Math.round(stageH * 0.62));
                const clampedFsBottom = Math.max(
                  16,
                  Math.min(maxSafeBottom, prefs.subtitleBottomOffsetPx)
                );
                const clampedNormalBottom = Math.max(
                  8,
                  Math.min(maxSafeBottom, prefs.subtitleNormalBottomOffsetPx)
                );
                // Keep subtitle position strictly bound to user slider — NEVER shift on mousemove / fsControlsVisible.
                const overlayBottom = isAnyFullscreen
                  ? isRotatedLandscapeActive
                    ? `${clampedFsBottom}px`
                    : isMobileViewport
                      ? `calc(${clampedFsBottom}px + env(safe-area-inset-bottom, 0px))`
                      : `${clampedFsBottom}px`
                  : `${clampedNormalBottom}px`;

                const overlayBgCss =
                  effectiveSubBgOpacity <= 0
                    ? 'transparent'
                    : effectiveSubBgOpacity >= 100
                      ? '#000000'
                      : `rgba(0, 0, 0, ${(effectiveSubBgOpacity / 100).toFixed(2)})`;
                const overlayShadowCss =
                  effectiveSubBgOpacity <= 0
                    ? '0 0 2px #000, 0 1px 4px #000, 1px 1px 2px #000, -1px -1px 2px #000, 1px -1px 2px #000, -1px 1px 2px #000'
                    : activeSubtitleShadowCss;

                return (
                <div
                  ref={subtitleOverlayRef}
                  style={{
                    bottom: overlayBottom,
                    maxHeight: isCompactOverlay
                      ? `${Math.min(Math.round(effH * 0.46), 185)}px`
                      : isAnyFullscreen && isMobileViewport
                        ? '42%'
                        : undefined,
                    ...(isRotatedLandscapeActive
                      ? {
                          paddingLeft: 'calc(max(env(safe-area-inset-top, 0px), 44px) + 6px)',
                          paddingRight: 'calc(max(env(safe-area-inset-bottom, 0px), 24px) + 6px)',
                          paddingTop: 0,
                          paddingBottom: 0,
                        }
                      : {}),
                  }}
                  className="pointer-events-none absolute inset-x-0 z-[25] flex flex-col items-center px-3 sm:px-6"
                >
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      captionScrollGestureRef.current = {
                        x: e.clientX,
                        y: e.clientY,
                        moved: false,
                      };
                    }}
                    onPointerMove={(e) => {
                      const g = captionScrollGestureRef.current;
                      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) >= 8) {
                        g.moved = true;
                      }
                    }}
                    onTouchStart={(e) => e.stopPropagation()}
                    style={{
                      maxWidth: prefs.subtitleSingleLine
                        ? isCompactOverlay
                          ? 'calc(100% - 16px)'
                          : '96%'
                        : isCompactOverlay
                          ? 'calc(100% - 28px)'
                          : '92%',
                      maxHeight: '100%',
                      overflow: prefs.subtitleSingleLine ? 'hidden' : undefined,
                      backgroundColor: overlayBgCss,
                      padding: isCompactOverlay
                        ? '6px 14px'
                        : isAnyFullscreen && isMobileViewport
                          ? '6px 12px'
                          : '8px 14px',
                    }}
                    className="pointer-events-auto flex flex-col items-center gap-1 rounded-lg"
                  >
                    <div
                      data-watch-selectable="true"
                      style={{
                        fontFamily: activeSubtitleFontFamily,
                        fontSize: `${overlayJpFontSize}px`,
                        letterSpacing: `${prefs.subtitleLetterSpacing}em`,
                        lineHeight: isCompactOverlay
                          ? prefs.showFurigana
                            ? 1.7
                            : 1.35
                          : prefs.showFurigana
                            ? 1.85
                            : 1.45,
                        textShadow: overlayShadowCss,
                        WebkitTextStroke:
                          prefs.subtitleOutlineWidth > 0
                            ? `${prefs.subtitleOutlineWidth * 2}px #000000`
                            : undefined,
                        paintOrder: 'stroke fill',
                        WebkitOverflowScrolling: 'touch',
                        touchAction: 'pan-y',
                      }}
                      className={
                        prefs.subtitleSingleLine
                          ? 'min-h-0 flex justify-center w-full overflow-visible text-center font-medium text-[#f5f5f5] select-text whitespace-nowrap'
                          : 'min-h-0 w-full overflow-y-auto overscroll-contain text-center font-medium text-[#f5f5f5] select-text whitespace-normal [overflow-wrap:break-word] scrollbar-thin'
                      }
                    >
                      {prefs.subtitleSingleLine ? (
                        <span
                          ref={overlayJpLineRef}
                          style={{
                            display: 'inline-block',
                            whiteSpace: 'nowrap',
                            transformOrigin: 'center center',
                            transform:
                              singleLineScale.x < 0.999 || singleLineScale.y < 0.999
                                ? `scale(${singleLineScale.x.toFixed(4)}, ${singleLineScale.y.toFixed(4)})`
                                : undefined,
                          }}
                        >
                          {renderTokens(activeCue, 'caption', true)}
                        </span>
                      ) : (
                        renderTokens(activeCue, 'caption', true)
                      )}
                    </div>
                    {prefs.showTranslation && activeCue.translation && (
                      <div
                        style={{
                          fontSize: `${overlayTrFontSize}px`,
                          lineHeight: 1.3,
                          color: '#f1f5f9',
                          textShadow: overlayShadowCss,
                          maxHeight: isCompactOverlay ? '56px' : undefined,
                          overflowY: isCompactOverlay ? 'auto' : undefined,
                          WebkitOverflowScrolling: 'touch',
                          touchAction: 'pan-y',
                        }}
                        className="shrink-0 w-full text-center whitespace-normal [overflow-wrap:break-word] scrollbar-thin"
                      >
                        {activeCue.translation}
                      </div>
                    )}
                  </div>
                </div>
                );
              })()}

            {/* Clear Philia Fullscreen Button (replaces disabled native YouTube fullscreen) */}
            {!isAnyFullscreen &&
              ((isEmbeddableYouTube && activeVideo) || Boolean(localVideoUrl)) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void togglePhiliaFullscreen();
                  }}
                  title="Layar penuh dengan subtitle & kamus (F)"
                  aria-label="Layar penuh Philia"
                  className="absolute bottom-2.5 right-2.5 z-30 w-8 h-8 rounded-lg bg-black/75 hover:bg-black/90 border border-white/20 text-white flex items-center justify-center backdrop-blur-sm transition cursor-pointer shadow-md"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              )}

            {/* Top-right quick actions for Fullscreen (Putar Layar ↻ + Keluar Fullscreen, safe-area aware) */}
            {isAnyFullscreen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                style={{
                  top: isRotatedLandscapeActive
                    ? '10px'
                    : 'max(14px, env(safe-area-inset-top))',
                  right: isRotatedLandscapeActive
                    ? 'calc(max(env(safe-area-inset-bottom, 0px), 24px) + 8px)'
                    : 'max(14px, env(safe-area-inset-right))',
                }}
                className={`absolute z-40 flex items-center gap-2 transition-opacity duration-200 ${
                  fsControlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                {isPseudoFullscreen && isViewportPortrait && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsRotatedLandscape((v) => !v);
                      bumpFsControls();
                    }}
                    aria-label={
                      isRotatedLandscapeActive
                        ? 'Kembali ke Potret'
                        : 'Putar ke Landscape'
                    }
                    title={
                      isRotatedLandscapeActive
                        ? 'Kembali ke Potret'
                        : 'Putar ke Landscape'
                    }
                    style={
                      isRotatedLandscapeActive
                        ? {
                            backgroundColor: 'var(--accent-soft, rgba(168, 199, 250, 0.22))',
                            borderColor: 'var(--accent, #a8c7fa)',
                            color: 'var(--accent, #a8c7fa)',
                          }
                        : undefined
                    }
                    className="w-9 h-9 rounded-full bg-black/70 hover:bg-black/90 border border-white/20 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer transition"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void togglePhiliaFullscreen();
                  }}
                  aria-label="Keluar Fullscreen"
                  title="Keluar Fullscreen"
                  className="w-9 h-9 rounded-full bg-black/70 hover:bg-black/90 border border-white/20 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer transition"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Floating Penjelasan panel inside Fullscreen (draggable, resizable font, mobile-ready) */}
            {isAnyFullscreen && aiExplainOpenCueId && (() => {
              const effPos: AiPanelPositionMode = aiPanelPrefs.position;
              const isCompactSheet =
                effPos === 'bottom' || (isMobileViewport && !isRotatedLandscapeActive && effPos !== 'custom');
              const posStyle: React.CSSProperties =
                effPos === 'custom'
                  ? {
                      left: `${aiPanelPrefs.xPct}%`,
                      top: `${aiPanelPrefs.yPct}%`,
                      width: isMobileViewport && !isRotatedLandscapeActive
                        ? 'min(320px, calc(100% - 20px))'
                        : 'min(344px, calc(100% - 24px))',
                      maxHeight: isRotatedLandscapeActive
                        ? 'calc(100% - 76px)'
                        : 'calc(100% - 92px)',
                    }
                  : effPos === 'bottom'
                    ? {
                        bottom: isRotatedLandscapeActive
                          ? 62
                          : 'calc(62px + env(safe-area-inset-bottom, 0px))',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        width: isRotatedLandscapeActive
                          ? 'min(540px, calc(100% - 48px))'
                          : isMobileViewport
                            ? 'calc(100% - 20px)'
                            : 'min(560px, calc(100% - 28px))',
                        maxHeight: isRotatedLandscapeActive ? '46%' : '44%',
                      }
                    : isMobileViewport && !isRotatedLandscapeActive
                      ? {
                          top: 'calc(12px + env(safe-area-inset-top, 0px))',
                          left: '50%',
                          transform: 'translateX(-50%)',
                          width: 'calc(100% - 20px)',
                          maxHeight: '50%',
                        }
                      : effPos === 'left'
                        ? {
                            top: isRotatedLandscapeActive ? 12 : 14,
                            left: isRotatedLandscapeActive
                              ? 'calc(max(env(safe-area-inset-top, 0px), 16px) + 4px)'
                              : 14,
                            width: 340,
                            maxWidth: '46%',
                            maxHeight: 'calc(100% - 86px)',
                          }
                        : {
                            top: isRotatedLandscapeActive ? 12 : 14,
                            right: isRotatedLandscapeActive
                              ? 'calc(max(env(safe-area-inset-bottom, 0px), 16px) + 4px)'
                              : 14,
                            width: 340,
                            maxWidth: '46%',
                            maxHeight: 'calc(100% - 86px)',
                          };

              const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
                if ((e.target as HTMLElement)?.closest('button')) return;
                const panelEl = aiPanelRef.current;
                const stageEl = playerStageRef.current;
                if (!panelEl || !stageEl) return;
                e.stopPropagation();
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore capture errors
                }
                const pr = panelEl.getBoundingClientRect();
                const sr = stageEl.getBoundingClientRect();
                const stageW = isRotatedLandscapeActive ? sr.height : sr.width;
                const stageH = isRotatedLandscapeActive ? sr.width : sr.height;
                const startLeft = isRotatedLandscapeActive
                  ? pr.top - sr.top
                  : pr.left - sr.left;
                const startTop = isRotatedLandscapeActive
                  ? sr.right - pr.right
                  : pr.top - sr.top;
                const panelW = isRotatedLandscapeActive ? pr.height : pr.width;
                const panelH = isRotatedLandscapeActive ? pr.width : pr.height;
                aiPanelDragRef.current = {
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startLeft,
                  startTop,
                  stageW: Math.max(200, stageW),
                  stageH: Math.max(200, stageH),
                  panelW,
                  panelH,
                };
              };

              const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
                const drag = aiPanelDragRef.current;
                if (!drag) return;
                e.stopPropagation();
                const rawDx = e.clientX - drag.startClientX;
                const rawDy = e.clientY - drag.startClientY;
                const dx = isRotatedLandscapeActive ? rawDy : rawDx;
                const dy = isRotatedLandscapeActive ? -rawDx : rawDy;
                const maxLeft = Math.max(8, drag.stageW - drag.panelW - 8);
                const maxTop = Math.max(8, drag.stageH - drag.panelH - 64);
                const nextLeft = Math.max(8, Math.min(maxLeft, drag.startLeft + dx));
                const nextTop = Math.max(8, Math.min(maxTop, drag.startTop + dy));
                updateAiPanelPrefs({
                  position: 'custom',
                  xPct: Math.round((nextLeft / drag.stageW) * 1000) / 10,
                  yPct: Math.round((nextTop / drag.stageH) * 1000) / 10,
                });
              };

              const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
                if (!aiPanelDragRef.current) return;
                e.stopPropagation();
                aiPanelDragRef.current = null;
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              };

              return (
              <div
                ref={aiPanelRef}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                style={{
                  ...posStyle,
                  backgroundColor: 'var(--bg-surface, #1a1c1f)',
                  borderColor: 'var(--border-subtle, rgba(255,255,255,0.1))',
                  color: 'var(--text-primary, #f1f3f5)',
                }}
                className={`absolute z-40 flex flex-col overflow-hidden rounded-xl border shadow-2xl ${
                  isCompactSheet ? 'backdrop-blur-md' : 'backdrop-blur-md'
                }`}
              >
                {/* Draggable calm header */}
                <div
                  onPointerDown={handleDragStart}
                  onPointerMove={handleDragMove}
                  onPointerUp={handleDragEnd}
                  onPointerCancel={handleDragEnd}
                  style={{
                    borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
                    backgroundColor: 'rgba(255,255,255,0.02)',
                  }}
                  className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b cursor-grab active:cursor-grabbing touch-none select-none"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <GripVertical
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: 'var(--text-muted, #8e918f)' }}
                    />
                    <span className="text-[12px] font-semibold truncate">Penjelasan</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        updateAiPanelPrefs({ fontSizePx: aiPanelPrefs.fontSizePx - 1 })
                      }
                      aria-label="Perkecil teks penjelasan"
                      title="Perkecil teks"
                      className="w-6 h-6 rounded-md text-[10.5px] font-medium hover:bg-white/10 cursor-pointer flex items-center justify-center"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      A−
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateAiPanelPrefs({ fontSizePx: aiPanelPrefs.fontSizePx + 1 })
                      }
                      aria-label="Perbesar teks penjelasan"
                      title="Perbesar teks"
                      className="w-6 h-6 rounded-md text-[10.5px] font-medium hover:bg-white/10 cursor-pointer flex items-center justify-center"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      A+
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const order: AiPanelPositionMode[] = ['right', 'left', 'bottom'];
                        const idx = order.indexOf(
                          aiPanelPrefs.position === 'custom' ? 'right' : aiPanelPrefs.position
                        );
                        updateAiPanelPrefs({ position: order[(idx + 1) % order.length] });
                      }}
                      title="Pindah posisi panel (Kanan / Kiri / Bawah)"
                      className="px-1.5 h-6 rounded-md text-[10.5px] font-medium hover:bg-white/10 cursor-pointer"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      {aiPanelPrefs.position === 'left'
                        ? 'Kiri'
                        : aiPanelPrefs.position === 'bottom'
                          ? 'Bawah'
                          : aiPanelPrefs.position === 'custom'
                            ? 'Bebas'
                            : 'Kanan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiExplainOpenCueId(null)}
                      aria-label="Tutup penjelasan"
                      className="w-6 h-6 rounded-md hover:bg-white/10 cursor-pointer flex items-center justify-center"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Scrollable content */}
                <div
                  className="flex-1 min-h-0 overflow-y-auto scrollbar-thin p-3.5 space-y-2.5 leading-relaxed"
                  style={{ fontSize: `${aiPanelPrefs.fontSizePx}px` }}
                >
                  {aiExplainQuote && (
                    <p
                      className="px-2.5 py-1.5 rounded-md border-l-2 leading-snug"
                      style={{
                        backgroundColor: 'rgba(255,255,255,0.04)',
                        borderColor: 'var(--border-subtle, rgba(255,255,255,0.22))',
                        color: 'var(--text-primary, #f1f3f5)',
                      }}
                    >
                      {aiExplainQuote}
                    </p>
                  )}
                  {aiExplainBusy && !aiExplainMap[aiExplainOpenCueId] ? (
                    <div
                      className="flex items-center gap-2 py-2"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menganalisis...</span>
                    </div>
                  ) : aiExplainError && !aiExplainMap[aiExplainOpenCueId] ? (
                    <div
                      className="rounded-lg border p-2.5 space-y-2"
                      style={{
                        borderColor: 'rgba(248, 113, 113, 0.3)',
                        backgroundColor: 'rgba(248, 113, 113, 0.08)',
                        color: '#fca5a5',
                      }}
                    >
                      <p>{aiExplainError}</p>
                      <button
                        type="button"
                        onClick={() => {
                          const tgt = aiExplainTarget;
                          if (tgt) {
                            void handleExplainText(tgt.text, tgt.cacheKey, tgt.useCueContext);
                          }
                        }}
                        className="px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated, #282a2c)',
                          color: 'var(--text-primary, #f1f3f5)',
                        }}
                      >
                        Coba lagi
                      </button>
                    </div>
                  ) : (
                    <div
                      className="space-y-1 leading-relaxed"
                      style={{ color: 'var(--text-secondary, #d0d4da)' }}
                    >
                      {renderFormattedAiText(aiExplainMap[aiExplainOpenCueId] || '')}
                    </div>
                  )}

                  {(aiChatMap[aiExplainOpenCueId] || []).map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className="max-w-[90%] rounded-lg px-2.5 py-1.5 whitespace-pre-wrap leading-relaxed"
                        style={
                          msg.role === 'user'
                            ? {
                                backgroundColor: 'rgba(255,255,255,0.1)',
                                color: 'var(--text-primary, #f1f3f5)',
                              }
                            : {
                                backgroundColor: 'rgba(255,255,255,0.04)',
                                color: 'var(--text-secondary, #d0d4da)',
                              }
                        }
                      >
                        {msg.content ? (
                          msg.role === 'assistant'
                            ? renderFormattedAiText(msg.content)
                            : msg.content
                        ) : (
                          <span className="inline-flex items-center gap-1 opacity-75">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Menjawab...
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Hairline follow-up input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendAiFollowUp();
                  }}
                  className="shrink-0 p-2 border-t flex items-center gap-1.5"
                  style={{ borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))' }}
                >
                  <input
                    type="text"
                    value={aiChatInput}
                    onChange={(e) => setAiChatInput(e.target.value)}
                    disabled={aiChatBusy || aiExplainBusy}
                    placeholder="Tanya lanjutan..."
                    className="flex-1 min-w-0 rounded-md border px-2.5 py-1.5 text-[11.5px] focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-page, #111214)',
                      borderColor: 'var(--border-subtle, rgba(255,255,255,0.1))',
                      color: 'var(--text-primary, #f1f3f5)',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!aiChatInput.trim() || aiChatBusy || aiExplainBusy}
                    style={{
                      backgroundColor: 'var(--bg-elevated, #2a2d32)',
                      color: 'var(--text-primary, #f1f3f5)',
                    }}
                    className="shrink-0 w-7 h-7 rounded-md flex items-center justify-center cursor-pointer hover:bg-white/15 disabled:opacity-40 transition"
                    title="Kirim pertanyaan"
                  >
                    {aiChatBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                  </button>
                </form>
              </div>
              );
            })()}

            {/* Mini unobtrusive tap pill to reveal hidden HUD */}
            {isAnyFullscreen && !fsControlsVisible && !activeLookup && !maskEditing && (
              <button
                type="button"
                aria-label="Tampilkan kontrol"
                title="Tampilkan kontrol"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  bumpFsControls();
                }}
                style={{
                  bottom: isRotatedLandscapeActive
                    ? '6px'
                    : 'max(6px, env(safe-area-inset-bottom))',
                }}
                className="absolute left-1/2 -translate-x-1/2 z-30 w-12 h-2 rounded-full bg-white/25 hover:bg-white/55 transition cursor-pointer"
              />
            )}

            {/* Philia Fullscreen Floating Controls (Scrubber anti-skip + Safe Buttons + Hide Bar) */}
            {isAnyFullscreen && (() => {
              const displaySec = scrubPreviewSec ?? currentTimeSec;
              const scrubPct =
                videoDurationSec > 0
                  ? Math.max(0, Math.min(100, (displaySec / videoDurationSec) * 100))
                  : 0;
              const ratioFromPointer = (ev: React.PointerEvent<HTMLDivElement>) => {
                const track = scrubberTrackRef.current;
                if (!track) return 0;
                const r = track.getBoundingClientRect();
                const raw = isRotatedLandscapeActive
                  ? (ev.clientY - r.top) / Math.max(1, r.height)
                  : (ev.clientX - r.left) / Math.max(1, r.width);
                return Math.max(0, Math.min(1, raw));
              };
              const runSafeSeekTap = (delta: number, e: React.PointerEvent<HTMLButtonElement>) => {
                const start = seekBtnTapRef.current;
                seekBtnTapRef.current = null;
                if (!start) return;
                if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 10) return;
                e.stopPropagation();
                seekToSeconds(currentTimeSec + delta, isPlaying);
                bumpFsControls();
              };

              return (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                style={{
                  bottom: isRotatedLandscapeActive
                    ? '10px'
                    : 'max(10px, env(safe-area-inset-bottom))',
                  maxWidth: isRotatedLandscapeActive
                    ? 'calc(100% - 120px)'
                    : 'calc(100% - 24px)',
                  backgroundColor: 'var(--bg-surface, #1e1f20)',
                  borderColor: 'var(--border-subtle, #333537)',
                  color: 'var(--text-primary, #e3e3e3)',
                }}
                className={`absolute left-1/2 -translate-x-1/2 z-40 flex flex-col gap-2.5 rounded-xl border px-2.5 py-2 shadow-2xl transition-opacity duration-200 ${
                  fsControlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                {videoDurationSec > 0 && (
                  <div className="flex items-center gap-2 px-0.5 select-none">
                    <span
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                      className="text-[10.5px] tabular-nums shrink-0 min-w-[34px]"
                    >
                      {formatTimestamp(displaySec)}
                    </span>
                    <div
                      ref={scrubberTrackRef}
                      role="slider"
                      aria-label="Timeline video"
                      aria-valuemin={0}
                      aria-valuemax={Math.round(videoDurationSec)}
                      aria-valuenow={Math.round(displaySec)}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          // ignore capture error
                        }
                        scrubGestureRef.current = {
                          pointerId: e.pointerId,
                          x0: e.clientX,
                          y0: e.clientY,
                          dragged: false,
                          previewSec: currentTimeSec,
                        };
                      }}
                      onPointerMove={(e) => {
                        const g = scrubGestureRef.current;
                        if (!g || g.pointerId !== e.pointerId) return;
                        e.stopPropagation();
                        if (!g.dragged && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 8) {
                          g.dragged = true;
                        }
                        if (g.dragged) {
                          const targetSec = ratioFromPointer(e) * videoDurationSec;
                          g.previewSec = targetSec;
                          setScrubPreviewSec(targetSec);
                        }
                      }}
                      onPointerUp={(e) => {
                        const g = scrubGestureRef.current;
                        if (!g || g.pointerId !== e.pointerId) return;
                        e.stopPropagation();
                        try {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        } catch {
                          // ignore
                        }
                        const targetSec = g.dragged
                          ? g.previewSec
                          : ratioFromPointer(e) * videoDurationSec;
                        scrubGestureRef.current = null;
                        setScrubPreviewSec(null);
                        seekToSeconds(targetSec, isPlaying);
                        bumpFsControls();
                      }}
                      onPointerCancel={() => {
                        scrubGestureRef.current = null;
                        setScrubPreviewSec(null);
                      }}
                      className="relative flex-1 h-6 flex items-center cursor-pointer touch-none"
                    >
                      <div className="relative w-full h-1.5 rounded-full bg-white/20 overflow-visible">
                        <div
                          style={{
                            width: `${scrubPct}%`,
                            backgroundColor: 'var(--accent, #a8c7fa)',
                          }}
                          className="h-full rounded-full"
                        />
                        <span
                          style={{
                            left: `${scrubPct}%`,
                            backgroundColor: 'var(--accent, #a8c7fa)',
                          }}
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full shadow"
                        />
                      </div>
                    </div>
                    <span
                      style={{ color: 'var(--text-muted, #9aa0a6)' }}
                      className="text-[10.5px] tabular-nums shrink-0 min-w-[34px] text-right"
                    >
                      {formatTimestamp(videoDurationSec)}
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      seekBtnTapRef.current = { x: e.clientX, y: e.clientY };
                    }}
                    onPointerUp={(e) => runSafeSeekTap(-3, e)}
                    onPointerCancel={() => {
                      seekBtnTapRef.current = null;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        seekToSeconds(currentTimeSec - 3, isPlaying);
                      }
                    }}
                    className="px-2 py-1 rounded-lg hover:bg-[var(--bg-elevated,#282a2c)] text-xs font-medium cursor-pointer shrink-0 touch-manipulation"
                  >
                    −3s
                  </button>
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    style={{
                      backgroundColor: 'var(--accent, #a8c7fa)',
                      color: 'var(--accent-on, #062e6f)',
                    }}
                    className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0 hover:opacity-90 transition touch-manipulation"
                    aria-label="Putar / Jeda"
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      seekBtnTapRef.current = { x: e.clientX, y: e.clientY };
                    }}
                    onPointerUp={(e) => runSafeSeekTap(3, e)}
                    onPointerCancel={() => {
                      seekBtnTapRef.current = null;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        seekToSeconds(currentTimeSec + 3, isPlaying);
                      }
                    }}
                    className="px-2 py-1 rounded-lg hover:bg-[var(--bg-elevated,#282a2c)] text-xs font-medium cursor-pointer shrink-0 touch-manipulation"
                  >
                    +3s
                  </button>
                  <span
                    style={{ backgroundColor: 'var(--border-subtle, #333537)' }}
                    className="h-4 w-px mx-0.5 shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => updateSubOffset(subtitleOffsetSec - 0.1)}
                    className="px-1.5 py-1 rounded-lg hover:bg-[var(--bg-elevated,#282a2c)] text-xs tabular-nums cursor-pointer shrink-0 touch-manipulation"
                    title="Offset −0.1s"
                  >
                    −0.1
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (subtitleOffsetSec !== 0) updateSubOffset(0);
                    }}
                    style={{
                      color:
                        subtitleOffsetSec !== 0
                          ? 'var(--accent, #a8c7fa)'
                          : 'var(--text-secondary, #c4c7c5)',
                    }}
                    className="text-xs tabular-nums min-w-[36px] text-center shrink-0 rounded-md px-1 py-0.5 hover:bg-[var(--bg-elevated,#282a2c)] cursor-pointer touch-manipulation"
                    title="Klik untuk reset offset ke 0s"
                  >
                    {subtitleOffsetSec >= 0 ? '+' : ''}
                    {subtitleOffsetSec.toFixed(1)}s
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSubOffset(subtitleOffsetSec + 0.1)}
                    className="px-1.5 py-1 rounded-lg hover:bg-[var(--bg-elevated,#282a2c)] text-xs tabular-nums cursor-pointer shrink-0 touch-manipulation"
                    title="Offset +0.1s"
                  >
                    +0.1
                  </button>
                  <span
                    style={{ backgroundColor: 'var(--border-subtle, #333537)' }}
                    className="h-4 w-px mx-0.5 shrink-0"
                  />
                  {activeCue && (
                    <button
                      type="button"
                      disabled={aiExplainBusy}
                      onClick={() => void handleExplainActiveCue()}
                      title="Jelaskan kalimat aktif"
                      style={
                        aiExplainOpenCueId
                          ? {
                              backgroundColor: 'rgba(255,255,255,0.13)',
                              color: 'var(--text-primary, #f1f3f5)',
                            }
                          : undefined
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium cursor-pointer shrink-0 hover:bg-white/10 transition disabled:opacity-60 touch-manipulation"
                    >
                      {aiExplainBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : null}
                      <span>Jelaskan</span>
                    </button>
                  )}
                  {activeVideo && !activeVideo.videoId.startsWith('local-') && (() => {
                    const hasAiWordSync = cueWordRangesMap.size > 0;
                    return (
                      <button
                        type="button"
                        disabled={aiTranscribing}
                        onClick={() => void handleAiTranscribe()}
                        title={
                          hasAiWordSync
                            ? 'Sinkron aktif — klik untuk sinkron ulang'
                            : 'Sinkronkan timestamp subtitle'
                        }
                        style={
                          aiTranscribing
                            ? {
                                backgroundColor: 'rgba(255,255,255,0.1)',
                                color: 'var(--text-primary, #f1f3f5)',
                              }
                            : undefined
                        }
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium cursor-pointer shrink-0 hover:bg-white/10 transition disabled:opacity-60 touch-manipulation"
                      >
                        {aiTranscribing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : hasAiWordSync ? (
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: 'var(--accent, #a8c7fa)' }}
                          />
                        ) : null}
                        <span>{aiTranscribing ? 'Sync...' : 'Sync'}</span>
                      </button>
                    );
                  })()}
                  <button
                    ref={fsSubTypoBtnRef}
                    type="button"
                    onClick={() => {
                      setFsSettingsOpen(false);
                      setSubTypoOpen((v) => !v);
                    }}
                    style={
                      subTypoOpen
                        ? {
                            backgroundColor: 'var(--accent-soft, rgba(168, 199, 250, 0.16))',
                            color: 'var(--accent, #a8c7fa)',
                          }
                        : undefined
                    }
                    className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer shrink-0 hover:bg-[var(--bg-elevated,#282a2c)] touch-manipulation"
                  >
                    Aa
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !prefs.subtitleMaskEnabled;
                      updatePrefs({ subtitleMaskEnabled: next });
                      if (!next && maskEditing) setMaskEditing(false);
                    }}
                    style={
                      prefs.subtitleMaskEnabled
                        ? {
                            backgroundColor: 'var(--accent-soft, rgba(168, 199, 250, 0.16))',
                            color: 'var(--accent, #a8c7fa)',
                          }
                        : undefined
                    }
                    className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer shrink-0 hover:bg-[var(--bg-elevated,#282a2c)] touch-manipulation"
                  >
                    Masker
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePrefs({ hideSubtitle: !prefs.hideSubtitle })}
                    title={prefs.hideSubtitle ? 'Tampilkan subtitle' : 'Sembunyikan subtitle'}
                    style={
                      !prefs.hideSubtitle
                        ? {
                            backgroundColor: 'var(--accent-soft, rgba(168, 199, 250, 0.16))',
                            color: 'var(--accent, #a8c7fa)',
                          }
                        : undefined
                    }
                    className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer shrink-0 hover:bg-[var(--bg-elevated,#282a2c)] touch-manipulation"
                  >
                    Sub
                  </button>
                  <button
                    ref={fsSettingsBtnRef}
                    type="button"
                    onClick={() => {
                      setSubTypoOpen(false);
                      setFsSettingsOpen((v) => !v);
                    }}
                    aria-expanded={fsSettingsOpen}
                    aria-label="Pengaturan"
                    title="Pengaturan"
                    style={
                      fsSettingsOpen
                        ? {
                            backgroundColor: 'var(--accent-soft, rgba(168, 199, 250, 0.16))',
                            color: 'var(--accent, #a8c7fa)',
                          }
                        : undefined
                    }
                    className="p-1.5 rounded-lg cursor-pointer shrink-0 hover:bg-[var(--bg-elevated,#282a2c)] touch-manipulation"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => hideFsControlsNow()}
                    aria-label="Sembunyikan kontrol"
                    title="Sembunyikan kontrol"
                    className="p-1.5 rounded-lg cursor-pointer shrink-0 hover:bg-[var(--bg-elevated,#282a2c)] touch-manipulation"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
              );
            })()}
          </div>

          {/* Caption Dock (flat, compact single-row header + single-line auto-fit subtitle) */}
          <div className="pt-2 space-y-1.5 relative">
            {activeVideo && activeCue ? (() => {
              const hasWordSync =
                Boolean(activeCue && (cueWordRangesMap.get(activeCue.id)?.length ?? 0) > 0);
              const statusControl = hasWordSync ? (
                <button
                  type="button"
                  onClick={() => setOptionsOpen(true)}
                  title="Timestamp per kata aktif — klik untuk kalibrasi manual"
                  className="db-btn-text inline-flex items-center gap-1 !p-0 whitespace-nowrap shrink-0"
                  style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                >
                  <span className="db-status-dot shrink-0" />
                  <span>
                    Sync kata
                    {wordHighlightOffsetMs !== 0 &&
                      ` (${wordHighlightOffsetMs > 0 ? '+' : ''}${wordHighlightOffsetMs}ms)`}
                  </span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setOptionsOpen(true)}
                    title="Pewarnaan memakai estimasi kecepatan bicara — klik untuk kalibrasi"
                    className="db-btn-text inline-flex items-center gap-1 !p-0 whitespace-nowrap shrink-0"
                    style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                  >
                    <span className="db-status-dot shrink-0" data-tone="warn" />
                    <span>
                      Estimasi
                      {wordHighlightOffsetMs !== 0 &&
                        ` (${wordHighlightOffsetMs > 0 ? '+' : ''}${wordHighlightOffsetMs}ms)`}
                    </span>
                  </button>
                  {!activeVideo.videoId.startsWith('local-') &&
                    (Boolean(AI_SYNC_WORKER_URL) ||
                      groqApiKey.trim().length > 0) && (
                      <button
                        type="button"
                        disabled={aiTranscribing}
                        onClick={() => void handleAiTranscribe()}
                        title="Sinkronkan timestamp per kata"
                        className="db-btn-text !p-0 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
                      >
                        {aiTranscribing ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : null}
                        {aiTranscribing ? 'Sync...' : '· Sinkron'}
                      </button>
                    )}
                </span>
              );

              return (
              <div className="space-y-1.5">
                <div className="space-y-1">
                  {/* Row 1: Timestamp + Index (left) | Action Buttons (right) */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0 tabular-nums">
                      <span
                        className="whitespace-nowrap shrink-0 font-semibold"
                        style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
                      >
                        {formatTimestamp(activeCue.startMs / 1000)}
                      </span>
                      <span
                        className="whitespace-nowrap shrink-0"
                        style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                      >
                        · {activeCueIndex + 1}/{activeVideo.cues.length}
                      </span>
                      <span className="hidden sm:inline-flex items-center gap-1.5 min-w-0">
                        <span
                          style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                        >
                          ·
                        </span>
                        {statusControl}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={aiExplainBusy}
                        onClick={() => void handleExplainActiveCue()}
                        title="Penjelasan kalimat"
                        className="db-btn-secondary !h-7 !px-2.5 !text-[11.5px] shrink-0"
                      >
                        {aiExplainBusy && aiExplainOpenCueId === activeCue.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : null}
                        Jelaskan
                      </button>
                      <button
                        ref={subTypoBtnRef}
                        type="button"
                        onClick={() => setSubTypoOpen((v) => !v)}
                        aria-expanded={subTypoOpen}
                        aria-label="Tipografi subtitle"
                        title="Font & ukuran subtitle"
                        className="db-icon-btn w-7 h-7 sm:w-8 sm:h-8 text-[12.5px] font-medium leading-none shrink-0"
                        style={
                          subTypoOpen || isSubtitleTypoModified
                            ? {
                                backgroundColor: subTypoOpen
                                  ? 'var(--accent-soft, rgba(168, 199, 250, 0.12))'
                                  : undefined,
                                color: 'var(--accent, #a8c7fa)',
                              }
                            : undefined
                        }
                      >
                        Aa
                      </button>
                      <button
                        type="button"
                        onClick={() => void speakJapanese(activeCue.text)}
                        className="db-icon-btn w-7 h-7 sm:w-8 sm:h-8 shrink-0"
                        title="Dengar kalimat"
                      >
                        <Volume2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleSentence}
                        className="db-icon-btn w-7 h-7 sm:w-8 sm:h-8 shrink-0"
                        style={
                          isSentenceSaved
                            ? { color: 'var(--accent, var(--db-accent, #a8c7fa))' }
                            : undefined
                        }
                        title="Simpan kalimat"
                      >
                        <Bookmark
                          className={`w-3.5 h-3.5 ${
                            isSentenceSaved ? 'fill-current' : ''
                          }`}
                          strokeWidth={1.5}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Row 2 (mobile < 640px): Full uncut status badge */}
                  <div className="sm:hidden flex items-center gap-1.5 flex-wrap text-xs">
                    {statusControl}
                  </div>
                </div>

                <div
                  ref={captionAreaRef}
                  onPointerDown={(e) => {
                    captionScrollGestureRef.current = {
                      x: e.clientX,
                      y: e.clientY,
                      moved: false,
                    };
                  }}
                  onPointerMove={(e) => {
                    const g = captionScrollGestureRef.current;
                    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) >= 8) {
                      g.moved = true;
                    }
                  }}
                  style={{
                    minHeight: isMobileViewport ? 84 : undefined,
                    maxHeight: isMobileViewport ? 'min(180px, 32dvh)' : '240px',
                    WebkitOverflowScrolling: 'touch',
                    touchAction: 'pan-y',
                  }}
                  className="w-full overflow-y-auto overscroll-contain py-2 pb-3 pr-1 space-y-2 scrollbar-thin"
                >
                  <div
                    data-watch-selectable="true"
                    style={{
                      fontFamily: activeSubtitleFontFamily,
                      fontSize:
                        isMobileViewport &&
                        prefs.subtitleFontSize === DEFAULT_WATCH_PREFS.subtitleFontSize
                          ? 'clamp(18px, 5vw, 22px)'
                          : `${prefs.subtitleFontSize}px`,
                      letterSpacing: `${prefs.subtitleLetterSpacing}em`,
                      lineHeight: prefs.showFurigana ? 2.05 : 1.55,
                      color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                    }}
                    className="w-full font-medium select-text whitespace-normal break-words"
                  >
                    {renderTokens(activeCue, 'caption')}
                  </div>

                  {prefs.showTranslation && activeCue.translation && (
                    <p
                      style={{
                        borderColor: 'var(--accent, #a8c7fa)',
                        fontSize: `${translationFontSizePx}px`,
                        lineHeight: 1.5,
                        color: 'var(--text-secondary, #c4c7c5)',
                      }}
                      className="mt-2 border-l-2 pl-2.5 whitespace-normal break-words"
                    >
                      {activeCue.translation}
                    </p>
                  )}
                </div>

                {aiExplainOpenCueId && !cleanMode && (
                  <div className="db-panel space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-semibold text-xs"
                        style={{ color: 'var(--db-ink)' }}
                      >
                        Penjelasan
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            updateAiPanelPrefs({ fontSizePx: aiPanelPrefs.fontSizePx - 1 })
                          }
                          className="db-icon-btn w-6 h-6 text-[10.5px]"
                          aria-label="Perkecil teks penjelasan"
                        >
                          A−
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateAiPanelPrefs({ fontSizePx: aiPanelPrefs.fontSizePx + 1 })
                          }
                          className="db-icon-btn w-6 h-6 text-[10.5px]"
                          aria-label="Perbesar teks penjelasan"
                        >
                          A+
                        </button>
                        <button
                          type="button"
                          onClick={() => setAiExplainOpenCueId(null)}
                          className="db-icon-btn w-6 h-6"
                          aria-label="Tutup penjelasan"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {aiExplainQuote && (
                      <p
                        className="text-xs px-2.5 py-1.5 rounded-[4px]"
                        style={{
                          backgroundColor: 'var(--db-surface-subtle)',
                          borderLeft: '2px solid var(--db-accent)',
                          color: 'var(--db-ink)',
                        }}
                      >
                        &ldquo;{aiExplainQuote}&rdquo;
                      </p>
                    )}
                    {aiExplainBusy && !aiExplainMap[aiExplainOpenCueId] ? (
                      <div className="flex items-center gap-2 db-muted">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Menganalisis teks terpilih...
                      </div>
                    ) : aiExplainError && !aiExplainMap[aiExplainOpenCueId] ? (
                      <div
                        className="rounded-lg border p-2.5 space-y-2 text-xs"
                        style={{
                          borderColor: 'rgba(248, 113, 113, 0.35)',
                          backgroundColor: 'rgba(248, 113, 113, 0.08)',
                          color: '#fca5a5',
                        }}
                      >
                        <p>{aiExplainError}</p>
                        <button
                          type="button"
                          onClick={() => {
                            const tgt = aiExplainTarget;
                            if (tgt) {
                              void handleExplainText(tgt.text, tgt.cacheKey, tgt.useCueContext);
                            }
                          }}
                          className="db-btn-secondary !py-1 !px-2.5 text-xs"
                        >
                          Coba lagi
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-0.5 leading-relaxed" style={{ color: 'var(--db-ink-muted)' }}>
                        {renderFormattedAiText(aiExplainMap[aiExplainOpenCueId] || '')}
                      </div>
                    )}

                    {(aiChatMap[aiExplainOpenCueId] || []).map((msg, idx) => (
                      <div
                        key={idx}
                        className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className="max-w-[90%] rounded-xl px-3 py-2 whitespace-pre-wrap leading-relaxed border"
                          style={
                            msg.role === 'user'
                              ? {
                                  backgroundColor: 'var(--accent-soft, rgba(168, 199, 250, 0.14))',
                                  borderColor: 'var(--accent, #a8c7fa)',
                                  color: 'var(--db-ink)',
                                }
                              : {
                                  backgroundColor: 'var(--db-surface-subtle)',
                                  borderColor: 'var(--db-border)',
                                  color: 'var(--db-ink-muted)',
                                }
                          }
                        >
                          {msg.content ? (
                            msg.role === 'assistant'
                              ? renderFormattedAiText(msg.content)
                              : msg.content
                          ) : (
                            <span className="inline-flex items-center gap-1.5 db-muted">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Menjawab...
                            </span>
                          )}
                        </div>
                      </div>
                    ))}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSendAiFollowUp();
                      }}
                      className="pt-2 flex items-center gap-2"
                      style={{ borderTop: '1px solid var(--db-border)' }}
                    >
                      <input
                        type="text"
                        value={aiChatInput}
                        onChange={(e) => setAiChatInput(e.target.value)}
                        disabled={aiChatBusy || aiExplainBusy}
                        placeholder="Tanya lanjutan..."
                        className="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
                        style={{
                          backgroundColor: 'var(--bg-page, #131314)',
                          borderColor: 'var(--db-border)',
                          color: 'var(--db-ink)',
                        }}
                      />
                      <button
                        type="submit"
                        disabled={!aiChatInput.trim() || aiChatBusy || aiExplainBusy}
                        style={{
                          backgroundColor: 'var(--accent, #a8c7fa)',
                          color: 'var(--accent-on, #062e6f)',
                        }}
                        className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer disabled:opacity-40"
                        title="Kirim pertanyaan"
                      >
                        {aiChatBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </form>
                  </div>
                )}
              </div>
              );
            })() : activeVideo && activeVideo.cues.length > 0 && activeCueIndex < 0 ? (
              <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-2">
                <span>
                  Intro · Subtitle pertama mulai pada{' '}
                  <button
                    type="button"
                    onClick={() =>
                      seekToSeconds(activeVideo.cues[0].startMs / 1000, true)
                    }
                    className="tabular-nums font-semibold text-[var(--db-accent,var(--accent,#a8c7fa))] dark:text-[var(--db-accent,var(--accent,#a8c7fa))] hover:underline cursor-pointer"
                  >
                    {formatTimestamp(activeVideo.cues[0].startMs / 1000)}
                  </button>
                </span>
                <button
                  ref={subTypoBtnRef}
                  type="button"
                  onClick={() => setSubTypoOpen((v) => !v)}
                  aria-expanded={subTypoOpen}
                  aria-label="Tipografi subtitle"
                  title="Font & ukuran subtitle"
                  className="db-icon-btn w-8 h-8 text-[13px] font-medium leading-none shrink-0"
                  style={
                    subTypoOpen || isSubtitleTypoModified
                      ? {
                          backgroundColor: subTypoOpen
                            ? 'var(--accent-soft, rgba(168, 199, 250, 0.12))'
                            : undefined,
                          color: 'var(--accent, #a8c7fa)',
                        }
                      : undefined
                  }
                >
                  Aa
                </button>
              </div>
            ) : activeVideo &&
              !activeVideo.videoId.startsWith('local-') &&
              !loading &&
              activeVideo.cues.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2.5 text-center py-2">
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                  {errorMsg ||
                    'Subtitle video ini belum ada di cache cloud.'}
                </p>
                {(Boolean(AI_SYNC_WORKER_URL) ||
                  groqApiKey.trim().length > 0) && (
                  <button
                    type="button"
                    disabled={aiTranscribing}
                    onClick={() => void handleAiTranscribe()}
                    style={{
                      backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                      color: 'var(--app-accent-contrast, #06131f)',
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl hover:brightness-110 disabled:opacity-60 text-xs font-extrabold px-4 py-2 cursor-pointer transition shadow-sm"
                  >
                    {aiTranscribing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {aiTranscribing
                      ? 'Membuat subtitle AI (10–30 dtk)...'
                      : 'Buat Subtitle AI (Otomatis)'}
                  </button>
                )}
                <p className="text-[10px] text-slate-400 dark:text-slate-500">
                  Gratis via server Philia · hasilnya otomatis tersimpan untuk semua pengguna.
                </p>
              </div>
            ) : (
              <div className="text-xs text-slate-500 dark:text-slate-400 text-center py-2">
                {errorMsg ||
                  (isEnMode
                    ? 'Subtitle aktif muncul di sini. Klik kata Inggris mana pun untuk lookup kamus EN-IDict WTY+.'
                    : 'Subtitle aktif muncul di sini. Klik kata Jepang mana pun untuk lookup kamus Jitendex JP-ID.')}
              </div>
            )}

            {/* Scrubbable Video Time Bar (matches YouTube 0:06 / 25:53) */}
            {activeVideo && (() => {
              const lastCueEndSec =
                activeVideo.cues.length > 0
                  ? Math.ceil(
                      (activeVideo.cues[activeVideo.cues.length - 1].startMs +
                        activeVideo.cues[activeVideo.cues.length - 1]
                          .durationMs) /
                        1000
                    )
                  : 0;
              const knownTotalSec = Math.floor(
                videoDurationSec || activeVideo.durationSec || lastCueEndSec
              );
              const totalDurSec = Math.max(1, knownTotalSec);
              const clampedCurSec =
                knownTotalSec > 0
                  ? Math.min(totalDurSec, Math.max(0, Math.floor(currentTimeSec)))
                  : Math.max(0, Math.floor(currentTimeSec));
              return (
                <div className="flex items-center gap-3 pt-2">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary,#c4c7c5)] shrink-0 tabular-nums">
                    {formatTimestamp(clampedCurSec)} /{' '}
                    {knownTotalSec > 0 ? formatTimestamp(knownTotalSec) : '--:--'}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={totalDurSec}
                    disabled={knownTotalSec <= 0}
                    value={Math.min(totalDurSec, clampedCurSec)}
                    aria-label="Geser waktu video"
                    onChange={(e) =>
                      seekToSeconds(Number(e.target.value), isPlaying)
                    }
                    style={{ accentColor: 'var(--app-accent-primary, #38bdf8)' }}
                    className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] cursor-pointer disabled:opacity-50"
                  />
                </div>
              );
            })()}

            {/* Centered Playback Transport Bar */}
            <div className="flex items-center justify-center gap-2 pt-2 border-t border-slate-200/80 dark:border-[var(--border-subtle,#333537)]">
              <button
                type="button"
                disabled={!activeVideo || activeVideo.cues.length === 0}
                onClick={() => {
                  if (!activeVideo) return;
                  const prev = Math.max(0, activeCueIndex - 1);
                  seekToSeconds(
                    activeVideo.cues[prev].startMs / 1000,
                    isPlaying
                  );
                }}
                className="p-2 rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/90 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer transition"
                title="Kalimat sebelumnya (←)"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!activeVideo}
                onClick={() => seekToSeconds(currentTimeSec - 3, isPlaying)}
                className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold disabled:opacity-40 cursor-pointer transition"
                title="Mundur 3 dtk (J)"
              >
                −3s
              </button>
              <button
                type="button"
                disabled={!activeVideo}
                onClick={togglePlayPause}
                style={{
                  backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                  color: 'var(--app-accent-contrast, #06131f)',
                }}
                className="w-11 h-11 rounded-2xl hover:brightness-110 disabled:opacity-40 flex items-center justify-center shadow-sm cursor-pointer transition"
                title="Putar / Jeda (Spasi)"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                disabled={!activeCue}
                onClick={() => {
                  if (activeCue) seekToSeconds(activeCue.startMs / 1000, true);
                }}
                className="p-2 rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/90 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer transition"
                title="Ulang kalimat (R)"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={cycleSpeed}
                className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold cursor-pointer transition"
                title="Kecepatan putar"
              >
                {prefs.playbackRate}×
              </button>
              <button
                type="button"
                disabled={!activeVideo || activeVideo.cues.length === 0}
                onClick={() => {
                  if (!activeVideo) return;
                  const next = Math.min(
                    activeVideo.cues.length - 1,
                    activeCueIndex + 1
                  );
                  seekToSeconds(
                    activeVideo.cues[next].startMs / 1000,
                    isPlaying
                  );
                }}
                className="p-2 rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/90 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer transition"
                title="Kalimat berikutnya (→)"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Single Compact Flat Control Toolbar */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 pt-2.5"
              style={{ borderTop: '1px solid var(--db-border)' }}
            >
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ...(prefs.lang !== 'en' && activeVideo?.languageCode !== 'en'
                      ? ([['showFurigana', 'Furigana']] as Array<
                          [keyof WatchLearnPrefs, string]
                        >)
                      : []),
                    ['showTranslation', 'Sub Indo'],
                    ['highlightActiveReading', 'Warnai Aktif'],
                    ['pausePerSentence', 'Jeda / Baris'],
                  ] as Array<[keyof WatchLearnPrefs, string]>
                ).map(([key, label]) => {
                  const active = Boolean(prefs[key]);
                  return (
                    <button
                      key={key}
                      type="button"
                      data-active={active ? 'true' : 'false'}
                      onClick={() => {
                        const nextVal = !active;
                        if (key === 'showTranslation' && nextVal) {
                          autoTransKeyRef.current = '';
                        }
                        updatePrefs({
                          [key]: nextVal,
                        } as Partial<WatchLearnPrefs>);
                      }}
                      className="db-filter-btn"
                    >
                      {key === 'highlightActiveReading' && (
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: prefs.activeHighlightColor }}
                        />
                      )}
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                {activeVideo && (
                  <>
                    <button
                      type="button"
                      data-active={prefs.subtitleOverlayOnVideo ? 'true' : 'false'}
                      onClick={() =>
                        updatePrefs({
                          subtitleOverlayOnVideo: !prefs.subtitleOverlayOnVideo,
                        })
                      }
                      className="db-filter-btn"
                      title="Tampilkan subtitle di atas video"
                    >
                      <Subtitles className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Overlay</span>
                    </button>
                    <button
                      type="button"
                      data-active={prefs.subtitleMaskEnabled ? 'true' : 'false'}
                      onClick={() =>
                        updatePrefs({
                          subtitleMaskEnabled: !prefs.subtitleMaskEnabled,
                        })
                      }
                      className="db-filter-btn"
                      title="Tutup subtitle bawaan video (hardsub)"
                    >
                      <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Masker</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void togglePhiliaFullscreen()}
                      className="db-filter-btn"
                      title="Fullscreen interaktif dengan subtitle & kamus"
                    >
                      <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Fullscreen</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  data-active={cleanMode ? 'true' : 'false'}
                  onClick={toggleCleanMode}
                  className="db-filter-btn"
                  title={
                    cleanMode
                      ? 'Tampilkan panel kanan'
                      : 'Sembunyikan panel kanan'
                  }
                >
                  {cleanMode ? 'Tampilkan panel' : 'Fokus'}
                </button>
                <button
                  type="button"
                  data-active={optionsOpen ? 'true' : 'false'}
                  onClick={() => setOptionsOpen((v) => !v)}
                  className="db-filter-btn"
                  title="Pengaturan lanjutan, timing & Sync AI"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Pengaturan</span>
                </button>
              </div>
            </div>

            {optionsOpen && (
              <div className="db-panel space-y-3 text-xs">
                {/* Secondary playback toggles moved inside Pengaturan */}
                <div
                  className="flex flex-wrap items-center gap-1 pb-2.5"
                  style={{ borderBottom: '1px solid var(--db-border)' }}
                >
                  {(
                    [
                      ['repeatForever', 'Loop'],
                      ...(prefs.lang !== 'en' && activeVideo?.languageCode !== 'en'
                        ? ([['colorizeWords', 'Jenis Kata']] as Array<
                            [keyof WatchLearnPrefs, string]
                          >)
                        : []),
                      ['pauseOnWordClick', 'Jeda Klik'],
                      ['autoScroll', 'Auto-scroll'],
                      ['largeText', 'Teks Besar'],
                    ] as Array<[keyof WatchLearnPrefs, string]>
                  ).map(([key, label]) => {
                    const active = Boolean(prefs[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        onClick={() =>
                          updatePrefs({
                            [key]: !active,
                          } as Partial<WatchLearnPrefs>)
                        }
                        className="db-filter-btn"
                      >
                        {label}
                      </button>
                    );
                  })}
                  {isEmbeddableYouTube && activeVideo && (
                    <a
                      href={`https://www.youtube.com/watch?v=${activeVideo.videoId}${
                        Math.floor(currentTimeSec) > 0
                          ? `&t=${Math.floor(currentTimeSec)}s`
                          : ''
                      }`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => pausePlayback()}
                      className="db-btn-text ml-auto"
                    >
                      <YouTubeIcon className="w-3.5 h-2.5 shrink-0" />
                      <span>Buka di YouTube</span>
                    </a>
                  )}
                </div>
                {/* Color picker for active reading highlight */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Warna teks dibaca
                  </span>
                  <div className="flex items-center gap-1.5">
                    {HIGHLIGHT_COLOR_PRESETS.map((c) => {
                      const active =
                        prefs.activeHighlightColor.toLowerCase() === c.hex;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          title={c.label}
                          onClick={() =>
                            updatePrefs({
                              highlightActiveReading: true,
                              activeHighlightColor: c.hex,
                            })
                          }
                          style={{ backgroundColor: c.hex }}
                          className={`w-5 h-5 rounded-full cursor-pointer transition ${
                            active
                              ? 'ring-2 ring-offset-2 ring-offset-slate-900 ring-white scale-110'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                    <input
                      type="color"
                      aria-label="Pilih warna teks dibaca kustom"
                      value={prefs.activeHighlightColor}
                      onChange={(e) =>
                        updatePrefs({
                          highlightActiveReading: true,
                          activeHighlightColor: e.target.value,
                        })
                      }
                      className="w-6 h-5 rounded border border-slate-600 bg-transparent cursor-pointer"
                    />
                  </div>
                </div>

                {/* Independent manual word-highlight sync (saved per video) */}
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-[var(--border-subtle,#333537)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Geser pewarnaan kata ({wordHighlightOffsetMs >= 0 ? '+' : ''}
                      {wordHighlightOffsetMs}ms)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !tapSyncMode;
                        setTapSyncMode(next);
                        if (next) {
                          toast('Klik kata yang sedang diucapkan di teks aktif untuk menyamakan warna.', {
                            duration: 4000,
                          });
                        }
                      }}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-bold border cursor-pointer transition ${
                        tapSyncMode
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] border-slate-300 dark:border-[var(--border-subtle,#333537)] text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {tapSyncMode ? 'Batal Kalibrasi' : 'Kalibrasi Klik'}
                    </button>
                  </div>
                  {tapSyncMode && (
                    <p className="text-[10px] font-medium text-amber-500 dark:text-amber-300 leading-snug">
                      Mode aktif: dengarkan video, lalu klik kata yang sedang diucapkan di baris subtitle aktif.
                    </p>
                  )}
                  <input
                    type="range"
                    min={-2000}
                    max={2000}
                    step={25}
                    value={Math.max(-2000, Math.min(2000, wordHighlightOffsetMs))}
                    aria-label="Geser pewarnaan kata"
                    onChange={(e) => updateWordOffset(Number(e.target.value))}
                    style={{ accentColor: prefs.activeHighlightColor || '#38bdf8' }}
                    className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] cursor-pointer"
                  />
                {/* Optional BYOK Groq API key (stored only in this browser) */}
                <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-[var(--border-subtle,#333537)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Key Groq Sendiri (Opsional · Unlimited Cepat)
                    </span>
                    <a
                      href="https://console.groq.com/keys"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="db-btn-text"
                    >
                      Buat API Key Groq ↗
                    </a>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="password"
                      value={groqApiKey}
                      onChange={(e) => {
                        const v = e.target.value.trim();
                        setGroqApiKey(v);
                        saveGroqApiKey(v);
                      }}
                      placeholder="gsk_... (disimpan hanya di browser ini)"
                      autoComplete="off"
                      className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-[var(--border-subtle,#333537)] bg-white dark:bg-[var(--bg-page,#131314)] px-2.5 py-1.5 text-[11px] text-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const txt = (await navigator.clipboard.readText()).trim();
                          if (!txt) {
                            toast.error('Clipboard kosong. Salin key Groq dulu.');
                            return;
                          }
                          if (!txt.startsWith('gsk_')) {
                            toast.error('Key Groq harus diawali "gsk_".');
                            return;
                          }
                          setGroqApiKey(txt);
                          saveGroqApiKey(txt);
                          toast.success('Key Groq disimpan');
                        } catch {
                          toast.error('Gagal membaca clipboard. Tempel manual ke kotak.');
                        }
                      }}
                      className="db-btn-secondary shrink-0"
                    >
                      Tempel
                    </button>
                    {groqApiKey && (
                      <button
                        type="button"
                        onClick={() => {
                          setGroqApiKey('');
                          saveGroqApiKey('');
                          toast('Key Groq dihapus dari browser ini.');
                        }}
                        className="px-2 py-1.5 rounded-lg bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] text-[10.5px] font-semibold cursor-pointer shrink-0"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    1) Klik <strong>Buat API Key Groq ↗</strong> → 2) Buat &amp; salin key <code>gsk_...</code> → 3) Klik <strong>Tempel</strong>. Kosongkan untuk pakai Groq server (3/hari) + fallback otomatis Whisper lokal tanpa limit.
                  </p>
                </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {[-500, -100, -50].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updateWordOffset(wordHighlightOffsetMs + d)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] text-[11px] font-bold cursor-pointer"
                      >
                        {d}ms
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => updateWordOffset(0)}
                      className="px-2 py-1 rounded-md bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] text-[11px] font-semibold cursor-pointer"
                    >
                      Reset
                    </button>
                    {[50, 100, 500].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updateWordOffset(wordHighlightOffsetMs + d)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] text-[11px] font-bold cursor-pointer"
                      >
                        +{d}ms
                      </button>
                    ))}
                  </div>
                </div>

                {/* Subtitle line offset control (saved per video) */}
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-[var(--border-subtle,#333537)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Geser baris subtitle ({subtitleOffsetSec >= 0 ? '+' : ''}
                      {subtitleOffsetSec.toFixed(1)}s)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateSubOffset(subtitleOffsetSec - 0.5)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] text-[11px] font-bold cursor-pointer"
                      >
                        −0.5s
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSubOffset(subtitleOffsetSec - 0.1)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] text-[11px] font-bold cursor-pointer"
                      >
                        −0.1s
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSubOffset(0)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] text-[11px] font-semibold cursor-pointer"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSubOffset(subtitleOffsetSec + 0.1)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] text-[11px] font-bold cursor-pointer"
                      >
                        +0.1s
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSubOffset(subtitleOffsetSec + 0.5)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] text-[11px] font-bold cursor-pointer"
                      >
                        +0.5s
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-5}
                    max={5}
                    step={0.1}
                    value={Math.max(-5, Math.min(5, subtitleOffsetSec))}
                    aria-label="Geser baris subtitle"
                    onChange={(e) => updateSubOffset(Number(e.target.value))}
                    style={{ accentColor: 'var(--app-accent-primary, #38bdf8)' }}
                    className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] cursor-pointer"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Nilai positif memajukan subtitle/warna, negatif memundurkan. Tersimpan otomatis per video.
                  </p>
                </div>

                {/* Normal-mode overlay vertical position */}
                <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-[var(--border-subtle,#333537)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Posisi subtitle overlay ({prefs.subtitleNormalBottomOffsetPx}px)
                    </span>
                    {prefs.subtitleNormalBottomOffsetPx !==
                      DEFAULT_WATCH_PREFS.subtitleNormalBottomOffsetPx && (
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({
                            subtitleNormalBottomOffsetPx:
                              DEFAULT_WATCH_PREFS.subtitleNormalBottomOffsetPx,
                          })
                        }
                        style={{ color: 'var(--accent, #a8c7fa)' }}
                        className="text-[11px] font-medium hover:underline cursor-pointer shrink-0"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={180}
                    step={4}
                    value={prefs.subtitleNormalBottomOffsetPx}
                    aria-label="Posisi subtitle overlay mode normal"
                    onChange={(e) =>
                      updatePrefs({
                        subtitleNormalBottomOffsetPx: Math.round(Number(e.target.value)),
                      })
                    }
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[var(--bg-elevated,#282a2c)] cursor-pointer"
                  />
                </div>

                {/* Font subtitle + AI Word-Sync + AI Furigana */}
                <div
                  className="pt-2.5 space-y-2.5"
                  style={{ borderTop: '1px solid var(--db-border)' }}
                >
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Font subtitle
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {SUBTITLE_FONT_OPTIONS.map((opt) => {
                        const active = prefs.subtitleFont === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updatePrefs({ subtitleFont: opt.id })}
                            style={{
                              fontFamily: opt.family,
                              backgroundColor: active
                                ? 'var(--accent-soft, rgba(168, 199, 250, 0.14))'
                                : 'transparent',
                              color: active
                                ? 'var(--accent, #a8c7fa)'
                                : 'var(--text-primary, #e3e3e3)',
                              borderColor: active
                                ? 'var(--accent, #a8c7fa)'
                                : 'var(--border-subtle, #333537)',
                            }}
                            className="h-7 rounded-lg border text-[11px] font-medium cursor-pointer"
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {activeVideo && !activeVideo.videoId.startsWith('local-') && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        disabled={aiTranscribing}
                        onClick={() => void handleAiTranscribe()}
                        className="db-btn-secondary w-full"
                      >
                        {aiTranscribing ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Menyinkronkan kata...
                          </>
                        ) : (
                          'Sinkronkan timestamp kata (AI)'
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={aiFuriganaBusy}
                        onClick={() => void handleFillFuriganaWithAi()}
                        className="db-btn-secondary w-full"
                      >
                        {aiFuriganaBusy ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Melengkapi furigana...
                          </>
                        ) : (
                          'Lengkapi furigana kanji (AI)'
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    clearAllWatchData();
                    setHistory([]);
                    setSavedSentences([]);
                    setPracticeLog({ dailySeconds: {}, totalSeconds: 0 });
                    setActiveVideo(null);
                    setOptionsOpen(false);
                    toast.success('Riwayat Video Immersion dibersihkan');
                  }}
                  className="text-[11px] font-semibold text-rose-500 hover:underline text-left cursor-pointer"
                >
                  Hapus riwayat video &amp; latihan lokal
                </button>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Study Dock (clean hairline panel + underline tabs) */}
        {!cleanMode && (
        <div className="lg:col-span-5 relative min-h-[300px] lg:min-h-[560px]">
          <aside
            className="flex flex-col overflow-hidden h-[50vh] min-h-[300px] max-h-[460px] lg:h-auto lg:min-h-0 lg:max-h-none lg:absolute lg:inset-0 rounded-[8px]"
            style={{
              backgroundColor: 'var(--db-surface)',
              border: '1px solid var(--db-border)',
            }}
          >
          <div className="db-tabs px-3 pt-1 shrink-0">
            {(
              [
                {
                  id: 'transcript',
                  label: 'Transkrip',
                  count: activeVideo?.cues.length,
                },
                { id: 'media', label: 'Media' },
                { id: 'vocab', label: 'Kosakata' },
                { id: 'drill', label: 'Drill' },
              ] as Array<{ id: SideTab; label: string; count?: number }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                data-active={sideTab === t.id ? 'true' : 'false'}
                onClick={() => setSideTab(t.id)}
                className="db-tab"
              >
                <span>{t.label}</span>
                {typeof t.count === 'number' && t.count > 0 && (
                  <span className="db-faint tabular-nums">{t.count}</span>
                )}
              </button>
            ))}
          </div>

          <div
            ref={transcriptScrollRef}
            onPointerDown={(e) => {
              captionScrollGestureRef.current = {
                x: e.clientX,
                y: e.clientY,
                moved: false,
              };
            }}
            onPointerMove={(e) => {
              const g = captionScrollGestureRef.current;
              if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) >= 8) {
                g.moved = true;
              }
            }}
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-3"
          >
            {sideTab === 'transcript' && (
              <>
                {!activeVideo || activeVideo.cues.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-3">
                    <Subtitles className="w-7 h-7 mx-auto text-slate-400" />
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeVideo
                        ? 'Video ini belum punya subtitle YouTube. Buat otomatis pakai AI (Groq Whisper gratis) atau unggah file subtitle.'
                        : 'Belum ada baris transkrip. Cari video YouTube di atas atau unggah file subtitle.'}
                    </p>
                    <div className="flex flex-col gap-2">
                      {activeVideo && !activeVideo.videoId.startsWith('local-') && (
                        <button
                          type="button"
                          disabled={aiTranscribing}
                          onClick={() => void handleAiTranscribe()}
                          className="db-btn-secondary w-full"
                        >
                          {aiTranscribing ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Mentranskrip audio...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.5} />
                              Buat transkrip AI (gratis)
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => localSubRef.current?.click()}
                        className="rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] hover:border-[var(--db-border,var(--border-subtle,#333537))] text-xs font-bold px-4 py-2 cursor-pointer"
                      >
                        Upload .srt / .vtt / .ass
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)]/80 border border-slate-200 dark:border-[var(--border-subtle,#333537)] px-2.5 py-1.5">
                        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <input
                          type="text"
                          value={transcriptQuery}
                          onChange={(e) => setTranscriptQuery(e.target.value)}
                          placeholder="Cari kata atau arti..."
                          className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={
                          batchTranslating || missingTranslationCount === 0
                        }
                        onClick={() => void handleBatchTranslateAll()}
                        className="db-btn-secondary shrink-0"
                        title="Terjemahkan semua baris transkrip ke Bahasa Indonesia"
                      >
                        {batchTranslating ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            {translatePct}%
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3 h-3" strokeWidth={1.5} />
                            {missingTranslationCount === 0
                              ? 'ID ✓'
                              : 'Sub Indo'}
                          </>
                        )}
                      </button>
                    </div>

                    {tracks.length > 1 && (
                      <select
                        value={activeVideo.languageCode}
                        onChange={(e) =>
                          handleLoadYouTube(
                            `https://www.youtube.com/watch?v=${activeVideo.videoId}`,
                            e.target.value
                          )
                        }
                        className="w-full rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)] border border-slate-200 dark:border-[var(--border-subtle,#333537)] px-2.5 py-1.5 text-xs outline-none"
                      >
                        {tracks.map((tr, i) => (
                          <option
                            key={`${tr.languageCode}-${i}`}
                            value={tr.languageCode}
                          >
                            {tr.name} {tr.isAuto ? '(Auto)' : ''}
                          </option>
                        ))}
                      </select>
                    )}

                    {/* Compact vocab mastery bar */}
                    <div className="space-y-1.5 pb-1">
                      <div className="flex justify-between db-muted tabular-nums">
                        <span>{vocabStats.total} kata unik</span>
                        <span style={{ color: 'var(--db-ink)', fontWeight: 600 }}>
                          {vocabStats.knownPct}% hafal
                        </span>
                      </div>
                      <div className="db-progress-track flex" style={{ height: '4px' }}>
                        <div
                          className="h-full"
                          style={{
                            width: `${vocabStats.knownPct}%`,
                            backgroundColor: 'var(--db-accent)',
                          }}
                        />
                        <div
                          className="h-full"
                          style={{
                            width: `${vocabStats.learningPct}%`,
                            backgroundColor: 'var(--db-ink-faint)',
                          }}
                        />
                      </div>
                    </div>

                    {/* Windowed transcript list (~60 rows around active cue) so 1,000+ cue
                        videos stay buttery smooth on mobile Safari & Chrome. */}
                    {(() => {
                      const isSearchingList = transcriptQuery.trim().length > 0;
                      const totalFiltered = filteredCues.length;
                      let startIdx = 0;
                      let endIdx = totalFiltered;
                      if (isSearchingList) {
                        endIdx = Math.min(totalFiltered, 80);
                      } else if (totalFiltered > 70) {
                        const anchor = activeCueIndex >= 0 ? activeCueIndex : 0;
                        startIdx = Math.max(0, anchor - 20);
                        endIdx = Math.min(totalFiltered, startIdx + 60);
                        if (endIdx - startIdx < 60) {
                          startIdx = Math.max(0, endIdx - 60);
                        }
                      }
                      const visibleCues = filteredCues.slice(startIdx, endIdx);
                      return (
                        <div
                          data-watch-selectable="true"
                          className="divide-y divide-slate-200/70 dark:divide-slate-800 select-text"
                        >
                          {startIdx > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const target = filteredCues[Math.max(0, startIdx - 1)];
                                if (target) seekToSeconds(target.startMs / 1000, isPlaying);
                              }}
                              className="w-full py-2 text-xs db-btn-text justify-center"
                            >
                              ↑ {startIdx} baris sebelumnya (loncat ke atas)
                            </button>
                          )}
                          {visibleCues.map((cue) => {
                            const isActive = activeCue?.id === cue.id;
                            const selectedForRow =
                              activeLookup &&
                              selectedTokenKey?.startsWith(`list-${cue.id}-`)
                                ? selectedTokenKey
                                : null;
                            return (
                              <MemoTranscriptRow
                                key={cue.id}
                                cue={cue}
                                isActive={isActive}
                                showTranslation={prefs.showTranslation}
                                highlightColor={prefs.activeHighlightColor}
                                activeContent={
                                  isActive ? renderTokens(cue, 'list') : null
                                }
                                rowRef={activeCueRef}
                                onSeek={handleRowSeek}
                                renderStatic={renderStaticListTokens}
                                showFurigana={prefs.showFurigana}
                                colorizeWords={prefs.colorizeWords}
                                isDarkMode={isDarkMode}
                                selectedForRow={selectedForRow}
                                dictReadingMap={dictReadingMap}
                              />
                            );
                          })}
                          {endIdx < totalFiltered && (
                            <button
                              type="button"
                              onClick={() => {
                                const target = filteredCues[endIdx];
                                if (target) seekToSeconds(target.startMs / 1000, isPlaying);
                              }}
                              className="w-full py-2 text-[11px] font-semibold text-[var(--db-accent,var(--accent,#a8c7fa))] dark:text-[var(--db-accent,var(--accent,#a8c7fa))] hover:bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] rounded-lg cursor-pointer"
                            >
                              ↓ {totalFiltered - endIdx} baris berikutnya
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </>
                )}
              </>
            )}

            {sideTab === 'media' && (
              <div className="space-y-4">
                {/* Context-aware recommendations matching the currently playing video */}
                {isEmbeddableYouTube && activeVideo && (
                  <div className="space-y-2 pb-3 border-b border-slate-200 dark:border-[var(--border-subtle,#333537)]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Rekomendasi Terkait Video Ini
                      </div>
                      {relatedVideos.length > 0 && (
                        <span className="text-[10px] font-semibold text-[var(--db-accent,var(--accent,#a8c7fa))] dark:text-[var(--db-accent,var(--accent,#a8c7fa))] tabular-nums">
                          {relatedVideos.length} video
                        </span>
                      )}
                    </div>

                    {loadingRelatedVideos && (
                      <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
                        <Loader2 className="w-4 h-4 animate-spin text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                        Mencari episode &amp; video terkait...
                      </div>
                    )}

                    {!loadingRelatedVideos && relatedVideos.length > 0 && (
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {relatedVideos.map((v) => (
                          <button
                            key={v.videoId}
                            type="button"
                            onClick={() => {
                              setDismissedPauseOverlay(false);
                              setUrlInput(
                                `https://www.youtube.com/watch?v=${v.videoId}`
                              );
                              void handleLoadYouTube(v.videoId);
                            }}
                            className="w-full flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] hover:border-[var(--db-border,var(--border-subtle,#333537))] bg-slate-50/50 dark:bg-[var(--bg-elevated,#282a2c)]/40 p-2 text-left transition cursor-pointer"
                          >
                            <div className="relative w-24 aspect-video rounded-lg overflow-hidden bg-[var(--bg-elevated,#282a2c)] shrink-0">
                              <img
                                src={v.thumbnailUrl || getYouTubeThumbnailUrl(v.videoId)}
                                alt=""
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                              {v.durationText && (
                                <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-semibold tabular-nums text-white">
                                  {v.durationText}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                                {v.title}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate mt-0.5">
                                {[v.channel, v.viewsText, v.publishedText].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Direct YouTube browse categories (no cookies needed!) */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Jelajah YouTube Langsung
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeCategories.map((cat) => (
                      <button
                        key={cat.label}
                        type="button"
                        onClick={() => {
                          setUrlInput(cat.query);
                          void handleSearchYouTube(cat.query);
                        }}
                        className="rounded-full bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)] hover:bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] hover:text-[var(--db-accent,var(--accent,#a8c7fa))] dark:hover:text-[var(--db-accent,var(--accent,#a8c7fa))] border border-slate-200 dark:border-[var(--border-subtle,#333537)] px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition"
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {searching && (
                    <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                      Mencari video YouTube...
                    </div>
                  )}

                  {!searching && searchResults.length > 0 && (
                    <div className="space-y-2 pt-1 max-h-72 overflow-y-auto pr-1">
                      {searchResults.map((v) => (
                        <button
                          key={v.videoId}
                          type="button"
                          onClick={() => {
                            setUrlInput(
                              `https://www.youtube.com/watch?v=${v.videoId}`
                            );
                            void handleLoadYouTube(v.videoId);
                          }}
                          className="w-full flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] hover:border-[var(--db-border,var(--border-subtle,#333537))] bg-slate-50/50 dark:bg-[var(--bg-elevated,#282a2c)]/40 p-2 text-left transition cursor-pointer"
                        >
                          <div className="relative w-24 aspect-video rounded-lg overflow-hidden bg-[var(--bg-elevated,#282a2c)] shrink-0">
                            <img
                              src={v.thumbnailUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                            {v.durationText && (
                              <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] tabular-nums text-white">
                                {v.durationText}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                              {v.title}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate mt-0.5">
                              {[v.channel, v.viewsText, v.publishedText].filter(Boolean).join(' · ')}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[var(--border-subtle,#333537)]">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Media &amp; Subtitle Lokal
                  </div>
                  <button
                    type="button"
                    onClick={() => localVideoRef.current?.click()}
                    className="w-full flex items-center justify-between rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] bg-slate-50 dark:bg-[var(--bg-elevated,#282a2c)]/50 hover:border-[var(--db-border,var(--border-subtle,#333537))] px-3 py-2 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">File video</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {localVideoName || 'MP4 / WebM / MKV'}
                      </div>
                    </div>
                    <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => localSubRef.current?.click()}
                    className="w-full flex items-center justify-between rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] bg-slate-50 dark:bg-[var(--bg-elevated,#282a2c)]/50 hover:border-[var(--db-border,var(--border-subtle,#333537))] px-3 py-2 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">
                        Subtitle Jepang (.srt/.vtt/.ass)
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {localSubName || 'Pilih file'}
                      </div>
                    </div>
                    <Subtitles className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => localIdSubRef.current?.click()}
                    className="w-full flex items-center justify-between rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] bg-slate-50 dark:bg-[var(--bg-elevated,#282a2c)]/50 hover:border-[var(--db-border,var(--border-subtle,#333537))] px-3 py-2 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">
                        Sub Indo tambahan (opsional)
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {localIdSubName || 'Pilih file .srt/.vtt/.ass'}
                      </div>
                    </div>
                    <Languages className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasteOpen(true)}
                    className="w-full rounded-xl border border-dashed border-slate-300 dark:border-[var(--border-subtle,#333537)] hover:border-[var(--db-border,var(--border-subtle,#333537))] py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Tempel transkrip teks manual…
                  </button>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[var(--border-subtle,#333537)]">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Riwayat Video
                  </div>
                  {history.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      Belum ada video yang dibuka.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {history.map((v) => (
                        <div
                          key={v.videoId}
                          onClick={() => handleOpenSavedVideo(v)}
                          className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] p-2 hover:border-[var(--db-border,var(--border-subtle,#333537))] cursor-pointer"
                        >
                          <img
                            src={v.thumbnailUrl}
                            alt=""
                            className="w-16 h-10 rounded-lg object-cover bg-[var(--bg-elevated,#282a2c)] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold truncate">
                              {v.title}
                            </div>
                            <div className="text-[10px] text-[var(--db-accent,var(--accent,#a8c7fa))] dark:text-[var(--db-accent,var(--accent,#a8c7fa))]">
                              {formatTimestamp(v.lastPositionSec)}
                              {v.cues.length > 0 &&
                                ` · ${v.cues.length} baris`}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHistory(removeWatchHistoryItem(v.videoId));
                              if (activeVideo?.videoId === v.videoId) {
                                setActiveVideo(null);
                              }
                            }}
                            className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {sideTab === 'vocab' && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)] border border-slate-200 dark:border-[var(--border-subtle,#333537)] px-2.5 py-1.5">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={vocabSearch}
                    onChange={(e) => setVocabSearch(e.target.value)}
                    placeholder="Cari kosakata tersimpan..."
                    className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ['all', 'Semua'],
                      ['learning', 'Belajar'],
                      ['known', 'Hafal'],
                      ['new', 'Baru'],
                    ] as Array<['all' | VocabStatus, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setVocabFilter(id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                        vocabFilter === id
                          ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))]'
                          : 'border-slate-200 dark:border-[var(--border-subtle,#333537)] text-slate-500'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {vocabEntries.length === 0 && savedSentences.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 py-8">
                    {isEnMode
                      ? 'Ketuk kata di transkrip lalu simpan lewat popup EN-IDict.'
                      : 'Ketuk kata di transkrip lalu simpan lewat popup Jitendex JP-ID.'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {vocabEntries.slice(0, 80).map(([word, entry]) => {
                      const b = VOCAB_BADGE[entry.status];
                      return (
                        <div
                          key={word}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">
                              {word}
                            </div>
                            {entry.customMeaning && (
                              <div className="text-[11px] text-slate-500 truncate">
                                {entry.customMeaning}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void speakJapanese(word)}
                              className="p-1 text-slate-400 hover:text-[var(--db-accent,var(--accent,#a8c7fa))] cursor-pointer"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${b.className}`}
                            >
                              {b.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSetVocabStatus(word, 'new')}
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {savedSentences.length > 0 && (
                      <div className="pt-3 space-y-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Kalimat Tersimpan ({savedSentences.length})
                        </div>
                        {savedSentences.map((s) => (
                          <div
                            key={s.id}
                            className="rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] p-2.5 space-y-1 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-medium">{s.text}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSavedSentences(removeSavedSentence(s.id))
                                }
                                className="text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            {s.translation && (
                              <p className="text-[11px] text-slate-500">
                                {s.translation}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {sideTab === 'drill' && (
              <>
                {drillMode === 'menu' ? (
                  <div className="space-y-2.5">
                    {(
                      [
                        {
                          id: 'dictation',
                          title: 'Dengar & Tulis',
                          desc: 'Ketik ulang kalimat aktif dari audionya',
                          icon: Subtitles,
                        },
                        {
                          id: 'shadowing',
                          title: 'Rekam Ucap',
                          desc: 'Tirukan pengucapan dan bandingkan rekamanmu',
                          icon: Mic,
                        },
                        {
                          id: 'cloze',
                          title: 'Isi Rumpang',
                          desc: `${clozeItems.length} soal dari kata simpananmu`,
                          icon: Layers,
                        },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDrillMode(m.id)}
                        className="w-full flex items-center gap-3 rounded-xl border border-slate-200 dark:border-[var(--border-subtle,#333537)] hover:border-[var(--db-border,var(--border-subtle,#333537))] p-3 text-left cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-lg bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] dark:text-[var(--db-accent,var(--accent,#a8c7fa))] flex items-center justify-center shrink-0">
                          <m.icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold">{m.title}</div>
                          <div className="text-[11px] text-slate-500">
                            {m.desc}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </button>
                    ))}

                    <div className="rounded-xl bg-slate-50 dark:bg-[var(--bg-elevated,#282a2c)]/50 border border-slate-200/80 dark:border-[var(--border-subtle,#333537)]/60 p-3 space-y-3">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div>
                          <div className="text-sm font-extrabold flex items-center justify-center gap-1">
                            <Flame className="w-3.5 h-3.5 text-amber-500" />
                            {summary.streakDays}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Streak
                          </div>
                        </div>
                        <div>
                          <div className="text-sm font-extrabold flex items-center justify-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                            {summary.todayMinutes}m
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Hari ini
                          </div>
                        </div>
                        <div>
                          <div className="text-sm font-extrabold">
                            {summary.totalMinutes}m
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Total
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-7 gap-1 items-end h-12">
                        {summary.last7Days.map((d, i) => (
                          <div
                            key={i}
                            className="flex flex-col items-center gap-1 h-full justify-end"
                          >
                            <div
                              className={`w-full rounded-t ${
                                d.minutes > 0
                                  ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))]'
                                  : 'bg-slate-200 dark:bg-slate-700'
                              }`}
                              style={{
                                height:
                                  d.minutes > 0
                                    ? `${Math.max(
                                        20,
                                        Math.round((d.minutes / maxMin) * 100)
                                      )}%`
                                    : '4px',
                              }}
                            />
                            <span className="text-[9px] text-slate-400">
                              {d.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setDrillMode('menu')}
                      className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Kembali
                    </button>

                    {drillMode === 'dictation' && (
                      <div className="space-y-2.5">
                        {!activeCue ? (
                          <p className="text-xs text-slate-500">
                            Muat video &amp; subtitle terlebih dahulu.
                          </p>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => void speakJapanese(activeCue.text)}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] text-xs font-bold py-2 cursor-pointer"
                            >
                              <Volume2 className="w-4 h-4" />
                              Putar Audio
                            </button>
                            <textarea
                              rows={3}
                              value={dictationInput}
                              onChange={(e) => {
                                setDictationInput(e.target.value);
                                setDictationChecked(false);
                              }}
                              placeholder="Tulis kalimat yang kamu dengar..."
                              className="w-full rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] bg-transparent p-2.5 text-sm outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setDictationChecked(true)}
                              className="w-full rounded-xl border border-[var(--db-border,var(--border-subtle,#333537))] text-[var(--db-accent,var(--accent,#a8c7fa))] dark:text-[var(--db-accent,var(--accent,#a8c7fa))] text-xs font-bold py-2 cursor-pointer"
                            >
                              Cek Jawaban
                            </button>
                            {dictationChecked && (
                              <div className="rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)] p-3 text-xs space-y-1">
                                <div className="font-bold text-sm">
                                  {activeCue.text}
                                </div>
                                {activeCue.translation && (
                                  <div className="text-slate-500">
                                    {activeCue.translation}
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {drillMode === 'shadowing' && (
                      <div className="space-y-2.5">
                        {!activeCue ? (
                          <p className="text-xs text-slate-500">
                            Muat video &amp; subtitle terlebih dahulu.
                          </p>
                        ) : (
                          <>
                            <div className="rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)] p-3 text-sm font-medium">
                              {activeCue.text}
                            </div>
                            <button
                              type="button"
                              onClick={() => void speakJapanese(activeCue.text)}
                              className="w-full rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] py-2 text-xs font-bold cursor-pointer"
                            >
                              Dengar Contoh
                            </button>
                            <button
                              type="button"
                              onClick={toggleRecording}
                              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl text-white text-xs font-bold py-2 cursor-pointer ${
                                isRecording
                                  ? 'bg-rose-600 animate-pulse'
                                  : 'bg-[var(--db-accent,var(--accent,#a8c7fa))]'
                              }`}
                            >
                              {isRecording ? (
                                <>
                                  <Square className="w-3.5 h-3.5 fill-white" />
                                  Stop
                                </>
                              ) : (
                                <>
                                  <Mic className="w-3.5 h-3.5" />
                                  Rekam
                                </>
                              )}
                            </button>
                            {recordedAudioUrl && (
                              <audio
                                src={recordedAudioUrl}
                                controls
                                className="w-full h-9"
                              />
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {drillMode === 'cloze' && (
                      <div className="space-y-2.5">
                        {clozeItems.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            Simpan minimal 1 kata berstatus Belajar yang muncul
                            di video aktif.
                          </p>
                        ) : (
                          (() => {
                            const item =
                              clozeItems[clozeIdx % clozeItems.length];
                            const ok = clozeInput.trim() === item.word.trim();
                            return (
                              <>
                                <div className="rounded-xl bg-slate-100 dark:bg-[var(--bg-elevated,#282a2c)] p-3 text-sm">
                                  {clozeRevealed ? item.sentence : item.blanked}
                                </div>
                                <input
                                  type="text"
                                  value={clozeInput}
                                  onChange={(e) => {
                                    setClozeInput(e.target.value);
                                    setClozeRevealed(false);
                                  }}
                                  placeholder="Isi kata yang kosong..."
                                  className="w-full rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] bg-transparent px-3 py-2 text-sm outline-none"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setClozeRevealed(true)}
                                    className="rounded-xl bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] text-xs font-bold py-2 cursor-pointer"
                                  >
                                    Cek
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setClozeIdx((i) => i + 1);
                                      setClozeInput('');
                                      setClozeRevealed(false);
                                    }}
                                    className="rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] text-xs font-bold py-2 cursor-pointer"
                                  >
                                    Lanjut
                                  </button>
                                </div>
                                {clozeRevealed && (
                                  <div
                                    className={`text-xs font-bold ${
                                      ok
                                        ? 'text-[var(--db-accent,var(--accent,#a8c7fa))]'
                                        : 'text-amber-500'
                                    }`}
                                  >
                                    {ok
                                      ? `Benar! "${item.word}"`
                                      : `Jawabannya: "${item.word}"`}
                                  </div>
                                )}
                              </>
                            );
                          })()
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
        </div>
        )}

        {/* RIGHT: Dedicated Tanya AI Side Panel in Mode Fokus (fills right space beside video) */}
        {cleanMode && aiExplainOpenCueId && (
          <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-[480px]">
            <aside className="card-pro rounded-2xl overflow-hidden flex flex-col h-full lg:absolute lg:inset-0">
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-[var(--border-subtle,#333537)] bg-slate-50/70 dark:bg-[var(--bg-surface,#1e1f20)]/60 shrink-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Penjelasan
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateAiPanelPrefs({ fontSizePx: aiPanelPrefs.fontSizePx - 1 })
                    }
                    aria-label="Perkecil teks penjelasan"
                    className="w-6 h-6 rounded-md text-[10.5px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-white/10 cursor-pointer flex items-center justify-center"
                  >
                    A−
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateAiPanelPrefs({ fontSizePx: aiPanelPrefs.fontSizePx + 1 })
                    }
                    aria-label="Perbesar teks penjelasan"
                    className="w-6 h-6 rounded-md text-[10.5px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-white/10 cursor-pointer flex items-center justify-center"
                  >
                    A+
                  </button>
                  {activeCue && aiExplainOpenCueId !== activeCue.id && (
                    <button
                      type="button"
                      onClick={() => void handleExplainActiveCue()}
                      className="px-2 py-1 rounded-md text-[10.5px] font-medium border border-slate-300 dark:border-[var(--border-subtle,#333537)] text-slate-600 dark:text-slate-300 cursor-pointer transition"
                    >
                      Baris Aktif
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAiExplainOpenCueId(null)}
                    title="Tutup panel penjelasan"
                    className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div
                ref={aiChatScrollRef}
                className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-3 text-slate-700 dark:text-slate-200"
                style={{ fontSize: `${aiPanelPrefs.fontSizePx}px` }}
              >
                {aiExplainQuote && (
                  <p
                    style={{
                      borderColor: 'var(--app-accent-primary, #38bdf8)',
                      backgroundColor:
                        'var(--app-accent-soft, rgba(56, 189, 248, 0.12))',
                    }}
                    className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white rounded-xl px-3 py-2 border-l-2 leading-relaxed"
                  >
                    &ldquo;{aiExplainQuote}&rdquo;
                  </p>
                )}
                {aiExplainBusy && !aiExplainMap[aiExplainOpenCueId] ? (
                  <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 py-4">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Menganalisis kalimat...
                  </div>
                ) : aiExplainError && !aiExplainMap[aiExplainOpenCueId] ? (
                  <div
                    className="rounded-xl border p-3 space-y-2 text-xs"
                    style={{
                      borderColor: 'rgba(248, 113, 113, 0.35)',
                      backgroundColor: 'rgba(248, 113, 113, 0.08)',
                      color: '#fca5a5',
                    }}
                  >
                    <p>{aiExplainError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        const tgt = aiExplainTarget;
                        if (tgt) {
                          void handleExplainText(tgt.text, tgt.cacheKey, tgt.useCueContext);
                        }
                      }}
                      className="px-3 py-1 rounded-lg text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-elevated, #282a2c)',
                        color: 'var(--text-primary, #e3e3e3)',
                      }}
                    >
                      Coba lagi
                    </button>
                  </div>
                ) : (
                  <div className="space-y-0.5 leading-relaxed">
                    {renderFormattedAiText(aiExplainMap[aiExplainOpenCueId] || '')}
                  </div>
                )}

                {/* Follow-up Q&A thread (matches Reader AI Tutor) */}
                {(aiChatMap[aiExplainOpenCueId] || []).map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex ${
                      msg.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      style={
                        msg.role === 'user'
                          ? {
                              backgroundColor:
                                'var(--app-accent-soft, rgba(56, 189, 248, 0.16))',
                              borderColor:
                                'var(--app-accent-border, rgba(56, 189, 248, 0.45))',
                            }
                          : undefined
                      }
                      className={`max-w-[90%] rounded-2xl px-3 py-2 whitespace-pre-wrap leading-relaxed border ${
                        msg.role === 'user'
                          ? 'text-slate-900 dark:text-white font-medium'
                          : 'bg-slate-100/80 dark:bg-[var(--bg-elevated,#282a2c)]/70 border-slate-200 dark:border-[var(--border-subtle,#333537)]/80 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {msg.content ? (
                        <div className="space-y-0.5">
                          {msg.role === 'assistant'
                            ? renderFormattedAiText(msg.content)
                            : msg.content}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-slate-400">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Menjawab...
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Sticky follow-up chat input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendAiFollowUp();
                }}
                className="shrink-0 p-2.5 border-t border-slate-200 dark:border-[var(--border-subtle,#333537)] bg-slate-50/70 dark:bg-[var(--bg-surface,#1e1f20)]/60 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={aiChatInput}
                  onChange={(e) => setAiChatInput(e.target.value)}
                  disabled={aiChatBusy || aiExplainBusy}
                  placeholder="Tanya lanjutan... (mis: bedanya かね vs かな?)"
                  className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] bg-white dark:bg-[var(--bg-page,#131314)]/70 px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--app-accent-primary,#38bdf8)]"
                />
                <button
                  type="submit"
                  disabled={!aiChatInput.trim() || aiChatBusy || aiExplainBusy}
                  style={{
                    backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                    color: 'var(--app-accent-contrast, #06131f)',
                  }}
                  className="shrink-0 w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition hover:brightness-110 disabled:opacity-40"
                  title="Kirim pertanyaan"
                >
                  {aiChatBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>
            </aside>
          </div>
        )}
      </div>
      )}

      {/* Hidden inputs */}
      <input
        ref={localVideoRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handlePickLocalVideo}
      />
      <input
        ref={localSubRef}
        type="file"
        accept=".srt,.vtt,.ass,.ssa,.txt"
        className="hidden"
        onChange={handlePickOriginalSub}
      />
      <input
        ref={localIdSubRef}
        type="file"
        accept=".srt,.vtt,.ass,.ssa,.txt"
        className="hidden"
        onChange={handlePickIndonesianSub}
      />

      {/* Paste transcript modal */}
      {pasteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overscroll-contain"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPasteOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#13151a] p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Tempel Transkrip Manual</h3>
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={8}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Tempel .SRT, .VTT, .ASS, atau teks Jepang (1 kalimat per baris)..."
              className="w-full rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] bg-transparent p-3 text-xs outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-[var(--border-subtle,#333537)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyPastedTranscript}
                className="rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 px-4 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Terapkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dictionary Appearance & Management Modal */}
      {dictSettingsOpen &&
        createPortal(
          <div
            data-app-surface="dashboard-portal"
            onClick={() => setDictSettingsOpen(false)}
            onWheel={(e) => {
              if (e.target === e.currentTarget) e.stopPropagation();
            }}
            className="fixed inset-0 z-[270] bg-black/75 flex items-center justify-center p-0 sm:p-4 overscroll-none"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              data-no-autotranslate="true"
              className="w-full h-[100dvh] sm:h-auto sm:max-w-2xl sm:max-h-[85vh] overflow-y-auto overscroll-contain scrollbar-thin rounded-none sm:rounded-2xl border-0 sm:border border-[var(--db-border)] bg-[var(--db-surface)] text-[var(--db-ink)] shadow-2xl px-4 sm:px-5 pt-[max(16px,env(safe-area-inset-top))] sm:pt-5 pb-[max(16px,env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--db-border)]">
                <div>
                  <h3 className="text-sm font-semibold">
                    Pengaturan Kamus
                  </h3>
                  <p className="text-[11px] text-[var(--db-ink-muted)]">
                    Pengaturan kamus &amp; popup
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDictSettingsOpen(false)}
                  className="p-1.5 rounded-lg text-[var(--db-ink-muted)] hover:bg-[var(--db-surface-subtle)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-1.5 pb-1">
                <button
                  type="button"
                  onClick={() => setDictSettingsTab('dict')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    dictSettingsTab === 'dict'
                      ? isDarkMode
                        ? 'bg-white/[0.12] text-white border-white/[0.18]'
                        : 'bg-zinc-900 text-white border-zinc-900'
                      : isDarkMode
                        ? 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border-white/[0.08]'
                        : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border-zinc-200'
                  }`}
                >
                  Kamus &amp; Tampilan
                </button>
                <button
                  type="button"
                  onClick={() => setDictSettingsTab('anki')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    dictSettingsTab === 'anki'
                      ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))]'
                      : isDarkMode
                        ? 'bg-[var(--bg-elevated,#282a2c)] hover:bg-slate-700 text-slate-300 border-[var(--border-subtle,#333537)]'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                >
                  Integrasi Anki
                </button>
              </div>
              {dictSettingsTab === 'anki' ? (
                <ReaderAnkiPanel
                  config={ankiConfig}
                  onUpdateConfig={handleUpdateAnkiConfig}
                  themeStyle={{
                    subtleBtn: isDarkMode
                      ? 'bg-[var(--bg-elevated,#282a2c)] hover:bg-slate-700 text-slate-200 border border-[var(--border-subtle,#333537)]'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200',
                    mutedText: isDarkMode ? 'text-slate-400' : 'text-slate-500',
                    accentText: isDarkMode ? 'text-[var(--db-accent,var(--accent,#a8c7fa))]' : 'text-[var(--db-accent,var(--accent,#a8c7fa))]',
                  }}
                />
              ) : (
                <ReaderDictionaryPanel
                  dictPrefs={dictPrefs}
                  onUpdateDictPrefs={handleUpdateDictPrefs}
                  themeStyle={{
                    subtleBtn: isDarkMode
                      ? 'bg-[var(--bg-elevated,#282a2c)] hover:bg-slate-700 text-slate-200 border border-[var(--border-subtle,#333537)]'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200',
                    mutedText: isDarkMode ? 'text-slate-400' : 'text-slate-500',
                    accentText: isDarkMode ? 'text-[var(--db-accent,var(--accent,#a8c7fa))]' : 'text-[var(--db-accent,var(--accent,#a8c7fa))]',
                  }}
                  onDictsChanged={(list) => setInstalledDicts(list)}
                />
              )}
            </div>
          </div>,
          portalContainer || document.body
        )}

      {/* Floating "Jelaskan AI" button when user selects/blocks text */}
      {selectedAiChip &&
        createPortal(
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={() => {
              const txt = selectedAiChip.text;
              setSelectedAiChip(null);
              window.getSelection()?.removeAllRanges();
              void handleExplainText(txt, `sel:${txt}`);
            }}
            style={{
              top: selectedAiChip.top,
              left: selectedAiChip.left,
              transform: 'translateX(-50%)',
            }}
            className="fixed z-[265] inline-flex items-center gap-1.5 rounded-lg bg-[#13151a] hover:bg-[#1a1d24] text-zinc-100 text-xs font-medium px-3.5 py-1.5 shadow-xl border border-white/[0.14] cursor-pointer"
          >
            Jelaskan
          </button>,
          portalContainer || document.body
        )}

      {/* Existing Yomitan Dictionary Popup rendered via Portal above navbar / inside Fullscreen */}
      {activeLookup &&
        fullscreenPortalTarget &&
        createPortal(
          <>
            <div
              className={
                isAnyFullscreen
                  ? 'absolute inset-0 z-[55] bg-transparent'
                  : 'fixed inset-0 z-[255] bg-transparent'
              }
              aria-hidden="true"
              onClick={closeActiveLookup}
            />
            <ReaderDictPopup
              lookup={activeLookup}
              panelClassName={
                isDarkMode
                  ? 'bg-[var(--bg-surface,#1e1f20)]/95 border border-[var(--border-subtle,#333537)] text-slate-100 shadow-2xl rounded-2xl'
                  : 'bg-white/95 border border-slate-200 text-slate-900 shadow-2xl rounded-2xl'
              }
              subtleBtnClass={
                isDarkMode
                  ? 'hover:bg-[var(--bg-elevated,#282a2c)] text-slate-300'
                  : 'hover:bg-slate-100 text-slate-600'
              }
              mutedTextClass={isDarkMode ? 'text-slate-400' : 'text-slate-500'}
              isDark={isDarkMode}
              popupPrefs={dictPrefs.popup}
              autoAudio={dictPrefs.autoAudio}
              onUpdatePopupPrefs={(patch) =>
                handleUpdateDictPrefs({
                  ...dictPrefs,
                  popup: { ...dictPrefs.popup, ...patch },
                })
              }
              onSetStatus={handleSetVocabStatus}
              onSpeakWord={(w) => {
                if (/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/.test(w)) {
                  void speakJapanese(w);
                } else if ('speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                  const u = new SpeechSynthesisUtterance(w);
                  u.lang = 'en-US';
                  u.rate = 0.95;
                  window.speechSynthesis.speak(u);
                }
              }}
              ankiConfig={ankiConfig}
              onOpenDictSettings={() => {
                setDictSettingsTab('dict');
                setDictSettingsOpen(true);
              }}
              onOpenAnkiSettings={() => {
                setDictSettingsTab('anki');
                setDictSettingsOpen(true);
              }}
              onClose={closeActiveLookup}
              portalTarget={isAnyFullscreen ? fullscreenPortalTarget : undefined}
              containerAnchored={isAnyFullscreen}
              isRotated90={isRotatedLandscapeActive}
              avoidRect={isAnyFullscreen ? lookupAvoidRect : null}
              safeInsets={
                isAnyFullscreen
                  ? isRotatedLandscapeActive
                    ? { top: 10, right: 32, bottom: 10, left: 52 }
                    : isMobileViewport
                      ? { top: 12, right: 12, bottom: 12, left: 12 }
                      : { top: 14, right: 16, bottom: 14, left: 16 }
                  : undefined
              }
              viewportBounds={
                isAnyFullscreen
                  ? isRotatedLandscapeActive
                    ? { width: viewportDims.h, height: viewportDims.w }
                    : {
                        width: playerStageRef.current?.clientWidth || viewportDims.w,
                        height: playerStageRef.current?.clientHeight || viewportDims.h,
                      }
                  : undefined
              }
            />
          </>,
          fullscreenPortalTarget
        )}

      {/* Compact Subtitle Typography Popover (Aa) */}
      {subTypoOpen &&
        fullscreenPortalTarget &&
        createPortal(
          <div
            ref={subTypoPopoverRef}
            role="dialog"
            aria-label="Tipografi subtitle"
            data-app-surface="dashboard-portal"
            data-subtitle-typo-popover="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              top: isAnyFullscreen ? 'auto' : subTypoPos.top,
              bottom: isAnyFullscreen ? 62 : 'auto',
              left: isAnyFullscreen ? '50%' : subTypoPos.left,
              transform: isAnyFullscreen ? 'translateX(-50%)' : undefined,
              maxWidth: isAnyFullscreen ? 'calc(100% - 24px)' : undefined,
              maxHeight: isAnyFullscreen ? 'calc(100% - 84px)' : 'min(360px, 60vh)',
              backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
              color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
            }}
            className={`${
              isAnyFullscreen ? 'absolute z-[65]' : 'fixed z-[10050]'
            } w-[268px] max-w-[calc(100vw-24px)] overflow-y-auto scrollbar-thin rounded-xl border shadow-xl p-3 space-y-2.5 animate-scale-in`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold">Tipografi</span>
              {isSubtitleTypoModified && (
                <button
                  type="button"
                  onClick={() =>
                    updatePrefs({
                      subtitleFont: DEFAULT_WATCH_PREFS.subtitleFont,
                      subtitleFontSize: DEFAULT_WATCH_PREFS.subtitleFontSize,
                      subtitleSingleLine: DEFAULT_WATCH_PREFS.subtitleSingleLine,
                      subtitleLetterSpacing: DEFAULT_WATCH_PREFS.subtitleLetterSpacing,
                      subtitleBgOpacity: DEFAULT_WATCH_PREFS.subtitleBgOpacity,
                      subtitleOverlayBackground:
                        DEFAULT_WATCH_PREFS.subtitleOverlayBackground,
                      largeText: false,
                    })
                  }
                  style={{ color: 'var(--accent, #a8c7fa)' }}
                  className="text-[11.5px] font-medium hover:underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="space-y-1">
              <span
                className="block text-[11px]"
                style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
              >
                Font
              </span>
              <div className="grid grid-cols-4 gap-1">
                {SUBTITLE_FONT_OPTIONS.map((opt) => {
                  const active = prefs.subtitleFont === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePrefs({ subtitleFont: opt.id })}
                      style={{
                        fontFamily: opt.family,
                        backgroundColor: active
                          ? 'var(--accent-soft, rgba(168, 199, 250, 0.14))'
                          : 'transparent',
                        color: active
                          ? 'var(--accent, #a8c7fa)'
                          : 'var(--text-primary, var(--db-ink, #e3e3e3))',
                        borderColor: active
                          ? 'var(--accent, #a8c7fa)'
                          : 'var(--border-subtle, var(--db-border, #333537))',
                      }}
                      className="h-7 rounded-lg border text-[11.5px] font-medium whitespace-nowrap transition cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}>
                  Ukuran
                </span>
                <span className="tabular-nums font-medium">
                  {prefs.subtitleFontSize}px
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Perkecil ukuran subtitle"
                  onClick={() =>
                    updatePrefs({
                      subtitleFontSize: Math.max(18, prefs.subtitleFontSize - 1),
                    })
                  }
                  style={{
                    borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                    color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                  }}
                  className="w-6 h-6 rounded-full border text-xs leading-none inline-flex items-center justify-center shrink-0 hover:opacity-80 cursor-pointer"
                >
                  −
                </button>
                <input
                  type="range"
                  aria-label="Ukuran subtitle"
                  min={18}
                  max={52}
                  step={1}
                  value={prefs.subtitleFontSize}
                  onChange={(e) =>
                    updatePrefs({ subtitleFontSize: Number(e.target.value) })
                  }
                  className="flex-1 db-range cursor-pointer"
                />
                <button
                  type="button"
                  aria-label="Perbesar ukuran subtitle"
                  onClick={() =>
                    updatePrefs({
                      subtitleFontSize: Math.min(52, prefs.subtitleFontSize + 1),
                    })
                  }
                  style={{
                    borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                    color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                  }}
                  className="w-6 h-6 rounded-full border text-xs leading-none inline-flex items-center justify-center shrink-0 hover:opacity-80 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={prefs.subtitleSingleLine}
              onClick={() =>
                updatePrefs({ subtitleSingleLine: !prefs.subtitleSingleLine })
              }
              className="w-full flex items-center justify-between gap-3 py-0.5 text-[11.5px] cursor-pointer"
            >
              <span
                className="min-w-0 flex-1 text-left"
                style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
              >
                1 Baris (tanpa turun)
              </span>
              <span
                style={{
                  backgroundColor: prefs.subtitleSingleLine
                    ? 'var(--accent, #a8c7fa)'
                    : 'var(--bg-elevated, #282a2c)',
                }}
                className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
              >
                <span
                  style={{
                    backgroundColor: prefs.subtitleSingleLine
                      ? 'var(--accent-on, #062e6f)'
                      : 'var(--text-muted, #9aa0a6)',
                  }}
                  className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                    prefs.subtitleSingleLine ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}>
                  Jarak huruf
                </span>
                <span className="tabular-nums font-medium">
                  {Math.abs(prefs.subtitleLetterSpacing) < 0.005
                    ? 'Normal'
                    : `${prefs.subtitleLetterSpacing > 0 ? '+' : ''}${prefs.subtitleLetterSpacing.toFixed(2)}em`}
                </span>
              </div>
              <input
                type="range"
                aria-label="Jarak huruf subtitle"
                min={-0.02}
                max={0.25}
                step={0.01}
                value={prefs.subtitleLetterSpacing}
                onChange={(e) =>
                  updatePrefs({
                    subtitleLetterSpacing:
                      Math.round(Number(e.target.value) * 100) / 100,
                  })
                }
                className="w-full db-range cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}>
                  Opasitas latar
                </span>
                <span className="tabular-nums font-medium">
                  {effectiveSubBgOpacity}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Opasitas latar subtitle"
                min={0}
                max={100}
                step={5}
                value={effectiveSubBgOpacity}
                onChange={(e) => setSubtitleBgOpacity(Number(e.target.value))}
                style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                className="w-full db-range cursor-pointer"
              />
            </div>
          </div>,
          fullscreenPortalTarget
        )}

      {/* Fullscreen Settings Popover (⚙) */}
      {fsSettingsOpen &&
        isAnyFullscreen &&
        fullscreenPortalTarget &&
        createPortal(
          <div
            ref={fsSettingsPopoverRef}
            role="dialog"
            aria-label="Pengaturan fullscreen"
            data-app-surface="dashboard-portal"
            data-fs-settings-popover="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              bottom: 62,
              left: '50%',
              transform: 'translateX(-50%)',
              maxWidth: 'calc(100% - 24px)',
              maxHeight: 'calc(100% - 88px)',
              backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
              color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
            }}
            className="absolute z-[65] w-[308px] sm:w-[332px] overflow-y-auto overflow-x-hidden scrollbar-thin rounded-xl border shadow-2xl p-3 space-y-2.5 animate-scale-in"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold">Pengaturan</span>
              <button
                type="button"
                onClick={() => {
                  updatePrefs({
                    subtitleFont: DEFAULT_WATCH_PREFS.subtitleFont,
                    subtitleFontSize: DEFAULT_WATCH_PREFS.subtitleFontSize,
                    subtitleSingleLine: DEFAULT_WATCH_PREFS.subtitleSingleLine,
                    subtitleLetterSpacing: DEFAULT_WATCH_PREFS.subtitleLetterSpacing,
                    subtitleBottomOffsetPx: DEFAULT_WATCH_PREFS.subtitleBottomOffsetPx,
                    subtitleNormalBottomOffsetPx:
                      DEFAULT_WATCH_PREFS.subtitleNormalBottomOffsetPx,
                    subtitleBgOpacity: DEFAULT_WATCH_PREFS.subtitleBgOpacity,
                    subtitleOverlayBackground:
                      DEFAULT_WATCH_PREFS.subtitleOverlayBackground,
                    subtitleTextColor: DEFAULT_WATCH_PREFS.subtitleTextColor,
                    subtitleFuriganaColor: DEFAULT_WATCH_PREFS.subtitleFuriganaColor,
                    activeHighlightColor: DEFAULT_WATCH_PREFS.activeHighlightColor,
                    highlightActiveReading: DEFAULT_WATCH_PREFS.highlightActiveReading,
                    pausePerSentence: DEFAULT_WATCH_PREFS.pausePerSentence,
                    subtitleMaskBlur: DEFAULT_WATCH_PREFS.subtitleMaskBlur,
                    subtitleMaskRect: DEFAULT_WATCH_MASK_RECT,
                  });
                  setAiPanelPrefs(DEFAULT_WATCH_AI_PANEL_PREFS);
                  saveWatchAiPanelPrefs(DEFAULT_WATCH_AI_PANEL_PREFS);
                  setPlaybackRate(1);
                  updateSubOffset(0);
                  updateWordOffset(0);
                }}
                style={{ color: 'var(--accent, #a8c7fa)' }}
                className="text-[11.5px] font-medium hover:underline cursor-pointer shrink-0"
              >
                Reset
              </button>
            </div>

            {/* 4-Tab Underline Navigation */}
            <div
              style={{ borderColor: 'var(--border-subtle, #333537)' }}
              className="grid grid-cols-4 border-b"
              role="tablist"
              aria-label="Kategori pengaturan fullscreen"
            >
              {(
                [
                  { id: 'umum', label: 'Umum' },
                  { id: 'gaya', label: 'Gaya' },
                  { id: 'kamus', label: 'Kamus' },
                  { id: 'masker', label: 'Masker' },
                ] as const
              ).map((tab) => {
                const active = fsSettingsTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFsSettingsTab(tab.id)}
                    style={{
                      color: active
                        ? 'var(--accent, #a8c7fa)'
                        : 'var(--text-secondary, #c4c7c5)',
                      borderColor: active ? 'var(--accent, #a8c7fa)' : 'transparent',
                    }}
                    className="pb-2 text-[11.5px] font-medium text-center border-b-2 -mb-px cursor-pointer transition hover:opacity-90"
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Tab: Umum */}
            {fsSettingsTab === 'umum' && (
              <div className="space-y-3 pt-0.5">
                {activeVideo && !activeVideo.videoId.startsWith('local-') && (() => {
                  const hasAiWordSync = cueWordRangesMap.size > 0;
                  return (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={aiTranscribing}
                        onClick={() => void handleAiTranscribe()}
                        style={{
                          backgroundColor: 'var(--bg-elevated, #282a2c)',
                          color: 'var(--text-primary, #f1f3f5)',
                          borderColor: 'var(--border-subtle, rgba(255,255,255,0.1))',
                        }}
                        className="py-1.5 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 transition disabled:opacity-60"
                      >
                        {aiTranscribing ? (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        ) : hasAiWordSync ? (
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: 'var(--accent, #a8c7fa)' }}
                          />
                        ) : null}
                        <span>{aiTranscribing ? 'Sync...' : 'Sync Kata'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={aiFuriganaBusy}
                        onClick={() => void handleFillFuriganaWithAi()}
                        style={{
                          backgroundColor: 'var(--bg-elevated, #282a2c)',
                          color: 'var(--text-primary, #f1f3f5)',
                          borderColor: 'var(--border-subtle, rgba(255,255,255,0.1))',
                        }}
                        className="py-1.5 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 transition disabled:opacity-60"
                      >
                        {aiFuriganaBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        ) : null}
                        <span>{aiFuriganaBusy ? 'Mengisi...' : 'Isi Furigana'}</span>
                      </button>
                    </div>
                  );
                })()}

                {/* Offset Subtitle */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
                      Offset Subtitle
                    </span>
                    <span className="tabular-nums font-medium shrink-0">
                      {formatSubOffsetSec(subtitleOffsetSec)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateSubOffset(subtitleOffsetSec - 0.1)}
                      style={{ borderColor: 'var(--border-subtle, #333537)' }}
                      className="px-2 py-1 rounded-md border text-[11px] tabular-nums hover:bg-[var(--bg-elevated,#282a2c)] cursor-pointer shrink-0"
                    >
                      −0.1
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSubOffset(subtitleOffsetSec + 0.05)}
                      style={{ borderColor: 'var(--border-subtle, #333537)' }}
                      className="px-2 py-1 rounded-md border text-[11px] tabular-nums hover:bg-[var(--bg-elevated,#282a2c)] cursor-pointer shrink-0"
                    >
                      +0.05
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSubOffset(subtitleOffsetSec + 0.1)}
                      style={{ borderColor: 'var(--border-subtle, #333537)' }}
                      className="px-2 py-1 rounded-md border text-[11px] tabular-nums hover:bg-[var(--bg-elevated,#282a2c)] cursor-pointer shrink-0"
                    >
                      +0.1
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateSubOffset(0);
                        updateWordOffset(0);
                      }}
                      style={{ color: 'var(--accent, #a8c7fa)' }}
                      className="ml-auto px-1.5 py-1 text-[11px] font-medium hover:underline cursor-pointer shrink-0"
                    >
                      Reset
                    </button>
                  </div>
                  <input
                    type="range"
                    aria-label="Offset sinkronisasi subtitle"
                    min={-5}
                    max={5}
                    step={0.05}
                    value={Math.max(-5, Math.min(5, subtitleOffsetSec))}
                    onChange={(e) => updateSubOffset(Number(e.target.value))}
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full db-range cursor-pointer"
                  />
                </div>

                {/* Ukuran Subtitle */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span className="font-medium" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
                      Ukuran subtitle
                    </span>
                    <span className="tabular-nums font-medium shrink-0">
                      {prefs.subtitleFontSize}px
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Ukuran subtitle"
                    min={18}
                    max={52}
                    step={1}
                    value={prefs.subtitleFontSize}
                    onChange={(e) =>
                      updatePrefs({ subtitleFontSize: Number(e.target.value) })
                    }
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full db-range cursor-pointer"
                  />
                </div>

                {/* Posisi Subtitle */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span className="font-medium" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
                      Posisi subtitle
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {prefs.subtitleBottomOffsetPx !==
                        DEFAULT_WATCH_PREFS.subtitleBottomOffsetPx && (
                        <button
                          type="button"
                          onClick={() =>
                            updatePrefs({
                              subtitleBottomOffsetPx:
                                DEFAULT_WATCH_PREFS.subtitleBottomOffsetPx,
                            })
                          }
                          style={{ color: 'var(--accent, #a8c7fa)' }}
                          className="text-[10.5px] font-medium hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                      <span className="tabular-nums font-medium">
                        {prefs.subtitleBottomOffsetPx}px
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Posisi vertikal subtitle"
                    min={16}
                    max={320}
                    step={4}
                    value={prefs.subtitleBottomOffsetPx}
                    onChange={(e) =>
                      updatePrefs({
                        subtitleBottomOffsetPx: Math.round(Number(e.target.value)),
                      })
                    }
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full db-range cursor-pointer"
                  />
                </div>

                {/* 4 Compact Switches */}
                <div
                  style={{ borderColor: 'var(--border-subtle, #333537)' }}
                  className="border-t pt-2 space-y-1.5"
                >
                  {(
                    [
                      { key: 'subtitleSingleLine', label: '1 Baris (tanpa turun)', checked: prefs.subtitleSingleLine },
                      { key: 'showFurigana', label: 'Furigana', checked: prefs.showFurigana },
                      { key: 'showTranslation', label: 'Sub Indo', checked: prefs.showTranslation },
                      { key: 'pauseOnWordClick', label: 'Jeda saat lookup', checked: prefs.pauseOnWordClick },
                      { key: 'pausePerSentence', label: 'Jeda / Baris', checked: prefs.pausePerSentence },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      role="switch"
                      aria-checked={item.checked}
                      onClick={() =>
                        updatePrefs({ [item.key]: !item.checked } as Partial<WatchLearnPrefs>)
                      }
                      className="w-full flex items-center justify-between gap-3 py-0.5 text-xs cursor-pointer"
                    >
                      <span
                        className="min-w-0 flex-1 text-left"
                        style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                      >
                        {item.label}
                      </span>
                      <span
                        style={{
                          backgroundColor: item.checked
                            ? 'var(--accent, #a8c7fa)'
                            : 'var(--bg-elevated, #282a2c)',
                        }}
                        className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
                      >
                        <span
                          style={{
                            backgroundColor: item.checked
                              ? 'var(--accent-on, #062e6f)'
                              : 'var(--text-muted, #9aa0a6)',
                          }}
                          className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                            item.checked ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>
                  ))}
                </div>

                {/* Kecepatan */}
                <div
                  style={{ borderColor: 'var(--border-subtle, #333537)' }}
                  className="border-t pt-2 flex items-center justify-between gap-2"
                >
                  <span
                    className="text-[11px] font-medium shrink-0"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    Kecepatan
                  </span>
                  <div className="flex items-center justify-end gap-1">
                    {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => {
                      const active = Math.abs(prefs.playbackRate - rate) < 0.01;
                      return (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => setPlaybackRate(rate)}
                          style={{
                            backgroundColor: active
                              ? 'var(--accent-soft, rgba(168, 199, 250, 0.14))'
                              : 'transparent',
                            borderColor: active
                              ? 'var(--accent, #a8c7fa)'
                              : 'var(--border-subtle, #333537)',
                            color: active
                              ? 'var(--accent, #a8c7fa)'
                              : 'var(--text-primary, #e3e3e3)',
                          }}
                          className="px-1.5 py-0.5 rounded-md border text-[10.5px] font-medium tabular-nums cursor-pointer"
                        >
                          {rate}×
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Panel Penjelasan position & text size */}
                <div
                  style={{ borderColor: 'var(--border-subtle, #333537)' }}
                  className="border-t pt-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
                      Panel Penjelasan
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateAiPanelPrefs({ fontSizePx: aiPanelPrefs.fontSizePx - 1 })
                        }
                        style={{ borderColor: 'var(--border-subtle, #333537)' }}
                        className="px-1.5 py-0.5 rounded border text-[10.5px] cursor-pointer"
                      >
                        A−
                      </button>
                      <span className="tabular-nums text-[10.5px] min-w-[30px] text-center">
                        {aiPanelPrefs.fontSizePx}px
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateAiPanelPrefs({ fontSizePx: aiPanelPrefs.fontSizePx + 1 })
                        }
                        style={{ borderColor: 'var(--border-subtle, #333537)' }}
                        className="px-1.5 py-0.5 rounded border text-[10.5px] cursor-pointer"
                      >
                        A+
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: 'left', label: 'Kiri' },
                        { id: 'right', label: 'Kanan' },
                        { id: 'bottom', label: 'Bawah' },
                        { id: 'custom', label: 'Bebas' },
                      ] as Array<{ id: AiPanelPositionMode; label: string }>
                    ).map((opt) => {
                      const active = aiPanelPrefs.position === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateAiPanelPrefs({ position: opt.id })}
                          style={{
                            backgroundColor: active
                              ? 'var(--accent-soft, rgba(168, 199, 250, 0.14))'
                              : 'transparent',
                            borderColor: active
                              ? 'var(--accent, #a8c7fa)'
                              : 'var(--border-subtle, #333537)',
                            color: active
                              ? 'var(--accent, #a8c7fa)'
                              : 'var(--text-primary, #e3e3e3)',
                          }}
                          className="py-1 rounded-md border text-[10.5px] font-medium cursor-pointer"
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Gaya (Font + Ukuran + 1 Baris + Jarak Huruf + Warna) */}
            {fsSettingsTab === 'gaya' && (
              <div className="space-y-3 pt-0.5">
                <div className="space-y-1">
                  <span
                    className="block text-[11px] font-medium"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    Font
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {SUBTITLE_FONT_OPTIONS.map((opt) => {
                      const active = prefs.subtitleFont === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePrefs({ subtitleFont: opt.id })}
                          style={{
                            fontFamily: opt.family,
                            backgroundColor: active
                              ? 'var(--accent-soft, rgba(168, 199, 250, 0.14))'
                              : 'transparent',
                            color: active
                              ? 'var(--accent, #a8c7fa)'
                              : 'var(--text-primary, #e3e3e3)',
                            borderColor: active
                              ? 'var(--accent, #a8c7fa)'
                              : 'var(--border-subtle, #333537)',
                          }}
                          className="h-7 rounded-lg border text-[11px] font-medium whitespace-nowrap cursor-pointer"
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
                      Jarak huruf
                    </span>
                    <span className="tabular-nums font-medium">
                      {Math.abs(prefs.subtitleLetterSpacing) < 0.005
                        ? 'Normal'
                        : `${prefs.subtitleLetterSpacing > 0 ? '+' : ''}${prefs.subtitleLetterSpacing.toFixed(2)}em`}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Jarak huruf subtitle"
                    min={-0.02}
                    max={0.25}
                    step={0.01}
                    value={prefs.subtitleLetterSpacing}
                    onChange={(e) =>
                      updatePrefs({
                        subtitleLetterSpacing:
                          Math.round(Number(e.target.value) * 100) / 100,
                      })
                    }
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full db-range cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.highlightActiveReading}
                  onClick={() =>
                    updatePrefs({ highlightActiveReading: !prefs.highlightActiveReading })
                  }
                  className="w-full flex items-center justify-between gap-3 py-0.5 text-xs cursor-pointer"
                >
                  <span
                    className="min-w-0 flex-1 text-left"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    Warnai Aktif
                  </span>
                  <span
                    style={{
                      backgroundColor: prefs.highlightActiveReading
                        ? 'var(--accent, #a8c7fa)'
                        : 'var(--bg-elevated, #282a2c)',
                    }}
                    className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
                  >
                    <span
                      style={{
                        backgroundColor: prefs.highlightActiveReading
                          ? 'var(--accent-on, #062e6f)'
                          : 'var(--text-muted, #9aa0a6)',
                      }}
                      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                        prefs.highlightActiveReading ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>

                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-medium shrink-0"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    Highlight
                  </span>
                  <div className="flex items-center gap-1.5 justify-end">
                    {HIGHLIGHT_COLOR_PRESETS.map((c) => {
                      const active = prefs.activeHighlightColor.toLowerCase() === c.hex;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          title={c.label}
                          aria-label={`Warna highlight ${c.label}`}
                          onClick={() =>
                            updatePrefs({
                              highlightActiveReading: true,
                              activeHighlightColor: c.hex,
                            })
                          }
                          style={{ backgroundColor: c.hex }}
                          className={`w-5 h-5 rounded-full cursor-pointer transition border border-black/25 ${
                            active
                              ? 'ring-2 ring-white ring-offset-1 ring-offset-[#1e1f20]'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                    <input
                      type="color"
                      aria-label="Warna highlight kustom"
                      value={prefs.activeHighlightColor}
                      onChange={(e) =>
                        updatePrefs({
                          highlightActiveReading: true,
                          activeHighlightColor: e.target.value,
                        })
                      }
                      className="w-5 h-5 rounded border border-[#333537] bg-transparent cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-medium shrink-0"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    Teks subtitle
                  </span>
                  <div className="flex items-center gap-1.5 justify-end">
                    {SUBTITLE_TEXT_COLOR_PRESETS.map((c) => {
                      const active =
                        prefs.subtitleTextColor.toLowerCase() === c.value.toLowerCase();
                      return (
                        <button
                          key={c.id}
                          type="button"
                          title={c.label}
                          aria-label={`Warna teks ${c.label}`}
                          onClick={() => updatePrefs({ subtitleTextColor: c.value })}
                          style={{
                            backgroundColor: c.swatch,
                            color: '#111',
                          }}
                          className={`w-5 h-5 rounded-full cursor-pointer transition border border-black/25 inline-flex items-center justify-center text-[9px] font-bold ${
                            active
                              ? 'ring-2 ring-white ring-offset-1 ring-offset-[#1e1f20]'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                        >
                          {c.id === 'auto' ? 'A' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-medium shrink-0"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    Furigana
                  </span>
                  <div className="flex items-center gap-1.5 justify-end">
                    {SUBTITLE_FURIGANA_COLOR_PRESETS.map((c) => {
                      const active =
                        prefs.subtitleFuriganaColor.toLowerCase() === c.value.toLowerCase();
                      return (
                        <button
                          key={c.id}
                          type="button"
                          title={c.label}
                          aria-label={`Warna furigana ${c.label}`}
                          onClick={() => updatePrefs({ subtitleFuriganaColor: c.value })}
                          style={{
                            backgroundColor: c.swatch,
                            color: '#111',
                          }}
                          className={`w-5 h-5 rounded-full cursor-pointer transition border border-black/25 inline-flex items-center justify-center text-[9px] font-bold ${
                            active
                              ? 'ring-2 ring-white ring-offset-1 ring-offset-[#1e1f20]'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                        >
                          {c.id === 'auto' ? 'A' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  style={{ borderColor: 'var(--border-subtle, #333537)' }}
                  className="border-t pt-2 space-y-2"
                >
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.subtitleOverlayBackground}
                    onClick={() => toggleSubtitleBg(!prefs.subtitleOverlayBackground)}
                    className="w-full flex items-center justify-between gap-3 py-0.5 text-xs cursor-pointer"
                  >
                    <span
                      className="min-w-0 flex-1 text-left"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      Latar subtitle
                    </span>
                    <span
                      style={{
                        backgroundColor: prefs.subtitleOverlayBackground
                          ? 'var(--accent, #a8c7fa)'
                          : 'var(--bg-elevated, #282a2c)',
                      }}
                      className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
                    >
                      <span
                        style={{
                          backgroundColor: prefs.subtitleOverlayBackground
                            ? 'var(--accent-on, #062e6f)'
                            : 'var(--text-muted, #9aa0a6)',
                        }}
                        className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                          prefs.subtitleOverlayBackground ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-[11px]">
                      <span
                        className="min-w-0 flex-1"
                        style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                      >
                        Opasitas latar
                      </span>
                      <span className="tabular-nums font-medium shrink-0">
                        {effectiveSubBgOpacity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Opasitas latar subtitle"
                      min={0}
                      max={100}
                      step={5}
                      value={effectiveSubBgOpacity}
                      onChange={(e) => setSubtitleBgOpacity(Number(e.target.value))}
                      style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                      className="w-full db-range cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Kamus */}
            {fsSettingsTab === 'kamus' && (
              <div className="space-y-3 pt-0.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      Posisi
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateDictPrefs({
                          ...dictPrefs,
                          popup: {
                            ...dictPrefs.popup,
                            positionMode: DEFAULT_DICT_POPUP_PREFS.positionMode,
                            widthPx: DEFAULT_DICT_POPUP_PREFS.widthPx,
                            heightPx: DEFAULT_DICT_POPUP_PREFS.heightPx,
                            customLeftPct: DEFAULT_DICT_POPUP_PREFS.customLeftPct,
                            customTopPct: DEFAULT_DICT_POPUP_PREFS.customTopPct,
                          },
                        })
                      }
                      style={{ color: 'var(--accent, #a8c7fa)' }}
                      className="text-[10.5px] font-medium hover:underline cursor-pointer shrink-0"
                    >
                      Reset
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'auto', label: 'Auto Track' },
                        { id: 'top-left', label: 'Kiri Atas' },
                        { id: 'top-right', label: 'Kanan Atas' },
                        { id: 'bottom-left', label: 'Kiri Bawah' },
                        { id: 'bottom-right', label: 'Kanan Bawah' },
                        { id: 'custom', label: 'Bebas' },
                      ] as Array<{ id: DictPopupPositionMode; label: string }>
                    ).map((opt) => {
                      const active = dictPrefs.popup.positionMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            handleUpdateDictPrefs({
                              ...dictPrefs,
                              popup: { ...dictPrefs.popup, positionMode: opt.id },
                            })
                          }
                          style={{
                            backgroundColor: active
                              ? 'var(--accent-soft, rgba(168, 199, 250, 0.14))'
                              : 'transparent',
                            borderColor: active
                              ? 'var(--accent, #a8c7fa)'
                              : 'var(--border-subtle, #333537)',
                            color: active
                              ? 'var(--accent, #a8c7fa)'
                              : 'var(--text-primary, #e3e3e3)',
                          }}
                          className="px-1.5 py-1.5 rounded-lg border text-[10.5px] font-medium text-center leading-tight cursor-pointer transition"
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span
                      className="min-w-0 flex-1"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      Lebar popup
                    </span>
                    <span className="tabular-nums font-medium shrink-0">
                      {dictPrefs.popup.widthPx}px
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Lebar popup kamus"
                    min={240}
                    max={760}
                    step={10}
                    value={dictPrefs.popup.widthPx}
                    onChange={(e) =>
                      handleUpdateDictPrefs({
                        ...dictPrefs,
                        popup: {
                          ...dictPrefs.popup,
                          widthPx: Number(e.target.value),
                        },
                      })
                    }
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full db-range cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span
                      className="min-w-0 flex-1"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      Tinggi maksimum
                    </span>
                    <span className="tabular-nums font-medium shrink-0">
                      {dictPrefs.popup.heightPx}px
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Tinggi maksimum popup kamus"
                    min={160}
                    max={800}
                    step={10}
                    value={dictPrefs.popup.heightPx}
                    onChange={(e) =>
                      handleUpdateDictPrefs({
                        ...dictPrefs,
                        popup: {
                          ...dictPrefs.popup,
                          heightPx: Number(e.target.value),
                        },
                      })
                    }
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full db-range cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* Tab: Masker */}
            {fsSettingsTab === 'masker' && (
              <div className="space-y-2.5 pt-0.5">
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      {
                        id: 'overlay',
                        label: 'Overlay',
                        active: prefs.subtitleOverlayOnVideo,
                        onToggle: () =>
                          updatePrefs({
                            subtitleOverlayOnVideo: !prefs.subtitleOverlayOnVideo,
                          }),
                      },
                      {
                        id: 'mask',
                        label: 'Masker',
                        active: prefs.subtitleMaskEnabled,
                        onToggle: () => {
                          const next = !prefs.subtitleMaskEnabled;
                          updatePrefs({ subtitleMaskEnabled: next });
                          if (!next && maskEditing) setMaskEditing(false);
                        },
                      },
                      {
                        id: 'sub',
                        label: 'Sub',
                        active: !prefs.hideSubtitle,
                        onToggle: () =>
                          updatePrefs({ hideSubtitle: !prefs.hideSubtitle }),
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={item.active}
                      onClick={item.onToggle}
                      style={{
                        backgroundColor: item.active
                          ? 'var(--accent-soft, rgba(168, 199, 250, 0.14))'
                          : 'transparent',
                        borderColor: item.active
                          ? 'var(--accent, #a8c7fa)'
                          : 'var(--border-subtle, #333537)',
                        color: item.active
                          ? 'var(--accent, #a8c7fa)'
                          : 'var(--text-primary, #e3e3e3)',
                      }}
                      className="px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={detectingHardsub}
                  onClick={() => void handleAutoDetectHardsub()}
                  style={{
                    backgroundColor: 'var(--accent-soft, rgba(168, 199, 250, 0.14))',
                    color: 'var(--accent, #a8c7fa)',
                    borderColor: 'var(--accent, #a8c7fa)',
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 transition disabled:opacity-60"
                >
                  {detectingHardsub ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {detectingHardsub ? 'Mendeteksi...' : 'Deteksi otomatis (AI)'}
                  </span>
                </button>

                {hardsubStatusMsg && (
                  <div
                    className="text-[11px] text-center"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    {hardsubStatusMsg}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1">
                  {WATCH_MASK_PRESETS.map((preset) => {
                    const mr = prefs.subtitleMaskRect;
                    const active =
                      Math.abs(mr.left - preset.rect.left) < 0.02 &&
                      Math.abs(mr.top - preset.rect.top) < 0.02 &&
                      Math.abs(mr.width - preset.rect.width) < 0.02 &&
                      Math.abs(mr.height - preset.rect.height) < 0.02;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyAndSaveMask(preset.rect)}
                        style={{
                          backgroundColor: active
                            ? 'var(--accent-soft, rgba(168, 199, 250, 0.14))'
                            : 'transparent',
                          borderColor: active
                            ? 'var(--accent, #a8c7fa)'
                            : 'var(--border-subtle, #333537)',
                          color: active
                            ? 'var(--accent, #a8c7fa)'
                            : 'var(--text-primary, #e3e3e3)',
                        }}
                        className="px-1.5 py-1.5 rounded-lg border text-[10.5px] font-medium text-center cursor-pointer transition"
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    updatePrefs({
                      subtitleMaskEnabled: true,
                      subtitleMaskMode: 'blur',
                    });
                    setMaskEditing(true);
                    setFsSettingsOpen(false);
                  }}
                  style={{
                    backgroundColor: maskEditing
                      ? 'var(--accent-soft, rgba(168, 199, 250, 0.16))'
                      : 'var(--bg-elevated, #282a2c)',
                    color: maskEditing
                      ? 'var(--accent, #a8c7fa)'
                      : 'var(--text-primary, #e3e3e3)',
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg text-xs font-medium text-center cursor-pointer hover:opacity-90 transition"
                >
                  Atur area masker
                </button>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span
                      className="min-w-0 flex-1"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      Blur masker
                    </span>
                    <span className="tabular-nums font-medium shrink-0">
                      {prefs.subtitleMaskBlur}px
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Intensitas blur masker"
                    min={4}
                    max={28}
                    step={1}
                    value={prefs.subtitleMaskBlur}
                    onChange={(e) => {
                      const blur = Math.round(Number(e.target.value));
                      updatePrefs({
                        subtitleMaskMode: 'blur',
                        subtitleMaskBlur: blur,
                      });
                      saveWatchMaskProfile({
                        videoId: activeVideo?.videoId,
                        channel: activeVideo?.author,
                        rect: prefs.subtitleMaskRect,
                        blur,
                      });
                    }}
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full db-range cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>,
          fullscreenPortalTarget
        )}
    </div>
  );
};
