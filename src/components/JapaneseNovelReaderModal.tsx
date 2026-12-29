import React, {
  lazy,
  Suspense,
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
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  FileUp,
  FolderInput,
  Gauge,
  Headphones,
  History,
  Images,
  Keyboard,
  Library,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  MoreVertical,
  Palette,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  compressImageToDataUrl,
  loadAppearanceSettings,
  normalizeHexColor,
  subscribeAppearanceChanges,
} from '../lib/appearance';
import {
  addReaderBgSlideFiles,
  addReaderBgSlideUrl,
  addStoredNovelBookmark,
  buildWordMarkerCssVars,
  buildYouTubeBgEmbedUrl,
  clearReaderBgSlides,
  DEFAULT_READER_PREFS,
  deleteReaderBgSlide,
  deleteReaderBgVideoBlob,
  deleteStoredNovelBook,
  deleteStoredNovelBookmark,
  extractChapterParagraphs,
  getLastOpenedNovelKey,
  getLibraryStorageInfo,
  getStoredNovelBook,
  importNovelFileToLibrary,
  isNovelBookCompleted,
  listStoredNovelBooks,
  loadNovelProgressMirror,
  loadReaderBgSlideBlob,
  loadReaderBgSlideMetas,
  loadReaderBgVideoBlob,
  loadReaderPrefs,
  loadYatsuBookLinks,
  moveReaderBgSlide,
  normalizeYatsuUrl,
  parseReaderBackgroundMedia,
  READER_BG_VIDEO_SENTINEL,
  requestPersistentLibraryStorage,
  resolveCustomReaderPalette,
  resolveYatsuUrl,
  saveNovelProgressSync,
  saveReaderBgVideoBlob,
  saveReaderPrefs,
  saveStoredNovelBook,
  saveYatsuBookLink,
  setLastOpenedNovelKey,
  setStoredNovelCompleted,
  updateStoredNovelProgress,
  type NovelBookmark,
  type ReaderBgMode,
  type ReaderBgPosition,
  type ReaderMode,
  type ReaderPreferences,
  type StoredNovelBook,
  type StoredNovelChapter,
  type StoredNovelSummary,
  type StoredReaderBgSlideMeta,
  type VnAnimationStyle,
} from '../lib/epubReaderStore';
import {
  copyTextToClipboard,
  getEpubMoeDownloadUrl,
  stripRomajiParenthetical,
} from '../lib/epubMoeSearch';
import {
  exportFullLibraryBackup,
  hasPendingCloudLibraryPush,
  importFullLibraryBackup,
  pullCloudLibraryState,
  pushCloudLibraryKeepalive,
  pushCloudLibraryNow,
  scheduleCloudLibraryPush,
} from '../lib/libraryCloudSync';
import { deleteNovelFromCloud, syncNovelsWithCloud } from '../lib/novelCloudSync';
import { LIBRARY_DATA_CHANGED_EVENT } from '../lib/mediaCinematicDetails';
import {
  BUILTIN_READER_FONTS,
  addNamedCustomFont,
  deleteCustomReaderFont,
  ensureReaderFontLoaded,
  loadCustomReaderFonts,
  resolveReaderFontCss,
  saveCustomFontFile,
  type CustomReaderFont,
} from '../lib/readerFonts';
import {
  startLineByLineReveal,
  type VnRevealController,
} from '../lib/vnLineReveal';
import { captureVisiblePageSnapshot } from '../lib/pageFlipSnapshot';
import { rasterizeSnapshot } from '../lib/pageTexture';
import {
  startPageCurl,
  disposePageCurlResources,
  CURL_DURATION_MS,
  CURL_DPR_CAP,
  type PageCurlHandle,
} from '../lib/pageCurlGL';
import { createWheelStepGate } from '../lib/wheelStepGate';
import { ReaderAiTutorModal } from './ReaderAiTutorModal';
import {
  annotateBookChaptersForSync,
  type SyncParagraphMeta,
} from '../lib/audiobookSync';
import type {
  AudioFocusControlRequest,
  AudioTrackingStatusPayload,
} from './ReaderAudiobookDock';
const ReaderAudiobookDock = lazy(() =>
  import('./ReaderAudiobookDock').then((m) => ({
    default: m.ReaderAudiobookDock,
  }))
);
const ReaderWordColorPanel = lazy(() =>
  import('./ReaderWordColorPanel').then((m) => ({
    default: m.ReaderWordColorPanel,
  }))
);
const ReaderCustomBgPanel = lazy(() =>
  import('./ReaderCustomBgPanel').then((m) => ({
    default: m.ReaderCustomBgPanel,
  }))
);
import type { HydratedReaderBgSlide } from './ReaderBgSlideshowPanel';
const ReaderBgSlideshowPanel = lazy(() =>
  import('./ReaderBgSlideshowPanel').then((m) => ({
    default: m.ReaderBgSlideshowPanel,
  }))
);
import {
  ReaderDictPopup,
  type ActiveDictLookup,
} from './ReaderDictPopup';
import {
  DEFAULT_DICT_PREFS,
  DICT_UPDATED_EVENT,
  ensureBuiltinDictionaries,
  cleanupRetiredBuiltinDictionaries,
  extractLookupTextAtPoint,
  hasPendingBuiltinDictionaries,
  isBuiltinInstallDeclined,
  listInstalledDictionaries,
  loadDictPrefs,
  lookupWordInDictionaries,
  saveDictPrefs,
  setBuiltinInstallDeclined,
  type DictLookupTrigger,
  type DictPrefs,
  type InstalledDictionary,
} from '../lib/yomitanDictStore';
const ReaderDictionaryPanel = lazy(() =>
  import('./ReaderDictionaryPanel').then((m) => ({
    default: m.ReaderDictionaryPanel,
  }))
);
const ReaderAnkiPanel = lazy(() =>
  import('./ReaderAnkiPanel').then((m) => ({
    default: m.ReaderAnkiPanel,
  }))
);
import {
  ANKI_MINING_CONFIG_EVENT,
  DEFAULT_ANKI_MINING_CONFIG,
  loadAnkiMiningConfig,
  saveAnkiMiningConfig,
  type AnkiMiningConfig,
} from '../services/ankiConnect';
const ReaderStatsModal = lazy(() =>
  import('./ReaderStatsModal').then((m) => ({
    default: m.ReaderStatsModal,
  }))
);
import {
  commitSessionProgressDelta,
  computeCharsPerHour,
  enqueueReaderTrackerDelta,
  formatEstimatedRemaining,
  formatStopwatchClock,
  getLocalDateKey,
  type ReaderSpeedSample,
} from '../lib/readerStatsStore';
import {
  annotateChapterHtmlWithTokens,
  tokenizeJapaneseText,
} from '../lib/japaneseTextAnalyzer';
import {
  VOCAB_CHANGED_EVENT,
  cycleWordVocabStatus,
  getWordVocabEntry,
  loadVocabStore,
  resolveEffectiveWordStatus,
  setWordVocabStatus,
  type VocabDictionaryMap,
} from '../lib/vocabTrackerStore';
import { sanitizeBookHtml } from '../lib/sanitizeHtml';
import {
  clearReaderPresence,
  probeDiscordCompanion,
  publishReaderPresence,
  resetDiscordPresenceTimer,
  sanitizeHttpsCoverUrl,
  saveDiscordPresencePrefs,
  subscribeDiscordPresenceState,
  type DiscordPresenceRuntimeState,
} from '../lib/readerPresenceBridge';
import { resolveDiscordRpcCoverUrl } from '../lib/discordRpcCover';

export interface NovelReaderTarget {
  storageKey: string;
  catalogItemId?: string;
  title: string;
  coverUrl?: string;
  downloadUrl?: string;
  volumes?: Array<{ md5: string; title: string }>;
  initialChapter?: number;
  initialScrollRatio?: number;
  initialVnIndex?: number;
}

interface JapaneseNovelReaderModalProps {
  target: NovelReaderTarget;
  userId?: string;
  onClose: () => void;
  onLogReadingSession: (title: string, minutes: number, characters?: number) => void;
  onBookLibraryChanged?: () => void;
}

type YatsuThemeId = 'light' | 'ecru' | 'water' | 'gray' | 'dark' | 'black';

const YATSU_THEME_OPTIONS: ReadonlyArray<{
  id: YatsuThemeId;
  label: string;
  swatchBg: string;
  swatchText: string;
  swatchBorder: string;
}> = [
  {
    id: 'light',
    label: 'Light',
    swatchBg: '#ffffff',
    swatchText: '#181a1f',
    swatchBorder: 'rgba(15, 23, 42, 0.16)',
  },
  {
    id: 'ecru',
    label: 'Ecru',
    swatchBg: '#f4efe2',
    swatchText: '#2b2419',
    swatchBorder: 'rgba(120, 96, 60, 0.22)',
  },
  {
    id: 'water',
    label: 'Water',
    swatchBg: '#dceaf5',
    swatchText: '#172636',
    swatchBorder: 'rgba(30, 78, 120, 0.2)',
  },
  {
    id: 'gray',
    label: 'Gray',
    swatchBg: '#2c2f34',
    swatchText: '#e4e7ec',
    swatchBorder: 'rgba(255, 255, 255, 0.14)',
  },
  {
    id: 'dark',
    label: 'Dark',
    swatchBg: '#1b1d21',
    swatchText: '#e6e8ec',
    swatchBorder: 'rgba(255, 255, 255, 0.14)',
  },
  {
    id: 'black',
    label: 'Black',
    swatchBg: '#000000',
    swatchText: '#e5e7eb',
    swatchBorder: 'rgba(255, 255, 255, 0.18)',
  },
];

function normalizeYatsuThemeId(
  theme: Exclude<ReaderPreferences['theme'], 'auto'>
): YatsuThemeId {
  if (theme === 'slate') return 'gray';
  if (theme === 'navy' || theme === 'charcoal') return 'dark';
  if (theme === 'amoled') return 'black';
  if (theme === 'sepia') return 'ecru';
  return theme;
}

const READER_THEME_STYLES: Record<
  Exclude<ReaderPreferences['theme'], 'auto'>,
  {
    shell: string;
    toolbar: string;
    toolbarGlass: string;
    panel: string;
    subtleBtn: string;
    mutedText: string;
    articleBg: string;
    vnCard: string;
    cardRgb: string;
    surfaceRgb: string;
    cardBorder: string;
    accentText: string;
  }
> = {
  light: {
    shell: 'bg-[#ffffff] text-[#181a1f]',
    toolbar: 'bg-white/95 border-slate-200 text-[#181a1f]',
    toolbarGlass: 'bg-white/82 border-slate-300/75 text-[#181a1f]',
    panel: 'bg-white border-slate-200 text-[#181a1f]',
    subtleBtn:
      'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800',
    mutedText: 'text-slate-500',
    articleBg: 'bg-white text-[#181a1f]',
    vnCard: 'bg-white border-slate-200 shadow-xl',
    cardRgb: '255, 255, 255',
    surfaceRgb: '255, 255, 255',
    cardBorder: 'rgba(148, 163, 184, 0.35)',
    accentText: 'text-[var(--accent,#a8c7fa)]',
  },
  ecru: {
    shell: 'bg-[#f4efe2] text-[#2b2419]',
    toolbar: 'bg-[#ebe4d2]/95 border-[#d8ceb8] text-[#241d13]',
    toolbarGlass: 'bg-[#ebe4d2]/82 border-[#cfc3a8]/75 text-[#241d13]',
    panel: 'bg-[#f8f4ea] border-[#d8ceb8] text-[#241d13]',
    subtleBtn:
      'bg-[#e7dec9] hover:bg-[#ddd2b8] border-[#cfc2a6] text-[#2b2419]',
    mutedText: 'text-[#73644c]',
    articleBg: 'bg-[#f4efe2] text-[#2b2419]',
    vnCard: 'bg-[#fbf8f0] border-[#d8ceb8] shadow-xl',
    cardRgb: '251, 248, 240',
    surfaceRgb: '244, 239, 226',
    cardBorder: 'rgba(170, 152, 118, 0.4)',
    accentText: 'text-amber-800',
  },
  water: {
    shell: 'bg-[#dceaf5] text-[#172636]',
    toolbar: 'bg-[#d0e2f0]/95 border-[#b4cde2] text-[#13202e]',
    toolbarGlass: 'bg-[#d0e2f0]/82 border-[#a8c4dc]/80 text-[#13202e]',
    panel: 'bg-[#e6f0f8] border-[#b4cde2] text-[#13202e]',
    subtleBtn:
      'bg-[#c9dced] hover:bg-[#bbd2e6] border-[#aec7dd] text-[#172636]',
    mutedText: 'text-[#4b657d]',
    articleBg: 'bg-[#dceaf5] text-[#172636]',
    vnCard: 'bg-[#e9f3fa] border-[#b4cde2] shadow-xl',
    cardRgb: '233, 243, 250',
    surfaceRgb: '220, 234, 245',
    cardBorder: 'rgba(92, 134, 170, 0.35)',
    accentText: 'text-[var(--accent,#a8c7fa)]',
  },
  gray: {
    shell: 'bg-[#2c2f34] text-[#e4e7ec]',
    toolbar: 'bg-[#25282c]/95 border-white/10 text-[#edf0f4]',
    toolbarGlass: 'bg-[#25282c]/82 border-white/12 text-[#edf0f4]',
    panel: 'bg-[#31343a] border-white/12 text-[#edf0f4]',
    subtleBtn:
      'bg-white/8 hover:bg-white/14 border-white/12 text-[#e4e7ec]',
    mutedText: 'text-[#a3abb7]',
    articleBg: 'bg-[#2c2f34] text-[#e4e7ec]',
    vnCard: 'bg-[#32363c]/95 border-white/12 shadow-2xl',
    cardRgb: '50, 54, 60',
    surfaceRgb: '44, 47, 52',
    cardBorder: 'rgba(255, 255, 255, 0.14)',
    accentText: 'text-[var(--accent,#a8c7fa)]',
  },
  dark: {
    shell: 'bg-[#0c0d10] text-[#e6e8ec]',
    toolbar: 'bg-[#0c0d10]/95 border-white/[0.08] text-[#f1f3f5]',
    toolbarGlass: 'bg-[#0c0d10]/82 border-white/[0.1] text-[#f1f3f5]',
    panel: 'bg-[#13151a] border-white/[0.08] text-[#f1f3f5]',
    subtleBtn:
      'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08] text-[#d4d4d8]',
    mutedText: 'text-[#8b929e]',
    articleBg: 'bg-[#0c0d10] text-[#e6e8ec]',
    vnCard: 'bg-[#13151a]/95 border-white/[0.1] shadow-2xl',
    cardRgb: '19, 21, 26',
    surfaceRgb: '12, 13, 16',
    cardBorder: 'rgba(255, 255, 255, 0.08)',
    accentText: 'text-zinc-200',
  },
  black: {
    shell: 'bg-black text-[#e5e7eb]',
    toolbar: 'bg-[#09090b]/95 border-white/15 text-white',
    toolbarGlass: 'bg-[#09090b]/80 border-white/15 text-white',
    panel: 'bg-[#121216] border-white/15 text-white',
    subtleBtn:
      'bg-white/10 hover:bg-white/15 border-white/15 text-neutral-200',
    mutedText: 'text-neutral-400',
    articleBg: 'bg-black text-[#e5e7eb]',
    vnCard: 'bg-[#0b0b0f]/95 border-white/15 shadow-2xl',
    cardRgb: '11, 11, 15',
    surfaceRgb: '0, 0, 0',
    cardBorder: 'rgba(255, 255, 255, 0.16)',
    accentText: 'text-[var(--accent,#a8c7fa)]',
  },
  slate: {
    shell: 'bg-[#232729] text-[#d8dcdc]',
    toolbar: 'bg-[#1d2022]/95 border-white/10 text-[#e6e9ea]',
    toolbarGlass: 'bg-[#1d2022]/80 border-white/12 text-[#e6e9ea]',
    panel: 'bg-[#282d30] border-white/12 text-[#eef1f2]',
    subtleBtn:
      'bg-white/8 hover:bg-white/14 border-white/12 text-[#dce0e1]',
    mutedText: 'text-[#9aa3a7]',
    articleBg: 'bg-[#232729] text-[#d8dcdc]',
    vnCard: 'bg-[#272b2e]/95 border-white/12 shadow-2xl',
    cardRgb: '39, 43, 46',
    surfaceRgb: '35, 39, 41',
    cardBorder: 'rgba(255, 255, 255, 0.12)',
    accentText: 'text-[var(--accent,#a8c7fa)]',
  },
  navy: {
    shell: 'bg-[#0c0d10] text-[#e6e8ec]',
    toolbar: 'bg-[#0c0d10]/95 border-white/[0.08] text-[#f1f3f5]',
    toolbarGlass: 'bg-[#0c0d10]/82 border-white/[0.1] text-[#f1f3f5]',
    panel: 'bg-[#13151a] border-white/[0.08] text-[#f1f3f5]',
    subtleBtn:
      'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08] text-[#d4d4d8]',
    mutedText: 'text-[#8b929e]',
    articleBg: 'bg-[#0c0d10] text-[#e6e8ec]',
    vnCard: 'bg-[#13151a]/95 border-white/[0.1] shadow-2xl',
    cardRgb: '19, 21, 26',
    surfaceRgb: '12, 13, 16',
    cardBorder: 'rgba(255, 255, 255, 0.08)',
    accentText: 'text-zinc-200',
  },
  charcoal: {
    shell: 'bg-[#1b1d21] text-[#e6e8ec]',
    toolbar: 'bg-[#16181c]/95 border-white/10 text-[#f1f3f5]',
    toolbarGlass: 'bg-[#16181c]/80 border-white/12 text-[#f1f3f5]',
    panel: 'bg-[#21242a] border-white/12 text-[#f1f3f5]',
    subtleBtn:
      'bg-white/8 hover:bg-white/14 border-white/12 text-[#e6e8ec]',
    mutedText: 'text-[#9aa1ad]',
    articleBg: 'bg-[#1b1d21] text-[#e6e8ec]',
    vnCard: 'bg-[#21242a]/95 border-white/12 shadow-2xl',
    cardRgb: '33, 36, 42',
    surfaceRgb: '27, 29, 33',
    cardBorder: 'rgba(255, 255, 255, 0.14)',
    accentText: 'text-[var(--accent,#a8c7fa)]',
  },
  amoled: {
    shell: 'bg-black text-[#e5e7eb]',
    toolbar: 'bg-[#09090b]/95 border-white/15 text-white',
    toolbarGlass: 'bg-[#09090b]/80 border-white/15 text-white',
    panel: 'bg-[#121216] border-white/15 text-white',
    subtleBtn:
      'bg-white/10 hover:bg-white/15 border-white/15 text-neutral-200',
    mutedText: 'text-neutral-400',
    articleBg: 'bg-black text-[#e5e7eb]',
    vnCard: 'bg-[#0b0b0f]/95 border-white/15 shadow-2xl',
    cardRgb: '11, 11, 15',
    surfaceRgb: '0, 0, 0',
    cardBorder: 'rgba(255, 255, 255, 0.16)',
    accentText: 'text-[var(--accent,#a8c7fa)]',
  },
  sepia: {
    shell: 'bg-[#f4efe2] text-[#2b2419]',
    toolbar: 'bg-[#ebe4d2]/95 border-[#d8ceb8] text-[#241d13]',
    toolbarGlass: 'bg-[#ebe4d2]/82 border-[#cfc3a8]/75 text-[#241d13]',
    panel: 'bg-[#f8f4ea] border-[#d8ceb8] text-[#241d13]',
    subtleBtn:
      'bg-[#e7dec9] hover:bg-[#ddd2b8] border-[#cfc2a6] text-[#2b2419]',
    mutedText: 'text-[#73644c]',
    articleBg: 'bg-[#f4efe2] text-[#2b2419]',
    vnCard: 'bg-[#fbf8f0] border-[#d8ceb8] shadow-xl',
    cardRgb: '251, 248, 240',
    surfaceRgb: '244, 239, 226',
    cardBorder: 'rgba(170, 152, 118, 0.4)',
    accentText: 'text-amber-800',
  },
};

const READER_THEME_FALLBACK_HEX: Record<
  Exclude<ReaderPreferences['theme'], 'auto'>,
  { bg: string; text: string }
> = {
  light: { bg: '#ffffff', text: '#181a1f' },
  ecru: { bg: '#f4efe2', text: '#2b2419' },
  water: { bg: '#dceaf5', text: '#172636' },
  gray: { bg: '#2c2f34', text: '#e4e7ec' },
  dark: { bg: '#1b1d21', text: '#e6e8ec' },
  black: { bg: '#000000', text: '#e5e7eb' },
  slate: { bg: '#232729', text: '#d8dcdc' },
  navy: { bg: '#1b1d21', text: '#e6e8ec' },
  charcoal: { bg: '#1b1d21', text: '#e6e8ec' },
  amoled: { bg: '#000000', text: '#e5e7eb' },
  sepia: { bg: '#f4efe2', text: '#2b2419' },
};

const READER_SHORTCUTS: Array<{ keys: string[]; desc: string }> = [
  { keys: ['Space', 'Enter', 'PageDown'], desc: 'Halaman / Paragraf VN berikutnya' },
  { keys: ['Backspace', 'PageUp'], desc: 'Halaman / Paragraf VN sebelumnya' },
  { keys: ['Swipe Kiri / Kanan'], desc: 'Geser layar di HP untuk pindah slide / halaman' },
  { keys: ['→ / J'], desc: 'Maju (Horizontal) / Mundur (Vertikal)' },
  { keys: ['← / K'], desc: 'Mundur (Horizontal) / Maju (Vertikal)' },
  { keys: ['['], desc: 'Bab sebelumnya' },
  { keys: [']'], desc: 'Bab berikutnya' },
  { keys: ['V'], desc: 'Aktif / matikan Mode VN' },
  { keys: ['P'], desc: 'Ganti mode baca (Continuous / Page / VN)' },
  { keys: ['T'], desc: 'Ganti arah baca (Horizontal ↔ Vertikal 縦書き)' },
  { keys: ['F'], desc: 'Ganti mode Furigana (Tampil / Hover / Sembunyi)' },
  { keys: ['W'], desc: 'Ganti mode Warna Kata (Vocab / Kelas Kata / Pitch / Mati)' },
  { keys: ['U'], desc: 'Aktif / matikan Garis Bawah Kata (Gaya Migaku)' },
  { keys: ['+', '-'], desc: 'Perbesar / perkecil ukuran huruf' },
  { keys: ['B'], desc: 'Simpan Bookmark posisi sekarang' },
  { keys: ['C'], desc: 'Buka Daftar Bab & Bookmark' },
  { keys: ['H'], desc: 'Buka Riwayat Paragraf (Backlog Mode VN)' },
  { keys: ['A'], desc: 'Buka panel Audiobook & AI Narator' },
  { keys: ['I'], desc: 'Buka Statistik & Kecepatan Membaca' },
  { keys: ['S'], desc: 'Buka Pengaturan Reader' },
  { keys: ['Z'], desc: 'Aktif / matikan Mode Clean (bebas distraksi)' },
  { keys: ['M'], desc: 'Mode Fullscreen / Fokus (sembunyikan toolbar)' },
  { keys: ['?'], desc: 'Tampilkan panduan shortcut ini' },
  { keys: ['Esc'], desc: 'Tutup panel / keluar dari Reader' },
];

interface LiveReaderMetricsSnapshot {
  sessionActiveSec: number;
  sessionCharsRead: number;
  speedSamples: ReaderSpeedSample[];
  isUserIdle: boolean;
  isSessionPaused: boolean;
}

type LiveStatsSubscribeFn = (listener: () => void) => () => void;
type LiveStatsSnapshotFn = () => LiveReaderMetricsSnapshot;

// View Transitions API dipakai untuk efek geser/selimut/fade ala Fushi.
// Struktur minimal supaya aman kalau lib DOM project belum mengenalnya.
type PaperViewTransition = {
  finished: Promise<void>;
  skipTransition?: () => void;
};

function useLiveReaderMetrics(
  subscribe: LiveStatsSubscribeFn,
  getSnapshot: LiveStatsSnapshotFn
): LiveReaderMetricsSnapshot & {
  sessionCph: number;
  rollingCph: number;
  charsPerHour: number;
} {
  const [, setTick] = useState(0);

  useEffect(() => {
    return subscribe(() => setTick((t) => (t + 1) & 0xffffff));
  }, [subscribe]);

  const snap = getSnapshot();
  const sessionCph = computeCharsPerHour(
    snap.sessionCharsRead,
    snap.sessionActiveSec
  );
  const latest =
    snap.speedSamples.length > 0
      ? snap.speedSamples[snap.speedSamples.length - 1]
      : undefined;
  const rollingCph =
    latest && latest.instantCph > 0 ? latest.instantCph : sessionCph;
  const charsPerHour = sessionCph > 0 ? sessionCph : rollingCph;

  return { ...snap, sessionCph, rollingCph, charsPerHour };
}

const ReaderSessionTimerButton: React.FC<{
  active: boolean;
  resetToken: number;
  externalSec?: number;
  paused?: boolean;
  onLog: (minutes: number) => void;
}> = React.memo(({ active, resetToken, externalSec, paused, onLog }) => {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    setElapsedSec(0);
  }, [resetToken]);

  useEffect(() => {
    if (!active || typeof externalSec === 'number') return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [active, externalSec]);

  const effectiveSec = typeof externalSec === 'number' ? externalSec : elapsedSec;
  const mins = Math.floor(effectiveSec / 60);
  const secs = effectiveSec % 60;
  const label = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <button
      type="button"
      onClick={() => onLog(Math.max(1, Math.round(effectiveSec / 60)))}
      title={
        paused
          ? 'Stopwatch dijeda (idle/pause) — Klik untuk catat durasi ke Immersion Log'
          : 'Catat durasi baca aktif saat ini ke Immersion Log'
      }
      style={{ color: 'var(--text-secondary, currentColor)' }}
      className={`h-8 px-2 rounded-lg text-xs font-medium tabular-nums inline-flex items-center gap-1.5 transition cursor-pointer hover:bg-current/[0.06] ${
        paused ? 'opacity-55' : 'opacity-80 hover:opacity-100'
      }`}
    >
      <Clock className="w-3.5 h-3.5 opacity-75 shrink-0" strokeWidth={1.75} />
      <span>{label}</span>
    </button>
  );
});

const ReaderLiveTimerBadge: React.FC<{
  active: boolean;
  resetToken: number;
  subscribe: LiveStatsSubscribeFn;
  getSnapshot: LiveStatsSnapshotFn;
  onLog: (minutes: number) => void;
}> = React.memo(({ active, resetToken, subscribe, getSnapshot, onLog }) => {
  const { sessionActiveSec, isSessionPaused, isUserIdle } =
    useLiveReaderMetrics(subscribe, getSnapshot);
  return (
    <ReaderSessionTimerButton
      active={active}
      resetToken={resetToken}
      externalSec={sessionActiveSec}
      paused={isSessionPaused || isUserIdle}
      onLog={onLog}
    />
  );
});

const ReaderLiveFooterSpeedButton: React.FC<{
  subscribe: LiveStatsSubscribeFn;
  getSnapshot: LiveStatsSnapshotFn;
  onOpenStats: () => void;
}> = React.memo(({ subscribe, getSnapshot, onOpenStats }) => {
  const { charsPerHour } = useLiveReaderMetrics(subscribe, getSnapshot);
  if (charsPerHour <= 0) return null;
  return (
    <button
      type="button"
      onClick={onOpenStats}
      title="Klik untuk buka Statistik & Grafik Kecepatan Membaca (I)"
      className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/10 text-[var(--accent,#a8c7fa)] font-bold transition cursor-pointer shrink-0"
    >
      <span>•</span>
      <span>~{charsPerHour.toLocaleString('id-ID')} huruf/jam</span>
    </button>
  );
});

const ReaderLiveFloatingSpeedHud: React.FC<{
  remainingBookChars: number;
  hideChrome: boolean;
  readingMode: ReaderMode;
  panelClassName: string;
  subscribe: LiveStatsSubscribeFn;
  getSnapshot: LiveStatsSnapshotFn;
  onOpenStats: () => void;
}> = React.memo(
  ({
    remainingBookChars,
    hideChrome,
    readingMode,
    panelClassName,
    subscribe,
    getSnapshot,
    onOpenStats,
  }) => {
    const { charsPerHour, sessionCharsRead, sessionActiveSec } =
      useLiveReaderMetrics(subscribe, getSnapshot);
    return (
      <button
        type="button"
        onClick={onOpenStats}
        title="Klik untuk buka Statistik Lengkap Membaca (I)"
        className={`fixed left-3 z-[104] px-2.5 py-1 rounded-xl border backdrop-blur-md shadow-lg text-[10px] font-mono font-bold inline-flex items-center gap-2 transition hover:scale-[1.02] cursor-pointer ${
          hideChrome
            ? 'bottom-[max(0.45rem,env(safe-area-inset-bottom))]'
            : readingMode === 'vn'
              ? 'bottom-16'
              : 'bottom-12'
        } ${panelClassName}`}
      >
        <Gauge className="w-3 h-3 text-[var(--accent,#a8c7fa)] shrink-0" />
        <span className="text-[var(--accent,#a8c7fa)]">
          {charsPerHour > 0
            ? `${charsPerHour.toLocaleString('id-ID')}/j`
            : 'Mengukur...'}
        </span>
        <span className="opacity-65">+{sessionCharsRead.toLocaleString('id-ID')}</span>
        <span className="opacity-65">{formatStopwatchClock(sessionActiveSec)}</span>
        {charsPerHour >= 100 && (
          <span className="hidden sm:inline text-violet-300">
            • {formatEstimatedRemaining(remainingBookChars, charsPerHour)}
          </span>
        )}
      </button>
    );
  }
);

const ReaderStatsModalLiveHost: React.FC<{
  onClose: () => void;
  book: StoredNovelBook | null;
  readCharsInBook: number;
  chapterRemainingChars: number;
  bookPct: number;
  showSpeedHud: boolean;
  onToggleShowSpeedHud: () => void;
  onTogglePause: () => void;
  onResetSession: () => void;
  onLogSessionToTracker: (minutes: number) => void;
  onJumpChapter: (chapterIdx: number) => void;
  themeStyle: {
    panel: string;
    subtleBtn: string;
    mutedText: string;
    accentText: string;
  };
  subscribe: LiveStatsSubscribeFn;
  getSnapshot: LiveStatsSnapshotFn;
}> = React.memo(
  ({
    subscribe,
    getSnapshot,
    onClose,
    book,
    readCharsInBook,
    chapterRemainingChars,
    bookPct,
    showSpeedHud,
    onToggleShowSpeedHud,
    onTogglePause,
    onResetSession,
    onLogSessionToTracker,
    onJumpChapter,
    themeStyle,
  }) => {
    const live = useLiveReaderMetrics(subscribe, getSnapshot);
    return (
      <Suspense fallback={null}>
        <ReaderStatsModal
        open={true}
        onClose={onClose}
        book={book}
        readCharsInBook={readCharsInBook}
        chapterRemainingChars={chapterRemainingChars}
        bookPct={bookPct}
        sessionCharsRead={live.sessionCharsRead}
        sessionActiveSec={live.sessionActiveSec}
        sessionCph={live.sessionCph}
        rollingCph={live.rollingCph}
        speedSamples={live.speedSamples}
        isPaused={live.isSessionPaused}
        isIdle={live.isUserIdle}
        showSpeedHud={showSpeedHud}
        onToggleShowSpeedHud={onToggleShowSpeedHud}
        onTogglePause={onTogglePause}
        onResetSession={onResetSession}
        onLogSessionToTracker={onLogSessionToTracker}
        onJumpChapter={onJumpChapter}
        themeStyle={themeStyle}
      />
      </Suspense>
    );
  }
);

function formatFocusAudioTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const PAGE_GAP = 48;

// Atribut CSS root untuk page-turn ala Fushi (View Transitions API).
function clearPageTurnVtAttrs() {
  const root = document.documentElement;
  delete root.dataset.jpPt;
  delete root.dataset.jpPtOld;
  delete root.dataset.jpPtNew;
  delete root.dataset.jpPtTop;
  root.style.removeProperty('--jp-pt-sign');
  root.style.removeProperty('--jp-pt-dur');
}

const FastRangeSlider: React.FC<{
  value: number;
  min: number;
  max: number;
  step: number;
  onPreview?: (val: number) => void;
  onCommit: (val: number) => void;
  className?: string;
  ariaLabel?: string;
  testId?: string;
}> = React.memo(
  ({
    value,
    min,
    max,
    step,
    onPreview,
    onCommit,
    className,
    ariaLabel,
    testId,
  }) => {
    const [draft, setDraft] = useState(value);
    const draggingRef = useRef(false);
    const dirtyRef = useRef(false);
    const latestRef = useRef(value);
    const rafRef = useRef<number | null>(null);
    const idleCommitRef = useRef<number | null>(null);

    useEffect(() => {
      if (!draggingRef.current) {
        setDraft(value);
        latestRef.current = value;
        dirtyRef.current = false;
      }
    }, [value]);

    const flushCommit = useCallback(() => {
      if (idleCommitRef.current !== null) {
        window.clearTimeout(idleCommitRef.current);
        idleCommitRef.current = null;
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      draggingRef.current = false;
      if (dirtyRef.current) {
        dirtyRef.current = false;
        onCommit(latestRef.current);
      }
    }, [onCommit]);

    useEffect(() => {
      return () => {
        if (idleCommitRef.current !== null) {
          window.clearTimeout(idleCommitRef.current);
        }
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
        }
      };
    }, []);

    return (
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={draft}
        aria-label={ariaLabel}
        data-testid={testId}
        onPointerDown={() => {
          draggingRef.current = true;
        }}
        onChange={(e) => {
          const next = Number(e.target.value);
          latestRef.current = next;
          dirtyRef.current = true;
          setDraft(next);
          if (onPreview) {
            if (rafRef.current !== null) {
              window.cancelAnimationFrame(rafRef.current);
            }
            rafRef.current = window.requestAnimationFrame(() => {
              rafRef.current = null;
              onPreview(latestRef.current);
            });
          }
          if (idleCommitRef.current !== null) {
            window.clearTimeout(idleCommitRef.current);
          }
          // Keyboard/drag idle fallback commit
          idleCommitRef.current = window.setTimeout(() => {
            idleCommitRef.current = null;
            if (!draggingRef.current) {
              flushCommit();
            }
          }, 180);
        }}
        onPointerUp={flushCommit}
        onMouseUp={flushCommit}
        onTouchEnd={flushCommit}
        onKeyUp={flushCommit}
        onBlur={flushCommit}
        className={className}
      />
    );
  }
);

function computeChapterWindow(
  totalChapters: number,
  totalChars: number,
  anchorChapter: number
): { start: number; end: number } {
  if (totalChapters <= 0) return { start: 0, end: 0 };
  if (totalChapters <= 4 && totalChars <= 28_000) {
    return { start: 0, end: totalChapters - 1 };
  }
  const clamped = Math.max(0, Math.min(totalChapters - 1, anchorChapter));
  return {
    start: Math.max(0, clamped - 1),
    end: Math.min(totalChapters - 1, clamped + 1),
  };
}

const ChapterSectionBlock: React.FC<{
  idx: number;
  title: string;
  html: string;
  showDivider: boolean;
}> = React.memo(({ idx, title, html, showDivider }) => {
  const sanitizedMarkup = useMemo(
    () => ({ __html: sanitizeBookHtml(html) }),
    [html]
  );
  const cleanTitle = (title || '').trim();
  const defaultLabel = `Bab ${idx + 1}`;
  const hasDistinctTitle =
    cleanTitle !== '' && cleanTitle.toLowerCase() !== defaultLabel.toLowerCase();
  return (
    <section data-chapter-index={idx} className="jp-chapter-section">
      {showDivider && (
        <div
          className="jp-chapter-divider"
          aria-label={hasDistinctTitle ? `${defaultLabel}: ${cleanTitle}` : defaultLabel}
        >
          <span className="jp-chapter-badge">
            <span>{defaultLabel}</span>
            {hasDistinctTitle && <span className="opacity-80">· {cleanTitle}</span>}
          </span>
        </div>
      )}
      <div dangerouslySetInnerHTML={sanitizedMarkup} />
    </section>
  );
});

const BookChaptersContent: React.FC<{
  chapters: StoredNovelChapter[];
  startIndex: number;
  totalChapters: number;
  showChapterDividers: boolean;
  onLoadPrevChapter?: () => void;
}> = React.memo(
  ({
    chapters,
    startIndex,
    totalChapters,
    showChapterDividers,
    onLoadPrevChapter,
  }) => {
    const showDivs = showChapterDividers && totalChapters > 1;
    return (
      <>
        {startIndex > 0 && onLoadPrevChapter && (
          <div className="jp-chapter-divider">
            <button
              type="button"
              data-testid="reader-load-prev-chapter"
              onClick={onLoadPrevChapter}
              title={`Baca Bab ${startIndex}`}
              className="jp-chapter-prev-btn"
            >
              <span>← Bab sebelumnya</span>
            </button>
          </div>
        )}
        {chapters.map((ch, offset) => {
          const actualIdx = startIndex + offset;
          return (
            <ChapterSectionBlock
              key={ch.id || `ch-${actualIdx}`}
              idx={actualIdx}
              title={ch.title}
              html={ch.html}
              showDivider={showDivs}
            />
          );
        })}
      </>
    );
  }
);

function syncVocabTokensInContainer(
  container: HTMLElement | null,
  vocabMap: VocabDictionaryMap,
  forceAll = true
): void {
  if (!container) return;
  const nodes = container.getElementsByClassName('jp-tok');
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i] as HTMLElement;
    if (!forceAll && el.dataset.jpStatus) continue;
    const surface = el.dataset.jpW || '';
    const lemma = el.dataset.jpL || surface;
    const pos = el.dataset.jpPos || 'noun';
    const effectiveStatus = resolveEffectiveWordStatus(
      lemma,
      surface,
      pos,
      vocabMap
    );
    if (el.dataset.jpStatus !== effectiveStatus) {
      el.dataset.jpStatus = effectiveStatus;
    }
    const entry =
      (lemma ? vocabMap[lemma] : undefined) ||
      (surface ? vocabMap[surface] : undefined);
    if (
      entry?.customPitchPattern &&
      el.dataset.jpPitch !== entry.customPitchPattern
    ) {
      el.dataset.jpPitch = entry.customPitchPattern;
    }
    if (
      typeof entry?.customPitchNum === 'number' &&
      el.dataset.jpPn !== String(entry.customPitchNum)
    ) {
      el.dataset.jpPn = String(entry.customPitchNum);
    }
  }
}

interface BookIllustrationItem {
  id: string;
  src: string;
  chapterIndex: number;
  chapterTitle: string;
  label: string;
}

function extractBookIllustrations(
  book: StoredNovelBook | null
): BookIllustrationItem[] {
  if (!book) return [];
  const seen = new Set<string>();
  const items: BookIllustrationItem[] = [];

  const pushSrc = (
    rawSrc: string,
    chapterIndex: number,
    chapterTitle: string,
    customLabel?: string
  ) => {
    const src = rawSrc.trim();
    if (!src || src.startsWith('javascript:')) return;
    if (seen.has(src)) return;
    seen.add(src);
    items.push({
      id: `illu-${items.length + 1}-ch${chapterIndex}`,
      src,
      chapterIndex,
      chapterTitle,
      label: customLabel || `Ilustrasi ${items.length + 1}`,
    });
  };

  if (book.coverDataUrl) {
    pushSrc(book.coverDataUrl, 0, book.chapters[0]?.title || 'Cover', 'Cover Buku');
  }

  for (let i = 0; i < book.chapters.length; i += 1) {
    const ch = book.chapters[i];
    if (!ch.html || (!ch.html.includes('<img') && !ch.html.includes('<image'))) {
      continue;
    }
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(ch.html, 'text/html');
      doc.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('src');
        if (src) pushSrc(src, i, ch.title);
      });
      doc.querySelectorAll('image').forEach((img) => {
        const src =
          img.getAttribute('href') ||
          img.getAttribute('xlink:href') ||
          img.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
        if (src) pushSrc(src, i, ch.title);
      });
    } else {
      const re = /<(?:img[^>]+src|image[^>]+(?:xlink:)?href)=["']([^"']+)["']/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(ch.html)) !== null) {
        if (m[1]) pushSrc(m[1], i, ch.title);
      }
    }
  }

  return items;
}

export const JapaneseNovelReaderModal: React.FC<
  JapaneseNovelReaderModalProps
> = ({ target, userId, onClose, onLogReadingSession, onBookLibraryChanged }) => {
  const readerRootRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const addBookInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const fontFileInputRef = useRef<HTMLInputElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const bgYtIframeRef = useRef<HTMLIFrameElement | null>(null);
  const bgAudioCtxRef = useRef<AudioContext | null>(null);
  const bgGainNodeRef = useRef<GainNode | null>(null);
  const bgAudioSourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const ytRetryTimersRef = useRef<number[]>([]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const vnVerticalViewportRef = useRef<HTMLDivElement | null>(null);
  const vnCardScrollRef = useRef<HTMLDivElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const focusArticleRef = useRef<HTMLDivElement | null>(null);
  const vnRevealControllerRef = useRef<VnRevealController | null>(null);
  // Paragraf yang sudah pernah dianimasikan: jangan diputar ulang (penyebab
  // teks berkedip). Kalau user skip, paragraf berikutnya tampil langsung.
  const vnLastRevealKeyRef = useRef('');
  const vnSkipInstantRef = useRef(false);
  const vnPreviewContainerRef = useRef<HTMLDivElement | null>(null);
  const vnPreviewControllerRef = useRef<VnRevealController | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const persistPrefsTimerRef = useRef<number | null>(null);
  const persistZoomTimerRef = useRef<number | null>(null);
  const fontSizeReadoutRef = useRef<HTMLSpanElement | null>(null);
  const zoomReadoutRef = useRef<HTMLSpanElement | null>(null);
  const fontWeightReadoutRef = useRef<HTMLSpanElement | null>(null);
  const lineHeightReadoutRef = useRef<HTMLSpanElement | null>(null);
  const paraSpacingReadoutRef = useRef<HTMLSpanElement | null>(null);
  const letterSpacingReadoutRef = useRef<HTMLSpanElement | null>(null);
  const lastTypographySigRef = useRef('');
  const pendingJumpToEndRef = useRef(false);
  const pendingJumpTargetRef = useRef<{
    chapterIndex: number;
    chapterRatio: number;
  } | null>(null);
  const restoringScrollRef = useRef(false);
  const wheelPageCooldownRef = useRef(0);
  const pagedWheelGateRef = useRef(
    createWheelStepGate({
      triggerThresholdPx: 18,
      minTurnIntervalMs: 470,
      gestureQuietMs: 480,
    })
  );
  const vnWheelBurstLockedRef = useRef(false);
  const vnWheelBurstDirRef = useRef<0 | 1 | -1>(0);
  const vnLastWheelEventAtRef = useRef(0);
  const vnLastInnerScrollAtRef = useRef(0);
  const vnWheelEdgeReadyAtRef = useRef(0);
  const vnWheelEdgeDirRef = useRef<0 | 1 | -1>(0);
  const vnWheelFinishLockUntilRef = useRef(0);
  const vnWheelEdgeHintTimerRef = useRef<number | null>(null);
  const [vnWheelEdgeHint, setVnWheelEdgeHint] = useState<'next' | 'prev' | null>(
    null
  );
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );

  const resetVnWheelGuards = useCallback(() => {
    vnLastInnerScrollAtRef.current = 0;
    vnWheelEdgeReadyAtRef.current = 0;
    vnWheelEdgeDirRef.current = 0;
    vnWheelFinishLockUntilRef.current = 0;
    if (vnWheelEdgeHintTimerRef.current !== null) {
      window.clearTimeout(vnWheelEdgeHintTimerRef.current);
      vnWheelEdgeHintTimerRef.current = null;
    }
    setVnWheelEdgeHint(null);
  }, []);

  const flashVnEdgeHint = useCallback((dir: 'next' | 'prev') => {
    setVnWheelEdgeHint(dir);
    if (vnWheelEdgeHintTimerRef.current !== null) {
      window.clearTimeout(vnWheelEdgeHintTimerRef.current);
    }
    vnWheelEdgeHintTimerRef.current = window.setTimeout(() => {
      vnWheelEdgeHintTimerRef.current = null;
      setVnWheelEdgeHint(null);
    }, 1400);
  }, []);

  useEffect(() => {
    return () => {
      if (vnWheelEdgeHintTimerRef.current !== null) {
        window.clearTimeout(vnWheelEdgeHintTimerRef.current);
      }
    };
  }, []);

  const [activeKey, setActiveKey] = useState(target.storageKey);
  const [book, setBook] = useState<StoredNovelBook | null>(null);
  const bookIllustrations = useMemo(
    () => extractBookIllustrations(book),
    [book?.storageKey, book?.chapters, book?.coverDataUrl]
  );
  const [loadingBook, setLoadingBook] = useState(true);
  const [importing, setImporting] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [draggingOver, setDraggingOver] = useState(false);

  const [savedBooks, setSavedBooks] = useState<StoredNovelSummary[]>([]);
  const [storageInfo, setStorageInfo] = useState<{
    persisted: boolean;
    usageMb: number | null;
    quotaMb: number | null;
  }>({ persisted: false, usageMb: null, quotaMb: null });
  const [prefs, setPrefs] = useState<ReaderPreferences>(loadReaderPrefs);
  const prefsRef = useRef<ReaderPreferences>(prefs);
  prefsRef.current = prefs;
  const [showToc, setShowToc] = useState(false);
  const [tocTab, setTocTab] = useState<
    'chapters' | 'illustrations' | 'bookmarks' | 'library'
  >('chapters');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const internalDragRef = useRef(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const paperStageRef = useRef<HTMLDivElement | null>(null);
  const paperSheetRef = useRef<HTMLDivElement | null>(null);
  const paperFrontRef = useRef<HTMLDivElement | null>(null);
  const paperShadeRef = useRef<HTMLDivElement | null>(null);
  const paperBackRef = useRef<HTMLDivElement | null>(null);
  const paperAnimsRef = useRef<Animation[]>([]);
  const paperFallbackTimerRef = useRef<number | null>(null);
  const paperVtRef = useRef<PaperViewTransition | null>(null);
  const paperVtElRef = useRef<HTMLElement | null>(null);
  const paperCurlRef = useRef<PageCurlHandle | null>(null);
  const pageTexCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(
    null
  );
  const pageTexPendingRef = useRef<{
    key: string;
    promise: Promise<HTMLCanvasElement | null>;
  } | null>(null);
  const paperBusyRef = useRef(false);
  const curlTokenRef = useRef(0);
  const suppressPagedScrollSyncRef = useRef(false);
  const stopPaperCurl = useCallback(() => {
    // Batalkan giliran yang masih menunggu rasterisasi async supaya tidak
    // menempelkan kanvas ke stage setelah modal ditutup / pindah halaman.
    curlTokenRef.current += 1;
    paperBusyRef.current = false;
    pageTexPendingRef.current = null;
    if (paperFallbackTimerRef.current) {
      window.clearTimeout(paperFallbackTimerRef.current);
      paperFallbackTimerRef.current = null;
    }
    for (const anim of paperAnimsRef.current) {
      try {
        anim.cancel();
      } catch {
        // ignore cancel errors
      }
    }
    paperAnimsRef.current = [];
    // View Transitions (efek geser/selimut/fade): hentikan + bersihkan.
    const vt = paperVtRef.current;
    if (vt) {
      paperVtRef.current = null;
      try {
        vt.skipTransition?.();
      } catch {
        // ignore skip errors
      }
    }
    const vtEl = paperVtElRef.current;
    if (vtEl) {
      vtEl.style.removeProperty('view-transition-name');
      paperVtElRef.current = null;
    }
    clearPageTurnVtAttrs();
    paperCurlRef.current?.dispose();
    paperCurlRef.current = null;
    const stage = paperStageRef.current;
    if (stage) {
      stage.style.display = 'none';
      delete stage.dataset.flipActive;
      delete stage.dataset.flipHinge;
      delete stage.dataset.flipDir;
      delete stage.dataset.roll;
      stage.querySelector('.jp-curl-canvas')?.remove();
    }
    const front = paperFrontRef.current;
    if (front) {
      front.style.visibility = '';
      front.replaceChildren();
    }
    paperBackRef.current?.replaceChildren();
    const sheet = paperSheetRef.current;
    if (sheet) sheet.style.visibility = '';
    suppressPagedScrollSyncRef.current = false;
  }, []);
  useEffect(() => {
    return () => {
      stopPaperCurl();
      pageTexCacheRef.current = null;
      disposePageCurlResources();
    };
  }, [stopPaperCurl]);
  const [readerAccent, setReaderAccent] = useState('');
  const [contentZoom, setContentZoom] = useState(() => {
    try {
      const raw = Number(localStorage.getItem('philia_reader_zoom_v1'));
      if (!Number.isFinite(raw) || raw < 0.6) return 1;
      // Pengaman: nilai zoom tersimpan yang ekstrem (pernah kecatat) bikin
      // halaman cuma tampil 1 kolom raksasa. Balikin ke 100% saat buka.
      if (raw > 1.6) {
        localStorage.setItem('philia_reader_zoom_v1', '1');
        return 1;
      }
      return raw;
    } catch {
      return 1;
    }
  });
  const contentZoomRef = useRef(contentZoom);
  contentZoomRef.current = contentZoom;
  const applyContentZoom = useCallback((next: number) => {
    const clamped = Math.min(2.5, Math.max(0.6, Math.round(next * 20) / 20));
    setContentZoom(clamped);
    if (readerRootRef.current) {
      readerRootRef.current.style.setProperty('--reader-zoom', String(clamped));
    }
    if (persistZoomTimerRef.current !== null) {
      window.clearTimeout(persistZoomTimerRef.current);
    }
    persistZoomTimerRef.current = window.setTimeout(() => {
      persistZoomTimerRef.current = null;
      try {
        localStorage.setItem('philia_reader_zoom_v1', String(clamped));
      } catch {
        // ignore
      }
    }, 220);
  }, []);
  const [settingsTab, setSettingsTab] = useState<
    'reading' | 'colors' | 'dict' | 'anki' | 'vn' | 'background'
  >('reading');
  const [dictPrefs, setDictPrefs] = useState<DictPrefs>(loadDictPrefs);
  const [ankiConfig, setAnkiConfig] = useState<AnkiMiningConfig>(
    loadAnkiMiningConfig
  );
  const [installedDicts, setInstalledDicts] = useState<InstalledDictionary[]>([]);
  const [activeDictLookup, setActiveDictLookup] =
    useState<ActiveDictLookup | null>(null);
  const [dictPreviewDismissed, setDictPreviewDismissed] = useState(false);
  const [mobileDictPreviewOpen, setMobileDictPreviewOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    window.addEventListener('resize', sync, { passive: true });
    return () => {
      mq.removeEventListener?.('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);
  const lastLookedUpKeyRef = useRef('');
  const blockIdMapRef = useRef(new WeakMap<HTMLElement, number>());
  const blockIdCounterRef = useRef(0);
  const activeDictLookupRef = useRef<ActiveDictLookup | null>(null);
  const hoverLookupTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const dictLookupSeqRef = useRef(0);
  const dictPopupDismissClickRef = useRef(0);
  const dictPopupHoverOpenedRef = useRef(false);
  const activeDictHighlightElsRef = useRef<HTMLElement[]>([]);
  const activeDictHighlightRangeRef = useRef<Range | null>(null);
  const dictOwnedSelectionRef = useRef(false);
  const articlePointerRef = useRef({ x: 0, y: 0, dragged: false });
  const lastActiveDictTriggerRef = useRef<DictLookupTrigger>(
    dictPrefs.lookupTrigger !== 'off' ? dictPrefs.lookupTrigger : 'click'
  );
  const hoverPointerRef = useRef<{ x: number; y: number } | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const pressedMouseBtnsRef = useRef<Set<number>>(new Set());
  const [vocabMap, setVocabMap] = useState<VocabDictionaryMap>(loadVocabStore);
  const [vocabVersion, setVocabVersion] = useState(0);
  const [bgUrlDraft, setBgUrlDraft] = useState<string>(() => {
    const saved = loadReaderPrefs().bgImageUrl;
    return saved.startsWith('data:') || saved.startsWith('idb:') ? '' : saved;
  });
  const [localVideoObjectUrl, setLocalVideoObjectUrl] = useState('');
  const [slideshowSlides, setSlideshowSlides] = useState<
    HydratedReaderBgSlide[]
  >([]);
  const [slideshowIndex, setSlideshowIndex] = useState(0);
  const [slideshowPaused, setSlideshowPaused] = useState(false);
  const [slideshowTickToken, setSlideshowTickToken] = useState(0);
  const [slideCrossfade, setSlideCrossfade] = useState<{
    activeSlot: 'a' | 'b';
    slotAUrl: string;
    slotBUrl: string;
  }>({ activeSlot: 'a', slotAUrl: '', slotBUrl: '' });
  const slideCrossfadeRef = useRef(slideCrossfade);
  slideCrossfadeRef.current = slideCrossfade;
  const slideBlobUrlsRef = useRef<Map<string, string>>(new Map());
  const [appWallpaperUrl, setAppWallpaperUrl] = useState<string>(
    () => loadAppearanceSettings().customImageUrl
  );
  const [globalDarkMode, setGlobalDarkMode] = useState<boolean>(() =>
    typeof window !== 'undefined' ? loadAppearanceSettings().darkMode : true
  );
  const [customFonts, setCustomFonts] = useState<CustomReaderFont[]>(
    loadCustomReaderFonts
  );
  const [uploadingFont, setUploadingFont] = useState(false);
  const [customFontNameDraft, setCustomFontNameDraft] = useState('');
  const [customFontSourceDraft, setCustomFontSourceDraft] = useState<
    'google' | 'system'
  >('google');
  const [animPreviewTick, setAnimPreviewTick] = useState(0);
  const [showBacklog, setShowBacklog] = useState(false);
  const [showAudioPanel, setShowAudioPanel] = useState(false);
  const [audioDockMounted, setAudioDockMounted] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.readerOpen = 'true';
    return () => {
      delete document.documentElement.dataset.readerOpen;
    };
  }, []);
  const [audioPanelTab, setAudioPanelTab] = useState<'ai' | 'file'>('ai');
  const [audioPlaybackActive, setAudioPlaybackActive] = useState(false);
  const [oneShotSpeakRequest, setOneShotSpeakRequest] = useState<{
    id: number;
    text: string;
  } | null>(null);
  const [aiTutorTarget, setAiTutorTarget] = useState<{
    sentence: string;
    contextParagraph: string;
    token: number;
  } | null>(null);
  const aiTargetRangeRef = useRef<Range | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [scrollPct, setScrollPct] = useState(0);
  const [bookBarPct, setBookBarPct] = useState(0);
  const [pagedWidthPx, setPagedWidthPx] = useState(0);
  const [chapterWindow, setChapterWindow] = useState<{
    start: number;
    end: number;
  }>({ start: 0, end: 0 });
  const chapterWindowRef = useRef<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  chapterWindowRef.current = chapterWindow;
  const [explicitJumpToken, setExplicitJumpToken] = useState(0);
  const [pageInfo, setPageInfo] = useState<{ current: number; total: number }>({
    current: 1,
    total: 1,
  });
  const [vnIndex, setVnIndex] = useState(0);
  const sessionStartMsRef = useRef<number>(Date.now());
  const [timerResetToken, setTimerResetToken] = useState(0);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const sessionIdRef = useRef<string>(
    `ses-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );
  const lastActivityAtRef = useRef<number>(Date.now());
  const suppressSpeedUntilRef = useRef<number>(Date.now() + 1500);
  const lastReadCharsSnapshotRef = useRef<number | null>(null);
  const sessionActiveSecRef = useRef(0);
  const sessionCharsReadRef = useRef(0);
  const speedSamplesRef = useRef<ReaderSpeedSample[]>([]);
  const isSessionPausedRef = useRef(false);
  const isUserIdleRef = useRef(false);
  const audioPlaybackActiveRef = useRef(false);
  audioPlaybackActiveRef.current = audioPlaybackActive;
  const committedCharsRef = useRef(0);
  const committedSecRef = useRef(0);
  const trackerSyncedSecRef = useRef(0);
  const trackerSyncedCharsRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const scrollThrottleTimerRef = useRef<number | null>(null);
  const scrollSettleTimerRef = useRef<number | null>(null);
  const lastScrollSyncAtRef = useRef<number>(0);
  const lastIdbProgressWriteAtRef = useRef<number>(0);
  const pendingTokenWindowAnchorRef = useRef<{
    chapterIndex: number;
    offset: number;
  } | null>(null);
  const liveStatsListenersRef = useRef<Set<() => void>>(new Set());
  const notifyLiveStats = useCallback(() => {
    liveStatsListenersRef.current.forEach((fn) => fn());
  }, []);
  const subscribeLiveStats = useCallback<LiveStatsSubscribeFn>((listener) => {
    liveStatsListenersRef.current.add(listener);
    return () => {
      liveStatsListenersRef.current.delete(listener);
    };
  }, []);
  const getLiveStatsSnapshot = useCallback<LiveStatsSnapshotFn>(
    () => ({
      sessionActiveSec: sessionActiveSecRef.current,
      sessionCharsRead: sessionCharsReadRef.current,
      speedSamples: speedSamplesRef.current,
      isUserIdle: isUserIdleRef.current,
      isSessionPaused: isSessionPausedRef.current,
    }),
    []
  );
  const [presencePaused, setPresencePaused] = useState<boolean>(
    () => typeof document !== 'undefined' && document.hidden
  );
  const [discordRpcState, setDiscordRpcState] =
    useState<DiscordPresenceRuntimeState | null>(null);
  useEffect(() => {
    const unsub = subscribeDiscordPresenceState(setDiscordRpcState);
    void probeDiscordCompanion(false);
    return unsub;
  }, []);
  const presenceStartTsRef = useRef<number>(Date.now());
  useEffect(() => {
    const sync = () => {
      const snap = getLiveStatsSnapshot();
      const paused = Boolean(
        snap.isSessionPaused || snap.isUserIdle || document.hidden
      );
      setPresencePaused((prev) => (prev === paused ? prev : paused));
    };
    sync();
    const unsub = subscribeLiveStats(sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [subscribeLiveStats, getLiveStatsSnapshot]);
  const [resolvedRpcCoverUrl, setResolvedRpcCoverUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!book || loadingBook) {
      setResolvedRpcCoverUrl(null);
      return;
    }
    let cancelled = false;
    void resolveDiscordRpcCoverUrl({
      bookKey: book.storageKey || target.storageKey || book.title || target.title,
      remoteCoverUrl: target.coverUrl,
      localCoverDataUrl: book.coverDataUrl,
    }).then((url) => {
      if (!cancelled) {
        setResolvedRpcCoverUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    book?.storageKey,
    book?.title,
    book?.coverDataUrl,
    loadingBook,
    target.storageKey,
    target.title,
    target.coverUrl,
  ]);
  useEffect(() => {
    if (!book || loadingBook) return;
    const totalChapters = Math.max(0, book.chapters.length);
    const chapter =
      totalChapters > 0
        ? Math.min(totalChapters, Math.max(1, book.currentChapter + 1))
        : 1;
    const state: 'reading' | 'paused' = presencePaused ? 'paused' : 'reading';
    if (state === 'reading') {
      presenceStartTsRef.current =
        Date.now() - Math.max(0, Math.floor(sessionActiveSecRef.current)) * 1000;
    }
    const coverUrl = sanitizeHttpsCoverUrl(
      target.coverUrl || resolvedRpcCoverUrl || book.coverDataUrl || null
    );
    const bookTitle = (book.title || target.title || 'Philia Reader').trim();
    const progressPct =
      totalChapters > 0
        ? Math.max(0, Math.min(100, Math.round((chapter / totalChapters) * 100)))
        : undefined;
    publishReaderPresence({
      active: true,
      appMode: 'reader',
      source: 'reader',
      title: bookTitle,
      largeText: `Philia Reader · ${bookTitle}`,
      smallText: 'Membaca di Philia Reader',
      chapter,
      totalChapters,
      ...(progressPct !== undefined ? { progressPct } : {}),
      state,
      ...(state === 'reading'
        ? { startTimestamp: presenceStartTsRef.current }
        : {}),
      ...(coverUrl ? { coverUrl } : {}),
    });
  }, [
    book,
    loadingBook,
    book?.title,
    book?.currentChapter,
    book?.chapters.length,
    book?.coverDataUrl,
    resolvedRpcCoverUrl,
    target.title,
    target.coverUrl,
    presencePaused,
  ]);
  useEffect(() => () => {
    clearReaderPresence();
  }, []);
  const [selectedSentence, setSelectedSentence] = useState('');
  const [selectedContextParagraph, setSelectedContextParagraph] = useState('');
  const selectionClearTimerRef = useRef<number | null>(null);

  const [yatsuLinks, setYatsuLinks] = useState<Record<string, string>>(
    loadYatsuBookLinks
  );
  const [yatsuInput, setYatsuInput] = useState(
    () => loadYatsuBookLinks()[target.storageKey] ?? ''
  );

  const activeChapter = useMemo(() => {
    if (!book || book.chapters.length === 0) return null;
    const idx = Math.min(
      book.chapters.length - 1,
      Math.max(0, book.currentChapter)
    );
    return book.chapters[idx];
  }, [book]);

  const chapterParagraphs = useMemo(
    () => (activeChapter ? extractChapterParagraphs(activeChapter.html) : []),
    [activeChapter]
  );

  const bookRef = useRef<StoredNovelBook | null>(book);
  bookRef.current = book;
  const loadingBookRef = useRef(true);
  const liveChapterRef = useRef(0);
  const liveScrollRatioRef = useRef(0);
  const hasSavedOnCloseRef = useRef(false);
  const hasPendingProgressChangeRef = useRef(false);
  const pendingIdbFlushRef = useRef(false);
  const lastProgrammaticScrollAtRef = useRef(0);
  const lastRestoredPosRef = useRef<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });
  const userInteractedSinceRestoreRef = useRef(false);
  const flushProgressSyncRef = useRef<
    (opts?: { flushIdb?: boolean; pushCloudNow?: boolean; force?: boolean }) => void
  >(() => {});
  const getLiveProgressRef = useRef<
    () => { chapterIndex: number; ratio: number; vnIndex: number } | null
  >(() => null);
  const vnIndexRef = useRef(vnIndex);
  vnIndexRef.current = vnIndex;
  const scrollPctRef = useRef(scrollPct);
  scrollPctRef.current = scrollPct;
  const chapterParaLenRef = useRef(chapterParagraphs.length);
  chapterParaLenRef.current = chapterParagraphs.length;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const refreshStorageStatus = useCallback(async () => {
    await requestPersistentLibraryStorage();
    const info = await getLibraryStorageInfo();
    setStorageInfo(info);
  }, []);

  const loadBookByKey = useCallback(
    async (key: string) => {
      flushStatsRef.current();
      loadingBookRef.current = true;
      hasSavedOnCloseRef.current = false;
      hasPendingProgressChangeRef.current = false;
      pendingIdbFlushRef.current = false;
      if (progressTimerRef.current) {
        window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
      userInteractedSinceRestoreRef.current = false;
      setLoadingBook(true);
      const allSaved = await listStoredNovelBooks();
      let resolvedKey = key;

      if (key === 'local:quick-reader' || key === 'local:library') {
        const lastKey = getLastOpenedNovelKey();
        if (lastKey && allSaved.some((b) => b.storageKey === lastKey)) {
          resolvedKey = lastKey;
        } else if (allSaved.length > 0) {
          resolvedKey = allSaved[0].storageKey;
        }
      }

      let loaded = await getStoredNovelBook(resolvedKey);
      if (!loaded && key !== 'local:quick-reader' && key !== 'local:library') {
        const normTitle = target.title.trim().toLowerCase();
        const fallbackMatch = allSaved.find(
          (b) =>
            (target.catalogItemId &&
              b.catalogItemId === target.catalogItemId) ||
            (normTitle && b.title.trim().toLowerCase() === normTitle)
        );
        if (fallbackMatch) {
          resolvedKey = fallbackMatch.storageKey;
          loaded = await getStoredNovelBook(resolvedKey);
        }
      }

      if (
        loaded &&
        key === target.storageKey &&
        typeof target.initialChapter === 'number'
      ) {
        const clampedChapter = Math.max(
          0,
          Math.min(loaded.chapters.length - 1, target.initialChapter)
        );
        loaded = {
          ...loaded,
          currentChapter: clampedChapter,
          scrollRatio:
            typeof target.initialScrollRatio === 'number'
              ? Math.min(1, Math.max(0, target.initialScrollRatio))
              : loaded.scrollRatio,
          vnIndex:
            typeof target.initialVnIndex === 'number'
              ? Math.max(0, target.initialVnIndex)
              : (loaded.vnIndex ?? 0),
        };
      }

      const initChapter = loaded?.currentChapter ?? 0;
      const initRatio = loaded?.scrollRatio || 0;
      const initVn = loaded?.vnIndex ?? 0;
      liveChapterRef.current = initChapter;
      liveScrollRatioRef.current = initRatio;
      vnIndexRef.current = initVn;

      pendingJumpTargetRef.current = loaded
        ? {
            chapterIndex: initChapter,
            chapterRatio: initRatio,
          }
        : null;
      const initWin = computeChapterWindow(
        loaded?.chapters.length ?? 0,
        loaded?.totalChars ?? 0,
        initChapter
      );
      chapterWindowRef.current = initWin;
      setChapterWindow(initWin);
      setExplicitJumpToken((t) => t + 1);
      setActiveKey(loaded?.storageKey ?? resolvedKey);
      setYatsuInput(yatsuLinks[loaded?.storageKey ?? resolvedKey] ?? '');
      setBook(loaded);
      setVnIndex(initVn);
      setScrollPct(Math.round(initRatio * 100));
      sessionStartMsRef.current = Date.now();
      suppressSpeedUntilRef.current = Date.now() + 1500;
      lastReadCharsSnapshotRef.current = null;
      sessionIdRef.current = `ses-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      sessionActiveSecRef.current = 0;
      sessionCharsReadRef.current = 0;
      speedSamplesRef.current = [];
      isSessionPausedRef.current = false;
      isUserIdleRef.current = false;
      committedCharsRef.current = 0;
      committedSecRef.current = 0;
      lastActivityAtRef.current = Date.now();
      notifyLiveStats();
      setTimerResetToken((t) => t + 1);
      setSavedBooks(allSaved);
      if (loaded) {
        setLastOpenedNovelKey(loaded.storageKey);
      }
      loadingBookRef.current = false;
      setLoadingBook(false);
      void refreshStorageStatus();
    },
    [
      refreshStorageStatus,
      target.catalogItemId,
      target.title,
      target.storageKey,
      target.initialChapter,
      target.initialScrollRatio,
      target.initialVnIndex,
    ] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    void loadBookByKey(target.storageKey);
  }, [target.storageKey, loadBookByKey]);

  useEffect(() => {
    void ensureReaderFontLoaded(prefs.fontFamily, customFonts);
  }, [prefs.fontFamily, customFonts]);

  useEffect(() => {
    if (!showSettings || settingsTab !== 'reading') return;
    customFonts.forEach((cf) => {
      void ensureReaderFontLoaded(cf.id, customFonts);
    });
  }, [showSettings, settingsTab, customFonts]);

  useEffect(() => {
    return subscribeAppearanceChanges((next) => {
      setAppWallpaperUrl(next.customImageUrl);
      setGlobalDarkMode(next.darkMode);
    });
  }, []);

  const hydrateSlidesFromMetas = useCallback(
    async (metas: StoredReaderBgSlideMeta[], shuffle = false) => {
      const keepIds = new Set(metas.map((m) => m.id));
      for (const [id, objUrl] of slideBlobUrlsRef.current.entries()) {
        if (!keepIds.has(id)) {
          URL.revokeObjectURL(objUrl);
          slideBlobUrlsRef.current.delete(id);
        }
      }

      const resolved: HydratedReaderBgSlide[] = await Promise.all(
        metas.map(async (m) => {
          if (m.kind === 'url') {
            return {
              id: m.id,
              kind: 'url' as const,
              name: m.name,
              resolvedUrl: m.url ?? '',
              addedAt: m.addedAt,
            };
          }
          let cachedUrl = slideBlobUrlsRef.current.get(m.id);
          if (!cachedUrl) {
            const blob = await loadReaderBgSlideBlob(m.id);
            if (blob) {
              cachedUrl = URL.createObjectURL(blob);
              slideBlobUrlsRef.current.set(m.id, cachedUrl);
            }
          }
          return {
            id: m.id,
            kind: 'blob' as const,
            name: m.name,
            resolvedUrl: cachedUrl ?? '',
            addedAt: m.addedAt,
          };
        })
      );

      const cleanSlides = resolved.filter((s) => Boolean(s.resolvedUrl));
      if (shuffle) {
        // Acak urutan tiap kali pembaca dibuka/di-refresh (Fisher-Yates).
        for (let i = cleanSlides.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [cleanSlides[i], cleanSlides[j]] = [cleanSlides[j], cleanSlides[i]];
        }
      }
      setSlideshowSlides(cleanSlides);
      setSlideshowIndex((prev) =>
        cleanSlides.length === 0
          ? 0
          : shuffle
            ? Math.floor(Math.random() * cleanSlides.length)
            : Math.min(cleanSlides.length - 1, prev)
      );
      return cleanSlides;
    },
    []
  );

  useEffect(() => {
    let active = true;
    void loadReaderBgSlideMetas().then((metas) => {
      if (active) void hydrateSlidesFromMetas(metas, true);
    });
    return () => {
      active = false;
      for (const objUrl of slideBlobUrlsRef.current.values()) {
        URL.revokeObjectURL(objUrl);
      }
      slideBlobUrlsRef.current.clear();
    };
  }, [hydrateSlidesFromMetas]);

  useEffect(() => {
    if (
      prefs.bgMode !== 'custom' ||
      prefs.bgImageUrl !== READER_BG_VIDEO_SENTINEL
    ) {
      setLocalVideoObjectUrl('');
      return;
    }
    let cancelled = false;
    let createdUrl = '';
    void loadReaderBgVideoBlob().then((blob) => {
      if (cancelled || !blob) return;
      createdUrl = URL.createObjectURL(blob);
      setLocalVideoObjectUrl(createdUrl);
    });
    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [prefs.bgMode, prefs.bgImageUrl]);

  const updatePrefs = useCallback((patch: Partial<ReaderPreferences>): boolean => {
    const prevPrefs = prefsRef.current;
    const next = { ...prevPrefs, ...patch };
    const modeChanged =
      patch.readingMode !== undefined &&
      patch.readingMode !== prevPrefs.readingMode &&
      Boolean(bookRef.current) &&
      !loadingBookRef.current;
    const writingChanged =
      patch.writingMode !== undefined &&
      patch.writingMode !== prevPrefs.writingMode &&
      Boolean(bookRef.current) &&
      !loadingBookRef.current;

    if ((modeChanged || writingChanged) && bookRef.current) {
      suppressSpeedUntilRef.current = Date.now() + 1100;
      lastReadCharsSnapshotRef.current = null;
      const curBook = bookRef.current;
      const live = getLiveProgressRef.current() ?? {
        chapterIndex: liveChapterRef.current,
        ratio: liveScrollRatioRef.current,
        vnIndex: vnIndexRef.current,
      };
      const clampedChap = Math.max(
        0,
        Math.min(curBook.chapters.length - 1, live.chapterIndex)
      );
      liveChapterRef.current = clampedChap;
      liveScrollRatioRef.current = live.ratio;
      pendingJumpTargetRef.current = {
        chapterIndex: clampedChap,
        chapterRatio: live.ratio,
      };

      if (next.readingMode === 'vn' && modeChanged) {
        const paras = extractChapterParagraphs(
          curBook.chapters[clampedChap]?.html ?? ''
        );
        const targetVn =
          paras.length > 0
            ? Math.min(
                paras.length - 1,
                Math.max(
                  0,
                  Math.round(live.ratio * Math.max(0, paras.length - 1))
                )
              )
            : 0;
        vnIndexRef.current = targetVn;
        setVnIndex(targetVn);
        setScrollPct(Math.round(live.ratio * 100));
        setBook((prev) =>
          prev && prev.storageKey === curBook.storageKey
            ? {
                ...prev,
                currentChapter: clampedChap,
                scrollRatio: live.ratio,
                vnIndex: targetVn,
              }
            : prev
        );
      } else if (prevPrefs.readingMode === 'vn' && modeChanged) {
        const nextWin = computeChapterWindow(
          curBook.chapters.length,
          curBook.totalChars,
          clampedChap
        );
        chapterWindowRef.current = nextWin;
        setChapterWindow(nextWin);
        setExplicitJumpToken((t) => t + 1);
      }
    }

    prefsRef.current = next;
    setPrefs(next);
    const hasDiscreteChange = modeChanged || writingChanged;
    if (persistPrefsTimerRef.current !== null) {
      window.clearTimeout(persistPrefsTimerRef.current);
      persistPrefsTimerRef.current = null;
    }
    if (hasDiscreteChange) {
      const saved = saveReaderPrefs(next);
      scheduleCloudLibraryPush(userIdRef.current);
      return saved;
    }
    persistPrefsTimerRef.current = window.setTimeout(() => {
      persistPrefsTimerRef.current = null;
      saveReaderPrefs(prefsRef.current);
      scheduleCloudLibraryPush(userIdRef.current);
    }, 220);
    return true;
  }, []);

  // Sinkronkan warna aksen saja dari pengaturan web global — jangan menimpa tema baca pilihan user.
  useEffect(() => {
    const syncReaderAccent = () => {
      const appearance = loadAppearanceSettings();
      setReaderAccent(normalizeHexColor(appearance.customAccentColor));
    };
    syncReaderAccent();
    return subscribeAppearanceChanges(syncReaderAccent);
  }, []);

  // Sinkron progress baca lintas perangkat selama reader terbuka.
  useEffect(() => {
    const userId = userIdRef.current;
    if (!userId) return;
    let cancelled = false;
    void pullCloudLibraryState(userId).then((pulled) => {
      if (cancelled || !pulled) return;
      if (
        loadingBookRef.current ||
        hasPendingProgressChangeRef.current ||
        userInteractedSinceRestoreRef.current
      ) {
        return;
      }
      const curBook = bookRef.current;
      if (!curBook) return;
      const snap = loadNovelProgressMirror()[curBook.storageKey];
      if (!snap || snap.updatedAt <= (curBook.updatedAt ?? 0)) return;
      const maxChap = Math.max(0, curBook.chapters.length - 1);
      const nextChap = Math.max(0, Math.min(maxChap, snap.currentChapter));
      const nextRatio = Math.min(1, Math.max(0, snap.scrollRatio || 0));
      const nextVn = Math.max(0, snap.vnIndex ?? 0);
      const changed =
        nextChap !== curBook.currentChapter ||
        Math.abs(nextRatio - (curBook.scrollRatio || 0)) >= 0.005 ||
        nextVn !== (curBook.vnIndex ?? 0);
      if (!changed) return;

      liveChapterRef.current = nextChap;
      liveScrollRatioRef.current = nextRatio;
      vnIndexRef.current = nextVn;
      pendingJumpTargetRef.current = {
        chapterIndex: nextChap,
        chapterRatio: nextRatio,
      };
      const nextWin = computeChapterWindow(
        curBook.chapters.length,
        curBook.totalChars,
        nextChap
      );
      chapterWindowRef.current = nextWin;
      setChapterWindow(nextWin);
      setBook((prev) =>
        prev && prev.storageKey === curBook.storageKey
          ? {
              ...prev,
              currentChapter: nextChap,
              scrollRatio: nextRatio,
              vnIndex: nextVn,
              updatedAt: snap.updatedAt,
            }
          : prev
      );
      setVnIndex(nextVn);
      setScrollPct(Math.round(nextRatio * 100));
      setExplicitJumpToken((t) => t + 1);
    });
    const timer = window.setInterval(() => {
      if (userIdRef.current && hasPendingProgressChangeRef.current) {
        scheduleCloudLibraryPush(userIdRef.current);
      }
    }, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const handleAddSlideFiles = useCallback(
    async (files: FileList | File[]) => {
      try {
        const prevLen = slideshowSlides.length;
        const res = await addReaderBgSlideFiles(files);
        await hydrateSlidesFromMetas(res.slides);
        if (res.addedCount > 0) {
          if (prefsRef.current.bgMode !== 'slideshow') {
            updatePrefs({ bgMode: 'slideshow' });
          }
          if (prevLen === 0) {
            setSlideshowIndex(0);
          }
          setSlideshowPaused(false);
          setSlideshowTickToken((t) => t + 1);
          toast.success(
            `${res.addedCount} foto ditambahkan ke slideshow (total ${res.slides.length})!${
              res.skippedCount > 0
                ? ` (${res.skippedCount} file non-gambar dilewati)`
                : ''
            }`
          );
        } else if (res.skippedCount > 0) {
          toast.error('Pilih file gambar (.jpg / .png / .webp / .gif) untuk slideshow.');
        }
      } catch (err: unknown) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'Gagal menambahkan foto ke slideshow.'
        );
      }
    },
    [slideshowSlides.length, hydrateSlidesFromMetas, updatePrefs]
  );

  const handleAddSlideUrl = useCallback(
    async (url: string, label?: string) => {
      try {
        const metas = await addReaderBgSlideUrl(url, label);
        await hydrateSlidesFromMetas(metas);
        if (prefsRef.current.bgMode !== 'slideshow') {
          updatePrefs({ bgMode: 'slideshow' });
        }
        setSlideshowIndex(Math.max(0, metas.length - 1));
        setSlideshowPaused(false);
        setSlideshowTickToken((t) => t + 1);
        toast.success(`Foto ditambahkan · total ${metas.length}`);
      } catch (err: unknown) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'Gagal menambahkan URL foto ke slideshow.'
        );
      }
    },
    [hydrateSlidesFromMetas, updatePrefs]
  );

  const handleMoveSlide = useCallback(
    async (id: string, dir: -1 | 1) => {
      const currentId = slideshowSlides[slideshowIndex]?.id;
      const metas = await moveReaderBgSlide(id, dir);
      const next = await hydrateSlidesFromMetas(metas);
      if (currentId) {
        const nextPos = next.findIndex((s) => s.id === currentId);
        if (nextPos >= 0) setSlideshowIndex(nextPos);
      }
    },
    [slideshowSlides, slideshowIndex, hydrateSlidesFromMetas]
  );

  const handleDeleteSlide = useCallback(
    async (id: string) => {
      const metas = await deleteReaderBgSlide(id);
      await hydrateSlidesFromMetas(metas);
      toast.success('Foto dihapus dari slideshow.');
    },
    [hydrateSlidesFromMetas]
  );

  const handleClearSlides = useCallback(async () => {
    const metas = await clearReaderBgSlides();
    await hydrateSlidesFromMetas(metas);
    setSlideshowIndex(0);
    if (prefsRef.current.bgMode === 'slideshow') {
      updatePrefs({ bgMode: 'none' });
    }
    toast.success('Semua foto slideshow dihapus.');
  }, [hydrateSlidesFromMetas, updatePrefs]);

  const advanceSlide = useCallback(
    (dir: 1 | -1) => {
      if (slideshowSlides.length <= 1) return;
      setSlideshowIndex((prev) => {
        const len = slideshowSlides.length;
        if (dir === 1 && prefsRef.current.bgSlideshowShuffle) {
          let rand = Math.floor(Math.random() * len);
          if (rand === prev) rand = (prev + 1) % len;
          return rand;
        }
        return (prev + dir + len) % len;
      });
      setSlideshowTickToken((t) => t + 1);
    },
    [slideshowSlides.length]
  );

  const handleUploadReaderBg = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    try {
      if (fileList.length > 1) {
        await handleAddSlideFiles(fileList);
        return;
      }
      const file = fileList[0];
      if (file.type.startsWith('video/')) {
        if (file.size > 60 * 1024 * 1024) {
          toast.error(
            'Ukuran video maksimal 60 MB agar pemutaran tetap lancar di HP & laptop.'
          );
          return;
        }
        await saveReaderBgVideoBlob(file);
        updatePrefs({ bgMode: 'custom', bgImageUrl: READER_BG_VIDEO_SENTINEL });
        setBgUrlDraft('');
        toast.success('Video background diterapkan');
        return;
      }

      await deleteReaderBgVideoBlob();
      let dataUrl = await compressImageToDataUrl(file, 1440);
      let saved = updatePrefs({ bgMode: 'custom', bgImageUrl: dataUrl });
      if (!saved) {
        dataUrl = await compressImageToDataUrl(file, 960);
        saved = updatePrefs({ bgMode: 'custom', bgImageUrl: dataUrl });
      }
      setBgUrlDraft('');
      if (saved) {
        toast.success('Background reader diterapkan');
      } else {
        toast.error(
          'Background diterapkan sementara (penyimpanan browser penuh).'
        );
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal memasang file background reader.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleApplyBgUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = bgUrlDraft.trim();
    const parsed = parseReaderBackgroundMedia(clean);
    if (
      parsed.kind === 'none' ||
      (!clean.startsWith('https://') && !clean.startsWith('http://'))
    ) {
      toast.error(
        'Masukkan URL Gambar, YouTube, atau Video (.mp4/.webm) yang valid.'
      );
      return;
    }
    void deleteReaderBgVideoBlob();
    updatePrefs({ bgMode: 'custom', bgImageUrl: clean });
    if (parsed.kind === 'youtube') {
      toast.success('Background YouTube diterapkan');
    } else if (parsed.kind === 'video') {
      toast.success('Background video diterapkan');
    } else {
      toast.success('Background gambar diterapkan');
    }
  };

  const effectivePagedWidthPx =
    prefs.readingMode === 'paginated' ? pagedWidthPx : 0;

  const recordLiveReadCharsDelta = useCallback(
    (curBook: StoredNovelBook, chapterIndex: number, chapterRatio: number) => {
      if (loadingBookRef.current) return;
      const safeChap = Math.max(
        0,
        Math.min(curBook.chapters.length - 1, chapterIndex)
      );
      let charsBefore = 0;
      for (let i = 0; i < safeChap; i++) {
        charsBefore += curBook.chapters[i]?.charCount ?? 0;
      }
      const activeChChars = curBook.chapters[safeChap]?.charCount ?? 0;
      const clampedRatio = Math.min(1, Math.max(0, chapterRatio || 0));
      const curChars = Math.min(
        curBook.totalChars,
        charsBefore + Math.round(activeChChars * clampedRatio)
      );
      if (
        Date.now() < suppressSpeedUntilRef.current ||
        restoringScrollRef.current
      ) {
        lastReadCharsSnapshotRef.current = curChars;
        return;
      }
      if (lastReadCharsSnapshotRef.current === null) {
        lastReadCharsSnapshotRef.current = curChars;
        return;
      }
      const delta = curChars - lastReadCharsSnapshotRef.current;
      lastReadCharsSnapshotRef.current = curChars;
      if (delta > 0 && delta <= 9000) {
        sessionCharsReadRef.current += delta;
        lastActivityAtRef.current = Date.now();
        isUserIdleRef.current = false;
        notifyLiveStats();
      }
    },
    [notifyLiveStats]
  );

  const computeScrollMetrics = useCallback(() => {
    const el = scrollContainerRef.current;
    const article = articleRef.current;
    const curBook = bookRef.current;
    const fallbackChapter = curBook?.currentChapter ?? 0;
    if (!el) {
      return {
        ratio: 0,
        bookRatio: 0,
        chapterIndex: fallbackChapter,
        current: 1,
        total: 1,
      };
    }

    const mode = prefsRef.current.readingMode;
    const isVertical = prefsRef.current.writingMode === 'vertical';
    const isPaginated = mode === 'paginated';

    let bookRatio = 0;
    let current = 1;
    let total = 1;

    if (isVertical) {
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const scrolled = Math.abs(el.scrollLeft);
      const clientW = Math.max(
        200,
        Math.floor(el.getBoundingClientRect().width) || el.clientWidth
      );
      const stepPx = isPaginated
        ? Math.max(200, Math.round(clientW * 0.92))
        : Math.max(220, Math.round(el.clientWidth * 0.88));
      total =
        maxScroll <= 2
          ? 1
          : isPaginated
            ? Math.floor((maxScroll - 1) / stepPx) + 2
            : Math.max(1, Math.ceil(el.scrollWidth / stepPx));
      if (maxScroll > 2) {
        bookRatio = Math.min(1, Math.max(0, scrolled / maxScroll));
        if (scrolled >= maxScroll - 16) {
          current = total;
        } else {
          current = Math.min(
            total,
            Math.max(
              1,
              (isPaginated
                ? Math.round(scrolled / stepPx)
                : Math.floor(scrolled / stepPx)) + 1
            )
          );
        }
      }
    } else if (isPaginated) {
      const pageW = Math.max(
        200,
        effectivePagedWidthPx ||
          Math.floor(el.getBoundingClientRect().width) ||
          el.clientWidth
      );
      const stride = pageW + PAGE_GAP;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      total = Math.max(1, Math.round((el.scrollWidth + PAGE_GAP) / stride));
      if (maxScroll > 2) {
        bookRatio = Math.min(1, Math.max(0, el.scrollLeft / maxScroll));
        current = Math.min(
          total,
          Math.max(1, Math.round(el.scrollLeft / stride) + 1)
        );
      }
    } else {
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      const stepPx = Math.max(220, Math.round(el.clientHeight * 0.88));
      total = Math.max(1, Math.ceil(el.scrollHeight / stepPx));
      if (maxScroll > 2) {
        bookRatio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
        current =
          el.scrollTop >= maxScroll - 16
            ? total
            : Math.min(total, Math.floor(el.scrollTop / stepPx) + 1);
      }
    }

    let chapterIndex = fallbackChapter;
    let ratio = bookRatio;

    if (article && curBook && curBook.chapters.length > 0) {
      const sections = Array.from(
        article.querySelectorAll<HTMLElement>('section[data-chapter-index]')
      );
      if (sections.length > 0) {
        const vpRect = el.getBoundingClientRect();
        const scrolledX = Math.abs(el.scrollLeft);

        if (isVertical) {
          const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
          if (maxScroll > 2 && scrolledX >= maxScroll - 8) {
            const lastIdx = sections.length - 1;
            chapterIndex = Number(
              sections[lastIdx].dataset.chapterIndex ?? lastIdx
            );
            ratio = 1;
          } else {
            const threshold =
              scrolledX + Math.min(96, Math.round(el.clientWidth * 0.25));
            let activeIdx = Number(sections[0].dataset.chapterIndex ?? 0);
            let activeStart = 0;
            let activeEnd = 1;
            for (let i = 0; i < sections.length; i++) {
              const sec = sections[i];
              const r = sec.getBoundingClientRect();
              const start = Math.max(0, vpRect.right - r.right + scrolledX);
              if (start <= threshold) {
                activeIdx = Number(sec.dataset.chapterIndex ?? i);
                activeStart = start;
                activeEnd = Math.max(start, vpRect.right - r.left + scrolledX);
              } else if (start > threshold + 64) {
                break;
              }
            }
            chapterIndex = activeIdx;
            const span = Math.max(1, activeEnd - activeStart);
            ratio = Math.min(
              1,
              Math.max(0, (scrolledX - activeStart) / span)
            );
          }
        } else if (isPaginated) {
          const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
          if (maxScroll > 2 && el.scrollLeft >= maxScroll - 8) {
            const lastIdx = sections.length - 1;
            chapterIndex = Number(
              sections[lastIdx].dataset.chapterIndex ?? lastIdx
            );
            ratio = 1;
          } else {
            const threshold =
              el.scrollLeft + Math.min(120, Math.round(el.clientWidth * 0.35));
            let activeIdx = Number(sections[0].dataset.chapterIndex ?? 0);
            let activeStart = 0;
            let activeEnd = 1;
            for (let i = 0; i < sections.length; i++) {
              const sec = sections[i];
              const r = sec.getBoundingClientRect();
              const start = Math.max(0, r.left - vpRect.left + el.scrollLeft);
              if (start <= threshold) {
                activeIdx = Number(sec.dataset.chapterIndex ?? i);
                activeStart = start;
                activeEnd = Math.max(start, r.right - vpRect.left + el.scrollLeft);
              } else if (start > threshold + 64) {
                break;
              }
            }
            chapterIndex = activeIdx;
            const span = Math.max(1, activeEnd - activeStart);
            ratio = Math.min(
              1,
              Math.max(0, (el.scrollLeft - activeStart) / span)
            );
          }
        } else {
          const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
          if (maxScroll > 2 && el.scrollTop >= maxScroll - 8) {
            const lastIdx = sections.length - 1;
            chapterIndex = Number(
              sections[lastIdx].dataset.chapterIndex ?? lastIdx
            );
            ratio = 1;
          } else {
            const threshold =
              el.scrollTop + Math.min(96, Math.round(el.clientHeight * 0.2));
            let activeIdx = Number(sections[0].dataset.chapterIndex ?? 0);
            let activeStart = 0;
            let activeEnd = 1;
            for (let i = 0; i < sections.length; i++) {
              const sec = sections[i];
              const r = sec.getBoundingClientRect();
              const start = Math.max(0, r.top - vpRect.top + el.scrollTop);
              if (start <= threshold) {
                activeIdx = Number(sec.dataset.chapterIndex ?? i);
                activeStart = start;
                activeEnd = Math.max(start, r.bottom - vpRect.top + el.scrollTop);
              } else if (start > threshold + 64) {
                break;
              }
            }
            chapterIndex = activeIdx;
            const span = Math.max(1, activeEnd - activeStart);
            ratio = Math.min(
              1,
              Math.max(0, (el.scrollTop - activeStart) / span)
            );
          }
        }
      }
    }

    if (curBook && curBook.chapters.length > 0 && curBook.totalChars > 0) {
      let charsBefore = 0;
      for (let i = 0; i < chapterIndex; i++) {
        charsBefore += curBook.chapters[i]?.charCount ?? 0;
      }
      const activeChChars = curBook.chapters[chapterIndex]?.charCount ?? 0;
      const exactRead = charsBefore + activeChChars * ratio;
      bookRatio = Math.min(1, Math.max(0, exactRead / curBook.totalChars));

      const win = chapterWindowRef.current;
      if (win.start > 0 || win.end < curBook.chapters.length - 1) {
        let mountedChars = 0;
        for (let i = win.start; i <= Math.min(curBook.chapters.length - 1, win.end); i++) {
          mountedChars += curBook.chapters[i]?.charCount ?? 0;
        }
        if (mountedChars > 0) {
          const estTotal = Math.max(
            total,
            Math.round((total * curBook.totalChars) / mountedChars)
          );
          const estCurrent = Math.min(
            estTotal,
            Math.max(1, Math.round(bookRatio * (estTotal - 1)) + 1)
          );
          total = estTotal;
          current = estCurrent;
        }
      }
    }

    return { ratio, bookRatio, chapterIndex, current, total };
  }, [effectivePagedWidthPx]);

  const scrollToChapterPosition = useCallback(
    (chapterIndex: number, chapterRatio = 0) => {
      const el = scrollContainerRef.current;
      const article = articleRef.current;
      const curBook = bookRef.current;
      if (!el || !curBook || curBook.chapters.length === 0) return;

      const safeIdx = Math.max(
        0,
        Math.min(curBook.chapters.length - 1, chapterIndex)
      );
      const ratio = Math.min(1, Math.max(0, chapterRatio || 0));
      const sec = article?.querySelector<HTMLElement>(
        `section[data-chapter-index="${safeIdx}"]`
      );

      const isVertical = prefsRef.current.writingMode === 'vertical';
      const isPaginated = prefsRef.current.readingMode === 'paginated';
      const hasMoreChaptersAfter = safeIdx < curBook.chapters.length - 1;

      if (!sec) {
        if (isVertical) {
          const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
          el.scrollLeft = ratio > 0 ? -(maxScroll * ratio) : 0;
        } else if (isPaginated) {
          const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
          el.scrollLeft = Math.round(maxScroll * ratio);
        } else {
          const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
          el.scrollTop = Math.round(maxScroll * ratio);
        }
        return;
      }

      const vpRect = el.getBoundingClientRect();
      const secRect = sec.getBoundingClientRect();

      if (isVertical) {
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const curScrolled = Math.abs(el.scrollLeft);
        const secStart = Math.max(
          0,
          vpRect.right - secRect.right + curScrolled
        );
        const secEnd = Math.max(
          secStart,
          vpRect.right - secRect.left + curScrolled
        );
        const span = Math.max(0, secEnd - secStart);
        if (isPaginated) {
          const clientW = Math.max(
            200,
            Math.floor(vpRect.width) || el.clientWidth
          );
          const stride = Math.max(200, Math.round(clientW * 0.92));
          const usableSpan =
            ratio >= 0.995 && hasMoreChaptersAfter
              ? Math.max(0, span - stride * 0.35)
              : span;
          const rawTarget = secStart + ratio * usableSpan;
          const pageIdx =
            ratio <= 0
              ? Math.floor((secStart + 4) / stride)
              : Math.round(rawTarget / stride);
          const targetScrolled = Math.min(
            maxScroll,
            Math.max(0, pageIdx * stride)
          );
          el.scrollLeft = targetScrolled > 0 ? -targetScrolled : 0;
        } else {
          const usableSpan =
            ratio >= 0.995 && hasMoreChaptersAfter
              ? Math.max(0, span - el.clientWidth * 0.45)
              : span;
          const targetScrolled = Math.min(
            maxScroll,
            Math.max(
              0,
              Math.round(
                ratio <= 0 ? secStart : secStart + ratio * usableSpan
              )
            )
          );
          el.scrollLeft = targetScrolled > 0 ? -targetScrolled : 0;
        }
        return;
      }

      if (isPaginated) {
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const secStart = Math.max(0, secRect.left - vpRect.left + el.scrollLeft);
        const secEnd = Math.max(
          secStart,
          secRect.right - vpRect.left + el.scrollLeft
        );
        const span = Math.max(0, secEnd - secStart);
        const pageW = Math.max(
          200,
          effectivePagedWidthPx || Math.floor(vpRect.width) || el.clientWidth
        );
        const stride = pageW + PAGE_GAP;
        const usableSpan =
          ratio >= 0.995 && hasMoreChaptersAfter
            ? Math.max(0, span - stride * 0.35)
            : span;
        const rawTarget = secStart + ratio * usableSpan;
        const pageIdx =
          ratio <= 0
            ? Math.floor((secStart + 4) / stride)
            : Math.round(rawTarget / stride);
        const targetLeft = Math.min(maxScroll, Math.max(0, pageIdx * stride));
        el.scrollLeft = targetLeft;
        return;
      }

      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      const secStart = Math.max(0, secRect.top - vpRect.top + el.scrollTop);
      const secEnd = Math.max(
        secStart,
        secRect.bottom - vpRect.top + el.scrollTop
      );
      const span = Math.max(0, secEnd - secStart);
      const usableSpan =
        ratio >= 0.995 && hasMoreChaptersAfter
          ? Math.max(0, span - el.clientHeight * 0.45)
          : span;
      const targetTop = Math.min(
        maxScroll,
        Math.max(
          0,
          Math.round(ratio <= 0 ? secStart : secStart + ratio * usableSpan)
        )
      );
      el.scrollTop = targetTop;
    },
    [effectivePagedWidthPx]
  );

  const syncProgressFromViewport = useCallback(
    (persistDb = true, updateLiveRefs = true) => {
      const curBook = bookRef.current;
      if (!curBook || loadingBookRef.current || prefsRef.current.readingMode === 'vn') {
        return;
      }
      const metrics = computeScrollMetrics();
      const maxChapIdx = Math.max(0, curBook.chapters.length - 1);
      const clampedChap = Math.max(0, Math.min(maxChapIdx, metrics.chapterIndex));
      const clampedRatio = Math.min(1, Math.max(0, metrics.ratio));

      const nextScrollPct = Math.round(clampedRatio * 100);
      const nextBookBarPct = Math.round(metrics.bookRatio * 100);
      setScrollPct((prev) => (prev === nextScrollPct ? prev : nextScrollPct));
      setBookBarPct((prev) => (prev === nextBookBarPct ? prev : nextBookBarPct));
      setPageInfo((prev) =>
        prev.current === metrics.current && prev.total === metrics.total
          ? prev
          : { current: metrics.current, total: metrics.total }
      );

      let chapterChanged = false;
      if (updateLiveRefs) {
        const prevLiveChap = liveChapterRef.current;
        const prevLiveRatio = liveScrollRatioRef.current;
        liveChapterRef.current = clampedChap;
        liveScrollRatioRef.current = clampedRatio;
        if (
          prevLiveChap !== clampedChap ||
          Math.abs(clampedRatio - prevLiveRatio) >= 0.0005
        ) {
          hasPendingProgressChangeRef.current = true;
        }
        recordLiveReadCharsDelta(curBook, clampedChap, clampedRatio);

        // Seamless forward chapter window expansion (appending at end never shifts scroll position!)
        const curWin = chapterWindowRef.current;
        if (clampedChap >= curWin.end && curWin.end < maxChapIdx) {
          const nextWin = {
            start: curWin.start,
            end: Math.min(maxChapIdx, clampedChap + 1),
          };
          chapterWindowRef.current = nextWin;
          setChapterWindow(nextWin);
        }

        if (prevLiveChap !== clampedChap) {
          chapterChanged = true;
          if (
            (prefsRef.current.textColorMode !== 'off' ||
              prefsRef.current.wordUnderline) &&
            scrollContainerRef.current &&
            articleRef.current
          ) {
            const el = scrollContainerRef.current;
            const sec = articleRef.current.querySelector<HTMLElement>(
              `section[data-chapter-index="${clampedChap}"]`
            );
            if (sec) {
              const vpRect = el.getBoundingClientRect();
              const secRect = sec.getBoundingClientRect();
              pendingTokenWindowAnchorRef.current = {
                chapterIndex: clampedChap,
                offset:
                  prefsRef.current.writingMode === 'vertical' ||
                  prefsRef.current.readingMode === 'paginated'
                    ? secRect.left - vpRect.left
                    : secRect.top - vpRect.top,
              };
            }
          }
          setBook((prev) =>
            prev && prev.storageKey === curBook.storageKey
              ? {
                  ...prev,
                  currentChapter: clampedChap,
                  scrollRatio: clampedRatio,
                }
              : prev
          );
        }
      }

      if (!persistDb) return;
      if (chapterChanged) {
        pendingIdbFlushRef.current = true;
      }
      if (progressTimerRef.current) {
        window.clearTimeout(progressTimerRef.current);
      }
      const snapKey = curBook.storageKey;
      const snapBook = curBook;
      const snapVnIdx = vnIndexRef.current;
      progressTimerRef.current = window.setTimeout(() => {
        progressTimerRef.current = null;
        if (loadingBookRef.current || hasSavedOnCloseRef.current) return;
        const latestBook = bookRef.current ?? snapBook;
        const mirrorOk = saveNovelProgressSync({
          storageKey: latestBook.storageKey,
          catalogItemId: latestBook.catalogItemId,
          title: latestBook.title,
          author: latestBook.author,
          fileName: latestBook.fileName,
          totalChars: latestBook.totalChars,
          chapterCount: latestBook.chapters.length,
          currentChapter: clampedChap,
          scrollRatio: clampedRatio,
          vnIndex: snapVnIdx,
          bookmarks: latestBook.bookmarks ?? [],
          startedAt: latestBook.startedAt,
          readDates: latestBook.readDates,
          isCompleted: latestBook.isCompleted,
          completedAt: latestBook.completedAt,
          completionOverridden: latestBook.completionOverridden,
          updatedAt: Date.now(),
        });
        hasPendingProgressChangeRef.current = false;
        // Avoid rewriting the entire multi-MB EPUB blob in IndexedDB on every tick;
        // localStorage mirror persists immediately (fallback immediately to IDB if mirror fails),
        // and IndexedDB flushes on every chapter change, every ~5s, on hide/reload, or on close.
        const shouldWriteIdb =
          !mirrorOk ||
          pendingIdbFlushRef.current ||
          Date.now() - lastIdbProgressWriteAtRef.current >= 5_000;
        if (shouldWriteIdb) {
          pendingIdbFlushRef.current = false;
          lastIdbProgressWriteAtRef.current = Date.now();
          void updateStoredNovelProgress(
            snapKey,
            clampedChap,
            clampedRatio,
            snapVnIdx
          );
        }
        scheduleCloudLibraryPush(userIdRef.current);
      }, 350);
    },
    [computeScrollMetrics, recordLiveReadCharsDelta]
  );

  // ── Tekstur halaman untuk efek gulung WebGL ──
  const pageTexKey = useCallback(
    (target: HTMLElement, ax: 'v' | 'h') => {
      const root = target.closest('[data-novel-reader="true"]') as HTMLElement | null;
      let sig = '';
      if (root) {
        const cs = getComputedStyle(root);
        sig = `${cs.backgroundColor}|${(cs.backgroundImage || '').slice(0, 160)}`;
      }
      // Teks & gaya ikut masuk kunci: kalau ganti bab / ganti font / tema /
      // furigana / ukuran huruf, cache halaman lama tidak boleh dipakai
      // (lembaran gulung jadi memperlihatkan halaman yang beda dari layar).
      const p = prefsRef.current;
      const art = articleRef.current;
      let artSig = '';
      if (art) {
        const acs = getComputedStyle(art);
        const txt = (art.textContent || '').slice(0, 48);
        artSig = `${art.childElementCount}:${txt.length}:${txt.slice(0, 12)}|${acs.color}|${acs.fontFamily}|${acs.fontSize}|${acs.writingMode}`;
      }
      const prefSig = [
        p.theme === 'auto' ? `auto:${globalDarkMode ? 'dark' : 'light'}` : p.theme,
        p.fontSize,
        p.fontWeight,
        p.fontFamily,
        p.lineHeight,
        p.letterSpacing,
        p.paragraphSpacing,
        p.furigana,
        p.hideKnownFurigana,
        p.cleanMode,
        p.indentParagraphs,
        p.wordUnderline,
        p.textColorMode,
        p.customTextColor,
        p.customBgColor,
        p.bgMode,
        p.bgOpacity,
        p.bgPanelOpacity,
        p.bgBlur,
        p.novelTexture,
      ].join(',');
      return [
        ax,
        Math.round(target.scrollLeft),
        `${Math.round(target.clientWidth)}x${Math.round(target.clientHeight)}`,
        // Total ukuran konten ikut jadi kunci: kalau layout reflow (font
        // selesai load, tinggi viewport berubah, bab baru masuk window),
        // scrollLeft bisa sama tapi halaman yang tampil sudah beda.
        `${Math.round(target.scrollWidth)}x${Math.round(target.scrollHeight)}`,
        contentZoom,
        sig,
        artSig,
        prefSig,
      ].join('|');
    },
    [contentZoom]
  );

  const buildSnapshotFor = useCallback(
    (target: HTMLElement, ax: 'v' | 'h'): HTMLElement | null => {
      const art = articleRef.current;
      if (!art) return null;
      const r = target.getBoundingClientRect();
      const pw = Math.max(
        200,
        (ax === 'h' ? effectivePagedWidthPx : 0) ||
          Math.floor(r.width) ||
          target.clientWidth
      );
      const stride =
        ax === 'h' ? pw + PAGE_GAP : Math.max(200, Math.round(pw * 0.92));
      return captureVisiblePageSnapshot(
        target,
        art,
        ax === 'v' ? 'vertical' : 'horizontal',
        pw,
        stride,
        contentZoom
      );
    },
    [contentZoom, effectivePagedWidthPx]
  );

  // Ambil tekstur halaman yang sedang tampil: pakai cache kalau ada, pakai
  // rasterisasi yang masih berjalan kalau kuncinya sama, atau mulai baru.
  // Dengan begitu precache dan giliran yang kebetulan barengan tidak
  // rasterisasi dua kali (penyebab patah-patah di HP).
  const acquirePageTexture = useCallback(
    (
      target: HTMLElement,
      ax: 'v' | 'h'
    ): {
      key: string;
      canvas: HTMLCanvasElement | null;
      promise: Promise<HTMLCanvasElement | null> | null;
    } => {
      const key = pageTexKey(target, ax);
      const cached = pageTexCacheRef.current;
      if (cached && cached.key === key) {
        return { key, canvas: cached.canvas, promise: null };
      }
      const pending = pageTexPendingRef.current;
      if (pending && pending.key === key) {
        return { key, canvas: null, promise: pending.promise };
      }
      const snapshot = buildSnapshotFor(target, ax);
      if (!snapshot) return { key, canvas: null, promise: null };
      // Ukuran raster = ukuran backing canvas WebGL (lihat startPageCurl):
      // round(vpRect * dpr). Dengan begitu frame datar p=0 memetakan tekstur
      // 1:1 ke piksel layar (tanpa resample bilinear yang bikin teks geser).
      // Catatan: layout snapshot selalu dirender di devicePixelRatio asli
      // (lihat rasterizeSnapshot); cap ini hanya untuk ukuran piksel tekstur.
      const vpRect = target.getBoundingClientRect();
      const dpr = Math.min(CURL_DPR_CAP, Math.max(1, window.devicePixelRatio || 1));
      const pixelSize = {
        width: Math.max(2, Math.round(vpRect.width * dpr)),
        height: Math.max(2, Math.round(vpRect.height * dpr)),
      };
      let promise: Promise<HTMLCanvasElement | null>;
      promise = rasterizeSnapshot(snapshot, pixelSize).then((canvas) => {
        // Hanya tulis cache kalau tidak ada permintaan lebih baru yang
        // menggantikannya (halaman sudah pindah lagi).
        if (pageTexPendingRef.current?.promise === promise) {
          pageTexPendingRef.current = null;
          if (canvas) pageTexCacheRef.current = { key, canvas };
        }
        return canvas;
      });
      pageTexPendingRef.current = { key, promise };
      return { key, canvas: null, promise };
    },
    [buildSnapshotFor, pageTexKey]
  );

  // Rasterisasi halaman yang sedang tampil sekarang, simpan jadi cache supaya
  // giliran berikutnya langsung jalan tanpa menunggu.
  const precachePageTexture = useCallback(async () => {
    try {
      const target = scrollContainerRef.current;
      if (!target || prefsRef.current.pageTurnEffect !== 'flip3d') return;
      if (prefsRef.current.readingMode !== 'paginated') return;
      // Jangan berebut main thread dengan animasi / giliran yang sedang jalan.
      if (paperCurlRef.current || paperBusyRef.current) return;
      // Jangan potret halaman saat webfont masih loading (font swap mengubah
      // patahan kolom → tekstur beda halaman dengan layar).
      if (document.fonts && document.fonts.status !== 'loaded') {
        try {
          await document.fonts.ready;
        } catch {
          // lanjut saja
        }
      }
      const ax: 'v' | 'h' =
        prefsRef.current.writingMode === 'vertical' ? 'v' : 'h';
      const req = acquirePageTexture(target, ax);
      if (req.promise) await req.promise;
    } catch {
      // biarkan; efek tetap jalan (rasterize saat giliran / fallback fade)
    }
  }, [acquirePageTexture]);

  // Prewarm begitu reader terbuka: giliran PERTAMA sudah pakai tekstur siap
  // (termasuk unduhan subset font Google pertama kali).
  useEffect(() => {
    if (prefs.pageTurnEffect !== 'flip3d') return;
    // Tunggu animasi buka modal + pemulihan posisi baca selesai (sekitar
    // 1 detik); kalau dipotret lebih awal, scrollLeft masih posisi sementara
    // sehingga cache berisi halaman yang salah dan giliran pertama jadi lambat.
    const timer = window.setTimeout(() => {
      void precachePageTexture();
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [prefs.pageTurnEffect, precachePageTexture, book]);

  const runPaperCurl = useCallback(
    (
      el: HTMLElement,
      targetSignedLeft: number,
      dir: 'next' | 'prev',
      axis: 'v' | 'h'
    ) => {
      // ── Efek halaman ala Fushi (View Transitions API) ──
      // Browser memotret halaman lama & baru sendiri, jadi tidak akan pernah
      // ada lembar kosong; hanya isi halaman yang bergerak, chrome reader diam.
      const turnEffect = prefsRef.current.pageTurnEffect;
      const startViewTransition = (
        document as Document & {
          startViewTransition?: (cb: () => void) => PaperViewTransition;
        }
      ).startViewTransition;
      if (
        turnEffect !== 'flip3d' &&
        typeof startViewTransition === 'function'
      ) {
        if (paperFallbackTimerRef.current) {
          window.clearTimeout(paperFallbackTimerRef.current);
          paperFallbackTimerRef.current = null;
        }
        for (const anim of paperAnimsRef.current) {
          try {
            anim.cancel();
          } catch {
            // ignore
          }
        }
        paperAnimsRef.current = [];

        // Arah gerak ikut arah baca (sama dengan pageTurnMoveDirection Fushi):
        // maju ke kiri untuk LTR (横書き), maju ke kanan untuk 縦書き (RTL).
        const rtl = axis === 'v';
        const forward = dir === 'next';
        const move: 'left' | 'right' = forward !== rtl ? 'left' : 'right';
        const sign = move === 'left' ? -1 : 1;
        // slide: dua-duanya bergeser; cover: halaman aktif menyingkir di ATAS
        // (maju) atau halaman baru menimpa (mundur); fade: redup bertemu.
        const plan =
          turnEffect === 'fade'
            ? { old: 'still', next: 'fade', top: '' }
            : turnEffect === 'slide'
              ? { old: 'move', next: 'move', top: '' }
              : forward
                ? { old: 'move', next: 'still', top: 'old' }
                : { old: 'still', next: 'move', top: 'new' };

        const root = document.documentElement;
        root.dataset.jpPt = turnEffect;
        root.dataset.jpPtOld = plan.old;
        root.dataset.jpPtNew = plan.next;
        if (plan.top) root.dataset.jpPtTop = plan.top;
        else delete root.dataset.jpPtTop;
        root.style.setProperty('--jp-pt-sign', String(sign));
        root.style.setProperty('--jp-pt-dur', '320ms');
        // Beri nama hanya viewport yang sedang dipakai (unik per transisi).
        if (paperVtElRef.current && paperVtElRef.current !== el) {
          paperVtElRef.current.style.removeProperty('view-transition-name');
        }
        el.style.setProperty('view-transition-name', 'jp-pt-page');
        paperVtElRef.current = el;

        let vt: PaperViewTransition | null = null;
        try {
          vt = startViewTransition(() => {
            suppressPagedScrollSyncRef.current = true;
            el.scrollTo({ left: targetSignedLeft, behavior: 'auto' });
          });
        } catch {
          vt = null;
        }

        const cleanup = () => {
          if (paperVtRef.current !== vt) return;
          paperVtRef.current = null;
          if (paperVtElRef.current) {
            paperVtElRef.current.style.removeProperty('view-transition-name');
            paperVtElRef.current = null;
          }
          clearPageTurnVtAttrs();
          suppressPagedScrollSyncRef.current = false;
          syncProgressFromViewport(true);
        };

        if (!vt) {
          // View Transitions tidak didukung: lompat langsung tanpa flash.
          if (paperVtElRef.current) {
            paperVtElRef.current.style.removeProperty('view-transition-name');
            paperVtElRef.current = null;
          }
          clearPageTurnVtAttrs();
          suppressPagedScrollSyncRef.current = false;
          el.scrollTo({ left: targetSignedLeft, behavior: 'auto' });
          syncProgressFromViewport(true);
          return;
        }

        paperVtRef.current = vt;
        vt.finished.then(cleanup, cleanup);
        // Jaga-jaga: kalau finished tidak pernah resolve, tetap dibersihkan.
        paperFallbackTimerRef.current = window.setTimeout(cleanup, 700);
        return;
      }

      // Efek Kertas 3D (atau browser tanpa View Transitions): pastikan tidak
      // ada transisi tertinggal yang bisa melepas suppress di tengah animasi.
      if (paperVtRef.current) {
        const activeVt = paperVtRef.current;
        paperVtRef.current = null;
        try {
          activeVt.skipTransition?.();
        } catch {
          // ignore
        }
        if (paperVtElRef.current) {
          paperVtElRef.current.style.removeProperty('view-transition-name');
          paperVtElRef.current = null;
        }
        clearPageTurnVtAttrs();
      }

      const stage = paperStageRef.current;
      const sheet = paperSheetRef.current;
      const front = paperFrontRef.current;
      const shade = paperShadeRef.current;
      if (
        !stage ||
        !sheet ||
        !front ||
        !shade ||
        typeof sheet.animate !== 'function'
      ) {
        suppressPagedScrollSyncRef.current = false;
        el.scrollTo({ left: targetSignedLeft, behavior: 'auto' });
        syncProgressFromViewport(true);
        return;
      }

      if (paperFallbackTimerRef.current) {
        window.clearTimeout(paperFallbackTimerRef.current);
        paperFallbackTimerRef.current = null;
      }
      for (const anim of paperAnimsRef.current) {
        try {
          anim.cancel();
        } catch {
          // ignore
        }
      }
      paperAnimsRef.current = [];

      // ── Efek Kertas 3D: gulung lembaran ala Fushi (WebGL) ──
      // Halaman lama dirender jadi tekstur; shader membengkokkannya di GPU.
      // Gulungan naik dari bawah ke atas dengan sumbu menyerong. Konten
      // halaman ikut belok mengikuti kurva — geometri asli, bukan ilusi
      // gradient.
      const vpRect = el.getBoundingClientRect();
      const rtl = axis === 'v';
      const forward = dir === 'next';
      const move: 'left' | 'right' = forward !== rtl ? 'left' : 'right';

      const token = ++curlTokenRef.current;
      paperCurlRef.current?.dispose();
      paperCurlRef.current = null;
      paperBusyRef.current = true;
      // Stage tetap tersembunyi selama tekstur belum siap: halaman lama
      // dibiarkan utuh (tidak ada lembar kosong / konten baru yang nongol
      // duluan) sampai kanvas gulungan benar-benar bisa digambar.
      stage.style.display = 'none';
      delete stage.dataset.flipHinge;
      delete stage.dataset.flipActive;
      delete stage.dataset.flipDir;
      delete stage.dataset.roll;
      stage.querySelector('.jp-curl-canvas')?.remove();
      front.style.visibility = '';
      sheet.style.visibility = '';
      front.replaceChildren();
      paperBackRef.current?.replaceChildren();

      // Tampilkan stage lalu sejajarkan lembar/kanvas dengan viewport halaman
      // (stage punya padding, jadi inset:0 akan meleset 12px).
      const placeStage = () => {
        delete stage.dataset.flipHinge;
        stage.dataset.flipDir = dir;
        stage.dataset.flipActive = `${axis}-${dir}`;
        stage.style.display = 'block';
        const stageRect = stage.getBoundingClientRect();
        const vx = vpRect.left - stageRect.left;
        const vy = vpRect.top - stageRect.top;
        const vpW = vpRect.width;
        const vpH = vpRect.height;
        sheet.style.left = `${vx}px`;
        sheet.style.top = `${vy}px`;
        sheet.style.width = `${vpW}px`;
        sheet.style.height = `${vpH}px`;
        sheet.style.right = 'auto';
        sheet.style.bottom = 'auto';
        return { vx, vy, vpW, vpH };
      };

      // Pindah halaman BARU dilakukan setelah kanvas gulungan benar-benar
      // sudah ter-paint menutupi halaman lama (lihat onReady di pageCurlGL):
      // kalau di-scroll duluan, frame pertama bisa memperlihatkan halaman
      // baru sebelum lembaran kertasnya muncul (kesan "halaman udah ganti
      // duluan").
      let scrollCommitted = false;
      const commitScroll = () => {
        if (scrollCommitted) return;
        scrollCommitted = true;
        suppressPagedScrollSyncRef.current = true;
        el.scrollTo({ left: targetSignedLeft, behavior: 'auto' });
      };

      let finished = false;
      const finishCurl = () => {
        if (finished) return;
        finished = true;
        if (token !== curlTokenRef.current) return;
        // Pastikan halaman tetap sampai tujuan walau rAF mati di tengah jalan.
        commitScroll();
        if (paperFallbackTimerRef.current) {
          window.clearTimeout(paperFallbackTimerRef.current);
          paperFallbackTimerRef.current = null;
        }
        paperCurlRef.current?.dispose();
        paperCurlRef.current = null;
        paperBusyRef.current = false;
        stage.style.display = 'none';
        delete stage.dataset.flipActive;
        delete stage.dataset.flipHinge;
        delete stage.dataset.flipDir;
        delete stage.dataset.roll;
        stage.querySelector('.jp-curl-canvas')?.remove();
        front.style.visibility = '';
        sheet.style.visibility = '';
        front.replaceChildren();
        paperBackRef.current?.replaceChildren();
        for (const anim of paperAnimsRef.current) {
          try {
            anim.cancel();
          } catch {
            // ignore
          }
        }
        paperAnimsRef.current = [];
        suppressPagedScrollSyncRef.current = false;
        syncProgressFromViewport(true);
        // Panaskan tekstur halaman berikutnya biar giliran berikutnya mulus,
        // tapi tunggu idle: rasterisasi (serialisasi SVG + decode image) berat
        // di HP dan kalau jalan persis setelah turn bikin swipe berikutnya
        // kerasa ngelag. Kalau keburu ada giliran baru, acquirePageTexture
        // memakai rasterisasi yang sama supaya tidak dobel kerja.
        const runPrecache = () => {
          if (!paperCurlRef.current && !paperBusyRef.current) {
            void precachePageTexture();
          }
        };
        const ric = (
          window as Window & {
            requestIdleCallback?: (
              cb: () => void,
              opts?: { timeout: number }
            ) => number;
          }
        ).requestIdleCallback;
        if (typeof ric === 'function') ric(runPrecache, { timeout: 400 });
        else window.setTimeout(runPrecache, 300);
      };

      const jumpToTarget = () => {
        commitScroll();
        finishCurl();
      };

      const startFadeFallback = (snapshot: HTMLElement | null) => {
        if (token !== curlTokenRef.current) return;
        if (stage.style.display !== 'block') placeStage();
        if (!snapshot) {
          jumpToTarget();
          return;
        }
        if (!front.firstElementChild) front.replaceChildren(snapshot);
        front.style.visibility = '';
        commitScroll();
        const anim = front.animate(
          [{ opacity: 1 }, { opacity: 0 }],
          { duration: 300, easing: 'ease-out', fill: 'forwards' }
        );
        paperAnimsRef.current = [anim];
        anim.onfinish = finishCurl;
        paperFallbackTimerRef.current = window.setTimeout(finishCurl, 900);
      };

      const beginCurl = (tex: HTMLCanvasElement, snapshot: HTMLElement | null) => {
        if (token !== curlTokenRef.current) return;
        const { vx, vy, vpW, vpH } = placeStage();
        const handle = startPageCurl({
          host: stage,
          left: vx,
          top: vy,
          width: vpW,
          height: vpH,
          texture: tex,
          flip: move === 'left' ? 1 : 0,
          durationMs: CURL_DURATION_MS,
          onReady: commitScroll,
          onDone: finishCurl,
        });
        if (!handle) {
          startFadeFallback(snapshot);
          return;
        }
        paperCurlRef.current = handle;
        // Sembunyikan SELURUH sheet (front/back/shade/sheen): tekstur sudah
        // menggambarkan halaman lama, dan bagian gulungan yang di-discard
        // harus tembus ke halaman baru yang hidup di bawah stage — bukan ke
        // surface gelap face-nya. (paperFrontRef menunjuk anak snapshot,
        // jadi yang disembunyikan memang sheet-nya.)
        sheet.style.visibility = 'hidden';
        front.replaceChildren();
        paperBackRef.current?.replaceChildren();

        // Pindah halaman ditunda ke onReady (setelah 2 frame kanvas
        // ter-paint). Jaga-jaga: kalau rAF tidak pernah jalan (tab background
        // / frame di-throttle), finishCurl tetap commit scroll + bersihkan
        // stage supaya tidak nyangkut.
        paperFallbackTimerRef.current = window.setTimeout(
          finishCurl,
          CURL_DURATION_MS + 900
        );
      };

      // Jalur cache-hit tetap sinkron (tanpa frame perantara); kalau tekstur
      // belum ada, halaman lama tetap tampil sampai rasterisasi selesai.
      const req = acquirePageTexture(el, axis);
      if (req.canvas) {
        beginCurl(req.canvas, null);
        return;
      }
      if (!req.promise) {
        jumpToTarget();
        return;
      }
      void (async () => {
        const timeout = new Promise<null>((resolve) =>
          window.setTimeout(() => resolve(null), 3000)
        );
        const tex = await Promise.race([req.promise as Promise<HTMLCanvasElement | null>, timeout]);
        if (token !== curlTokenRef.current) return; // sudah digantikan klik lain
        if (tex) {
          beginCurl(tex, null);
        } else {
          // Rasterisasi kelamaan: lompat langsung tanpa meninggalkan stage
          // kosong menggantung di atas halaman.
          jumpToTarget();
        }
      })();
    },
    [acquirePageTexture, precachePageTexture, syncProgressFromViewport]
  );

  const getCurrentLiveProgress = useCallback(
    (explicitRatio?: number, explicitVnIdx?: number) => {
      const curBook = bookRef.current;
      if (
        loadingBookRef.current ||
        !curBook ||
        curBook.chapters.length === 0
      ) {
        return null;
      }
      const maxChapIdx = Math.max(0, curBook.chapters.length - 1);
      const isVn = prefsRef.current.readingMode === 'vn';
      if (isVn) {
        const chapterIndex = Math.max(
          0,
          Math.min(maxChapIdx, liveChapterRef.current)
        );
        const vnIdx = Math.max(0, explicitVnIdx ?? vnIndexRef.current);
        const ratio =
          explicitRatio ??
          (chapterParaLenRef.current > 1
            ? Math.min(1, vnIdx / (chapterParaLenRef.current - 1))
            : liveScrollRatioRef.current);
        return {
          chapterIndex,
          ratio: Math.min(1, Math.max(0, ratio)),
          vnIndex: vnIdx,
        };
      }

      const el = scrollContainerRef.current;
      const domReady = Boolean(
        el &&
          !restoringScrollRef.current &&
          userInteractedSinceRestoreRef.current &&
          el.clientWidth > 0 &&
          el.clientHeight > 0 &&
          (el.scrollHeight > el.clientHeight + 2 ||
            el.scrollWidth > el.clientWidth + 2 ||
            curBook.chapters.length <= 1)
      );

      if (domReady && explicitRatio === undefined) {
        const metrics = computeScrollMetrics();
        const chapterIndex = Math.max(
          0,
          Math.min(maxChapIdx, metrics.chapterIndex)
        );
        const ratio = Math.min(1, Math.max(0, metrics.ratio));
        liveChapterRef.current = chapterIndex;
        liveScrollRatioRef.current = ratio;
        return {
          chapterIndex,
          ratio,
          vnIndex: vnIndexRef.current,
        };
      }

      return {
        chapterIndex: Math.max(0, Math.min(maxChapIdx, liveChapterRef.current)),
        ratio: Math.min(
          1,
          Math.max(0, explicitRatio ?? liveScrollRatioRef.current)
        ),
        vnIndex: Math.max(0, explicitVnIdx ?? vnIndexRef.current),
      };
    },
    [computeScrollMetrics]
  );
  getLiveProgressRef.current = getCurrentLiveProgress;

  const flushProgressSyncNow = useCallback(
    (
      explicitRatio?: number,
      explicitVnIdx?: number,
      opts?: { flushIdb?: boolean; pushCloudNow?: boolean; force?: boolean }
    ) => {
      const currentBook = bookRef.current;
      if (!currentBook) return;
      if (
        explicitRatio === undefined &&
        explicitVnIdx === undefined &&
        !opts?.force &&
        !hasPendingProgressChangeRef.current
      ) {
        return;
      }
      if (progressTimerRef.current) {
        window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
      const live = getCurrentLiveProgress(explicitRatio, explicitVnIdx);
      if (!live) return;

      liveChapterRef.current = live.chapterIndex;
      liveScrollRatioRef.current = live.ratio;
      vnIndexRef.current = live.vnIndex;

      const mirrorOk = saveNovelProgressSync({
        storageKey: currentBook.storageKey,
        catalogItemId: currentBook.catalogItemId,
        title: currentBook.title,
        author: currentBook.author,
        fileName: currentBook.fileName,
        totalChars: currentBook.totalChars,
        chapterCount: currentBook.chapters.length,
        currentChapter: live.chapterIndex,
        scrollRatio: live.ratio,
        vnIndex: live.vnIndex,
        bookmarks: currentBook.bookmarks ?? [],
        startedAt: currentBook.startedAt,
        readDates: currentBook.readDates,
        isCompleted: currentBook.isCompleted,
        completedAt: currentBook.completedAt,
        completionOverridden: currentBook.completionOverridden,
        updatedAt: Date.now(),
      });
      hasPendingProgressChangeRef.current = false;
      if (opts?.flushIdb || !mirrorOk || pendingIdbFlushRef.current) {
        pendingIdbFlushRef.current = false;
        lastIdbProgressWriteAtRef.current = Date.now();
        void updateStoredNovelProgress(
          currentBook.storageKey,
          live.chapterIndex,
          live.ratio,
          live.vnIndex
        );
      }
      if (opts?.pushCloudNow) {
        void pushCloudLibraryNow(userIdRef.current);
      } else {
        scheduleCloudLibraryPush(userIdRef.current);
      }
    },
    [getCurrentLiveProgress]
  );
  flushProgressSyncRef.current = (opts) => {
    flushProgressSyncNow(undefined, undefined, opts);
  };

  const persistCurrentProgress = useCallback(
    async (explicitRatio?: number, explicitVnIdx?: number) => {
      if (progressTimerRef.current) {
        window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
      const curBook = bookRef.current;
      if (!curBook) return null;
      const live = getCurrentLiveProgress(explicitRatio, explicitVnIdx);
      if (!live) return null;
      const hasMirrorEntry = Boolean(
        loadNovelProgressMirror()[curBook.storageKey]
      );
      if (
        explicitRatio === undefined &&
        explicitVnIdx === undefined &&
        !hasPendingProgressChangeRef.current &&
        hasMirrorEntry
      ) {
        return live;
      }

      flushProgressSyncNow(live.ratio, live.vnIndex, { force: true });
      pendingIdbFlushRef.current = false;
      lastIdbProgressWriteAtRef.current = Date.now();
      await updateStoredNovelProgress(
        curBook.storageKey,
        live.chapterIndex,
        live.ratio,
        live.vnIndex
      );

      setBook((prev) =>
        prev && prev.storageKey === curBook.storageKey
          ? {
              ...prev,
              currentChapter: live.chapterIndex,
              scrollRatio: live.ratio,
              vnIndex: live.vnIndex,
            }
          : prev
      );
      return live;
    },
    [getCurrentLiveProgress, flushProgressSyncNow]
  );

  const flushPendingPrefsAndZoom = useCallback((): boolean => {
    let flushedPrefs = false;
    if (persistPrefsTimerRef.current !== null) {
      window.clearTimeout(persistPrefsTimerRef.current);
      persistPrefsTimerRef.current = null;
      saveReaderPrefs(prefsRef.current);
      scheduleCloudLibraryPush(userIdRef.current);
      flushedPrefs = true;
    }
    if (persistZoomTimerRef.current !== null) {
      window.clearTimeout(persistZoomTimerRef.current);
      persistZoomTimerRef.current = null;
      try {
        localStorage.setItem(
          'philia_reader_zoom_v1',
          String(
            readerRootRef.current?.style.getPropertyValue('--reader-zoom') ||
              contentZoomRef.current
          )
        );
      } catch {
        // ignore
      }
    }
    return flushedPrefs;
  }, []);

  useEffect(() => {
    const onHideOrUnload = () => {
      const prefsDirty = flushPendingPrefsAndZoom();
      flushTrackerRef.current('final');
      if (!hasSavedOnCloseRef.current && !loadingBookRef.current) {
        const shouldPushCloud =
          prefsDirty ||
          hasPendingProgressChangeRef.current ||
          hasPendingCloudLibraryPush();
        flushProgressSyncRef.current({ flushIdb: true, pushCloudNow: false });
        if (shouldPushCloud) {
          pushCloudLibraryKeepalive(userIdRef.current);
        }
      } else if (prefsDirty || hasPendingCloudLibraryPush()) {
        pushCloudLibraryKeepalive(userIdRef.current);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        const prefsDirty = flushPendingPrefsAndZoom();
        flushTrackerRef.current('final');
        if (!hasSavedOnCloseRef.current && !loadingBookRef.current) {
          const shouldPushCloud =
            prefsDirty ||
            hasPendingProgressChangeRef.current ||
            hasPendingCloudLibraryPush();
          flushProgressSyncRef.current({
            flushIdb: true,
            pushCloudNow: shouldPushCloud,
          });
          if (shouldPushCloud && hasPendingCloudLibraryPush()) {
            void pushCloudLibraryNow(userIdRef.current);
          }
        }
      } else {
        lastActivityAtRef.current = Date.now();
        if (isUserIdleRef.current) {
          isUserIdleRef.current = false;
          notifyLiveStats();
        }
      }
    };
    window.addEventListener('pagehide', onHideOrUnload);
    window.addEventListener('beforeunload', onHideOrUnload);
    window.addEventListener('philia:flush-reader-progress', onHideOrUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      const prefsDirty = flushPendingPrefsAndZoom();
      flushTrackerRef.current('final');
      if (!hasSavedOnCloseRef.current && !loadingBookRef.current) {
        const shouldPushCloud =
          prefsDirty ||
          hasPendingProgressChangeRef.current ||
          hasPendingCloudLibraryPush();
        flushProgressSyncRef.current({ flushIdb: true, pushCloudNow: false });
        if (shouldPushCloud) {
          pushCloudLibraryKeepalive(userIdRef.current);
        }
      } else if (prefsDirty || hasPendingCloudLibraryPush()) {
        pushCloudLibraryKeepalive(userIdRef.current);
      }
      window.removeEventListener('pagehide', onHideOrUnload);
      window.removeEventListener('beforeunload', onHideOrUnload);
      window.removeEventListener('philia:flush-reader-progress', onHideOrUnload);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [notifyLiveStats, flushPendingPrefsAndZoom]);

  const handleCloseReader = useCallback(async () => {
    clearReaderPresence();
    flushTrackerRef.current('final');
    flushPendingPrefsAndZoom();
    if (progressTimerRef.current) {
      window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    await persistCurrentProgress();
    hasSavedOnCloseRef.current = true;
    void pushCloudLibraryNow(userIdRef.current);
    onBookLibraryChanged?.();
    window.dispatchEvent(new CustomEvent(LIBRARY_DATA_CHANGED_EVENT));
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore fullscreen exit error
      }
    }
    onClose();
  }, [
    flushPendingPrefsAndZoom,
    persistCurrentProgress,
    onBookLibraryChanged,
    onClose,
  ]);

  useEffect(() => {
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    const onFsChange = () => {
      const fsActive = Boolean(document.fullscreenElement);
      setIsFullscreen(fsActive);
      if (!fsActive) {
        setZenMode(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const isCurrentlyFsOrZen = Boolean(document.fullscreenElement) || zenMode;
    if (isCurrentlyFsOrZen) {
      setZenMode(false);
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // ignore
        }
      }
      return;
    }

    setShowSettings(false);
    setShowToc(false);
    setShowBacklog(false);
    setZenMode(true);
    try {
      await readerRootRef.current?.requestFullscreen?.();
    } catch {
      // Fallback gracefully to full-viewport 100dvh edge-to-edge Zen Mode (e.g. iOS Safari)
    }
  }, [zenMode]);

  const handleSwitchChapter = useCallback(
    (
      nextIdx: number,
      opts?: {
        jumpToEnd?: boolean;
        targetScrollRatio?: number;
        targetVnIndex?: number;
        natural?: boolean;
      }
    ) => {
      if (!book) return;
      const clamped = Math.max(0, Math.min(book.chapters.length - 1, nextIdx));
      const targetRatio = opts?.targetScrollRatio ?? (opts?.jumpToEnd ? 1 : 0);
      const nextChapterParagraphs = extractChapterParagraphs(
        book.chapters[clamped]?.html ?? ''
      );
      const targetVn =
        typeof opts?.targetVnIndex === 'number'
          ? Math.max(0, Math.min(nextChapterParagraphs.length - 1, opts.targetVnIndex))
          : opts?.jumpToEnd
            ? Math.max(0, nextChapterParagraphs.length - prefs.vnParagraphsPerStep)
            : 0;

      if (progressTimerRef.current) {
        window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }

      const isNonSequentialJump =
        !opts?.natural ||
        Boolean(opts?.jumpToEnd) ||
        typeof opts?.targetScrollRatio === 'number' ||
        typeof opts?.targetVnIndex === 'number' ||
        Math.abs(clamped - book.currentChapter) > 1;
      if (isNonSequentialJump) {
        suppressSpeedUntilRef.current = Date.now() + 1100;
        lastReadCharsSnapshotRef.current = null;
      }

      pendingJumpToEndRef.current = Boolean(opts?.jumpToEnd);
      pendingJumpTargetRef.current = {
        chapterIndex: clamped,
        chapterRatio: targetRatio,
      };
      liveChapterRef.current = clamped;
      liveScrollRatioRef.current = targetRatio;
      vnIndexRef.current = targetVn;
      userInteractedSinceRestoreRef.current = false;
      const nextWin = computeChapterWindow(
        book.chapters.length,
        book.totalChars,
        clamped
      );
      chapterWindowRef.current = nextWin;
      setChapterWindow(nextWin);
      setExplicitJumpToken((t) => t + 1);

      const updated: StoredNovelBook = {
        ...book,
        currentChapter: clamped,
        scrollRatio: targetRatio,
        vnIndex: targetVn,
        updatedAt: Date.now(),
      };
      bookRef.current = updated;
      setBook(updated);
      setVnIndex(targetVn);
      setScrollPct(Math.round(targetRatio * 100));
      setShowToc(false);
      setShowBacklog(false);
      setSelectedSentence('');
      hasPendingProgressChangeRef.current = false;
      pendingIdbFlushRef.current = false;
      lastIdbProgressWriteAtRef.current = Date.now();
      void saveStoredNovelBook(updated);
      scheduleCloudLibraryPush(userIdRef.current);
    },
    [book, prefs.vnParagraphsPerStep]
  );

  // Clamp vnIndex cleanly if chapter paragraphs change
  useEffect(() => {
    if (chapterParagraphs.length === 0) return;
    if (vnIndex >= chapterParagraphs.length) {
      setVnIndex(Math.max(0, chapterParagraphs.length - 1));
    }
  }, [chapterParagraphs.length, vnIndex]);

  // Synchronously reset scroll & initialize strict line-by-line/column-by-column reveal before paint
  useLayoutEffect(() => {
    if (
      loadingBook ||
      !book ||
      !activeChapter ||
      prefs.readingMode !== 'vn' ||
      chapterParagraphs.length === 0
    ) {
      vnRevealControllerRef.current?.cancelSilent();
      vnRevealControllerRef.current = null;
      return;
    }

    if (prefs.writingMode === 'vertical') {
      const vEl = vnVerticalViewportRef.current;
      if (vEl) vEl.scrollLeft = 0;
    } else if (vnCardScrollRef.current) {
      vnCardScrollRef.current.scrollTop = 0;
    }

    const article = articleRef.current;
    if (!article) return;

    if (prefs.textColorMode !== 'off' || prefs.wordUnderline) {
      syncVocabTokensInContainer(article, loadVocabStore());
    }

    // Bersihkan sisa segmen animasi apa pun sebelum memulai yang baru.
    article
      .querySelectorAll<HTMLSpanElement>('[data-vn-seg]')
      .forEach((span) => {
        span.style.transition = 'none';
        span.style.opacity = '1';
        const parent = span.parentNode;
        if (!parent) return;
        while (span.firstChild) parent.insertBefore(span.firstChild, span);
        parent.removeChild(span);
      });

    const targets = Array.from(
      article.querySelectorAll<HTMLElement>('[data-vn-reveal="true"]')
    );
    if (targets.length === 0) return;

    const revealKey = `${book.storageKey}|${book.currentChapter}|${vnIndex}|${prefs.writingMode}|${prefs.vnDisplayStyle}|${prefs.vnAnimation}|${prefs.vnParagraphsPerStep}|${animPreviewTick}`;
    const skipInstant = vnSkipInstantRef.current;
    vnSkipInstantRef.current = false;

    // Kalau ini render ulang untuk paragraf & tata letak yang sama,
    // jangan animasi ulang. Pindah slide atau ganti mode selalu dianimasikan.
    if (skipInstant || vnLastRevealKeyRef.current === revealKey) {
      return;
    }
    vnLastRevealKeyRef.current = revealKey;

    const controller = startLineByLineReveal(targets, {
      style: prefs.vnAnimation,
      writingMode: prefs.writingMode,
      durationPerLineMs: prefsRef.current.vnAnimationDurationMs,
      onComplete: () => {
        // key sudah ditandai saat mulai
      },
    });
    vnRevealControllerRef.current = controller;

    return () => {
      const stillAttached = targets.some((el) => el.isConnected);
      if (stillAttached) {
        controller.cancel();
      } else {
        controller.cancelSilent();
      }
      if (vnRevealControllerRef.current === controller) {
        vnRevealControllerRef.current = null;
      }
    };
  }, [
    loadingBook,
    book?.storageKey,
    book?.currentChapter,
    Boolean(activeChapter),
    prefs.readingMode,
    prefs.vnDisplayStyle,
    prefs.writingMode,
    prefs.vnAnimation,
    prefs.vnParagraphsPerStep,
    prefs.textColorMode,
    prefs.wordUnderline,
    vnIndex,
    chapterParagraphs.length,
    animPreviewTick,
  ]);

  // Live line-by-line preview in Settings -> VN & Animasi tab
  useLayoutEffect(() => {
    if (!showSettings || settingsTab !== 'vn') {
      vnPreviewControllerRef.current?.cancel();
      vnPreviewControllerRef.current = null;
      return;
    }

    const previewEl = vnPreviewContainerRef.current;
    if (!previewEl) return;

    const controller = startLineByLineReveal([previewEl], {
      style: prefs.vnAnimation,
      writingMode: 'horizontal',
      durationPerLineMs: prefsRef.current.vnAnimationDurationMs,
    });
    vnPreviewControllerRef.current = controller;

    return () => {
      controller.cancel();
      if (vnPreviewControllerRef.current === controller) {
        vnPreviewControllerRef.current = null;
      }
    };
  }, [
    showSettings,
    settingsTab,
    prefs.vnAnimation,
    animPreviewTick,
  ]);

  // Guard passive scroll sync across layout transitions before scroll restore completes
  useLayoutEffect(() => {
    if (loadingBook || !book || prefs.readingMode === 'vn') {
      restoringScrollRef.current = false;
      return;
    }
    restoringScrollRef.current = true;
  }, [
    loadingBook,
    book?.storageKey,
    explicitJumpToken,
    prefs.writingMode,
    prefs.readingMode,
    prefs.fontSize,
    prefs.fontWeight,
    prefs.lineHeight,
    prefs.letterSpacing,
    prefs.maxWidth,
    prefs.customMaxWidthPx,
    prefs.paragraphSpacing,
    prefs.cleanMode,
    prefs.indentParagraphs,
    effectivePagedWidthPx,
  ]);

  // Restore scroll position cleanly on explicit navigation or layout reflow (never on passive scroll)
  useEffect(() => {
    if (loadingBook || !book || prefs.readingMode === 'vn') return;
    if (prefs.readingMode === 'paginated' && effectivePagedWidthPx <= 0) return;
    const el = scrollContainerRef.current;
    if (!el) return;

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let raf3 = 0;
    const restoreStartedAt = Date.now();
    let restoredLeft = 0;
    let restoredTop = 0;

    const applyRestore = (isFontReanchor: boolean) => {
      if (cancelled) return;
      if (isFontReanchor) {
        if (
          userInteractedSinceRestoreRef.current ||
          Date.now() - restoreStartedAt > 4500
        ) {
          return;
        }
        // Never yank if the user already scrolled away from initial restored position
        if (
          Math.abs(el.scrollLeft - restoredLeft) > 8 ||
          Math.abs(el.scrollTop - restoredTop) > 8
        ) {
          return;
        }
      }
      const jumpTarget = isFontReanchor ? null : pendingJumpTargetRef.current;
      if (!isFontReanchor) {
        pendingJumpTargetRef.current = null;
      }
      const maxChap = Math.max(0, (bookRef.current?.chapters.length ?? 1) - 1);
      const targetChapter = Math.max(
        0,
        Math.min(maxChap, jumpTarget?.chapterIndex ?? liveChapterRef.current)
      );
      const targetRatio = Math.min(
        1,
        Math.max(
          0,
          jumpTarget?.chapterRatio ??
            (!isFontReanchor && pendingJumpToEndRef.current
              ? 1
              : liveScrollRatioRef.current)
        )
      );
      if (!isFontReanchor) {
        pendingJumpToEndRef.current = false;
        liveChapterRef.current = targetChapter;
        liveScrollRatioRef.current = targetRatio;
      }

      lastProgrammaticScrollAtRef.current = Date.now();
      scrollToChapterPosition(targetChapter, targetRatio);
      restoredLeft = el.scrollLeft;
      restoredTop = el.scrollTop;
      lastRestoredPosRef.current = { left: restoredLeft, top: restoredTop };
      const m = computeScrollMetrics();
      setScrollPct(Math.round(targetRatio * 100));
      setBookBarPct(Math.round(m.bookRatio * 100));
      setPageInfo((prev) =>
        prev.current === m.current && prev.total === m.total
          ? prev
          : { current: m.current, total: m.total }
      );
    };

    const typoSig = `${prefs.fontSize}|${prefs.fontWeight}|${prefs.lineHeight}|${prefs.letterSpacing}|${prefs.paragraphSpacing}`;
    const isTypographyOnlyChange =
      lastTypographySigRef.current !== '' &&
      lastTypographySigRef.current !== typoSig &&
      !pendingJumpTargetRef.current;
    lastTypographySigRef.current = typoSig;

    let debounceTimer: number | null = null;
    const scheduleRestore = () => {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          applyRestore(false);
          userInteractedSinceRestoreRef.current = false;
          raf3 = window.requestAnimationFrame(() => {
            if (!cancelled) {
              restoringScrollRef.current = false;
            }
          });
        });
      });
    };

    if (isTypographyOnlyChange) {
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (!cancelled) scheduleRestore();
      }, 90);
    } else {
      scheduleRestore();
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (cancelled || userInteractedSinceRestoreRef.current) return;
        window.requestAnimationFrame(() => {
          applyRestore(true);
        });
      });
    }

    const articleEl = articleRef.current;
    let imgReanchorRaf = 0;
    const onArticleMediaLoad = (ev: Event) => {
      if (cancelled || userInteractedSinceRestoreRef.current) return;
      if (!(ev.target instanceof HTMLImageElement)) return;
      if (Date.now() - restoreStartedAt > 4500) return;
      if (imgReanchorRaf) return;
      imgReanchorRaf = window.requestAnimationFrame(() => {
        imgReanchorRaf = 0;
        applyRestore(true);
      });
    };
    articleEl?.addEventListener('load', onArticleMediaLoad, true);

    return () => {
      cancelled = true;
      articleEl?.removeEventListener('load', onArticleMediaLoad, true);
      if (imgReanchorRaf) window.cancelAnimationFrame(imgReanchorRaf);
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (raf3) window.cancelAnimationFrame(raf3);
    };
  }, [
    loadingBook,
    book?.storageKey,
    explicitJumpToken,
    prefs.writingMode,
    prefs.readingMode,
    prefs.fontSize,
    prefs.fontWeight,
    prefs.lineHeight,
    prefs.letterSpacing,
    prefs.maxWidth,
    prefs.customMaxWidthPx,
    prefs.paragraphSpacing,
    prefs.cleanMode,
    prefs.indentParagraphs,
    effectivePagedWidthPx,
    scrollToChapterPosition,
    computeScrollMetrics,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep page counter updated when viewport resizes
  useEffect(() => {
    const onResize = () => {
      if (!bookRef.current || prefsRef.current.readingMode === 'vn') return;
      const m = computeScrollMetrics();
      setPageInfo((prev) =>
        prev.current === m.current && prev.total === m.total
          ? prev
          : { current: m.current, total: m.total }
      );
      setBookBarPct(Math.round(m.bookRatio * 100));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [computeScrollMetrics]);

  const markCurrentBookCompleted = useCallback(
    async (completed: boolean, silentIfAlready = false) => {
      const curBook = bookRef.current;
      if (!curBook) return;
      const already = isNovelBookCompleted(curBook);
      if (silentIfAlready && completed && already) {
        toast('Buku ini sudah selesai / Tamat ✓');
        return;
      }
      const updated = await setStoredNovelCompleted(
        curBook.storageKey,
        completed
      );
      if (updated) {
        setBook((prev) =>
          prev && prev.storageKey === updated.storageKey
            ? {
                ...prev,
                isCompleted: updated.isCompleted,
                completedAt: updated.completedAt,
                completionOverridden: updated.completionOverridden,
              }
            : prev
        );
      }
      const updatedList = await listStoredNovelBooks();
      setSavedBooks(updatedList);
      onBookLibraryChanged?.();
      scheduleCloudLibraryPush(userIdRef.current);
      window.dispatchEvent(new CustomEvent(LIBRARY_DATA_CHANGED_EVENT));
      toast.success(
        completed
          ? 'Selamat! Buku selesai dibaca & ditandai Tamat ✓'
          : 'Status Tamat dibatalkan.'
      );
    },
    [onBookLibraryChanged]
  );

  const handleStepForward = useCallback(() => {
    if (!book) return;
    userInteractedSinceRestoreRef.current = true;

    if (prefs.readingMode === 'vn') {
      vnRevealControllerRef.current?.cancelSilent();
      vnRevealControllerRef.current = null;
      resetVnWheelGuards();
      const nextVn = vnIndex + prefs.vnParagraphsPerStep;
      if (nextVn >= chapterParagraphs.length) {
        if (book.currentChapter < book.chapters.length - 1) {
          handleSwitchChapter(book.currentChapter + 1, { natural: true });
          toast.success(`Masuk Bab ${book.currentChapter + 2}`);
        } else {
          void markCurrentBookCompleted(true, true);
        }
        return;
      }
      vnSkipInstantRef.current = false;
      vnIndexRef.current = nextVn;
      setVnIndex(nextVn);
      setSelectedSentence('');
      const ratio =
        chapterParagraphs.length > 1
          ? Math.min(1, nextVn / (chapterParagraphs.length - 1))
          : 0;
      liveChapterRef.current = book.currentChapter;
      liveScrollRatioRef.current = ratio;
      setScrollPct(Math.round(ratio * 100));
      hasPendingProgressChangeRef.current = true;
      flushProgressSyncNow(ratio, nextVn);
      if (progressTimerRef.current) window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = window.setTimeout(() => {
        progressTimerRef.current = null;
        lastIdbProgressWriteAtRef.current = Date.now();
        void updateStoredNovelProgress(
          book.storageKey,
          book.currentChapter,
          ratio,
          nextVn
        );
      }, 250);
      return;
    }

    const el = scrollContainerRef.current;
    if (!el) return;

    if (prefs.readingMode === 'paginated') {
      if (prefs.writingMode === 'vertical') {
        const clientW = Math.max(
          200,
          Math.floor(el.getBoundingClientRect().width) || el.clientWidth
        );
        const stride = Math.max(200, Math.round(clientW * 0.92));
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const scrolled = Math.abs(el.scrollLeft);
        if (scrolled >= maxScroll - 4) {
          if (chapterWindowRef.current.end < book.chapters.length - 1) {
            handleSwitchChapter(chapterWindowRef.current.end + 1, {
              natural: true,
            });
            return;
          }
          void markCurrentBookCompleted(true, true);
          return;
        }
        const nextScrolled = Math.min(maxScroll, scrolled + stride);
        runPaperCurl(
          el,
          nextScrolled > 0 ? -nextScrolled : 0,
          'next',
          'v'
        );
        return;
      }

      const pageW = Math.max(
        200,
        effectivePagedWidthPx ||
          Math.floor(el.getBoundingClientRect().width) ||
          el.clientWidth
      );
      const stride = pageW + PAGE_GAP;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      if (el.scrollLeft >= maxScroll - 4) {
        if (chapterWindowRef.current.end < book.chapters.length - 1) {
          handleSwitchChapter(chapterWindowRef.current.end + 1, {
            natural: true,
          });
          return;
        }
        void markCurrentBookCompleted(true, true);
        return;
      }
      const curIdx = Math.round(el.scrollLeft / stride);
      const targetLeft = Math.min(maxScroll, (curIdx + 1) * stride);
      runPaperCurl(el, targetLeft, 'next', 'h');
      return;
    }

    if (prefs.writingMode === 'vertical') {
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const scrolled = Math.abs(el.scrollLeft);
      if (scrolled >= maxScroll - 18) {
        if (chapterWindowRef.current.end < book.chapters.length - 1) {
          handleSwitchChapter(chapterWindowRef.current.end + 1, {
            natural: true,
          });
          return;
        }
        void markCurrentBookCompleted(true, true);
        return;
      }
      const step = Math.max(220, Math.round(el.clientWidth * 0.88));
      el.scrollBy({ left: -step, behavior: 'smooth' });
      return;
    }

    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    if (el.scrollTop >= maxScroll - 18) {
      if (chapterWindowRef.current.end < book.chapters.length - 1) {
        handleSwitchChapter(chapterWindowRef.current.end + 1, {
          natural: true,
        });
        return;
      }
      void markCurrentBookCompleted(true, true);
      return;
    }
    const step = Math.max(220, Math.round(el.clientHeight * 0.88));
    el.scrollBy({ top: step, behavior: 'smooth' });
  }, [
    book,
    prefs.readingMode,
    prefs.vnParagraphsPerStep,
    prefs.writingMode,
    pagedWidthPx,
    vnIndex,
    chapterParagraphs.length,
    flushProgressSyncNow,
    handleSwitchChapter,
    markCurrentBookCompleted,
    resetVnWheelGuards,
    runPaperCurl,
  ]);

  const handleStepBackward = useCallback(() => {
    if (!book) return;
    userInteractedSinceRestoreRef.current = true;

    if (prefs.readingMode === 'vn') {
      vnRevealControllerRef.current?.cancelSilent();
      vnRevealControllerRef.current = null;
      resetVnWheelGuards();
      if (vnIndex <= 0) {
        if (book.currentChapter > 0) {
          handleSwitchChapter(book.currentChapter - 1, { jumpToEnd: true });
        } else {
          toast('Ini paragraf pertama bab awal.');
        }
        return;
      }
      const prevVn = Math.max(0, vnIndex - prefs.vnParagraphsPerStep);
      vnSkipInstantRef.current = false;
      vnIndexRef.current = prevVn;
      setVnIndex(prevVn);
      setSelectedSentence('');
      const ratio =
        chapterParagraphs.length > 1
          ? Math.min(1, prevVn / (chapterParagraphs.length - 1))
          : 0;
      liveChapterRef.current = book.currentChapter;
      liveScrollRatioRef.current = ratio;
      setScrollPct(Math.round(ratio * 100));
      hasPendingProgressChangeRef.current = true;
      flushProgressSyncNow(ratio, prevVn);
      if (progressTimerRef.current) window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = window.setTimeout(() => {
        progressTimerRef.current = null;
        lastIdbProgressWriteAtRef.current = Date.now();
        void updateStoredNovelProgress(
          book.storageKey,
          book.currentChapter,
          ratio,
          prevVn
        );
      }, 250);
      return;
    }

    const el = scrollContainerRef.current;
    if (!el) return;

    if (prefs.readingMode === 'paginated') {
      if (prefs.writingMode === 'vertical') {
        const clientW = Math.max(
          200,
          Math.floor(el.getBoundingClientRect().width) || el.clientWidth
        );
        const stride = Math.max(200, Math.round(clientW * 0.92));
        const scrolled = Math.abs(el.scrollLeft);
        if (scrolled <= 4) {
          if (chapterWindowRef.current.start > 0) {
            handleSwitchChapter(chapterWindowRef.current.start - 1, {
              jumpToEnd: true,
            });
            return;
          }
          toast('Ini halaman pertama buku ini.');
          return;
        }
        const prevScrolled = Math.max(0, scrolled - stride);
        runPaperCurl(
          el,
          prevScrolled > 0 ? -prevScrolled : 0,
          'prev',
          'v'
        );
        return;
      }

      const pageW = Math.max(
        200,
        effectivePagedWidthPx ||
          Math.floor(el.getBoundingClientRect().width) ||
          el.clientWidth
      );
      const stride = pageW + PAGE_GAP;
      if (el.scrollLeft <= 4) {
        if (chapterWindowRef.current.start > 0) {
          handleSwitchChapter(chapterWindowRef.current.start - 1, {
            jumpToEnd: true,
          });
          return;
        }
        toast('Ini halaman pertama buku ini.');
        return;
      }
      const curIdx = Math.round(el.scrollLeft / stride);
      const targetLeft = Math.max(0, (curIdx - 1) * stride);
      runPaperCurl(el, targetLeft, 'prev', 'h');
      return;
    }

    if (prefs.writingMode === 'vertical') {
      const scrolled = Math.abs(el.scrollLeft);
      if (scrolled <= 18) {
        if (chapterWindowRef.current.start > 0) {
          handleSwitchChapter(chapterWindowRef.current.start - 1, {
            jumpToEnd: true,
          });
          return;
        }
        toast('Ini bagian awal buku ini.');
        return;
      }
      const step = Math.max(220, Math.round(el.clientWidth * 0.88));
      el.scrollBy({ left: step, behavior: 'smooth' });
      return;
    }

    if (el.scrollTop <= 18) {
      if (chapterWindowRef.current.start > 0) {
        handleSwitchChapter(chapterWindowRef.current.start - 1, {
          jumpToEnd: true,
        });
        return;
      }
      toast('Ini bagian awal buku ini.');
      return;
    }
    const step = Math.max(220, Math.round(el.clientHeight * 0.88));
    el.scrollBy({ top: -step, behavior: 'smooth' });
  }, [
    book,
    prefs.readingMode,
    prefs.vnParagraphsPerStep,
    prefs.writingMode,
    pagedWidthPx,
    vnIndex,
    chapterParagraphs.length,
    flushProgressSyncNow,
    handleSwitchChapter,
    markCurrentBookCompleted,
    resetVnWheelGuards,
    runPaperCurl,
  ]);

  const handleAddBookmark = useCallback(async () => {
    if (!book || !activeChapter) return;
    const isVn = prefs.readingMode === 'vn';
    const live = getCurrentLiveProgress();
    const bmChapterIdx = live?.chapterIndex ?? book.currentChapter;
    const bmRatio = live?.ratio ?? book.scrollRatio ?? 0;
    const bmChapter = book.chapters[bmChapterIdx] ?? activeChapter;
    const bmParagraphs =
      bmChapterIdx === book.currentChapter
        ? chapterParagraphs
        : extractChapterParagraphs(bmChapter.html);
    const excerpt = isVn
      ? bmParagraphs[vnIndex]?.text || bmChapter.title
      : bmParagraphs[
          Math.min(
            Math.max(0, bmParagraphs.length - 1),
            Math.floor(bmRatio * Math.max(1, bmParagraphs.length - 1))
          )
        ]?.text || bmChapter.title;

    const bookmark: NovelBookmark = {
      id: `bm-${Date.now()}`,
      chapterIndex: bmChapterIdx,
      chapterTitle: bmChapter.title,
      scrollRatio: isVn
        ? bmParagraphs.length > 1
          ? vnIndex / (bmParagraphs.length - 1)
          : 0
        : bmRatio,
      vnIndex: isVn ? vnIndex : undefined,
      excerpt: excerpt.slice(0, 75),
      createdAt: Date.now(),
    };
    const nextBookmarks = await addStoredNovelBookmark(book.storageKey, bookmark);
    setBook((prev) => (prev ? { ...prev, bookmarks: nextBookmarks } : prev));
    scheduleCloudLibraryPush(userIdRef.current);
    window.dispatchEvent(new CustomEvent(LIBRARY_DATA_CHANGED_EVENT));
    toast.success(`Bookmark disimpan · Bab ${bmChapterIdx + 1}`);
  }, [
    book,
    activeChapter,
    getCurrentLiveProgress,
    prefs.readingMode,
    chapterParagraphs,
    vnIndex,
  ]);

  const handleSavePositionNow = useCallback(async () => {
    const currentBook = bookRef.current;
    if (!currentBook) return;

    if (progressTimerRef.current) {
      window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }

    const saved = await persistCurrentProgress();
    if (!saved) return;

    const cloudRes = await pushCloudLibraryNow(userIdRef.current);
    const updatedList = await listStoredNovelBooks();
    setSavedBooks(updatedList);
    onBookLibraryChanged?.();
    window.dispatchEvent(new CustomEvent(LIBRARY_DATA_CHANGED_EVENT));

    const pct = Math.min(100, Math.max(0, Math.round(saved.ratio * 100)));
    toast.success(
      `Posisi tersimpan: Bab ${saved.chapterIndex + 1}/${currentBook.chapters.length} (${pct}%)${
        cloudRes === 'synced' ? ' • Cloud' : ''
      }`
    );
  }, [persistCurrentProgress, onBookLibraryChanged]);

  const handleDeleteBookmark = async (bookmarkId: string) => {
    if (!book) return;
    const nextBookmarks = await deleteStoredNovelBookmark(
      book.storageKey,
      bookmarkId
    );
    setBook((prev) => (prev ? { ...prev, bookmarks: nextBookmarks } : prev));
    scheduleCloudLibraryPush(userIdRef.current);
    toast.success('Bookmark dihapus.');
  };

  const handleSpeakSelectedSentence = useCallback(() => {
    const clean = selectedSentence.trim();
    if (!clean) return;
    setAudioDockMounted(true);
    setOneShotSpeakRequest({ id: Date.now(), text: clean });
  }, [selectedSentence]);

  const captureCurrentSelectionRange = useCallback((): Range | null => {
    try {
      const sel = window.getSelection();
      const article = articleRef.current;
      if (
        !sel ||
        sel.isCollapsed ||
        sel.rangeCount === 0 ||
        !article ||
        !sel.anchorNode ||
        !article.contains(sel.anchorNode)
      ) {
        return null;
      }
      const range = sel.getRangeAt(0).cloneRange();
      return article.contains(range.endContainer) ? range : null;
    } catch {
      return null;
    }
  }, []);

  const handleExplainSelectedSentence = useCallback(() => {
    const clean = selectedSentence.trim();
    if (!clean) return;
    if (selectionClearTimerRef.current !== null) {
      window.clearTimeout(selectionClearTimerRef.current);
      selectionClearTimerRef.current = null;
    }
    aiTargetRangeRef.current = captureCurrentSelectionRange();
    setAiTutorTarget({
      sentence: clean,
      contextParagraph: selectedContextParagraph,
      token: Date.now(),
    });
    setSelectedSentence('');
    setSelectedContextParagraph('');
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore selection clear errors
    }
  }, [selectedSentence, selectedContextParagraph, captureCurrentSelectionRange]);

  // Tandai kalimat/kata yang sedang dijelaskan Tanya AI dengan garis bawah (CSS Custom Highlight API, tanpa mutasi DOM)
  useEffect(() => {
    const cssApi = (
      typeof CSS !== 'undefined'
        ? (CSS as unknown as {
            highlights?: {
              set: (name: string, h: unknown) => void;
              delete: (name: string) => void;
            };
          })
        : null
    )?.highlights;
    const HighlightCtor = (
      typeof window !== 'undefined'
        ? (window as unknown as {
            Highlight?: new (...ranges: Range[]) => unknown;
          })
        : null
    )?.Highlight;
    const HIGHLIGHT_NAME = 'philia-ai-target';

    if (!cssApi || !HighlightCtor) return;

    const clearHighlight = () => {
      try {
        cssApi.delete(HIGHLIGHT_NAME);
      } catch {
        // ignore
      }
    };

    if (loadingBook || !aiTutorTarget || !aiTutorTarget.sentence.trim()) {
      aiTargetRangeRef.current = null;
      clearHighlight();
      return clearHighlight;
    }

    const article = articleRef.current;
    if (!article) {
      clearHighlight();
      return clearHighlight;
    }

    const findTextRangeInScope = (
      scope: HTMLElement,
      rawTarget: string
    ): Range | null => {
      const needle = rawTarget.replace(/\s+/g, '').trim();
      if (!needle) return null;
      const nodes: Array<{ node: Text; start: number; end: number }> = [];
      let hay = '';
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          let p = n.parentElement;
          while (p && p !== scope) {
            const tag = p.tagName;
            if (tag === 'RT' || tag === 'RP' || tag === 'SCRIPT' || tag === 'STYLE') {
              return NodeFilter.FILTER_REJECT;
            }
            p = p.parentElement;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      let cur: Node | null;
      while ((cur = walker.nextNode())) {
        const textNode = cur as Text;
        const val = textNode.data;
        if (!val) continue;
        // Petakan hanya karakter non-whitespace agar cocok meski ada spasi/baris baru di EPUB
        for (let i = 0; i < val.length; i += 1) {
          if (/\s/.test(val[i])) continue;
          hay += val[i];
          const last = nodes[nodes.length - 1];
          if (last && last.node === textNode && last.end === i) {
            last.end = i + 1;
          } else {
            nodes.push({ node: textNode, start: i, end: i + 1 });
          }
        }
      }
      const matchStart = hay.indexOf(needle);
      if (matchStart < 0) return null;
      const matchEnd = matchStart + needle.length - 1;

      // Resolve matchStart & matchEnd back to (Text node, UTF-16 offset)
      let pos = 0;
      let startNode: Text | null = null;
      let startOffset = 0;
      let endNode: Text | null = null;
      let endOffset = 0;
      for (const seg of nodes) {
        const len = seg.end - seg.start;
        if (!startNode && matchStart < pos + len) {
          startNode = seg.node;
          startOffset = seg.start + (matchStart - pos);
        }
        if (matchEnd < pos + len) {
          endNode = seg.node;
          endOffset = seg.start + (matchEnd - pos) + 1;
          break;
        }
        pos += len;
      }
      if (!startNode || !endNode) return null;
      const range = document.createRange();
      range.setStart(startNode, startOffset);
      range.setEnd(endNode, endOffset);
      return range;
    };

    let range = aiTargetRangeRef.current;
    if (
      !range ||
      !range.startContainer.isConnected ||
      !range.endContainer.isConnected ||
      !article.contains(range.startContainer) ||
      !article.contains(range.endContainer)
    ) {
      range = null;
      const ctxNorm = (aiTutorTarget.contextParagraph || '')
        .replace(/\s+/g, '')
        .slice(0, 80);
      if (ctxNorm) {
        const blocks = Array.from(
          article.querySelectorAll<HTMLElement>('p, blockquote, li, .jp-sync-block')
        );
        for (const blk of blocks) {
          let blkText = '';
          const bw = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT, {
            acceptNode(n) {
              let p = n.parentElement;
              while (p && p !== blk) {
                const tag = p.tagName;
                if (tag === 'RT' || tag === 'RP' || tag === 'SCRIPT' || tag === 'STYLE') {
                  return NodeFilter.FILTER_REJECT;
                }
                p = p.parentElement;
              }
              return NodeFilter.FILTER_ACCEPT;
            },
          });
          let bn: Node | null;
          while ((bn = bw.nextNode())) {
            blkText += (bn as Text).data;
          }
          if (blkText.replace(/\s+/g, '').includes(ctxNorm)) {
            range = findTextRangeInScope(blk, aiTutorTarget.sentence);
            if (range) break;
          }
        }
      }
      if (!range) {
        range = findTextRangeInScope(article, aiTutorTarget.sentence);
      }
      aiTargetRangeRef.current = range;
    }

    if (range) {
      try {
        cssApi.set(HIGHLIGHT_NAME, new HighlightCtor(range));
      } catch {
        clearHighlight();
      }
    } else {
      clearHighlight();
    }

    return clearHighlight;
  }, [
    aiTutorTarget,
    loadingBook,
    book?.storageKey,
    book?.currentChapter,
    prefs.readingMode,
    prefs.writingMode,
    vnIndex,
    vocabVersion,
    chapterWindow.start,
    chapterWindow.end,
  ]);

  // Global keyboard shortcuts inside Reader
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (lightboxIndex !== null) {
          setLightboxIndex(null);
        } else if (aiTutorTarget) {
          setAiTutorTarget(null);
        } else if (showThemePicker) {
          setShowThemePicker(false);
        } else if (showMoreMenu) {
          setShowMoreMenu(false);
        } else if (showShortcuts) {
          setShowShortcuts(false);
        } else if (showAudioPanel) {
          setShowAudioPanel(false);
        } else if (showStatsModal) {
          setShowStatsModal(false);
        } else if (showBacklog) {
          setShowBacklog(false);
        } else if (showSettings) {
          setShowSettings(false);
        } else if (showToc) {
          setShowToc(false);
        } else if (zenMode) {
          setZenMode(false);
        } else if (prefs.cleanMode) {
          updatePrefs({ cleanMode: false });
        } else {
          void handleCloseReader();
        }
        return;
      }

      if (!book) return;

      if (lightboxIndex !== null) {
        if (e.key === 'ArrowRight' && bookIllustrations.length > 1) {
          e.preventDefault();
          setLightboxIndex((prev) =>
            prev === null ? null : (prev + 1) % bookIllustrations.length
          );
        } else if (e.key === 'ArrowLeft' && bookIllustrations.length > 1) {
          e.preventDefault();
          setLightboxIndex((prev) =>
            prev === null
              ? null
              : (prev - 1 + bookIllustrations.length) % bookIllustrations.length
          );
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((prev) => !prev);
        return;
      }

      if (showShortcuts || showToc || showBacklog || showAudioPanel || showStatsModal) return;

      const lower = e.key.toLowerCase();
      const isVertical = prefs.writingMode === 'vertical';

      if (
        e.key === ' ' ||
        e.key === 'Enter' ||
        e.key === 'PageDown' ||
        lower === 'j' ||
        (!isVertical && e.key === 'ArrowRight') ||
        (isVertical && e.key === 'ArrowLeft')
      ) {
        e.preventDefault();
        handleStepForward();
      } else if (
        e.key === 'Backspace' ||
        e.key === 'PageUp' ||
        lower === 'k' ||
        (!isVertical && e.key === 'ArrowLeft') ||
        (isVertical && e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        handleStepBackward();
      } else if (e.key === '[') {
        e.preventDefault();
        if (book.currentChapter > 0) {
          handleSwitchChapter(book.currentChapter - 1);
        }
      } else if (e.key === ']') {
        e.preventDefault();
        if (book.currentChapter < book.chapters.length - 1) {
          handleSwitchChapter(book.currentChapter + 1);
        }
      } else if (lower === 'v') {
        e.preventDefault();
        const nextMode: ReaderMode =
          prefs.readingMode === 'vn' ? 'paginated' : 'vn';
        updatePrefs({ readingMode: nextMode });
        toast.success(
          nextMode === 'vn' ? 'Mode VN aktif' : 'Mode Page aktif'
        );
      } else if (lower === 'p') {
        e.preventDefault();
        const nextMode: ReaderMode =
          prefs.readingMode === 'scroll'
            ? 'paginated'
            : prefs.readingMode === 'paginated'
              ? 'vn'
              : 'scroll';
        updatePrefs({ readingMode: nextMode });
        toast.success(
          nextMode === 'vn'
            ? 'Mode VN'
            : nextMode === 'paginated'
              ? 'Mode Page'
              : 'Mode Continuous'
        );
      } else if (lower === 't') {
        e.preventDefault();
        const nextWriting = isVertical ? 'horizontal' : 'vertical';
        updatePrefs({ writingMode: nextWriting });
        toast.success(
          nextWriting === 'vertical'
            ? 'Teks Vertikal (縦書き) aktif'
            : 'Teks Horizontal aktif'
        );
      } else if (lower === 'f') {
        e.preventDefault();
        const nextFurigana =
          prefs.furigana === 'show'
            ? 'hover'
            : prefs.furigana === 'hover'
              ? 'hide'
              : 'show';
        updatePrefs({ furigana: nextFurigana });
        toast.success(
          nextFurigana === 'show'
            ? 'Furigana: Tampil'
            : nextFurigana === 'hover'
              ? 'Furigana: Hover'
              : 'Furigana: Sembunyi'
        );
      } else if (lower === 'w') {
        e.preventDefault();
        const modeOrder = ['off', 'vocab', 'pos', 'pitch'] as const;
        const idx = modeOrder.indexOf(prefs.textColorMode);
        const nextMode = modeOrder[(idx + 1) % modeOrder.length];
        updatePrefs({ textColorMode: nextMode });
        toast.success(
          nextMode === 'vocab'
            ? 'Warna Kata: Status Kosakata'
            : nextMode === 'pos'
              ? 'Warna Kata: Kelas Kata'
              : nextMode === 'pitch'
                ? 'Warna Kata: Pitch Accent'
                : 'Warna Kata: Mati'
        );
      } else if (lower === 'u') {
        e.preventDefault();
        const nextUl = !prefs.wordUnderline;
        updatePrefs({ wordUnderline: nextUl });
        toast.success(
          nextUl
            ? 'Garis Bawah Kata: Aktif'
            : 'Garis Bawah Kata: Mati'
        );
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0')
      ) {
        e.preventDefault();
        if (e.key === '0') applyContentZoom(1);
        else if (e.key === '-') applyContentZoom(contentZoom - 0.1);
        else applyContentZoom(contentZoom + 0.1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        updatePrefs({ fontSize: Math.min(72, prefs.fontSize + 1) });
      } else if (e.key === '-') {
        e.preventDefault();
        updatePrefs({ fontSize: Math.max(16, prefs.fontSize - 1) });
      } else if (lower === 'b') {
        e.preventDefault();
        void handleAddBookmark();
      } else if (lower === 'c') {
        e.preventDefault();
        setShowToc((prev) => !prev);
        setShowSettings(false);
        setShowAudioPanel(false);
      } else if (lower === 'h') {
        e.preventDefault();
        setShowBacklog((prev) => !prev);
        setShowSettings(false);
        setShowAudioPanel(false);
      } else if (lower === 'a') {
        e.preventDefault();
        setShowAudioPanel((prev) => !prev);
        setShowSettings(false);
        setShowToc(false);
        setShowBacklog(false);
      } else if (lower === 'i') {
        e.preventDefault();
        setShowStatsModal((prev) => !prev);
        setShowSettings(false);
        setShowToc(false);
        setShowBacklog(false);
        setShowAudioPanel(false);
      } else if (lower === 's') {
        e.preventDefault();
        setShowSettings((prev) => !prev);
        setShowAudioPanel(false);
      } else if (lower === 'z') {
        e.preventDefault();
        const nextClean = !prefs.cleanMode;
        updatePrefs({ cleanMode: nextClean });
        toast.success(
          nextClean
            ? 'Mode Clean aktif (tekan Z untuk keluar)'
            : 'Mode Clean dimatikan'
        );
      } else if (lower === 'm') {
        e.preventDefault();
        void handleToggleFullscreen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    book,
    lightboxIndex,
    bookIllustrations.length,
    aiTutorTarget,
    showThemePicker,
    showMoreMenu,
    showAudioPanel,
    showStatsModal,
    showShortcuts,
    showBacklog,
    showSettings,
    showToc,
    zenMode,
    prefs.cleanMode,
    prefs.writingMode,
    prefs.readingMode,
    prefs.furigana,
    prefs.textColorMode,
    prefs.fontSize,
    handleCloseReader,
    handleStepForward,
    handleStepBackward,
    handleSwitchChapter,
    handleAddBookmark,
    handleToggleFullscreen,
    updatePrefs,
  ]);

  const handleSelectLibraryBook = useCallback(
    async (targetKey: string) => {
      if (bookRef.current && bookRef.current.storageKey !== targetKey) {
        flushTrackerRef.current('final');
        flushProgressSyncNow();
        await persistCurrentProgress();
        sessionIdRef.current = `ses-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        sessionStartMsRef.current = Date.now();
        sessionActiveSecRef.current = 0;
        sessionCharsReadRef.current = 0;
        committedCharsRef.current = 0;
        committedSecRef.current = 0;
        trackerSyncedSecRef.current = 0;
        trackerSyncedCharsRef.current = 0;
        speedSamplesRef.current = [];
        lastReadCharsSnapshotRef.current = null;
        suppressSpeedUntilRef.current = Date.now() + 1500;
        notifyLiveStats();
      }
      setLastOpenedNovelKey(targetKey);
      await loadBookByKey(targetKey);
      setShowToc(false);
    },
    [flushProgressSyncNow, persistCurrentProgress, loadBookByKey, notifyLiveStats]
  );

  const handleImportFiles = async (
    files: FileList | File[],
    mode: 'context' | 'add' = 'add'
  ) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    if (bookRef.current) {
      flushProgressSyncNow();
      await persistCurrentProgress();
    }

    setImporting(true);
    let lastParsed: StoredNovelBook | null = null;
    let lastDeduplicated = false;
    let importedCount = 0;

    try {
      for (const file of fileArray) {
        const useContextKey =
          mode === 'context' &&
          fileArray.length === 1 &&
          activeKey !== 'local:quick-reader' &&
          activeKey !== 'local:library';

        const result = await importNovelFileToLibrary(file, {
          preferredStorageKey: useContextKey ? activeKey : undefined,
          catalogItemId: useContextKey ? target.catalogItemId : undefined,
          fallbackTitle:
            fileArray.length === 1 && mode === 'context'
              ? target.title
              : undefined,
        });

        lastParsed = result.book;
        lastDeduplicated = result.deduplicated;
        importedCount += 1;
      }

      if (lastParsed) {
        const initChapter = lastParsed.currentChapter;
        const initRatio = lastParsed.scrollRatio || 0;
        const initVn = lastParsed.vnIndex ?? 0;
        hasSavedOnCloseRef.current = false;
        hasPendingProgressChangeRef.current = false;
        pendingIdbFlushRef.current = false;
        userInteractedSinceRestoreRef.current = false;
        liveChapterRef.current = initChapter;
        liveScrollRatioRef.current = initRatio;
        vnIndexRef.current = initVn;
        pendingJumpTargetRef.current = {
          chapterIndex: initChapter,
          chapterRatio: initRatio,
        };
        const initWin = computeChapterWindow(
          lastParsed.chapters.length,
          lastParsed.totalChars,
          initChapter
        );
        chapterWindowRef.current = initWin;
        setChapterWindow(initWin);
        setExplicitJumpToken((t) => t + 1);
        setActiveKey(lastParsed.storageKey);
        setLastOpenedNovelKey(lastParsed.storageKey);
        setBook(lastParsed);
        setVnIndex(initVn);
        setScrollPct(Math.round(initRatio * 100));
        sessionStartMsRef.current = Date.now();
        setTimerResetToken((t) => t + 1);
        loadingBookRef.current = false;
        setLoadingBook(false);
      }

      const list = await listStoredNovelBooks();
      setSavedBooks(list);
      void refreshStorageStatus();
      onBookLibraryChanged?.();
      window.dispatchEvent(new CustomEvent(LIBRARY_DATA_CHANGED_EVENT));
      scheduleCloudLibraryPush(userIdRef.current);
      if (userIdRef.current) {
        void syncNovelsWithCloud(userIdRef.current, { force: true });
      }

      if (importedCount === 1 && lastParsed) {
        toast.success(
          lastDeduplicated
            ? `「${lastParsed.title}」 dilanjutkan dari Library (Bab ${lastParsed.currentChapter + 1}/${lastParsed.chapters.length})!`
            : `「${lastParsed.title}」 (${lastParsed.chapters.length} bab) tersimpan di Library permanen!`
        );
      } else if (importedCount > 1) {
        toast.success(
          `${importedCount} buku diproses ke Library permanen!`
        );
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal membuka file EPUB/TXT.'
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDeleteLibraryBook = async (storageKey: string) => {
    const targetSummary = savedBooks.find((b) => b.storageKey === storageKey);
    const meta = {
      title: targetSummary?.title || bookRef.current?.title,
      fileName: targetSummary?.fileName || bookRef.current?.fileName,
    };
    try {
      await deleteStoredNovelBook(storageKey, meta);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menghapus buku dari Library.'
      );
      return;
    }
    // Update UI dulu; pembersihan cloud jalan di latar belakang supaya di HP
    // jaringan lambat tidak menahan feedback hapus.
    if (userIdRef.current) {
      const uid = userIdRef.current;
      void (async () => {
        try {
          await deleteNovelFromCloud(uid, storageKey, meta);
          await pushCloudLibraryNow(uid);
        } catch {
          // best-effort
        }
      })();
    }
    const remaining = await listStoredNovelBooks();
    setSavedBooks(remaining);
    if (bookRef.current?.storageKey === storageKey) {
      if (remaining.length > 0) {
        await loadBookByKey(remaining[0].storageKey);
      } else {
        liveChapterRef.current = 0;
        liveScrollRatioRef.current = 0;
        vnIndexRef.current = 0;
        setBook(null);
      }
    }
    void refreshStorageStatus();
    onBookLibraryChanged?.();
    toast.success('Buku dihapus permanen dari Library & Cloud.');
  };

  const handleExportLibraryBackup = async () => {
    try {
      const backup = await exportFullLibraryBackup();
      const blob = new Blob([backup.json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = backup.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(
        `Backup (${backup.bookCount} buku, ${backup.watchlistCount} Daftar Saya) berhasil diunduh!`
      );
    } catch {
      toast.error('Gagal membuat file backup library.');
    }
  };

  const handleRestoreLibraryBackup = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoringBackup(true);
    try {
      const raw = await file.text();
      const res = await importFullLibraryBackup(raw, userIdRef.current);
      const list = await listStoredNovelBooks();
      setSavedBooks(list);
      if (!bookRef.current && list.length > 0) {
        await loadBookByKey(list[0].storageKey);
      }
      onBookLibraryChanged?.();
      toast.success(
        `Dipulihkan: ${res.booksImported} buku & ${res.watchlistCount} Daftar Saya!`
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memulihkan file backup.'
      );
    } finally {
      setRestoringBackup(false);
      e.target.value = '';
    }
  };

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      if (scrollThrottleTimerRef.current !== null) {
        window.clearTimeout(scrollThrottleTimerRef.current);
        scrollThrottleTimerRef.current = null;
      }
      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
        scrollSettleTimerRef.current = null;
      }
    };
  }, []);

  const handleScroll = () => {
    if (
      !book ||
      prefs.readingMode === 'vn' ||
      restoringScrollRef.current ||
      suppressPagedScrollSyncRef.current
    ) {
      return;
    }
    const scroller = scrollContainerRef.current;
    if (
      scroller &&
      Date.now() - lastProgrammaticScrollAtRef.current < 160 &&
      Math.abs(scroller.scrollLeft - lastRestoredPosRef.current.left) <= 6 &&
      Math.abs(scroller.scrollTop - lastRestoredPosRef.current.top) <= 6
    ) {
      return;
    }
    userInteractedSinceRestoreRef.current = true;
    hasPendingProgressChangeRef.current = true;

    // Continuous scroll: keep 100% of scroll frames off the main thread on iOS Safari.
    // Run lightweight progress sync at most once per 220ms + final persist 180ms after scroll settles.
    if (prefs.readingMode === 'scroll') {
      const now = Date.now();
      const elapsed = now - lastScrollSyncAtRef.current;
      if (elapsed >= 220) {
        lastScrollSyncAtRef.current = now;
        if (scrollThrottleTimerRef.current !== null) {
          window.clearTimeout(scrollThrottleTimerRef.current);
          scrollThrottleTimerRef.current = null;
        }
        if (scrollRafRef.current === null) {
          scrollRafRef.current = window.requestAnimationFrame(() => {
            scrollRafRef.current = null;
            if (!restoringScrollRef.current) {
              syncProgressFromViewport(false);
            }
          });
        }
      } else if (scrollThrottleTimerRef.current === null) {
        scrollThrottleTimerRef.current = window.setTimeout(() => {
          scrollThrottleTimerRef.current = null;
          lastScrollSyncAtRef.current = Date.now();
          if (!restoringScrollRef.current) {
            syncProgressFromViewport(false);
          }
        }, 220 - elapsed);
      }

      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
      }
      scrollSettleTimerRef.current = window.setTimeout(() => {
        scrollSettleTimerRef.current = null;
        if (!restoringScrollRef.current) {
          syncProgressFromViewport(true);
        }
      }, 180);
      return;
    }

    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      if (!restoringScrollRef.current) {
        syncProgressFromViewport(true);
      }
    });
  };

  const handleScrubBookProgress = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!book || prefs.readingMode === 'vn') return;
    stopPaperCurl();
    const el = scrollContainerRef.current;
    if (!el) return;
    suppressSpeedUntilRef.current = Date.now() + 900;
    lastReadCharsSnapshotRef.current = null;
    userInteractedSinceRestoreRef.current = true;
    hasPendingProgressChangeRef.current = true;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickRatio = Math.min(
      1,
      Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width))
    );

    const win = chapterWindowRef.current;
    const isWindowed = win.start > 0 || win.end < book.chapters.length - 1;
    if (isWindowed && book.chapters.length > 1) {
      const targetChar = clickRatio * Math.max(1, book.totalChars);
      let acc = 0;
      let targetChap = book.chapters.length - 1;
      let targetChapRatio = 1;
      for (let i = 0; i < book.chapters.length; i++) {
        const chLen = Math.max(1, book.chapters[i]?.charCount ?? 1);
        if (acc + chLen >= targetChar || i === book.chapters.length - 1) {
          targetChap = i;
          targetChapRatio = Math.min(1, Math.max(0, (targetChar - acc) / chLen));
          break;
        }
        acc += chLen;
      }
      if (targetChap < win.start || targetChap > win.end) {
        handleSwitchChapter(targetChap, { targetScrollRatio: targetChapRatio });
      } else {
        scrollToChapterPosition(targetChap, targetChapRatio);
        syncProgressFromViewport(true);
      }
      return;
    }

    if (prefs.writingMode === 'vertical') {
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      if (prefs.readingMode === 'paginated') {
        const clientW = Math.max(
          200,
          Math.floor(el.getBoundingClientRect().width) || el.clientWidth
        );
        const stride = Math.max(200, Math.round(clientW * 0.92));
        const pageIdx = Math.round((maxScroll * clickRatio) / stride);
        const targetScrolled = Math.min(maxScroll, Math.max(0, pageIdx * stride));
        el.scrollTo({
          left: targetScrolled > 0 ? -targetScrolled : 0,
          behavior: 'auto',
        });
        syncProgressFromViewport(true);
      } else {
        const targetScrolled = Math.round(maxScroll * clickRatio);
        el.scrollTo({
          left: targetScrolled > 0 ? -targetScrolled : 0,
          behavior: 'smooth',
        });
      }
      return;
    }

    if (prefs.readingMode === 'paginated') {
      const pageW = Math.max(
        200,
        effectivePagedWidthPx ||
          Math.floor(el.getBoundingClientRect().width) ||
          el.clientWidth
      );
      const stride = pageW + PAGE_GAP;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const pageIdx = Math.round((maxScroll * clickRatio) / stride);
      const targetLeft = Math.min(maxScroll, Math.max(0, pageIdx * stride));
      el.scrollTo({ left: targetLeft, behavior: 'auto' });
      syncProgressFromViewport(true);
      return;
    }

    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    el.scrollTo({ top: Math.round(maxScroll * clickRatio), behavior: 'smooth' });
  };

  useEffect(() => {
    const rootEl = readerRootRef.current;
    if (rootEl) {
      rootEl.style.setProperty('--reader-zoom', String(contentZoom));
    }
  }, [contentZoom]);

  useEffect(() => {
    return () => {
      flushPendingPrefsAndZoom();
    };
  }, [flushPendingPrefsAndZoom]);

  // Ctrl/Cmd + scroll = zoom teks saja (jangan zoom seluruh halaman/browser).
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const step = event.deltaY > 0 ? -0.1 : 0.1;
      applyContentZoom(contentZoom + step);
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, [contentZoom]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (prefs.readingMode !== 'scroll') return;
    if (prefs.writingMode !== 'vertical') return;
    const el = scrollContainerRef.current;
    if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    userInteractedSinceRestoreRef.current = true;
    el.scrollLeft -= e.deltaY;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (prefs.readingMode === 'scroll') {
      touchStartRef.current = null;
      return;
    }
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    userInteractedSinceRestoreRef.current = true;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (prefs.readingMode === 'scroll') {
      touchStartRef.current = null;
      return;
    }
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || !book || e.changedTouches.length !== 1) return;

    // Never turn page if user just selected text for Philia / copy
    const activeSel = window.getSelection()?.toString().trim();
    if (activeSel) return;

    const elapsed = Date.now() - start.time;
    if (elapsed > 800) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (Math.abs(dx) < 48 || Math.abs(dy) > Math.abs(dx) * 0.85) return;

    const swipedLeft = dx < 0;
    if (prefs.writingMode === 'vertical') {
      if (swipedLeft) handleStepBackward();
      else handleStepForward();
    } else {
      if (swipedLeft) handleStepForward();
      else handleStepBackward();
    }
  };

  const syncSelectionFromDom = useCallback((clearDelayMs = 0) => {
    const clearSelectionState = () => {
      setSelectedSentence('');
      setSelectedContextParagraph('');
    };
    const scheduleClear = () => {
      if (selectionClearTimerRef.current !== null) {
        window.clearTimeout(selectionClearTimerRef.current);
        selectionClearTimerRef.current = null;
      }
      if (clearDelayMs > 0) {
        selectionClearTimerRef.current = window.setTimeout(() => {
          selectionClearTimerRef.current = null;
          clearSelectionState();
        }, clearDelayMs);
      } else {
        clearSelectionState();
      }
    };
    if (activeDictLookupRef.current || dictOwnedSelectionRef.current) {
      if (selectionClearTimerRef.current !== null) {
        window.clearTimeout(selectionClearTimerRef.current);
        selectionClearTimerRef.current = null;
      }
      clearSelectionState();
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      scheduleClear();
      return;
    }
    let cleanText = '';
    try {
      const frag = sel.getRangeAt(0).cloneContents();
      frag.querySelectorAll('rt, rp').forEach((n) => n.remove());
      cleanText = (frag.textContent ?? '').replace(/\s+/g, ' ').trim();
    } catch {
      cleanText = '';
    }
    const text = cleanText || sel.toString().replace(/\s+/g, ' ').trim();
    if (
      text.length >= 2 &&
      text.length <= 320 &&
      articleRef.current &&
      sel.anchorNode &&
      articleRef.current.contains(sel.anchorNode)
    ) {
      if (selectionClearTimerRef.current !== null) {
        window.clearTimeout(selectionClearTimerRef.current);
        selectionClearTimerRef.current = null;
      }
      setSelectedSentence(text);
      let ctx = '';
      try {
        const anchorEl =
          sel.anchorNode.nodeType === Node.ELEMENT_NODE
            ? (sel.anchorNode as HTMLElement)
            : sel.anchorNode.parentElement;
        const block = anchorEl?.closest('p, div, blockquote, li');
        if (block && articleRef.current.contains(block)) {
          const clone = block.cloneNode(true) as HTMLElement;
          clone.querySelectorAll('rt, rp').forEach((n) => n.remove());
          ctx = (clone.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);
        }
      } catch {
        ctx = '';
      }
      setSelectedContextParagraph(ctx);
    } else {
      scheduleClear();
    }
  }, []);

  // Mobile (Android/iOS) selections are finalized by long-press/drag handles,
  // which do NOT fire mouseup/keyup. Listen to selectionchange/touchend so the
  // floating "Tanya AI" bar appears on phones too. Clearing is delayed a bit so
  // tapping a bar button isn't cancelled by the browser collapsing selection.
  useEffect(() => {
    const onSelectionChange = () => syncSelectionFromDom(320);
    const onPointerOrTouchEnd = () => {
      window.setTimeout(() => syncSelectionFromDom(320), 30);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('pointerup', onPointerOrTouchEnd);
    document.addEventListener('touchend', onPointerOrTouchEnd);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('pointerup', onPointerOrTouchEnd);
      document.removeEventListener('touchend', onPointerOrTouchEnd);
      if (selectionClearTimerRef.current !== null) {
        window.clearTimeout(selectionClearTimerRef.current);
        selectionClearTimerRef.current = null;
      }
    };
  }, [syncSelectionFromDom]);

  const handleMouseOrKeySelection = () => {
    syncSelectionFromDom(0);
  };

  const handleDeleteCurrentBook = async () => {
    if (!book) return;
    await handleDeleteLibraryBook(book.storageKey);
    setShowSettings(false);
  };

  const handleOpenEpubPortal = (copyTitle: string) => {
    const cleaned = stripRomajiParenthetical(copyTitle);
    void copyTextToClipboard(cleaned).then((ok) => {
      if (ok) {
        toast.success(
          `Judul 「${cleaned}」 disalin! Tempel (Ctrl+V) di Epub.moe → Enter → klik Download.`
        );
      } else {
        toast.error(
          'Gagal menyalin judul otomatis — salin manual lalu cari di Epub.moe.'
        );
      }
    });
  };

  const handleSaveYatsuLink = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeYatsuUrl(yatsuInput);
    if (!normalized) {
      toast.error(
        'Tempel link buku Yatsu seperti https://app.yatsu.moe/b?id=... atau ID bukunya.'
      );
      return;
    }
    const updated = saveYatsuBookLink(activeKey, normalized);
    setYatsuLinks(updated);
    setYatsuInput(normalized);
    scheduleCloudLibraryPush(userIdRef.current);
    toast.success('Link Yatsu disimpan');
  };

  const handleUploadCustomFont = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFont(true);
    try {
      const added = await saveCustomFontFile(file);
      setCustomFonts(loadCustomReaderFonts());
      updatePrefs({ fontFamily: added.id });
      toast.success(`Font ${added.name} dipasang`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memuat file font kustom.'
      );
    } finally {
      setUploadingFont(false);
      e.target.value = '';
    }
  };

  const handleAddNamedFont = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const added = addNamedCustomFont(
        customFontNameDraft,
        customFontSourceDraft
      );
      setCustomFonts(loadCustomReaderFonts());
      updatePrefs({ fontFamily: added.id });
      setCustomFontNameDraft('');
      toast.success(`Font ${added.name} diterapkan`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menambahkan nama font.'
      );
    }
  };

  const handleDeleteCustomFont = async (fontId: string) => {
    const next = await deleteCustomReaderFont(fontId);
    setCustomFonts(next);
    if (prefsRef.current.fontFamily === fontId) {
      updatePrefs({ fontFamily: 'serif' });
    }
    toast.success('Font tambahan dihapus.');
  };

  const flushStatsRef = useRef<() => void>(() => {});
  const flushTrackerRef = useRef<
    (mode: 'periodic' | 'final' | 'manual') => boolean
  >(() => false);
  const flushStatsToStore = useCallback(() => {
    const curBook = bookRef.current;
    if (!curBook) return;
    const totalChars = sessionCharsReadRef.current;
    const totalSec = sessionActiveSecRef.current;
    const deltaChars = Math.max(0, totalChars - committedCharsRef.current);
    const deltaSec = Math.max(0, totalSec - committedSecRef.current);
    if (deltaChars === 0 && deltaSec === 0) return;
    commitSessionProgressDelta({
      sessionId: sessionIdRef.current,
      bookKey: curBook.storageKey,
      bookTitle: curBook.title,
      sessionCharsTotal: totalChars,
      sessionSecTotal: totalSec,
      deltaChars,
      deltaSec,
    });
    committedCharsRef.current = totalChars;
    committedSecRef.current = totalSec;
  }, []);
  flushStatsRef.current = flushStatsToStore;

  const flushSessionToTracker = useCallback(
    (mode: 'periodic' | 'final' | 'manual'): boolean => {
      flushStatsToStore();
      const curBook = bookRef.current;
      if (!curBook) return false;
      const totalSec = Math.max(0, Math.floor(sessionActiveSecRef.current));
      const totalChars = Math.max(0, Math.round(sessionCharsReadRef.current));
      const prevSec = trackerSyncedSecRef.current;
      const prevChars = trackerSyncedCharsRef.current;
      const remSec = Math.max(0, totalSec - prevSec);
      const remChars = Math.max(0, totalChars - prevChars);

      if (mode === 'periodic') {
        if (remSec < 60) return false;
        const wholeMins = Math.floor(remSec / 60);
        const nextSyncedSec = prevSec + wholeMins * 60;
        const nextSyncedChars = totalChars;
        trackerSyncedSecRef.current = nextSyncedSec;
        trackerSyncedCharsRef.current = nextSyncedChars;
        return enqueueReaderTrackerDelta({
          sessionId: sessionIdRef.current,
          bookKey: curBook.storageKey,
          title: curBook.title,
          syncedSec: nextSyncedSec,
          syncedChars: nextSyncedChars,
          addMinutes: wholeMins,
          addChars: remChars,
          dateStr: getLocalDateKey(),
        });
      }

      if (mode === 'final') {
        const meaningfulFirst = prevSec === 0 && (remSec >= 15 || remChars >= 60);
        const meaningfulTail = prevSec > 0 && (remSec >= 30 || remChars >= 30);
        if (!meaningfulFirst && !meaningfulTail) return false;
        const addMins =
          prevSec === 0
            ? Math.max(1, Math.round(remSec / 60))
            : Math.round(remSec / 60);
        trackerSyncedSecRef.current = totalSec;
        trackerSyncedCharsRef.current = totalChars;
        return enqueueReaderTrackerDelta({
          sessionId: sessionIdRef.current,
          bookKey: curBook.storageKey,
          title: curBook.title,
          syncedSec: totalSec,
          syncedChars: totalChars,
          addMinutes: addMins,
          addChars: remChars,
          dateStr: getLocalDateKey(),
        });
      }

      // Manual quick-sync from timer pill
      if (remSec < 5 && remChars < 10) return false;
      const addMins =
        prevSec === 0
          ? Math.max(1, Math.round(remSec / 60))
          : Math.round(remSec / 60);
      trackerSyncedSecRef.current = totalSec;
      trackerSyncedCharsRef.current = totalChars;
      return enqueueReaderTrackerDelta({
        sessionId: sessionIdRef.current,
        bookKey: curBook.storageKey,
        title: curBook.title,
        syncedSec: totalSec,
        syncedChars: totalChars,
        addMinutes: addMins,
        addChars: remChars,
        dateStr: getLocalDateKey(),
      });
    },
    [flushStatsToStore]
  );
  flushTrackerRef.current = flushSessionToTracker;

  const handleResetSessionStats = useCallback(() => {
    flushSessionToTracker('final');
    sessionIdRef.current = `ses-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    sessionStartMsRef.current = Date.now();
    sessionActiveSecRef.current = 0;
    sessionCharsReadRef.current = 0;
    speedSamplesRef.current = [];
    isSessionPausedRef.current = false;
    isUserIdleRef.current = false;
    committedCharsRef.current = 0;
    committedSecRef.current = 0;
    trackerSyncedSecRef.current = 0;
    trackerSyncedCharsRef.current = 0;
    lastReadCharsSnapshotRef.current = null;
    lastActivityAtRef.current = Date.now();
    notifyLiveStats();
    setTimerResetToken((t) => t + 1);
    toast.success('Statistik sesi direset');
  }, [flushSessionToTracker, notifyLiveStats]);

  const handleOpenStatsModal = useCallback(() => {
    setShowStatsModal(true);
    setShowSettings(false);
    setShowToc(false);
    setShowBacklog(false);
    setShowAudioPanel(false);
  }, []);

  const handleToggleSessionPause = useCallback(() => {
    isSessionPausedRef.current = !isSessionPausedRef.current;
    notifyLiveStats();
  }, [notifyLiveStats]);

  const handleLogTimerSession = useCallback(
    (mins: number) => {
      const synced = flushSessionToTracker('manual');
      if (synced) {
        toast.success('Sesi baca tercatat');
        return;
      }
      if (trackerSyncedSecRef.current > 0) {
        toast.success('Sesi baca sudah tersinkron otomatis ke Riwayat Immersion ✓');
        return;
      }
      onLogReadingSession(
        bookRef.current?.title || target.title,
        mins,
        Math.round(sessionCharsReadRef.current)
      );
    },
    [flushSessionToTracker, onLogReadingSession, target.title]
  );

  const effectiveTheme: Exclude<ReaderPreferences['theme'], 'auto'> =
    prefs.theme === 'auto'
      ? globalDarkMode
        ? 'dark'
        : 'light'
      : prefs.theme;
  const isAutoReaderTheme = prefs.theme === 'auto';
  const themeStyle = READER_THEME_STYLES[effectiveTheme] ?? READER_THEME_STYLES.dark;
  const activeYatsuThemeId = normalizeYatsuThemeId(effectiveTheme);
  const activeYatsuTheme =
    YATSU_THEME_OPTIONS.find((t) => t.id === activeYatsuThemeId) ??
    YATSU_THEME_OPTIONS[4];
  const directYatsuUrl = resolveYatsuUrl(activeKey, yatsuLinks);
  const directEpubDownloadUrl =
    target.volumes && target.volumes.length > 0
      ? getEpubMoeDownloadUrl(target.volumes[0])
      : target.downloadUrl &&
          /epub\.moe\/books\/.+\/download/i.test(target.downloadUrl)
        ? target.downloadUrl
        : null;

  useEffect(() => {
    stopPaperCurl();
    vnWheelBurstLockedRef.current = false;
    vnWheelBurstDirRef.current = 0;
  }, [prefs.readingMode, prefs.writingMode, book?.currentChapter, stopPaperCurl]);

  // Reset the paginated wheel gate only when switching book/mode, NOT on chapter
  // change: resetting mid-gesture lets leftover inertia packets turn extra pages.
  useEffect(() => {
    pagedWheelGateRef.current.reset();
  }, [prefs.readingMode, prefs.writingMode, book?.storageKey]);

  useEffect(() => {
    setLightboxIndex(null);
  }, [book?.storageKey]);

  // Compute live character progress across current book & active chapter
  const readingProgressStats = useMemo(() => {
    if (!book || !activeChapter) {
      return {
        readChars: 0,
        totalChars: 0,
        chapterRemainingChars: 0,
        bookPct: 0,
      };
    }
    let charsBefore = 0;
    for (let i = 0; i < book.currentChapter; i++) {
      charsBefore += book.chapters[i]?.charCount ?? 0;
    }
    let chapterCharsRead = 0;
    if (prefs.readingMode === 'vn') {
      const upto = Math.min(
        chapterParagraphs.length,
        vnIndex + prefs.vnParagraphsPerStep
      );
      for (let i = 0; i < upto; i++) {
        chapterCharsRead += chapterParagraphs[i]?.charCount ?? 0;
      }
    } else {
      const liveRatio =
        liveChapterRef.current === book.currentChapter
          ? liveScrollRatioRef.current
          : scrollPct / 100;
      const effectiveRatio =
        liveRatio > 0 || scrollPct === 0 ? liveRatio : scrollPct / 100;
      chapterCharsRead = Math.round(activeChapter.charCount * effectiveRatio);
    }
    const readChars = Math.min(book.totalChars, charsBefore + chapterCharsRead);
    const chapterRemainingChars = Math.max(
      0,
      activeChapter.charCount - chapterCharsRead
    );
    const bookPct =
      book.totalChars > 0 ? Math.round((readChars / book.totalChars) * 100) : 0;
    return {
      readChars,
      totalChars: book.totalChars,
      chapterRemainingChars,
      bookPct,
    };
  }, [
    book,
    activeChapter,
    prefs.readingMode,
    prefs.vnParagraphsPerStep,
    chapterParagraphs,
    vnIndex,
    scrollPct,
  ]);

  // Measure real forward incremental reading delta for VN mode (scroll/paginated records directly in syncProgressFromViewport)
  useEffect(() => {
    if (loadingBook || !book || prefs.readingMode !== 'vn') return;
    const curChars = readingProgressStats.readChars;
    if (Date.now() < suppressSpeedUntilRef.current || restoringScrollRef.current) {
      lastReadCharsSnapshotRef.current = curChars;
      return;
    }
    if (lastReadCharsSnapshotRef.current === null) {
      lastReadCharsSnapshotRef.current = curChars;
      return;
    }
    const delta = curChars - lastReadCharsSnapshotRef.current;
    lastReadCharsSnapshotRef.current = curChars;
    if (delta > 0 && delta <= 9000) {
      sessionCharsReadRef.current += delta;
      lastActivityAtRef.current = Date.now();
      isUserIdleRef.current = false;
      notifyLiveStats();
    }
  }, [
    readingProgressStats.readChars,
    book,
    loadingBook,
    prefs.readingMode,
    notifyLiveStats,
  ]);

  // Activity tracker + idle-aware 1s active stopwatch + rolling speed sample collector
  useEffect(() => {
    if (!book) return;
    const markActivity = () => {
      lastActivityAtRef.current = Date.now();
      if (isUserIdleRef.current) {
        isUserIdleRef.current = false;
        notifyLiveStats();
      }
    };
    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });
    window.addEventListener('wheel', markActivity, { passive: true });
    window.addEventListener('touchstart', markActivity, { passive: true });

    const intervalId = window.setInterval(() => {
      const hidden =
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible';
      const idleNow =
        !audioPlaybackActiveRef.current &&
        (hidden || Date.now() - lastActivityAtRef.current > 60_000);
      if (isUserIdleRef.current !== idleNow) {
        isUserIdleRef.current = idleNow;
        notifyLiveStats();
      }
      if (idleNow || isSessionPausedRef.current) return;

      const nextSec = sessionActiveSecRef.current + 1;
      sessionActiveSecRef.current = nextSec;

      if (nextSec % 15 === 0) {
        const curChars = sessionCharsReadRef.current;
        const avgCph = computeCharsPerHour(curChars, nextSec);
        const prev = speedSamplesRef.current;
        const lookbackIdx = Math.max(0, prev.length - 4);
        const refPt = prev[lookbackIdx];
        const instantCph =
          refPt && nextSec - refPt.elapsedSec >= 10
            ? computeCharsPerHour(
                Math.max(0, curChars - refPt.totalChars),
                nextSec - refPt.elapsedSec
              )
            : avgCph;
        const nextSamples = [
          ...prev,
          { elapsedSec: nextSec, totalChars: curChars, instantCph, avgCph },
        ];
        speedSamplesRef.current =
          nextSamples.length > 160
            ? nextSamples.slice(nextSamples.length - 160)
            : nextSamples;
      }

      notifyLiveStats();

      if (nextSec % 20 === 0) {
        flushStatsRef.current();
        flushTrackerRef.current('periodic');
      }
    }, 1000);

    return () => {
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('wheel', markActivity);
      window.removeEventListener('touchstart', markActivity);
      window.clearInterval(intervalId);
    };
  }, [book?.storageKey, notifyLiveStats]);

  const [audioTrackingState, setAudioTrackingState] =
    useState<AudioTrackingStatusPayload | null>(null);
  const [calibrateClickMode, setCalibrateClickMode] = useState(false);
  const [spotSyncRequest, setSpotSyncRequest] = useState(0);
  const [audioFocusMode, setAudioFocusMode] = useState(false);
  const [audioFocusSource, setAudioFocusSource] = useState<'epub' | 'subtitle'>(
    'epub'
  );
  const [audioFocusSourceManual, setAudioFocusSourceManual] = useState(false);
  const [audioControlRequest, setAudioControlRequest] =
    useState<AudioFocusControlRequest | null>(null);
  const audioControlSeqRef = useRef(0);

  // Mode Page: native non-passive wheel gate (1 putaran scroll mouse = tepat 1 balik halaman)
  useEffect(() => {
    if (prefs.readingMode !== 'paginated' || loadingBook || !book) {
      return;
    }

    const onPagedWheelNative = (e: WheelEvent) => {
      if (
        lightboxIndex !== null ||
        showThemePicker ||
        showMoreMenu ||
        showSettings ||
        showToc ||
        showBacklog ||
        showAudioPanel ||
        showShortcuts ||
        showStatsModal ||
        audioFocusMode ||
        e.ctrlKey ||
        e.metaKey
      ) {
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-testid="reader-ai-popup"]')) {
        return;
      }
      const tag = targetEl?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        return;
      }

      if (Math.abs(e.deltaY) >= 1.5 || Math.abs(e.deltaX) >= 1.5) {
        e.preventDefault();
      }

      const step = pagedWheelGateRef.current.consume({
        deltaX: e.deltaX,
        deltaY: e.deltaY,
        deltaMode: e.deltaMode,
        invertHorizontal: prefs.writingMode === 'vertical',
      });
      if (step === 0) return;

      userInteractedSinceRestoreRef.current = true;
      if (step > 0) handleStepForward();
      else handleStepBackward();
    };

    window.addEventListener('wheel', onPagedWheelNative, { passive: false });
    return () => window.removeEventListener('wheel', onPagedWheelNative);
  }, [
    prefs.readingMode,
    prefs.writingMode,
    loadingBook,
    book,
    lightboxIndex,
    aiTutorTarget,
    showThemePicker,
    showMoreMenu,
    showSettings,
    showToc,
    showBacklog,
    showAudioPanel,
    showShortcuts,
    showStatsModal,
    audioFocusMode,
    handleStepForward,
    handleStepBackward,
  ]);

  // Mode VN: scroll paragraf panjang sampai ujung dulu + redam inersia sebelum ganti halaman
  useEffect(() => {
    if (prefs.readingMode !== 'vn' || loadingBook || !book) {
      return;
    }

    const onWheelNative = (e: WheelEvent) => {
      if (
        lightboxIndex !== null ||
        showThemePicker ||
        showMoreMenu ||
        showSettings ||
        showToc ||
        showBacklog ||
        showAudioPanel ||
        showShortcuts ||
        showStatsModal ||
        audioFocusMode ||
        e.ctrlKey ||
        e.metaKey
      ) {
        return;
      }
      if ((e.target as HTMLElement | null)?.closest('[data-testid="reader-ai-popup"]')) {
        return;
      }

      const isVertical = prefs.writingMode === 'vertical';
      const delta = isVertical
        ? Math.abs(e.deltaY) >= Math.abs(e.deltaX)
          ? e.deltaY
          : -e.deltaX
        : Math.abs(e.deltaY) >= Math.abs(e.deltaX)
          ? e.deltaY
          : e.deltaX;
      if (Math.abs(delta) < 5) return;

      const now = Date.now();
      const gapMs =
        vnLastWheelEventAtRef.current > 0
          ? now - vnLastWheelEventAtRef.current
          : Number.POSITIVE_INFINITY;
      vnLastWheelEventAtRef.current = now;
      const dir: 1 | -1 = delta > 0 ? 1 : -1;

      if (
        gapMs >= 190 ||
        (vnWheelBurstLockedRef.current &&
          dir !== vnWheelBurstDirRef.current &&
          now - wheelPageCooldownRef.current >= 480)
      ) {
        vnWheelBurstLockedRef.current = false;
        vnWheelBurstDirRef.current = 0;
      }

      // Redam seluruh sisa rentetan/inersia dari 1 putaran wheel yang sama
      if (
        vnWheelBurstLockedRef.current ||
        (gapMs < 140 && now - wheelPageCooldownRef.current < 550)
      ) {
        e.preventDefault();
        return;
      }

      const scrollEl = isVertical
        ? vnVerticalViewportRef.current
        : vnCardScrollRef.current;

      const maxScroll = scrollEl
        ? isVertical
          ? Math.max(0, scrollEl.scrollWidth - scrollEl.clientWidth)
          : Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight)
        : 0;
      const curPos = scrollEl
        ? isVertical
          ? Math.abs(scrollEl.scrollLeft)
          : scrollEl.scrollTop
        : 0;
      const hasOverflow = maxScroll > 12;
      const atStart = curPos <= 6;
      const atEnd = curPos >= maxScroll - 10;

      // Aturan A: Jika paragraf masih bisa di-scroll ke arah tuju, scroll teks dulu!
      if (
        scrollEl &&
        hasOverflow &&
        ((dir > 0 && !atEnd) || (dir < 0 && !atStart))
      ) {
        vnLastInnerScrollAtRef.current = now;
        vnWheelEdgeReadyAtRef.current = 0;
        vnWheelEdgeDirRef.current = 0;
        if (isVertical) {
          e.preventDefault();
          scrollEl.scrollLeft -= delta;
        } else {
          const targetNode = e.target as Node | null;
          if (
            !targetNode ||
            !scrollEl.contains(targetNode) ||
            Math.abs(e.deltaY) < Math.abs(e.deltaX)
          ) {
            e.preventDefault();
            scrollEl.scrollTop += delta;
          }
        }
        return;
      }

      e.preventDefault();

      // Aturan B: Jika animasi reveal masih berjalan saat scroll maju, selesaikan dulu
      if (dir > 0 && vnRevealControllerRef.current?.isRunning()) {
        if (now - wheelPageCooldownRef.current >= 320 && gapMs >= 120) {
          vnRevealControllerRef.current.finishNow();
          vnWheelFinishLockUntilRef.current = now + 480;
          vnWheelBurstLockedRef.current = true;
          vnWheelBurstDirRef.current = dir;
          vnWheelEdgeReadyAtRef.current = 0;
          vnWheelEdgeDirRef.current = 0;
        }
        return;
      }

      // Aturan C: Cooldown setelah animasi selesai / pindah halaman
      if (now < vnWheelFinishLockUntilRef.current) return;
      if (now - wheelPageCooldownRef.current < 420) return;

      // Aturan D: Perlindungan ujung paragraf panjang terhadap inersia mouse/trackpad
      if (hasOverflow) {
        if (now - vnLastInnerScrollAtRef.current < 420) {
          return;
        }
        const armedFreshly =
          vnWheelEdgeDirRef.current === dir &&
          vnWheelEdgeReadyAtRef.current > 0 &&
          now - vnWheelEdgeReadyAtRef.current >= 220 &&
          now - vnWheelEdgeReadyAtRef.current <= 2400 &&
          gapMs >= 140;
        if (!armedFreshly) {
          if (
            gapMs >= 120 &&
            (vnWheelEdgeDirRef.current !== dir ||
              vnWheelEdgeReadyAtRef.current === 0 ||
              now - vnWheelEdgeReadyAtRef.current > 2400)
          ) {
            vnWheelEdgeReadyAtRef.current = now;
            vnWheelEdgeDirRef.current = dir;
            flashVnEdgeHint(dir > 0 ? 'next' : 'prev');
          }
          return;
        }
      } else if (gapMs < 140 && now - wheelPageCooldownRef.current < 700) {
        return;
      }

      // Aturan E: Pindah halaman bersih (kunci burst sampai putaran wheel berhenti)
      vnWheelEdgeReadyAtRef.current = 0;
      vnWheelEdgeDirRef.current = 0;
      wheelPageCooldownRef.current = now;
      if (dir > 0) handleStepForward();
      else handleStepBackward();
      vnWheelBurstLockedRef.current = true;
      vnWheelBurstDirRef.current = dir;
    };

    window.addEventListener('wheel', onWheelNative, { passive: false });
    return () => window.removeEventListener('wheel', onWheelNative);
  }, [
    prefs.readingMode,
    prefs.writingMode,
    prefs.vnDisplayStyle,
    loadingBook,
    book,
    lightboxIndex,
    aiTutorTarget,
    showThemePicker,
    showMoreMenu,
    showSettings,
    showToc,
    showBacklog,
    showAudioPanel,
    showShortcuts,
    showStatsModal,
    audioFocusMode,
    flashVnEdgeHint,
    handleStepForward,
    handleStepBackward,
  ]);

  const needSyncAnnotation =
    audioDockMounted || showAudioPanel || audioFocusMode;

  const annotatedBook = useMemo(() => {
    if (!book) {
      return {
        annotatedChapters: [] as StoredNovelChapter[],
        syncBlocks: [] as SyncParagraphMeta[],
      };
    }
    if (!needSyncAnnotation) {
      return {
        annotatedChapters: book.chapters,
        syncBlocks: [] as SyncParagraphMeta[],
      };
    }
    return annotateBookChaptersForSync(book.chapters);
  }, [book?.storageKey, book?.chapters, needSyncAnnotation]);

  const isWordMarkerActive = prefs.textColorMode !== 'off' || prefs.wordUnderline;
  const shouldTokenizeBookChapters =
    isWordMarkerActive && prefs.readingMode !== 'vn' && !audioFocusMode;
  const activeChapterIndexForTokens = book?.currentChapter ?? 0;

  const displayChapters = useMemo(() => {
    const chapters = annotatedBook.annotatedChapters;
    if (!shouldTokenizeBookChapters || chapters.length === 0) {
      return chapters;
    }
    const winStart = Math.max(0, activeChapterIndexForTokens - 1);
    const winEnd = Math.min(
      chapters.length - 1,
      activeChapterIndexForTokens + 1
    );
    return chapters.map((ch, idx) =>
      idx >= winStart && idx <= winEnd
        ? {
            ...ch,
            html: annotateChapterHtmlWithTokens(ch.html),
          }
        : ch
    );
  }, [
    annotatedBook.annotatedChapters,
    shouldTokenizeBookChapters,
    activeChapterIndexForTokens,
  ]);

  const windowedChapters = useMemo(() => {
    if (displayChapters.length === 0) return displayChapters;
    const safeStart = Math.max(
      0,
      Math.min(displayChapters.length - 1, chapterWindow.start)
    );
    const safeEnd = Math.max(
      safeStart,
      Math.min(displayChapters.length - 1, chapterWindow.end)
    );
    if (safeStart === 0 && safeEnd === displayChapters.length - 1) {
      return displayChapters;
    }
    return displayChapters.slice(safeStart, safeEnd + 1);
  }, [displayChapters, chapterWindow.start, chapterWindow.end]);

  const handleLoadPreviousWindowChapter = useCallback(() => {
    const start = chapterWindowRef.current.start;
    if (start > 0) {
      handleSwitchChapter(start - 1, { jumpToEnd: true });
    }
  }, [handleSwitchChapter]);

  useEffect(() => {
    const refreshVocab = () => {
      setVocabMap({ ...loadVocabStore() });
      setVocabVersion((v) => v + 1);
    };
    window.addEventListener(VOCAB_CHANGED_EVENT, refreshVocab);
    return () => window.removeEventListener(VOCAB_CHANGED_EVENT, refreshVocab);
  }, []);

  useEffect(() => {
    const syncDicts = () => {
      setDictPrefs(loadDictPrefs());
      void listInstalledDictionaries().then(setInstalledDicts);
    };
    syncDicts();
    window.addEventListener(DICT_UPDATED_EVENT, syncDicts);
    return () => window.removeEventListener(DICT_UPDATED_EVENT, syncDicts);
  }, []);

  // Tanya dulu mau pasang kamus bawaan atau nggak — pembaca yang cuma mau
  // baca bisa lewati tanpa dipaksa download. Pilihan "Cuma Baca" diingat.
  useEffect(() => {
    let cancelled = false;
    const askToastId = 'philia-builtin-dicts-ask';
    const installToastId = 'philia-builtin-dicts';
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          await cleanupRetiredBuiltinDictionaries();
          if (isBuiltinInstallDeclined()) return;
          const pending = await hasPendingBuiltinDictionaries({ lang: 'ja' });
          if (!pending || cancelled) return;
          const startInstall = async () => {
            toast.dismiss(askToastId);
            try {
              setBuiltinInstallDeclined(false);
              toast.loading('Menyiapkan kamus bawaan...', { id: installToastId });
              let lastToastAt = 0;
              const installed = await ensureBuiltinDictionaries(
                (p) => {
                  const now = Date.now();
                  if (!cancelled && now - lastToastAt > 450) {
                    lastToastAt = now;
                    toast.loading(p.message, { id: installToastId });
                  }
                },
                { force: true, lang: 'ja' }
              );
              if (cancelled) return;
              if (installed.length > 0) {
                toast.success('Kamus bawaan dimuat', {
                  id: installToastId,
                  duration: 4000,
                });
              } else {
                toast.dismiss(installToastId);
              }
            } catch {
              if (!cancelled) {
                toast.error(
                  'Gagal mengunduh kamus bawaan. Coba lagi dari Pengaturan → Kamus.',
                  { id: installToastId, duration: 5000 }
                );
              }
            }
          };
          toast.custom(
            () => (
              <div className="max-w-sm w-[calc(100vw-24px)] rounded-2xl border border-white/15 bg-[var(--bg-surface,#1e1f20)]/95 text-slate-100 shadow-2xl p-3.5 pointer-events-auto">
                <p className="text-[12.5px] font-extrabold">
                  Pasang kamus bawaan?
                </p>
                <p className="text-[11px] leading-snug text-slate-300 mt-1">
                  Jitendex JP-ID dan JLPT (±72 MB, sekali saja). Kalau cuma
                  mau baca, lewati aja.
                </p>
                <div className="flex items-center gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => void startInstall()}
                    className="flex-1 py-1.5 px-3 rounded-lg bg-[var(--accent,#a8c7fa)] hover:bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] text-[11px] font-extrabold cursor-pointer"
                  >
                    Pasang Kamus
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBuiltinInstallDeclined(true);
                      toast.dismiss(askToastId);
                    }}
                    className="flex-1 py-1.5 px-3 rounded-lg border border-white/15 text-slate-200 hover:bg-white/10 text-[11px] font-bold cursor-pointer"
                  >
                    Cuma Baca
                  </button>
                </div>
              </div>
            ),
            { id: askToastId, duration: 20000 }
          );
        } catch {
          // ignore
        }
      })();
    }, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const hasEnabledTermDict = useMemo(
    () => installedDicts.some((d) => d.enabled && d.termCount > 0),
    [installedDicts]
  );
  const isDictEnabled = dictPrefs.lookupTrigger !== 'off';

  useEffect(() => {
    if (dictPrefs.lookupTrigger !== 'off') {
      lastActiveDictTriggerRef.current = dictPrefs.lookupTrigger;
    }
  }, [dictPrefs.lookupTrigger]);

  // Popup kamus Yomitan adalah satu-satunya popup lookup kata; popover
  const clearDictWordHighlight = useCallback(() => {
    for (const el of activeDictHighlightElsRef.current) {
      el.classList.remove('jp-dict-active-word');
    }
    activeDictHighlightElsRef.current = [];
    activeDictHighlightRangeRef.current = null;
    try {
      const cssHighlights = (
        CSS as unknown as { highlights?: Map<string, unknown> }
      ).highlights;
      cssHighlights?.delete('philia-dict-active');
    } catch {
      // ignore if CSS Custom Highlight API unsupported
    }
    if (dictOwnedSelectionRef.current) {
      dictOwnedSelectionRef.current = false;
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        // ignore selection clear errors
      }
    }
  }, []);

  const getBlockId = useCallback((el: HTMLElement): number => {
    let id = blockIdMapRef.current.get(el);
    if (!id) {
      blockIdCounterRef.current += 1;
      id = blockIdCounterRef.current;
      blockIdMapRef.current.set(el, id);
    }
    return id;
  }, []);

  const findNearbyPictureSrc = useCallback(
    (blockEl: HTMLElement, articleEl: HTMLElement): string | undefined => {
      const readImgSrc = (root: Element | null): string | undefined => {
        if (!root) return undefined;
        const img =
          root.tagName === 'IMG'
            ? (root as HTMLImageElement)
            : root.querySelector<HTMLImageElement>('img[src]');
        const src = img?.currentSrc || img?.getAttribute('src') || '';
        if (!src || src.startsWith('data:image/svg')) return undefined;
        return src;
      };
      const inBlock = readImgSrc(blockEl);
      if (inBlock) return inBlock;
      let prev: Element | null = blockEl.previousElementSibling;
      for (let i = 0; i < 3 && prev && articleEl.contains(prev); i += 1) {
        const hit = readImgSrc(prev);
        if (hit) return hit;
        prev = prev.previousElementSibling;
      }
      let next: Element | null = blockEl.nextElementSibling;
      for (let i = 0; i < 3 && next && articleEl.contains(next); i += 1) {
        const hit = readImgSrc(next);
        if (hit) return hit;
        next = next.nextElementSibling;
      }
      // Fallback: nearest preceding illustration inside the current chapter
      const allImgs = articleEl.querySelectorAll<HTMLImageElement>('img[src]');
      let lastPreceding: string | undefined;
      for (const img of allImgs) {
        const src = img.currentSrc || img.getAttribute('src') || '';
        if (!src || src.startsWith('data:image/svg')) continue;
        const pos = img.compareDocumentPosition(blockEl);
        if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
          lastPreceding = src;
        }
      }
      if (lastPreceding) return lastPreceding;
      // Final fallback: novel cover (PNG/JPG/WebP/GIF)
      const cover = bookRef.current?.coverDataUrl || target.coverUrl || '';
      if (cover && !cover.startsWith('data:image/svg')) return cover;
      return undefined;
    },
    [target.coverUrl]
  );

  useEffect(() => {
    const syncAnki = () => setAnkiConfig(loadAnkiMiningConfig());
    window.addEventListener(ANKI_MINING_CONFIG_EVENT, syncAnki);
    return () => window.removeEventListener(ANKI_MINING_CONFIG_EVENT, syncAnki);
  }, []);

  const isPointInActiveHighlight = useCallback(
    (x: number, y: number, pad = 4): boolean => {
      for (const el of activeDictHighlightElsRef.current) {
        const rects = el.getClientRects();
        for (let i = 0; i < rects.length; i += 1) {
          const r = rects[i];
          if (
            x >= r.left - pad &&
            x <= r.right + pad &&
            y >= r.top - pad &&
            y <= r.bottom + pad
          ) {
            return true;
          }
        }
      }
      const range = activeDictHighlightRangeRef.current;
      if (range) {
        const rects = range.getClientRects();
        for (let i = 0; i < rects.length; i += 1) {
          const r = rects[i];
          if (
            x >= r.left - pad &&
            x <= r.right + pad &&
            y >= r.top - pad &&
            y <= r.bottom + pad
          ) {
            return true;
          }
        }
      }
      return false;
    },
    []
  );

  const closeDictLookup = useCallback(
    (markDismissClick = false) => {
      if (hoverLookupTimerRef.current !== null) {
        window.clearTimeout(hoverLookupTimerRef.current);
        hoverLookupTimerRef.current = null;
      }
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
      dictPopupHoverOpenedRef.current = false;
      lastLookedUpKeyRef.current = '';
      dictLookupSeqRef.current += 1;
      if (markDismissClick) {
        dictPopupDismissClickRef.current = Date.now();
      }
      activeDictLookupRef.current = null;
      clearDictWordHighlight();
      setActiveDictLookup(null);
    },
    [clearDictWordHighlight]
  );

  useEffect(() => {
    activeDictLookupRef.current = activeDictLookup;
  }, [activeDictLookup]);

  // Info & Status lama sudah dipensiunkan sepenuhnya.
  const runDictLookupAtPoint = useCallback(
    async (clientX: number, clientY: number, isHover = false) => {
      if (dictPrefs.lookupTrigger === 'off') return false;
      if (isHover && !hasEnabledTermDict) return false;
      const articleEl = articleRef.current;
      if (!articleEl) return false;
      if (!isHover) {
        const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
        if (!hit || !articleEl.contains(hit)) return false;
      } else if (
        activeDictLookupRef.current &&
        isPointInActiveHighlight(clientX, clientY, 4)
      ) {
        // Pointer masih di atas kata yang sedang aktif: jangan reset atau re-mount popup.
        return true;
      }
      const extracted = extractLookupTextAtPoint(
        clientX,
        clientY,
        articleEl,
        !isHover,
        dictPrefs.scanLength,
        dictPrefs.scanResolution ?? 'word'
      );
      if (!extracted) {
        return false;
      }
      const blockId = getBlockId(extracted.blockEl);
      const rawHoverKey = `${blockId}:${extracted.text.slice(0, 8)}:${extracted.startOffset}`;
      if (
        isHover &&
        activeDictLookupRef.current &&
        rawHoverKey === lastLookedUpKeyRef.current
      ) {
        return true;
      }
      const seq = (dictLookupSeqRef.current += 1);
      let res = await lookupWordInDictionaries(extracted.text, {
        maxResults: dictPrefs.maxResults,
      });
      if (dictLookupSeqRef.current !== seq) return true;
      if (isHover && res.entries.length === 0) return false;
      if (isHover) {
        const latest = hoverPointerRef.current;
        if (
          latest &&
          (Math.abs(latest.x - clientX) > 14 || Math.abs(latest.y - clientY) > 14)
        ) {
          return false;
        }
      }

      // Fallback jujur jika kamus offline belum terpasang / kata belum ada di kamus aktif
      if (!isHover && res.entries.length === 0) {
        const isJa = /[\u3040-\u30ff\u3400-\u9fff]/.test(extracted.text);
        const tokens = isJa ? tokenizeJapaneseText(extracted.text.slice(0, 16)) : [];
        const tok =
          tokens.find((t) => t.surface.trim().length > 0 && t.isWord) ??
          tokens[0];
        const surface = tok?.surface || extracted.text.slice(0, isJa ? 4 : 24);
        const lemma = tok?.lemma || surface;
        const reading = tok?.reading || surface;
        const fallbackMsg = tok?.meaning
          ? tok.meaning
          : !hasEnabledTermDict
            ? 'Kamus offline Jitendex JP-ID belum terpasang di perangkat ini. Buka ikon pengaturan (⚙) di kanan atas popup untuk memasangnya.'
            : 'Kata tidak ditemukan di kamus aktif.';
        res = {
          ...res,
          matchedText: surface,
          entries: [
            {
              expression: lemma,
              reading,
              matchedSurface: surface,
              dictId: 'philia-core',
              dictTitle: hasEnabledTermDict
                ? 'Core Lexicon (Philia)'
                : 'Kamus Dasar (Philia)',
              dictPriority: 0,
              tags: tok?.pos ? [tok.pos] : [],
              rules: [],
              score: 0,
              glossary: [fallbackMsg],
              display: {
                info: [],
                senses: [
                  {
                    tags: tok?.pos ? [tok.pos] : [],
                    glosses: [fallbackMsg],
                    notes: [],
                    examples: [],
                    xrefs: [],
                  },
                ],
                notes: [],
                examples: [],
                xrefs: [],
              },
              pitches: typeof tok?.pitchNum === 'number' ? [tok.pitchNum] : [],
              freqs: [],
            },
          ],
        };
      }
      const resolvedWord =
        res.matchedText ||
        res.entries[0]?.matchedSurface ||
        res.entries[0]?.expression ||
        extracted.text.slice(0, 6);
      const lookupKey = `${blockId}:${resolvedWord}:${extracted.startOffset}`;
      if (
        isHover &&
        activeDictLookupRef.current?.lookupKey === lookupKey
      ) {
        return true;
      }
      const matchedLen = Math.max(
        1,
        (res.matchedText || res.entries[0]?.matchedSurface || '').length
      );
      lastLookedUpKeyRef.current = lookupKey;
      clearDictWordHighlight();
      const matchedRange = extracted.getMatchedRange(matchedLen);
      const matchedTokens = extracted.getMatchedTokens(matchedLen);
      const shouldSelectMatched = dictPrefs.selectMatchedText !== false;
      if (shouldSelectMatched) {
        if (matchedTokens.length > 0) {
          for (const tok of matchedTokens) {
            tok.classList.add('jp-dict-active-word');
          }
          activeDictHighlightElsRef.current = matchedTokens;
        } else if (matchedRange) {
          try {
            const wHighlight = (
              window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }
            ).Highlight;
            const cssHighlights = (
              CSS as unknown as { highlights?: Map<string, unknown> }
            ).highlights;
            if (wHighlight && cssHighlights) {
              cssHighlights.set('philia-dict-active', new wHighlight(matchedRange));
            }
          } catch {
            // ignore if unsupported
          }
        }
        if (matchedRange) {
          try {
            const sel = window.getSelection();
            if (sel) {
              sel.removeAllRanges();
              sel.addRange(matchedRange.cloneRange());
              dictOwnedSelectionRef.current = true;
            }
          } catch {
            // ignore selection errors
          }
        }
      }
      activeDictHighlightRangeRef.current = matchedRange;

      let resolvedAnchor = extracted.anchorRect;
      const rangeRect = matchedRange?.getBoundingClientRect();
      if (rangeRect && (rangeRect.width > 0 || rangeRect.height > 0)) {
        resolvedAnchor = {
          top: rangeRect.top,
          left: rangeRect.left,
          bottom: rangeRect.bottom,
          width: Math.max(16, rangeRect.width),
        };
      }

      const topExpr = res.entries[0]?.expression;
      const existing = topExpr ? getWordVocabEntry(topExpr, topExpr) : undefined;
      const bookTitle = bookRef.current?.title || '';
      const chTitle =
        bookRef.current?.chapters?.[bookRef.current.currentChapter]?.title || '';
      const sourceTitle = [bookTitle, chTitle].filter(Boolean).join(' — ');
      const pictureSrc = findNearbyPictureSrc(extracted.blockEl, articleEl);
      dictPopupHoverOpenedRef.current = isHover;
      const nextLookup: ActiveDictLookup = {
        result: res,
        anchorRect: resolvedAnchor,
        selectedStatus: existing?.status,
        lookupKey,
        contextSentence: extracted.sentence,
        sourceTitle: sourceTitle || undefined,
        pictureSrc,
      };
      if (selectionClearTimerRef.current !== null) {
        window.clearTimeout(selectionClearTimerRef.current);
        selectionClearTimerRef.current = null;
      }
      setSelectedSentence('');
      setSelectedContextParagraph('');
      activeDictLookupRef.current = nextLookup;
      setActiveDictLookup(nextLookup);
      return true;
    },
    [
      dictPrefs.lookupTrigger,
      hasEnabledTermDict,
      dictPrefs.maxResults,
      dictPrefs.scanLength,
      dictPrefs.scanResolution,
      dictPrefs.selectMatchedText,
      clearDictWordHighlight,
      getBlockId,
      isPointInActiveHighlight,
      findNearbyPictureSrc,
    ]
  );

  useEffect(() => {
    if (!activeDictLookup) {
      clearDictWordHighlight();
    } else {
      if (selectionClearTimerRef.current !== null) {
        window.clearTimeout(selectionClearTimerRef.current);
        selectionClearTimerRef.current = null;
      }
      setSelectedSentence('');
      setSelectedContextParagraph('');
    }
  }, [activeDictLookup, clearDictWordHighlight]);

  useEffect(() => {
    return () => clearDictWordHighlight();
  }, [clearDictWordHighlight]);

  // Smoothly update Auto Track anchorRect when reader scrolls or window resizes
  const hasActiveDictLookup = activeDictLookup !== null;
  useEffect(() => {
    if (!hasActiveDictLookup || dictPrefs.popup.positionMode !== 'auto') return;
    let rafId = 0;

    const updateAnchor = () => {
      rafId = 0;
      const rangeRect = activeDictHighlightRangeRef.current?.getBoundingClientRect();
      const firstTokRect =
        activeDictHighlightElsRef.current[0]?.getBoundingClientRect();
      const rect =
        rangeRect && (rangeRect.width > 0 || rangeRect.height > 0)
          ? rangeRect
          : firstTokRect && (firstTokRect.width > 0 || firstTokRect.height > 0)
            ? firstTokRect
            : null;
      if (!rect) return;
      setActiveDictLookup((prev) => {
        if (!prev) return prev;
        if (
          Math.abs(prev.anchorRect.top - rect.top) < 4 &&
          Math.abs(prev.anchorRect.left - rect.left) < 4 &&
          Math.abs(prev.anchorRect.bottom - rect.bottom) < 4
        ) {
          return prev;
        }
        return {
          ...prev,
          anchorRect: {
            top: rect.top,
            left: rect.left,
            bottom: rect.bottom,
            width: Math.max(16, rect.width),
          },
        };
      });
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateAnchor);
    };

    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [hasActiveDictLookup, dictPrefs.popup.positionMode]);

  useEffect(() => {
    if (showSettings && settingsTab === 'dict') {
      setDictPreviewDismissed(false);
      setMobileDictPreviewOpen(false);
    } else {
      setMobileDictPreviewOpen(false);
    }
  }, [showSettings, settingsTab]);

  const handleToggleDictEnabled = useCallback(() => {
    setDictPrefs((prev) => {
      const turningOff = prev.lookupTrigger !== 'off';
      if (turningOff) {
        lastActiveDictTriggerRef.current = prev.lookupTrigger;
        const next: DictPrefs = { ...prev, lookupTrigger: 'off' };
        saveDictPrefs(next);
        closeDictLookup(false);
        toast('Kamus dimatikan', { duration: 1500 });
        return next;
      }
      const next: DictPrefs = {
        ...prev,
        lookupTrigger: lastActiveDictTriggerRef.current || 'click',
      };
      saveDictPrefs(next);
      toast.success('Kamus aktif (klik kata untuk lihat arti)', {
        duration: 1800,
      });
      return next;
    });
  }, [closeDictLookup]);

  useEffect(() => {
    if (dictPrefs.lookupTrigger === 'off') {
      closeDictLookup(false);
    }
  }, [dictPrefs.lookupTrigger, closeDictLookup]);

  // Hover / Activation Key: tutup popup otomatis hanya saat kursor keluar
  // dari kata, koridor jembatan, DAN popup — dan hanya jika mode hover bebas
  // ("none") atau keepPopupOpen dimatikan.
  useEffect(() => {
    if (!activeDictLookup || !dictPopupHoverOpenedRef.current) return;
    const isContinuousHover =
      dictPrefs.lookupTrigger === 'hover' || dictPrefs.activationKey === 'none';
    if (!isContinuousHover && dictPrefs.keepPopupOpen) {
      return;
    }
    if (
      dictPrefs.lookupTrigger !== 'hover' &&
      dictPrefs.lookupTrigger !== 'shift-hover' &&
      !dictPrefs.scanMiddleMouse
    ) {
      return;
    }
    const anchor = activeDictLookup.anchorRect;
    let lastX = -1;
    let lastY = -1;

    const isPointerSafe = (x: number, y: number, target: EventTarget | null) => {
      const popupEl = document.querySelector<HTMLElement>(
        '[data-reader-dict-popup="true"]'
      );
      if (target instanceof Node && popupEl?.contains(target)) return true;
      const elAtPoint = document.elementFromPoint(x, y) as HTMLElement | null;
      if (elAtPoint?.closest('[data-reader-dict-popup="true"]')) return true;

      // Anchor word expanded by 14px (covers Auto Track 12px OFFSET)
      if (
        x >= anchor.left - 14 &&
        x <= anchor.left + anchor.width + 14 &&
        y >= anchor.top - 14 &&
        y <= anchor.bottom + 14
      ) {
        return true;
      }

      if (isPointInActiveHighlight(x, y, 8)) return true;

      // Safe bridge corridor between anchor word and popup box so moving into popup never closes it
      if (popupEl) {
        const pr = popupEl.getBoundingClientRect();
        if (pr.width > 0 && pr.height > 0) {
          const anchorRight = anchor.left + anchor.width;
          const pad = 16;
          // Vertical gap (horizontal writing mode: popup below or above word)
          const minX = Math.min(anchor.left, pr.left) - pad;
          const maxX = Math.max(anchorRight, pr.right) + pad;
          if (x >= minX && x <= maxX) {
            if (pr.top >= anchor.bottom && y >= anchor.bottom - 8 && y <= pr.top + 8) {
              return true;
            }
            if (pr.bottom <= anchor.top && y >= pr.bottom - 8 && y <= anchor.top + 8) {
              return true;
            }
          }
          // Horizontal gap (vertical writing mode: popup left or right of word)
          const minY = Math.min(anchor.top, pr.top) - pad;
          const maxY = Math.max(anchor.bottom, pr.bottom) + pad;
          if (y >= minY && y <= maxY) {
            if (pr.left >= anchorRight && x >= anchorRight - 8 && x <= pr.left + 8) {
              return true;
            }
            if (pr.right <= anchor.left && x >= pr.right - 8 && x <= anchor.left + 8) {
              return true;
            }
          }
        }
      }

      return false;
    };

    const onMove = (e: MouseEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (isPointerSafe(e.clientX, e.clientY, e.target)) {
        if (hoverCloseTimerRef.current !== null) {
          window.clearTimeout(hoverCloseTimerRef.current);
          hoverCloseTimerRef.current = null;
        }
        return;
      }
      if (hoverCloseTimerRef.current === null) {
        hoverCloseTimerRef.current = window.setTimeout(() => {
          hoverCloseTimerRef.current = null;
          if (!isPointerSafe(lastX, lastY, null)) {
            closeDictLookup(false);
          }
        }, 150);
      }
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMove);
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
    };
  }, [
    activeDictLookup,
    dictPrefs.lookupTrigger,
    dictPrefs.activationKey,
    dictPrefs.scanMiddleMouse,
    dictPrefs.keepPopupOpen,
    closeDictLookup,
    isPointInActiveHighlight,
  ]);

  useEffect(() => {
    const modifierScanEnabled =
      dictPrefs.lookupTrigger === 'shift-hover' ||
      dictPrefs.lookupTrigger === 'hover';
    const middleScanEnabled = Boolean(dictPrefs.scanMiddleMouse);
    if (
      !hasEnabledTermDict ||
      dictPrefs.lookupTrigger === 'off' ||
      (!modifierScanEnabled && !middleScanEnabled)
    ) {
      return;
    }
    const root = readerRootRef.current;
    if (!root) return;

    const activationKey = dictPrefs.activationKey || 'Shift';
    const isMouseActivation = activationKey.startsWith('mouse-');
    const targetMouseBtn = isMouseActivation ? Number(activationKey.slice(6)) : -1;
    const isNoKeyMode =
      modifierScanEnabled &&
      (dictPrefs.lookupTrigger === 'hover' || activationKey === 'none');

    const normalizeKey = (k: string) => (k === ' ' ? 'Space' : k);

    const isMiddleHeld = (ev?: MouseEvent): boolean =>
      pressedMouseBtnsRef.current.has(1) || Boolean(ev && (ev.buttons & 4) !== 0);

    const isModifierHeld = (ev?: MouseEvent): boolean => {
      if (!modifierScanEnabled) return false;
      if (isNoKeyMode) return true;
      if (isMouseActivation) {
        if (pressedMouseBtnsRef.current.has(targetMouseBtn)) return true;
        if (ev) {
          if (targetMouseBtn === 1 && (ev.buttons & 4) !== 0) return true;
          if (targetMouseBtn === 2 && (ev.buttons & 2) !== 0) return true;
          if (targetMouseBtn === 3 && (ev.buttons & 8) !== 0) return true;
          if (targetMouseBtn === 4 && (ev.buttons & 16) !== 0) return true;
        }
        return false;
      }
      if (pressedKeysRef.current.has(activationKey)) return true;
      if (ev) {
        if (activationKey === 'Shift' && ev.shiftKey) return true;
        if (activationKey === 'Control' && ev.ctrlKey) return true;
        if (activationKey === 'Alt' && ev.altKey) return true;
        if (activationKey === 'Meta' && ev.metaKey) return true;
      }
      return false;
    };

    const isActivationHeld = (ev?: MouseEvent): boolean =>
      (middleScanEnabled && isMiddleHeld(ev)) || isModifierHeld(ev);

    const isPointerInsidePopup = (x: number, y: number): boolean => {
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      return Boolean(el?.closest('[data-reader-dict-popup="true"]'));
    };

    const onAnyMove = (e: MouseEvent) => {
      hoverPointerRef.current = { x: e.clientX, y: e.clientY };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = normalizeKey(e.key);
      pressedKeysRef.current.add(k);
      if (!modifierScanEnabled || isNoKeyMode || isMouseActivation || k !== activationKey) {
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const latest = hoverPointerRef.current;
      if (!latest) return;
      const elNow = document.elementFromPoint(latest.x, latest.y) as HTMLElement | null;
      if (
        !elNow ||
        elNow.closest('[data-reader-dict-popup="true"], button, a, input') ||
        !articleRef.current?.contains(elNow)
      ) {
        return;
      }
      void runDictLookupAtPoint(latest.x, latest.y, true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = normalizeKey(e.key);
      pressedKeysRef.current.delete(k);
      if (
        modifierScanEnabled &&
        !isNoKeyMode &&
        !isMouseActivation &&
        k === activationKey &&
        !dictPrefs.keepPopupOpen &&
        !isActivationHeld()
      ) {
        const latest = hoverPointerRef.current;
        if (activeDictLookupRef.current && (!latest || !isPointerInsidePopup(latest.x, latest.y))) {
          closeDictLookup(false);
        }
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      pressedMouseBtnsRef.current.add(e.button);
      const isScanMouseBtn =
        (middleScanEnabled && e.button === 1) ||
        (modifierScanEnabled && isMouseActivation && e.button === targetMouseBtn);
      if (!isScanMouseBtn) return;
      const t = e.target as HTMLElement | null;
      if (
        !t ||
        t.closest('[data-reader-dict-popup="true"], button, a, input') ||
        !articleRef.current?.contains(t)
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      hoverPointerRef.current = { x: e.clientX, y: e.clientY };
      void runDictLookupAtPoint(e.clientX, e.clientY, true);
    };

    const onMouseUp = (e: MouseEvent) => {
      pressedMouseBtnsRef.current.delete(e.button);
      const wasScanMouseBtn =
        (middleScanEnabled && e.button === 1) ||
        (modifierScanEnabled && isMouseActivation && e.button === targetMouseBtn);
      if (wasScanMouseBtn && !dictPrefs.keepPopupOpen && !isActivationHeld()) {
        if (activeDictLookupRef.current && !isPointerInsidePopup(e.clientX, e.clientY)) {
          closeDictLookup(false);
        }
      }
    };

    const onPreventMouseDefault = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || t.closest('[data-reader-dict-popup="true"], input, textarea')) return;
      if (!articleRef.current?.contains(t)) return;
      if (
        e.type === 'contextmenu' &&
        modifierScanEnabled &&
        isMouseActivation &&
        targetMouseBtn === 2
      ) {
        e.preventDefault();
      } else if (e.type === 'auxclick') {
        const shouldBlockAux =
          (middleScanEnabled && e.button === 1) ||
          (modifierScanEnabled && isMouseActivation && e.button === targetMouseBtn);
        if (shouldBlockAux) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    };

    const onWindowBlur = () => {
      pressedKeysRef.current.clear();
      pressedMouseBtnsRef.current.clear();
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isActivationHeld(e)) {
        if (hoverLookupTimerRef.current !== null) {
          window.clearTimeout(hoverLookupTimerRef.current);
          hoverLookupTimerRef.current = null;
        }
        return;
      }
      const t = e.target as HTMLElement | null;
      if (
        !t ||
        t.closest('[data-reader-dict-popup="true"], button, a, input') ||
        !articleRef.current?.contains(t)
      ) {
        if (hoverLookupTimerRef.current !== null) {
          window.clearTimeout(hoverLookupTimerRef.current);
          hoverLookupTimerRef.current = null;
        }
        return;
      }
      if (
        activeDictLookupRef.current &&
        isPointInActiveHighlight(e.clientX, e.clientY, 4)
      ) {
        if (hoverLookupTimerRef.current !== null) {
          window.clearTimeout(hoverLookupTimerRef.current);
          hoverLookupTimerRef.current = null;
        }
        return;
      }
      if (hoverLookupTimerRef.current !== null) {
        window.clearTimeout(hoverLookupTimerRef.current);
      }
      const cx = e.clientX;
      const cy = e.clientY;
      hoverLookupTimerRef.current = window.setTimeout(() => {
        hoverLookupTimerRef.current = null;
        const latest = hoverPointerRef.current;
        if (!latest || Math.abs(latest.x - cx) > 6 || Math.abs(latest.y - cy) > 6) {
          return;
        }
        const elNow = document.elementFromPoint(latest.x, latest.y) as HTMLElement | null;
        if (
          !elNow ||
          elNow.closest('[data-reader-dict-popup="true"], button, a, input') ||
          !articleRef.current?.contains(elNow)
        ) {
          return;
        }
        if (
          activeDictLookupRef.current &&
          isPointInActiveHighlight(latest.x, latest.y, 4)
        ) {
          return;
        }
        void runDictLookupAtPoint(latest.x, latest.y, true);
      }, 80);
    };
    window.addEventListener('mousemove', onAnyMove, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('mouseup', onMouseUp, true);
    window.addEventListener('blur', onWindowBlur);
    root.addEventListener('mousemove', onMouseMove, { passive: true });
    root.addEventListener('auxclick', onPreventMouseDefault, true);
    root.addEventListener('contextmenu', onPreventMouseDefault, true);
    return () => {
      window.removeEventListener('mousemove', onAnyMove);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('mouseup', onMouseUp, true);
      window.removeEventListener('blur', onWindowBlur);
      root.removeEventListener('mousemove', onMouseMove);
      root.removeEventListener('auxclick', onPreventMouseDefault, true);
      root.removeEventListener('contextmenu', onPreventMouseDefault, true);
      if (hoverLookupTimerRef.current !== null) {
        window.clearTimeout(hoverLookupTimerRef.current);
        hoverLookupTimerRef.current = null;
      }
    };
  }, [
    hasEnabledTermDict,
    dictPrefs.lookupTrigger,
    dictPrefs.activationKey,
    dictPrefs.scanMiddleMouse,
    dictPrefs.keepPopupOpen,
    runDictLookupAtPoint,
    isPointInActiveHighlight,
    closeDictLookup,
  ]);

  const sendAudioControl = useCallback(
    (action: AudioFocusControlRequest['action'], value?: number) => {
      audioControlSeqRef.current += 1;
      setAudioControlRequest({ id: audioControlSeqRef.current, action, value });
    },
    []
  );

  const speakableSyncBlocks = useMemo(
    () => annotatedBook.syncBlocks.filter((b) => b.speechWeight > 0),
    [annotatedBook.syncBlocks]
  );

  useEffect(() => {
    setAudioFocusSourceManual(false);
  }, [book?.storageKey]);

  useEffect(() => {
    if (!audioTrackingState) return;
    if (audioTrackingState.subtitleCuesCount === 0) {
      if (audioFocusSource !== 'epub') setAudioFocusSource('epub');
      return;
    }
    if (!audioFocusSourceManual) {
      const preferred: 'epub' | 'subtitle' =
        audioTrackingState.subtitleMatchedCount < 3 ? 'subtitle' : 'epub';
      if (audioFocusSource !== preferred) {
        setAudioFocusSource(preferred);
      }
    }
  }, [audioTrackingState, audioFocusSource, audioFocusSourceManual]);

  const focusEpubView = useMemo(() => {
    if (speakableSyncBlocks.length === 0) {
      return {
        activePos: -1,
        items: [] as Array<{ pos: number; block: SyncParagraphMeta }>,
      };
    }
    const tgt = audioTrackingState?.activeTarget;
    let activePos = -1;
    if (tgt) {
      activePos = speakableSyncBlocks.findIndex(
        (b) =>
          b.chapterIndex === tgt.chapterIndex && b.paraIndex === tgt.paraIndex
      );
    }
    if (activePos < 0 && book) {
      activePos = speakableSyncBlocks.findIndex(
        (b) => b.chapterIndex === book.currentChapter
      );
    }
    if (activePos < 0) activePos = 0;
    const start = Math.max(0, activePos - 2);
    const end = Math.min(speakableSyncBlocks.length, activePos + 3);
    const items: Array<{ pos: number; block: SyncParagraphMeta }> = [];
    for (let p = start; p < end; p++) {
      items.push({ pos: p, block: speakableSyncBlocks[p] });
    }
    return { activePos, items };
  }, [speakableSyncBlocks, audioTrackingState?.activeTarget, book]);

  const displayFocusEpubView = useMemo(() => {
    if (!isWordMarkerActive) {
      return focusEpubView;
    }
    return {
      activePos: focusEpubView.activePos,
      items: focusEpubView.items.map(({ pos, block }) => ({
        pos,
        block: {
          ...block,
          html: annotateChapterHtmlWithTokens(block.html),
        },
      })),
    };
  }, [focusEpubView, isWordMarkerActive]);

  const chapterTitles = useMemo(
    () => book?.chapters.map((c) => c.title) ?? [],
    [book?.chapters]
  );
  const [jumpAudioRequest, setJumpAudioRequest] = useState<{
    id: number;
    chapterIndex: number;
    paraIndex: number;
    calibrate?: boolean;
  } | null>(null);
  const jumpRequestSeqRef = useRef(0);

  useEffect(() => {
    if (
      showAudioPanel ||
      audioFocusMode ||
      oneShotSpeakRequest ||
      jumpAudioRequest ||
      spotSyncRequest > 0
    ) {
      setAudioDockMounted(true);
    }
  }, [
    showAudioPanel,
    audioFocusMode,
    oneShotSpeakRequest,
    jumpAudioRequest,
    spotSyncRequest,
  ]);
  const prevTrackedDomElRef = useRef<HTMLElement | null>(null);
  const lastAutoFollowKeyRef = useRef('');

  const handleTrackingStateChange = useCallback(
    (nextState: AudioTrackingStatusPayload) => {
      setAudioTrackingState(nextState);
    },
    []
  );

  const isAudioClickable = Boolean(
    audioTrackingState &&
      audioTrackingState.liveTrackingEnabled &&
      audioTrackingState.clickToJump &&
      (audioTrackingState.hasAudiobookTracks ||
        audioTrackingState.activeTarget !== null)
  );

  const scrollToTrackedBlock = useCallback(
    (
      targetTrack: NonNullable<AudioTrackingStatusPayload['activeTarget']>,
      forceScroll = false
    ) => {
      const curBook = bookRef.current;
      if (!curBook || loadingBookRef.current) return;

      const mode = prefsRef.current.readingMode;
      const isVertical = prefsRef.current.writingMode === 'vertical';

      if (mode === 'vn') {
        if (targetTrack.chapterIndex !== curBook.currentChapter) {
          if (targetTrack.source === 'file' || forceScroll) {
            handleSwitchChapter(targetTrack.chapterIndex, {
              targetVnIndex: targetTrack.paraIndex,
            });
          }
          return;
        }
        const perStep = Math.max(1, prefsRef.current.vnParagraphsPerStep);
        const alignedVn = Math.max(
          0,
          Math.floor(targetTrack.paraIndex / perStep) * perStep
        );
        const curVn = vnIndexRef.current;
        if (
          targetTrack.paraIndex < curVn ||
          targetTrack.paraIndex >= curVn + perStep
        ) {
          vnIndexRef.current = alignedVn;
          setVnIndex(alignedVn);
          const chapLen = chapterParaLenRef.current;
          const ratio =
            chapLen > 1 ? Math.min(1, alignedVn / (chapLen - 1)) : 0;
          liveChapterRef.current = curBook.currentChapter;
          liveScrollRatioRef.current = ratio;
          setScrollPct(Math.round(ratio * 100));
          return;
        }
        const article = articleRef.current;
        const blockEl = article?.querySelector<HTMLElement>(
          `[data-sync-chapter="${targetTrack.chapterIndex}"][data-sync-para="${targetTrack.paraIndex}"]`
        );
        blockEl?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'nearest',
        });
        return;
      }

      if (restoringScrollRef.current && !forceScroll) return;
      const el = scrollContainerRef.current;
      const article = articleRef.current;
      if (!el || !article) return;

      const blockEl = article.querySelector<HTMLElement>(
        `[data-sync-chapter="${targetTrack.chapterIndex}"][data-sync-para="${targetTrack.paraIndex}"]`
      );
      if (!blockEl) {
        const win = chapterWindowRef.current;
        if (
          targetTrack.chapterIndex < win.start ||
          targetTrack.chapterIndex > win.end
        ) {
          handleSwitchChapter(targetTrack.chapterIndex);
        }
        return;
      }

      const vpRect = el.getBoundingClientRect();
      const blockRect = blockEl.getBoundingClientRect();

      if (mode === 'paginated') {
        if (isVertical) {
          const clientW = Math.max(
            200,
            Math.floor(vpRect.width) || el.clientWidth
          );
          const stride = Math.max(200, Math.round(clientW * 0.92));
          const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
          const curScrolled = Math.abs(el.scrollLeft);
          const inView =
            blockRect.right <= vpRect.right + 12 &&
            blockRect.left >= vpRect.left - 12;
          if (!inView || forceScroll) {
            const absFromRight = Math.max(
              0,
              vpRect.right - blockRect.right + curScrolled
            );
            const pageIdx = Math.max(
              0,
              Math.floor((absFromRight + 4) / stride)
            );
            const targetScrolled = Math.min(
              maxScroll,
              Math.max(0, pageIdx * stride)
            );
            if (Math.abs(curScrolled - targetScrolled) > 8) {
              userInteractedSinceRestoreRef.current = true;
              el.scrollTo({
                left: targetScrolled > 0 ? -targetScrolled : 0,
                behavior: 'auto',
              });
              syncProgressFromViewport(true);
            }
          }
          return;
        }

        const pageW = Math.max(
          200,
          effectivePagedWidthPx || Math.floor(vpRect.width) || el.clientWidth
        );
        const stride = pageW + PAGE_GAP;
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const inView =
          blockRect.left >= vpRect.left - 12 &&
          blockRect.right <= vpRect.right + 12;
        if (!inView || forceScroll) {
          const absLeft = Math.max(
            0,
            blockRect.left - vpRect.left + el.scrollLeft
          );
          const pageIdx = Math.max(0, Math.floor((absLeft + 4) / stride));
          const targetLeft = Math.min(maxScroll, Math.max(0, pageIdx * stride));
          if (Math.abs(el.scrollLeft - targetLeft) > 8) {
            userInteractedSinceRestoreRef.current = true;
            el.scrollTo({ left: targetLeft, behavior: 'auto' });
            syncProgressFromViewport(true);
          }
        }
        return;
      }

      if (isVertical) {
        const curScrolled = Math.abs(el.scrollLeft);
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const needScroll =
          forceScroll ||
          blockRect.right > vpRect.right - 24 ||
          blockRect.left < vpRect.left + Math.min(120, el.clientWidth * 0.22);
        if (needScroll) {
          const absFromRight = Math.max(
            0,
            vpRect.right - blockRect.right + curScrolled
          );
          const targetScrolled = Math.min(
            maxScroll,
            Math.max(0, Math.round(absFromRight - el.clientWidth * 0.25))
          );
          userInteractedSinceRestoreRef.current = true;
          el.scrollTo({
            left: targetScrolled > 0 ? -targetScrolled : 0,
            behavior: 'smooth',
          });
        }
        return;
      }

      const needScroll =
        forceScroll ||
        blockRect.top < vpRect.top + 36 ||
        blockRect.bottom > vpRect.bottom - 48;
      if (needScroll) {
        const targetTop = Math.max(
          0,
          Math.round(
            el.scrollTop + (blockRect.top - vpRect.top) - el.clientHeight * 0.3
          )
        );
        userInteractedSinceRestoreRef.current = true;
        el.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
    },
    [handleSwitchChapter, pagedWidthPx, syncProgressFromViewport]
  );

  const tryHandleWordClick = useCallback(
    (targetEl: HTMLElement): boolean => {
      if (!isWordMarkerActive || prefs.wordClickAction === 'off') {
        return false;
      }
      const tokEl = targetEl.closest<HTMLElement>('.jp-tok');
      if (!tokEl) return false;

      const surface = tokEl.dataset.jpW || tokEl.textContent || '';
      const lemma = tokEl.dataset.jpL || surface;
      const keyTarget = lemma || surface;

      if (prefs.wordClickAction === 'cycle') {
        const nextSt = cycleWordVocabStatus(keyTarget);
        const label =
          nextSt === 'known'
            ? 'Hafal'
            : nextSt === 'learning'
              ? 'Belajar'
              : 'Baru';
        toast.success(`「${keyTarget}」 → ${label}`, { duration: 1400 });
        return true;
      }

      // Popover Info & Status lama sudah dipensiunkan. Lookup kata sekarang
      // sepenuhnya lewat popup kamus Yomitan (kalau kamus terpasang & aktif).
      return false;
    },
    [isWordMarkerActive, prefs.wordClickAction]
  );

  const handleArticlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      articlePointerRef.current = {
        x: e.clientX,
        y: e.clientY,
        dragged: false,
      };
    },
    []
  );

  const handleArticlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const st = articlePointerRef.current;
      if (st.dragged) return;
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 8) {
        st.dragged = true;
      }
    },
    []
  );

  const handleArticleClickForAudio = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const curSelText = window.getSelection()?.toString().trim() || '';
      if (
        !dictOwnedSelectionRef.current &&
        articlePointerRef.current.dragged &&
        curSelText.length > 0
      ) {
        return;
      }
      // Klik yang baru saja dipakai untuk menutup popup jangan memicu lookup lagi.
      if (Date.now() - dictPopupDismissClickRef.current < 600) {
        dictPopupDismissClickRef.current = 0;
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (!targetEl) return;
      if (
        targetEl.closest(
          'a, button, input, select, textarea, summary, label'
        )
      ) {
        return;
      }
      if (!calibrateClickMode && !e.shiftKey) {
        // Saat Kamus ON, 1x klik kiri (Desktop) atau 1x tap (Mobile) selalu memicu lookup.
        const shouldLookupOnTap =
          isDictEnabled && prefs.wordClickAction !== 'cycle';
        if (shouldLookupOnTap) {
          if (dictOwnedSelectionRef.current) {
            dictOwnedSelectionRef.current = false;
            try {
              window.getSelection()?.removeAllRanges();
            } catch {
              // ignore
            }
          }
          if (
            extractLookupTextAtPoint(
              e.clientX,
              e.clientY,
              articleRef.current,
              true,
              dictPrefs.scanLength,
              dictPrefs.scanResolution ?? 'word'
            )
          ) {
            void runDictLookupAtPoint(e.clientX, e.clientY, false);
            e.stopPropagation();
            return;
          }
        }
        if (tryHandleWordClick(targetEl)) {
          e.stopPropagation();
          return;
        }
      }
      if ((!isAudioClickable && !calibrateClickMode) || !book) return;
      const block = targetEl.closest<HTMLElement>(
        '[data-sync-chapter][data-sync-para]'
      );
      if (!block) return;
      const chIdx = Number(block.dataset.syncChapter);
      const pIdx = Number(block.dataset.syncPara);
      if (!Number.isFinite(chIdx) || !Number.isFinite(pIdx)) return;

      const isCalibrate = e.shiftKey || calibrateClickMode;
      if (calibrateClickMode) {
        setCalibrateClickMode(false);
      }

      userInteractedSinceRestoreRef.current = true;
      jumpRequestSeqRef.current += 1;
      setJumpAudioRequest({
        id: jumpRequestSeqRef.current,
        chapterIndex: chIdx,
        paraIndex: pIdx,
        calibrate: isCalibrate,
      });
    },
    [
      isAudioClickable,
      calibrateClickMode,
      book,
      tryHandleWordClick,
      isDictEnabled,
      dictPrefs.scanLength,
      dictPrefs.scanResolution,
      prefs.wordClickAction,
      runDictLookupAtPoint,
    ]
  );

  const handleJumpFocusBlock = useCallback(
    (chIdx: number, paraIdx: number) => {
      if (window.getSelection()?.toString().trim()) return;
      userInteractedSinceRestoreRef.current = true;
      jumpRequestSeqRef.current += 1;
      setJumpAudioRequest({
        id: jumpRequestSeqRef.current,
        chapterIndex: chIdx,
        paraIndex: paraIdx,
      });
    },
    []
  );

  const handleCloseAudioFocusMode = useCallback(() => {
    setAudioFocusMode(false);
    const tgt = audioTrackingState?.activeTarget;
    if (tgt) {
      window.setTimeout(() => {
        scrollToTrackedBlock(tgt, true);
      }, 60);
    }
  }, [audioTrackingState?.activeTarget, scrollToTrackedBlock]);

  useEffect(() => {
    const prevEl = prevTrackedDomElRef.current;
    if (prevEl) {
      prevEl.classList.remove('jp-audio-tracking-active');
      prevTrackedDomElRef.current = null;
    }

    if (loadingBook || !book || audioFocusMode) {
      lastAutoFollowKeyRef.current = '';
      return;
    }

    const targetTrack = audioTrackingState?.liveTrackingEnabled
      ? audioTrackingState.activeTarget
      : null;

    if (!targetTrack) {
      lastAutoFollowKeyRef.current = '';
      return;
    }

    const article = articleRef.current;
    if (article) {
      let blockEl = article.querySelector<HTMLElement>(
        `[data-sync-chapter="${targetTrack.chapterIndex}"][data-sync-para="${targetTrack.paraIndex}"]`
      );
      if (!blockEl) {
        // Jaga-jaga kalau nomor bab dari dock beda dengan bab yang tampil:
        // cari berdasarkan nomor paragraf saja.
        blockEl = article.querySelector<HTMLElement>(
          `[data-sync-para="${targetTrack.paraIndex}"]`
        );
      }
      if (blockEl) {
        blockEl.classList.add('jp-audio-tracking-active');
        prevTrackedDomElRef.current = blockEl;
      }
    }

    const autoFollowKey =
      audioTrackingState?.autoFollow && audioTrackingState.isPlaying
        ? `${targetTrack.source}:${targetTrack.chapterIndex}:${targetTrack.paraIndex}`
        : '';

    if (!autoFollowKey) {
      lastAutoFollowKeyRef.current = '';
      return;
    }

    if (autoFollowKey !== lastAutoFollowKeyRef.current) {
      if (
        prefs.readingMode === 'vn' &&
        targetTrack.chapterIndex !== book.currentChapter &&
        targetTrack.source === 'file'
      ) {
        scrollToTrackedBlock(targetTrack, false);
        return;
      }
      lastAutoFollowKeyRef.current = autoFollowKey;
      scrollToTrackedBlock(targetTrack, false);
    }
  }, [
    loadingBook,
    book?.storageKey,
    book?.currentChapter,
    audioFocusMode,
    audioTrackingState,
    vnIndex,
    prefs.readingMode,
    prefs.writingMode,
    prefs.vnDisplayStyle,
    prefs.vnParagraphsPerStep,
    scrollToTrackedBlock,
  ]);

  const activeSlideItem = useMemo(() => {
    if (prefs.bgMode !== 'slideshow' || slideshowSlides.length === 0) {
      return null;
    }
    const idx = Math.min(slideshowSlides.length - 1, Math.max(0, slideshowIndex));
    return slideshowSlides[idx] ?? null;
  }, [prefs.bgMode, slideshowSlides, slideshowIndex]);

  const activeSlideUrl = activeSlideItem?.resolvedUrl ?? '';

  // Auto-advance timer & preload next photo when Slideshow is active
  useEffect(() => {
    if (
      prefs.bgMode !== 'slideshow' ||
      slideshowSlides.length <= 1 ||
      slideshowPaused
    ) {
      return;
    }
    // Preload next candidate for seamless crossfade
    const nextIdx = (slideshowIndex + 1) % slideshowSlides.length;
    const nextUrl = slideshowSlides[nextIdx]?.resolvedUrl;
    if (nextUrl) {
      const preload = new Image();
      preload.src = nextUrl;
    }

    const intervalMs = Math.max(2, prefs.bgSlideshowIntervalSec) * 1000;
    const id = window.setInterval(() => {
      advanceSlide(1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [
    prefs.bgMode,
    prefs.bgSlideshowIntervalSec,
    prefs.bgSlideshowShuffle,
    slideshowSlides,
    slideshowIndex,
    slideshowPaused,
    slideshowTickToken,
    advanceSlide,
  ]);

  // Dual-layer smooth crossfade state machine for slideshow backgrounds
  useEffect(() => {
    if (!activeSlideUrl) {
      const cleared = { activeSlot: 'a' as const, slotAUrl: '', slotBUrl: '' };
      slideCrossfadeRef.current = cleared;
      setSlideCrossfade(cleared);
      return;
    }
    const prev = slideCrossfadeRef.current;
    const currentVisible =
      prev.activeSlot === 'a' ? prev.slotAUrl : prev.slotBUrl;
    if (currentVisible === activeSlideUrl) return;
    if (!currentVisible || prefs.bgSlideshowTransitionMs === 0) {
      const next = {
        activeSlot: 'a' as const,
        slotAUrl: activeSlideUrl,
        slotBUrl: '',
      };
      slideCrossfadeRef.current = next;
      setSlideCrossfade(next);
      return;
    }
    const targetSlot: 'a' | 'b' = prev.activeSlot === 'a' ? 'b' : 'a';
    const updated =
      targetSlot === 'a'
        ? { ...prev, slotAUrl: activeSlideUrl }
        : { ...prev, slotBUrl: activeSlideUrl };
    slideCrossfadeRef.current = updated;
    setSlideCrossfade(updated);
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setSlideCrossfade((cur) => {
          const next = { ...cur, activeSlot: targetSlot };
          slideCrossfadeRef.current = next;
          return next;
        });
      });
    });
    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [activeSlideUrl, prefs.bgSlideshowTransitionMs]);

  const resolvedRawBgUrl = useMemo(() => {
    if (prefs.bgMode === 'app') return appWallpaperUrl.trim();
    if (prefs.bgMode === 'custom') return prefs.bgImageUrl.trim();
    return '';
  }, [prefs.bgMode, appWallpaperUrl, prefs.bgImageUrl]);

  const bgMedia = useMemo(
    () => parseReaderBackgroundMedia(resolvedRawBgUrl),
    [resolvedRawBgUrl]
  );

  const safeBgUrl = useMemo(() => {
    if (prefs.bgMode === 'slideshow') {
      return activeSlideUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    }
    if (bgMedia.kind !== 'image') return '';
    return bgMedia.url.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }, [prefs.bgMode, activeSlideUrl, bgMedia]);

  const activeVideoSrc =
    bgMedia.kind === 'local-video'
      ? localVideoObjectUrl
      : bgMedia.kind === 'video'
        ? bgMedia.url
        : '';

  const isVideoBg =
    prefs.bgMode !== 'slideshow' &&
    ((bgMedia.kind === 'youtube' && Boolean(bgMedia.youtubeId)) ||
      Boolean(activeVideoSrc));

  const isSlideshowBg =
    prefs.bgMode === 'slideshow' && Boolean(activeSlideUrl);

  const hasActiveBg =
    isSlideshowBg || isVideoBg || (bgMedia.kind === 'image' && Boolean(safeBgUrl));

  const ytEmbedUrl = useMemo(() => {
    if (bgMedia.kind !== 'youtube' || !bgMedia.youtubeId) return '';
    return buildYouTubeBgEmbedUrl(bgMedia.youtubeId, true);
  }, [bgMedia.kind, bgMedia.youtubeId]);

  const sendYtPlayerCommand = useCallback(
    (func: string, args: unknown[] = []) => {
      const win = bgYtIframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    },
    []
  );

  const registerYtListening = useCallback(() => {
    const win = bgYtIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
      '*'
    );
  }, []);

  const syncYouTubeAudio = useCallback(
    (muted: boolean, volumePct: number) => {
      const ytVol = Math.min(100, Math.max(0, Math.round(volumePct)));
      if (muted || ytVol <= 0) {
        sendYtPlayerCommand('mute');
        return;
      }
      sendYtPlayerCommand('unMute');
      sendYtPlayerCommand('setVolume', [ytVol]);
      sendYtPlayerCommand('playVideo');
    },
    [sendYtPlayerCommand]
  );

  const applyLocalVideoAudio = useCallback(
    (
      vid: HTMLVideoElement,
      muted: boolean,
      volumePct: number,
      isLocalBlob: boolean
    ) => {
      const effectiveMuted = muted || volumePct <= 0;
      vid.muted = effectiveMuted;

      const clampedGain = Math.min(3, Math.max(0, volumePct / 100));
      const shouldUseBoost =
        isLocalBlob && !effectiveMuted && volumePct > 100;

      if (shouldUseBoost && bgAudioSourceVideoRef.current !== vid) {
        const Ctx =
          window.AudioContext ||
          (
            window as unknown as {
              webkitAudioContext?: typeof AudioContext;
            }
          ).webkitAudioContext;
        if (Ctx) {
          try {
            if (bgAudioCtxRef.current) {
              void bgAudioCtxRef.current.close().catch(() => {});
            }
            const ctx = new Ctx();
            const source = ctx.createMediaElementSource(vid);
            const gain = ctx.createGain();
            const limiter = ctx.createDynamicsCompressor();
            limiter.threshold.value = -6;
            limiter.knee.value = 18;
            limiter.ratio.value = 6;
            limiter.attack.value = 0.003;
            limiter.release.value = 0.2;

            gain.gain.value = clampedGain;
            source.connect(gain);
            gain.connect(limiter);
            limiter.connect(ctx.destination);

            bgAudioCtxRef.current = ctx;
            bgGainNodeRef.current = gain;
            bgAudioSourceVideoRef.current = vid;
          } catch {
            // Fall back cleanly to native HTMLVideoElement volume
          }
        }
      }

      if (bgAudioSourceVideoRef.current === vid && bgGainNodeRef.current) {
        vid.volume = 1;
        bgGainNodeRef.current.gain.value = effectiveMuted ? 0 : clampedGain;
        if (
          !effectiveMuted &&
          bgAudioCtxRef.current?.state === 'suspended'
        ) {
          void bgAudioCtxRef.current.resume().catch(() => {});
        }
      } else {
        vid.volume = effectiveMuted ? 0 : Math.min(1, clampedGain);
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      ytRetryTimersRef.current.forEach((id) => window.clearTimeout(id));
      ytRetryTimersRef.current = [];
      if (bgAudioCtxRef.current) {
        void bgAudioCtxRef.current.close().catch(() => {});
        bgAudioCtxRef.current = null;
        bgGainNodeRef.current = null;
        bgAudioSourceVideoRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (bgMedia.kind !== 'youtube') return;
    const onYtMessage = (event: MessageEvent) => {
      if (
        typeof event.origin === 'string' &&
        !event.origin.includes('youtube')
      ) {
        return;
      }
      let parsed: { event?: string } | null = null;
      if (typeof event.data === 'string') {
        try {
          parsed = JSON.parse(event.data) as { event?: string };
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        parsed = event.data as { event?: string };
      }
      if (!parsed) return;
      if (parsed.event === 'onReady' || parsed.event === 'initialDelivery') {
        syncYouTubeAudio(
          prefsRef.current.bgVideoMuted,
          prefsRef.current.bgVideoVolume
        );
      }
    };
    window.addEventListener('message', onYtMessage);
    return () => window.removeEventListener('message', onYtMessage);
  }, [bgMedia.kind, syncYouTubeAudio]);

  useEffect(() => {
    const vid = bgVideoRef.current;
    if (vid && activeVideoSrc) {
      applyLocalVideoAudio(
        vid,
        prefs.bgVideoMuted,
        prefs.bgVideoVolume,
        activeVideoSrc.startsWith('blob:')
      );
    }
    if (bgMedia.kind === 'youtube') {
      syncYouTubeAudio(prefs.bgVideoMuted, prefs.bgVideoVolume);
    }
  }, [
    bgMedia.kind,
    activeVideoSrc,
    prefs.bgVideoMuted,
    prefs.bgVideoVolume,
    applyLocalVideoAudio,
    syncYouTubeAudio,
  ]);

  const handleToggleVideoMute = useCallback(() => {
    const nextMuted = !prefsRef.current.bgVideoMuted;
    const nextVolume =
      !nextMuted && prefsRef.current.bgVideoVolume <= 0
        ? 100
        : prefsRef.current.bgVideoVolume;
    updatePrefs({ bgVideoMuted: nextMuted, bgVideoVolume: nextVolume });
    if (bgVideoRef.current && activeVideoSrc) {
      applyLocalVideoAudio(
        bgVideoRef.current,
        nextMuted,
        nextVolume,
        activeVideoSrc.startsWith('blob:')
      );
      if (!nextMuted && bgVideoRef.current.paused) {
        void bgVideoRef.current.play().catch(() => {});
      }
    }
    if (bgMedia.kind === 'youtube') {
      syncYouTubeAudio(nextMuted, nextVolume);
    }
  }, [
    bgMedia.kind,
    activeVideoSrc,
    updatePrefs,
    applyLocalVideoAudio,
    syncYouTubeAudio,
  ]);

  const handleChangeBgVideoVolume = useCallback(
    (rawVol: number) => {
      const isLocalBlob = bgMedia.kind === 'local-video';
      const maxVol = isLocalBlob ? 300 : 100;
      const clampedVol = Math.min(maxVol, Math.max(0, Math.round(rawVol)));
      const nextMuted = clampedVol <= 0;
      updatePrefs({
        bgVideoVolume: clampedVol,
        bgVideoMuted: nextMuted,
      });
      if (bgVideoRef.current && activeVideoSrc) {
        applyLocalVideoAudio(
          bgVideoRef.current,
          nextMuted,
          clampedVol,
          activeVideoSrc.startsWith('blob:')
        );
        if (!nextMuted && bgVideoRef.current.paused) {
          void bgVideoRef.current.play().catch(() => {});
        }
      }
      if (bgMedia.kind === 'youtube') {
        syncYouTubeAudio(nextMuted, clampedVol);
      }
    },
    [
      bgMedia.kind,
      activeVideoSrc,
      updatePrefs,
      applyLocalVideoAudio,
      syncYouTubeAudio,
    ]
  );

  const bgPositionCss =
    prefs.bgPosition === 'top'
      ? 'center top'
      : prefs.bgPosition === 'bottom'
        ? 'center bottom'
        : 'center center';
  const ytPositionTop =
    prefs.bgPosition === 'top'
      ? '38%'
      : prefs.bgPosition === 'bottom'
        ? '62%'
        : '50%';

  const customPalette = useMemo(
    () =>
      resolveCustomReaderPalette(
        prefs.customBgColor,
        prefs.customTextColor,
        effectiveTheme,
        globalDarkMode
      ),
    [prefs.customBgColor, prefs.customTextColor, effectiveTheme, globalDarkMode]
  );

  const novelPaperTextureClass =
    prefs.novelTexture === 'washi'
      ? 'jp-reader-paper-overlay jp-novel-paper-washi'
      : prefs.novelTexture === 'bunkobon'
        ? 'jp-reader-paper-overlay jp-novel-paper-bunkobon'
        : prefs.novelTexture === 'warm-grain'
          ? 'jp-reader-paper-overlay jp-novel-paper-warm-grain'
          : '';

  const activeSurfaceRgb = customPalette.hasCustomBg
    ? customPalette.rgb
    : themeStyle.surfaceRgb;
  const activeCardRgb = customPalette.hasCustomBg
    ? customPalette.cardRgb
    : themeStyle.cardRgb;
  const activeCardBorder = customPalette.hasCustomBg
    ? customPalette.borderColor
    : themeStyle.cardBorder;
  const activeCustomTextStyle: React.CSSProperties | undefined =
    customPalette.hasCustomText || customPalette.hasCustomBg
      ? { color: customPalette.textHex }
      : undefined;

  const articleGlassStyle: React.CSSProperties = useMemo(() => {
    const isDarkTheme = customPalette.isDark;
    if (prefs.cleanMode) {
      return {
        backgroundColor: 'transparent',
        border: 'none',
        borderRadius: 0,
        ...(activeCustomTextStyle ?? {}),
        textShadow:
          hasActiveBg && prefs.bgPanelOpacity <= 0 && isDarkTheme
            ? '0 1px 10px rgba(0, 0, 0, 0.85)'
            : 'none',
      };
    }
    if (!hasActiveBg) {
      return activeCustomTextStyle ?? {};
    }
    if (prefs.bgPanelOpacity > 0) {
      return {
        backgroundColor: `rgba(${activeSurfaceRgb}, ${(prefs.bgPanelOpacity / 100).toFixed(2)})`,
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        border: `1px solid ${activeCardBorder}`,
        borderRadius: '1.25rem',
        ...(activeCustomTextStyle ?? {}),
      };
    }
    return {
      backgroundColor: 'transparent',
      ...(activeCustomTextStyle ?? {}),
      textShadow: isDarkTheme ? '0 1px 10px rgba(0, 0, 0, 0.85)' : 'none',
    };
  }, [
    hasActiveBg,
    prefs.cleanMode,
    prefs.bgPanelOpacity,
    customPalette.isDark,
    activeSurfaceRgb,
    activeCardBorder,
    activeCustomTextStyle,
  ]);

  const vnCardStyle: React.CSSProperties | undefined = useMemo(() => {
    const isDarkTheme = customPalette.isDark;
    if (prefs.cleanMode) {
      return {
        backgroundColor: 'transparent',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        borderColor: 'transparent',
        boxShadow: 'none',
        ...(activeCustomTextStyle ?? {}),
        textShadow:
          hasActiveBg && prefs.bgPanelOpacity <= 0 && isDarkTheme
            ? '0 1px 10px rgba(0, 0, 0, 0.85)'
            : 'none',
      };
    }
    if (!hasActiveBg) {
      if (customPalette.hasCustomBg) {
        return {
          backgroundColor: customPalette.cardBgHex,
          borderColor: customPalette.borderColor,
          boxShadow: isDarkTheme
            ? '0 22px 54px -16px rgba(0, 0, 0, 0.72)'
            : '0 18px 42px -14px rgba(84, 58, 28, 0.16)',
          ...(activeCustomTextStyle ?? {}),
        };
      }
      return activeCustomTextStyle;
    }
    if (prefs.bgPanelOpacity > 0) {
      return {
        backgroundColor: `rgba(${activeCardRgb}, ${(prefs.bgPanelOpacity / 100).toFixed(2)})`,
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        borderColor: activeCardBorder,
        ...(activeCustomTextStyle ?? {}),
      };
    }
    return {
      backgroundColor: 'transparent',
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      borderColor: 'transparent',
      boxShadow: 'none',
      ...(activeCustomTextStyle ?? {}),
      textShadow: isDarkTheme ? '0 1px 10px rgba(0, 0, 0, 0.85)' : 'none',
    };
  }, [
    hasActiveBg,
    isVideoBg,
    prefs.cleanMode,
    prefs.bgPanelOpacity,
    customPalette.isDark,
    customPalette.hasCustomBg,
    customPalette.cardBgHex,
    customPalette.borderColor,
    activeCardRgb,
    activeCardBorder,
    activeCustomTextStyle,
  ]);

  const vnVisibleParagraphs = useMemo(() => {
    if (chapterParagraphs.length === 0) return [];
    // Mode VN selalu per-step (bukan tumpuk/continuous).
    return chapterParagraphs.slice(vnIndex, vnIndex + prefs.vnParagraphsPerStep);
  }, [chapterParagraphs, vnIndex, prefs.vnParagraphsPerStep]);

  const displayVnParagraphs = useMemo(() => {
    if (!isWordMarkerActive || prefs.readingMode !== 'vn') {
      return vnVisibleParagraphs;
    }
    return vnVisibleParagraphs.map((p) => ({
      ...p,
      html: annotateChapterHtmlWithTokens(p.html),
    }));
  }, [vnVisibleParagraphs, isWordMarkerActive, prefs.readingMode]);

  const wordColorStyleVars = useMemo<React.CSSProperties>(
    () => buildWordMarkerCssVars(prefs) as React.CSSProperties,
    [
      prefs.vocabColors,
      prefs.posColors,
      prefs.pitchColors,
      prefs.wordUnderlineThickness,
      prefs.wordUnderlineOffset,
      prefs.wordUnderlinePalette,
    ]
  );

  const wordColorDataProps = useMemo(
    () => ({
      'data-text-color-mode': prefs.textColorMode,
      'data-word-underline': prefs.wordUnderline ? 'true' : 'false',
      'data-color-particles': prefs.colorParticlesInVocab ? 'true' : 'false',
      'data-hide-known-furigana':
        isWordMarkerActive && prefs.hideKnownFurigana ? 'true' : 'false',
      'data-word-clickable':
        isWordMarkerActive && prefs.wordClickAction !== 'off' ? 'true' : 'false',
    }),
    [
      prefs.textColorMode,
      prefs.wordUnderline,
      prefs.colorParticlesInVocab,
      prefs.hideKnownFurigana,
      prefs.wordClickAction,
      isWordMarkerActive,
    ]
  );

  // Preserve visual scroll position when sliding tokenization window updates adjacent chapters
  useLayoutEffect(() => {
    const anchor = pendingTokenWindowAnchorRef.current;
    pendingTokenWindowAnchorRef.current = null;
    if (!anchor || restoringScrollRef.current) return;
    const el = scrollContainerRef.current;
    const article = articleRef.current;
    if (!el || !article) return;
    const sec = article.querySelector<HTMLElement>(
      `section[data-chapter-index="${anchor.chapterIndex}"]`
    );
    if (!sec) return;
    const vpRect = el.getBoundingClientRect();
    const secRect = sec.getBoundingClientRect();
    const isHScroll =
      prefsRef.current.writingMode === 'vertical' ||
      prefsRef.current.readingMode === 'paginated';
    const newOffset = isHScroll
      ? secRect.left - vpRect.left
      : secRect.top - vpRect.top;
    const delta = newOffset - anchor.offset;
    if (Math.abs(delta) > 1 && Math.abs(delta) < 1600) {
      if (isHScroll) {
        if (prefsRef.current.readingMode === 'paginated' && prefsRef.current.writingMode === 'horizontal') {
          const pageW = Math.max(
            200,
            pagedWidthPx || Math.floor(vpRect.width) || el.clientWidth
          );
          const stride = pageW + PAGE_GAP;
          const snapped = Math.round((el.scrollLeft + delta) / stride) * stride;
          el.scrollLeft = Math.max(0, snapped);
        } else {
          el.scrollLeft += delta;
        }
      } else {
        el.scrollTop += delta;
      }
    }
  }, [displayChapters, pagedWidthPx]);

  const lastVocabVersionRef = useRef<number>(-1);
  useLayoutEffect(() => {
    if (!isWordMarkerActive) return;
    const forceAll = lastVocabVersionRef.current !== vocabVersion;
    lastVocabVersionRef.current = vocabVersion;
    syncVocabTokensInContainer(articleRef.current, vocabMap, forceAll);
    syncVocabTokensInContainer(focusArticleRef.current, vocabMap, forceAll);
  }, [
    isWordMarkerActive,
    prefs.textColorMode,
    prefs.wordUnderline,
    prefs.readingMode,
    prefs.vnDisplayStyle,
    audioFocusMode,
    book?.currentChapter,
    vnIndex,
    displayChapters,
    displayVnParagraphs,
    displayFocusEpubView,
    vocabMap,
    vocabVersion,
  ]);

  const resolvedMaxWidthPx: number | null =
    prefs.maxWidth === 'full'
      ? null
      : prefs.maxWidth === 'custom'
        ? prefs.customMaxWidthPx
        : prefs.maxWidth === 'narrow'
          ? 544
          : prefs.maxWidth === 'wide'
            ? 928
            : 704;

  const resolvedVHeightPx: number | null =
    prefs.maxWidth === 'full' || prefs.maxWidth === 'wide'
      ? null
      : prefs.maxWidth === 'custom'
        ? Math.min(1000, Math.max(380, prefs.customMaxWidthPx))
        : prefs.maxWidth === 'narrow'
          ? 448
          : 608;

  const effectiveSliderWidthPx =
    resolvedMaxWidthPx ?? (prefs.writingMode === 'vertical' ? 1000 : 1600);
  const effectiveSliderVHeightPx = resolvedVHeightPx ?? 1000;

  const exactBookPct =
    readingProgressStats.totalChars > 0
      ? (
          (readingProgressStats.readChars / readingProgressStats.totalChars) *
          100
        ).toFixed(2)
      : '0.00';

  const widthClass =
    prefs.maxWidth === 'custom'
      ? ''
      : prefs.writingMode === 'vertical'
        ? `jp-vheight-${prefs.maxWidth}`
        : `jp-width-${prefs.maxWidth}`;
  const indentClass = prefs.indentParagraphs ? 'jp-indent-on' : '';
  const cleanClass = prefs.cleanMode ? 'jp-clean-mode' : '';
  const activeFontCss = useMemo(
    () => resolveReaderFontCss(prefs.fontFamily, customFonts),
    [prefs.fontFamily, customFonts]
  );
  const contentDirClass =
    prefs.writingMode === 'vertical'
      ? 'jp-writing-vertical'
      : 'jp-writing-horizontal';

  const isFullscreenOrZen = isFullscreen || zenMode;
  const hideChrome = isFullscreenOrZen || prefs.cleanMode;

  // Measure exact CSS multi-column page container width in Paginated mode
  useEffect(() => {
    if (loadingBook || !book || prefs.readingMode !== 'paginated') return;
    const el = scrollContainerRef.current;
    if (!el) return;

    const measure = () => {
      const exactW = Math.floor(el.getBoundingClientRect().width);
      if (exactW > 40) {
        setPagedWidthPx((prev) => (prev === exactW ? prev : exactW));
      }
    };

    measure();
    const raf = window.requestAnimationFrame(measure);
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [
    loadingBook,
    book?.storageKey,
    prefs.readingMode,
    prefs.writingMode,
    prefs.maxWidth,
    prefs.customMaxWidthPx,
    prefs.cleanMode,
    hasActiveBg,
    prefs.bgPanelOpacity,
    isFullscreenOrZen,
  ]);

  return createPortal(
    <div
      ref={readerRootRef}
      data-novel-reader="true"
      className={`fixed inset-0 z-[100] w-full h-[100dvh] flex flex-col overflow-hidden animate-modal-in ${themeStyle.shell}`}
      style={
        {
          '--reader-zoom': String(contentZoom),
          ...(customPalette.hasCustomBg ? { backgroundColor: customPalette.bgHex } : {}),
          ...(activeCustomTextStyle ?? {}),
          ...(readerAccent
            ? {
                '--color-sky-300': `color-mix(in oklab, ${readerAccent} 74%, white)`,
                '--color-sky-400': readerAccent,
                '--color-sky-500': `color-mix(in oklab, ${readerAccent} 88%, black)`,
                '--color-sky-600': `color-mix(in oklab, ${readerAccent} 76%, black)`,
              }
            : {}),
        } as React.CSSProperties
      }
      onDragStart={(e) => {
        const el = e.target as HTMLElement | null;
        if (el?.closest?.('img, svg')) {
          e.preventDefault();
          return;
        }
        internalDragRef.current = true;
      }}
      onDragEnd={() => {
        internalDragRef.current = false;
        setDraggingOver(false);
      }}
      onDragOver={(e) => {
        if (internalDragRef.current) return;
        const hasFiles = Array.from(e.dataTransfer?.types ?? []).includes(
          'Files'
        );
        if (!hasFiles) return;
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingOver(false);
      }}
      onDrop={(e) => {
        if (internalDragRef.current) {
          internalDragRef.current = false;
          setDraggingOver(false);
          return;
        }
        e.preventDefault();
        setDraggingOver(false);
        if (e.dataTransfer.files?.length) {
          void handleImportFiles(
            e.dataTransfer.files,
            bookRef.current ? 'add' : 'context'
          );
        }
      }}
    >
      {/* FULL-BLEED RESPONSIVE READER BACKGROUND LAYER (isolated GPU layer, non-blocking) */}
      {hasActiveBg && (
        <div
          aria-hidden="true"
          data-testid="reader-bg-layer"
          className="absolute inset-0 z-0 overflow-hidden pointer-events-none select-none [contain:strict] [isolation:isolate]"
        >
          {bgMedia.kind === 'youtube' && bgMedia.youtubeId ? (
            <div
              className="absolute inset-0 overflow-hidden pointer-events-none transition-opacity duration-200"
              style={{
                opacity: prefs.bgOpacity / 100,
                filter:
                  prefs.bgBlur > 0
                    ? `blur(${Math.min(prefs.bgBlur, 10)}px)`
                    : 'none',
                transform: 'translate3d(0, 0, 0)',
              }}
            >
              <iframe
                ref={bgYtIframeRef}
                src={ytEmbedUrl}
                title="Background Video Reader"
                allow="autoplay; encrypted-media; picture-in-picture"
                onLoad={() => {
                  registerYtListening();
                  syncYouTubeAudio(
                    prefsRef.current.bgVideoMuted,
                    prefsRef.current.bgVideoVolume
                  );
                  ytRetryTimersRef.current.forEach((id) =>
                    window.clearTimeout(id)
                  );
                  ytRetryTimersRef.current = [
                    window.setTimeout(() => {
                      registerYtListening();
                      syncYouTubeAudio(
                        prefsRef.current.bgVideoMuted,
                        prefsRef.current.bgVideoVolume
                      );
                    }, 600),
                    window.setTimeout(() => {
                      syncYouTubeAudio(
                        prefsRef.current.bgVideoMuted,
                        prefsRef.current.bgVideoVolume
                      );
                    }, 1600),
                  ];
                }}
                className="jp-reader-yt-cover"
                style={{ top: ytPositionTop }}
              />
            </div>
          ) : activeVideoSrc ? (
            <video
              ref={bgVideoRef}
              src={activeVideoSrc}
              autoPlay
              loop
              muted={prefs.bgVideoMuted}
              playsInline
              preload="auto"
              className="absolute -inset-8 w-[calc(100%+4rem)] h-[calc(100%+4rem)] object-cover pointer-events-none select-none transition-opacity duration-200"
              style={{
                objectPosition: bgPositionCss,
                filter:
                  prefs.bgBlur > 0
                    ? `blur(${Math.min(prefs.bgBlur, 10)}px)`
                    : 'none',
                opacity: prefs.bgOpacity / 100,
                transform: 'translate3d(0, 0, 0)',
              }}
            />
          ) : isSlideshowBg ? (
            <>
              {slideCrossfade.slotAUrl && (
                <div
                  className="absolute -inset-8 bg-cover bg-no-repeat"
                  style={{
                    backgroundImage: `url("${slideCrossfade.slotAUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`,
                    backgroundPosition: bgPositionCss,
                    filter:
                      prefs.bgBlur > 0
                        ? `blur(${Math.min(prefs.bgBlur, 18)}px)`
                        : 'none',
                    opacity:
                      slideCrossfade.activeSlot === 'a'
                        ? prefs.bgOpacity / 100
                        : 0,
                    transition: `opacity ${prefs.bgSlideshowTransitionMs}ms ease-in-out`,
                    transform: 'translate3d(0, 0, 0)',
                  }}
                />
              )}
              {slideCrossfade.slotBUrl && (
                <div
                  className="absolute -inset-8 bg-cover bg-no-repeat"
                  style={{
                    backgroundImage: `url("${slideCrossfade.slotBUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`,
                    backgroundPosition: bgPositionCss,
                    filter:
                      prefs.bgBlur > 0
                        ? `blur(${Math.min(prefs.bgBlur, 18)}px)`
                        : 'none',
                    opacity:
                      slideCrossfade.activeSlot === 'b'
                        ? prefs.bgOpacity / 100
                        : 0,
                    transition: `opacity ${prefs.bgSlideshowTransitionMs}ms ease-in-out`,
                    transform: 'translate3d(0, 0, 0)',
                  }}
                />
              )}
            </>
          ) : (
            <div
              className="absolute -inset-8 bg-cover bg-no-repeat transition-opacity duration-200"
              style={{
                backgroundImage: `url("${safeBgUrl}")`,
                backgroundPosition: bgPositionCss,
                filter:
                  prefs.bgBlur > 0
                    ? `blur(${Math.min(prefs.bgBlur, 18)}px)`
                    : 'none',
                opacity: prefs.bgOpacity / 100,
                transform: 'translate3d(0, 0, 0)',
              }}
            />
          )}
        </div>
      )}

      {/* Full-bleed edge-to-edge backdrop scrim in Clean Mode */}
      {prefs.cleanMode && hasActiveBg && prefs.bgPanelOpacity > 0 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-0 pointer-events-none transition-colors duration-200"
          style={{
            backgroundColor: `rgba(${activeSurfaceRgb}, ${(prefs.bgPanelOpacity / 100).toFixed(2)})`,
          }}
        />
      )}

      {/* Novel Paper & Book Texture Overlay Layer */}
      {prefs.novelTexture !== 'none' && (
        <div
          aria-hidden="true"
          data-paper-tone={customPalette.isDark ? 'dark' : 'light'}
          data-writing-mode={prefs.writingMode}
          className={`absolute inset-0 z-[1] pointer-events-none select-none jp-reader-paper-layer ${novelPaperTextureClass}`}
        />
      )}

      {/* Hidden file pickers */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".epub,.txt,.html,.htm,.xhtml"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleImportFiles(
              e.target.files,
              bookRef.current ? 'add' : 'context'
            );
          }
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={addBookInputRef}
        type="file"
        multiple
        accept=".epub,.txt,.html,.htm,.xhtml"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleImportFiles(e.target.files, 'add');
          }
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleRestoreLibraryBackup}
        className="hidden"
      />
      <input
        ref={bgFileInputRef}
        type="file"
        multiple
        accept="image/*,video/mp4,video/webm,video/ogg"
        onChange={handleUploadReaderBg}
        className="hidden"
      />
      <input
        ref={fontFileInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
        onChange={handleUploadCustomFont}
        className="hidden"
      />

      {/* Drag & drop overlay */}
      {draggingOver && (
        <div className="fixed inset-0 z-[120] bg-[var(--accent-soft,rgba(168,199,250,0.12))] backdrop-blur-sm border-4 border-dashed border-[var(--border-subtle,#333537)] flex items-center justify-center pointer-events-none">
          <div className="px-6 py-4 rounded-2xl bg-[#0b121c]/95 text-white font-bold text-sm shadow-2xl border border-[var(--border-subtle,#333537)]">
            Lepaskan file .EPUB / .TXT di sini untuk langsung membaca
          </div>
        </div>
      )}

      {/* FULLSCREEN / ZEN MODE FLOATING CONTROLS (Philia-safe, non-blocking) */}
      {isFullscreenOrZen && book && (
        <>
          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            title="Keluar Fullscreen (M)"
            className={`fixed top-[max(0.75rem,env(safe-area-inset-top))] z-[110] px-3 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 opacity-80 hover:opacity-100 backdrop-blur-md shadow-lg transition cursor-pointer ${
              aiTutorTarget ? 'right-3 md:left-3 md:right-auto' : 'right-3'
            } ${themeStyle.subtleBtn}`}
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Keluar Fullscreen</span>
          </button>

          <button
            type="button"
            onClick={
              prefs.writingMode === 'vertical'
                ? handleStepForward
                : handleStepBackward
            }
            aria-label={
              prefs.writingMode === 'vertical'
                ? 'Halaman Berikutnya'
                : 'Halaman Sebelumnya'
            }
            className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-3 z-[110] px-3.5 py-2.5 rounded-2xl border text-xs font-extrabold inline-flex items-center gap-1 opacity-75 active:opacity-100 hover:opacity-100 backdrop-blur-md shadow-lg transition cursor-pointer ${themeStyle.subtleBtn}`}
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{prefs.writingMode === 'vertical' ? 'Lanjut' : 'Prev'}</span>
          </button>

          <button
            type="button"
            onClick={
              prefs.writingMode === 'vertical'
                ? handleStepBackward
                : handleStepForward
            }
            aria-label={
              prefs.writingMode === 'vertical'
                ? 'Halaman Sebelumnya'
                : 'Halaman Berikutnya'
            }
            className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] z-[110] px-3.5 py-2.5 rounded-2xl border text-xs font-extrabold items-center gap-1 opacity-75 active:opacity-100 hover:opacity-100 backdrop-blur-md shadow-lg transition cursor-pointer ${
              aiTutorTarget
                ? 'hidden md:inline-flex md:left-28 md:right-auto'
                : 'right-3 inline-flex'
            } ${themeStyle.subtleBtn}`}
          >
            <span>{prefs.writingMode === 'vertical' ? 'Prev' : 'Lanjut'}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}

      {/* CLEAN MODE AMBIENT CONTROLS (Minimal Ttsu-style floating UI) */}
      {prefs.cleanMode && !isFullscreenOrZen && book && (
        <>
          <div
            data-testid="reader-clean-floating-bar"
            className={`fixed top-[max(0.5rem,env(safe-area-inset-top))] z-[106] opacity-25 hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200 flex items-center gap-1 ${
              aiTutorTarget ? 'right-3 md:left-3 md:right-auto' : 'right-3'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setSettingsTab('reading');
                setShowSettings((prev) => !prev);
                setShowToc(false);
                setShowBacklog(false);
                setShowAudioPanel(false);
              }}
              title="Atur Lebar Teks & Tampilan (S)"
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold backdrop-blur-md shadow-lg inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tampilan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTocTab('chapters');
                setShowToc((prev) => !prev);
                setShowSettings(false);
                setShowBacklog(false);
                setShowAudioPanel(false);
              }}
              title="Daftar Bab & Bookmark (C)"
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold backdrop-blur-md shadow-lg inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bab</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAudioPanel((prev) => !prev);
                setShowSettings(false);
                setShowToc(false);
                setShowBacklog(false);
              }}
              title="Audiobook & AI Narator (A)"
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold backdrop-blur-md shadow-lg inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
            >
              <Headphones className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updatePrefs({ cleanMode: false })}
              title="Tampilkan Toolbar Normal (Z / Esc)"
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold backdrop-blur-md shadow-lg inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
            >
              <X className="w-3.5 h-3.5" />
              <span>Keluar Clean</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setTocTab('chapters');
              setShowToc(true);
              setShowSettings(false);
              setShowBacklog(false);
              setShowAudioPanel(false);
            }}
            title="Klik untuk buka Daftar Bab & Bookmark"
            className={`fixed bottom-[max(0.45rem,env(safe-area-inset-bottom))] z-[104] px-2 py-0.5 rounded-md text-[11px] font-mono opacity-45 hover:opacity-95 transition-opacity cursor-pointer select-none ${
              aiTutorTarget
                ? 'hidden md:block md:left-5 md:right-auto'
                : 'right-3 sm:right-5'
            }`}
          >
            {readingProgressStats.readChars.toLocaleString('id-ID')} /{' '}
            {readingProgressStats.totalChars.toLocaleString('id-ID')}{' '}
            {exactBookPct}%
          </button>
        </>
      )}

      {/* TOP TOOLBAR — Ultra-clean Yatsu-style single row */}
      {!hideChrome && (
        <header
          className={`relative z-20 shrink-0 border-b pt-[max(0.45rem,env(safe-area-inset-top))] ${
            hasActiveBg
              ? themeStyle.toolbarGlass
              : themeStyle.toolbar
          }`}
        >
          <div className="min-h-[52px] px-3 sm:px-5 py-2 flex items-center justify-between gap-2 min-w-0">
            {/* Left: Back Pill + Book Title */}
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 max-w-[42vw] sm:max-w-[34vw] lg:max-w-[32vw]">
              <button
                type="button"
                onClick={() => void handleCloseReader()}
                className={`h-8 px-2.5 sm:px-3 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer shrink-0 ${themeStyle.subtleBtn}`}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Tutup</span>
              </button>

              <div className="min-w-0 flex-1">
                <div
                  className="text-xs sm:text-[13px] font-bold leading-tight truncate"
                  style={{
                    fontFamily:
                      "'Plus Jakarta Sans', 'Noto Sans JP', 'Yu Gothic UI', system-ui, sans-serif",
                  }}
                >
                  {book?.title || target.title}
                </div>
                <div className={`text-[10px] sm:text-[11px] truncate leading-tight mt-0.5 ${themeStyle.mutedText}`}>
                  {book ? (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span>
                        Bab {book.currentChapter + 1}/{book.chapters.length}
                      </span>
                      <span className="opacity-55">•</span>
                      <span>{readingProgressStats.bookPct}%</span>
                      {isNovelBookCompleted(book) && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] text-[9px] font-extrabold uppercase tracking-wider inline-flex items-center gap-0.5 leading-none">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                          <span>Tamat</span>
                        </span>
                      )}
                    </span>
                  ) : (
                    <span>Philia Reader</span>
                  )}
                </div>
              </div>
            </div>

            {/* Center: Mode Switcher + Writing Direction (Desktop / Tablet) */}
            {book && (
              <div className="hidden md:flex items-center gap-1.5 shrink-0">
                <div
                  className={`inline-flex items-center h-8 p-0.5 rounded-full border shrink-0 ${themeStyle.subtleBtn}`}
                >
                  {(
                    [
                      { id: 'scroll', shortLabel: 'Cont', label: 'Continuous' },
                      { id: 'paginated', shortLabel: 'Page', label: 'Page' },
                      { id: 'vn', shortLabel: 'VN', label: 'Mode VN' },
                    ] as const
                  ).map((rm) => (
                    <button
                      key={rm.id}
                      type="button"
                      onClick={() => updatePrefs({ readingMode: rm.id })}
                      className={`h-7 px-2.5 lg:px-3 rounded-full text-[11px] transition cursor-pointer ${
                        prefs.readingMode === rm.id
                          ? 'bg-current/[0.12] font-semibold opacity-100'
                          : 'opacity-65 hover:opacity-100 font-medium'
                      }`}
                    >
                      <span className="lg:hidden">{rm.shortLabel}</span>
                      <span className="hidden lg:inline">{rm.label}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updatePrefs({
                      writingMode:
                        prefs.writingMode === 'vertical'
                          ? 'horizontal'
                          : 'vertical',
                    })
                  }
                  title="Ganti arah baca: Horizontal / Vertikal (T)"
                  className={`inline-flex items-center justify-center leading-none whitespace-nowrap h-8 px-3 rounded-full border text-xs font-medium transition cursor-pointer shrink-0 ${
                    prefs.writingMode === 'vertical'
                      ? 'bg-current/[0.10] border-current/20 opacity-100'
                      : themeStyle.subtleBtn
                  }`}
                >
                  {prefs.writingMode === 'vertical' ? 'Vertikal' : 'Horizontal'}
                </button>
              </div>
            )}

            {/* Right: Timer + Yatsu ああ Theme Pill + Bab + Tampilan + ⋮ Menu */}
            <div className="flex items-center gap-1.5 shrink-0">
              {book && (
                <div className="hidden sm:inline-flex shrink-0">
                  <ReaderLiveTimerBadge
                    active={Boolean(book)}
                    resetToken={timerResetToken}
                    subscribe={subscribeLiveStats}
                    getSnapshot={getLiveStatsSnapshot}
                    onLog={handleLogTimerSession}
                  />
                </div>
              )}

              {/* Quick Yatsu-style ああ Theme Switcher */}
              <button
                type="button"
                aria-label="Tema baca"
                title="Pilih Tema Baca (Auto / Light / Ecru / Water / Gray / Dark / Black)"
                onClick={() => {
                  setShowThemePicker((prev) => !prev);
                  setShowMoreMenu(false);
                  setShowSettings(false);
                  setShowToc(false);
                  setShowBacklog(false);
                  setShowAudioPanel(false);
                }}
                className={`h-8 pl-1.5 pr-2 rounded-full border text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                  showThemePicker
                    ? 'border-[var(--border-subtle,#333537)] ring-1 ring-[var(--accent,#a8c7fa)]/40'
                    : ''
                } ${themeStyle.subtleBtn}`}
              >
                <span
                  style={{
                    backgroundColor: customPalette.hasCustomBg
                      ? customPalette.bgHex
                      : activeYatsuTheme.swatchBg,
                    color: customPalette.hasCustomBg
                      ? customPalette.textHex
                      : activeYatsuTheme.swatchText,
                    borderColor: activeYatsuTheme.swatchBorder,
                    fontFamily:
                      "'Noto Sans JP', 'Yu Gothic UI', system-ui, sans-serif",
                  }}
                  className="w-9 h-5 rounded-full text-[10px] font-bold inline-flex items-center justify-center leading-none border shrink-0"
                >
                  ああ
                </span>
                <span className="hidden xl:inline">
                  {isAutoReaderTheme && !customPalette.hasCustomBg
                    ? 'Auto'
                    : activeYatsuTheme.label}
                </span>
                <ChevronDown className="w-3 h-3 opacity-70 shrink-0" />
              </button>

              {/* Quick Kamus ON/OFF toggle (always visible on Desktop & Mobile) */}
              <button
                type="button"
                data-testid="reader-dict-toggle"
                aria-pressed={isDictEnabled}
                aria-label={isDictEnabled ? 'Matikan kamus popup' : 'Aktifkan kamus popup'}
                title={
                  isDictEnabled
                    ? 'Kamus aktif — klik kata untuk lihat arti (klik untuk matikan)'
                    : 'Kamus nonaktif (klik untuk aktifkan)'
                }
                onClick={handleToggleDictEnabled}
                style={
                  isDictEnabled
                    ? {
                        backgroundColor: 'var(--accent-soft, rgba(168, 199, 250, 0.14))',
                        color: 'var(--accent, #a8c7fa)',
                        borderColor: 'color-mix(in srgb, var(--accent, #a8c7fa) 38%, transparent)',
                      }
                    : undefined
                }
                className={`h-8 px-2 sm:px-2.5 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer shrink-0 ${
                  isDictEnabled ? '' : `${themeStyle.subtleBtn} opacity-75`
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline whitespace-nowrap">
                  {isDictEnabled ? 'Kamus ON' : 'Kamus OFF'}
                </span>
              </button>

              {book && (
                <button
                  type="button"
                  onClick={() => {
                    if (showToc && tocTab !== 'library') {
                      setShowToc(false);
                    } else {
                      setTocTab('chapters');
                      setShowToc(true);
                    }
                    setShowSettings(false);
                    setShowThemePicker(false);
                    setShowMoreMenu(false);
                    setShowBacklog(false);
                    setShowAudioPanel(false);
                  }}
                  title="Daftar Bab & Bookmark (C)"
                  className={`h-8 px-2.5 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer shrink-0 ${
                    showToc && tocTab !== 'library'
                      ? 'bg-current/[0.12] border-current/25 opacity-100'
                      : themeStyle.subtleBtn
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Bab</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowSettings((prev) => !prev);
                  setShowThemePicker(false);
                  setShowMoreMenu(false);
                  setShowToc(false);
                  setShowBacklog(false);
                  setShowAudioPanel(false);
                }}
                title="Pengaturan Baca, Mode VN & Background (S)"
                className={`h-8 px-2.5 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer shrink-0 ${
                  showSettings
                    ? 'bg-current/[0.12] border-current/25 opacity-100'
                    : themeStyle.subtleBtn
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tampilan</span>
              </button>

              {book && (
                <button
                  type="button"
                  data-testid="reader-header-ask-ai"
                  aria-label="Panel Tanya AI"
                  title="Buka / Tutup Panel Samping Tanya AI (seperti Gemini di Drive)"
                  onClick={() => {
                    if (aiTutorTarget) {
                      setAiTutorTarget(null);
                    } else {
                      aiTargetRangeRef.current = captureCurrentSelectionRange();
                      setAiTutorTarget({
                        sentence: selectedSentence.trim(),
                        contextParagraph: selectedContextParagraph,
                        token: Date.now(),
                      });
                      setSelectedSentence('');
                      setSelectedContextParagraph('');
                    }
                    setShowThemePicker(false);
                    setShowMoreMenu(false);
                  }}
                  className={`h-8 w-8 rounded-full border inline-flex items-center justify-center transition cursor-pointer shrink-0 ${
                    aiTutorTarget
                      ? 'bg-current/[0.12] border-current/25 opacity-100'
                      : themeStyle.subtleBtn
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                aria-label="Menu lainnya"
                title="Menu lainnya"
                onClick={() => {
                  setShowMoreMenu((prev) => !prev);
                  setShowThemePicker(false);
                  setShowSettings(false);
                  setShowToc(false);
                  setShowBacklog(false);
                  setShowAudioPanel(false);
                }}
                className={`relative h-8 w-8 rounded-full border inline-flex items-center justify-center transition cursor-pointer shrink-0 ${
                  showMoreMenu
                    ? 'bg-current/[0.12] border-current/25 opacity-100'
                    : audioPlaybackActive || prefs.cleanMode
                      ? 'border-current/20 bg-current/[0.08]'
                      : themeStyle.subtleBtn
                }`}
              >
                <MoreVertical className="w-4 h-4" />
                {audioPlaybackActive && !showMoreMenu && (
                  <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[var(--accent,#a8c7fa)] animate-pulse" />
                )}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* YATSU-STYLE QUICK THEME PICKER DROPDOWN */}
      {showThemePicker && (
        <>
          <div
            className="fixed inset-0 z-[104]"
            onClick={() => setShowThemePicker(false)}
            aria-hidden="true"
          />
          <div
            role="menu"
            aria-label="Pilih Tema Baca"
            className={`fixed top-14 right-3 sm:right-20 z-[110] w-56 rounded-2xl border shadow-2xl p-2 space-y-1 animate-scale-in ${themeStyle.panel}`}
          >
            <div className={`px-2.5 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider ${themeStyle.mutedText}`}>
              Tema Baca
            </div>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={isAutoReaderTheme && !customPalette.hasCustomBg}
              onClick={() => {
                updatePrefs({
                  theme: 'auto',
                  customBgColor: '',
                  customTextColor: '',
                });
                setShowThemePicker(false);
              }}
              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-3 transition cursor-pointer ${
                isAutoReaderTheme && !customPalette.hasCustomBg
                  ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] ring-1 ring-[var(--accent,#a8c7fa)]/40 font-bold'
                  : 'hover:bg-current/8'
              }`}
            >
              <span
                style={{
                  backgroundColor: globalDarkMode ? '#1b1d21' : '#ffffff',
                  color: globalDarkMode ? '#e6e8ec' : '#181a1f',
                  borderColor: globalDarkMode
                    ? 'rgba(255, 255, 255, 0.14)'
                    : 'rgba(15, 23, 42, 0.16)',
                  fontFamily:
                    "'Noto Sans JP', 'Yu Gothic UI', system-ui, sans-serif",
                }}
                className="w-11 h-7 rounded-full text-xs font-bold inline-flex items-center justify-center leading-none border shrink-0 shadow-sm"
              >
                ああ
              </span>
              <span className="flex-1 text-left leading-tight">
                <span className="block">Auto (Ikuti Web)</span>
                <span className={`block text-[10px] font-medium ${themeStyle.mutedText}`}>
                  {globalDarkMode ? 'Gelap' : 'Terang'}
                </span>
              </span>
              {isAutoReaderTheme && !customPalette.hasCustomBg && (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent,#a8c7fa)] shrink-0" />
              )}
            </button>
            {YATSU_THEME_OPTIONS.map((th) => {
              const isSelected =
                !isAutoReaderTheme &&
                activeYatsuThemeId === th.id &&
                !customPalette.hasCustomBg;
              return (
                <button
                  key={th.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  onClick={() => {
                    updatePrefs({
                      theme: th.id,
                      customBgColor: '',
                      customTextColor: '',
                    });
                    setShowThemePicker(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-3 transition cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] ring-1 ring-[var(--accent,#a8c7fa)]/40 font-bold'
                      : 'hover:bg-current/8'
                  }`}
                >
                  <span
                    style={{
                      backgroundColor: th.swatchBg,
                      color: th.swatchText,
                      borderColor: th.swatchBorder,
                      fontFamily:
                        "'Noto Sans JP', 'Yu Gothic UI', system-ui, sans-serif",
                    }}
                    className="w-11 h-7 rounded-full text-xs font-bold inline-flex items-center justify-center leading-none border shrink-0 shadow-sm"
                  >
                    ああ
                  </span>
                  <span className="flex-1 text-left">{th.label}</span>
                  {isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent,#a8c7fa)] shrink-0" />
                  )}
                </button>
              );
            })}
            <div className="my-1 border-t border-current/10" />
            <button
              type="button"
              onClick={() => {
                setShowThemePicker(false);
                setSettingsTab('background');
                setShowSettings(true);
              }}
              className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 hover:bg-current/8 transition cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
              <span>Warna Custom / BG</span>
            </button>
          </div>
        </>
      )}

      {/* CLEAN OVERFLOW MENU (⋮) */}
      {showMoreMenu && (
        <>
          <div
            className="fixed inset-0 z-[104]"
            onClick={() => setShowMoreMenu(false)}
            aria-hidden="true"
          />
          <div
            role="menu"
            aria-label="Menu Lainnya Reader"
            className={`fixed top-14 right-3 sm:right-5 z-[110] w-64 max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-2xl border shadow-2xl p-2 space-y-1 animate-scale-in ${themeStyle.panel}`}
          >
            {/* Mobile-only core reading mode & writing direction toggles */}
            {book && (
              <div className="md:hidden pb-2 mb-1 border-b border-current/10 space-y-2 px-1">
                <div className={`grid grid-cols-3 gap-1 p-0.5 rounded-xl border ${themeStyle.subtleBtn}`}>
                  {(
                    [
                      { id: 'scroll', label: 'Cont' },
                      { id: 'paginated', label: 'Page' },
                      { id: 'vn', label: 'VN' },
                    ] as const
                  ).map((rm) => (
                    <button
                      key={rm.id}
                      type="button"
                      onClick={() => {
                        updatePrefs({ readingMode: rm.id });
                        setShowMoreMenu(false);
                      }}
                      className={`h-7 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        prefs.readingMode === rm.id
                          ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)]'
                          : 'opacity-75'
                      }`}
                    >
                      {rm.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    updatePrefs({
                      writingMode:
                        prefs.writingMode === 'vertical'
                          ? 'horizontal'
                          : 'vertical',
                    });
                    setShowMoreMenu(false);
                  }}
                  className={`w-full h-8 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition ${
                    prefs.writingMode === 'vertical'
                      ? 'bg-current/[0.10] border-current/20 opacity-100'
                      : themeStyle.subtleBtn
                  }`}
                >
                  <span>
                    {prefs.writingMode === 'vertical'
                      ? 'Arah baca: Vertikal'
                      : 'Arah baca: Horizontal'}
                  </span>
                </button>
              </div>
            )}

            {book && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    void handleAddBookmark();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bookmark className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                    <span>Tambah Bookmark</span>
                  </span>
                  <kbd className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${themeStyle.mutedText}`}>B</kbd>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    void handleSavePositionNow();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Save className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                    <span>Simpan Progres</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    void markCurrentBookCompleted(!isNovelBookCompleted(book));
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    {isNovelBookCompleted(book) ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Batal Tandai Tamat</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                        <span>Tandai Tamat (Selesai)</span>
                      </>
                    )}
                  </span>
                  {isNovelBookCompleted(book) && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent-soft,rgba(168,199,250,0.12))] text-[var(--accent,#a8c7fa)] text-[10px] font-bold">
                      TAMAT
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    updatePrefs({ cleanMode: !prefs.cleanMode });
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <BookOpen className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                    <span>Mode Fokus (Clean)</span>
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      prefs.cleanMode
                        ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)]'
                        : 'bg-current/10 opacity-70'
                    }`}
                  >
                    {prefs.cleanMode ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    void handleToggleFullscreen();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Maximize2 className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                    <span>Fullscreen</span>
                  </span>
                  <kbd className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${themeStyle.mutedText}`}>M</kbd>
                </button>

                <div className="my-1 border-t border-current/10" />

                <button
                  type="button"
                  role="menuitem"
                  data-testid="reader-menu-ask-ai"
                  onClick={() => {
                    setShowMoreMenu(false);
                    aiTargetRangeRef.current = captureCurrentSelectionRange();
                    setAiTutorTarget({
                      sentence: selectedSentence.trim(),
                      contextParagraph: selectedContextParagraph,
                      token: Date.now(),
                    });
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                    <span>Tanya AI (Tutor & API Key)</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowAudioPanel(true);
                    setShowSettings(false);
                    setShowToc(false);
                    setShowBacklog(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Headphones className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                    <span>Audiobook & AI Narator</span>
                  </span>
                  {audioPlaybackActive ? (
                    <span className="w-2 h-2 rounded-full bg-[var(--accent,#a8c7fa)] animate-pulse shrink-0" />
                  ) : (
                    <kbd className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${themeStyle.mutedText}`}>A</kbd>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handleOpenStatsModal();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Gauge className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                    <span>Statistik & Kecepatan</span>
                  </span>
                  <kbd className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${themeStyle.mutedText}`}>I</kbd>
                </button>
              </>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setShowMoreMenu(false);
                setTocTab('library');
                setShowToc(true);
                setShowSettings(false);
                setShowBacklog(false);
                setShowAudioPanel(false);
              }}
              className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Library className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                <span>Library Buku</span>
              </span>
              {savedBooks.length > 0 && (
                <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-current/10 ${themeStyle.mutedText}`}>
                  {savedBooks.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={importing}
              onClick={() => {
                setShowMoreMenu(false);
                addBookInputRef.current?.click();
              }}
              className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer disabled:opacity-50"
            >
              <span className="inline-flex items-center gap-2">
                {importing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                )}
                <span>Tambah EPUB / TXT</span>
              </span>
            </button>

            {isVideoBg && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  handleToggleVideoMute();
                  setShowMoreMenu(false);
                }}
                className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  {prefs.bgVideoMuted ? (
                    <VolumeX className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                  )}
                  <span>Suara Video BG</span>
                </span>
                <span className="text-[10px] opacity-75">
                  {prefs.bgVideoMuted ? 'Bisu' : 'Aktif'}
                </span>
              </button>
            )}

            {isSlideshowBg && slideshowSlides.length > 1 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  advanceSlide(1);
                  setShowMoreMenu(false);
                }}
                className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Images className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)] shrink-0" />
                  <span>Slide BG Berikutnya</span>
                </span>
                <span className="font-mono text-[10px] opacity-75">
                  {slideshowIndex + 1}/{slideshowSlides.length}
                </span>
              </button>
            )}

            <div className="my-1 border-t border-current/10" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setShowMoreMenu(false);
                setShowShortcuts((prev) => !prev);
              }}
              className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 hover:bg-current/8 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Keyboard className="w-3.5 h-3.5 shrink-0 opacity-80" />
                <span>Shortcut Keyboard</span>
              </span>
              <kbd className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${themeStyle.mutedText}`}>?</kbd>
            </button>
          </div>
        </>
      )}

      {/* SETTINGS DRAWER (HP Bottom Sheet & Laptop Side Panel) */}
      {showSettings && (
        <>
          <div
            className="fixed inset-0 z-[105] bg-black/35 sm:bg-transparent"
            onClick={() => setShowSettings(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            data-reader-settings-panel="true"
            aria-label="Pengaturan Reader Novel"
            className={`fixed inset-x-0 bottom-0 z-[110] max-h-[calc(100dvh-max(16px,env(safe-area-inset-top))-8px)] rounded-t-3xl border-t flex flex-col pb-[max(12px,env(safe-area-inset-bottom))] shadow-2xl animate-scale-in sm:inset-auto sm:top-16 sm:right-5 sm:w-[23.5rem] sm:max-w-[calc(100vw-2.5rem)] sm:max-h-[calc(100dvh-5.5rem)] sm:rounded-2xl sm:border sm:pb-0 ${themeStyle.panel}`}
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-current/25 mx-auto mt-2.5 shrink-0" />

            <div className="px-4 pt-3 pb-2.5 border-b border-current/10 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 opacity-75" />
                  <span>Pengaturan Reader</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  aria-label="Tutup Pengaturan"
                  className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center border-b border-current/12 px-4 -mx-4 -mb-2.5 mt-2">
                {(
                  [
                    { id: 'reading', label: 'Baca' },
                    { id: 'colors', label: 'Warna' },
                    { id: 'dict', label: 'Kamus' },
                    { id: 'anki', label: 'Anki' },
                    { id: 'vn', label: 'VN' },
                    { id: 'background', label: 'BG' },
                  ] as const
                ).map((tab) => {
                  const active = settingsTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-testid={`reader-settings-tab-${tab.id}`}
                      onClick={() => setSettingsTab(tab.id)}
                      style={{
                        borderBottomColor: active
                          ? 'var(--accent, currentColor)'
                          : 'transparent',
                      }}
                      className={`flex-1 py-2 text-[11.5px] font-medium border-b-2 transition cursor-pointer ${
                        active ? 'opacity-100' : 'opacity-60 hover:opacity-90'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
              {settingsTab === 'reading' && (
                <>
                  {/* Reading Mode */}
                  <div className="space-y-1.5">
                    <span className={`block text-[11px] font-medium ${themeStyle.mutedText}`}>
                      Mode Membaca
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'scroll', label: 'Continuous' },
                          { id: 'paginated', label: 'Page' },
                          { id: 'vn', label: 'Mode VN' },
                        ] as const
                      ).map((rm) => (
                        <button
                          key={rm.id}
                          type="button"
                          onClick={() => updatePrefs({ readingMode: rm.id })}
                          className={`px-2 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                            prefs.readingMode === rm.id
                              ? 'bg-white/[0.12] text-white border-white/[0.18]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {rm.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Animasi Halaman */}
                  <div className="space-y-1.5">
                    <span className={`block text-[11px] font-medium ${themeStyle.mutedText}`}>
                      Animasi Halaman
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'slide', label: 'Geser' },
                          { id: 'cover', label: 'Selimut' },
                          { id: 'fade', label: 'Fade' },
                          { id: 'flip3d', label: 'Gulung' },
                        ] as const
                      ).map((fx) => (
                        <button
                          key={fx.id}
                          type="button"
                          onClick={() => updatePrefs({ pageTurnEffect: fx.id })}
                          className={`px-2 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                            prefs.pageTurnEffect === fx.id
                              ? 'bg-white/[0.12] text-white border-white/[0.18]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {fx.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Mode Fokus */}
                  <div className="space-y-1.5">
                    <span className={`block text-[11px] font-medium ${themeStyle.mutedText}`}>
                      Mode Fokus
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({ cleanMode: !prefs.cleanMode })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          prefs.cleanMode
                            ? 'bg-white/[0.12] text-white border-white/[0.18]'
                            : themeStyle.subtleBtn
                        }`}
                      >
                        Fokus: {prefs.cleanMode ? 'Aktif' : 'Mati'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updatePrefs({
                            cleanMode: true,
                            theme: 'charcoal',
                            bgMode: 'none',
                            maxWidth: 'custom',
                            customMaxWidthPx: 1080,
                            lineHeight: 1.65,
                            paragraphSpacing: 0.15,
                            letterSpacing: 0.02,
                            indentParagraphs: false,
                          });
                          toast.success('Preset Fokus diterapkan');
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        Preset Fokus
                      </button>
                    </div>
                  </div>

                  {/* Writing Direction */}
                  <div className="space-y-1.5">
                    <span className={`block text-[11px] font-medium ${themeStyle.mutedText}`}>
                      Arah Baca
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'horizontal', label: 'Horizontal (横書き)' },
                          { id: 'vertical', label: 'Vertikal (縦書き)' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updatePrefs({ writingMode: m.id })}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            prefs.writingMode === m.id
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Furigana */}
                  <div className="space-y-1.5">
                    <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
                      Furigana (F)
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'show', label: 'Tampil' },
                          { id: 'hover', label: 'Hover' },
                          { id: 'hide', label: 'Sembunyi' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => updatePrefs({ furigana: f.id })}
                          className={`px-2 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            prefs.furigana === f.id
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Font Size */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-bold ${themeStyle.mutedText}`}>
                        Ukuran Huruf (+/-)
                      </span>
                      <span ref={fontSizeReadoutRef} className="font-mono font-bold">{prefs.fontSize}px</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({ fontSize: Math.max(16, prefs.fontSize - 1) })
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        A-
                      </button>
                      <FastRangeSlider
                        min={16}
                        max={72}
                        step={1}
                        value={prefs.fontSize}
                        ariaLabel="Ukuran Huruf"
                        testId="reader-slider-font-size"
                        onPreview={(v) => {
                          if (fontSizeReadoutRef.current) {
                            fontSizeReadoutRef.current.textContent = `${v}px`;
                          }
                          if (articleRef.current) {
                            articleRef.current.style.fontSize = `${v}px`;
                          }
                        }}
                        onCommit={(v) => updatePrefs({ fontSize: v })}
                        className="flex-1 h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({ fontSize: Math.min(72, prefs.fontSize + 1) })
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        A+
                      </button>
                    </div>
                  </div>

                  {/* Zoom Konten */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-bold ${themeStyle.mutedText}`}>
                        Zoom konten (toolbar tetap)
                      </span>
                      <span ref={zoomReadoutRef} className="font-mono font-bold">
                        {Math.round(contentZoom * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => applyContentZoom(contentZoom - 0.1)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        -
                      </button>
                      <FastRangeSlider
                        min={60}
                        max={200}
                        step={5}
                        value={Math.round(contentZoom * 100)}
                        ariaLabel="Zoom Konten"
                        testId="reader-slider-zoom"
                        onPreview={(pct) => {
                          if (zoomReadoutRef.current) {
                            zoomReadoutRef.current.textContent = `${pct}%`;
                          }
                          if (readerRootRef.current) {
                            readerRootRef.current.style.setProperty(
                              '--reader-zoom',
                              String(pct / 100)
                            );
                          }
                        }}
                        onCommit={(pct) => applyContentZoom(pct / 100)}
                        className="flex-1 h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => applyContentZoom(contentZoom + 0.1)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => applyContentZoom(1)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        100%
                      </button>
                    </div>
                  </div>

                  {/* Font Weight */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-bold ${themeStyle.mutedText}`}>
                        Ketebalan Huruf (Font Weight)
                      </span>
                      <span ref={fontWeightReadoutRef} className="font-mono font-bold text-[var(--accent,#a8c7fa)]">
                        {prefs.fontWeight}{' '}
                        {prefs.fontWeight <= 300
                          ? '(Tipis)'
                          : prefs.fontWeight <= 450
                            ? '(Normal)'
                            : prefs.fontWeight <= 550
                              ? '(Sedang)'
                              : prefs.fontWeight <= 650
                                ? '(SemiBold)'
                                : '(Tebal)'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({
                            fontWeight: Math.max(200, prefs.fontWeight - 50),
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        -
                      </button>
                      <FastRangeSlider
                        min={200}
                        max={800}
                        step={50}
                        value={prefs.fontWeight}
                        ariaLabel="Ketebalan Huruf"
                        testId="reader-slider-font-weight"
                        onPreview={(w) => {
                          if (fontWeightReadoutRef.current) {
                            const lbl =
                              w <= 300
                                ? '(Tipis)'
                                : w <= 450
                                  ? '(Normal)'
                                  : w <= 550
                                    ? '(Sedang)'
                                    : w <= 650
                                      ? '(SemiBold)'
                                      : '(Tebal)';
                            fontWeightReadoutRef.current.textContent = `${w} ${lbl}`;
                          }
                          if (articleRef.current) {
                            articleRef.current.style.fontWeight = String(w);
                          }
                        }}
                        onCommit={(w) => updatePrefs({ fontWeight: w })}
                        className="flex-1 h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({
                            fontWeight: Math.min(800, prefs.fontWeight + 50),
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        +
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {[
                        { label: 'Tipis', w: 300 },
                        { label: 'Normal', w: 400 },
                        { label: 'Sedang', w: 500 },
                        { label: 'Semi', w: 600 },
                        { label: 'Tebal', w: 700 },
                      ].map((preset) => (
                        <button
                          key={preset.w}
                          type="button"
                          onClick={() => updatePrefs({ fontWeight: preset.w })}
                          className={`py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                            prefs.fontWeight === preset.w
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Line Height */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-bold ${themeStyle.mutedText}`}>
                        Jarak Baris
                      </span>
                      <span ref={lineHeightReadoutRef} className="font-mono font-bold">
                        {prefs.lineHeight.toFixed(2)}x
                      </span>
                    </div>
                    <FastRangeSlider
                      min={1.35}
                      max={2.4}
                      step={0.05}
                      value={prefs.lineHeight}
                      ariaLabel="Jarak Baris"
                      testId="reader-slider-line-height"
                      onPreview={(v) => {
                        if (lineHeightReadoutRef.current) {
                          lineHeightReadoutRef.current.textContent = `${v.toFixed(2)}x`;
                        }
                        if (articleRef.current) {
                          articleRef.current.style.lineHeight = String(v);
                        }
                      }}
                      onCommit={(v) => updatePrefs({ lineHeight: v })}
                      className="w-full h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                    />
                  </div>

                  {/* Paragraph Spacing */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-bold ${themeStyle.mutedText}`}>
                        Jarak Paragraf
                      </span>
                      <span ref={paraSpacingReadoutRef} className="font-mono font-bold">
                        {prefs.paragraphSpacing.toFixed(2)}em
                      </span>
                    </div>
                    <FastRangeSlider
                      min={0}
                      max={1.2}
                      step={0.05}
                      value={prefs.paragraphSpacing}
                      ariaLabel="Jarak Paragraf"
                      testId="reader-slider-paragraph-spacing"
                      onPreview={(raw) => {
                        const v = Math.round(raw * 100) / 100;
                        if (paraSpacingReadoutRef.current) {
                          paraSpacingReadoutRef.current.textContent = `${v.toFixed(2)}em`;
                        }
                        if (articleRef.current) {
                          articleRef.current.style.setProperty(
                            '--jp-para-gap',
                            `${v}em`
                          );
                        }
                      }}
                      onCommit={(raw) =>
                        updatePrefs({
                          paragraphSpacing: Math.round(raw * 100) / 100,
                        })
                      }
                      className="w-full h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                    />
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { label: 'Rapat (0.15)', em: 0.15 },
                        { label: 'Normal (0.45)', em: 0.45 },
                        { label: 'Lega (0.90)', em: 0.9 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            updatePrefs({ paragraphSpacing: preset.em })
                          }
                          className={`py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                            Math.abs(prefs.paragraphSpacing - preset.em) < 0.01
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Letter Spacing (Jarak Huruf) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-bold ${themeStyle.mutedText}`}>
                        Jarak Huruf
                      </span>
                      <span ref={letterSpacingReadoutRef} className="font-mono font-bold">
                        {prefs.letterSpacing.toFixed(2)}em
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({
                            letterSpacing: Math.max(
                              -0.02,
                              Math.round((prefs.letterSpacing - 0.01) * 100) / 100
                            ),
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        -
                      </button>
                      <FastRangeSlider
                        min={-0.02}
                        max={0.3}
                        step={0.01}
                        value={prefs.letterSpacing}
                        ariaLabel="Jarak Huruf"
                        testId="reader-slider-letter-spacing"
                        onPreview={(raw) => {
                          const v = Math.round(raw * 100) / 100;
                          if (letterSpacingReadoutRef.current) {
                            letterSpacingReadoutRef.current.textContent = `${v.toFixed(2)}em`;
                          }
                          if (articleRef.current) {
                            articleRef.current.style.letterSpacing = `${v}em`;
                          }
                        }}
                        onCommit={(raw) =>
                          updatePrefs({
                            letterSpacing: Math.round(raw * 100) / 100,
                          })
                        }
                        className="flex-1 h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({
                            letterSpacing: Math.min(
                              0.3,
                              Math.round((prefs.letterSpacing + 0.01) * 100) / 100
                            ),
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        +
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { label: 'Rapat', em: 0 },
                        { label: 'Normal', em: 0.04 },
                        { label: 'Lega', em: 0.1 },
                        { label: 'Lebar', em: 0.18 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            updatePrefs({ letterSpacing: preset.em })
                          }
                          className={`py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                            Math.abs(prefs.letterSpacing - preset.em) < 0.005
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Adjustable Max Width / Vertical Column Height & Indent */}
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-bold ${themeStyle.mutedText}`}>
                          {prefs.writingMode === 'vertical'
                            ? 'Tinggi Kolom Vertikal'
                            : 'Lebar Teks (max-width)'}
                        </span>
                        <span className="font-mono font-bold text-[var(--accent,#a8c7fa)]">
                          {prefs.writingMode === 'vertical'
                            ? resolvedVHeightPx === null
                              ? 'Full (100%)'
                              : `${resolvedVHeightPx}px`
                            : resolvedMaxWidthPx === null
                              ? 'Full (100%)'
                              : `${resolvedMaxWidthPx}px`}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const cur =
                              prefs.writingMode === 'vertical'
                                ? effectiveSliderVHeightPx
                                : effectiveSliderWidthPx;
                            const minV =
                              prefs.writingMode === 'vertical' ? 380 : 480;
                            updatePrefs({
                              maxWidth: 'custom',
                              customMaxWidthPx: Math.max(minV, cur - 40),
                            });
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                        >
                          -
                        </button>
                        <input
                          type="range"
                          min={prefs.writingMode === 'vertical' ? 380 : 480}
                          max={prefs.writingMode === 'vertical' ? 1000 : 1600}
                          step={20}
                          value={
                            prefs.writingMode === 'vertical'
                              ? effectiveSliderVHeightPx
                              : effectiveSliderWidthPx
                          }
                          onChange={(e) =>
                            updatePrefs({
                              maxWidth: 'custom',
                              customMaxWidthPx: Number(e.target.value),
                            })
                          }
                          className="flex-1 h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const cur =
                              prefs.writingMode === 'vertical'
                                ? effectiveSliderVHeightPx
                                : effectiveSliderWidthPx;
                            const maxV =
                              prefs.writingMode === 'vertical' ? 1000 : 1600;
                            updatePrefs({
                              maxWidth: 'custom',
                              customMaxWidthPx: Math.min(maxV, cur + 40),
                            });
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                        >
                          +
                        </button>
                      </div>

                      <div className="grid grid-cols-5 gap-1">
                        {(prefs.writingMode === 'vertical'
                          ? ([
                              { label: '460', px: 460 },
                              { label: '600', px: 600 },
                              { label: '760', px: 760 },
                              { label: '900', px: 900 },
                              { label: 'Full', px: null },
                            ] as const)
                          : ([
                              { label: '640', px: 640 },
                              { label: '860', px: 860 },
                              { label: '1080', px: 1080 },
                              { label: '1280', px: 1280 },
                              { label: 'Full', px: null },
                            ] as const)
                        ).map((preset) => {
                          const active =
                            preset.px === null
                              ? prefs.maxWidth === 'full' ||
                                (prefs.writingMode === 'vertical' &&
                                  prefs.maxWidth === 'wide')
                              : (prefs.writingMode === 'vertical'
                                  ? resolvedVHeightPx
                                  : resolvedMaxWidthPx) === preset.px;
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                if (preset.px === null) {
                                  updatePrefs({ maxWidth: 'full' });
                                } else {
                                  updatePrefs({
                                    maxWidth: 'custom',
                                    customMaxWidthPx: preset.px,
                                  });
                                }
                              }}
                              className={`py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                                active
                                  ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                                  : themeStyle.subtleBtn
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] font-bold ${themeStyle.mutedText}`}>
                        Indent Paragraf (字下げ)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({
                            indentParagraphs: !prefs.indentParagraphs,
                          })
                        }
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          prefs.indentParagraphs
                            ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                            : themeStyle.subtleBtn
                        }`}
                      >
                        {prefs.indentParagraphs ? 'Aktif (字下げ)' : 'Mati'}
                      </button>
                    </div>
                  </div>

                  {/* Font Family & Custom Japanese Fonts */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] font-bold ${themeStyle.mutedText}`}>
                        Font Bahasa Jepang
                      </span>
                      <button
                        type="button"
                        disabled={uploadingFont}
                        onClick={() => fontFileInputRef.current?.click()}
                        className={`px-2.5 py-1 rounded-lg border text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        {uploadingFont ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Upload className="w-3 h-3 text-[var(--accent,#a8c7fa)]" />
                        )}
                        <span>Upload .TTF/.OTF/.WOFF2</span>
                      </button>
                    </div>

                    {/* Live Font Sample Preview */}
                    <div
                      className="px-3 py-2 rounded-xl border border-current/15 bg-black/15 text-sm leading-relaxed truncate"
                      style={{
                        fontFamily: activeFontCss,
                        fontWeight: prefs.fontWeight,
                        letterSpacing: `${prefs.letterSpacing}em`,
                      }}
                    >
                      「桜の花びらが静かに舞い落ちる。」
                    </div>

                    {/* Built-in Japanese Presets Grid */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {BUILTIN_READER_FONTS.map((ff) => (
                        <button
                          key={ff.id}
                          type="button"
                          onClick={() => updatePrefs({ fontFamily: ff.id })}
                          className={`px-2.5 py-1.5 rounded-xl text-left border transition cursor-pointer ${
                            prefs.fontFamily === ff.id
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          <div className="text-[11px] font-extrabold truncate">
                            {ff.label}
                          </div>
                          <div
                            className={`text-[9px] truncate ${
                              prefs.fontFamily === ff.id
                                ? 'text-slate-900/80'
                                : 'opacity-65'
                            }`}
                          >
                            {ff.sampleTag}
                          </div>
                        </button>
                      ))}
                    </div>

                    {/* User Custom Fonts List */}
                    {customFonts.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <span className={`block text-[10px] font-bold uppercase tracking-wider ${themeStyle.mutedText}`}>
                          Font Tambahan Saya ({customFonts.length})
                        </span>
                        <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
                          {customFonts.map((cf) => {
                            const active = prefs.fontFamily === cf.id;
                            return (
                              <div
                                key={cf.id}
                                className="flex items-center gap-1"
                              >
                                <button
                                  type="button"
                                  onClick={() => updatePrefs({ fontFamily: cf.id })}
                                  className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                                    active
                                      ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                                      : themeStyle.subtleBtn
                                  }`}
                                >
                                  <span
                                    className="text-xs font-bold truncate"
                                    style={{ fontFamily: `'${cf.familyName.replace(/'/g, '')}', serif` }}
                                  >
                                    {cf.name}
                                  </span>
                                  <span
                                    className={`text-[9px] px-1.5 py-0.2 rounded font-mono shrink-0 ${
                                      active
                                        ? 'bg-[var(--bg-page,#131314)]/15 text-slate-950'
                                        : 'bg-black/20 opacity-75'
                                    }`}
                                  >
                                    {cf.source === 'file'
                                      ? 'File'
                                      : cf.source === 'google'
                                        ? 'Google'
                                        : 'Sistem'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteCustomFont(cf.id)}
                                  title="Hapus font tambahan"
                                  className={`p-1.5 rounded-xl border cursor-pointer shrink-0 hover:text-red-400 ${themeStyle.subtleBtn}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Add Google Font / Local OS System Font by Name */}
                    <form
                      onSubmit={handleAddNamedFont}
                      className="p-2.5 rounded-xl border border-current/15 bg-black/15 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={`text-[10px] font-bold ${themeStyle.mutedText}`}>
                          Tambah Font Google / Sistem:
                        </span>
                        <div className="inline-flex rounded-lg border border-current/15 p-0.5 gap-0.5">
                          {(
                            [
                              { id: 'google', label: 'Google Font' },
                              { id: 'system', label: 'Font PC/HP' },
                            ] as const
                          ).map((src) => (
                            <button
                              key={src.id}
                              type="button"
                              onClick={() => setCustomFontSourceDraft(src.id)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                                customFontSourceDraft === src.id
                                  ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)]'
                                  : 'opacity-70 hover:opacity-100'
                              }`}
                            >
                              {src.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={customFontNameDraft}
                          onChange={(e) => setCustomFontNameDraft(e.target.value)}
                          placeholder={
                            customFontSourceDraft === 'google'
                              ? 'Mis. Zen Old Mincho / Hachi Maru Pop'
                              : 'Mis. Yu Mincho / Meiryo / Hiragino Mincho ProN'
                          }
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/25 border border-current/15 text-[11px] focus:outline-none focus:border-[var(--border-subtle,#333537)]"
                        />
                        <button
                          type="submit"
                          className="btn-crimson px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah</span>
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Theme Colors */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] font-bold ${themeStyle.mutedText}`}>
                        Tema Warna Baca
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (prefs.bgMode !== 'none') {
                            updatePrefs({ bgMode: 'none' });
                          }
                          setSettingsTab('background');
                        }}
                        className="text-[10px] font-bold text-[var(--accent,#a8c7fa)] hover:underline cursor-pointer"
                      >
                        Atur Warna Sendiri / Novel →
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({
                            theme: 'auto',
                            customBgColor: '',
                            customTextColor: '',
                          })
                        }
                        className={`col-span-2 px-2 py-1.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-2 transition cursor-pointer ${
                          isAutoReaderTheme && !customPalette.hasCustomBg
                            ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] border-[var(--border-subtle,#333537)] ring-1 ring-[var(--accent,#a8c7fa)]/40'
                            : themeStyle.subtleBtn
                        }`}
                      >
                        <span
                          style={{
                            backgroundColor: globalDarkMode ? '#1b1d21' : '#ffffff',
                            color: globalDarkMode ? '#e6e8ec' : '#181a1f',
                            borderColor: globalDarkMode
                              ? 'rgba(255, 255, 255, 0.14)'
                              : 'rgba(15, 23, 42, 0.16)',
                            fontFamily:
                              "'Noto Sans JP', 'Yu Gothic UI', system-ui, sans-serif",
                          }}
                          className="w-10 h-6 rounded-full text-[11px] font-bold inline-flex items-center justify-center leading-none border shrink-0"
                        >
                          ああ
                        </span>
                        <span className="truncate">
                          Auto (Ikuti Tema Web · {globalDarkMode ? 'Gelap' : 'Terang'})
                        </span>
                      </button>
                      {YATSU_THEME_OPTIONS.map((th) => {
                        const isSelected =
                          !isAutoReaderTheme &&
                          activeYatsuThemeId === th.id &&
                          !customPalette.hasCustomBg;
                        return (
                          <button
                            key={th.id}
                            type="button"
                            onClick={() =>
                              updatePrefs({
                                theme: th.id,
                                customBgColor: '',
                                customTextColor: '',
                              })
                            }
                            className={`px-2 py-1.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-2 transition cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] border-[var(--border-subtle,#333537)] ring-1 ring-[var(--accent,#a8c7fa)]/40'
                                : themeStyle.subtleBtn
                            }`}
                          >
                            <span
                              style={{
                                backgroundColor: th.swatchBg,
                                color: th.swatchText,
                                borderColor: th.swatchBorder,
                                fontFamily:
                                  "'Noto Sans JP', 'Yu Gothic UI', system-ui, sans-serif",
                              }}
                              className="w-10 h-6 rounded-full text-[11px] font-bold inline-flex items-center justify-center leading-none border shrink-0"
                            >
                              ああ
                            </span>
                            <span className="truncate">{th.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Discord Rich Presence (Tanpa Token) */}
                  {discordRpcState && (
                    <div className="pt-3 border-t border-current/10 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[11px] font-bold ${themeStyle.mutedText}`}>
                          Discord Rich Presence
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                            discordRpcState.status === 'ready'
                              ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] text-[var(--accent,#a8c7fa)] border-[var(--border-subtle,#333537)]'
                              : discordRpcState.status === 'disabled'
                                ? 'bg-slate-500/10 text-slate-400 border-slate-500/25'
                                : discordRpcState.status === 'blocked' ||
                                    discordRpcState.status === 'error'
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-400/35'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-400/35'
                          }`}
                        >
                          {discordRpcState.status === 'ready'
                            ? 'Terhubung'
                            : discordRpcState.status === 'checking'
                              ? 'Mengecek…'
                              : discordRpcState.status === 'discord_not_running'
                                ? 'Discord Tertutup'
                                : discordRpcState.status === 'blocked'
                                  ? 'Diblokir Browser'
                                  : discordRpcState.status === 'error'
                                    ? 'Error'
                                    : discordRpcState.status === 'disabled'
                                      ? 'Nonaktif'
                                      : 'Companion Belum Jalan'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3 py-1.5">
                        <span className="text-xs font-medium">
                          Aktifkan Rich Presence
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={discordRpcState.prefs.enabled}
                          onClick={() =>
                            saveDiscordPresencePrefs({
                              enabled: !discordRpcState.prefs.enabled,
                            })
                          }
                          style={{
                            backgroundColor: discordRpcState.prefs.enabled
                              ? 'var(--accent, #a8c7fa)'
                              : 'rgba(128, 128, 128, 0.28)',
                          }}
                          className="relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer"
                        >
                          <span
                            className={`block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                              discordRpcState.prefs.enabled
                                ? 'translate-x-3.5'
                                : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3 py-1.5">
                        <span className="text-xs font-medium">Privacy Mode</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={discordRpcState.prefs.privacyMode}
                          onClick={() =>
                            saveDiscordPresencePrefs({
                              privacyMode: !discordRpcState.prefs.privacyMode,
                            })
                          }
                          style={{
                            backgroundColor: discordRpcState.prefs.privacyMode
                              ? 'var(--accent, #a8c7fa)'
                              : 'rgba(128, 128, 128, 0.28)',
                          }}
                          className="relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer"
                        >
                          <span
                            className={`block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                              discordRpcState.prefs.privacyMode
                                ? 'translate-x-3.5'
                                : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!discordRpcState.prefs.enabled}
                          onClick={() => {
                            resetDiscordPresenceTimer();
                            toast.success('Timer Discord direset.');
                          }}
                          className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition disabled:opacity-50 ${themeStyle.subtleBtn}`}
                        >
                          Reset Timer
                        </button>
                        <button
                          type="button"
                          disabled={!discordRpcState.prefs.enabled}
                          onClick={() => void probeDiscordCompanion(true)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition disabled:opacity-50 ${themeStyle.subtleBtn}`}
                        >
                          Cek
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {settingsTab === 'colors' && (
                <Suspense fallback={null}>
                  <ReaderWordColorPanel
                    prefs={prefs}
                    updatePrefs={updatePrefs}
                    themeStyle={themeStyle}
                    vocabMap={vocabMap}
                  />
                </Suspense>
              )}

              {settingsTab === 'dict' && (
                <Suspense fallback={null}>
                  <ReaderDictionaryPanel
                    dictPrefs={dictPrefs}
                    onUpdateDictPrefs={(next) => {
                      setDictPrefs(next);
                      saveDictPrefs(next);
                    }}
                    themeStyle={themeStyle}
                    onDictsChanged={setInstalledDicts}
                    mobilePreviewOpen={mobileDictPreviewOpen}
                    onToggleMobilePreview={() =>
                      setMobileDictPreviewOpen((v) => !v)
                    }
                  />
                </Suspense>
              )}

              {settingsTab === 'anki' && (
                <Suspense fallback={null}>
                  <ReaderAnkiPanel
                    config={ankiConfig}
                    onUpdateConfig={(next) => {
                      setAnkiConfig(next);
                      saveAnkiMiningConfig(next);
                    }}
                    themeStyle={themeStyle}
                  />
                </Suspense>
              )}

              {settingsTab === 'vn' && (
                <div className="space-y-4">
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium">
                      {prefs.readingMode === 'vn'
                        ? 'Mode VN aktif'
                        : 'Mode VN nonaktif'}
                    </span>
                    {prefs.readingMode !== 'vn' && (
                      <button
                        type="button"
                        onClick={() => updatePrefs({ readingMode: 'vn' })}
                        className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-[10.5px] font-semibold cursor-pointer shrink-0"
                      >
                        Aktifkan
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-medium ${themeStyle.mutedText}`}>
                        Paragraf Sekali Muncul
                      </span>
                      <span className="font-mono font-medium">
                        {prefs.vnParagraphsPerStep}
                      </span>
                    </div>
                    <div className="grid grid-cols-8 gap-1">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => updatePrefs({ vnParagraphsPerStep: n })}
                          className={`py-1.5 rounded-lg text-[11px] font-mono font-medium border transition cursor-pointer ${
                            prefs.vnParagraphsPerStep === n
                              ? 'bg-white/[0.12] text-white border-white/[0.18]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
                      Animasi Teks Masuk
                    </span>
                    <div className="grid grid-cols-5 gap-1">
                      {(
                        [
                          { id: 'fade-up', label: 'Fade' },
                          { id: 'typewriter', label: 'Ketik' },
                          { id: 'slide', label: 'Geser' },
                          { id: 'blur-in', label: 'Blur' },
                          { id: 'none', label: 'Instan' },
                        ] as Array<{ id: VnAnimationStyle; label: string }>
                      ).map((anim) => (
                        <button
                          key={anim.id}
                          type="button"
                          onClick={() => {
                            updatePrefs({ vnAnimation: anim.id });
                            setAnimPreviewTick((t) => t + 1);
                          }}
                          className={`py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            prefs.vnAnimation === anim.id
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {anim.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* NEW: Animation Duration Control */}
                  <div
                    className={`space-y-2.5 transition-opacity ${
                      prefs.vnAnimation === 'none' ? 'opacity-50' : 'opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-bold ${themeStyle.mutedText}`}>
                        Durasi Animasi per Baris
                      </span>
                      <span className={`font-mono font-bold ${themeStyle.accentText}`}>
                        {prefs.vnAnimationDurationMs} ms (
                        {(prefs.vnAnimationDurationMs / 1000).toFixed(2)} dtk)
                      </span>
                    </div>

                    <input
                      type="range"
                      min={100}
                      max={2000}
                      step={50}
                      disabled={prefs.vnAnimation === 'none'}
                      value={prefs.vnAnimationDurationMs}
                      onChange={(e) =>
                        updatePrefs({
                          vnAnimationDurationMs: Number(e.target.value),
                        })
                      }
                      onPointerUp={() => setAnimPreviewTick((t) => t + 1)}
                      onKeyUp={() => setAnimPreviewTick((t) => t + 1)}
                      className="w-full h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer disabled:cursor-not-allowed"
                    />

                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { label: 'Cepat', ms: 200 },
                        { label: 'Normal', ms: 380 },
                        { label: 'Santai', ms: 700 },
                        { label: 'Lambat', ms: 1200 },
                      ].map((preset) => (
                        <button
                          key={preset.ms}
                          type="button"
                          disabled={prefs.vnAnimation === 'none'}
                          onClick={() => {
                            updatePrefs({ vnAnimationDurationMs: preset.ms });
                            setAnimPreviewTick((t) => t + 1);
                          }}
                          className={`py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer disabled:cursor-not-allowed ${
                            prefs.vnAnimationDurationMs === preset.ms
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {/* Live Japanese Line-by-Line Animation Preview */}
                    <div className="p-2.5 rounded-xl border border-current/15 bg-black/15 flex items-center justify-between gap-2 overflow-hidden">
                      <div
                        ref={vnPreviewContainerRef}
                        className="text-xs sm:text-sm font-medium leading-relaxed min-w-0"
                        style={{
                          fontFamily: activeFontCss,
                          letterSpacing: `${prefs.letterSpacing}em`,
                        }}
                      >
                        危険回避のため、脳内コンピューターを
                        <br />
                        フル稼働させ、瞬時に答えを導き出す。
                      </div>
                      <button
                        type="button"
                        onClick={() => setAnimPreviewTick((t) => t + 1)}
                        title="Putar Ulang Preview Animasi"
                        className={`px-2 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer ${themeStyle.subtleBtn}`}
                      >
                        <Play className="w-3 h-3" />
                        <span>Uji</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {settingsTab === 'background' && (
                <div className="space-y-4">
                  {/* Source Picker */}
                  <div className="space-y-1.5">
                    <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
                      Sumber Background Reader
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { id: 'none', label: 'Warna/Novel' },
                          { id: 'app', label: 'Web' },
                          { id: 'custom', label: 'Media' },
                          { id: 'slideshow', label: 'Slideshow' },
                        ] as Array<{ id: ReaderBgMode; label: string }>
                      ).map((src) => (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() => updatePrefs({ bgMode: src.id })}
                          className={`px-1.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                            prefs.bgMode === src.id
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {src.label}
                        </button>
                      ))}
                    </div>
                    {prefs.bgMode === 'app' && !appWallpaperUrl.trim() && (
                      <p className={`text-[11px] leading-snug ${themeStyle.mutedText}`}>
                        Wallpaper web belum dipasang. Unggah gambar di bawah atau
                        pilih warna/novel.
                      </p>
                    )}
                  </div>

                  {/* Live Mini Preview Strip */}
                  <div
                    className={`relative h-20 rounded-xl overflow-hidden border border-current/15 ${
                      customPalette.hasCustomBg ? '' : themeStyle.articleBg
                    }`}
                    style={{
                      ...(customPalette.hasCustomBg
                        ? { backgroundColor: customPalette.bgHex }
                        : {}),
                      ...(activeCustomTextStyle ?? {}),
                    }}
                  >
                    {bgMedia.kind === 'youtube' && bgMedia.youtubeId ? (
                      <div
                        className="absolute -inset-4 bg-cover bg-no-repeat"
                        style={{
                          backgroundImage: `url("https://i.ytimg.com/vi/${bgMedia.youtubeId}/hqdefault.jpg")`,
                          backgroundPosition: bgPositionCss,
                          filter: `blur(${prefs.bgBlur}px)`,
                          opacity: prefs.bgOpacity / 100,
                        }}
                      />
                    ) : activeVideoSrc ? (
                      <video
                        src={activeVideoSrc}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="absolute -inset-4 w-[calc(100%+2rem)] h-[calc(100%+2rem)] object-cover"
                        style={{
                          objectPosition: bgPositionCss,
                          filter: `blur(${prefs.bgBlur}px)`,
                          opacity: prefs.bgOpacity / 100,
                        }}
                      />
                    ) : hasActiveBg ? (
                      <div
                        className="absolute -inset-4 bg-cover bg-no-repeat transition-[background-image] duration-300"
                        style={{
                          backgroundImage: `url("${safeBgUrl}")`,
                          backgroundPosition: bgPositionCss,
                          filter: `blur(${prefs.bgBlur}px)`,
                          opacity: prefs.bgOpacity / 100,
                        }}
                      />
                    ) : null}
                    {prefs.novelTexture !== 'none' && (
                      <div
                        aria-hidden="true"
                        data-paper-tone={customPalette.isDark ? 'dark' : 'light'}
                        data-writing-mode={prefs.writingMode}
                        className={`absolute inset-0 pointer-events-none ${novelPaperTextureClass}`}
                      />
                    )}
                    <div className="relative z-10 h-full px-3 flex items-center justify-between gap-2">
                      <div
                        className="px-3 py-1.5 rounded-lg border text-xs font-bold"
                        style={
                          hasActiveBg && prefs.bgPanelOpacity > 0
                            ? {
                                backgroundColor: `rgba(${activeCardRgb}, ${(prefs.bgPanelOpacity / 100).toFixed(2)})`,
                                backdropFilter: 'blur(10px)',
                                WebkitBackdropFilter: 'blur(10px)',
                                borderColor: activeCardBorder,
                                ...(activeCustomTextStyle ?? {}),
                              }
                            : {
                                borderColor: 'transparent',
                                backgroundColor: 'transparent',
                                ...(activeCustomTextStyle ?? {}),
                              }
                        }
                      >
                        <span
                          style={{
                            fontFamily: activeFontCss,
                            letterSpacing: `${prefs.letterSpacing}em`,
                          }}
                        >
                          日本語の読書
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-black/55 text-white font-mono text-[10px]">
                        {hasActiveBg
                          ? `${
                              isSlideshowBg
                                ? `Slide ${slideshowIndex + 1}/${slideshowSlides.length} • `
                                : bgMedia.kind === 'youtube'
                                  ? 'YT • '
                                  : isVideoBg
                                    ? 'Video • '
                                    : ''
                            }Blur ${prefs.bgBlur}px • ${prefs.bgOpacity}%`
                          : prefs.novelTexture !== 'none'
                            ? `${
                                prefs.novelTexture === 'bunkobon'
                                  ? 'Buku LN'
                                  : prefs.novelTexture === 'washi'
                                    ? 'Washi'
                                    : 'Matte'
                              }${customPalette.hasCustomBg ? ` • ${customPalette.bgHex}` : ''}`
                            : customPalette.hasCustomBg
                              ? customPalette.bgHex
                              : 'Tema'}
                      </span>
                    </div>
                  </div>

                  {/* Custom Background Color & Novel Paper Presets */}
                  {prefs.bgMode === 'none' && (
                    <Suspense fallback={null}>
                      <ReaderCustomBgPanel
                        prefs={prefs}
                        updatePrefs={updatePrefs}
                        themeStyle={themeStyle}
                        resolvedBgFallback={READER_THEME_FALLBACK_HEX[effectiveTheme].bg}
                        resolvedTextFallback={READER_THEME_FALLBACK_HEX[effectiveTheme].text}
                      />
                    </Suspense>
                  )}

                  {/* Slideshow Controls OR Single Upload/URL Actions */}
                  {prefs.bgMode === 'slideshow' ? (
                    <Suspense fallback={null}>
                      <ReaderBgSlideshowPanel
                      prefs={prefs}
                      updatePrefs={updatePrefs}
                      themeStyle={themeStyle}
                      slides={slideshowSlides}
                      activeSlideIndex={slideshowIndex}
                      paused={slideshowPaused}
                      onTogglePaused={() => setSlideshowPaused((p) => !p)}
                      onPrevSlide={() => advanceSlide(-1)}
                      onNextSlide={() => advanceSlide(1)}
                      onSelectSlide={(idx) => {
                        setSlideshowIndex(idx);
                        setSlideshowTickToken((t) => t + 1);
                      }}
                      onAddFiles={handleAddSlideFiles}
                      onAddUrl={(url) => handleAddSlideUrl(url)}
                      onMoveSlide={handleMoveSlide}
                      onDeleteSlide={handleDeleteSlide}
                      onClearSlides={handleClearSlides}
                    />
                    </Suspense>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => bgFileInputRef.current?.click()}
                          className="btn-crimson flex-1 py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Unggah Gambar / Video</span>
                        </button>
                        {prefs.bgImageUrl.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              setBgUrlDraft('');
                              void deleteReaderBgVideoBlob();
                              updatePrefs({ bgMode: 'none', bgImageUrl: '' });
                              toast.success('Background kustom reader dihapus.');
                            }}
                            title="Hapus background kustom"
                            className={`p-2 rounded-xl border text-xs font-bold text-red-400 cursor-pointer ${themeStyle.subtleBtn}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <form onSubmit={handleApplyBgUrl} className="space-y-1">
                        <div className="flex gap-1.5">
                          <input
                            type="url"
                            placeholder="Tempel URL Gambar, YouTube, atau .MP4 (https://...)"
                            value={bgUrlDraft}
                            onChange={(e) => setBgUrlDraft(e.target.value)}
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-black/20 border border-current/15 text-xs focus:outline-none focus:border-[var(--border-subtle,#333537)]"
                          />
                          <button
                            type="submit"
                            className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer shrink-0 ${themeStyle.subtleBtn}`}
                          >
                            Pakai
                          </button>
                        </div>
                        <p className={`text-[10px] leading-snug ${themeStyle.mutedText}`}>
                          Mendukung link YouTube, video .mp4 / .webm, unggah file
                          video lokal, link gambar, atau pilih beberapa foto sekaligus
                          untuk Slideshow.
                        </p>
                      </form>
                    </div>
                  )}

                  {/* Audio Controls for Video / YouTube Background */}
                  {isVideoBg && (
                    <div className="p-3 rounded-xl bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-extrabold inline-flex items-center gap-1.5 ${themeStyle.accentText}`}
                        >
                          <Video className="w-3.5 h-3.5 shrink-0" />
                          <span>Audio Video Background</span>
                        </span>
                        <button
                          type="button"
                          onClick={handleToggleVideoMute}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                            !prefs.bgVideoMuted
                              ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {prefs.bgVideoMuted ? (
                            <VolumeX className="w-3 h-3" />
                          ) : (
                            <Volume2 className="w-3 h-3" />
                          )}
                          <span>
                            {prefs.bgVideoMuted ? 'Bisu (Autoplay)' : 'Suara Aktif'}
                          </span>
                        </button>
                      </div>

                      <label className="block space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={`font-bold ${themeStyle.mutedText}`}>
                            Volume Suara Video
                          </span>
                          <span className={`font-mono font-bold ${themeStyle.accentText}`}>
                            {prefs.bgVideoVolume}%
                            {bgMedia.kind === 'local-video' &&
                              prefs.bgVideoVolume > 100 && (
                                <span className="ml-1 text-[var(--accent,#a8c7fa)]">
                                  (Boost)
                                </span>
                              )}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={bgMedia.kind === 'local-video' ? 300 : 100}
                          step={5}
                          value={Math.min(
                            bgMedia.kind === 'local-video' ? 300 : 100,
                            prefs.bgVideoVolume
                          )}
                          onChange={(e) =>
                            handleChangeBgVideoVolume(Number(e.target.value))
                          }
                          className="w-full h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                        />
                      </label>

                      <div
                        className={`grid gap-1 ${
                          bgMedia.kind === 'local-video'
                            ? 'grid-cols-5'
                            : 'grid-cols-3'
                        }`}
                      >
                        {(bgMedia.kind === 'local-video'
                          ? [50, 100, 175, 250, 300]
                          : [50, 75, 100]
                        ).map((presetVol) => (
                          <button
                            key={presetVol}
                            type="button"
                            onClick={() => handleChangeBgVideoVolume(presetVol)}
                            className={`py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                              prefs.bgVideoVolume === presetVol &&
                              !prefs.bgVideoMuted
                                ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                                : themeStyle.subtleBtn
                            }`}
                          >
                            {presetVol}%
                          </button>
                        ))}
                      </div>

                      {bgMedia.kind === 'youtube' ? (
                        <p className={`text-[10px] leading-snug ${themeStyle.mutedText}`}>
                          Suara YouTube maksimal 100%. Untuk Boost suara hingga
                          300%, gunakan unggah file video lokal (.mp4/.webm). Jika
                          YouTube hitam, pemilik membatasi embed.
                        </p>
                      ) : bgMedia.kind === 'video' ? (
                        <p className={`text-[10px] leading-snug ${themeStyle.mutedText}`}>
                          Geser volume atau pilih preset hingga 100%. Untuk
                          Boost suara hingga 300%, unggah file video lokal.
                        </p>
                      ) : null}
                    </div>
                  )}

                  {/* Quick Glass & Blur Presets */}
                  <div className="space-y-1.5">
                    <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
                      Preset Cepat Blur &amp; Opacity
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        {
                          label: 'Bening',
                          bgBlur: 0,
                          bgOpacity: 65,
                          bgPanelOpacity: 55,
                        },
                        {
                          label: 'Seimbang',
                          bgBlur: 6,
                          bgOpacity: 45,
                          bgPanelOpacity: 72,
                        },
                        {
                          label: 'Fokus',
                          bgBlur: 14,
                          bgOpacity: 30,
                          bgPanelOpacity: 84,
                        },
                        {
                          label: 'Transparan',
                          bgBlur: 2,
                          bgOpacity: 80,
                          bgPanelOpacity: 0,
                        },
                      ].map((gp) => {
                        const active =
                          prefs.bgBlur === gp.bgBlur &&
                          prefs.bgOpacity === gp.bgOpacity &&
                          prefs.bgPanelOpacity === gp.bgPanelOpacity;
                        return (
                          <button
                            key={gp.label}
                            type="button"
                            onClick={() =>
                              updatePrefs({
                                bgBlur: gp.bgBlur,
                                bgOpacity: gp.bgOpacity,
                                bgPanelOpacity: gp.bgPanelOpacity,
                              })
                            }
                            className={`py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                              active
                                ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                                : themeStyle.subtleBtn
                            }`}
                          >
                            {gp.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 3 Sliders: Background Blur, Background Opacity, Reading Panel Opacity */}
                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-bold ${themeStyle.mutedText}`}>
                          Blur Background
                        </span>
                        <span className={`font-mono font-bold ${themeStyle.accentText}`}>
                          {prefs.bgBlur} px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={28}
                        step={1}
                        value={prefs.bgBlur}
                        onChange={(e) =>
                          updatePrefs({ bgBlur: Number(e.target.value) })
                        }
                        className="w-full h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-bold ${themeStyle.mutedText}`}>
                          Opacity Gambar Background
                        </span>
                        <span className={`font-mono font-bold ${themeStyle.accentText}`}>
                          {prefs.bgOpacity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={prefs.bgOpacity}
                        onChange={(e) =>
                          updatePrefs({ bgOpacity: Number(e.target.value) })
                        }
                        className="w-full h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-bold ${themeStyle.mutedText}`}>
                          Opacity Latar Teks / Kotak Baca
                        </span>
                        <span className={`font-mono font-bold ${themeStyle.accentText}`}>
                          {prefs.bgPanelOpacity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={95}
                        step={5}
                        value={prefs.bgPanelOpacity}
                        onChange={(e) =>
                          updatePrefs({ bgPanelOpacity: Number(e.target.value) })
                        }
                        className="w-full h-2 accent-[var(--accent,#a8c7fa)] cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Background Focus Position (Mobile Portrait & Laptop Landscape) */}
                  <div className="space-y-1.5">
                    <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
                      Posisi Fokus Gambar (HP &amp; Laptop)
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'top', label: 'Atas' },
                          { id: 'center', label: 'Tengah' },
                          { id: 'bottom', label: 'Bawah' },
                        ] as Array<{ id: ReaderBgPosition; label: string }>
                      ).map((pos) => (
                        <button
                          key={pos.id}
                          type="button"
                          onClick={() => updatePrefs({ bgPosition: pos.id })}
                          className={`py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            prefs.bgPosition === pos.id
                              ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          {pos.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-4 py-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-current/10 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (settingsTab === 'anki') {
                    const nextAnki: AnkiMiningConfig = {
                      ...DEFAULT_ANKI_MINING_CONFIG,
                    };
                    setAnkiConfig(nextAnki);
                    saveAnkiMiningConfig(nextAnki);
                    toast.success('Pengaturan Anki direset');
                    return;
                  }
                  if (settingsTab === 'dict') {
                    const nextDict: DictPrefs = {
                      ...DEFAULT_DICT_PREFS,
                      popup: { ...DEFAULT_DICT_PREFS.popup },
                    };
                    setDictPrefs(nextDict);
                    saveDictPrefs(nextDict);
                    toast.success('Pengaturan kamus direset');
                    return;
                  }
                  setBgUrlDraft('');
                  void deleteReaderBgVideoBlob();
                  updatePrefs(DEFAULT_READER_PREFS);
                }}
                className={`text-[11px] font-medium hover:underline inline-flex items-center gap-1 cursor-pointer ${themeStyle.mutedText}`}
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Pengaturan</span>
              </button>
              {book && (
                <button
                  type="button"
                  onClick={() => void handleDeleteCurrentBook()}
                  className="text-[11px] font-medium text-red-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Hapus Buku</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* TOC, BOOKMARKS & PERMANENT LIBRARY DRAWER */}
      {showToc && (book || tocTab === 'library') && (
        <>
          <div
            className="fixed inset-0 z-[105] bg-black/50"
            onClick={() => setShowToc(false)}
          />
          <aside
            className={`fixed inset-y-0 left-0 z-[110] w-84 max-w-[90vw] border-r p-4 pt-[max(1rem,env(safe-area-inset-top))] flex flex-col gap-3 shadow-2xl ${themeStyle.panel}`}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-current/10">
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase tracking-wider truncate">
                  {tocTab === 'library'
                    ? `Library Novel (${savedBooks.length})`
                    : book?.title || target.title}
                </div>
                <div className={`text-[11px] ${themeStyle.mutedText}`}>
                  {tocTab === 'library'
                    ? storageInfo.persisted
                      ? 'Penyimpanan Permanen Aktif'
                      : 'Tersimpan di IndexedDB Browser'
                    : book
                      ? `${book.chapters.length} bab • ${book.bookmarks?.length ?? 0} mark${
                          bookIllustrations.length > 0
                            ? ` • ${bookIllustrations.length} ilustrasi`
                            : ''
                        }`
                      : 'Belum ada buku terbuka'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowToc(false)}
                className="p-1.5 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                disabled={!book}
                onClick={() => setTocTab('chapters')}
                className={`py-1.5 px-1 rounded-xl text-[10px] font-bold border transition cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                  tocTab === 'chapters'
                    ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                    : themeStyle.subtleBtn
                }`}
              >
                Bab {book ? `(${book.chapters.length})` : ''}
              </button>
              <button
                type="button"
                data-testid="toc-tab-illustrations"
                disabled={!book}
                onClick={() => setTocTab('illustrations')}
                className={`py-1.5 px-1 rounded-xl text-[10px] font-bold border transition cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                  tocTab === 'illustrations'
                    ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                    : themeStyle.subtleBtn
                }`}
              >
                Ilustrasi {book ? `(${bookIllustrations.length})` : ''}
              </button>
              <button
                type="button"
                disabled={!book}
                onClick={() => setTocTab('bookmarks')}
                className={`py-1.5 px-1 rounded-xl text-[10px] font-bold border transition cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                  tocTab === 'bookmarks'
                    ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                    : themeStyle.subtleBtn
                }`}
              >
                Mark {book ? `(${book.bookmarks?.length ?? 0})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setTocTab('library')}
                className={`py-1.5 px-1 rounded-xl text-[10px] font-bold border transition cursor-pointer whitespace-nowrap ${
                  tocTab === 'library'
                    ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-[var(--border-subtle,#333537)]'
                    : themeStyle.subtleBtn
                }`}
              >
                Lib ({savedBooks.length})
              </button>
            </div>

            {tocTab === 'chapters' && book ? (
              <div className="flex-1 overflow-y-auto space-y-1 pr-1">
                {book.chapters.map((ch, idx) => {
                  const active = idx === book.currentChapter;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleSwitchChapter(idx)}
                      className={`w-full px-3 py-2 rounded-xl text-left text-xs transition flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] font-extrabold text-[var(--accent,#a8c7fa)]'
                          : 'hover:bg-white/10 border border-transparent'
                      }`}
                    >
                      <span className="truncate">
                        {idx + 1}. {ch.title}
                      </span>
                      <span className={`text-[10px] font-mono shrink-0 ${themeStyle.mutedText}`}>
                        {ch.charCount > 0 ? `${ch.charCount}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : tocTab === 'illustrations' && book ? (
              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {bookIllustrations.length === 0 ? (
                  <div className={`text-xs text-center py-8 ${themeStyle.mutedText}`}>
                    Buku ini tidak memiliki ilustrasi gambar.
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className={`text-[11px] font-bold ${themeStyle.mutedText}`}>
                        {bookIllustrations.length} ilustrasi
                      </span>
                      <button
                        type="button"
                        onClick={() => setLightboxIndex(0)}
                        className="px-2.5 py-1 rounded-full bg-[var(--accent-soft,rgba(168,199,250,0.12))] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] text-[10px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer"
                      >
                        <Maximize2 className="w-3 h-3" />
                        <span>Lihat Full</span>
                      </button>
                    </div>
                    <div
                      data-testid="toc-illustrations-grid"
                      className="grid grid-cols-2 gap-2"
                    >
                      {bookIllustrations.map((illu, idx) => (
                        <button
                          key={illu.id}
                          type="button"
                          onClick={() => setLightboxIndex(idx)}
                          className="group relative aspect-[3/4] rounded-xl overflow-hidden border border-white/10 bg-black/30 hover:border-[var(--border-subtle,#333537)] transition cursor-pointer"
                        >
                          <img
                            src={illu.src}
                            alt={illu.label}
                            loading="lazy"
                            draggable={false}
                            className="w-full h-full object-cover select-none transition-transform duration-200 group-hover:scale-105"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-1.5 pt-4 pb-1 text-left">
                            <div className="text-[9px] font-bold text-white/95 truncate">
                              #{idx + 1} • Bab {illu.chapterIndex + 1}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : tocTab === 'bookmarks' && book ? (
              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {(book.bookmarks ?? []).length === 0 ? (
                  <div className={`text-xs text-center py-8 ${themeStyle.mutedText}`}>
                    Belum ada bookmark. Tekan tombol <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono">B</kbd> atau ikon Bookmark di atas saat membaca.
                  </div>
                ) : (
                  (book.bookmarks ?? []).map((bm) => (
                    <div
                      key={bm.id}
                      className={`p-2.5 rounded-xl border flex items-start justify-between gap-2 ${themeStyle.subtleBtn}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleSwitchChapter(bm.chapterIndex, {
                            targetScrollRatio: bm.scrollRatio,
                            targetVnIndex: bm.vnIndex,
                          })
                        }
                        className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                      >
                        <div className={`text-[11px] font-extrabold truncate ${themeStyle.accentText}`}>
                          Bab {bm.chapterIndex + 1}: {bm.chapterTitle}
                        </div>
                        <div className="text-xs line-clamp-2 opacity-90">
                          {bm.excerpt}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBookmark(bm.id)}
                        title="Hapus bookmark"
                        className="p-1 rounded-lg opacity-60 hover:opacity-100 hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              /* PERMANENT LIBRARY TAB */
              <div className="flex-1 flex flex-col min-h-0 gap-2.5">

                <div className="grid grid-cols-3 gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => addBookInputRef.current?.click()}
                    disabled={importing}
                    className="col-span-3 btn-crimson py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {importing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Tambah Buku Baru (.EPUB / .TXT)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportLibraryBackup()}
                    className={`col-span-1 py-1.5 px-2 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    <Download className="w-3 h-3" />
                    <span>Backup</span>
                  </button>
                  <button
                    type="button"
                    disabled={restoringBackup}
                    onClick={() => backupInputRef.current?.click()}
                    className={`col-span-2 py-1.5 px-2 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    <FolderInput className="w-3 h-3" />
                    <span>
                      {restoringBackup ? 'Memulihkan...' : 'Pulihkan Backup (.json)'}
                    </span>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                  {savedBooks.length === 0 ? (
                    <div className={`text-xs text-center py-8 space-y-2 ${themeStyle.mutedText}`}>
                      <p>Library Anda masih kosong.</p>
                      <p className="text-[11px]">
                        Klik <strong>Tambah Buku Baru</strong> untuk menyimpan
                        banyak novel sekaligus tanpa menimpa progres satu sama lain.
                      </p>
                    </div>
                  ) : (
                    savedBooks.map((sb) => {
                      const isCurrent = book?.storageKey === sb.storageKey;
                      const chapterPct =
                        sb.chapterCount > 0
                          ? Math.min(
                              100,
                              Math.round(
                                ((sb.currentChapter + sb.scrollRatio) /
                                  sb.chapterCount) *
                                  100
                              )
                            )
                          : 0;
                      return (
                        <div
                          key={sb.storageKey}
                          className={`p-2.5 rounded-xl border flex items-start gap-2.5 transition ${
                            isCurrent
                              ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] border-[var(--border-subtle,#333537)]'
                              : themeStyle.subtleBtn
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void handleSelectLibraryBook(sb.storageKey)}
                            className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            {sb.coverDataUrl ? (
                              <img
                                src={sb.coverDataUrl}
                                alt={sb.title}
                                className="w-10 h-14 rounded-lg object-cover shrink-0 border border-white/10"
                              />
                            ) : (
                              <div className="w-10 h-14 rounded-lg bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] flex items-center justify-center shrink-0">
                                <BookOpen className="w-4 h-4 text-[var(--accent,#a8c7fa)]" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="text-xs font-extrabold line-clamp-2 leading-snug">
                                {sb.title}
                              </div>
                              <div className={`text-[10px] font-mono ${themeStyle.mutedText}`}>
                                Bab {sb.currentChapter + 1}/{sb.chapterCount} •{' '}
                                {chapterPct}%
                                {sb.bookmarkCount > 0
                                  ? ` • ${sb.bookmarkCount} mark`
                                  : ''}
                              </div>
                              <div className="h-1 rounded-full bg-black/25 overflow-hidden">
                                <div
                                  className="h-full bg-[var(--accent,#a8c7fa)] rounded-full"
                                  style={{ width: `${Math.max(4, chapterPct)}%` }}
                                />
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteLibraryBook(sb.storageKey)}
                            title="Hapus buku dari Library"
                            className="p-1 rounded-lg opacity-60 hover:opacity-100 hover:text-red-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </aside>
        </>
      )}

      {/* VN BACKLOG / HISTORY DRAWER */}
      {showBacklog && book && (
        <>
          <div
            className="fixed inset-0 z-[105] bg-black/50"
            onClick={() => setShowBacklog(false)}
          />
          <aside
            className={`fixed inset-y-0 right-0 z-[110] w-96 max-w-[92vw] border-l p-4 pt-[max(1rem,env(safe-area-inset-top))] flex flex-col gap-3 shadow-2xl ${themeStyle.panel}`}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)]" />
                  <span>Backlog / Riwayat Paragraf</span>
                </div>
                <div className={`text-[11px] truncate ${themeStyle.mutedText}`}>
                  Klik paragraf untuk langsung lompat ke baris tersebut
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBacklog(false)}
                className="p-1.5 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {chapterParagraphs
                .slice(0, Math.min(chapterParagraphs.length, vnIndex + prefs.vnParagraphsPerStep))
                .map((p, idx) => {
                  const isCurrent =
                    idx >= vnIndex && idx < vnIndex + prefs.vnParagraphsPerStep;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setVnIndex(idx);
                        updatePrefs({ readingMode: 'vn' });
                        setShowBacklog(false);
                      }}
                      className={`w-full p-2.5 rounded-xl border text-left text-xs leading-relaxed transition cursor-pointer ${
                        isCurrent
                          ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] border-[var(--border-subtle,#333537)] text-white font-semibold'
                          : `${themeStyle.subtleBtn} opacity-85 hover:opacity-100`
                      }`}
                    >
                      <div className="text-[10px] font-mono text-[var(--accent,#a8c7fa)] mb-0.5">
                        Paragraf #{idx + 1}
                      </div>
                      <div className="line-clamp-3">
                        {p.text || '(Ilustrasi)'}
                      </div>
                    </button>
                  );
                })}
            </div>
          </aside>
        </>
      )}

      {/* SHORTCUTS CHEATSHEET MODAL */}
      {showShortcuts && (
        <div
          className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 animate-scale-in ${themeStyle.panel}`}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <Keyboard className="w-4 h-4 text-[var(--accent,#a8c7fa)]" />
                <span>Shortcut Keyboard Reader Novel</span>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid gap-1.5 max-h-[65vh] overflow-y-auto pr-1">
              {READER_SHORTCUTS.map((sc) => (
                <div
                  key={sc.desc}
                  className="flex items-center justify-between gap-3 py-1.5 border-b border-white/5 text-xs"
                >
                  <span className={themeStyle.mutedText}>{sc.desc}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {sc.keys.map((k) => (
                      <kbd
                        key={k}
                        className="px-2 py-0.5 rounded-md bg-white/10 border border-white/15 font-mono text-[11px] font-bold"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MAIN BODY (+ Drive-style side-by-side non-blocking Tanya AI panel) */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
      <div
        className={`relative flex-1 min-w-0 min-h-0 flex flex-col ${
          hasActiveBg ||
          customPalette.hasCustomBg ||
          prefs.novelTexture !== 'none'
            ? 'bg-transparent'
            : themeStyle.articleBg
        }`}
        style={activeCustomTextStyle}
      >
        {/* Live Audiobook ↔ Text Tracking Status, Quick Calibration & Focus Mode Pills */}
        {!audioFocusMode &&
          book &&
          activeChapter &&
          audioTrackingState &&
          ((audioTrackingState.liveTrackingEnabled &&
            audioTrackingState.activeTarget) ||
            audioTrackingState.hasAudiobookTracks) && (
            <div
              className={`absolute ${
                prefs.readingMode === 'vn' ? 'bottom-16 left-3' : 'bottom-3 left-3'
              } z-20 max-w-[calc(100vw-1.5rem)] flex flex-wrap items-center gap-1.5`}
            >
              {audioTrackingState.liveTrackingEnabled &&
                audioTrackingState.activeTarget && (
                  <button
                    type="button"
                    onClick={() => {
                      if (audioTrackingState.activeTarget) {
                        scrollToTrackedBlock(
                          audioTrackingState.activeTarget,
                          true
                        );
                      }
                    }}
                    title="Klik untuk langsung ke posisi paragraf tracking aktif"
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-bold backdrop-blur-md shadow-lg inline-flex items-center gap-1.5 transition cursor-pointer ${
                      audioTrackingState.isPlaying
                        ? 'bg-[#071829]/88 border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] hover:bg-[#0b233b]'
                        : 'bg-[var(--bg-page,#131314)]/75 border-white/15 text-slate-300 hover:text-white hover:border-[var(--border-subtle,#333537)]'
                    }`}
                  >
                    <Radio
                      className={`w-3 h-3 shrink-0 ${
                        audioTrackingState.isPlaying
                          ? 'text-[var(--accent,#a8c7fa)] animate-pulse'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">
                      {audioTrackingState.isPlaying
                        ? 'LIVE TRACKING'
                        : 'TRACKING'}{' '}
                      • Bab {audioTrackingState.activeTarget.chapterIndex + 1} •
                      #{audioTrackingState.activeTarget.paraIndex + 1}
                    </span>
                    {audioTrackingState.syncLabel && (
                      <span className="hidden sm:inline opacity-70 font-normal truncate max-w-[10rem]">
                        ({audioTrackingState.syncLabel})
                      </span>
                    )}
                  </button>
                )}

              <button
                type="button"
                onClick={() => {
                  setAudioFocusMode(true);
                  setShowAudioPanel(false);
                }}
                title="Buka Layar Fokus Audio — teks terkunci di tengah mengikuti audio tanpa perlu scroll"
                className="px-2.5 py-1 rounded-full border text-[11px] font-medium backdrop-blur-md shadow-lg inline-flex items-center gap-1 transition cursor-pointer hover:opacity-90"
                style={{
                  backgroundColor: 'var(--bg-surface, #1e1f20)',
                  borderColor: 'var(--border-subtle, #333537)',
                  color: 'var(--text-primary, #e3e3e3)',
                }}
              >
                <Eye className="w-3 h-3 shrink-0" />
                <span>Mode Fokus</span>
              </button>

              {audioTrackingState.hasAudiobookTracks && (
                <>
                  <button
                    type="button"
                    onClick={() => setCalibrateClickMode((v) => !v)}
                    title={
                      calibrateClickMode
                        ? 'Klik paragraf yang sedang dibaca narrator untuk mengunci sinkronisasi!'
                        : 'Teks kurang pas? Ketuk ini lalu klik paragraf yang sedang terdengar di audiobook'
                    }
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-bold backdrop-blur-md shadow-lg inline-flex items-center gap-1 transition cursor-pointer ${
                      calibrateClickMode
                        ? 'bg-amber-400 text-slate-950 border-amber-300 animate-pulse'
                        : 'bg-[var(--bg-page,#131314)]/75 border-amber-400/35 text-amber-200 hover:bg-amber-500/20'
                    }`}
                  >
                    <Crosshair className="w-3 h-3 shrink-0" />
                    <span>
                      {calibrateClickMode
                        ? 'Klik Teks yg Terdengar!'
                        : 'Pas Teks'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={audioTrackingState.syncingSpotAudio}
                    onClick={() => setSpotSyncRequest((c) => c + 1)}
                    title="Biarkan AI mendengarkan ~10 detik audio sekarang & mencocokkan paragrafnya otomatis"
                    className="px-2.5 py-1 rounded-full border border-[var(--border-subtle,#333537)] bg-cyan-950/80 hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] text-[var(--accent,#a8c7fa)] text-[11px] font-bold backdrop-blur-md shadow-lg inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    {audioTrackingState.syncingSpotAudio ? (
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    ) : (
                      <Sparkles className="w-3 h-3 shrink-0" />
                    )}
                    <span>
                      {audioTrackingState.syncingSpotAudio
                        ? 'AI Mencari...'
                        : 'AI Cari'}
                    </span>
                  </button>
                </>
              )}
            </div>
          )}

        {/* Floating Paginated Side Arrow Buttons */}
        {!audioFocusMode &&
          book &&
          activeChapter &&
          prefs.readingMode === 'paginated' && (
          <>
            <button
              type="button"
              onClick={
                prefs.writingMode === 'vertical'
                  ? handleStepForward
                  : handleStepBackward
              }
              title={
                prefs.writingMode === 'vertical'
                  ? 'Halaman Berikutnya (←)'
                  : 'Halaman Sebelumnya (←)'
              }
              className={`hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-16 rounded-2xl border items-center justify-center opacity-35 hover:opacity-95 transition cursor-pointer ${themeStyle.subtleBtn}`}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={
                prefs.writingMode === 'vertical'
                  ? handleStepBackward
                  : handleStepForward
              }
              title={
                prefs.writingMode === 'vertical'
                  ? 'Halaman Sebelumnya (→)'
                  : 'Halaman Berikutnya (→)'
              }
              className={`hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-16 rounded-2xl border items-center justify-center opacity-35 hover:opacity-95 transition cursor-pointer ${themeStyle.subtleBtn}`}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {loadingBook ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="flex items-center gap-2 text-sm font-semibold opacity-75">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--accent,#a8c7fa)]" />
              <span>Memuat novel dari penyimpanan browser...</span>
            </div>
          </div>
        ) : book && activeChapter && audioFocusMode ? (
          /* ZERO-SCROLL AUDIO FOCUS MODE STAGE — Locked to Active Audio Track / SRT */
          <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
            {/* Focus Top Status & Source Toggle Bar */}
            <div
              className={`shrink-0 px-3 sm:px-5 py-2 border-b backdrop-blur-md flex flex-wrap items-center justify-between gap-2 ${
                hasActiveBg ? themeStyle.toolbarGlass : themeStyle.toolbar
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] text-[11px] font-extrabold shrink-0">
                  <Radio
                    className={`w-3.5 h-3.5 ${
                      audioTrackingState?.isPlaying ? 'animate-pulse' : 'opacity-70'
                    }`}
                  />
                  <span>
                    {audioFocusSource === 'subtitle' &&
                    audioTrackingState &&
                    audioTrackingState.subtitleCuesCount > 0
                      ? `LIVE SRT • Baris #${
                          audioTrackingState.activeCueIndex >= 0
                            ? audioTrackingState.activeCueIndex + 1
                            : 1
                        }/${audioTrackingState.subtitleCuesCount}`
                      : audioTrackingState?.activeTarget
                        ? `LIVE FOKUS • Bab ${
                            audioTrackingState.activeTarget.chapterIndex + 1
                          } • #${audioTrackingState.activeTarget.paraIndex + 1}`
                        : `FOKUS AUDIO • Bab ${book.currentChapter + 1}`}
                  </span>
                </span>
                {audioTrackingState?.syncLabel && (
                  <span
                    className={`hidden md:inline text-[11px] font-mono truncate ${themeStyle.mutedText}`}
                  >
                    ({audioTrackingState.syncLabel})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {audioTrackingState && audioTrackingState.subtitleCuesCount > 0 && (
                  <div className="inline-flex items-center p-0.5 rounded-xl border border-white/15 bg-black/25">
                    <button
                      type="button"
                      onClick={() => {
                        setAudioFocusSource('epub');
                        setAudioFocusSourceManual(true);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        audioFocusSource === 'epub'
                          ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)]'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      Teks Novel (EPUB)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAudioFocusSource('subtitle');
                        setAudioFocusSourceManual(true);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        audioFocusSource === 'subtitle'
                          ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)]'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      Subtitle (.SRT) Langsung
                    </button>
                  </div>
                )}

                {audioTrackingState?.hasAudiobookTracks && (
                  <button
                    type="button"
                    disabled={audioTrackingState.syncingSpotAudio}
                    onClick={() => setSpotSyncRequest((c) => c + 1)}
                    title="Biarkan AI mendengarkan cuplikan audio saat ini & kunci ke teks"
                    className="px-2.5 py-1 rounded-xl border border-[var(--border-subtle,#333537)] bg-[var(--accent-soft,rgba(168,199,250,0.12))] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] text-[var(--accent,#a8c7fa)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    {audioTrackingState.syncingSpotAudio ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    <span>
                      {audioTrackingState.syncingSpotAudio
                        ? 'AI Mencari...'
                        : 'AI Cari'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCloseAudioFocusMode}
                  className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Tutup Fokus</span>
                </button>
              </div>
            </div>

            {/* Centered Zero-Scroll Reading Viewport */}
            <div
              onMouseUp={handleMouseOrKeySelection}
              onKeyUp={handleMouseOrKeySelection}
              className="flex-1 min-h-0 flex flex-col items-center justify-center px-3 sm:px-6 py-4 overflow-y-auto"
            >
              <div
                ref={focusArticleRef}
                data-furigana={prefs.furigana}
                {...wordColorDataProps}
                className={`jp-novel-reader-content w-full mx-auto space-y-3 ${
                  hasActiveBg && prefs.bgPanelOpacity > 0 && !prefs.cleanMode
                    ? 'p-4 sm:p-7 rounded-3xl shadow-xl'
                    : 'px-1 sm:px-3'
                }`}
                style={
                  {
                    maxWidth:
                      resolvedMaxWidthPx === null
                        ? '760px'
                        : `${resolvedMaxWidthPx}px`,
                    fontFamily: activeFontCss,
                    fontSize: `${prefs.fontSize}px`,
                    fontWeight: prefs.fontWeight,
                    lineHeight: prefs.lineHeight,
                    letterSpacing: `${prefs.letterSpacing}em`,
                    ...wordColorStyleVars,
                    ...articleGlassStyle,
                  } as React.CSSProperties
                }
              >
                {audioFocusSource === 'subtitle' &&
                audioTrackingState &&
                audioTrackingState.subtitleCuesCount > 0 ? (
                  audioTrackingState.subtitleWindow.length === 0 ? (
                    <div className="py-8 text-center text-sm opacity-75">
                      Tekan Play untuk memulai tampilan subtitle langsung.
                    </div>
                  ) : (
                    audioTrackingState.subtitleWindow.map((item) => {
                      const isActive =
                        item.index === audioTrackingState.activeCueIndex;
                      return (
                        <div
                          key={`srt-cue-${item.index}`}
                          onClick={() => {
                            if (window.getSelection()?.toString().trim()) return;
                            sendAudioControl('seekExact', item.startSec);
                          }}
                          title="Klik baris subtitle ini untuk langsung loncat audio ke detik tersebut"
                          className={`rounded-2xl transition-all duration-200 cursor-pointer ${
                            isActive
                              ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] border-l-4 border-[var(--border-subtle,#333537)] px-4 sm:px-6 py-4 shadow-lg'
                              : 'opacity-40 hover:opacity-85 px-4 py-1.5 text-[0.9em]'
                          }`}
                        >
                          <div
                            className={`text-[11px] font-mono mb-1 flex items-center gap-2 ${
                              isActive
                                ? 'text-[var(--accent,#a8c7fa)] font-bold'
                                : themeStyle.mutedText
                            }`}
                          >
                            <span>{formatFocusAudioTime(item.startSec)}</span>
                            <span>• Baris #{item.index + 1}</span>
                          </div>
                          <div className={isActive ? 'leading-relaxed' : ''}>
                            {item.text}
                          </div>
                        </div>
                      );
                    })
                  )
                ) : displayFocusEpubView.items.length === 0 ? (
                  <div className="py-8 text-center text-sm opacity-75">
                    Belum ada paragraf teks di buku ini.
                  </div>
                ) : (
                  displayFocusEpubView.items.map(({ pos, block: blk }) => {
                    const isActive = pos === displayFocusEpubView.activePos;
                    return (
                      <div
                        key={`focus-blk-${blk.globalIndex}`}
                        data-sync-chapter={blk.chapterIndex}
                        data-sync-para={blk.paraIndex}
                        onClick={(e) => {
                          if (window.getSelection()?.toString().trim()) return;
                          const targetEl = e.target as HTMLElement | null;
                          if (
                            targetEl &&
                            !calibrateClickMode &&
                            !e.shiftKey &&
                            tryHandleWordClick(targetEl)
                          ) {
                            e.stopPropagation();
                            return;
                          }
                          handleJumpFocusBlock(blk.chapterIndex, blk.paraIndex);
                        }}
                        title="Klik paragraf ini untuk langsung loncat audio ke bagian ini"
                        className={`rounded-2xl transition-all duration-200 cursor-pointer ${
                          isActive
                            ? 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] border-l-4 border-[var(--border-subtle,#333537)] px-4 sm:px-6 py-4 shadow-lg'
                            : pos < displayFocusEpubView.activePos
                              ? 'opacity-35 hover:opacity-85 px-4 py-1.5 text-[0.9em]'
                              : 'opacity-50 hover:opacity-90 px-4 py-1.5 text-[0.9em]'
                        }`}
                      >
                        {isActive && (
                          <div className="text-[11px] font-mono font-bold text-[var(--accent,#a8c7fa)] mb-1.5 flex items-center justify-between gap-2">
                            <span>
                              ● Bab {blk.chapterIndex + 1} • Paragraf #
                              {blk.paraIndex + 1}
                            </span>
                            <span className="opacity-75 font-normal">
                              Klik teks mana saja untuk lompat audio
                            </span>
                          </div>
                        )}
                        <div dangerouslySetInnerHTML={{ __html: sanitizeBookHtml(blk.html) }} />
                        {isActive && audioTrackingState?.activeCueText && (
                          <div className="mt-2.5 pt-2 border-t border-[var(--border-subtle,#333537)] text-xs font-sans text-[var(--accent,#a8c7fa)] flex items-start gap-1.5">
                            <span className="shrink-0">♪</span>
                            <span>{audioTrackingState.activeCueText}</span>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Bottom Compact Inline Focus Audio Controls Bar */}
            <div
              className={`relative shrink-0 px-3 sm:px-5 py-2.5 border-t backdrop-blur-md space-y-2 pb-[max(0.65rem,env(safe-area-inset-bottom))] ${
                hasActiveBg ? themeStyle.toolbarGlass : themeStyle.toolbar
              }`}
            >
              {/* Seekable Timeline Progress Bar */}
              {audioTrackingState && audioTrackingState.durationSec > 0 && (
                <div
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const frac = Math.min(
                      1,
                      Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width))
                    );
                    sendAudioControl(
                      'seekExact',
                      frac * audioTrackingState.durationSec
                    );
                  }}
                  title="Klik garis waktu untuk melompat ke detik mana saja"
                  className="w-full h-2.5 cursor-pointer flex items-center group"
                >
                  <div className="w-full h-1 group-hover:h-1.5 rounded-full bg-white/15 overflow-hidden transition-all">
                    <div
                      className="h-full bg-gradient-to-r from-[var(--accent,#a8c7fa)] to-[var(--accent,#a8c7fa)] transition-[width] duration-150"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            0,
                            (audioTrackingState.currentTimeSec /
                              Math.max(0.1, audioTrackingState.durationSec)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Timestamp */}
                <div
                  className={`text-[11px] font-mono shrink-0 ${themeStyle.mutedText}`}
                >
                  {formatFocusAudioTime(audioTrackingState?.currentTimeSec ?? 0)}{' '}
                  /{' '}
                  {formatFocusAudioTime(audioTrackingState?.durationSec ?? 0)}
                </div>

                {/* Main Transport Controls */}
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        audioFocusSource === 'epub' &&
                        focusEpubView.activePos > 0
                      ) {
                        const prevBlk =
                          speakableSyncBlocks[focusEpubView.activePos - 1];
                        if (prevBlk) {
                          handleJumpFocusBlock(
                            prevBlk.chapterIndex,
                            prevBlk.paraIndex
                          );
                          return;
                        }
                      }
                      sendAudioControl('prevItem');
                    }}
                    title="Baris / Paragraf Sebelumnya"
                    className={`px-2 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-0.5 cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Prev</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => sendAudioControl('seekDelta', -5)}
                    title="Mundur 5 detik"
                    className={`px-2 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-0.5 cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>5s</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => sendAudioControl('togglePlay')}
                    title={
                      audioTrackingState?.isPlaying
                        ? 'Jeda Audio'
                        : 'Putar Audio'
                    }
                    className="px-4 py-1.5 rounded-xl bg-[var(--accent,#a8c7fa)] hover:bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    {audioTrackingState?.isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5 fill-current" />
                        <span>Jeda</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Putar</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => sendAudioControl('seekDelta', 5)}
                    title="Maju 5 detik"
                    className={`px-2 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-0.5 cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    <span>5s</span>
                    <RotateCw className="w-3 h-3" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (
                        audioFocusSource === 'epub' &&
                        focusEpubView.activePos >= 0 &&
                        focusEpubView.activePos + 1 < speakableSyncBlocks.length
                      ) {
                        const nextBlk =
                          speakableSyncBlocks[focusEpubView.activePos + 1];
                        if (nextBlk) {
                          handleJumpFocusBlock(
                            nextBlk.chapterIndex,
                            nextBlk.paraIndex
                          );
                          return;
                        }
                      }
                      sendAudioControl('nextItem');
                    }}
                    title="Baris / Paragraf Berikutnya"
                    className={`px-2 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-0.5 cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Offset Quick Fine-Tune & Audio/SRT Drawer */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => sendAudioControl('offsetDelta', -0.5)}
                    title="Geser teks -0.5 detik"
                    className={`px-1.5 py-1 rounded-lg border text-[10px] font-mono font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    -0.5s
                  </button>
                  <span className="text-[10px] font-mono font-bold text-[var(--accent,#a8c7fa)] px-1">
                    {(audioTrackingState?.offsetSec ?? 0) >= 0 ? '+' : ''}
                    {(audioTrackingState?.offsetSec ?? 0).toFixed(1)}s
                  </span>
                  <button
                    type="button"
                    onClick={() => sendAudioControl('offsetDelta', 0.5)}
                    title="Geser teks +0.5 detik"
                    className={`px-1.5 py-1 rounded-lg border text-[10px] font-mono font-bold cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    +0.5s
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAudioPanelTab('file');
                      setShowAudioPanel(true);
                      setShowSettings(false);
                      setShowToc(false);
                      setShowBacklog(false);
                    }}
                    title="Buka panel Upload Audio / .SRT"
                    className={`ml-1 px-2.5 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    <Headphones className="w-3 h-3" />
                    <span className="hidden sm:inline">Audio/SRT</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : book && activeChapter && prefs.readingMode === 'vn' ? (
          /* VISUAL NOVEL (VN) MODE STAGE — Horizontal & Vertical Tategaki + Animations */
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onMouseUp={handleMouseOrKeySelection}
            onKeyUp={handleMouseOrKeySelection}
            className="flex-1 min-h-0 flex flex-col justify-between p-3 sm:p-6 overflow-hidden"
          >
            {/* Compact VN Controls Bar */}
            {!hideChrome && (
              <div className="max-w-4xl w-full mx-auto mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setShowBacklog(true);
                      setShowAudioPanel(false);
                    }}
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    <History className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)]" />
                    <span>Riwayat (H)</span>
                  </button>

                  <div
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xl border text-[11px] font-bold ${themeStyle.subtleBtn}`}
                  >
                    <span className="opacity-75">Paragraf:</span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePrefs({
                          vnParagraphsPerStep: Math.max(
                            1,
                            prefs.vnParagraphsPerStep - 1
                          ),
                        })
                      }
                      className="p-0.5 hover:text-[var(--accent,#a8c7fa)] cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono text-[var(--accent,#a8c7fa)] w-3 text-center">
                      {prefs.vnParagraphsPerStep}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePrefs({
                          vnParagraphsPerStep: Math.min(
                            8,
                            prefs.vnParagraphsPerStep + 1
                          ),
                        })
                      }
                      className="p-0.5 hover:text-[var(--accent,#a8c7fa)] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSettingsTab('vn');
                      setShowSettings(true);
                      setShowToc(false);
                      setShowBacklog(false);
                      setShowAudioPanel(false);
                    }}
                    title="Atur Gaya & Durasi Animasi VN"
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
                  >
                    <Sparkles className="w-3 h-3 text-[var(--accent,#a8c7fa)] shrink-0" />
                    <span>
                      {prefs.vnAnimation === 'none'
                        ? 'Instan'
                        : `${(prefs.vnAnimationDurationMs / 1000).toFixed(2)}d`}
                    </span>
                  </button>
                </div>

                <div className={`text-[11px] font-mono ${themeStyle.mutedText}`}>
                  {(() => {
                    const startNo = Math.min(
                      vnIndex + 1,
                      chapterParagraphs.length
                    );
                    const endNo = Math.min(
                      vnIndex + prefs.vnParagraphsPerStep,
                      chapterParagraphs.length
                    );
                    return (
                      <>
                        Paragraf {startNo}
                        {endNo > startNo ? `–${endNo}` : ''} /{' '}
                        {chapterParagraphs.length}
                      </>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* VN Reading Stage */}
            {chapterParagraphs.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-sm opacity-75">
                Bab ini tidak memiliki teks paragraf. Gunakan tombol Bab
                Berikutnya.
              </div>
            ) : (
              <div
                ref={
                  prefs.writingMode === 'horizontal'
                    ? vnCardScrollRef
                    : undefined
                }
                className={`flex-1 min-h-0 flex items-center justify-center ${
                  prefs.writingMode === 'vertical'
                    ? 'overflow-hidden px-2 sm:px-6 py-2'
                    : 'overflow-y-auto px-1 sm:px-4'
                }`}
              >
                <div
                  ref={
                    prefs.writingMode === 'vertical'
                      ? vnVerticalViewportRef
                      : undefined
                  }
                  className={`${
                    prefs.cleanMode ? '' : 'rounded-3xl border'
                  } ${
                    hasActiveBg || prefs.cleanMode || customPalette.hasCustomBg
                      ? 'bg-transparent'
                      : themeStyle.vnCard
                  } ${
                    !hasActiveBg &&
                    !prefs.cleanMode &&
                    prefs.novelTexture !== 'none'
                      ? novelPaperTextureClass
                      : ''
                  } ${
                    prefs.writingMode === 'vertical'
                      ? 'jp-scroll-viewport-vertical w-full max-w-4xl h-full max-h-[38rem] sm:max-h-[42rem] px-3 sm:px-6 py-3 sm:py-5'
                      : 'm-auto w-fit min-w-[min(100%,20rem)] max-w-full min-h-[clamp(9rem,28vh,18rem)] flex items-center justify-center p-5 sm:p-8'
                  }`}
                  data-paper-tone={customPalette.isDark ? 'dark' : 'light'}
                  data-writing-mode={prefs.writingMode}
                  style={{
                    ...(prefs.writingMode === 'horizontal'
                      ? {
                          maxWidth:
                            resolvedMaxWidthPx === null
                              ? 'none'
                              : `${resolvedMaxWidthPx}px`,
                        }
                      : resolvedVHeightPx !== null
                        ? { maxHeight: `min(100%, ${resolvedVHeightPx}px)` }
                        : {}),
                    ...vnCardStyle,
                  }}
                >
                  <article
                    key={`vn-card-${book.currentChapter}-${vnIndex}-${prefs.writingMode}-${prefs.vnParagraphsPerStep}`}
                    data-reader-zoom="1"
                    ref={articleRef}
                    onPointerDown={handleArticlePointerDown}
                    onPointerMove={handleArticlePointerMove}
                    onClick={handleArticleClickForAudio}
                    data-furigana={prefs.furigana}
                    {...wordColorDataProps}
                    className={`jp-novel-reader-content ${contentDirClass} ${cleanClass} ${
                      [isAudioClickable ? 'jp-audio-clickable' : '', calibrateClickMode ? 'jp-audio-calibrate-mode' : ''].filter(Boolean).join(' ')
                    } ${
                      prefs.writingMode === 'vertical' ? widthClass : ''
                    } ${indentClass}`}
                    style={
                      {
                        fontFamily: activeFontCss,
                        fontSize: `${prefs.fontSize}px`,
                        fontWeight: prefs.fontWeight,
                        lineHeight: prefs.lineHeight,
                        letterSpacing: `${prefs.letterSpacing}em`,
                        '--jp-para-gap': `${prefs.paragraphSpacing}em`,
                        ...wordColorStyleVars,
                      } as React.CSSProperties
                    }
                  >
                    {displayVnParagraphs.map((p, idx) => (
                      <div
                        key={`${book.currentChapter}-${vnIndex}-${p.id}`}
                        data-vn-reveal="true"
                        data-sync-chapter={book.currentChapter}
                        data-sync-para={vnIndex + idx}
                        className="jp-sync-block"
                        dangerouslySetInnerHTML={{ __html: sanitizeBookHtml(p.html) }}
                      />
                    ))}
                  </article>
                </div>
              </div>
            )}

            {/* VN Stepper Footer Bar */}
            {!hideChrome && (
              <div className="max-w-3xl w-full mx-auto pt-3 flex items-center justify-between gap-2 pb-[env(safe-area-inset-bottom)]">
                <button
                  type="button"
                  onClick={() => handleStepBackward()}
                  className={`px-4 py-2.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${themeStyle.subtleBtn}`}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Mundur</span>
                </button>

                <div className="flex-1 flex justify-center px-2">
                  {vnWheelEdgeHint && (
                    <span
                      data-testid="vn-wheel-edge-hint"
                      className={`px-3 py-1 rounded-full border text-[11px] font-bold animate-fade-in ${themeStyle.subtleBtn}`}
                    >
                      {vnWheelEdgeHint === 'next'
                        ? 'Sudah di ujung paragraf — scroll lagi untuk lanjut'
                        : 'Sudah di awal paragraf — scroll lagi untuk mundur'}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleStepForward()}
                  className="btn-crimson px-5 sm:px-7 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Lanjut</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ) : book && activeChapter && prefs.readingMode === 'paginated' ? (
          /* PAGINATED FULL-BOOK VIEWPORT (Horizontal CSS Multi-Column & Vertical RTL) */
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className={`flex-1 min-h-0 flex flex-col overflow-hidden ${
              prefs.cleanMode
                ? 'px-3 sm:px-6 py-4 sm:py-6'
                : 'px-2 sm:px-5 py-2.5 sm:py-4'
            }`}
          >
            <div
              data-theme-tone={customPalette.isDark ? 'dark' : 'light'}
              className={`relative jp-paged-stage mx-auto w-full flex flex-col overflow-hidden ${
                prefs.writingMode === 'horizontal'
                  ? 'flex-1 min-h-0'
                  : resolvedVHeightPx === null
                    ? 'flex-1 min-h-0'
                    : 'h-full my-auto'
              } ${
                hasActiveBg && prefs.bgPanelOpacity > 0 && !prefs.cleanMode
                  ? 'px-4 py-4 sm:px-8 sm:py-6 shadow-xl'
                  : 'px-1 sm:px-3 py-1 sm:py-2'
              }`}
              style={
                {
                  ...(prefs.writingMode === 'horizontal'
                    ? {
                        maxWidth:
                          resolvedMaxWidthPx === null
                            ? 'none'
                            : `${resolvedMaxWidthPx}px`,
                      }
                    : resolvedVHeightPx !== null
                      ? { maxHeight: `${resolvedVHeightPx}px` }
                      : {}),
                  ...articleGlassStyle,
                  '--jp-paper-bg': customPalette.hasCustomBg
                    ? customPalette.bgHex
                    : (READER_THEME_FALLBACK_HEX[effectiveTheme]?.bg ?? '#1b1d21'),
                } as React.CSSProperties & { '--jp-paper-bg': string }
              }
            >
              <div
                ref={scrollContainerRef}
                onScroll={handleScroll}
                onMouseUp={handleMouseOrKeySelection}
                onKeyUp={handleMouseOrKeySelection}
                className={
                  prefs.writingMode === 'vertical'
                    ? 'jp-paged-v-viewport'
                    : 'jp-paged-h-viewport'
                }
              >
                <article data-reader-zoom="1"
                  ref={articleRef}
                  onPointerDown={handleArticlePointerDown}
                  onPointerMove={handleArticlePointerMove}
                  onClick={handleArticleClickForAudio}
                  data-furigana={prefs.furigana}
                  {...wordColorDataProps}
                  className={`jp-novel-reader-content ${contentDirClass} ${indentClass} ${cleanClass} ${
                    [isAudioClickable ? 'jp-audio-clickable' : '', calibrateClickMode ? 'jp-audio-calibrate-mode' : ''].filter(Boolean).join(' ')
                  } ${
                    prefs.writingMode === 'vertical'
                      ? 'jp-paged-v-article'
                      : 'jp-paged-h-article'
                  }`}
                  style={
                    {
                      fontFamily: activeFontCss,
                      fontSize: `${prefs.fontSize}px`,
                      fontWeight: prefs.fontWeight,
                      lineHeight: prefs.lineHeight,
                      letterSpacing: `${prefs.letterSpacing}em`,
                      '--jp-para-gap': `${prefs.paragraphSpacing}em`,
                      ...wordColorStyleVars,
                      ...(prefs.writingMode === 'horizontal' && pagedWidthPx > 0
                        ? {
                            // Article has CSS zoom (content zoom); divide by zoom so the
                            // physical column width/gap still fit the viewport exactly.
                            '--jp-page-width': `${pagedWidthPx / contentZoom}px`,
                            '--jp-page-gap': `${PAGE_GAP / contentZoom}px`,
                          }
                        : {}),
                    } as React.CSSProperties
                  }
                >
                  <BookChaptersContent
                    chapters={windowedChapters}
                    startIndex={chapterWindow.start}
                    totalChapters={displayChapters.length}
                    showChapterDividers={true}
                    onLoadPrevChapter={handleLoadPreviousWindowChapter}
                  />
                </article>
              </div>
              <div
                ref={paperStageRef}
                aria-hidden="true"
                className="jp-paper-flip-stage"
              >
                <div ref={paperSheetRef} className="jp-paper-flip-sheet">
                  <div className="jp-paper-flip-face jp-paper-flip-face-front">
                    <div
                      ref={paperFrontRef}
                      className="jp-paper-flip-snapshot"
                    />
                    <div
                      ref={paperShadeRef}
                      className="jp-paper-flip-shade"
                    />
                    <div className="jp-paper-flip-sheen" />
                  </div>
                  <div className="jp-paper-flip-face jp-paper-flip-face-back">
                    <div
                      ref={paperBackRef}
                      className="jp-paper-flip-snapshot jp-paper-flip-snapshot-back"
                    />
                    <div className="jp-paper-flip-shade" />
                    <div className="jp-paper-flip-sheen" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : book && activeChapter ? (
          /* CONTINUOUS FULL-BOOK SCROLL VIEWPORT (Horizontal & Vertical Tategaki) */
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            onWheel={handleWheel}
            onMouseUp={handleMouseOrKeySelection}
            onKeyUp={handleMouseOrKeySelection}
            className={`flex-1 min-h-0 ${
              prefs.writingMode === 'vertical'
                ? `jp-scroll-viewport-vertical ${
                    prefs.cleanMode || prefs.maxWidth === 'full'
                      ? 'px-3 sm:px-6 py-4 sm:py-6'
                      : 'px-4 sm:px-10 py-5 sm:py-8'
                  }`
                : `jp-continuous-scroller overflow-y-auto overflow-x-hidden ${
                    prefs.cleanMode
                      ? 'px-4 sm:px-8 py-5 sm:py-7'
                      : prefs.maxWidth === 'full'
                        ? 'px-3 sm:px-6 py-5 sm:py-8'
                        : 'px-4 sm:px-8 py-6 sm:py-10'
                  }`
            }`}
          >
            <article data-reader-zoom="1"
              ref={articleRef}
              onPointerDown={handleArticlePointerDown}
              onPointerMove={handleArticlePointerMove}
              onClick={handleArticleClickForAudio}
              data-furigana={prefs.furigana}
              {...wordColorDataProps}
              className={`jp-novel-reader-content ${contentDirClass} ${widthClass} ${indentClass} ${cleanClass} ${
                [isAudioClickable ? 'jp-audio-clickable' : '', calibrateClickMode ? 'jp-audio-calibrate-mode' : ''].filter(Boolean).join(' ')
              } ${
                hasActiveBg &&
                prefs.bgPanelOpacity > 0 &&
                !prefs.cleanMode &&
                prefs.writingMode === 'horizontal'
                  ? 'px-4 py-5 sm:px-8 sm:py-8 shadow-xl'
                  : ''
              }`}
              style={
                {
                  fontFamily: activeFontCss,
                  fontSize: `${prefs.fontSize}px`,
                  fontWeight: prefs.fontWeight,
                  lineHeight: prefs.lineHeight,
                  letterSpacing: `${prefs.letterSpacing}em`,
                  '--jp-para-gap': `${prefs.paragraphSpacing}em`,
                  ...wordColorStyleVars,
                  ...(prefs.writingMode === 'horizontal'
                    ? {
                        width: '100%',
                        maxWidth:
                          resolvedMaxWidthPx === null
                            ? 'none'
                            : `${resolvedMaxWidthPx}px`,
                      }
                    : resolvedVHeightPx !== null
                      ? { maxHeight: `min(100%, ${resolvedVHeightPx}px)` }
                      : { maxHeight: '100%', height: '100%' }),
                  ...articleGlassStyle,
                } as React.CSSProperties & Record<'--jp-para-gap', string>
              }
            >
              <BookChaptersContent
                chapters={windowedChapters}
                startIndex={chapterWindow.start}
                totalChapters={displayChapters.length}
                showChapterDividers={true}
                onLoadPrevChapter={handleLoadPreviousWindowChapter}
              />
            </article>
          </div>
        ) : (
          /* ONBOARDING / IMPORT EPUB VIEW (when no book loaded for this storageKey yet) */
          <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 sm:py-10">
            <div className="max-w-2xl mx-auto py-4 space-y-5">
              <div
                className={`rounded-2xl border p-6 text-center space-y-4 ${themeStyle.panel}`}
              >
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] text-xs font-extrabold">
                  <span>✓ 100% Support Philia &amp; Sentence Mining (DOM Murni)</span>
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-xl sm:text-2xl font-extrabold">
                    {target.title}
                  </h2>
                  <p className={`text-xs sm:text-sm leading-relaxed ${themeStyle.mutedText}`}>
                    Dilengkapi <strong>Mode VN + Animasi</strong>,{' '}
                    <strong>Vertikal (縦書き)</strong>, pengaturan jumlah
                    paragraf per tampil, Bookmark, &amp; <strong>Shortcut Keyboard</strong>{' '}
                    — semua merender HTML murni agar <strong>Philia</strong>{' '}
                    lancar scan kata &amp; kalimat.
                  </p>
                </div>

                {/* 2-step quick onboarding */}
                <div className="grid sm:grid-cols-2 gap-3 text-left pt-1">
                  {target.downloadUrl && (
                    <a
                      href={directEpubDownloadUrl || 'https://epub.moe/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (directEpubDownloadUrl) {
                          toast.success('Mengunduh file EPUB dari Epub.moe...');
                        } else {
                          handleOpenEpubPortal(target.title);
                        }
                      }}
                      className={`p-4 rounded-xl border transition flex flex-col justify-between gap-2 ${themeStyle.subtleBtn}`}
                    >
                      <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent,#a8c7fa)] font-bold">
                        Langkah 1 (Jika belum punya file)
                      </div>
                      <div className="font-extrabold text-sm flex items-center gap-1.5">
                        <Download className="w-4 h-4 text-[var(--accent,#a8c7fa)] shrink-0" />
                        <span>
                          {directEpubDownloadUrl
                            ? 'Unduh .EPUB Langsung (Epub.moe)'
                            : 'Unduh .EPUB di Epub.moe'}
                        </span>
                      </div>
                      <p className={`text-[11px] ${themeStyle.mutedText}`}>
                        {directEpubDownloadUrl
                          ? 'File .EPUB langsung terunduh dari Epub.moe — setelah selesai, tarik file .epub ke kotak di kanan.'
                          : 'Buka Epub.moe (judul otomatis disalin — cukup tekan Ctrl+V → Enter → Download), lalu tarik file .epub ke kotak di kanan.'}
                      </p>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={importing}
                    className={`p-4 rounded-xl border-2 border-dashed border-[var(--border-subtle,#333537)] bg-[var(--accent-soft,rgba(168,199,250,0.12))] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] transition text-left flex flex-col justify-between gap-2 cursor-pointer ${
                      target.downloadUrl ? '' : 'sm:col-span-2'
                    }`}
                  >
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent,#a8c7fa)] font-bold">
                      {target.downloadUrl
                        ? 'Langkah 2 (Sekali seumur hidup)'
                        : 'Muat Novel EPUB / TXT'}
                    </div>
                    <div className="font-extrabold text-sm flex items-center gap-1.5 text-[var(--accent,#a8c7fa)]">
                      {importing ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <FileUp className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {importing
                          ? 'Membaca isi EPUB...'
                          : 'Pilih atau Tarik File .EPUB ke Sini'}
                      </span>
                    </div>
                    <p className={`text-[11px] ${themeStyle.mutedText}`}>
                      Tersimpan permanen di browser (IndexedDB). Lain kali klik
                      baca langsung terbuka!
                    </p>
                  </button>
                </div>

                {/* 1-click Pure HTML Web Novel portals for instant Philia without downloading */}
                <div className="pt-2 border-t border-white/10 text-left flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-[11px] font-bold ${themeStyle.mutedText}`}>
                    Atau Baca Langsung Online (Support Philia, Tanpa Download):
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <a
                      href={`https://yomou.syosetu.com/search.php?word=${encodeURIComponent(
                        target.title
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 rounded-lg bg-[var(--accent-soft,rgba(168,199,250,0.12))] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Syosetu (なろう)
                    </a>
                    <a
                      href={`https://kakuyomu.jp/search?q=${encodeURIComponent(
                        target.title
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 rounded-lg bg-[var(--accent-soft,rgba(168,199,250,0.12))] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Kakuyomu
                    </a>
                  </div>
                </div>

                {target.volumes && target.volumes.length > 1 && (
                  <div className="pt-2 border-t border-white/10 text-left space-y-2">
                    <div className={`text-[11px] font-bold ${themeStyle.mutedText}`}>
                      Unduh Volume Spesifik Langsung dari Epub.moe:
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {target.volumes.map((v, i) => (
                        <a
                          key={v.md5}
                          href={getEpubMoeDownloadUrl(v)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Unduh EPUB: ${v.title}`}
                          onClick={() =>
                            toast.success(`Mengunduh EPUB Vol ${i + 1}...`)
                          }
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 ${themeStyle.subtleBtn}`}
                        >
                          <Download className="w-3 h-3" />
                          Vol {i + 1}
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Optional Direct Yatsu Book Link */}
                <div className="pt-3 border-t border-white/10 text-left space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)]" />
                      Atau Hubungkan Link Buku di Yatsu Reader
                    </span>
                    <a
                      href={directYatsuUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-[var(--accent,#a8c7fa)] hover:underline inline-flex items-center gap-1"
                    >
                      Buka Yatsu sekarang <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <form onSubmit={handleSaveYatsuLink} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Tempel URL buku Yatsu (https://app.yatsu.moe/b?id=...) atau ID buku"
                      value={yatsuInput}
                      onChange={(e) => setYatsuInput(e.target.value)}
                      className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-black/25 border border-white/15 text-xs focus:outline-none focus:border-[var(--border-subtle,#333537)]"
                    />
                    <button
                      type="submit"
                      className="btn-crimson px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                    >
                      Simpan Link
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* DRIVE-STYLE NON-BLOCKING TANYA AI SIDE PANEL */}
      <ReaderAiTutorModal
        open={aiTutorTarget !== null}
        sentence={aiTutorTarget?.sentence ?? ''}
        contextParagraph={aiTutorTarget?.contextParagraph ?? ''}
        bookTitle={book?.title}
        requestToken={aiTutorTarget?.token ?? 0}
        onClose={() => setAiTutorTarget(null)}
        onSpeakSentence={(text) => {
          const clean = text.trim();
          if (!clean) return;
          setAudioDockMounted(true);
          setOneShotSpeakRequest({ id: Date.now(), text: clean });
        }}
        theme={effectiveTheme}
        accentColor={readerAccent || undefined}
        customBgHex={customPalette.hasCustomBg ? customPalette.bgHex : undefined}
        customCardHex={
          customPalette.hasCustomBg ? customPalette.cardBgHex : undefined
        }
        customTextHex={
          customPalette.hasCustomText || customPalette.hasCustomBg
            ? customPalette.textHex
            : undefined
        }
        customBorder={
          customPalette.hasCustomBg ? customPalette.borderColor : undefined
        }
      />
      </div>

      {/* FLOATING SENTENCE HELPER BAR ON TEXT SELECTION (hidden while dictionary lookup popup is open) */}
      {selectedSentence && !activeDictLookup && book && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={() => {
            if (selectionClearTimerRef.current !== null) {
              window.clearTimeout(selectionClearTimerRef.current);
              selectionClearTimerRef.current = null;
            }
          }}
          data-testid="reader-selection-bar"
          style={{
            backgroundColor: 'var(--bg-surface, #1e1f20)',
            borderColor: 'var(--border-subtle, #333537)',
            color: 'var(--text-primary, #e3e3e3)',
          }}
          className="fixed top-[4.25rem] sm:top-auto sm:bottom-16 inset-x-0 mx-auto w-fit z-30 px-1.5 py-1 rounded-[10px] border shadow-lg flex items-center gap-0.5 max-w-[94vw] flex-wrap sm:flex-nowrap"
        >
          <span
            style={{ color: 'var(--text-muted, var(--text-secondary, #8e918f))' }}
            className="text-[11.5px] truncate max-w-[140px] px-2"
          >
            {selectedSentence}
          </span>
          <span
            aria-hidden="true"
            className="w-px h-4 shrink-0"
            style={{ backgroundColor: 'var(--border-subtle, #333537)' }}
          />
          <button
            type="button"
            onClick={handleSpeakSelectedSentence}
            title="Bacakan kalimat ini dengan suara Jepang"
            style={{ color: 'var(--text-primary, #e3e3e3)' }}
            className="px-2.5 py-1 rounded-md hover:bg-current/[0.08] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
          >
            <Volume2 className="w-3.5 h-3.5 opacity-75" />
            Bacakan
          </button>
          <span
            aria-hidden="true"
            className="w-px h-4 shrink-0"
            style={{ backgroundColor: 'var(--border-subtle, #333537)' }}
          />
          <button
            type="button"
            data-testid="reader-selection-ask-ai"
            onClick={handleExplainSelectedSentence}
            title="Tanya arti & tata bahasa kalimat ini ke AI"
            style={{ color: 'var(--text-primary, #e3e3e3)' }}
            className="px-2.5 py-1 rounded-md hover:bg-current/[0.08] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
          >
            Jelaskan
          </button>
          <span
            aria-hidden="true"
            className="w-px h-4 shrink-0"
            style={{ backgroundColor: 'var(--border-subtle, #333537)' }}
          />
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(selectedSentence);
              toast.success('Kalimat disalin');
            }}
            style={{ color: 'var(--text-primary, #e3e3e3)' }}
            className="px-2.5 py-1 rounded-md hover:bg-current/[0.08] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
          >
            <Copy className="w-3.5 h-3.5 opacity-75" />
            Salin
          </button>
          <span
            aria-hidden="true"
            className="w-px h-4 shrink-0"
            style={{ backgroundColor: 'var(--border-subtle, #333537)' }}
          />
          <a
            href={`https://jisho.org/search/${encodeURIComponent(selectedSentence)}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--text-primary, #e3e3e3)' }}
            className="px-2.5 py-1 rounded-md hover:bg-current/[0.08] text-xs font-medium inline-flex items-center gap-1.5 transition shrink-0"
          >
            <Search className="w-3.5 h-3.5 opacity-75" />
            Jisho
          </a>
        </div>
      )}

      {/* HACHIDORI / YOMITAN OFFLINE DICTIONARY LOOKUP POPUP (LIVE PREVIEW WHEN TAB KAMUS OPEN) */}
      {(() => {
        const showLivePreview =
          !activeDictLookup &&
          showSettings &&
          settingsTab === 'dict' &&
          (isMobileViewport ? mobileDictPreviewOpen : !dictPreviewDismissed);
        const vwNow = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const previewLookup: ActiveDictLookup | null = showLivePreview
          ? {
              result: {
                queryText: '凄い',
                matchedText: '凄い',
                candidates: ['凄い', 'すごい'],
                elapsedMs: 12,
                entries: [
                  {
                    expression: '凄い',
                    reading: 'すごい',
                    matchedSurface: '凄い',
                    dictId: 'preview-jitendex',
                    dictTitle: 'Jitendex JP-ID',
                    dictPriority: 0,
                    tags: ['adjektiva-i', 'JLPT N4'],
                    rules: [],
                    score: 100,
                    glossary: [
                      'hebat; luar biasa; mengagumkan',
                      'sangat; luar biasa (intensifier)',
                    ],
                    pitches: [2],
                    freqs: ['Umum'],
                    display: {
                      info: [
                        {
                          label: 'Konsep',
                          text: 'Menyatakan kesan kuat terhadap sesuatu yang luar biasa hebat, mengagumkan, atau ekstrem.',
                        },
                      ],
                      senses: [
                        {
                          tags: ['adjektiva-i'],
                          glosses: [
                            'hebat; luar biasa; menakjubkan',
                            'mengerikan; dahsyat',
                          ],
                          notes: [
                            {
                              label: 'Catatan',
                              text: 'Sering ditulis dengan hiragana すごい dalam percakapan sehari-hari.',
                            },
                          ],
                          examples: [
                            {
                              ja: 'この小説の展開は本当に凄い！',
                              id: 'Alur cerita novel ini benar-benar luar biasa!',
                            },
                          ],
                          xrefs: [],
                        },
                      ],
                      notes: [],
                      examples: [],
                      xrefs: [],
                    },
                  },
                ],
              },
              anchorRect:
                vwNow >= 640
                  ? {
                      top: 86,
                      left: Math.max(20, vwNow - 416 - 460),
                      bottom: 92,
                      width: 44,
                    }
                  : { top: 12, left: 12, bottom: 20, width: 44 },
              selectedStatus: 'learning',
            }
          : null;
        const effectiveLookup = activeDictLookup ?? previewLookup;
        if (!effectiveLookup) return null;

        return (
          <ReaderDictPopup
            lookup={effectiveLookup}
            panelClassName={themeStyle.panel}
            subtleBtnClass={themeStyle.subtleBtn}
            mutedTextClass={themeStyle.mutedText}
            isDark={customPalette.isDark}
            popupPrefs={dictPrefs.popup}
            autoAudio={dictPrefs.autoAudio}
            isHoverOpened={dictPopupHoverOpenedRef.current}
            isPreview={showLivePreview}
            writingMode={prefs.writingMode}
            onUpdatePopupPrefs={(patch) => {
              const next = {
                ...dictPrefs,
                popup: { ...dictPrefs.popup, ...patch },
              };
              setDictPrefs(next);
              saveDictPrefs(next);
            }}
            onSetStatus={(lemma, st) => {
              if (showLivePreview) {
                toast(`Preview: status 「${lemma}」 → ${st}`);
                return;
              }
              setWordVocabStatus(lemma, st);
              setActiveDictLookup((prev) =>
                prev ? { ...prev, selectedStatus: st } : null
              );
            }}
            onSpeakWord={(text) => {
              setAudioDockMounted(true);
              setOneShotSpeakRequest({ id: Date.now(), text });
            }}
            onAskAi={(sentence) => {
              aiTargetRangeRef.current = null;
              setAiTutorTarget({
                sentence,
                contextParagraph: '',
                token: Date.now(),
              });
            }}
            onOpenDictSettings={() => {
              closeDictLookup(false);
              setSettingsTab('dict');
              setShowSettings(true);
            }}
            ankiConfig={ankiConfig}
            onOpenAnkiSettings={() => {
              closeDictLookup(false);
              setSettingsTab('anki');
              setShowSettings(true);
            }}
            onClose={() => {
              if (showLivePreview) {
                if (isMobileViewport) {
                  setMobileDictPreviewOpen(false);
                } else {
                  setDictPreviewDismissed(true);
                }
                return;
              }
              closeDictLookup(true);
            }}
          />
        );
      })()}

      {/* PER-NOVEL AUDIOBOOK & AI NARATOR DOCK */}
      {book && activeChapter && audioDockMounted && (
        <Suspense fallback={null}>
          <ReaderAudiobookDock
          open={showAudioPanel}
          initialTab={audioPanelTab}
          onClose={() => setShowAudioPanel(false)}
          onOpenDrawer={(tab) => {
            setAudioPanelTab(tab);
            setShowAudioPanel(true);
            setShowSettings(false);
            setShowToc(false);
            setShowBacklog(false);
          }}
          bookStorageKey={book.storageKey}
          bookTitle={book.title}
          chapterCount={book.chapters.length}
          chapterTitles={chapterTitles}
          currentChapterIndex={book.currentChapter}
          chapterParagraphs={chapterParagraphs}
          allSyncBlocks={annotatedBook.syncBlocks}
          readingMode={prefs.readingMode}
          vnIndex={vnIndex}
          vnParagraphsPerStep={prefs.vnParagraphsPerStep}
          scrollRatio={liveScrollRatioRef.current}
          isFullscreenOrZen={isFullscreenOrZen}
          themeStyle={themeStyle}
          hasActiveBg={hasActiveBg}
          oneShotSpeakRequest={oneShotSpeakRequest}
          jumpAudioRequest={jumpAudioRequest}
          spotSyncRequest={spotSyncRequest}
          audioFocusMode={audioFocusMode}
          onToggleFocusMode={() => {
            if (audioFocusMode) {
              handleCloseAudioFocusMode();
            } else {
              setAudioFocusMode(true);
            }
            setShowAudioPanel(false);
          }}
          audioControlRequest={audioControlRequest}
          onAdvanceVnStep={handleStepForward}
          onSwitchChapter={(idx) => handleSwitchChapter(idx)}
          onPlaybackStatusChange={(st) => setAudioPlaybackActive(st.active)}
          onTrackingStateChange={handleTrackingStateChange}
        />
        </Suspense>
      )}

      {/* Mini player audiobook (ala Spotify) */}
      {audioTrackingState?.hasAudiobookTracks &&
        !audioFocusMode &&
        (audioTrackingState.isPlaying ||
          audioTrackingState.currentTimeSec > 0) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-3">
            <div
              className={`pointer-events-auto w-full max-w-xl rounded-2xl border px-3 py-2 flex items-center gap-3 shadow-2xl backdrop-blur-md ${
                hasActiveBg ? themeStyle.toolbarGlass : themeStyle.toolbar
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <Headphones className="w-4 h-4 opacity-80" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-extrabold truncate">
                  {audioTrackingState.trackName || 'Audiobook'}
                </div>
                <div
                  className={`text-[10px] font-mono truncate ${themeStyle.mutedText}`}
                >
                  {audioTrackingState.trackIndex}/
                  {audioTrackingState.trackCount} •{' '}
                  {formatFocusAudioTime(audioTrackingState.currentTimeSec)} /{' '}
                  {formatFocusAudioTime(audioTrackingState.durationSec)}
                </div>
                <div className="mt-1 h-1 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[var(--accent,#a8c7fa)] to-[var(--accent,#a8c7fa)] transition-[width] duration-150"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(
                          0,
                          audioTrackingState.durationSec > 0
                            ? (audioTrackingState.currentTimeSec /
                                audioTrackingState.durationSec) *
                                100
                            : 0
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => sendAudioControl('prevItem')}
                  title="Track sebelumnya"
                  className={`p-2 rounded-xl border cursor-pointer ${themeStyle.subtleBtn}`}
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => sendAudioControl('togglePlay')}
                  title={audioTrackingState.isPlaying ? 'Jeda' : 'Lanjutkan'}
                  className="p-2.5 rounded-full bg-white text-slate-900 hover:bg-white/90 cursor-pointer"
                >
                  {audioTrackingState.isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => sendAudioControl('nextItem')}
                  title="Track berikutnya"
                  className={`p-2 rounded-xl border cursor-pointer ${themeStyle.subtleBtn}`}
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

      {/* BOTTOM SLIDE / PAGE & CHAPTER NAVIGATION BAR */}
      {!hideChrome &&
        !audioFocusMode &&
        book &&
        activeChapter &&
        prefs.readingMode !== 'vn' && (
          <footer
            className={`relative z-20 shrink-0 px-2.5 sm:px-5 py-2 border-t flex items-center justify-between gap-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${
              aiTutorTarget !== null ? 'max-md:hidden' : ''
            } ${
              hasActiveBg
                ? themeStyle.toolbarGlass
                : themeStyle.toolbar
            }`}
          >
            {/* Clickable 3px full-book progress bar */}
            <div
              onClick={handleScrubBookProgress}
              title="Klik untuk lompat posisi baca dalam buku"
              className="absolute -top-1 inset-x-0 h-2.5 cursor-pointer group z-30 flex items-center"
            >
              <div className="w-full h-[3px] group-hover:h-1 bg-white/10 transition-all overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[var(--accent,#a8c7fa)] to-[var(--accent,#a8c7fa)] transition-[width] duration-150"
                  style={{ width: `${Math.min(100, Math.max(0, bookBarPct))}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={book.currentChapter <= 0}
                onClick={() => handleSwitchChapter(book.currentChapter - 1)}
                title="Bab Sebelumnya ([)"
                className="p-2 rounded-full opacity-55 hover:opacity-100 hover:bg-current/10 disabled:opacity-25 transition cursor-pointer"
              >
                <ChevronsLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleStepBackward()}
                title="Halaman / Slide Sebelumnya"
                className={`px-3 sm:px-3.5 py-1.5 rounded-full border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${themeStyle.subtleBtn}`}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
            </div>

            <div
              className={`min-w-0 flex-1 text-[11px] font-mono text-center truncate flex items-center justify-center gap-1 ${themeStyle.mutedText}`}
            >
              <button
                type="button"
                onClick={() => {
                  setShowToc(true);
                  setShowSettings(false);
                  setShowBacklog(false);
                  setShowAudioPanel(false);
                }}
                title="Buka Daftar Bab & Bookmark"
                className="min-w-0 truncate px-2 py-1 rounded-lg hover:bg-white/10 transition cursor-pointer inline-flex items-center gap-1.5"
              >
                <span className="truncate max-w-[8rem] sm:max-w-xs font-semibold">
                  Bab {book.currentChapter + 1}/{book.chapters.length}
                </span>
                <span>•</span>
                <span>
                  Hal {pageInfo.current}/{pageInfo.total}
                </span>
                <span>•</span>
                <span>{readingProgressStats.bookPct}%</span>
              </button>
              <ReaderLiveFooterSpeedButton
                subscribe={subscribeLiveStats}
                getSnapshot={getLiveStatsSnapshot}
                onOpenStats={handleOpenStatsModal}
              />
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleStepForward()}
                title="Halaman / Slide Berikutnya"
                className="btn-crimson px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
              >
                <span>Lanjut</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={book.currentChapter >= book.chapters.length - 1}
                onClick={() => handleSwitchChapter(book.currentChapter + 1)}
                title="Bab Berikutnya (])"
                className="p-2 rounded-full opacity-55 hover:opacity-100 hover:bg-current/10 disabled:opacity-25 transition cursor-pointer"
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </footer>
        )}

      {/* OPTIONAL FLOATING MINI READING SPEED HUD */}
      {prefs.showSpeedHud && book && !audioFocusMode && !showStatsModal && (
        <ReaderLiveFloatingSpeedHud
          remainingBookChars={Math.max(
            0,
            book.totalChars - readingProgressStats.readChars
          )}
          hideChrome={hideChrome}
          readingMode={prefs.readingMode}
          panelClassName={themeStyle.panel}
          subscribe={subscribeLiveStats}
          getSnapshot={getLiveStatsSnapshot}
          onOpenStats={handleOpenStatsModal}
        />
      )}

      {/* READING STATISTICS & SPEED MODAL */}
      {showStatsModal && (
        <ReaderStatsModalLiveHost
          onClose={() => setShowStatsModal(false)}
          book={book}
          readCharsInBook={readingProgressStats.readChars}
          chapterRemainingChars={readingProgressStats.chapterRemainingChars}
          bookPct={readingProgressStats.bookPct}
          showSpeedHud={prefs.showSpeedHud}
          onToggleShowSpeedHud={() =>
            updatePrefs({ showSpeedHud: !prefs.showSpeedHud })
          }
          onTogglePause={handleToggleSessionPause}
          onResetSession={handleResetSessionStats}
          onLogSessionToTracker={(mins) => handleLogTimerSession(mins)}
          onJumpChapter={(chIdx) => handleSwitchChapter(chIdx)}
          themeStyle={themeStyle}
          subscribe={subscribeLiveStats}
          getSnapshot={getLiveStatsSnapshot}
        />
      )}
      {/* FULL-SCREEN ILLUSTRATION LIGHTBOX VIEWER */}
      {lightboxIndex !== null && bookIllustrations[lightboxIndex] && (() => {
        const activeIllu = bookIllustrations[lightboxIndex];
        return (
          <div
            data-testid="reader-illustration-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label="Penampil Ilustrasi Penuh"
            className="fixed inset-0 z-[130] bg-black/95 text-white flex flex-col animate-fade-in"
          >
            {/* Top Bar */}
            <div className="shrink-0 px-3 sm:px-5 py-2.5 pt-[max(0.6rem,env(safe-area-inset-top))] border-b border-white/10 flex items-center justify-between gap-2 bg-black/60 backdrop-blur-md">
              <div className="min-w-0 flex items-center gap-2.5">
                <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-mono font-bold shrink-0">
                  {lightboxIndex + 1} / {bookIllustrations.length}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">
                    {activeIllu.label}
                  </div>
                  <div className="text-[10px] text-white/60 truncate">
                    Bab {activeIllu.chapterIndex + 1}: {activeIllu.chapterTitle}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handleSwitchChapter(activeIllu.chapterIndex);
                    setLightboxIndex(null);
                    setShowToc(false);
                  }}
                  className="h-8 px-3 rounded-full bg-current/[0.10] hover:bg-current/[0.16] border border-current/20 text-[11px] font-medium transition cursor-pointer"
                >
                  Buka Bab
                </button>
                <button
                  type="button"
                  aria-label="Tutup ilustrasi"
                  onClick={() => setLightboxIndex(null)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 inline-flex items-center justify-center transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Center Full-Size Image Stage */}
            <div
              onClick={(e) => {
                if (e.target === e.currentTarget) setLightboxIndex(null);
              }}
              className="relative flex-1 min-h-0 flex items-center justify-center p-3 sm:p-6 overflow-hidden"
            >
              {bookIllustrations.length > 1 && (
                <button
                  type="button"
                  aria-label="Ilustrasi sebelumnya"
                  onClick={() =>
                    setLightboxIndex(
                      (lightboxIndex - 1 + bookIllustrations.length) %
                        bookIllustrations.length
                    )
                  }
                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/65 hover:bg-white/20 border border-white/15 inline-flex items-center justify-center transition cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <img
                src={activeIllu.src}
                alt={activeIllu.label}
                draggable={false}
                className="max-w-[94vw] max-h-[calc(100dvh-10.5rem)] w-auto h-auto object-contain rounded-lg shadow-2xl select-none"
              />

              {bookIllustrations.length > 1 && (
                <button
                  type="button"
                  aria-label="Ilustrasi berikutnya"
                  onClick={() =>
                    setLightboxIndex(
                      (lightboxIndex + 1) % bookIllustrations.length
                    )
                  }
                  className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/65 hover:bg-white/20 border border-white/15 inline-flex items-center justify-center transition cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Bottom Thumbnail Filmstrip */}
            {bookIllustrations.length > 1 && (
              <div className="shrink-0 px-3 sm:px-5 py-2.5 pb-[max(0.6rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-black/65 overflow-x-auto no-scrollbar">
                <div className="flex items-center justify-center gap-1.5 min-w-max mx-auto">
                  {bookIllustrations.map((illu, idx) => (
                    <button
                      key={`thumb-${illu.id}`}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className={`w-11 h-14 rounded-lg overflow-hidden border-2 transition cursor-pointer shrink-0 ${
                        idx === lightboxIndex
                          ? 'border-[var(--border-subtle,#333537)] scale-105 opacity-100'
                          : 'border-white/15 opacity-55 hover:opacity-90'
                      }`}
                    >
                      <img
                        src={illu.src}
                        alt={illu.label}
                        draggable={false}
                        className="w-full h-full object-cover select-none"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>,
    document.body
  );
};
