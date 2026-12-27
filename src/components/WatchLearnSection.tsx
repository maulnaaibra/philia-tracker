import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  ClipboardPaste,
  Clock,
  FileText,
  Flame,
  Languages,
  Layers,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Search,
  Send,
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
  loadAnkiMiningConfig,
  saveAnkiMiningConfig,
  type AnkiMiningConfig,
} from '../services/ankiConnect';
import {
  loadAppearanceSettings,
  subscribeAppearanceChanges,
} from '../lib/appearance';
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
  DICT_UPDATED_EVENT,
  ensureBuiltinDictionaries,
  listInstalledDictionaries,
  loadDictPrefs,
  lookupWordInDictionaries,
  saveDictPrefs,
  type DictImportProgress,
  type DictLookupResult,
  type DictPrefs,
  type InstalledDictionary,
} from '../lib/yomitanDictStore';
import {
  AI_SYNC_WORKER_URL,
  CURATED_VIDEOS_BY_LANG,
  DEFAULT_WATCH_PREFS,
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
  loadWatchPracticeLog,
  loadWatchPrefs,
  mergeTranslationCues,
  parseSubtitleText,
  removeSavedSentence,
  removeWatchHistoryItem,
  loadGroqApiKey,
  saveFavoriteChannels,
  saveGroqApiKey,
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
  type YouTubeSearchResult,
} from '../lib/youtubeTranscript';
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
import { READER_AI_RELAY_URL } from '../lib/audiobookEngine';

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
    subOffsetSec: Number.isFinite(sub) ? Math.max(-10, Math.min(10, Math.round(sub * 10) / 10)) : 0,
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
    const s = Math.round(subOffsetSec * 10) / 10;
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
            className="font-bold text-slate-900 dark:text-white"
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
              backgroundColor:
                'var(--app-accent-soft, rgba(56, 189, 248, 0.14))',
              color: 'var(--app-accent-primary, #38bdf8)',
            }}
            className="px-1 py-0.5 rounded font-semibold"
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
      // Clean up any stray unmatched double asterisks
      return part.replace(/\*\*/g, '');
    });
  };

  return raw.split(/\r?\n/).map((line, i) => {
    const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
    if (headingMatch) {
      return (
        <div
          key={`ai-l-${i}`}
          className="font-bold text-slate-900 dark:text-white pt-1"
        >
          {renderInline(headingMatch[1], `ai-h-${i}`)}
        </div>
      );
    }
    const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bulletMatch) {
      return (
        <div key={`ai-l-${i}`} className="flex items-start gap-1.5 pl-1">
          <span
            style={{ color: 'var(--app-accent-primary, #38bdf8)' }}
            className="font-bold leading-relaxed select-none"
          >
            •
          </span>
          <span className="flex-1">{renderInline(bulletMatch[1], `ai-b-${i}`)}</span>
        </div>
      );
    }
    if (!line.trim()) {
      return <div key={`ai-l-${i}`} className="h-1.5" />;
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
      'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/30',
  },
  due: {
    label: 'Ulas',
    className:
      'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  known: {
    label: 'Hafal',
    className:
      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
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
    highlightColor,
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
              backgroundColor: `${highlightColor}14`,
              boxShadow: `inset 0 0 0 1px ${highlightColor}66`,
            }
          : undefined
      }
      className={`py-2.5 px-2 -mx-2 rounded-xl transition-colors ${
        isActive ? '' : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
      }`}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => onSeek(cue.startMs / 1000)}
          className="shrink-0 mt-0.5 text-[10px] font-mono font-semibold text-teal-600 dark:text-teal-400 hover:underline w-9 text-left cursor-pointer"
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

export const WatchLearnSection: React.FC = () => {
  const [prefs, setPrefs] = useState<WatchLearnPrefs>(() =>
    typeof window !== 'undefined' ? loadWatchPrefs() : DEFAULT_WATCH_PREFS
  );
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
  const [aiChatMap, setAiChatMap] = useState<
    Record<string, Array<{ role: 'user' | 'assistant'; content: string }>>
  >({});
  const [aiChatInput, setAiChatInput] = useState('');
  const [aiChatBusy, setAiChatBusy] = useState(false);
  const aiChatScrollRef = useRef<HTMLDivElement | null>(null);
  const [dictReadingMap, setDictReadingMap] = useState<Record<string, string>>({});
  const dictReadingAttemptedRef = useRef<Set<string>>(new Set());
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
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ytPlayerRef = useRef<{
    getCurrentTime?: () => number;
    getPlayerState?: () => number;
    getDuration?: () => number;
    seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
    playVideo?: () => void;
    pauseVideo?: () => void;
    setPlaybackRate?: (rate: number) => void;
    destroy?: () => void;
  } | null>(null);
  const ytPlayerReadyRef = useRef<boolean>(false);
  const ytPlayerStateRef = useRef<number>(-1);
  const lastYtTickWallRef = useRef<number>(0);
  const [ytApiFallback, setYtApiFallback] = useState(false);
  const [ytPlayerState, setYtPlayerState] = useState<number>(-1);
  const [pauseDelayElapsed, setPauseDelayElapsed] = useState(false);
  const [dismissedPauseOverlay, setDismissedPauseOverlay] = useState(false);
  const [relatedVideos, setRelatedVideos] = useState<YouTubeSearchResult[]>([]);
  const [loadingRelatedVideos, setLoadingRelatedVideos] = useState(false);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeCueRef = useRef<HTMLDivElement | null>(null);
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
  const syncAnchorRef = useRef<{ mediaSec: number; wallMs: number }>({
    mediaSec: 0,
    wallMs: 0,
  });
  const seekingUntilWallRef = useRef<number>(0);

  const updatePrefs = useCallback((patch: Partial<WatchLearnPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveWatchPrefs(next);
      return next;
    });
  }, []);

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
      if (ytPlayerReadyRef.current && p) {
        try {
          if (func === 'playVideo' && typeof p.playVideo === 'function') {
            p.playVideo();
            return;
          }
          if (func === 'pauseVideo' && typeof p.pauseVideo === 'function') {
            p.pauseVideo();
            return;
          }
          if (func === 'seekTo' && typeof p.seekTo === 'function') {
            p.seekTo(Number(args[0]) || 0, args[1] !== false);
            return;
          }
          if (
            func === 'setPlaybackRate' &&
            typeof p.setPlaybackRate === 'function'
          ) {
            p.setPlaybackRate(Number(args[0]) || 1);
            return;
          }
        } catch {
          // Fall through to postMessage
        }
      }
      ytIframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args, id: 1, channel: 'widget' }),
        'https://www.youtube.com'
      );
    },
    []
  );

  const pausePlayback = useCallback(() => {
    if (localVideoUrl && htmlVideoRef.current) {
      htmlVideoRef.current.pause();
    } else if (isEmbeddableYouTube) {
      sendYtCommand('pauseVideo');
    }
    setIsPlaying(false);
  }, [localVideoUrl, isEmbeddableYouTube, sendYtCommand]);

  const resumePlayback = useCallback(() => {
    if (localVideoUrl && htmlVideoRef.current) {
      void htmlVideoRef.current.play();
    } else if (isEmbeddableYouTube) {
      sendYtCommand('playVideo');
      if (!ytPlayerReadyRef.current) {
        ytIframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
          'https://www.youtube.com'
        );
      }
    }
    setIsPlaying(true);
  }, [localVideoUrl, isEmbeddableYouTube, sendYtCommand]);

  const togglePlayPause = useCallback(() => {
    if (isPlaying) pausePlayback();
    else resumePlayback();
  }, [isPlaying, pausePlayback, resumePlayback]);

  const seekToSeconds = useCallback(
    (sec: number, autoPlay = true) => {
      const safe = Math.max(0, sec);
      syncAnchorRef.current = {
        mediaSec: safe,
        wallMs: performance.now(),
      };
      seekingUntilWallRef.current = performance.now() + 900;
      currentTimeRef.current = safe;
      setCurrentTimeSec(safe);
      if (localVideoUrl && htmlVideoRef.current) {
        htmlVideoRef.current.currentTime = safe;
        if (autoPlay) void htmlVideoRef.current.play();
      } else if (isEmbeddableYouTube) {
        sendYtCommand('seekTo', [safe, true]);
        if (autoPlay) sendYtCommand('playVideo');
      }
      if (autoPlay) setIsPlaying(true);
    },
    [localVideoUrl, isEmbeddableYouTube, sendYtCommand]
  );

  const cycleSpeed = useCallback(() => {
    const idx = SPEED_STEPS.indexOf(prefs.playbackRate);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    updatePrefs({ playbackRate: next });
    if (localVideoUrl && htmlVideoRef.current) {
      htmlVideoRef.current.playbackRate = next;
    } else if (isEmbeddableYouTube) {
      sendYtCommand('setPlaybackRate', [next]);
    }
    toast(`Kecepatan ${next}×`, { duration: 900 });
  }, [
    prefs.playbackRate,
    updatePrefs,
    localVideoUrl,
    isEmbeddableYouTube,
    sendYtCommand,
  ]);

  // YouTube iframe events — keep listener stable (refs avoid re-attaching on
  // every play/pause toggle or video tick, which dropped infoDelivery frames).
  useEffect(() => {
    if (!isEmbeddableYouTube) return;
    const onMessage = (event: MessageEvent) => {
      if (
        !event.origin.includes('youtube.com') &&
        !event.origin.includes('youtube-nocookie.com')
      ) {
        return;
      }
      try {
        const data =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.event === 'infoDelivery' && data.info) {
          // ALWAYS feed raw un-extrapolated data.info.currentTime into our
          // phase-locked media clock (www-widgetapi's getCurrentTime() adds up
          // to +1s coarse extrapolation and swung +1.6s ahead to -0.8s behind
          // in live NECm5Vy2UUo testing!).
          if (typeof data.info.currentTime === 'number' && Number.isFinite(data.info.currentTime)) {
            const rawSec = Math.max(0, data.info.currentTime);
            const rate = playbackRateRef.current;
            const playing = isPlayingRef.current;
            const nowWall = performance.now();
            lastYtTickWallRef.current = nowWall;
            if (seekingUntilWallRef.current > 0) {
              const targetSec = currentTimeRef.current;
              if (
                Math.abs(rawSec - targetSec) < 0.35 ||
                nowWall >= seekingUntilWallRef.current
              ) {
                seekingUntilWallRef.current = 0;
              } else {
                return;
              }
            }
            const hasAnchor = syncAnchorRef.current.wallMs > 0;
            const estNow = hasAnchor
              ? syncAnchorRef.current.mediaSec +
                ((nowWall - syncAnchorRef.current.wallMs) / 1000) * rate
              : rawSec;
            const drift = rawSec - estNow;
            if (!playing || !hasAnchor || Math.abs(drift) > 0.35) {
              syncAnchorRef.current = { mediaSec: rawSec, wallMs: nowWall };
              currentTimeRef.current = rawSec;
              setCurrentTimeSec(rawSec);
            } else {
              // Tighter phase-lock nudge so highlights track real <video> time
              // within ~150ms without stepping backwards.
              const corrected = Math.max(0, estNow + drift * 0.45);
              syncAnchorRef.current = { mediaSec: corrected, wallMs: nowWall };
            }
            const vid = activeVideoRef.current;
            if (vid && Math.abs(rawSec - lastSavedSecRef.current) >= 8) {
              lastSavedSecRef.current = rawSec;
              updateWatchProgress(vid.videoId, rawSec);
            }
          }
          if (!ytPlayerReadyRef.current) {
            if (typeof data.info.duration === 'number' && data.info.duration > 0) {
              setVideoDurationSec(data.info.duration);
            }
            if (typeof data.info.playerState === 'number') {
              const prevState = ytPlayerStateRef.current;
              ytPlayerStateRef.current = data.info.playerState;
              if (data.info.playerState !== prevState) {
                setYtPlayerState(data.info.playerState);
                if (data.info.playerState === 1) {
                  setDismissedPauseOverlay(false);
                }
              }
              const nowPlaying = data.info.playerState === 1;
              isPlayingRef.current = nowPlaying;
              setIsPlaying(nowPlaying);
            }
          }
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isEmbeddableYouTube]);

  const sendYtListeningPing = useCallback(() => {
    if (ytPlayerReadyRef.current) return;
    ytIframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
      'https://www.youtube.com'
    );
    sendYtCommand('addEventListener', ['onStateChange']);
    sendYtCommand('setPlaybackRate', [prefs.playbackRate]);
  }, [sendYtCommand, prefs.playbackRate]);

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

  // Mount the official YouTube IFrame Player API into a dedicated host <div>
  // (NOT onto a pre-existing React iframe with hardcoded widgetid=1, which
  // mismatched www-widgetapi's internal Z[id] map and silenced getCurrentTime!).
  // Falls back to a plain <iframe> + postMessage only if iframe_api is blocked.
  useEffect(() => {
    ytPlayerRef.current = null;
    ytPlayerReadyRef.current = false;
    ytPlayerStateRef.current = -1;
    lastYtTickWallRef.current = 0;
    setYtApiFallback(false);
    setYtPlayerState(-1);
    setDismissedPauseOverlay(false);
    if (!isEmbeddableYouTube || !activeVideo?.videoId || browseMode) return;

    const videoId = activeVideo.videoId;
    const initStartSec = Math.max(
      0,
      Math.floor(activeVideoRef.current?.lastPositionSec || 0)
    );
    let cancelled = false;
    let fallbackTimer: number | null = null;
    type YtPlayerApi = {
      getCurrentTime?: () => number;
      getPlayerState?: () => number;
      getDuration?: () => number;
      seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
      playVideo?: () => void;
      pauseVideo?: () => void;
      setPlaybackRate?: (rate: number) => void;
      destroy?: () => void;
    };
    const createdPlayerRef: { current: YtPlayerApi | null } = { current: null };

    type YtGlobal = {
      Player?: new (
        el: HTMLElement | string,
        opts: {
          width?: string | number;
          height?: string | number;
          videoId: string;
          host?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YtPlayerApi }) => void;
            onStateChange?: (e: { data: number }) => void;
          };
        }
      ) => YtPlayerApi;
    };
    const w = window as unknown as {
      YT?: YtGlobal;
      onYouTubeIframeAPIReady?: () => void;
    };

    const mountPlayer = () => {
      if (cancelled || !ytHostRef.current || !w.YT?.Player) return;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      // Give YT.Player its own detached child <div> so destroy() never conflicts with React.
      ytHostRef.current.innerHTML = '';
      const mountEl = document.createElement('div');
      mountEl.style.width = '100%';
      mountEl.style.height = '100%';
      ytHostRef.current.appendChild(mountEl);

      try {
        createdPlayerRef.current = new w.YT.Player(mountEl, {
          width: '100%',
          height: '100%',
          videoId,
          host: 'https://www.youtube.com',
          playerVars: {
            enablejsapi: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin:
              typeof window !== 'undefined'
                ? window.location.origin
                : 'https://philiatracker.my.id',
            start: initStartSec,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              ytPlayerRef.current = e.target;
              ytPlayerReadyRef.current = true;
              try {
                const dur = e.target.getDuration?.();
                if (typeof dur === 'number' && dur > 0) {
                  setVideoDurationSec(dur);
                }
                e.target.setPlaybackRate?.(playbackRateRef.current);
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
                if (e.data === 1) {
                  setDismissedPauseOverlay(false);
                }
              }
              const nowPlaying = e.data === 1;
              isPlayingRef.current = nowPlaying;
              setIsPlaying(nowPlaying);
              try {
                const t = ytPlayerRef.current?.getCurrentTime?.();
                if (typeof t === 'number' && Number.isFinite(t) && t >= 0) {
                  const nowWall = performance.now();
                  lastYtTickWallRef.current = nowWall;
                  if (e.data === 1) seekingUntilWallRef.current = 0;
                  syncAnchorRef.current = { mediaSec: t, wallMs: nowWall };
                  currentTimeRef.current = t;
                  setCurrentTimeSec(t);
                }
              } catch {
                // ignore
              }
            },
          },
        });
        ytPlayerRef.current = createdPlayerRef.current;
      } catch {
        setYtApiFallback(true);
      }
    };

    if (w.YT?.Player) {
      mountPlayer();
    } else {
      const prevReady = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => {
        try {
          prevReady?.();
        } catch {
          // ignore
        }
        mountPlayer();
      };
      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.onerror = () => {
          if (!cancelled) setYtApiFallback(true);
        };
        document.head.appendChild(script);
      }
      // If iframe_api is blocked/slow (> 3.5s), fall back to plain iframe.
      fallbackTimer = window.setTimeout(() => {
        if (!cancelled && !w.YT?.Player) {
          setYtApiFallback(true);
        }
      }, 3500);
    }

    // Poll player state, duration, and fallback anchor every 250ms.
    // Raw infoDelivery frames already feed our smooth PLL clock above;
    // only consult getCurrentTime() when paused or if infoDelivery went quiet > 1.2s.
    const pollId = window.setInterval(() => {
      if (cancelled || (typeof document !== 'undefined' && document.hidden)) {
        return;
      }
      if (!ytPlayerReadyRef.current) return;
      const p = ytPlayerRef.current;
      if (!p) return;
      try {
        const state = p.getPlayerState?.();
        if (typeof state === 'number') {
          const prevState = ytPlayerStateRef.current;
          ytPlayerStateRef.current = state;
          if (state !== prevState) {
            setYtPlayerState(state);
            if (state === 1) {
              setDismissedPauseOverlay(false);
            }
          }
          const playingNow = state === 1;
          if (playingNow !== isPlayingRef.current) {
            isPlayingRef.current = playingNow;
            setIsPlaying(playingNow);
          }
        }
        const nowWall = performance.now();
        const rawQuietMs =
          lastYtTickWallRef.current > 0
            ? nowWall - lastYtTickWallRef.current
            : Number.POSITIVE_INFINITY;
        if (!isPlayingRef.current || rawQuietMs > 1200) {
          const t = p.getCurrentTime?.();
          if (typeof t === 'number' && Number.isFinite(t) && t >= 0) {
            if (!isPlayingRef.current) {
              syncAnchorRef.current = { mediaSec: t, wallMs: nowWall };
              if (Math.abs(t - currentTimeRef.current) >= 0.05) {
                currentTimeRef.current = t;
                setCurrentTimeSec(t);
              }
            } else {
              const est =
                syncAnchorRef.current.wallMs > 0
                  ? syncAnchorRef.current.mediaSec +
                    ((nowWall - syncAnchorRef.current.wallMs) / 1000) *
                      playbackRateRef.current
                  : t;
              const drift = t - est;
              const nextAnchor =
                Math.abs(drift) > 0.8 ? t : Math.max(0, est + drift * 0.25);
              syncAnchorRef.current = { mediaSec: nextAnchor, wallMs: nowWall };
            }
            const vid = activeVideoRef.current;
            if (vid && Math.abs(t - lastSavedSecRef.current) >= 8) {
              lastSavedSecRef.current = t;
              updateWatchProgress(vid.videoId, t);
            }
          }
        }
        const dur = p.getDuration?.();
        if (typeof dur === 'number' && dur > 0) {
          setVideoDurationSec((prev) => (Math.abs(prev - dur) > 0.5 ? dur : prev));
        }
      } catch {
        // ignore transient iframe errors
      }
    }, 250);

    return () => {
      cancelled = true;
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      window.clearInterval(pollId);
      ytPlayerReadyRef.current = false;
      ytPlayerRef.current = null;
      try {
        createdPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      if (ytHostRef.current) ytHostRef.current.innerHTML = '';
    };
  }, [activeVideo?.videoId, isEmbeddableYouTube, browseMode]);

  // Smooth 60fps PLL rAF clock while playing: advances monotonically via
  // performance.now() anchored to raw YouTube infoDelivery frames (soft-corrected
  // in onMessage above). Eliminates www-widgetapi's 0.5-1.0s step jumps and
  // +1.6s/-0.8s jitter, and ONLY re-renders when cue, word, or second changes.
  useEffect(() => {
    if (!isPlaying || !isEmbeddableYouTube || browseMode) return;
    syncAnchorRef.current = {
      mediaSec: currentTimeRef.current,
      wallMs: performance.now(),
    };
    let rafId = 0;
    let lastCueKey = -999;
    let lastWordKey = -999;
    let lastWholeSec = -999;

    const tick = () => {
      rafId = window.requestAnimationFrame(tick);
      if (typeof document !== 'undefined' && document.hidden) return;
      if (
        ytPlayerStateRef.current === 0 ||
        ytPlayerStateRef.current === 2 ||
        ytPlayerStateRef.current === 3
      ) {
        syncAnchorRef.current.wallMs = performance.now();
        return;
      }
      const nowWall = performance.now();
      if (seekingUntilWallRef.current > 0) {
        if (nowWall < seekingUntilWallRef.current) {
          syncAnchorRef.current.wallMs = nowWall;
          return;
        }
        seekingUntilWallRef.current = 0;
      }
      const elapsed = Math.max(0, (nowWall - syncAnchorRef.current.wallMs) / 1000);
      const t = Math.max(
        0,
        syncAnchorRef.current.mediaSec + elapsed * playbackRateRef.current
      );
      currentTimeRef.current = t;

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
          // Encode brief inter-word silence distinctly so capped trailing words turn off cleanly.
          if (wordIdx === -1 && wordNowMs >= ranges[0].startMs) {
            wordIdx = -2;
          }
        } else {
          // Smooth ~110ms step trigger for mora/word-weighted fallback on manual CC cues.
          wordIdx = 10000 + Math.floor(Math.max(0, wordNowMs - curCue.startMs) / 110);
        }
      }

      const wholeSec = Math.floor(t);
      if (
        cueIdx !== lastCueKey ||
        wordIdx !== lastWordKey ||
        wholeSec !== lastWholeSec
      ) {
        lastCueKey = cueIdx;
        lastWordKey = wordIdx;
        lastWholeSec = wholeSec;
        setCurrentTimeSec(t);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, isEmbeddableYouTube, browseMode]);

  // Smooth interpolation fallback ONLY when YT.Player polling is not ready
  // (e.g., iframe_api blocked). Never stops advancing at 4s while playing
  // unless YouTube explicitly reports PAUSED (2), ENDED (0), or BUFFERING (3).
  useEffect(() => {
    if (!isPlaying || !isEmbeddableYouTube) return;
    syncAnchorRef.current = {
      mediaSec: currentTimeRef.current,
      wallMs: performance.now(),
    };
    let lastPingMs = 0;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (ytPlayerReadyRef.current) return;
      if (
        ytPlayerStateRef.current === 0 ||
        ytPlayerStateRef.current === 2 ||
        ytPlayerStateRef.current === 3
      ) {
        return;
      }
      const nowWall = performance.now();
      const sinceRealTickMs =
        lastYtTickWallRef.current > 0
          ? nowWall - lastYtTickWallRef.current
          : Number.POSITIVE_INFINITY;
      if (sinceRealTickMs < 250) return;
      const elapsedSec =
        ((nowWall - syncAnchorRef.current.wallMs) / 1000) *
        playbackRateRef.current;
      const estimated = syncAnchorRef.current.mediaSec + elapsedSec;
      if (estimated >= 0) {
        currentTimeRef.current = estimated;
        setCurrentTimeSec(estimated);
      }
      if (sinceRealTickMs > 1500 && nowWall - lastPingMs > 2000) {
        lastPingMs = nowWall;
        sendYtListeningPing();
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPlaying, isEmbeddableYouTube, prefs.playbackRate, sendYtListeningPing]);

  useEffect(() => {
    if (!isEmbeddableYouTube || !ytApiFallback) return;
    const t1 = window.setTimeout(sendYtListeningPing, 500);
    const t2 = window.setTimeout(sendYtListeningPing, 1500);
    const t3 = window.setTimeout(sendYtListeningPing, 3200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [activeVideo?.videoId, isEmbeddableYouTube, ytApiFallback, sendYtListeningPing]);

  // Zero artificial lead: www-widgetapi's getCurrentTime() already extrapolates
  // from currentTimeLastUpdated_, so adding extra lead pushed highlights ahead.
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
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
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
  }, [togglePlayPause, seekToSeconds]);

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
        if (!opts?.silent) toast.success('Semua baris sudah punya Sub Indo!');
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
          toast.success(`Sub Indo ditambahkan (${updatedMap.size} baris)`);
        }
      } catch {
        if (!opts?.silent) toast.error('Sebagian terjemahan gagal dimuat.');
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

  // Resolve missing kanji readings from installed Jitendex JP-ID dictionary
  // using a small sequential batch (max 12 words, skipMeta: true, keyed on
  // cueStructureKey) so playback NEVER slams IndexedDB with thousands of
  // concurrent transactions or gets canceled by batch-translate state updates.
  useEffect(() => {
    const vid = activeVideoRef.current;
    if (
      !prefs.showFurigana ||
      !isJitendexReady ||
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
    for (let i = start; i < end; i += 1) {
      const toks = tokenizedCues.get(vid.cues[i].id) ?? [];
      for (let j = 0; j < toks.length; j += 1) {
        const tok = toks[j];
        if (!tok.isWord || !hasKanji(tok.surface)) continue;
        if (tok.reading !== tok.surface) continue;
        if (dictReadingAttemptedRef.current.has(tok.surface)) continue;

        if (!pending.has(tok.surface)) {
          // Capture trailing okurigana when Segmenter splits a bare stem (e.g. 帰 + って, 離 + さないで)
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
      }
      if (pending.size >= 12) break;
    }
    if (pending.size === 0) return;
    for (const s of pending.keys()) dictReadingAttemptedRef.current.add(s);

    void (async () => {
      const found: Record<string, string> = {};
      const entries = Array.from(pending.entries());
      for (let idx = 0; idx < entries.length; idx += 1) {
        if (activeVideoIdRef.current !== targetVideoId) return;
        const [surface, nextHira] = entries[idx];
        try {
          let resolved: string | null = null;
          // 1) Bare-kanji stem + trailing okurigana (e.g. 帰って -> 帰る).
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

          // 2) Exact or deinflected lookup on surface itself.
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

          // 3) Honorific prefix fallback (e.g. ご視聴 -> ご + 視聴, お仕事 -> お + 仕事).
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
          if (resolved) found[surface] = resolved;
        } catch {
          // ignore single-word lookup failure
        }
        // Yield briefly between words so video clock ticks always run on time.
        if (idx < entries.length - 1) {
          await new Promise((r) => window.setTimeout(r, 16));
        }
      }
      if (
        activeVideoIdRef.current === targetVideoId &&
        Object.keys(found).length > 0
      ) {
        setDictReadingMap((prev) => ({ ...prev, ...found }));
      }
    })();
  }, [cueStructureKey, activeCueIndex, tokenizedCues, prefs.showFurigana, isJitendexReady]);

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
      const initSec = baseVideo.lastPositionSec || 0;
      setActiveVideo(baseVideo);
      setBrowseMode(false);
      setIsPlaying(false);
      setVideoDurationSec(baseVideo.durationSec || 0);
      const savedSync = readVideoSyncOffsets(videoId);
      setSubtitleOffsetSec(savedSync.subOffsetSec);
      setWordHighlightOffsetMs(savedSync.wordOffsetMs);
      setTapSyncMode(false);
      syncAnchorRef.current = { mediaSec: initSec, wallMs: performance.now() };
      lastCueIdxRef.current = -1;
      setCurrentTimeSec(initSec);
      lastSavedSecRef.current = initSec;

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
          const startMs = resumePos * 1000;
          let startIdx = hydratedCues.findIndex(
            (c) => c.startMs + c.durationMs > startMs
          );
          if (startIdx < 0) startIdx = 0;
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
        setActiveVideo(saved);
        setTracks(res.availableTracks);
        setHistory(upsertWatchHistoryItem(saved));
        setSideTab('transcript');
        const idCount = hydratedCues.filter((c) => Boolean(c.translation)).length;
        toast.success(
          idCount > 0
            ? `Transkrip (${hydratedCues.length}) & Sub Indo langsung siap!`
            : `Transkrip dimuat (${hydratedCues.length} baris), Sub Indo sedang disiapkan.`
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
      try {
        const page = await searchYouTubePageViaCompanion(q, prefs.lang);
        const filtered = opts?.categoryLabel
          ? page.items.filter((it) => matchesTargetLanguage(it, prefs.lang))
          : page.items;
        const finalItems = filtered.length > 0 ? filtered : page.items;
        setSearchResults(opts?.shuffle ? shuffleArray(finalItems) : finalItems);
        setSearchContinuation(page.continuation);
        if (finalItems.length === 0 && !opts?.silent) {
          toast('Video tidak ditemukan.');
        }
      } catch {
        // Fallback otomatis ke katalog pilihan terverifikasi agar Beranda tetap
        // penuh & bisa langsung dipakai tanpa Companion lokal maupun login.
        const curated = CURATED_VIDEOS_BY_LANG[prefs.lang];
        setSearchResults(opts?.shuffle ? shuffleArray(curated) : curated);
        setSearchContinuation(null);
        setBrowseError(null);
        if (!opts?.silent) {
          toast('Menampilkan katalog pilihan (Companion lokal tidak terdeteksi).');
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
          setCurrentTimeSec(match.lastPositionSec || 0);
          lastSavedSecRef.current = match.lastPositionSec || 0;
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
      const clamped = Math.max(-10, Math.min(10, Math.round(nextVal * 10) / 10));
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
        : `Video Immersion [app:philia] [site:youtube] https://www.youtube.com/watch?v=${vid.videoId}`;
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
      toast.success('YouTube terhubung! Akun Philia kamu tetap sama.');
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
        toast.success(`${subs.length} channel dimuat dari YouTube!`);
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
      setAiExplainOpenCueId(cacheKey);
      if (aiExplainMap[cacheKey]) return;

      setAiExplainBusy(true);
      try {
        const { data: sessData } = await supabase.auth.getSession();
        const accessToken = sessData.session?.access_token;
        if (!accessToken) {
          setAiExplainOpenCueId(null);
          toast.error('Login akun Philia dulu untuk memakai Jelaskan AI.');
          return;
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

        const res = await fetch(READER_AI_RELAY_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${accessToken}`,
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
        let diag = '';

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
            if (!text) {
              diag = JSON.stringify(choice ?? json).slice(0, 140);
            }
          } catch {
            diag = rawBody.replace(/\s+/g, ' ').trim().slice(0, 140);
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
          if (!text) diag = buffer.replace(/\s+/g, ' ').trim().slice(0, 140);
        }

        if (!text) {
          throw new Error(
            diag
              ? `Respons AI kosong: ${diag}`
              : 'AI tidak mengembalikan penjelasan (respons kosong).'
          );
        }
        setAiExplainMap((prev) => ({ ...prev, [cacheKey]: text }));
      } catch (err) {
        setAiExplainOpenCueId(null);
        toast.error(
          err instanceof Error ? err.message : 'Gagal menghubungi AI Philia.',
          { id: 'watch-ai-explain-err' }
        );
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
      const { data: sessData } = await supabase.auth.getSession();
      const accessToken = sessData.session?.access_token;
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
      const res = await fetch(READER_AI_RELAY_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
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
      if (!res.ok) {
        const errRaw = await res.text().catch(() => '');
        throw new Error(errRaw.slice(0, 140) || `Server AI error (HTTP ${res.status})`);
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
                delta?: { content?: string };
                message?: { content?: string };
              }>;
            };
            const piece =
              chunk?.choices?.[0]?.delta?.content ||
              chunk?.choices?.[0]?.message?.content ||
              '';
            if (piece) {
              acc += piece;
              updateLastAssistant(acc);
            }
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
      if (!acc.trim()) {
        updateLastAssistant('Maaf, AI tidak mengembalikan jawaban. Coba tanya lagi.');
      }
      window.setTimeout(() => {
        aiChatScrollRef.current?.scrollTo({
          top: aiChatScrollRef.current.scrollHeight,
          behavior: 'smooth',
        });
      }, 40);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengirim pertanyaan AI.',
        { id: 'watch-ai-chat-err' }
      );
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
      const initSec = video.lastPositionSec || 0;
      setActiveVideo(video);
      setBrowseMode(false);
      setIsPlaying(false);
      setVideoDurationSec(video.durationSec || 0);
      const savedSync = readVideoSyncOffsets(video.videoId);
      setSubtitleOffsetSec(savedSync.subOffsetSec);
      setWordHighlightOffsetMs(savedSync.wordOffsetMs);
      setTapSyncMode(false);
      syncAnchorRef.current = { mediaSec: initSec, wallMs: performance.now() };
      lastCueIdxRef.current = -1;
      setUrlInput(`https://www.youtube.com/watch?v=${video.videoId}`);
      setCurrentTimeSec(video.lastPositionSec || 0);
      lastSavedSecRef.current = video.lastPositionSec || 0;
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

  // Word lookup via Jitendex JP-ID (2026.12.21.0) + JLPT
  const handleWordClick = useCallback(
    async (
      tok: JapaneseToken,
      domKey: string,
      e: React.MouseEvent<HTMLElement>,
      cue?: TranscriptCue
    ) => {
      e.stopPropagation();
      // Do not trigger dictionary popup when user just dragged to select a sentence for AI explain
      const selText = window.getSelection()?.toString().trim() || '';
      if (selText.length > 0) return;
      if (prefs.pauseOnWordClick && isPlaying) pausePlayback();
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
      const contextSentence = targetCue?.text?.trim() || undefined;
      const sentenceTranslation = targetCue?.translation?.trim() || undefined;
      const sourceTitle = activeVideo?.title?.trim() || undefined;

      setActiveLookup({
        result:
          contextSentence && contextSentence.includes(tok.surface)
            ? { ...dictResult, matchedText: tok.surface }
            : dictResult,
        anchorRect: {
          top: rect.top,
          left: rect.left,
          bottom: rect.bottom,
          width: rect.width,
        },
        selectedStatus: existingStatus,
        lookupKey: `${domKey}:${key}`,
        contextSentence,
        sentenceTranslation,
        sourceTitle,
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
      const selText = window.getSelection()?.toString().trim() || '';
      if (selText.length > 0) return;
      const cleanWord = rawWord
        .trim()
        .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9'’-]+$/g, '');
      if (!cleanWord) return;
      if (prefs.pauseOnWordClick && isPlaying) pausePlayback();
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
      const contextSentence = targetCue?.text?.trim() || undefined;
      const sentenceTranslation = targetCue?.translation?.trim() || undefined;
      const sourceTitle = activeVideo?.title?.trim() || undefined;

      setActiveLookup({
        result:
          contextSentence && contextSentence.includes(cleanWord)
            ? { ...dictResult, matchedText: cleanWord }
            : dictResult,
        anchorRect: {
          top: rect.top,
          left: rect.left,
          bottom: rect.bottom,
          width: rect.width,
        },
        selectedStatus: existingStatus,
        lookupKey: `${domKey}:${cleanWord.toLowerCase()}`,
        contextSentence,
        sentenceTranslation,
        sourceTitle,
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
    ]
  );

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

  const renderTokens = (cue: TranscriptCue, mode: 'caption' | 'list') => {
    const tokens = tokenizedCues.get(cue.id) ?? [];
    const isCueActive = Boolean(activeCue) && activeCue?.id === cue.id;
    // Highlight spoken word in caption dock (and only the single active list row).
    const enableWordFollow = prefs.highlightActiveReading && isCueActive;
    const highlightHex = prefs.activeHighlightColor || '#2dd4bf';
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
              color: isSpeakingNow
                ? highlightHex
                : isDarkMode
                  ? '#f1f5f9'
                  : '#0f172a',
              backgroundColor: isSpeakingNow
                ? `${highlightHex}28`
                : 'transparent',
              borderBottom: isSpeakingNow
                ? `2px solid ${highlightHex}`
                : '2px solid transparent',
            }}
            className={`inline-flex items-baseline rounded px-1 mr-1 select-text cursor-pointer ${
              selected ? 'bg-teal-500/25 ring-1 ring-teal-400' : 'hover:opacity-90'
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
            className={`inline px-0.5 border-b-2 border-transparent font-inherit ${
              isDarkMode ? 'text-slate-100' : 'text-slate-900'
            } ${mode === 'caption' ? 'leading-[1.95]' : 'leading-[1.75]'}`}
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
        color: isSpeakingNow
          ? highlightHex
          : isDarkMode
            ? '#f1f5f9'
            : '#0f172a',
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
          className={`inline rounded px-0.5 select-text cursor-pointer ${
            selected
              ? 'bg-teal-500/25 ring-1 ring-teal-400'
              : isSpeakingNow
                ? ''
                : 'hover:bg-teal-500/15'
          } ${mode === 'caption' ? 'leading-[1.95]' : 'leading-[1.75]'}`}
        >
          {showRuby ? (
            <ruby
              style={{ rubyPosition: 'over' }}
              className="ruby-align-center"
            >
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
                selected ? 'bg-teal-500/25 ring-1 ring-teal-400' : 'hover:opacity-90'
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
              selected ? 'bg-teal-500/25 ring-1 ring-teal-400' : 'hover:bg-teal-500/15'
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

  return (
    <div className="space-y-4">
      {/* Philia Original Top Studio Bar */}
      <div
        className={`card-pro rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3 ${
          !browseMode && cleanMode && !aiExplainOpenCueId
            ? 'max-w-4xl mx-auto w-full'
            : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {!browseMode && (
              <button
                type="button"
                onClick={() => setBrowseMode(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-teal-500/15 hover:text-teal-600 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-bold cursor-pointer transition"
                title="Kembali ke Beranda YouTube"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Beranda</span>
              </button>
            )}
            <div
              style={{
                backgroundImage:
                  'linear-gradient(135deg, var(--app-accent-grad-from, #56ccf7), var(--app-accent-grad-to, #1d6ce0))',
                color: 'var(--app-accent-contrast, #06131f)',
              }}
              className="w-10 h-10 rounded-xl flex items-center justify-center shadow-sm shrink-0"
            >
              <Clapperboard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                Video Immersion
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[320px]">
                {activeVideo
                  ? activeVideo.title
                  : isEnMode
                    ? 'Philia Studio · Transkrip & lookup EN-IDict ID'
                    : 'Philia Studio · Transkrip & lookup Jitendex JP-ID'}
              </p>
            </div>
          </div>

          {/* Right utility pills */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5">
              {LANG_CHOICES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSwitchLanguage(c.id)}
                  style={
                    prefs.lang === c.id
                      ? {
                          backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                          color: 'var(--app-accent-contrast, #06131f)',
                        }
                      : undefined
                  }
                  className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition ${
                    prefs.lang === c.id
                      ? ''
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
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
              style={
                ytToken
                  ? {
                      backgroundColor: 'var(--app-accent-soft, rgba(56,189,248,0.16))',
                      borderColor: 'var(--app-accent-border, rgba(56,189,248,0.35))',
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold border cursor-pointer transition ${
                ytToken
                  ? 'text-slate-900 dark:text-white hover:brightness-110'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-slate-400 dark:hover:border-slate-500'
              }`}
              title={
                ytToken
                  ? 'Klik untuk memutuskan koneksi YouTube'
                  : 'Login Google resmi untuk akses Subscriptions, Video Disukai, & Playlist YouTube'
              }
            >
              {ytBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <YouTubeIcon className="w-4 h-3 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {ytToken ? 'YT Terhubung' : 'Login YouTube'}
              </span>
              {ytToken && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              )}
            </button>

            <button
              type="button"
              disabled={dictInstalling || isActiveDictReady}
              onClick={() => void handleInstallActiveDict()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold border transition ${
                isActiveDictReady
                  ? 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-default'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-amber-400/60 cursor-pointer'
              }`}
              title={
                isEnMode
                  ? 'Status kamus EN-IDict WTY+ [2026-12-25] (Inggris→Indonesia)'
                  : 'Status kamus Jitendex JP-ID 2026.12.21.0'
              }
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isActiveDictReady ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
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
                      : 'Update Kamus'
                    : isEnMode
                      ? 'Pasang EN-IDict'
                      : 'Pasang Kamus'}
            </button>

            <button
              type="button"
              onClick={() => {
                setDictSettingsTab('dict');
                setDictSettingsOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-teal-500/50 cursor-pointer"
              title="Pengaturan tampilan kamus lookup"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Atur Kamus</span>
            </button>
          </div>
        </div>

        {/* Full-width Smart YouTube Search / URL bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSmartSubmit();
          }}
          className="w-full flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 pl-3 pr-1.5 py-1.5 min-w-0"
        >
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Cari video atau tempel link YouTube..."
            className="min-w-0 flex-1 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 placeholder:text-ellipsis outline-none text-ellipsis"
          />
          <button
            type="button"
            onClick={handlePasteClipboard}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer shrink-0"
            title="Tempel link"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
          </button>
          <button
            type="submit"
            disabled={loading || searching}
            style={{
              backgroundColor: 'var(--app-accent-primary, #38bdf8)',
              color: 'var(--app-accent-contrast, #06131f)',
            }}
            className="inline-flex items-center gap-1.5 rounded-lg hover:brightness-110 disabled:opacity-60 text-xs font-extrabold px-4 py-1.5 cursor-pointer transition shrink-0"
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
          <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 min-h-[175px] sm:min-h-[205px] flex items-end p-4 sm:p-6">
            <picture>
              <source
                media="(max-width: 639px)"
                srcSet={`${import.meta.env.BASE_URL}images/video-immersion-hero-mobile.jpg?v=2`}
              />
              <img
                src={`${import.meta.env.BASE_URL}images/video-immersion-hero.jpg?v=5`}
                alt="Philia Video Immersion Studio"
                className="absolute inset-0 w-full h-full object-cover object-[50%_55%] sm:object-center"
              />
            </picture>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/60 to-slate-950/20" />
            <div className="relative z-10 w-full flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-xl">
                <span
                  style={{
                    backgroundColor: 'var(--app-accent-soft, rgba(56,189,248,0.18))',
                    borderColor: 'var(--app-accent-border, rgba(56,189,248,0.35))',
                    color: 'var(--app-accent-light, #7dd3fc)',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold backdrop-blur-sm"
                >
                  <Sparkles className="w-3 h-3" />
                  Philia Immersion Studio
                </span>
                <h2 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight">
                  {prefs.lang === 'en'
                    ? 'Jelajah video Inggris, langsung belajar dari transkrip'
                    : 'Jelajah video Jepang, langsung belajar dari transkrip'}
                </h2>
                <p className="text-xs text-slate-200/85">
                  Pilih video dari beranda di bawah, cari topik di bar atas,
                  atau putar file lokal &amp; subtitle milikmu.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeVideo && (
                  <button
                    type="button"
                    onClick={() => setBrowseMode(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold px-3.5 py-2 backdrop-blur-md cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    Kembali ke Video
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => localVideoRef.current?.click()}
                  style={{
                    backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                    color: 'var(--app-accent-contrast, #06131f)',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl hover:brightness-110 text-xs font-extrabold px-3.5 py-2 cursor-pointer transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Video Lokal
                </button>
                <button
                  type="button"
                  onClick={() => localSubRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950/60 hover:bg-slate-900 border border-white/20 text-white text-xs font-semibold px-3.5 py-2 backdrop-blur-md cursor-pointer"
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
                    className="group card-pro rounded-xl overflow-hidden flex items-center gap-2.5 p-2 hover:border-teal-500/50 cursor-pointer transition"
                  >
                    <div className="relative w-20 aspect-video rounded-lg overflow-hidden bg-slate-800 shrink-0">
                      <img
                        src={v.thumbnailUrl}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 py-0.5 text-[9px] font-mono text-white">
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
                        backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                        borderColor: 'var(--app-accent-primary, #38bdf8)',
                        color: 'var(--app-accent-contrast, #06131f)',
                      }
                    : undefined
                }
                className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                  activeCategory === 'Siap Instan'
                    ? 'shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                }`}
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
                            backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                            borderColor: 'var(--app-accent-primary, #38bdf8)',
                            color: 'var(--app-accent-contrast, #06131f)',
                          }
                        : undefined
                    }
                    className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                      activeCategory === 'Subscriptions'
                        ? 'shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                    }`}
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
                            backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                            borderColor: 'var(--app-accent-primary, #38bdf8)',
                            color: 'var(--app-accent-contrast, #06131f)',
                          }
                        : undefined
                    }
                    className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                      activeCategory === 'Disukai'
                        ? 'shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                    }`}
                  >
                    Disukai
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLoadYtPlaylists()}
                    style={
                      activeCategory === 'Playlist'
                        ? {
                            backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                            borderColor: 'var(--app-accent-primary, #38bdf8)',
                            color: 'var(--app-accent-contrast, #06131f)',
                          }
                        : undefined
                    }
                    className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                      activeCategory === 'Playlist'
                        ? 'shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                    }`}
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
                            backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                            borderColor: 'var(--app-accent-primary, #38bdf8)',
                            color: 'var(--app-accent-contrast, #06131f)',
                          }
                        : undefined
                    }
                    className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                      isActive
                        ? 'shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                    }`}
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
              className="inline-flex items-center gap-1 pl-2.5 py-1 border-l border-slate-200/70 dark:border-slate-700/70 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white disabled:opacity-60 cursor-pointer shrink-0 whitespace-nowrap"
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
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 hover:border-red-500/50 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <span className="truncate max-w-[180px]">{pl.title}</span>
                  <span className="text-[10px] font-mono text-slate-400">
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
                  className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 hover:border-red-500/50 pl-1 pr-3 py-1 text-xs font-semibold cursor-pointer"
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
                  className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 pl-2.5 pr-1 py-0.5 text-slate-700 dark:text-slate-200"
                >
                  <button
                    type="button"
                    onClick={() =>
                      void handleSearchYouTube(ch, { openHome: true })
                    }
                    className="hover:text-teal-500 font-semibold cursor-pointer"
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
                  <div className="aspect-video bg-slate-200 dark:bg-slate-800" />
                  <div className="p-3 space-y-2">
                    <div className="h-3.5 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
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
                  className="rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold px-4 py-2 cursor-pointer"
                >
                  Coba Lagi
                </button>
                <button
                  type="button"
                  onClick={() => localVideoRef.current?.click()}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold px-4 py-2 cursor-pointer"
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
                    className="group card-pro rounded-2xl overflow-hidden text-left hover:border-teal-500/50 hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                      <img
                        src={v.thumbnailUrl}
                        alt={v.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {v.durationText && (
                        <span className="absolute bottom-2 right-2 rounded-md bg-black/85 px-1.5 py-0.5 text-[10px] font-mono font-bold text-white">
                          {v.durationText}
                        </span>
                      )}
                      <div className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-black/30 flex items-center justify-center transition-opacity">
                        <span className="w-11 h-11 rounded-full bg-teal-500 text-slate-950 flex items-center justify-center shadow-xl">
                          <Play className="w-5 h-5 fill-slate-950 ml-0.5" />
                        </span>
                      </div>
                    </div>
                    <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
                      <h3 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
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
                                ? 'bg-teal-500/15 border-teal-500/40 text-teal-600 dark:text-teal-300'
                                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-500/50 hover:text-teal-500'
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
                      className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 hover:border-teal-500/50 hover:text-teal-500 px-5 py-2 text-xs font-bold cursor-pointer transition"
                    >
                      Tampilkan 24 lagi (sisa {searchResults.length - gridVisibleCount})
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={loadingMoreSearch}
                      onClick={() => void handleLoadMoreYouTube()}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 hover:border-[var(--app-accent-border)] hover:text-[var(--app-accent-text)] px-5 py-2 text-xs font-bold cursor-pointer transition disabled:opacity-60"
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
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-sm">
            {localVideoUrl ? (
              <div
                className={`relative aspect-video w-full mx-auto bg-black ${
                  cleanMode && !aiExplainOpenCueId ? 'max-h-[62vh]' : 'max-h-[52vh]'
                }`}
              >
                <video
                  ref={htmlVideoRef}
                  src={localVideoUrl}
                  controls
                  onLoadedMetadata={(e) => {
                    if (Number.isFinite(e.currentTarget.duration)) {
                      setVideoDurationSec(e.currentTarget.duration);
                    }
                  }}
                  onTimeUpdate={(e) =>
                    setCurrentTimeSec(e.currentTarget.currentTime)
                  }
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
              <div className="relative aspect-video w-full max-h-[52vh] mx-auto bg-slate-950 overflow-hidden">
                {ytApiFallback ? (
                  <iframe
                    key={activeVideo.videoId}
                    ref={ytIframeRef}
                    onLoad={sendYtListeningPing}
                    src={`https://www.youtube.com/embed/${activeVideo.videoId}?enablejsapi=1&rel=0&modestbranding=1&origin=${encodeURIComponent(
                      typeof window !== 'undefined'
                        ? window.location.origin
                        : 'https://philiatracker.my.id'
                    )}&start=${Math.floor(activeVideo.lastPositionSec || 0)}`}
                    title={activeVideo.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="absolute inset-0 w-full h-full border-0"
                  />
                ) : (
                  <div
                    ref={ytHostRef}
                    className="absolute inset-0 w-full h-full [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0"
                  />
                )}

                {/* In-app Pause (after 5s) / Ended (instant) overlay — click empty area to close */}
                {!dismissedPauseOverlay &&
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
                      className="absolute inset-0 z-20 flex flex-col justify-between gap-2 bg-slate-950/84 p-2.5 sm:p-4 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 border border-white/15 px-2.5 py-1 text-[10px] sm:text-[10.5px] font-semibold text-slate-200 shrink-0 cursor-default"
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
                            className="inline-flex items-center gap-1.5 rounded-full bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-[11px] sm:text-xs px-3.5 sm:px-5 py-1.5 sm:py-2 shadow-lg transition cursor-pointer shrink-0"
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
                          className="p-1.5 rounded-full bg-slate-900/90 border border-white/15 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {suggestions.length > 0 ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-1 sm:space-y-1.5 min-w-0 cursor-default"
                        >
                          <div className="text-[10px] sm:text-[11px] font-semibold text-slate-300 px-0.5">
                            Terkait dengan yang sedang ditonton
                          </div>
                          <div className="flex gap-2 sm:gap-2.5 overflow-x-auto pb-1 snap-x">
                            {suggestions.map((item) => (
                              <button
                                key={item.videoId}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDismissedPauseOverlay(false);
                                  setUrlInput(`https://www.youtube.com/watch?v=${item.videoId}`);
                                  void handleLoadYouTube(item.videoId);
                                }}
                                className="group w-28 sm:w-44 shrink-0 snap-start rounded-xl bg-slate-900/92 border border-white/12 hover:border-sky-400/60 p-1 sm:p-1.5 text-left transition cursor-pointer"
                              >
                                <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-slate-800">
                                  <img
                                    src={item.thumbnailUrl}
                                    alt=""
                                    loading="lazy"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                  />
                                  {item.durationText && (
                                    <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[8.5px] sm:text-[9px] font-semibold tabular-nums text-white">
                                      {item.durationText}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 sm:mt-1.5 text-[9.5px] sm:text-[10.5px] font-semibold text-white line-clamp-1 sm:line-clamp-2 leading-snug">
                                  {item.title}
                                </div>
                                {item.channel && (
                                  <div className="hidden sm:block text-[9.5px] text-slate-400 truncate mt-0.5">
                                    {item.channel}
                                  </div>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : loadingRelatedVideos ? (
                        <div className="flex items-center justify-center gap-2 text-xs text-slate-300 py-4">
                          <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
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
                            className="inline-flex items-center gap-2 rounded-full bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-xs sm:text-sm px-5 py-2.5 shadow-lg transition cursor-pointer"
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
              /* Original Pinterest-inspired cozy Japanese dusk study hero stage */
              <div className="relative aspect-video w-full overflow-hidden bg-slate-950 flex flex-col items-center justify-end p-5 sm:p-8 text-center">
                <picture>
                  <source
                    media="(max-width: 639px)"
                    srcSet={`${import.meta.env.BASE_URL}images/video-immersion-hero-mobile.jpg?v=2`}
                  />
                  <img
                    src={`${import.meta.env.BASE_URL}images/video-immersion-hero.jpg?v=5`}
                    alt="Cozy Japanese evening study immersion scene"
                    className="absolute inset-0 w-full h-full object-cover object-[50%_55%] sm:object-center scale-[1.01] transition-transform duration-700"
                  />
                </picture>
                {/* Soft cinematic scrim for effortless text readability */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/50 to-slate-950/20" />
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_25%,rgba(2,6,23,0.55)_100%)]" />

                {/* Top-left subtle pill badge */}
                <div className="absolute top-4 left-4 z-10 inline-flex items-center gap-1.5 rounded-full bg-slate-950/55 border border-white/15 backdrop-blur-md px-3 py-1 text-[11px] font-semibold text-teal-200">
                  <Sparkles className="w-3 h-3 text-amber-300" />
                  Philia Immersion Studio
                </div>

                {/* Bottom glass content dock */}
                <div className="relative z-10 w-full max-w-lg rounded-2xl bg-slate-950/55 border border-white/15 backdrop-blur-md p-4 sm:p-5 space-y-3 shadow-2xl">
                  <div className="space-y-1">
                    <h2 className="text-base sm:text-xl font-extrabold text-white tracking-tight">
                      Mulai sesi Video Immersion
                    </h2>
                    <p className="text-xs text-slate-200/85 leading-relaxed">
                      Tempel link YouTube di bar atas untuk tarik transkrip &amp;
                      Sub Indo otomatis, atau putar file lokal langsung dari
                      perangkatmu.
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
                        className="w-16 h-10 rounded-lg object-cover bg-slate-800 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-semibold text-teal-300 uppercase tracking-wider">
                          Lanjutkan · {formatTimestamp(history[0].lastPositionSec)}
                        </div>
                        <div className="text-xs font-bold text-white truncate">
                          {history[0].title}
                        </div>
                      </div>
                      <span className="w-8 h-8 rounded-lg bg-teal-500 text-slate-950 flex items-center justify-center shrink-0">
                        <Play className="w-4 h-4 fill-slate-950 ml-0.5" />
                      </span>
                    </button>
                  )}

                  <div className="flex flex-wrap justify-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => localVideoRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-extrabold px-4 py-2 transition shadow-lg shadow-teal-500/20 cursor-pointer"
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
          </div>

          {/* Caption Dock */}
          <div className="card-pro rounded-2xl p-4 sm:p-5 space-y-3 relative">
            {activeVideo && activeCue ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    style={{ color: 'var(--app-accent-primary, #38bdf8)' }}
                    className="inline-flex items-center gap-1.5 font-mono font-semibold"
                  >
                    {formatTimestamp(activeCue.startMs / 1000)}
                    <span className="text-slate-400 font-sans">
                      · {activeCueIndex + 1}/{activeVideo.cues.length}
                    </span>
                    {(activeCue && (cueWordRangesMap.get(activeCue.id)?.length ?? 0) > 0) ? (
                      <button
                        type="button"
                        onClick={() => setOptionsOpen(true)}
                        title="Timestamp per kata aktif pada baris ini — klik untuk kalibrasi manual jika terasa maju/mundur"
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-sans font-bold text-emerald-500 dark:text-emerald-300 whitespace-nowrap cursor-pointer transition"
                      >
                        <Sparkles className="w-2.5 h-2.5 shrink-0" />
                        Sync Kata
                        {wordHighlightOffsetMs !== 0 &&
                          ` (${wordHighlightOffsetMs > 0 ? '+' : ''}${wordHighlightOffsetMs}ms)`}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setOptionsOpen(true)}
                          title="Baris ini belum punya timestamp per kata — pewarnaan memakai estimasi kecepatan bicara. Klik untuk kalibrasi manual atau gunakan Sync AI."
                          className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 px-2 py-0.5 text-[10px] font-sans font-bold text-amber-500 dark:text-amber-300 whitespace-nowrap cursor-pointer transition"
                        >
                          <SlidersHorizontal className="w-2.5 h-2.5 shrink-0" />
                          Estimasi Baris
                          {wordHighlightOffsetMs !== 0 &&
                            ` (${wordHighlightOffsetMs > 0 ? '+' : ''}${wordHighlightOffsetMs}ms)`}
                        </button>
                        {!activeVideo.videoId.startsWith('local-') &&
                          (Boolean(AI_SYNC_WORKER_URL) ||
                            groqApiKey.trim().length > 0) && (
                            <button
                              type="button"
                              disabled={aiTranscribing}
                              onClick={() => void handleAiTranscribe()}
                              title="Sinkronkan timestamp per kata memakai Groq Whisper lokal"
                              className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 px-2 py-0.5 text-[10px] font-sans font-bold text-violet-600 dark:text-violet-300 disabled:opacity-60 cursor-pointer transition"
                            >
                              {aiTranscribing ? (
                                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-2.5 h-2.5" />
                              )}
                              {aiTranscribing ? 'Menyinkronkan...' : 'Sync AI'}
                            </button>
                          )}
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={aiExplainBusy}
                      onClick={() => void handleExplainActiveCue()}
                      title="Terjemahan natural & penjelasan tata bahasa via AI Philia (aman di server Supabase)"
                      style={{
                        backgroundColor:
                          'var(--app-accent-soft, rgba(56, 189, 248, 0.14))',
                        borderColor:
                          'var(--app-accent-border, rgba(56, 189, 248, 0.42))',
                        color: 'var(--app-accent-primary, #38bdf8)',
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold border transition hover:brightness-110 cursor-pointer disabled:opacity-60"
                    >
                      {aiExplainBusy && aiExplainOpenCueId === activeCue.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      Jelaskan AI
                    </button>
                    <button
                      type="button"
                      onClick={() => void speakJapanese(activeCue.text)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-teal-500 hover:bg-teal-500/10 cursor-pointer"
                      title="Dengar kalimat"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleSentence}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        isSentenceSaved
                          ? 'text-teal-500 bg-teal-500/10'
                          : 'text-slate-400 hover:text-teal-500 hover:bg-teal-500/10'
                      }`}
                      title="Simpan kalimat"
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${
                          isSentenceSaved ? 'fill-current' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div
                  data-watch-selectable="true"
                  className={`font-medium text-slate-900 dark:text-white select-text leading-[2.1] ${
                    prefs.largeText ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                  }`}
                >
                  {renderTokens(activeCue, 'caption')}
                </div>

                {prefs.showTranslation && activeCue.translation && (
                  <p
                    style={{
                      borderColor: 'var(--app-accent-primary, #38bdf8)',
                    }}
                    className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 border-l-2 pl-2.5"
                  >
                    {activeCue.translation}
                  </p>
                )}

                {aiExplainOpenCueId && !cleanMode && (
                  <div className="rounded-xl border border-teal-500/30 bg-teal-500/5 dark:bg-teal-500/10 p-3 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-bold text-teal-600 dark:text-teal-300 text-[11px]">
                        <Sparkles className="w-3 h-3" />
                        Penjelasan AI Philia
                      </span>
                      <button
                        type="button"
                        onClick={() => setAiExplainOpenCueId(null)}
                        className="p-0.5 rounded text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                        aria-label="Tutup penjelasan AI"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {aiExplainQuote && (
                      <p className="text-[11px] font-medium text-teal-700 dark:text-teal-200 bg-teal-500/10 rounded-lg px-2 py-1 border-l-2 border-teal-500">
                        &ldquo;{aiExplainQuote}&rdquo;
                      </p>
                    )}
                    {aiExplainBusy && !aiExplainMap[aiExplainOpenCueId] ? (
                      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Menganalisis teks terpilih...
                      </div>
                    ) : (
                      <div className="space-y-0.5 leading-relaxed">
                        {renderFormattedAiText(aiExplainMap[aiExplainOpenCueId] || '')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : activeVideo && activeVideo.cues.length > 0 && activeCueIndex < 0 ? (
              <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-2">
                <span>
                  Intro · Subtitle pertama mulai pada{' '}
                  <button
                    type="button"
                    onClick={() =>
                      seekToSeconds(activeVideo.cues[0].startMs / 1000, true)
                    }
                    className="font-mono font-semibold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    {formatTimestamp(activeVideo.cues[0].startMs / 1000)}
                  </button>
                </span>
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
                <div className="flex items-center gap-3 pt-1">
                  <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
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
                    className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 cursor-pointer disabled:opacity-50"
                  />
                </div>
              );
            })()}

            {/* Centered Playback Transport Bar */}
            <div className="flex items-center justify-center gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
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
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer transition"
                title="Kalimat sebelumnya (←)"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!activeVideo}
                onClick={() => seekToSeconds(currentTimeSec - 3, isPlaying)}
                className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold disabled:opacity-40 cursor-pointer transition"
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
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer transition"
                title="Ulang kalimat (R)"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={cycleSpeed}
                className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold cursor-pointer transition"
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
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer transition"
                title="Kalimat berikutnya (→)"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Original Philia Quick-Toggle Strip (centered, theme-matched squircles) */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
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
                  ...(cleanMode && !optionsOpen
                    ? []
                    : ([
                        ['repeatForever', 'Loop'],
                        ...(prefs.lang !== 'en' && activeVideo?.languageCode !== 'en'
                          ? ([['colorizeWords', 'Jenis Kata']] as Array<
                              [keyof WatchLearnPrefs, string]
                            >)
                          : []),
                        ['pauseOnWordClick', 'Jeda Klik'],
                        ['autoScroll', 'Auto-scroll'],
                        ['largeText', 'Teks Besar'],
                      ] as Array<[keyof WatchLearnPrefs, string]>)),
                ] as Array<[keyof WatchLearnPrefs, string]>
              ).map(([key, label]) => {
                const active = Boolean(prefs[key]);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      const nextVal = !active;
                      if (key === 'showTranslation' && nextVal) {
                        // Allow auto-batch translator to retry if previous run failed (e.g. mobile network)
                        autoTransKeyRef.current = '';
                      }
                      updatePrefs({
                        [key]: nextVal,
                      } as Partial<WatchLearnPrefs>);
                    }}
                    style={
                      active
                        ? {
                            backgroundColor:
                              'var(--app-accent-soft, rgba(56, 189, 248, 0.16))',
                            borderColor:
                              'var(--app-accent-border, rgba(56, 189, 248, 0.45))',
                            color: 'var(--app-accent-primary, #38bdf8)',
                          }
                        : undefined
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? ''
                        : 'bg-slate-100/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500'
                    }`}
                  >
                    {key === 'highlightActiveReading' && (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: prefs.activeHighlightColor }}
                      />
                    )}
                    {label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={toggleCleanMode}
                style={
                  cleanMode
                    ? {
                        backgroundColor:
                          'var(--app-accent-soft, rgba(56, 189, 248, 0.16))',
                        borderColor:
                          'var(--app-accent-border, rgba(56, 189, 248, 0.45))',
                        color: 'var(--app-accent-primary, #38bdf8)',
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                  cleanMode
                    ? ''
                    : 'bg-slate-100/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500'
                }`}
                title={
                  cleanMode
                    ? 'Tampilkan kembali panel Transkrip, Media & Kosakata'
                    : 'Sembunyikan panel kanan untuk nonton lebih fokus & lega'
                }
              >
                {cleanMode ? 'Tampilkan Panel' : 'Mode Fokus'}
              </button>
              {isEmbeddableYouTube && activeVideo && (!cleanMode || optionsOpen) && (
                <a
                  href={`https://www.youtube.com/watch?v=${activeVideo.videoId}${
                    Math.floor(currentTimeSec) > 0
                      ? `&t=${Math.floor(currentTimeSec)}s`
                      : ''
                  }`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => pausePlayback()}
                  title="Buka di YouTube pada detik ini (agar tercatat di History & algoritma YouTube)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700/80 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer transition"
                >
                  <YouTubeIcon className="w-3.5 h-2.5 shrink-0" />
                  <span className="hidden sm:inline">YouTube</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setOptionsOpen((v) => !v)}
                style={
                  optionsOpen
                    ? {
                        backgroundColor:
                          'var(--app-accent-soft, rgba(56, 189, 248, 0.16))',
                        borderColor:
                          'var(--app-accent-border, rgba(56, 189, 248, 0.45))',
                        color: 'var(--app-accent-primary, #38bdf8)',
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                  optionsOpen
                    ? ''
                    : 'bg-slate-100/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500'
                }`}
                title="Atur warna highlight, geser timing & Sync AI"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Atur</span>
              </button>
            </div>

            {optionsOpen && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 space-y-3 text-xs">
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
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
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
                          : 'bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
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
                    className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 cursor-pointer"
                  />
                {/* Optional BYOK Groq API key (stored only in this browser) */}
                <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Key Groq Sendiri (Opsional · Unlimited Cepat)
                    </span>
                    <a
                      href="https://console.groq.com/keys"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/35 px-2 py-0.5 text-[10px] font-bold text-orange-600 dark:text-orange-300 transition"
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
                      className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-800 dark:text-slate-100"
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
                          toast.success('Key Groq berhasil ditempel & disimpan!');
                        } catch {
                          toast.error('Gagal membaca clipboard. Tempel manual ke kotak.');
                        }
                      }}
                      className="px-2 py-1.5 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/35 text-[10.5px] font-bold text-teal-600 dark:text-teal-300 cursor-pointer shrink-0"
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
                        className="px-2 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-[10.5px] font-semibold cursor-pointer shrink-0"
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
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-[11px] font-bold cursor-pointer"
                      >
                        {d}ms
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => updateWordOffset(0)}
                      className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                    >
                      Reset
                    </button>
                    {[50, 100, 500].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updateWordOffset(wordHighlightOffsetMs + d)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-[11px] font-bold cursor-pointer"
                      >
                        +{d}ms
                      </button>
                    ))}
                  </div>
                </div>

                {/* Subtitle line offset control (saved per video) */}
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Geser baris subtitle ({subtitleOffsetSec >= 0 ? '+' : ''}
                      {subtitleOffsetSec.toFixed(1)}s)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateSubOffset(subtitleOffsetSec - 0.5)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-[11px] font-bold cursor-pointer"
                      >
                        −0.5s
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSubOffset(subtitleOffsetSec - 0.1)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-[11px] font-bold cursor-pointer"
                      >
                        −0.1s
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSubOffset(0)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSubOffset(subtitleOffsetSec + 0.1)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-[11px] font-bold cursor-pointer"
                      >
                        +0.1s
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSubOffset(subtitleOffsetSec + 0.5)}
                        className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-[11px] font-bold cursor-pointer"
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
                    className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 cursor-pointer"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Nilai positif memajukan subtitle/warna, negatif memundurkan. Tersimpan otomatis per video.
                  </p>
                </div>

                {/* AI Word-Sync trigger (uses secure Home Server worker — no API key needed in browser) */}
                {activeVideo && !activeVideo.videoId.startsWith('local-') && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5">
                    <button
                      type="button"
                      disabled={aiTranscribing}
                      onClick={() => void handleAiTranscribe()}
                      style={{
                        backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                        color: 'var(--app-accent-contrast, #06131f)',
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg hover:brightness-110 disabled:opacity-50 text-[11px] font-extrabold px-3 py-2 cursor-pointer transition"
                    >
                      {aiTranscribing ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Menyinkronkan kata via AI...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          Sinkronkan Kata Video Ini (AI)
                        </>
                      )}
                    </button>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      Diproses lewat server Philia (tanpa API key di browser). Hasil otomatis disimpan ke cache cloud untuk semua pengguna.
                    </p>
                  </div>
                )}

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

        {/* RIGHT: Study Dock (hidden in Mode Fokus for clean watching) */}
        {!cleanMode && (
        <div className="lg:col-span-5 relative min-h-[300px] lg:min-h-[560px]">
          <aside className="card-pro rounded-2xl overflow-hidden flex flex-col h-[50vh] min-h-[300px] max-h-[460px] lg:h-auto lg:min-h-0 lg:max-h-none lg:absolute lg:inset-0">
          <div className="grid grid-cols-4 border-b border-slate-200 dark:border-slate-800 p-1.5 gap-1 bg-slate-50/70 dark:bg-slate-900/60">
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
                onClick={() => setSideTab(t.id)}
                className={`py-2 px-1 rounded-xl text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer truncate ${
                  sideTab === t.id
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{t.label}</span>
                {typeof t.count === 'number' && t.count > 0 && (
                  <span
                    className={`text-[10px] font-mono px-1 rounded ${
                      sideTab === t.id
                        ? 'bg-white/20 text-white'
                        : 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div
            ref={transcriptScrollRef}
            className="flex-1 overflow-y-auto p-3.5 space-y-3"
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
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-xs font-bold px-4 py-2 cursor-pointer"
                        >
                          {aiTranscribing ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Mentranskrip audio...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              Buat Transkrip AI (Gratis)
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => localSubRef.current?.click()}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 hover:border-teal-500/50 text-xs font-bold px-4 py-2 cursor-pointer"
                      >
                        Upload .srt / .vtt / .ass
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5">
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
                        className="inline-flex items-center gap-1 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white px-2.5 py-1.5 text-[11px] font-bold shrink-0 cursor-pointer"
                        title="Terjemahkan semua baris transkrip ke Bahasa Indonesia"
                      >
                        {batchTranslating ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            {translatePct}%
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3 h-3" />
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
                        className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs outline-none"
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
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 p-2.5 space-y-1.5">
                      <div className="flex justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        <span>{vocabStats.total} kata unik</span>
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {vocabStats.knownPct}% hafal
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${vocabStats.knownPct}%` }}
                        />
                        <div
                          className="h-full bg-teal-400"
                          style={{ width: `${vocabStats.learningPct}%` }}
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
                              className="w-full py-2 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:bg-teal-500/10 rounded-lg cursor-pointer"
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
                              className="w-full py-2 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:bg-teal-500/10 rounded-lg cursor-pointer"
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
                  <div className="space-y-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Rekomendasi Terkait Video Ini
                      </div>
                      {relatedVideos.length > 0 && (
                        <span className="text-[10px] font-semibold text-sky-500 dark:text-sky-400 tabular-nums">
                          {relatedVideos.length} video
                        </span>
                      )}
                    </div>

                    {loadingRelatedVideos && (
                      <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
                        <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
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
                            className="w-full flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-400/60 bg-slate-50/50 dark:bg-slate-800/40 p-2 text-left transition cursor-pointer"
                          >
                            <div className="relative w-24 aspect-video rounded-lg overflow-hidden bg-slate-800 shrink-0">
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
                        className="rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-teal-500/15 hover:text-teal-600 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition"
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {searching && (
                    <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
                      <Loader2 className="w-4 h-4 animate-spin text-teal-500" />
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
                          className="w-full flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-teal-500/50 bg-slate-50/50 dark:bg-slate-800/40 p-2 text-left transition cursor-pointer"
                        >
                          <div className="relative w-24 aspect-video rounded-lg overflow-hidden bg-slate-800 shrink-0">
                            <img
                              src={v.thumbnailUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                            {v.durationText && (
                              <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-mono text-white">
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

                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Media &amp; Subtitle Lokal
                  </div>
                  <button
                    type="button"
                    onClick={() => localVideoRef.current?.click()}
                    className="w-full flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-teal-500/50 px-3 py-2 text-left cursor-pointer"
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
                    className="w-full flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-teal-500/50 px-3 py-2 text-left cursor-pointer"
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
                    className="w-full flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-teal-500/50 px-3 py-2 text-left cursor-pointer"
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
                    className="w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-500/50 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Tempel transkrip teks manual…
                  </button>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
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
                          className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 p-2 hover:border-teal-500/40 cursor-pointer"
                        >
                          <img
                            src={v.thumbnailUrl}
                            alt=""
                            className="w-16 h-10 rounded-lg object-cover bg-slate-800 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold truncate">
                              {v.title}
                            </div>
                            <div className="text-[10px] text-teal-600 dark:text-teal-400">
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
                <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5">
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
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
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
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2"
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
                              className="p-1 text-slate-400 hover:text-teal-500 cursor-pointer"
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
                            className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-1 text-xs"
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
                        className="w-full flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-teal-500/50 p-3 text-left cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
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

                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 p-3 space-y-3">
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
                            <Clock className="w-3.5 h-3.5 text-teal-500" />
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
                                  ? 'bg-teal-500'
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
                              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 text-white text-xs font-bold py-2 cursor-pointer"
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
                              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent p-2.5 text-sm outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setDictationChecked(true)}
                              className="w-full rounded-xl border border-teal-500 text-teal-600 dark:text-teal-400 text-xs font-bold py-2 cursor-pointer"
                            >
                              Cek Jawaban
                            </button>
                            {dictationChecked && (
                              <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-xs space-y-1">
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
                            <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm font-medium">
                              {activeCue.text}
                            </div>
                            <button
                              type="button"
                              onClick={() => void speakJapanese(activeCue.text)}
                              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 py-2 text-xs font-bold cursor-pointer"
                            >
                              Dengar Contoh
                            </button>
                            <button
                              type="button"
                              onClick={toggleRecording}
                              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl text-white text-xs font-bold py-2 cursor-pointer ${
                                isRecording
                                  ? 'bg-rose-600 animate-pulse'
                                  : 'bg-teal-600'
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
                                <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm">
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
                                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setClozeRevealed(true)}
                                    className="rounded-xl bg-teal-600 text-white text-xs font-bold py-2 cursor-pointer"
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
                                    className="rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold py-2 cursor-pointer"
                                  >
                                    Lanjut
                                  </button>
                                </div>
                                {clozeRevealed && (
                                  <div
                                    className={`text-xs font-bold ${
                                      ok
                                        ? 'text-emerald-500'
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
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 shrink-0">
                <div className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                  <Sparkles
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--app-accent-primary, #38bdf8)' }}
                  />
                  <span>Tanya AI Philia</span>
                </div>
                <div className="flex items-center gap-1">
                  {activeCue && aiExplainOpenCueId !== activeCue.id && (
                    <button
                      type="button"
                      onClick={() => void handleExplainActiveCue()}
                      className="px-2 py-1 rounded-lg text-[10px] font-bold border border-slate-300 dark:border-slate-700 hover:border-[var(--app-accent-border)] text-slate-600 dark:text-slate-300 cursor-pointer transition"
                    >
                      Baris Aktif
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAiExplainOpenCueId(null)}
                    title="Tutup panel Tanya AI"
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div
                ref={aiChatScrollRef}
                className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-3 text-xs sm:text-[13px] text-slate-700 dark:text-slate-200"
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
                          : 'bg-slate-100/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-100'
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
                className="shrink-0 p-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={aiChatInput}
                  onChange={(e) => setAiChatInput(e.target.value)}
                  disabled={aiChatBusy || aiExplainBusy}
                  placeholder="Tanya lanjutan... (mis: bedanya かね vs かな?)"
                  className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--app-accent-primary,#38bdf8)]"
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
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-2xl">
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
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent p-3 text-xs outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyPastedTranscript}
                className="rounded-xl bg-teal-600 text-white px-4 py-1.5 text-xs font-bold cursor-pointer"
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
            onClick={() => setDictSettingsOpen(false)}
            onWheel={(e) => {
              if (e.target === e.currentTarget) e.stopPropagation();
            }}
            className="fixed inset-0 z-[270] bg-black/75 flex items-center justify-center p-4 overscroll-none"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              data-no-autotranslate="true"
              className={`w-full max-w-2xl max-h-[85vh] overflow-y-auto overscroll-contain scrollbar-thin rounded-2xl border shadow-2xl p-5 space-y-4 ${
                isDarkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-extrabold">
                    Pengaturan Kamus &amp; Tampilan Popup
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Atur ukuran, tema, opasitas, layout arti, pitch accent, serta
                    kamus Jitendex JP-ID &amp; EN-IDict WTY+. Tersinkron dengan Reader.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDictSettingsOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-1.5 pb-1">
                <button
                  type="button"
                  onClick={() => setDictSettingsTab('dict')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    dictSettingsTab === 'dict'
                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                      : isDarkMode
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                >
                  Kamus &amp; Tampilan
                </button>
                <button
                  type="button"
                  onClick={() => setDictSettingsTab('anki')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    dictSettingsTab === 'anki'
                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                      : isDarkMode
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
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
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200',
                    mutedText: isDarkMode ? 'text-slate-400' : 'text-slate-500',
                    accentText: isDarkMode ? 'text-teal-400' : 'text-teal-600',
                  }}
                />
              ) : (
                <ReaderDictionaryPanel
                  dictPrefs={dictPrefs}
                  onUpdateDictPrefs={handleUpdateDictPrefs}
                  themeStyle={{
                    subtleBtn: isDarkMode
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200',
                    mutedText: isDarkMode ? 'text-slate-400' : 'text-slate-500',
                    accentText: isDarkMode ? 'text-teal-400' : 'text-teal-600',
                  }}
                  onDictsChanged={(list) => setInstalledDicts(list)}
                />
              )}
            </div>
          </div>,
          document.body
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
            className="fixed z-[265] inline-flex items-center gap-1.5 rounded-full bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold px-3.5 py-1.5 shadow-xl shadow-teal-900/40 border border-teal-400/50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Jelaskan AI
          </button>,
          document.body
        )}

      {/* Existing Yomitan Dictionary Popup rendered via Portal above navbar */}
      {activeLookup &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[255] bg-transparent"
              aria-hidden="true"
              onClick={() => {
                setActiveLookup(null);
                setSelectedTokenKey(null);
              }}
            />
            <ReaderDictPopup
              lookup={activeLookup}
              panelClassName={
                isDarkMode
                  ? 'bg-slate-900/95 border border-slate-700 text-slate-100 shadow-2xl rounded-2xl'
                  : 'bg-white/95 border border-slate-200 text-slate-900 shadow-2xl rounded-2xl'
              }
              subtleBtnClass={
                isDarkMode
                  ? 'hover:bg-slate-800 text-slate-300'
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
              onClose={() => {
                setActiveLookup(null);
                setSelectedTokenKey(null);
              }}
            />
          </>,
          document.body
        )}
    </div>
  );
};
