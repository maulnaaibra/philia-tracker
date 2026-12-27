import JSZip from 'jszip';

export interface StoredNovelChapter {
  id: string;
  title: string;
  html: string;
  charCount: number;
}

export interface NovelBookmark {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  scrollRatio: number;
  vnIndex?: number;
  excerpt: string;
  createdAt: number;
}

export interface ChapterParagraphBlock {
  id: string;
  html: string;
  text: string;
  charCount: number;
  isMediaOnly: boolean;
}

export interface StoredNovelBook {
  storageKey: string;
  catalogItemId?: string;
  title: string;
  author?: string;
  fileName: string;
  coverDataUrl?: string;
  coverHdV2?: boolean;
  chapters: StoredNovelChapter[];
  totalChars: number;
  currentChapter: number;
  scrollRatio: number;
  vnIndex?: number;
  bookmarks?: NovelBookmark[];
  startedAt?: number;
  readDates?: string[];
  isCompleted?: boolean;
  completedAt?: number;
  completionOverridden?: boolean;
  updatedAt: number;
}

export type StoredNovelSummary = Omit<StoredNovelBook, 'chapters'> & {
  chapterCount: number;
  bookmarkCount: number;
  currentChapterTitle?: string;
};

export interface NovelProgressSnapshot {
  storageKey: string;
  catalogItemId?: string;
  title: string;
  author?: string;
  fileName: string;
  totalChars: number;
  chapterCount: number;
  currentChapter: number;
  scrollRatio: number;
  vnIndex: number;
  bookmarks: NovelBookmark[];
  startedAt?: number;
  readDates?: string[];
  isCompleted?: boolean;
  completedAt?: number;
  completionOverridden?: boolean;
  updatedAt: number;
}

export type ReaderMode = 'scroll' | 'paginated' | 'vn';
export type VnAnimationStyle =
  | 'fade-up'
  | 'typewriter'
  | 'slide'
  | 'blur-in'
  | 'none';
export type VnDisplayStyle = 'card' | 'stream';

// Efek transisi halaman mode Page (ala Fushi: slide/cover/fade + flip 3D kita).
export type PageTurnEffect = 'slide' | 'cover' | 'fade' | 'flip3d';
export type ReaderBgMode = 'none' | 'app' | 'custom' | 'slideshow';
export type ReaderBgPosition = 'top' | 'center' | 'bottom';
export type ReaderBgMediaKind =
  | 'none'
  | 'image'
  | 'video'
  | 'youtube'
  | 'local-video';
export type ReaderNovelTexture = 'none' | 'washi' | 'bunkobon' | 'warm-grain';

export interface NovelBackgroundPreset {
  id: string;
  label: string;
  desc: string;
  bg: string;
  text: string;
  texture: ReaderNovelTexture;
  dark: boolean;
}

export const NOVEL_BACKGROUND_PRESETS: NovelBackgroundPreset[] = [
  {
    id: 'bunkobon-ivory',
    label: 'Bunkobon Gading',
    desc: 'Kertas novel Jepang klasik',
    bg: '#f6f0e2',
    text: '#2c2419',
    texture: 'bunkobon',
    dark: false,
  },
  {
    id: 'washi-cream',
    label: 'Washi Hangat',
    desc: 'Serat kertas lembut di mata',
    bg: '#efe4cc',
    text: '#352919',
    texture: 'washi',
    dark: false,
  },
  {
    id: 'kindle-paper',
    label: 'E-Ink Paper',
    desc: 'Kertas abu lembut anti-silau',
    bg: '#eeede8',
    text: '#1d2023',
    texture: 'warm-grain',
    dark: false,
  },
  {
    id: 'matcha-novel',
    label: 'Matcha Novel',
    desc: 'Kertas hijau teh tenang',
    bg: '#e5ede4',
    text: '#1d2b22',
    texture: 'washi',
    dark: false,
  },
  {
    id: 'sakura-paper',
    label: 'Sakura Pagi',
    desc: 'Nuansa novel roman lembut',
    bg: '#f7ecee',
    text: '#351f26',
    texture: 'washi',
    dark: false,
  },
  {
    id: 'midnight-novel',
    label: 'Novel Malam',
    desc: 'Arang hangat hemat mata',
    bg: '#1c1e22',
    text: '#e0dcd2',
    texture: 'warm-grain',
    dark: true,
  },
  {
    id: 'sumi-ink',
    label: 'Tinta Sumi',
    desc: 'Kertas malam bayang buku',
    bg: '#15191e',
    text: '#dce3eb',
    texture: 'bunkobon',
    dark: true,
  },
  {
    id: 'espresso-night',
    label: 'Kopi Malam',
    desc: 'Sepia gelap baca malam',
    bg: '#221c17',
    text: '#e6dcc9',
    texture: 'washi',
    dark: true,
  },
];
export type ReaderTextColorMode = 'off' | 'vocab' | 'pos' | 'pitch';
export type ReaderWordClickAction = 'popover' | 'cycle' | 'off';
export type ReaderUnderlineStyle = 'solid' | 'dotted' | 'dashed' | 'none';

export interface WordUnderlineRule {
  style: ReaderUnderlineStyle;
  color: string;
}

export interface VocabUnderlinePalette {
  new: WordUnderlineRule;
  learning: WordUnderlineRule;
  due: WordUnderlineRule;
  known: WordUnderlineRule;
  ignored: WordUnderlineRule;
  particle: WordUnderlineRule;
}

export const DEFAULT_VOCAB_UNDERLINES: VocabUnderlinePalette = {
  new: { style: 'solid', color: '#e86d78' },
  learning: { style: 'dotted', color: '#45c4b0' },
  due: { style: 'solid', color: '#f59e0b' },
  known: { style: 'none', color: '#34d399' },
  ignored: { style: 'none', color: '#8b949e' },
  particle: { style: 'none', color: '#64748b' },
};

export interface VocabColorPalette {
  new: string;
  learning: string;
  due: string;
  known: string;
  ignored: string;
  particle: string;
}

export interface PosColorPalette {
  noun: string;
  verb: string;
  adj: string;
  particle: string;
  adverb: string;
  other: string;
}

export interface PitchColorPalette {
  heiban: string;
  atamadaka: string;
  nakadaka: string;
  odaka: string;
  unknown: string;
}

export const DEFAULT_VOCAB_COLORS: VocabColorPalette = {
  new: '#74d4b7',
  learning: '#797ab5',
  due: '#d9684e',
  known: '',
  ignored: '#8b949e',
  particle: '#797ab5',
};

export const DEFAULT_POS_COLORS: PosColorPalette = {
  noun: '#d9684e',
  verb: '#74d4b7',
  adj: '#f0b35e',
  particle: '#797ab5',
  adverb: '#c58be6',
  other: '',
};

export const DEFAULT_PITCH_COLORS: PitchColorPalette = {
  heiban: '#5cb8ff',
  atamadaka: '#e06c58',
  nakadaka: '#f0aa4f',
  odaka: '#63cfa5',
  unknown: '',
};

export const READER_WORD_COLOR_PRESETS: Array<{
  id: string;
  label: string;
  desc: string;
  vocabColors: VocabColorPalette;
  posColors: PosColorPalette;
  pitchColors: PitchColorPalette;
}> = [
  {
    id: 'screenshot-matte',
    label: 'Matte Studio (Contoh)',
    desc: 'Mint teal, lavender, & coral lembut di background gelap',
    vocabColors: DEFAULT_VOCAB_COLORS,
    posColors: DEFAULT_POS_COLORS,
    pitchColors: DEFAULT_PITCH_COLORS,
  },
  {
    id: 'migaku-vivid',
    label: 'Vivid Cerah',
    desc: 'Warna kontras tinggi jelas untuk semua mode',
    vocabColors: {
      new: '#38bdf8',
      learning: '#f59e0b',
      due: '#f43f5e',
      known: '',
      ignored: '#64748b',
      particle: '#818cf8',
    },
    posColors: {
      noun: '#fb7185',
      verb: '#34d399',
      adj: '#fbbf24',
      particle: '#818cf8',
      adverb: '#c084fc',
      other: '',
    },
    pitchColors: {
      heiban: '#38bdf8',
      atamadaka: '#fb7185',
      nakadaka: '#fbbf24',
      odaka: '#34d399',
      unknown: '',
    },
  },
  {
    id: 'sepia-ink',
    label: 'Kertas Sepia / Terang',
    desc: 'Kontras tinta dalam agar jelas di tema Sepia & Terang',
    vocabColors: {
      new: '#0f766e',
      learning: '#4338ca',
      due: '#b91c1c',
      known: '',
      ignored: '#78716c',
      particle: '#6366f1',
    },
    posColors: {
      noun: '#b91c1c',
      verb: '#0f766e',
      adj: '#b45309',
      particle: '#4338ca',
      adverb: '#7e22ce',
      other: '',
    },
    pitchColors: {
      heiban: '#0369a1',
      atamadaka: '#b91c1c',
      nakadaka: '#c2410c',
      odaka: '#047857',
      unknown: '',
    },
  },
];

export interface ParsedReaderBgMedia {
  kind: ReaderBgMediaKind;
  url: string;
  youtubeId?: string;
}

export const READER_BG_VIDEO_SENTINEL = 'idb:reader-bg-video';

export interface ReaderPreferences {
  readingMode: ReaderMode;
  writingMode: 'horizontal' | 'vertical';
  furigana: 'show' | 'hover' | 'hide';
  fontSize: number;
  fontWeight: number;
  fontFamily: string;
  theme:
    | 'auto'
    | 'light'
    | 'ecru'
    | 'water'
    | 'gray'
    | 'dark'
    | 'black'
    | 'slate'
    | 'navy'
    | 'charcoal'
    | 'amoled'
    | 'sepia';
  themeSyncVersion?: number;
  lineHeight: number;
  letterSpacing: number;
  maxWidth: 'narrow' | 'medium' | 'wide' | 'full' | 'custom';
  customMaxWidthPx: number;
  paragraphSpacing: number;
  cleanMode: boolean;
  indentParagraphs: boolean;
  vnParagraphsPerStep: number;
  vnAnimation: VnAnimationStyle;
  vnAnimationDurationMs: number;
  vnDisplayStyle: VnDisplayStyle;
  pageTurnEffect: PageTurnEffect;
  bgMode: ReaderBgMode;
  bgImageUrl: string;
  customBgColor: string;
  customTextColor: string;
  novelTexture: ReaderNovelTexture;
  bgBlur: number;
  bgOpacity: number;
  bgPanelOpacity: number;
  bgPosition: ReaderBgPosition;
  bgVideoMuted: boolean;
  bgVideoVolume: number;
  bgSlideshowIntervalSec: number;
  bgSlideshowShuffle: boolean;
  bgSlideshowTransitionMs: number;
  textColorMode: ReaderTextColorMode;
  wordClickAction: ReaderWordClickAction;
  colorParticlesInVocab: boolean;
  hideKnownFurigana: boolean;
  wordUnderline: boolean;
  wordUnderlineThickness: number;
  wordUnderlineOffset: number;
  wordUnderlinePalette: VocabUnderlinePalette;
  showSpeedHud: boolean;
  vocabColors: VocabColorPalette;
  posColors: PosColorPalette;
  pitchColors: PitchColorPalette;
}

export const DEFAULT_READER_PREFS: ReaderPreferences = {
  readingMode: 'scroll',
  writingMode: 'horizontal',
  furigana: 'show',
  fontSize: 20,
  fontWeight: 400,
  fontFamily: 'serif',
  theme: 'auto',
  themeSyncVersion: 3,
  lineHeight: 1.95,
  letterSpacing: 0,
  maxWidth: 'medium',
  customMaxWidthPx: 1040,
  paragraphSpacing: 0.45,
  cleanMode: false,
  indentParagraphs: true,
  vnParagraphsPerStep: 2,
  vnAnimation: 'fade-up',
  vnAnimationDurationMs: 380,
  vnDisplayStyle: 'card',
  pageTurnEffect: 'slide',
  bgMode: 'none',
  bgImageUrl: '',
  customBgColor: '',
  customTextColor: '',
  novelTexture: 'none',
  bgBlur: 4,
  bgOpacity: 45,
  bgPanelOpacity: 72,
  bgPosition: 'center',
  bgVideoMuted: true,
  bgVideoVolume: 100,
  bgSlideshowIntervalSec: 12,
  bgSlideshowShuffle: false,
  bgSlideshowTransitionMs: 1000,
  textColorMode: 'off',
  wordClickAction: 'popover',
  colorParticlesInVocab: true,
  hideKnownFurigana: false,
  wordUnderline: false,
  wordUnderlineThickness: 2,
  wordUnderlineOffset: 3,
  wordUnderlinePalette: DEFAULT_VOCAB_UNDERLINES,
  showSpeedHud: false,
  vocabColors: DEFAULT_VOCAB_COLORS,
  posColors: DEFAULT_POS_COLORS,
  pitchColors: DEFAULT_PITCH_COLORS,
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeReaderColorHex(value: unknown, fallback: string): string {
  if (value === '') return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return '';
    if (HEX_COLOR_RE.test(trimmed)) return trimmed.toLowerCase();
  }
  return fallback;
}

function sanitizeUnderlineRule(
  raw: unknown,
  fallback: WordUnderlineRule
): WordUnderlineRule {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Partial<WordUnderlineRule>;
  const style: ReaderUnderlineStyle =
    r.style === 'solid' ||
    r.style === 'dotted' ||
    r.style === 'dashed' ||
    r.style === 'none'
      ? r.style
      : fallback.style;
  const color = sanitizeReaderColorHex(r.color, fallback.color) || fallback.color;
  return { style, color };
}

function parseHexChannels(hex: string): [number, number, number] | null {
  if (!HEX_COLOR_RE.test(hex)) return null;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b];
}

export function isHexColorDark(hex: string): boolean {
  const ch = parseHexChannels(hex);
  if (!ch) return true;
  const lum = 0.299 * ch[0] + 0.587 * ch[1] + 0.114 * ch[2];
  return lum < 142;
}

export function hexToRgbTuple(hex: string, fallback = '246, 240, 226'): string {
  const ch = parseHexChannels(hex);
  return ch ? `${ch[0]}, ${ch[1]}, ${ch[2]}` : fallback;
}

export function shiftHexLuminance(hex: string, delta: number): string {
  const ch = parseHexChannels(hex);
  if (!ch) return hex;
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${toHex(ch[0] + delta)}${toHex(ch[1] + delta)}${toHex(ch[2] + delta)}`;
}

export interface ResolvedCustomReaderPalette {
  hasCustomBg: boolean;
  hasCustomText: boolean;
  bgHex: string;
  textHex: string;
  isDark: boolean;
  rgb: string;
  cardBgHex: string;
  cardRgb: string;
  borderColor: string;
}

export function resolveCustomReaderPalette(
  customBgColor: string,
  customTextColor: string,
  theme: ReaderPreferences['theme'],
  globalIsDark = true
): ResolvedCustomReaderPalette {
  const cleanBg = HEX_COLOR_RE.test(customBgColor)
    ? customBgColor.toLowerCase()
    : '';
  const cleanText = HEX_COLOR_RE.test(customTextColor)
    ? customTextColor.toLowerCase()
    : '';
  const themeIsDark =
    theme === 'auto'
      ? globalIsDark
      : theme === 'gray' ||
        theme === 'dark' ||
        theme === 'black' ||
        theme === 'slate' ||
        theme === 'navy' ||
        theme === 'charcoal' ||
        theme === 'amoled';

  const isDark = cleanBg ? isHexColorDark(cleanBg) : themeIsDark;
  const fallbackText = isDark ? '#e6e8ea' : '#261f16';
  const textHex = cleanText || fallbackText;
  const cardBgHex = cleanBg
    ? shiftHexLuminance(cleanBg, isDark ? 8 : 6)
    : '';
  const borderColor = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(116, 92, 58, 0.24)';

  return {
    hasCustomBg: Boolean(cleanBg),
    hasCustomText: Boolean(cleanText),
    bgHex: cleanBg,
    textHex,
    isDark,
    rgb: cleanBg ? hexToRgbTuple(cleanBg) : '35, 39, 41',
    cardBgHex,
    cardRgb: cardBgHex ? hexToRgbTuple(cardBgHex) : '39, 43, 46',
    borderColor,
  };
}

const UNDERLINE_STATUS_KEYS: Array<keyof VocabUnderlinePalette> = [
  'new',
  'learning',
  'due',
  'known',
  'ignored',
  'particle',
];

/** Builds CSS variables shared by reader views and live preview strip. */
export function buildWordMarkerCssVars(
  prefs: Pick<
    ReaderPreferences,
    | 'vocabColors'
    | 'posColors'
    | 'pitchColors'
    | 'wordUnderlineThickness'
    | 'wordUnderlineOffset'
    | 'wordUnderlinePalette'
  >
): Record<string, string> {
  const vars: Record<string, string> = {
    '--jp-vocab-new': prefs.vocabColors.new || '#74d4b7',
    '--jp-vocab-learning': prefs.vocabColors.learning || '#797ab5',
    '--jp-vocab-due': prefs.vocabColors.due || '#d9684e',
    '--jp-vocab-known': prefs.vocabColors.known || 'inherit',
    '--jp-vocab-ignored': prefs.vocabColors.ignored || '#8b949e',
    '--jp-vocab-particle': prefs.vocabColors.particle || '#797ab5',
    '--jp-pos-noun': prefs.posColors.noun || '#d9684e',
    '--jp-pos-verb': prefs.posColors.verb || '#74d4b7',
    '--jp-pos-adj': prefs.posColors.adj || '#f0b35e',
    '--jp-pos-particle': prefs.posColors.particle || '#797ab5',
    '--jp-pos-adverb': prefs.posColors.adverb || '#c58be6',
    '--jp-pos-other': prefs.posColors.other || 'inherit',
    '--jp-pitch-heiban': prefs.pitchColors.heiban || '#5cb8ff',
    '--jp-pitch-atamadaka': prefs.pitchColors.atamadaka || '#e06c58',
    '--jp-pitch-nakadaka': prefs.pitchColors.nakadaka || '#f0aa4f',
    '--jp-pitch-odaka': prefs.pitchColors.odaka || '#63cfa5',
    '--jp-pitch-unknown': prefs.pitchColors.unknown || 'inherit',
    '--jp-ul-width': `${prefs.wordUnderlineThickness || 2}px`,
    '--jp-ul-offset': `${prefs.wordUnderlineOffset ?? 3}px`,
  };
  const ul = prefs.wordUnderlinePalette ?? DEFAULT_VOCAB_UNDERLINES;
  for (const status of UNDERLINE_STATUS_KEYS) {
    const rule = ul[status] ?? DEFAULT_VOCAB_UNDERLINES[status];
    vars[`--jp-ul-${status}-style`] = rule.style;
    vars[`--jp-ul-${status}-color`] = rule.color;
    vars[`--jp-ul-${status}-gap`] = rule.style === 'none' ? '0' : '0.045em';
  }
  return vars;
}

const READER_PREFS_STORAGE_KEY = 'immersiontrack_reader_prefs_v1';
const READER_PREFS_UPDATED_AT_KEY = 'immersiontrack_reader_prefs_updated_at_v1';
const YATSU_LINKS_STORAGE_KEY = 'immersiontrack_yatsu_links_v1';
const NOVEL_PROGRESS_MIRROR_KEY = 'immersiontrack_novel_progress_mirror_v1';
const DELETED_NOVELS_TOMBSTONE_KEY = 'immersiontrack_deleted_novels_v1';
export const CLOUD_DELETED_NOVELS_KEY = '__deleted_novels__';
const LAST_OPENED_NOVEL_KEY = 'immersiontrack_last_novel_key_v1';
const YATSU_DEFAULT_LIBRARY_URL = 'https://app.yatsu.moe/library';

const DB_NAME = 'immersiontrack_novel_reader_db';
const DB_VERSION = 1;
const STORE_NAME = 'books';

export function loadReaderPrefs(): ReaderPreferences {
  try {
    const raw = localStorage.getItem(READER_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ReaderPreferences>;
      const readingMode: ReaderMode =
        parsed.readingMode === 'paginated' || parsed.readingMode === 'vn'
          ? parsed.readingMode
          : 'scroll';
      const writingMode =
        parsed.writingMode === 'vertical' ? 'vertical' : 'horizontal';
      const furigana =
        parsed.furigana === 'hover' || parsed.furigana === 'hide'
          ? parsed.furigana
          : 'show';
      const fontSize =
        typeof parsed.fontSize === 'number' && Number.isFinite(parsed.fontSize)
          ? Math.min(72, Math.max(16, Math.round(parsed.fontSize)))
          : DEFAULT_READER_PREFS.fontSize;
      const fontWeight =
        typeof parsed.fontWeight === 'number' &&
        Number.isFinite(parsed.fontWeight)
          ? Math.min(800, Math.max(200, Math.round(parsed.fontWeight / 50) * 50))
          : DEFAULT_READER_PREFS.fontWeight;
      const fontFamily =
        typeof parsed.fontFamily === 'string' && parsed.fontFamily.trim()
          ? parsed.fontFamily.trim()
          : DEFAULT_READER_PREFS.fontFamily;
      const hasV3ThemeSync = parsed.themeSyncVersion === 3;
      const theme: ReaderPreferences['theme'] =
        parsed.theme === 'auto'
          ? 'auto'
          : parsed.theme === 'light' ||
              parsed.theme === 'ecru' ||
              parsed.theme === 'water' ||
              parsed.theme === 'gray' ||
              parsed.theme === 'black'
            ? parsed.theme
            : parsed.theme === 'slate'
              ? 'gray'
              : parsed.theme === 'amoled'
                ? 'black'
                : parsed.theme === 'sepia'
                  ? 'ecru'
                  : parsed.theme === 'dark' ||
                      parsed.theme === 'charcoal' ||
                      parsed.theme === 'navy'
                    ? hasV3ThemeSync
                      ? 'dark'
                      : 'auto'
                    : 'auto';
      const lineHeight =
        typeof parsed.lineHeight === 'number' &&
        Number.isFinite(parsed.lineHeight)
          ? Math.min(2.4, Math.max(1.35, Math.round(parsed.lineHeight * 20) / 20))
          : DEFAULT_READER_PREFS.lineHeight;
      const letterSpacing =
        typeof parsed.letterSpacing === 'number' &&
        Number.isFinite(parsed.letterSpacing)
          ? Math.min(0.3, Math.max(-0.02, Math.round(parsed.letterSpacing * 100) / 100))
          : DEFAULT_READER_PREFS.letterSpacing;
      const maxWidth: ReaderPreferences['maxWidth'] =
        parsed.maxWidth === 'narrow' ||
        parsed.maxWidth === 'wide' ||
        parsed.maxWidth === 'full' ||
        parsed.maxWidth === 'custom'
          ? parsed.maxWidth
          : 'medium';
      const customMaxWidthPx =
        typeof parsed.customMaxWidthPx === 'number' &&
        Number.isFinite(parsed.customMaxWidthPx)
          ? Math.min(1600, Math.max(480, Math.round(parsed.customMaxWidthPx)))
          : DEFAULT_READER_PREFS.customMaxWidthPx;
      const paragraphSpacing =
        typeof parsed.paragraphSpacing === 'number' &&
        Number.isFinite(parsed.paragraphSpacing)
          ? Math.min(
              1.2,
              Math.max(0, Math.round(parsed.paragraphSpacing * 100) / 100)
            )
          : DEFAULT_READER_PREFS.paragraphSpacing;
      const cleanMode =
        typeof parsed.cleanMode === 'boolean'
          ? parsed.cleanMode
          : DEFAULT_READER_PREFS.cleanMode;
      const indentParagraphs =
        typeof parsed.indentParagraphs === 'boolean'
          ? parsed.indentParagraphs
          : DEFAULT_READER_PREFS.indentParagraphs;
      const vnParagraphsPerStep =
        typeof parsed.vnParagraphsPerStep === 'number' &&
        Number.isFinite(parsed.vnParagraphsPerStep)
          ? Math.min(8, Math.max(1, Math.round(parsed.vnParagraphsPerStep)))
          : DEFAULT_READER_PREFS.vnParagraphsPerStep;
      const vnAnimation: VnAnimationStyle =
        parsed.vnAnimation === 'typewriter' ||
        parsed.vnAnimation === 'slide' ||
        parsed.vnAnimation === 'blur-in' ||
        parsed.vnAnimation === 'none'
          ? parsed.vnAnimation
          : 'fade-up';
      const vnAnimationDurationMs =
        typeof parsed.vnAnimationDurationMs === 'number' &&
        Number.isFinite(parsed.vnAnimationDurationMs)
          ? Math.min(2000, Math.max(100, Math.round(parsed.vnAnimationDurationMs)))
          : DEFAULT_READER_PREFS.vnAnimationDurationMs;
      // Mode VN selalu tampil per-step (bukan tumpuk/continuous) supaya
      // animasi masuk mulai dari baris pertama paragraf yang aktif.
      const vnDisplayStyle: VnDisplayStyle = 'card';
      const pageTurnEffect: PageTurnEffect =
        parsed.pageTurnEffect === 'cover' ||
        parsed.pageTurnEffect === 'fade' ||
        parsed.pageTurnEffect === 'flip3d'
          ? parsed.pageTurnEffect
          : 'slide';
      const bgMode: ReaderBgMode =
        parsed.bgMode === 'app' ||
        parsed.bgMode === 'custom' ||
        parsed.bgMode === 'slideshow'
          ? parsed.bgMode
          : 'none';
      const bgImageUrl =
        typeof parsed.bgImageUrl === 'string' ? parsed.bgImageUrl : '';
      const customBgColor = sanitizeReaderColorHex(
        parsed.customBgColor,
        DEFAULT_READER_PREFS.customBgColor
      );
      const customTextColor = sanitizeReaderColorHex(
        parsed.customTextColor,
        DEFAULT_READER_PREFS.customTextColor
      );
      const novelTexture: ReaderNovelTexture =
        parsed.novelTexture === 'washi' ||
        parsed.novelTexture === 'bunkobon' ||
        parsed.novelTexture === 'warm-grain'
          ? parsed.novelTexture
          : 'none';
      const bgBlur =
        typeof parsed.bgBlur === 'number' && Number.isFinite(parsed.bgBlur)
          ? Math.min(28, Math.max(0, Math.round(parsed.bgBlur)))
          : DEFAULT_READER_PREFS.bgBlur;
      const bgOpacity =
        typeof parsed.bgOpacity === 'number' && Number.isFinite(parsed.bgOpacity)
          ? Math.min(100, Math.max(0, Math.round(parsed.bgOpacity)))
          : DEFAULT_READER_PREFS.bgOpacity;
      const bgPanelOpacity =
        typeof parsed.bgPanelOpacity === 'number' &&
        Number.isFinite(parsed.bgPanelOpacity)
          ? Math.min(95, Math.max(0, Math.round(parsed.bgPanelOpacity)))
          : DEFAULT_READER_PREFS.bgPanelOpacity;
      const bgPosition: ReaderBgPosition =
        parsed.bgPosition === 'top' || parsed.bgPosition === 'bottom'
          ? parsed.bgPosition
          : 'center';
      const bgVideoMuted =
        typeof parsed.bgVideoMuted === 'boolean'
          ? parsed.bgVideoMuted
          : DEFAULT_READER_PREFS.bgVideoMuted;
      const bgVideoVolume =
        typeof parsed.bgVideoVolume === 'number' &&
        Number.isFinite(parsed.bgVideoVolume)
          ? Math.min(300, Math.max(0, Math.round(parsed.bgVideoVolume)))
          : DEFAULT_READER_PREFS.bgVideoVolume;
      const bgSlideshowIntervalSec =
        typeof parsed.bgSlideshowIntervalSec === 'number' &&
        Number.isFinite(parsed.bgSlideshowIntervalSec)
          ? Math.min(
              3600,
              Math.max(2, Math.round(parsed.bgSlideshowIntervalSec))
            )
          : DEFAULT_READER_PREFS.bgSlideshowIntervalSec;
      const bgSlideshowShuffle =
        typeof parsed.bgSlideshowShuffle === 'boolean'
          ? parsed.bgSlideshowShuffle
          : DEFAULT_READER_PREFS.bgSlideshowShuffle;
      const bgSlideshowTransitionMs =
        typeof parsed.bgSlideshowTransitionMs === 'number' &&
        Number.isFinite(parsed.bgSlideshowTransitionMs)
          ? Math.min(
              3000,
              Math.max(0, Math.round(parsed.bgSlideshowTransitionMs))
            )
          : DEFAULT_READER_PREFS.bgSlideshowTransitionMs;
      const textColorMode: ReaderTextColorMode =
        parsed.textColorMode === 'vocab' ||
        parsed.textColorMode === 'pos' ||
        parsed.textColorMode === 'pitch'
          ? parsed.textColorMode
          : 'off';
      const wordClickAction: ReaderWordClickAction =
        parsed.wordClickAction === 'cycle' || parsed.wordClickAction === 'off'
          ? parsed.wordClickAction
          : 'popover';
      const colorParticlesInVocab =
        typeof parsed.colorParticlesInVocab === 'boolean'
          ? parsed.colorParticlesInVocab
          : DEFAULT_READER_PREFS.colorParticlesInVocab;
      const hideKnownFurigana =
        typeof parsed.hideKnownFurigana === 'boolean'
          ? parsed.hideKnownFurigana
          : DEFAULT_READER_PREFS.hideKnownFurigana;
      const wordUnderline =
        typeof parsed.wordUnderline === 'boolean'
          ? parsed.wordUnderline
          : DEFAULT_READER_PREFS.wordUnderline;
      const wordUnderlineThickness =
        typeof parsed.wordUnderlineThickness === 'number' &&
        Number.isFinite(parsed.wordUnderlineThickness)
          ? Math.min(4, Math.max(1, Number(parsed.wordUnderlineThickness.toFixed(1))))
          : DEFAULT_READER_PREFS.wordUnderlineThickness;
      const wordUnderlineOffset =
        typeof parsed.wordUnderlineOffset === 'number' &&
        Number.isFinite(parsed.wordUnderlineOffset)
          ? Math.min(8, Math.max(0, Math.round(parsed.wordUnderlineOffset)))
          : DEFAULT_READER_PREFS.wordUnderlineOffset;
      const rawUl = parsed.wordUnderlinePalette as
        | Partial<VocabUnderlinePalette>
        | undefined;
      const wordUnderlinePalette: VocabUnderlinePalette = {
        new: sanitizeUnderlineRule(rawUl?.new, DEFAULT_VOCAB_UNDERLINES.new),
        learning: sanitizeUnderlineRule(
          rawUl?.learning,
          DEFAULT_VOCAB_UNDERLINES.learning
        ),
        due: sanitizeUnderlineRule(rawUl?.due, DEFAULT_VOCAB_UNDERLINES.due),
        known: sanitizeUnderlineRule(rawUl?.known, DEFAULT_VOCAB_UNDERLINES.known),
        ignored: sanitizeUnderlineRule(
          rawUl?.ignored,
          DEFAULT_VOCAB_UNDERLINES.ignored
        ),
        particle: sanitizeUnderlineRule(
          rawUl?.particle,
          DEFAULT_VOCAB_UNDERLINES.particle
        ),
      };
      const showSpeedHud =
        typeof parsed.showSpeedHud === 'boolean'
          ? parsed.showSpeedHud
          : DEFAULT_READER_PREFS.showSpeedHud;
      const rawVocabColors = parsed.vocabColors as
        | Partial<VocabColorPalette>
        | undefined;
      const vocabColors: VocabColorPalette = {
        new: sanitizeReaderColorHex(rawVocabColors?.new, DEFAULT_VOCAB_COLORS.new),
        learning: sanitizeReaderColorHex(
          rawVocabColors?.learning,
          DEFAULT_VOCAB_COLORS.learning
        ),
        due: sanitizeReaderColorHex(rawVocabColors?.due, DEFAULT_VOCAB_COLORS.due),
        known: sanitizeReaderColorHex(
          rawVocabColors?.known,
          DEFAULT_VOCAB_COLORS.known
        ),
        ignored: sanitizeReaderColorHex(
          rawVocabColors?.ignored,
          DEFAULT_VOCAB_COLORS.ignored
        ),
        particle: sanitizeReaderColorHex(
          rawVocabColors?.particle,
          DEFAULT_VOCAB_COLORS.particle
        ),
      };
      const rawPosColors = parsed.posColors as
        | Partial<PosColorPalette>
        | undefined;
      const posColors: PosColorPalette = {
        noun: sanitizeReaderColorHex(rawPosColors?.noun, DEFAULT_POS_COLORS.noun),
        verb: sanitizeReaderColorHex(rawPosColors?.verb, DEFAULT_POS_COLORS.verb),
        adj: sanitizeReaderColorHex(rawPosColors?.adj, DEFAULT_POS_COLORS.adj),
        particle: sanitizeReaderColorHex(
          rawPosColors?.particle,
          DEFAULT_POS_COLORS.particle
        ),
        adverb: sanitizeReaderColorHex(
          rawPosColors?.adverb,
          DEFAULT_POS_COLORS.adverb
        ),
        other: sanitizeReaderColorHex(
          rawPosColors?.other,
          DEFAULT_POS_COLORS.other
        ),
      };
      const rawPitchColors = parsed.pitchColors as
        | Partial<PitchColorPalette>
        | undefined;
      const pitchColors: PitchColorPalette = {
        heiban: sanitizeReaderColorHex(
          rawPitchColors?.heiban,
          DEFAULT_PITCH_COLORS.heiban
        ),
        atamadaka: sanitizeReaderColorHex(
          rawPitchColors?.atamadaka,
          DEFAULT_PITCH_COLORS.atamadaka
        ),
        nakadaka: sanitizeReaderColorHex(
          rawPitchColors?.nakadaka,
          DEFAULT_PITCH_COLORS.nakadaka
        ),
        odaka: sanitizeReaderColorHex(
          rawPitchColors?.odaka,
          DEFAULT_PITCH_COLORS.odaka
        ),
        unknown: sanitizeReaderColorHex(
          rawPitchColors?.unknown,
          DEFAULT_PITCH_COLORS.unknown
        ),
      };
      return {
        readingMode,
        writingMode,
        furigana,
        fontSize,
        fontWeight,
        fontFamily,
        theme,
        themeSyncVersion: 3,
        lineHeight,
        letterSpacing,
        maxWidth,
        customMaxWidthPx,
        paragraphSpacing,
        cleanMode,
        indentParagraphs,
        vnParagraphsPerStep,
        vnAnimation,
        vnAnimationDurationMs,
        vnDisplayStyle,
        pageTurnEffect,
        bgMode,
        bgImageUrl,
        customBgColor,
        customTextColor,
        novelTexture,
        bgBlur,
        bgOpacity,
        bgPanelOpacity,
        bgPosition,
        bgVideoMuted,
        bgVideoVolume,
        bgSlideshowIntervalSec,
        bgSlideshowShuffle,
        bgSlideshowTransitionMs,
        textColorMode,
        wordClickAction,
        colorParticlesInVocab,
        hideKnownFurigana,
        wordUnderline,
        wordUnderlineThickness,
        wordUnderlineOffset,
        wordUnderlinePalette,
        showSpeedHud,
        vocabColors,
        posColors,
        pitchColors,
      };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_READER_PREFS;
}

export function getReaderPrefsUpdatedAt(): number {
  try {
    const raw = localStorage.getItem(READER_PREFS_UPDATED_AT_KEY);
    const num = Number(raw || '0');
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function saveReaderPrefs(
  prefs: ReaderPreferences,
  opts?: { fromCloud?: boolean; updatedAt?: number }
): boolean {
  const ts =
    typeof opts?.updatedAt === 'number' && Number.isFinite(opts.updatedAt)
      ? opts.updatedAt
      : Date.now();
  try {
    const isLegacyCloudDark =
      Boolean(opts?.fromCloud) &&
      prefs.themeSyncVersion !== 3 &&
      (!prefs.theme ||
        prefs.theme === 'dark' ||
        prefs.theme === 'charcoal' ||
        prefs.theme === 'navy');
    const normalizedTheme: ReaderPreferences['theme'] = isLegacyCloudDark
      ? 'auto'
      : prefs.theme;
    // Paksa mode VN selalu per-step; nilai lama 'stream' dari cloud tidak boleh
    // balik lagi supaya VN tidak berubah jadi mode continuous.
    localStorage.setItem(
      READER_PREFS_STORAGE_KEY,
      JSON.stringify({
        ...prefs,
        theme: normalizedTheme,
        themeSyncVersion: 3,
        vnDisplayStyle: 'card',
      })
    );
    localStorage.setItem(READER_PREFS_UPDATED_AT_KEY, String(ts));
    return true;
  } catch {
    return false;
  }
}

const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') {
    const first = url.pathname.split('/').filter(Boolean)[0] ?? '';
    return YOUTUBE_ID_PATTERN.test(first) ? first : null;
  }
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const vParam = url.searchParams.get('v')?.trim() ?? '';
    if (YOUTUBE_ID_PATTERN.test(vParam)) return vParam;
    const segments = url.pathname.split('/').filter(Boolean);
    if (
      segments.length >= 2 &&
      (segments[0] === 'shorts' ||
        segments[0] === 'live' ||
        segments[0] === 'embed' ||
        segments[0] === 'v') &&
      YOUTUBE_ID_PATTERN.test(segments[1])
    ) {
      return segments[1];
    }
  }
  return null;
}

export function parseReaderBackgroundMedia(rawUrl: string): ParsedReaderBgMedia {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { kind: 'none', url: '' };
  if (trimmed === READER_BG_VIDEO_SENTINEL) {
    return { kind: 'local-video', url: trimmed };
  }
  if (trimmed.startsWith('data:image/')) {
    return { kind: 'image', url: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { kind: 'none', url: '' };
    }
    const ytId = extractYouTubeVideoId(parsed);
    if (ytId) {
      return { kind: 'youtube', url: trimmed, youtubeId: ytId };
    }
    if (/\.(mp4|webm|ogg|ogv|m4v|mov)$/i.test(parsed.pathname)) {
      return { kind: 'video', url: trimmed };
    }
    return { kind: 'image', url: trimmed };
  } catch {
    return { kind: 'none', url: '' };
  }
}

export function buildYouTubeBgEmbedUrl(
  videoId: string,
  muted: boolean
): string {
  const params = new URLSearchParams({
    autoplay: '1',
    mute: muted ? '1' : '0',
    loop: '1',
    playlist: videoId,
    controls: '0',
    rel: '0',
    modestbranding: '1',
    iv_load_policy: '3',
    playsinline: '1',
    disablekb: '1',
    fs: '0',
    enablejsapi: '1',
  });
  if (
    typeof window !== 'undefined' &&
    window.location?.origin &&
    window.location.origin !== 'null'
  ) {
    params.set('origin', window.location.origin);
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

const MEDIA_DB_NAME = 'immersiontrack_reader_media_db';
const MEDIA_STORE_NAME = 'blobs';
const READER_BG_VIDEO_KEY = 'reader_bg_video';

function openReaderMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser tidak mendukung IndexedDB.'));
      return;
    }
    const req = indexedDB.open(MEDIA_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
        db.createObjectStore(MEDIA_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Gagal membuka database media reader.'));
  });
}

export async function saveReaderBgVideoBlob(blob: Blob): Promise<void> {
  const db = await openReaderMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_STORE_NAME).put(blob, READER_BG_VIDEO_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menyimpan video background.'));
    };
  });
}

export async function loadReaderBgVideoBlob(): Promise<Blob | null> {
  try {
    const db = await openReaderMediaDb();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const req = tx.objectStore(MEDIA_STORE_NAME).get(READER_BG_VIDEO_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(req.result instanceof Blob ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function deleteReaderBgVideoBlob(): Promise<void> {
  try {
    const db = await openReaderMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      tx.objectStore(MEDIA_STORE_NAME).delete(READER_BG_VIDEO_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore storage errors
  }
}

// === UNLIMITED BACKGROUND PHOTO SLIDESHOW STORAGE (IndexedDB) ===

export interface StoredReaderBgSlideMeta {
  id: string;
  kind: 'blob' | 'url';
  name: string;
  url?: string;
  addedAt: number;
}

const READER_BG_SLIDESHOW_META_KEY = 'reader_bg_slideshow_meta_v1';
const readerBgSlideKey = (id: string) => `reader_bg_slide:${id}`;

function sanitizeSlideMetas(raw: unknown): StoredReaderBgSlideMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredReaderBgSlideMeta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<StoredReaderBgSlideMeta>;
    if (typeof rec.id !== 'string' || !rec.id.trim()) continue;
    if (rec.kind !== 'blob' && rec.kind !== 'url') continue;
    if (rec.kind === 'url' && (typeof rec.url !== 'string' || !rec.url.trim())) {
      continue;
    }
    out.push({
      id: rec.id,
      kind: rec.kind,
      name:
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 80)
          : 'Foto Background',
      ...(rec.kind === 'url' ? { url: rec.url!.trim() } : {}),
      addedAt:
        typeof rec.addedAt === 'number' && Number.isFinite(rec.addedAt)
          ? rec.addedAt
          : Date.now(),
    });
  }
  return out;
}

export async function loadReaderBgSlideMetas(): Promise<
  StoredReaderBgSlideMeta[]
> {
  try {
    const db = await openReaderMediaDb();
    return await new Promise<StoredReaderBgSlideMeta[]>((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const req = tx
        .objectStore(MEDIA_STORE_NAME)
        .get(READER_BG_SLIDESHOW_META_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(sanitizeSlideMetas(req.result));
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

export async function loadReaderBgSlideBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openReaderMediaDb();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const req = tx.objectStore(MEDIA_STORE_NAME).get(readerBgSlideKey(id));
      req.onsuccess = () => {
        db.close();
        resolve(req.result instanceof Blob ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function addReaderBgSlideFiles(
  files: FileList | File[]
): Promise<{
  slides: StoredReaderBgSlideMeta[];
  addedCount: number;
  skippedCount: number;
}> {
  const list = Array.from(files);
  const validImages = list.filter((f) => f.type.startsWith('image/') && f.size > 0);
  const skippedCount = list.length - validImages.length;
  if (validImages.length === 0) {
    return {
      slides: await loadReaderBgSlideMetas(),
      addedCount: 0,
      skippedCount,
    };
  }

  const existing = await loadReaderBgSlideMetas();
  const baseTs = Date.now();
  const newItems: Array<{ meta: StoredReaderBgSlideMeta; blob: Blob }> =
    validImages.map((file, idx) => {
      const id = `slide-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
      return {
        meta: {
          id,
          kind: 'blob',
          name: file.name || `Foto ${existing.length + idx + 1}`,
          addedAt: baseTs + idx,
        },
        blob: file,
      };
    });

  const nextMetas = [...existing, ...newItems.map((it) => it.meta)];
  const db = await openReaderMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
    const store = tx.objectStore(MEDIA_STORE_NAME);
    for (const item of newItems) {
      store.put(item.blob, readerBgSlideKey(item.meta.id));
    }
    store.put(nextMetas, READER_BG_SLIDESHOW_META_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(
        tx.error ?? new Error('Gagal menyimpan foto slideshow ke browser.')
      );
    };
  });

  return {
    slides: nextMetas,
    addedCount: newItems.length,
    skippedCount,
  };
}

export async function addReaderBgSlideUrl(
  url: string,
  name?: string
): Promise<StoredReaderBgSlideMeta[]> {
  const clean = url.trim();
  if (!clean) return loadReaderBgSlideMetas();
  const existing = await loadReaderBgSlideMetas();
  const baseTs = Date.now();
  const id = `slide-url-${baseTs}-${Math.random().toString(36).slice(2, 7)}`;
  const meta: StoredReaderBgSlideMeta = {
    id,
    kind: 'url',
    name: name?.trim() || `URL #${existing.length + 1}`,
    url: clean,
    addedAt: baseTs,
  };
  const nextMetas = [...existing, meta];
  const db = await openReaderMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_STORE_NAME).put(nextMetas, READER_BG_SLIDESHOW_META_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menambahkan link foto slideshow.'));
    };
  });
  return nextMetas;
}

export async function deleteReaderBgSlide(
  id: string
): Promise<StoredReaderBgSlideMeta[]> {
  const existing = await loadReaderBgSlideMetas();
  const target = existing.find((s) => s.id === id);
  const nextMetas = existing.filter((s) => s.id !== id);
  const db = await openReaderMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
    const store = tx.objectStore(MEDIA_STORE_NAME);
    if (target?.kind === 'blob') {
      store.delete(readerBgSlideKey(id));
    }
    store.put(nextMetas, READER_BG_SLIDESHOW_META_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menghapus foto slideshow.'));
    };
  });
  return nextMetas;
}

export async function moveReaderBgSlide(
  id: string,
  direction: -1 | 1
): Promise<StoredReaderBgSlideMeta[]> {
  const existing = await loadReaderBgSlideMetas();
  const idx = existing.findIndex((s) => s.id === id);
  const targetIdx = idx + direction;
  if (idx < 0 || targetIdx < 0 || targetIdx >= existing.length) {
    return existing;
  }
  const nextMetas = [...existing];
  const [removed] = nextMetas.splice(idx, 1);
  nextMetas.splice(targetIdx, 0, removed);

  const db = await openReaderMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_STORE_NAME).put(nextMetas, READER_BG_SLIDESHOW_META_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal mengurutkan foto slideshow.'));
    };
  });
  return nextMetas;
}

export async function clearReaderBgSlides(): Promise<StoredReaderBgSlideMeta[]> {
  const existing = await loadReaderBgSlideMetas();
  const db = await openReaderMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
    const store = tx.objectStore(MEDIA_STORE_NAME);
    for (const s of existing) {
      if (s.kind === 'blob') {
        store.delete(readerBgSlideKey(s.id));
      }
    }
    store.put([], READER_BG_SLIDESHOW_META_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal membersihkan foto slideshow.'));
    };
  });
  return [];
}

export function loadYatsuBookLinks(): Record<string, string> {
  try {
    const raw = localStorage.getItem(YATSU_LINKS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.trim()) {
            clean[k] = v.trim();
          }
        }
        return clean;
      }
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export function normalizeYatsuUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.hostname.endsWith('yatsu.moe')) {
        return u.toString();
      }
    } catch {
      return null;
    }
    return null;
  }
  if (/^b\?id=/i.test(trimmed)) {
    return `https://app.yatsu.moe/${trimmed}`;
  }
  if (/^[a-zA-Z0-9_-]{3,128}$/.test(trimmed)) {
    return `https://app.yatsu.moe/b?id=${encodeURIComponent(trimmed)}`;
  }
  return null;
}

export function saveYatsuBookLink(
  key: string,
  url: string
): Record<string, string> {
  const current = loadYatsuBookLinks();
  const next = { ...current, [key]: url };
  try {
    localStorage.setItem(YATSU_LINKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function removeYatsuBookLink(key: string): Record<string, string> {
  const current = loadYatsuBookLinks();
  const next = { ...current };
  delete next[key];
  try {
    localStorage.setItem(YATSU_LINKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function resolveYatsuUrl(
  key: string,
  links: Record<string, string>
): string {
  return links[key] || YATSU_DEFAULT_LIBRARY_URL;
}

export function saveAllYatsuBookLinks(
  links: Record<string, string>
): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(links)) {
    if (typeof v === 'string' && v.trim()) {
      clean[k] = v.trim();
    }
  }
  try {
    localStorage.setItem(YATSU_LINKS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore quota errors
  }
  return clean;
}

export function makeLibraryStorageKey(fileName: string, title?: string): string {
  const source = (fileName || title || 'novel')
    .normalize('NFC')
    .trim()
    .toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = source
    .replace(/\.(epub|txt|html?|xhtml)$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  const hex = (hash >>> 0).toString(36);
  return `library:${slug ? `${slug}-` : ''}${hex}`;
}

export function getLastOpenedNovelKey(): string {
  try {
    return localStorage.getItem(LAST_OPENED_NOVEL_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setLastOpenedNovelKey(storageKey: string): void {
  try {
    if (storageKey.trim()) {
      localStorage.setItem(LAST_OPENED_NOVEL_KEY, storageKey.trim());
    } else {
      localStorage.removeItem(LAST_OPENED_NOVEL_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

let persistRequestInFlight: Promise<boolean> | null = null;

export async function requestPersistentLibraryStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return false;
  }
  try {
    if (navigator.storage.persisted) {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    if (navigator.storage.persist) {
      if (!persistRequestInFlight) {
        persistRequestInFlight = navigator.storage
          .persist()
          .catch(() => false);
      }
      return await persistRequestInFlight;
    }
  } catch {
    // ignore browser restrictions
  }
  return false;
}

export async function getLibraryStorageInfo(): Promise<{
  persisted: boolean;
  usageMb: number | null;
  quotaMb: number | null;
}> {
  let persisted = false;
  let usageMb: number | null = null;
  let quotaMb: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') {
          usageMb = Number((est.usage / (1024 * 1024)).toFixed(1));
        }
        if (typeof est.quota === 'number') {
          quotaMb = Number((est.quota / (1024 * 1024)).toFixed(0));
        }
      }
    } catch {
      // ignore estimate errors
    }
  }
  return { persisted, usageMb, quotaMb };
}

function sanitizeMirrorBookmarks(raw: unknown): NovelBookmark[] {
  if (!Array.isArray(raw)) return [];
  const clean: NovelBookmark[] = [];
  for (const item of raw.slice(0, 80)) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Partial<NovelBookmark>;
    if (typeof b.id !== 'string' || typeof b.chapterIndex !== 'number') continue;
    clean.push({
      id: b.id,
      chapterIndex: Math.max(0, Math.round(b.chapterIndex)),
      chapterTitle:
        typeof b.chapterTitle === 'string' ? b.chapterTitle.slice(0, 120) : '',
      scrollRatio:
        typeof b.scrollRatio === 'number' && Number.isFinite(b.scrollRatio)
          ? Math.min(1, Math.max(0, b.scrollRatio))
          : 0,
      vnIndex:
        typeof b.vnIndex === 'number' && Number.isFinite(b.vnIndex)
          ? Math.max(0, Math.round(b.vnIndex))
          : 0,
      excerpt: typeof b.excerpt === 'string' ? b.excerpt.slice(0, 140) : '',
      createdAt:
        typeof b.createdAt === 'number' && Number.isFinite(b.createdAt)
          ? b.createdAt
          : Date.now(),
    });
  }
  return clean;
}

const READ_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function toLocalDateKey(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function pickEarliestPositive(...values: Array<number | undefined>): number {
  let min = 0;
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      if (min === 0 || v < min) min = v;
    }
  }
  return min;
}

function mergeReadDates(...lists: Array<string[] | undefined>): string[] {
  const set = new Set<string>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item === 'string' && READ_DATE_KEY_RE.test(item)) {
        set.add(item);
      }
    }
  }
  const sorted = Array.from(set).sort();
  return sorted.length > 3660 ? sorted.slice(sorted.length - 3660) : sorted;
}

export function loadNovelProgressMirror(): Record<string, NovelProgressSnapshot> {
  try {
    const raw = localStorage.getItem(NOVEL_PROGRESS_MIRROR_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, NovelProgressSnapshot> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const snap = val as Partial<NovelProgressSnapshot>;
      if (typeof snap.title !== 'string') continue;
      clean[key] = {
        storageKey:
          typeof snap.storageKey === 'string' && snap.storageKey
            ? snap.storageKey
            : key,
        catalogItemId:
          typeof snap.catalogItemId === 'string'
            ? snap.catalogItemId
            : undefined,
        title: snap.title,
        author: typeof snap.author === 'string' ? snap.author : undefined,
        fileName: typeof snap.fileName === 'string' ? snap.fileName : '',
        totalChars:
          typeof snap.totalChars === 'number' && Number.isFinite(snap.totalChars)
            ? Math.max(0, Math.round(snap.totalChars))
            : 0,
        chapterCount:
          typeof snap.chapterCount === 'number' &&
          Number.isFinite(snap.chapterCount)
            ? Math.max(0, Math.round(snap.chapterCount))
            : 0,
        currentChapter:
          typeof snap.currentChapter === 'number' &&
          Number.isFinite(snap.currentChapter)
            ? Math.max(0, Math.round(snap.currentChapter))
            : 0,
        scrollRatio:
          typeof snap.scrollRatio === 'number' &&
          Number.isFinite(snap.scrollRatio)
            ? Math.min(1, Math.max(0, snap.scrollRatio))
            : 0,
        vnIndex:
          typeof snap.vnIndex === 'number' && Number.isFinite(snap.vnIndex)
            ? Math.max(0, Math.round(snap.vnIndex))
            : 0,
        bookmarks: sanitizeMirrorBookmarks(snap.bookmarks),
        startedAt:
          typeof snap.startedAt === 'number' &&
          Number.isFinite(snap.startedAt) &&
          snap.startedAt > 0
            ? snap.startedAt
            : undefined,
        readDates: mergeReadDates(
          Array.isArray(snap.readDates) ? snap.readDates : undefined
        ),
        isCompleted:
          typeof snap.isCompleted === 'boolean' ? snap.isCompleted : undefined,
        completedAt:
          typeof snap.completedAt === 'number' &&
          Number.isFinite(snap.completedAt) &&
          snap.completedAt > 0
            ? snap.completedAt
            : undefined,
        completionOverridden:
          typeof snap.completionOverridden === 'boolean'
            ? snap.completionOverridden
            : undefined,
        updatedAt:
          typeof snap.updatedAt === 'number' && Number.isFinite(snap.updatedAt)
            ? snap.updatedAt
            : 0,
      };
    }
    return clean;
  } catch {
    return {};
  }
}

function writeNovelProgressMirror(
  mirror: Record<string, NovelProgressSnapshot>
): boolean {
  try {
    localStorage.setItem(NOVEL_PROGRESS_MIRROR_KEY, JSON.stringify(mirror));
    return true;
  } catch {
    return false;
  }
}

export function saveNovelProgressSync(snapshot: NovelProgressSnapshot): boolean {
  const mirror = loadNovelProgressMirror();
  const existing = mirror[snapshot.storageKey];
  const mergedStartedAt =
    pickEarliestPositive(
      existing?.startedAt,
      snapshot.startedAt,
      existing?.updatedAt,
      snapshot.updatedAt
    ) || undefined;
  const mergedReadDates = mergeReadDates(
    existing?.readDates,
    snapshot.readDates,
    snapshot.updatedAt > 0 ? [toLocalDateKey(snapshot.updatedAt)] : undefined,
    mergedStartedAt ? [toLocalDateKey(mergedStartedAt)] : undefined
  );
  if (existing && existing.updatedAt > snapshot.updatedAt) {
    const startedChanged = mergedStartedAt !== existing.startedAt;
    const datesChanged =
      mergedReadDates.length !== (existing.readDates?.length ?? 0);
    if (startedChanged || datesChanged) {
      mirror[snapshot.storageKey] = {
        ...existing,
        startedAt: mergedStartedAt,
        readDates: mergedReadDates,
      };
      return writeNovelProgressMirror(mirror);
    }
    return true;
  }
  const nextSnap: NovelProgressSnapshot = {
    ...snapshot,
    isCompleted: snapshot.isCompleted ?? existing?.isCompleted,
    completedAt: snapshot.completedAt ?? existing?.completedAt,
    completionOverridden:
      snapshot.completionOverridden ?? existing?.completionOverridden,
    startedAt: mergedStartedAt,
    readDates: mergedReadDates,
  };
  // Buang salinan buku yang sama dengan kunci berbeda (mis. nama file
  // beda normalisasi Unicode antar perangkat) supaya progres tidak pecah,
  // sambil tetap menggabungkan jejak baca (startedAt & readDates).
  const identity = novelIdentityOf(nextSnap);
  let foldStarted = nextSnap.startedAt;
  let foldDates = nextSnap.readDates;
  for (const [key, val] of Object.entries(mirror)) {
    if (key === nextSnap.storageKey) continue;
    if (novelIdentityOf(val) !== identity) continue;
    foldStarted =
      pickEarliestPositive(foldStarted, val.startedAt, val.updatedAt) ||
      foldStarted;
    foldDates = mergeReadDates(
      foldDates,
      val.readDates,
      val.updatedAt > 0 ? [toLocalDateKey(val.updatedAt)] : undefined
    );
    if ((val.updatedAt ?? 0) <= (nextSnap.updatedAt ?? 0)) {
      delete mirror[key];
    }
  }
  mirror[nextSnap.storageKey] = {
    ...nextSnap,
    startedAt: foldStarted,
    readDates: foldDates,
  };
  return writeNovelProgressMirror(mirror);
}

export function loadDeletedNovelTombstones(): Record<string, number> {
  try {
    const raw = localStorage.getItem(DELETED_NOVELS_TOMBSTONE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const cutoff = Date.now() - 180 * 24 * 60 * 60 * 1000;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > cutoff) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeDeletedNovelTombstones(map: Record<string, number>): void {
  try {
    localStorage.setItem(DELETED_NOVELS_TOMBSTONE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getNovelDeletionTimestamp(
  book: { storageKey?: string; title?: string; fileName?: string },
  tombstones = loadDeletedNovelTombstones()
): number {
  let latest = 0;
  if (book.storageKey && tombstones[book.storageKey]) {
    latest = Math.max(latest, tombstones[book.storageKey]);
  }
  const id = novelIdentityOf({
    fileName: book.fileName,
    title: book.title,
  });
  if (id && tombstones[`id:${id}`]) {
    latest = Math.max(latest, tombstones[`id:${id}`]);
  }
  const titleId = novelIdentityOf({ title: book.title });
  if (titleId && tombstones[`title:${titleId}`]) {
    latest = Math.max(latest, tombstones[`title:${titleId}`]);
  }
  return latest;
}

export function recordNovelDeletionTombstone(
  storageKey: string,
  meta?: { title?: string; fileName?: string },
  deletedAt = Date.now()
): void {
  const mirror = loadNovelProgressMirror();
  const existing = mirror[storageKey];
  const title = meta?.title || existing?.title || '';
  const fileName = meta?.fileName || existing?.fileName || '';
  const ts = Math.max(deletedAt, (existing?.updatedAt ?? 0) + 1);

  const tombstones = loadDeletedNovelTombstones();
  if (storageKey) {
    tombstones[storageKey] = Math.max(tombstones[storageKey] ?? 0, ts);
  }
  const id = novelIdentityOf({ fileName, title });
  if (id) {
    tombstones[`id:${id}`] = Math.max(tombstones[`id:${id}`] ?? 0, ts);
  }
  const titleId = novelIdentityOf({ title });
  if (titleId) {
    tombstones[`title:${titleId}`] = Math.max(
      tombstones[`title:${titleId}`] ?? 0,
      ts
    );
  }
  writeDeletedNovelTombstones(tombstones);

  // Purge every matching entry (including Unicode-variant duplicate keys) from local mirror
  let mirrorChanged = false;
  for (const [k, snap] of Object.entries(mirror)) {
    const snapId = novelIdentityOf(snap);
    const snapTitleId = novelIdentityOf({ title: snap.title });
    if (
      k === storageKey ||
      (id && snapId === id) ||
      (titleId && snapTitleId === titleId)
    ) {
      delete mirror[k];
      mirrorChanged = true;
    }
  }
  if (mirrorChanged) {
    writeNovelProgressMirror(mirror);
  }
}

export function clearNovelDeletionTombstone(
  storageKey: string,
  meta?: { title?: string; fileName?: string }
): void {
  const tombstones = loadDeletedNovelTombstones();
  let changed = false;
  if (storageKey && storageKey in tombstones) {
    delete tombstones[storageKey];
    changed = true;
  }
  const id = novelIdentityOf({ fileName: meta?.fileName, title: meta?.title });
  if (id && `id:${id}` in tombstones) {
    delete tombstones[`id:${id}`];
    changed = true;
  }
  const titleId = novelIdentityOf({ title: meta?.title });
  if (titleId && `title:${titleId}` in tombstones) {
    delete tombstones[`title:${titleId}`];
    changed = true;
  }
  if (changed) {
    writeDeletedNovelTombstones(tombstones);
  }
}

export function mergeDeletedNovelTombstones(
  incomingRaw: unknown
): Record<string, number> {
  const current = loadDeletedNovelTombstones();
  let changed = false;
  if (
    incomingRaw &&
    typeof incomingRaw === 'object' &&
    !Array.isArray(incomingRaw)
  ) {
    for (const [k, v] of Object.entries(
      incomingRaw as Record<string, unknown>
    )) {
      if (typeof v === 'number' && Number.isFinite(v) && v > (current[k] ?? 0)) {
        current[k] = v;
        changed = true;
      }
    }
  }
  if (changed) {
    writeDeletedNovelTombstones(current);
  }
  return current;
}

export function buildNovelProgressPayloadForCloud(): Record<string, unknown> {
  const tombstones = loadDeletedNovelTombstones();
  const mirror = loadNovelProgressMirror();
  const payload: Record<string, unknown> = {};
  for (const [k, snap] of Object.entries(mirror)) {
    if (k === CLOUD_DELETED_NOVELS_KEY) continue;
    const delTs = getNovelDeletionTimestamp(snap, tombstones);
    if (delTs > 0 && (snap.updatedAt ?? 0) <= delTs) {
      continue;
    }
    payload[k] = snap;
  }
  if (Object.keys(tombstones).length > 0) {
    payload[CLOUD_DELETED_NOVELS_KEY] = tombstones;
  }
  return payload;
}

export function removeNovelProgressMirror(storageKey: string): void {
  const mirror = loadNovelProgressMirror();
  if (storageKey in mirror) {
    delete mirror[storageKey];
    writeNovelProgressMirror(mirror);
  }
}

export function mergeNovelProgressSnapshots(
  incoming: Record<string, unknown>
): Record<string, NovelProgressSnapshot> {
  const tombstones = mergeDeletedNovelTombstones(
    incoming[CLOUD_DELETED_NOVELS_KEY]
  );
  const current = loadNovelProgressMirror();
  let changed = false;

  // Purge any local mirror entry invalidated by a newer deletion tombstone
  for (const [k, localSnap] of Object.entries(current)) {
    const delTs = getNovelDeletionTimestamp(localSnap, tombstones);
    if (delTs > 0 && (localSnap.updatedAt ?? 0) <= delTs) {
      delete current[k];
      changed = true;
    }
  }

  for (const [key, rawInc] of Object.entries(incoming)) {
    if (key === CLOUD_DELETED_NOVELS_KEY) continue;
    if (!rawInc || typeof rawInc !== 'object' || Array.isArray(rawInc)) {
      continue;
    }
    const inc = rawInc as NovelProgressSnapshot;
    if (typeof inc.title !== 'string') {
      continue;
    }
    const delTs = getNovelDeletionTimestamp(
      { storageKey: inc.storageKey || key, title: inc.title, fileName: inc.fileName },
      tombstones
    );
    if (delTs > 0 && (inc.updatedAt ?? 0) <= delTs) {
      continue;
    }
    const existing = current[key];
    if (!existing) {
      current[key] = inc;
      changed = true;
      continue;
    }
    const useIncoming = (inc.updatedAt ?? 0) > (existing.updatedAt ?? 0);
    const mergedBookmarksMap = new Map<string, NovelBookmark>();
    for (const bm of existing.bookmarks ?? []) {
      mergedBookmarksMap.set(bm.id, bm);
    }
    for (const bm of inc.bookmarks ?? []) {
      if (!mergedBookmarksMap.has(bm.id)) {
        mergedBookmarksMap.set(bm.id, bm);
      }
    }
    const mergedBookmarks = Array.from(mergedBookmarksMap.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 80);

    const mergedStartedAt =
      pickEarliestPositive(
        existing.startedAt,
        inc.startedAt,
        existing.updatedAt,
        inc.updatedAt
      ) || undefined;
    const mergedReadDates = mergeReadDates(
      existing.readDates,
      inc.readDates,
      existing.updatedAt > 0 ? [toLocalDateKey(existing.updatedAt)] : undefined,
      inc.updatedAt > 0 ? [toLocalDateKey(inc.updatedAt)] : undefined
    );

    if (
      useIncoming ||
      mergedBookmarks.length !== (existing.bookmarks ?? []).length ||
      mergedStartedAt !== existing.startedAt ||
      mergedReadDates.length !== (existing.readDates ?? []).length
    ) {
      const winner = useIncoming ? inc : existing;
      current[key] = {
        ...winner,
        bookmarks: mergedBookmarks,
        startedAt: mergedStartedAt,
        readDates: mergedReadDates,
        completedAt:
          winner.isCompleted || isNovelBookCompleted(winner)
            ? pickEarliestPositive(existing.completedAt, inc.completedAt, winner.updatedAt) ||
              winner.updatedAt
            : winner.completedAt,
        updatedAt: Math.max(inc.updatedAt ?? 0, existing.updatedAt ?? 0),
      };
      changed = true;
    }
  }
  const collapsed = collapseMirrorByIdentity(current);
  if (changed || collapsed) {
    writeNovelProgressMirror(current);
  }
  return current;
}

export function getNovelIdentity(book: {
  fileName?: string;
  title?: string;
}): string {
  return novelIdentityOf(book);
}

export function findExistingProgressForBook(
  storageKey: string,
  fileName: string,
  title: string
): NovelProgressSnapshot | null {
  const mirror = loadNovelProgressMirror();
  if (mirror[storageKey]) return mirror[storageKey];
  const normFile = normalizeBookText(fileName);
  const normTitle = normalizeBookText(title);
  for (const snap of Object.values(mirror)) {
    if (normFile && normalizeBookText(snap.fileName) === normFile) {
      return snap;
    }
    if (normTitle && normalizeBookText(snap.title) === normTitle) {
      return snap;
    }
  }
  return null;
}

export function isNovelBookCompleted(book: {
  isCompleted?: boolean;
  completionOverridden?: boolean;
  currentChapter: number;
  scrollRatio: number;
  chapterCount?: number;
  chapters?: { length: number };
}): boolean {
  if (book.isCompleted === true) return true;
  if (book.completionOverridden && book.isCompleted === false) return false;
  const totalChapters =
    typeof book.chapterCount === 'number'
      ? book.chapterCount
      : (book.chapters?.length ?? 0);
  if (totalChapters <= 0) return false;
  const clampedRatio = Math.min(1, Math.max(0, book.scrollRatio || 0));
  if (book.currentChapter >= totalChapters - 1 && clampedRatio >= 0.96) {
    return true;
  }
  const overallPct = Math.round(
    ((book.currentChapter + clampedRatio) / totalChapters) * 100
  );
  return overallPct >= 100;
}

function bookToProgressSnapshot(book: StoredNovelBook): NovelProgressSnapshot {
  const startedAt =
    pickEarliestPositive(book.startedAt, book.updatedAt) || book.updatedAt;
  const completed = isNovelBookCompleted(book);
  return {
    storageKey: book.storageKey,
    catalogItemId: book.catalogItemId,
    title: book.title,
    author: book.author,
    fileName: book.fileName,
    totalChars: book.totalChars,
    chapterCount: book.chapters?.length ?? 0,
    currentChapter: book.currentChapter,
    scrollRatio: book.scrollRatio,
    vnIndex: book.vnIndex ?? 0,
    bookmarks: book.bookmarks ?? [],
    startedAt,
    readDates: mergeReadDates(
      book.readDates,
      startedAt > 0 ? [toLocalDateKey(startedAt)] : undefined,
      book.updatedAt > 0 ? [toLocalDateKey(book.updatedAt)] : undefined
    ),
    isCompleted: completed,
    completedAt: completed ? book.completedAt || book.updatedAt : undefined,
    completionOverridden: book.completionOverridden,
    updatedAt: book.updatedAt,
  };
}

function openNovelDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser ini tidak mendukung IndexedDB.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'storageKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Gagal membuka database reader novel.'));
  });
}

async function putBookRecordOnly(book: StoredNovelBook): Promise<void> {
  const db = await openNovelDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(book);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menyimpan novel ke browser.'));
    };
  });
}

export async function saveStoredNovelBook(book: StoredNovelBook): Promise<void> {
  saveNovelProgressSync(bookToProgressSnapshot(book));
  void requestPersistentLibraryStorage();
  await putBookRecordOnly(book);
}

function reconcileBookWithMirror(
  book: StoredNovelBook,
  mirror: Record<string, NovelProgressSnapshot>
): { book: StoredNovelBook; updatedFromMirror: boolean } {
  const snap = findMirrorSnapshotForBook(mirror, book);
  if (!snap) {
    return { book, updatedFromMirror: false };
  }
  const mergedStartedAt =
    pickEarliestPositive(
      book.startedAt,
      snap.startedAt,
      book.updatedAt,
      snap.updatedAt
    ) || undefined;
  const mergedReadDates = mergeReadDates(
    book.readDates,
    snap.readDates,
    book.updatedAt > 0 ? [toLocalDateKey(book.updatedAt)] : undefined,
    snap.updatedAt > 0 ? [toLocalDateKey(snap.updatedAt)] : undefined
  );
  const trailChanged =
    mergedStartedAt !== book.startedAt ||
    mergedReadDates.length !== (book.readDates?.length ?? 0);
  if (snap.updatedAt <= book.updatedAt) {
    if (!trailChanged) {
      return { book, updatedFromMirror: false };
    }
    return {
      book: {
        ...book,
        startedAt: mergedStartedAt,
        readDates: mergedReadDates,
      },
      updatedFromMirror: true,
    };
  }
  const maxChapter = Math.max(0, (book.chapters?.length ?? 1) - 1);
  return {
    book: {
      ...book,
      currentChapter: Math.min(maxChapter, Math.max(0, snap.currentChapter)),
      scrollRatio: Math.min(1, Math.max(0, snap.scrollRatio)),
      vnIndex: Math.max(0, snap.vnIndex),
      bookmarks:
        snap.bookmarks.length >= (book.bookmarks?.length ?? 0)
          ? snap.bookmarks
          : book.bookmarks,
      startedAt: mergedStartedAt,
      readDates: mergedReadDates,
      isCompleted: snap.isCompleted ?? book.isCompleted,
      completedAt: snap.completedAt ?? book.completedAt,
      completionOverridden:
        snap.completionOverridden ?? book.completionOverridden,
      updatedAt: snap.updatedAt,
    },
    updatedFromMirror: true,
  };
}

export async function getStoredNovelBook(
  storageKey: string
): Promise<StoredNovelBook | null> {
  try {
    const db = await openNovelDb();
    const rawBook = await new Promise<StoredNovelBook | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(storageKey);
        req.onsuccess = () => {
          db.close();
          resolve((req.result as StoredNovelBook | undefined) ?? null);
        };
        req.onerror = () => {
          db.close();
          reject(req.error ?? new Error('Gagal membaca novel tersimpan.'));
        };
      }
    );
    if (!rawBook) return null;
    const mirror = loadNovelProgressMirror();
    const { book, updatedFromMirror } = reconcileBookWithMirror(rawBook, mirror);
    if (updatedFromMirror) {
      void putBookRecordOnly(book);
    } else if (!mirror[book.storageKey]) {
      saveNovelProgressSync(bookToProgressSnapshot(book));
    }
    return book;
  } catch {
    return null;
  }
}

function normalizeBookText(value: string): string {
  return value
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function novelIdentityOf(
  book: { fileName?: string; title?: string }
): string {
  const file = normalizeBookText(book.fileName ?? '');
  if (file) return `file:${file}`;
  return `title:${normalizeBookText(book.title ?? '')}`;
}

function findMirrorSnapshotForBook(
  mirror: Record<string, NovelProgressSnapshot>,
  book: { storageKey: string; fileName?: string; title?: string }
): NovelProgressSnapshot | null {
  const direct = mirror[book.storageKey];
  if (direct) return direct;
  const id = novelIdentityOf(book);
  let best: NovelProgressSnapshot | null = null;
  for (const snap of Object.values(mirror)) {
    if (novelIdentityOf(snap) !== id) continue;
    if (!best || (snap.updatedAt ?? 0) > (best.updatedAt ?? 0)) best = snap;
  }
  return best;
}

function collapseMirrorByIdentity(
  mirror: Record<string, NovelProgressSnapshot>
): boolean {
  const groups = new Map<string, string[]>();
  for (const [key, snap] of Object.entries(mirror)) {
    const id = novelIdentityOf(snap);
    const list = groups.get(id);
    if (list) list.push(key);
    else groups.set(id, [key]);
  }
  let changed = false;
  for (const keys of groups.values()) {
    if (keys.length < 2) continue;
    let winner = keys[0];
    for (const key of keys) {
      if ((mirror[key].updatedAt ?? 0) > (mirror[winner].updatedAt ?? 0)) {
        winner = key;
      }
    }
    for (const key of keys) {
      if (key === winner) continue;
      const loser = mirror[key];
      mirror[winner] = {
        ...mirror[winner],
        startedAt:
          pickEarliestPositive(
            mirror[winner].startedAt,
            loser.startedAt,
            mirror[winner].updatedAt,
            loser.updatedAt
          ) || undefined,
        readDates: mergeReadDates(
          mirror[winner].readDates,
          loser.readDates,
          loser.updatedAt > 0 ? [toLocalDateKey(loser.updatedAt)] : undefined
        ),
      };
      delete mirror[key];
      changed = true;
    }
  }
  return changed;
}

function getBookProgressScore(
  book: Pick<StoredNovelBook, 'currentChapter' | 'scrollRatio' | 'vnIndex'>
): number {
  return (
    book.currentChapter + Math.min(0.9999, Math.max(0, book.scrollRatio ?? 0))
  );
}

function isSameBookContent(a: StoredNovelBook, b: StoredNovelBook): boolean {
  if (a.storageKey === b.storageKey) return true;
  if (a.totalChars <= 0 || b.totalChars <= 0) return false;
  if (a.totalChars !== b.totalChars) return false;

  const chA = a.chapters?.length ?? 0;
  const chB = b.chapters?.length ?? 0;
  const titleA = normalizeBookText(a.title);
  const titleB = normalizeBookText(b.title);
  if (chA === chB && titleA && titleA === titleB) {
    return true;
  }

  const fileA = normalizeBookText(a.fileName);
  const fileB = normalizeBookText(b.fileName);
  if (fileA && fileA === fileB) {
    return true;
  }

  return false;
}

function mergeDuplicateBooks(group: StoredNovelBook[]): StoredNovelBook {
  const sortedByProgress = [...group].sort((a, b) => {
    const scoreDiff = getBookProgressScore(b) - getBookProgressScore(a);
    if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
    const vnDiff = (b.vnIndex ?? 0) - (a.vnIndex ?? 0);
    if (vnDiff !== 0) return vnDiff;
    return b.updatedAt - a.updatedAt;
  });

  const winner = sortedByProgress[0];
  const mergedBookmarks: NovelBookmark[] = [];
  const seenBmIds = new Set<string>();
  const seenBmContent = new Set<string>();

  for (const item of group) {
    for (const bm of item.bookmarks ?? []) {
      const contentKey = `${bm.chapterIndex}:${normalizeBookText(bm.excerpt)}`;
      if (seenBmIds.has(bm.id) || seenBmContent.has(contentKey)) continue;
      seenBmIds.add(bm.id);
      seenBmContent.add(contentKey);
      mergedBookmarks.push(bm);
    }
  }
  mergedBookmarks.sort((a, b) => b.createdAt - a.createdAt);

  const bestCoverSource =
    [...group]
      .filter((b) => Boolean(b.coverDataUrl))
      .sort((a, b) => {
        if (Boolean(b.coverHdV2) !== Boolean(a.coverHdV2)) {
          return b.coverHdV2 ? 1 : -1;
        }
        return (b.coverDataUrl?.length ?? 0) - (a.coverDataUrl?.length ?? 0);
      })[0] ?? winner;

  const mergedCompleted = isNovelBookCompleted(winner);

  return {
    ...winner,
    bookmarks: mergedBookmarks.slice(0, 80),
    coverDataUrl: bestCoverSource.coverDataUrl || winner.coverDataUrl,
    coverHdV2: bestCoverSource.coverHdV2 || winner.coverHdV2,
    author: winner.author || group.find((b) => Boolean(b.author))?.author,
    catalogItemId:
      winner.catalogItemId ||
      group.find((b) => Boolean(b.catalogItemId))?.catalogItemId,
    startedAt:
      pickEarliestPositive(
        ...group.map((b) => b.startedAt),
        ...group.map((b) => b.updatedAt)
      ) || undefined,
    readDates: mergeReadDates(
      ...group.map((b) => b.readDates),
      ...group.map((b) =>
        b.updatedAt > 0 ? [toLocalDateKey(b.updatedAt)] : undefined
      )
    ),
    isCompleted: mergedCompleted,
    completedAt: mergedCompleted
      ? pickEarliestPositive(
          ...group.map((b) => b.completedAt),
          winner.updatedAt
        ) || winner.updatedAt
      : undefined,
    completionOverridden: winner.completionOverridden,
    updatedAt: Math.max(...group.map((b) => b.updatedAt)),
  };
}

let listBooksInFlight: Promise<StoredNovelBook[]> | null = null;

export async function listAllStoredNovelBooksFull(): Promise<StoredNovelBook[]> {
  if (listBooksInFlight) return listBooksInFlight;

  listBooksInFlight = (async () => {
    try {
      const db = await openNovelDb();
      const rawList = await new Promise<StoredNovelBook[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          db.close();
          resolve((req.result as StoredNovelBook[]) ?? []);
        };
        req.onerror = () => {
          db.close();
          reject(
            req.error ?? new Error('Gagal memuat daftar buku tersimpan.')
          );
        };
      });

      const mirror = loadNovelProgressMirror();
      const reconciled = rawList.map(
        (b) => reconcileBookWithMirror(b, mirror).book
      );

      const groups: StoredNovelBook[][] = [];
      for (const item of reconciled) {
        const existingGroup = groups.find((grp) =>
          grp.some((member) => isSameBookContent(member, item))
        );
        if (existingGroup) {
          existingGroup.push(item);
        } else {
          groups.push([item]);
        }
      }

      const dedupedList: StoredNovelBook[] = [];
      const currentLastKey = getLastOpenedNovelKey();

      for (const grp of groups) {
        if (grp.length === 1) {
          dedupedList.push(grp[0]);
          continue;
        }

        const merged = mergeDuplicateBooks(grp);
        const removedKeys = grp
          .map((g) => g.storageKey)
          .filter((k) => k !== merged.storageKey);

        await saveStoredNovelBook(merged);
        for (const rmKey of removedKeys) {
          await deleteStoredNovelBook(rmKey);
        }
        if (currentLastKey && removedKeys.includes(currentLastKey)) {
          setLastOpenedNovelKey(merged.storageKey);
        }
        dedupedList.push(merged);
      }

      // Auto-upgrade legacy blurry 280px covers using embedded full-res chapter cover art
      if (
        typeof Image !== 'undefined' &&
        typeof document !== 'undefined'
      ) {
        for (let i = 0; i < dedupedList.length; i += 1) {
          const b = dedupedList[i];
          if (b.coverHdV2) continue;
          const upgraded = await maybeUpgradeLegacyBookCover(b);
          dedupedList[i] = upgraded;
        }
      }

      return dedupedList;
    } catch {
      return [];
    } finally {
      listBooksInFlight = null;
    }
  })();

  return listBooksInFlight;
}

export async function listStoredNovelBooks(): Promise<StoredNovelSummary[]> {
  const fullBooks = await listAllStoredNovelBooksFull();
  const mirror = loadNovelProgressMirror();
  const items: StoredNovelSummary[] = fullBooks.map((b) => {
    const snap = findMirrorSnapshotForBook(mirror, b);
    if (!snap) {
      saveNovelProgressSync(bookToProgressSnapshot(b));
    }
    const startedAt =
      pickEarliestPositive(b.startedAt, snap?.startedAt, b.updatedAt) ||
      b.updatedAt;
    const readDates = mergeReadDates(
      b.readDates,
      snap?.readDates,
      startedAt > 0 ? [toLocalDateKey(startedAt)] : undefined,
      b.updatedAt > 0 ? [toLocalDateKey(b.updatedAt)] : undefined
    );
    const completed = isNovelBookCompleted(b);
    return {
      storageKey: b.storageKey,
      catalogItemId: b.catalogItemId,
      title: b.title,
      author: b.author,
      fileName: b.fileName,
      coverDataUrl: b.coverDataUrl,
      coverHdV2: b.coverHdV2,
      totalChars: b.totalChars,
      currentChapter: b.currentChapter,
      currentChapterTitle: b.chapters?.[b.currentChapter]?.title ?? '',
      scrollRatio: b.scrollRatio,
      vnIndex: b.vnIndex ?? 0,
      bookmarks: b.bookmarks ?? [],
      bookmarkCount: b.bookmarks?.length ?? 0,
      startedAt,
      readDates,
      isCompleted: completed,
      completedAt: completed
        ? pickEarliestPositive(b.completedAt, snap?.completedAt, b.updatedAt) ||
          b.updatedAt
        : undefined,
      completionOverridden: b.completionOverridden,
      updatedAt: b.updatedAt,
      chapterCount: b.chapters?.length ?? 0,
    };
  });
  items.sort((a, b) => b.updatedAt - a.updatedAt);
  return items;
}

export async function importNovelFileToLibrary(
  file: File,
  options?: {
    preferredStorageKey?: string;
    catalogItemId?: string;
    fallbackTitle?: string;
  }
): Promise<{ book: StoredNovelBook; deduplicated: boolean }> {
  const preferredKey =
    options?.preferredStorageKey ||
    makeLibraryStorageKey(file.name, options?.fallbackTitle);
  clearNovelDeletionTombstone(preferredKey, {
    fileName: file.name,
    title: options?.fallbackTitle,
  });
  const parsed = await parseNovelFile(file, {
    storageKey: preferredKey,
    catalogItemId: options?.catalogItemId,
    fallbackTitle: options?.fallbackTitle,
  });

  const existingBooks = await listAllStoredNovelBooksFull();
  const matched = existingBooks.find((b) => isSameBookContent(b, parsed));
  clearNovelDeletionTombstone(matched?.storageKey || parsed.storageKey, {
    title: parsed.title,
    fileName: parsed.fileName,
  });

  if (matched) {
    const merged = mergeDuplicateBooks([
      matched,
      { ...parsed, storageKey: matched.storageKey },
    ]);
    const canonical: StoredNovelBook = {
      ...merged,
      storageKey: matched.storageKey,
      updatedAt: Date.now(),
    };
    await saveStoredNovelBook(canonical);
    return { book: canonical, deduplicated: true };
  }

  const existingSnap = findExistingProgressForBook(
    parsed.storageKey,
    parsed.fileName,
    parsed.title
  );
  const nowImport = Date.now();
  const parsedWithTrail: StoredNovelBook = {
    ...parsed,
    startedAt:
      pickEarliestPositive(
        existingSnap?.startedAt,
        parsed.startedAt,
        existingSnap?.updatedAt,
        nowImport
      ) || nowImport,
    readDates: mergeReadDates(existingSnap?.readDates, [
      toLocalDateKey(nowImport),
    ]),
  };
  await saveStoredNovelBook(parsedWithTrail);
  return { book: parsedWithTrail, deduplicated: false };
}

export async function updateStoredNovelProgress(
  storageKey: string,
  currentChapter: number,
  scrollRatio: number,
  vnIndex?: number
): Promise<void> {
  try {
    const mirror = loadNovelProgressMirror();
    const snap = mirror[storageKey];
    const now = Math.max(Date.now(), (snap?.updatedAt ?? 0) + 1);
    const todayKey = toLocalDateKey(now);
    const existing = await getStoredNovelBook(storageKey);
    const totalChapters =
      existing?.chapters?.length ?? snap?.chapterCount ?? 0;
    const clampedRatio = Math.min(1, Math.max(0, scrollRatio || 0));
    const reachedEnd =
      totalChapters > 0 &&
      ((currentChapter >= totalChapters - 1 && clampedRatio >= 0.96) ||
        Math.round(((currentChapter + clampedRatio) / totalChapters) * 100) >=
          100);
    const prevOverridden =
      existing?.completionOverridden ?? snap?.completionOverridden ?? false;
    // Clear manual uncomplete override if user moved away from the end to re-read
    const nextOverridden =
      prevOverridden && reachedEnd ? true : false;
    const prevCompleted =
      existing?.isCompleted ?? snap?.isCompleted ?? false;
    const nextCompleted = nextOverridden
      ? false
      : prevCompleted || reachedEnd;
    const nextCompletedAt = nextCompleted
      ? pickEarliestPositive(
          existing?.completedAt,
          snap?.completedAt,
          now
        ) || now
      : undefined;

    if (snap) {
      saveNovelProgressSync({
        ...snap,
        currentChapter,
        scrollRatio,
        ...(typeof vnIndex === 'number' ? { vnIndex } : {}),
        startedAt:
          pickEarliestPositive(snap.startedAt, snap.updatedAt, now) || now,
        readDates: mergeReadDates(snap.readDates, [todayKey]),
        isCompleted: nextCompleted,
        completedAt: nextCompletedAt,
        completionOverridden: nextOverridden,
        updatedAt: now,
      });
    }
    if (!existing) return;
    const latestMirror = loadNovelProgressMirror()[storageKey];
    if (
      (latestMirror && latestMirror.updatedAt > now) ||
      existing.updatedAt > now
    ) {
      return;
    }
    await saveStoredNovelBook({
      ...existing,
      currentChapter,
      scrollRatio,
      ...(typeof vnIndex === 'number' ? { vnIndex } : {}),
      startedAt:
        pickEarliestPositive(
          existing.startedAt,
          snap?.startedAt,
          existing.updatedAt,
          now
        ) || now,
      readDates: mergeReadDates(existing.readDates, snap?.readDates, [todayKey]),
      isCompleted: nextCompleted,
      completedAt: nextCompletedAt,
      completionOverridden: nextOverridden,
      updatedAt: now,
    });
  } catch {
    // ignore background progress persistence errors
  }
}

export async function setStoredNovelCompleted(
  storageKey: string,
  completed: boolean
): Promise<StoredNovelBook | null> {
  const mirror = loadNovelProgressMirror();
  const snap = mirror[storageKey];
  const existing = await getStoredNovelBook(storageKey);
  const now = Math.max(
    Date.now(),
    (existing?.updatedAt ?? 0) + 1,
    (snap?.updatedAt ?? 0) + 1
  );
  const todayKey = toLocalDateKey(now);

  if (!existing) {
    if (snap) {
      saveNovelProgressSync({
        ...snap,
        isCompleted: completed,
        completedAt: completed ? snap.completedAt || now : undefined,
        completionOverridden: !completed,
        readDates: mergeReadDates(snap.readDates, [todayKey]),
        updatedAt: now,
      });
    }
    return null;
  }

  const updated: StoredNovelBook = {
    ...existing,
    isCompleted: completed,
    completedAt: completed ? existing.completedAt || now : undefined,
    completionOverridden: !completed,
    readDates: mergeReadDates(existing.readDates, snap?.readDates, [todayKey]),
    updatedAt: now,
  };
  await saveStoredNovelBook(updated);
  return updated;
}

export async function addStoredNovelBookmark(
  storageKey: string,
  bookmark: NovelBookmark
): Promise<NovelBookmark[]> {
  const existing = await getStoredNovelBook(storageKey);
  if (!existing) return [];
  const next = [bookmark, ...(existing.bookmarks ?? [])].slice(0, 80);
  await saveStoredNovelBook({
    ...existing,
    bookmarks: next,
    updatedAt: Date.now(),
  });
  return next;
}

export async function deleteStoredNovelBookmark(
  storageKey: string,
  bookmarkId: string
): Promise<NovelBookmark[]> {
  const existing = await getStoredNovelBook(storageKey);
  if (!existing) return [];
  const next = (existing.bookmarks ?? []).filter((b) => b.id !== bookmarkId);
  await saveStoredNovelBook({
    ...existing,
    bookmarks: next,
    updatedAt: Date.now(),
  });
  return next;
}

export async function deleteStoredNovelBook(
  storageKey: string,
  meta?: { title?: string; fileName?: string }
): Promise<void> {
  const existing = await getStoredNovelBook(storageKey).catch(() => null);
  recordNovelDeletionTombstone(storageKey, {
    title: meta?.title || existing?.title,
    fileName: meta?.fileName || existing?.fileName,
  });
  removeNovelProgressMirror(storageKey);
  if (getLastOpenedNovelKey() === storageKey) {
    setLastOpenedNovelKey('');
  }
  const db = await openNovelDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(storageKey);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menghapus novel tersimpan.'));
    };
    // Tanpa handler abort, Promise bisa menggantung selamanya (mis. transaksi
    // dibatalkan di tengah jalan oleh browser HP) → tombol hapus seolah mati.
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('Penghapusan novel dibatalkan browser.'));
    };
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeZipPath(path: string): string {
  let clean = path.replace(/\\/g, '/').split('#')[0].split('?')[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // keep original if malformed percent-encoding
  }
  const parts: string[] = [];
  for (const segment of clean.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join('/');
}

function getDirPath(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

function resolveZipRelative(baseDir: string, href: string): string {
  if (!href) return '';
  const stripped = href.trim();
  if (stripped.startsWith('/')) {
    return normalizeZipPath(stripped.slice(1));
  }
  return normalizeZipPath(baseDir ? `${baseDir}/${stripped}` : stripped);
}

function getMimeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

function computeJapaneseCharCount(container: Element): number {
  const clone = container.cloneNode(true) as Element;
  clone.querySelectorAll('rt, rp').forEach((node) => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, '').length;
}

function extractCleanTextExcerpt(container: Element): string {
  const clone = container.cloneNode(true) as Element;
  clone.querySelectorAll('rt, rp').forEach((node) => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

const CONTAINER_WRAPPER_TAGS = new Set([
  'DIV',
  'SECTION',
  'ARTICLE',
  'MAIN',
  'ASIDE',
  'HEADER',
  'FOOTER',
  'BLOCKQUOTE',
  'BODY',
]);

const BLOCK_CHILD_SELECTOR =
  ':scope > p, :scope > div, :scope > section, :scope > article, :scope > blockquote, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6, :scope > ul, :scope > ol, :scope > li, :scope > figure';

export function extractChapterParagraphs(
  chapterHtml: string
): ChapterParagraphBlock[] {
  if (!chapterHtml.trim()) return [];
  const doc = new DOMParser().parseFromString(chapterHtml, 'text/html');
  const body = doc.body;
  if (!body) return [];

  body
    .querySelectorAll(DISALLOWED_TAGS_SELECTOR)
    .forEach((node) => node.remove());
  body.querySelectorAll('*').forEach((node) => {
    for (const attr of Array.from(node.attributes)) {
      const nameLower = attr.name.toLowerCase();
      if (
        nameLower.startsWith('on') ||
        nameLower === 'srcdoc' ||
        nameLower === 'formaction' ||
        nameLower === 'action' ||
        ((nameLower === 'href' ||
          nameLower === 'xlink:href' ||
          nameLower === 'src' ||
          nameLower === 'poster' ||
          nameLower === 'data') &&
          hasDangerousUriScheme(attr.value))
      ) {
        node.removeAttribute(attr.name);
      }
    }
  });

  const blocks: ChapterParagraphBlock[] = [];

  const pushElement = (el: Element) => {
    const hasMedia =
      el.tagName === 'IMG' ||
      el.tagName === 'SVG' ||
      el.querySelector('img[src], svg image[href]') !== null;
    const charCount = computeJapaneseCharCount(el);
    if (charCount === 0 && !hasMedia) return;

    const text = extractCleanTextExcerpt(el);
    const wrappedHtml =
      el.tagName === 'IMG' || el.tagName === 'SVG'
        ? `<div class="jp-vn-media">${el.outerHTML}</div>`
        : el.outerHTML;

    blocks.push({
      id: `p-${blocks.length}`,
      html: wrappedHtml,
      text: text.slice(0, 140),
      charCount,
      isMediaOnly: charCount === 0 && hasMedia,
    });
  };

  const walk = (container: Element) => {
    const children = Array.from(container.children);
    if (children.length === 0) {
      pushElement(container);
      return;
    }

    for (const child of children) {
      const tagUpper = child.tagName.toUpperCase();
      if (
        CONTAINER_WRAPPER_TAGS.has(tagUpper) &&
        child.querySelector(BLOCK_CHILD_SELECTOR) !== null
      ) {
        walk(child);
      } else {
        pushElement(child);
      }
    }
  };

  walk(body);

  if (blocks.length === 0) {
    const fallbackChars = computeJapaneseCharCount(body);
    const hasMedia = body.querySelector('img[src], svg image[href]') !== null;
    if (fallbackChars > 0 || hasMedia) {
      blocks.push({
        id: 'p-0',
        html: body.innerHTML,
        text: extractCleanTextExcerpt(body).slice(0, 140),
        charCount: fallbackChars,
        isMediaOnly: fallbackChars === 0 && hasMedia,
      });
    }
  }

  return blocks;
}

function parseXmlOrHtmlDocument(raw: string): Document {
  const parser = new DOMParser();
  const xhtmlDoc = parser.parseFromString(raw, 'application/xhtml+xml');
  if (!xhtmlDoc.querySelector('parsererror')) {
    return xhtmlDoc;
  }
  return parser.parseFromString(raw, 'text/html');
}

const DISALLOWED_TAGS_SELECTOR =
  'script, style, iframe, object, embed, link, meta, base, foreignobject, animate, animatemotion, animatetransform, set, mpath, handler, use, template, portal, form, input, textarea, select, button, noscript, audio, video';

function hasDangerousUriScheme(raw: string): boolean {
  let normalized = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code <= 32) continue;
    normalized += raw[i];
  }
  const lower = normalized.toLowerCase();
  return (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html') ||
    lower.startsWith('data:application/') ||
    lower.startsWith('data:image/svg+xml')
  );
}

async function sanitizeChapterRoot(
  root: Element,
  chapterDir: string,
  zipLookup: Map<string, JSZip.JSZipObject>,
  imageCache: Map<string, string>
): Promise<{ html: string; charCount: number; hasMedia: boolean }> {
  root
    .querySelectorAll(DISALLOWED_TAGS_SELECTOR)
    .forEach((el) => el.remove());

  const loadDataUrl = async (href: string): Promise<string | null> => {
    if (!href || /^(https?:|data:|blob:|javascript:|vbscript:)/i.test(href)) {
      return null;
    }
    const resolved = resolveZipRelative(chapterDir, href);
    if (!resolved) return null;
    const mime = getMimeFromPath(resolved);
    if (!mime.startsWith('image/') || mime === 'image/svg+xml') {
      return null;
    }
    const cached = imageCache.get(resolved);
    if (cached) return cached;

    const entry =
      zipLookup.get(resolved) ?? zipLookup.get(resolved.toLowerCase());
    if (!entry) return null;
    try {
      const b64 = await entry.async('base64');
      const dataUrl = `data:${mime};base64,${b64}`;
      imageCache.set(resolved, dataUrl);
      return dataUrl;
    } catch {
      return null;
    }
  };

  const imgs = Array.from(root.querySelectorAll('img'));
  for (const img of imgs) {
    const src = img.getAttribute('src') ?? '';
    const dataUrl = await loadDataUrl(src);
    if (dataUrl) {
      img.setAttribute('src', dataUrl);
    } else if (
      !/^https?:/i.test(src) &&
      !/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(src)
    ) {
      img.removeAttribute('src');
    }
    img.removeAttribute('width');
    img.removeAttribute('height');
    img.setAttribute('loading', 'lazy');
  }

  const svgImages = Array.from(root.querySelectorAll('image'));
  for (const svgImg of svgImages) {
    const href =
      svgImg.getAttribute('xlink:href') ?? svgImg.getAttribute('href') ?? '';
    const dataUrl = await loadDataUrl(href);
    if (dataUrl) {
      svgImg.setAttribute('href', dataUrl);
      svgImg.removeAttribute('xlink:href');
    } else if (
      !/^https?:/i.test(href) &&
      !/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(href)
    ) {
      svgImg.removeAttribute('href');
      svgImg.removeAttribute('xlink:href');
    }
  }

  const allElements = [root, ...Array.from(root.querySelectorAll('*'))];
  for (const el of allElements) {
    for (const attr of Array.from(el.attributes)) {
      const nameLower = attr.name.toLowerCase();
      if (
        nameLower.startsWith('on') ||
        nameLower === 'style' ||
        nameLower === 'srcset' ||
        nameLower === 'srcdoc' ||
        nameLower === 'allow' ||
        nameLower === 'sandbox' ||
        nameLower === 'formaction' ||
        nameLower === 'action' ||
        nameLower === 'xmlns' ||
        nameLower === 'xml:lang'
      ) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (
        (nameLower === 'href' ||
          nameLower === 'xlink:href' ||
          nameLower === 'src' ||
          nameLower === 'poster' ||
          nameLower === 'data' ||
          nameLower === 'background') &&
        hasDangerousUriScheme(attr.value)
      ) {
        el.removeAttribute(attr.name);
      }
    }
    if (el.tagName.toLowerCase() === 'a') {
      const href = el.getAttribute('href') ?? '';
      if (href && !/^https?:/i.test(href)) {
        el.removeAttribute('href');
      } else if (/^https?:/i.test(href)) {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    }
  }

  const charCount = computeJapaneseCharCount(root);
  const hasMedia =
    root.querySelectorAll('img[src], svg image[href]').length > 0;

  return {
    html: root.innerHTML,
    charCount,
    hasMedia,
  };
}

function decodeTextBuffer(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder('shift_jis').decode(buffer);
    } catch {
      return new TextDecoder('utf-8').decode(buffer);
    }
  }
}

function measureImageDataUrl(
  dataUrl: string
): Promise<{ width: number; height: number } | null> {
  if (!dataUrl || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(null);
    img.onload = () =>
      resolve({
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0,
      });
    img.src = dataUrl;
  });
}

async function compressCoverDataUrl(
  rawDataUrl: string,
  maxWidth = 720
): Promise<string | undefined> {
  if (!rawDataUrl || rawDataUrl.length < 40) return undefined;
  if (rawDataUrl.startsWith('data:image/svg+xml')) {
    return rawDataUrl.length <= 180000 ? rawDataUrl : undefined;
  }
  return await new Promise<string | undefined>((resolve) => {
    const img = new Image();
    img.onerror = () =>
      resolve(rawDataUrl.length <= 280000 ? rawDataUrl : undefined);
    img.onload = () => {
      try {
        const srcW = Math.max(1, img.naturalWidth || img.width);
        const srcH = Math.max(1, img.naturalHeight || img.height);
        if (srcW <= maxWidth && rawDataUrl.length <= 320000) {
          resolve(rawDataUrl);
          return;
        }
        const scale = Math.min(1, maxWidth / srcW);
        const width = Math.max(1, Math.round(srcW * scale));
        const height = Math.max(1, Math.round(srcH * scale));

        // Progressive 2x halving with high-quality smoothing keeps fine Japanese cover text crisp
        let curSource: CanvasImageSource = img;
        let curW = srcW;
        let curH = srcH;
        while (curW * 0.5 >= width * 1.15) {
          const nextW = Math.max(width, Math.round(curW * 0.5));
          const nextH = Math.max(height, Math.round(curH * 0.5));
          const stepCanvas = document.createElement('canvas');
          stepCanvas.width = nextW;
          stepCanvas.height = nextH;
          const stepCtx = stepCanvas.getContext('2d');
          if (!stepCtx) break;
          stepCtx.imageSmoothingEnabled = true;
          stepCtx.imageSmoothingQuality = 'high';
          stepCtx.drawImage(curSource, 0, 0, nextW, nextH);
          curSource = stepCanvas;
          curW = nextW;
          curH = nextH;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl.length <= 280000 ? rawDataUrl : undefined);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(curSource, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.91));
      } catch {
        resolve(rawDataUrl.length <= 280000 ? rawDataUrl : undefined);
      }
    };
    img.src = rawDataUrl;
  });
}

const CHAPTER_EMBEDDED_IMAGE_RE =
  /data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]{300,}/gi;

async function maybeUpgradeLegacyBookCover(
  book: StoredNovelBook
): Promise<StoredNovelBook> {
  try {
    const curDims = book.coverDataUrl
      ? await measureImageDataUrl(book.coverDataUrl)
      : null;
    const curW = curDims?.width ?? 0;

    // Already crisp HD (>= 520px wide) — mark checked so future loads skip straight through
    if (curW >= 520) {
      const flagged: StoredNovelBook = { ...book, coverHdV2: true };
      await putBookRecordOnly(flagged);
      return flagged;
    }

    const candidates: string[] = [];
    const scanChapters = (book.chapters ?? []).slice(0, 4);
    for (const ch of scanChapters) {
      if (!ch?.html) continue;
      CHAPTER_EMBEDDED_IMAGE_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = CHAPTER_EMBEDDED_IMAGE_RE.exec(ch.html)) !== null) {
        candidates.push(match[0]);
        if (candidates.length >= 4) break;
      }
      if (candidates.length >= 4) break;
    }

    for (const rawCandidate of candidates) {
      const dims = await measureImageDataUrl(rawCandidate);
      if (!dims) continue;
      // Pick genuine portrait/full-page cover art that is substantially sharper than the legacy 280px thumb
      if (
        dims.width >= 360 &&
        dims.height >= dims.width * 0.85 &&
        dims.width > curW + 60
      ) {
        const hdCover = await compressCoverDataUrl(rawCandidate, 720);
        if (hdCover) {
          const upgraded: StoredNovelBook = {
            ...book,
            coverDataUrl: hdCover,
            coverHdV2: true,
          };
          await putBookRecordOnly(upgraded);
          return upgraded;
        }
      }
    }

    const checked: StoredNovelBook = { ...book, coverHdV2: true };
    await putBookRecordOnly(checked);
    return checked;
  } catch {
    return book;
  }
}

async function resolvePreservedProgress(
  storageKey: string,
  fileName: string,
  title: string,
  chapterCount: number
): Promise<{
  currentChapter: number;
  scrollRatio: number;
  vnIndex: number;
  bookmarks: NovelBookmark[];
}> {
  const existingIdb = await getStoredNovelBook(storageKey);
  const mirrorSnap = findExistingProgressForBook(storageKey, fileName, title);
  const source =
    existingIdb && (!mirrorSnap || existingIdb.updatedAt >= mirrorSnap.updatedAt)
      ? existingIdb
      : mirrorSnap;
  if (!source) {
    return { currentChapter: 0, scrollRatio: 0, vnIndex: 0, bookmarks: [] };
  }
  const maxChapter = Math.max(0, chapterCount - 1);
  return {
    currentChapter: Math.min(maxChapter, Math.max(0, source.currentChapter)),
    scrollRatio: Math.min(1, Math.max(0, source.scrollRatio)),
    vnIndex: Math.max(0, source.vnIndex ?? 0),
    bookmarks: source.bookmarks ?? [],
  };
}

export async function parseNovelFile(
  file: File,
  options: { storageKey: string; catalogItemId?: string; fallbackTitle?: string }
): Promise<StoredNovelBook> {
  const lowerName = file.name.toLowerCase();
  const baseFileNameTitle = file.name.replace(/\.(epub|txt|html?|xhtml)$/i, '');

  if (lowerName.endsWith('.txt')) {
    const buffer = await file.arrayBuffer();
    const rawText = decodeTextBuffer(buffer).replace(/\r\n?/g, '\n');
    const paragraphs = rawText.split(/\n{2,}/);
    const chapters: StoredNovelChapter[] = [];
    let chunkHtml: string[] = [];
    let chunkChars = 0;

    const flushChunk = () => {
      if (chunkHtml.length === 0) return;
      const idx = chapters.length + 1;
      chapters.push({
        id: `txt-${idx}`,
        title: chapters.length === 0 && paragraphs.length <= 80 ? 'Teks Lengkap' : `Bagian ${idx}`,
        html: chunkHtml.join('\n'),
        charCount: chunkChars,
      });
      chunkHtml = [];
      chunkChars = 0;
    };

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      const safe = escapeHtml(trimmed).replace(/\n/g, '<br />');
      chunkHtml.push(`<p>${safe}</p>`);
      chunkChars += trimmed.replace(/\s+/g, '').length;
      if (chunkChars >= 18000) {
        flushChunk();
      }
    }
    flushChunk();

    if (chapters.length === 0) {
      throw new Error('File TXT kosong atau tidak berisi teks.');
    }

    const totalChars = chapters.reduce((acc, ch) => acc + ch.charCount, 0);
    const resolvedTitle = options.fallbackTitle || baseFileNameTitle;
    const preserved = await resolvePreservedProgress(
      options.storageKey,
      file.name,
      resolvedTitle,
      chapters.length
    );
    return {
      storageKey: options.storageKey,
      catalogItemId: options.catalogItemId,
      title: resolvedTitle,
      fileName: file.name,
      chapters,
      totalChars,
      currentChapter: preserved.currentChapter,
      scrollRatio: preserved.scrollRatio,
      vnIndex: preserved.vnIndex,
      bookmarks: preserved.bookmarks,
      updatedAt: Date.now(),
    };
  }

  if (
    lowerName.endsWith('.html') ||
    lowerName.endsWith('.htm') ||
    lowerName.endsWith('.xhtml')
  ) {
    const buffer = await file.arrayBuffer();
    const rawHtml = decodeTextBuffer(buffer);
    const doc = parseXmlOrHtmlDocument(rawHtml);
    const body = doc.body ?? doc.documentElement;
    const cleaned = await sanitizeChapterRoot(
      body,
      '',
      new Map(),
      new Map()
    );
    const docTitle = doc.querySelector('title')?.textContent?.trim();
    const resolvedTitle = docTitle || options.fallbackTitle || baseFileNameTitle;
    const preserved = await resolvePreservedProgress(
      options.storageKey,
      file.name,
      resolvedTitle,
      1
    );
    return {
      storageKey: options.storageKey,
      catalogItemId: options.catalogItemId,
      title: resolvedTitle,
      fileName: file.name,
      chapters: [
        {
          id: 'html-1',
          title: docTitle || 'Teks Novel',
          html: cleaned.html,
          charCount: cleaned.charCount,
        },
      ],
      totalChars: cleaned.charCount,
      currentChapter: preserved.currentChapter,
      scrollRatio: preserved.scrollRatio,
      vnIndex: preserved.vnIndex,
      bookmarks: preserved.bookmarks,
      updatedAt: Date.now(),
    };
  }

  if (!lowerName.endsWith('.epub')) {
    throw new Error(
      'Format tidak didukung. Pilih file .epub, .txt, atau .html/.xhtml.'
    );
  }

  const zip = await JSZip.loadAsync(file);
  const zipLookup = new Map<string, JSZip.JSZipObject>();
  let fallbackOpfPath = '';

  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    const norm = normalizeZipPath(relativePath);
    zipLookup.set(norm, entry);
    zipLookup.set(norm.toLowerCase(), entry);
    if (!fallbackOpfPath && norm.toLowerCase().endsWith('.opf')) {
      fallbackOpfPath = norm;
    }
  });

  let opfPath = fallbackOpfPath;
  const containerEntry =
    zipLookup.get('META-INF/container.xml') ??
    zipLookup.get('meta-inf/container.xml');
  if (containerEntry) {
    const containerXml = await containerEntry.async('string');
    const containerDoc = new DOMParser().parseFromString(
      containerXml,
      'application/xml'
    );
    const rootfile = containerDoc.querySelector('rootfile[full-path]');
    const fullPath = rootfile?.getAttribute('full-path');
    if (fullPath) {
      opfPath = normalizeZipPath(fullPath);
    }
  }

  const opfEntry =
    (opfPath ? zipLookup.get(opfPath) ?? zipLookup.get(opfPath.toLowerCase()) : undefined) ??
    (fallbackOpfPath ? zipLookup.get(fallbackOpfPath) : undefined);

  if (!opfEntry) {
    throw new Error('Struktur EPUB tidak valid (file .opf tidak ditemukan).');
  }

  const opfDir = getDirPath(opfPath);
  const opfXml = await opfEntry.async('string');
  const opfDoc = new DOMParser().parseFromString(opfXml, 'application/xml');

  const metaTitle =
    opfDoc.getElementsByTagName('dc:title')[0]?.textContent?.trim() ||
    opfDoc.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim();
  const metaAuthor =
    opfDoc.getElementsByTagName('dc:creator')[0]?.textContent?.trim() ||
    opfDoc.getElementsByTagNameNS('*', 'creator')[0]?.textContent?.trim();

  const manifest = new Map<
    string,
    { href: string; mediaType: string; properties: string }
  >();
  let ncxId = '';
  let navHref = '';

  opfDoc.querySelectorAll('manifest > item').forEach((item) => {
    const id = item.getAttribute('id') ?? '';
    const href = item.getAttribute('href') ?? '';
    const mediaType = item.getAttribute('media-type') ?? '';
    const properties = item.getAttribute('properties') ?? '';
    if (id && href) {
      manifest.set(id, { href, mediaType, properties });
      if (properties.split(/\s+/).includes('nav')) {
        navHref = href;
      }
      if (mediaType === 'application/x-dtbncx+xml') {
        ncxId = id;
      }
    }
  });

  // Extract cover image thumbnail for persistent Library Shelf display
  const metaCoverId =
    opfDoc
      .querySelector('metadata > meta[name="cover"]')
      ?.getAttribute('content')
      ?.trim() ?? '';
  let coverHref = metaCoverId ? manifest.get(metaCoverId)?.href ?? '' : '';
  if (!coverHref) {
    for (const [, item] of manifest) {
      if (item.properties.split(/\s+/).includes('cover-image')) {
        coverHref = item.href;
        break;
      }
    }
  }
  if (!coverHref) {
    for (const [id, item] of manifest) {
      if (
        item.mediaType.startsWith('image/') &&
        (id.toLowerCase().includes('cover') ||
          item.href.toLowerCase().includes('cover'))
      ) {
        coverHref = item.href;
        break;
      }
    }
  }

  let coverDataUrl: string | undefined;
  if (coverHref) {
    const coverPath = resolveZipRelative(opfDir, coverHref);
    const coverEntry =
      zipLookup.get(coverPath) ?? zipLookup.get(coverPath.toLowerCase());
    if (coverEntry) {
      try {
        const b64 = await coverEntry.async('base64');
        const rawCover = `data:${getMimeFromPath(coverPath)};base64,${b64}`;
        coverDataUrl = await compressCoverDataUrl(rawCover, 720);
      } catch {
        // ignore broken cover images
      }
    }
  }

  const spineEl = opfDoc.querySelector('spine');
  if (!ncxId) {
    ncxId = spineEl?.getAttribute('toc') ?? '';
  }

  const tocTitleMap = new Map<string, string>();
  if (navHref) {
    const navPath = resolveZipRelative(opfDir, navHref);
    const navEntry =
      zipLookup.get(navPath) ?? zipLookup.get(navPath.toLowerCase());
    if (navEntry) {
      const navDir = getDirPath(navPath);
      const navDoc = parseXmlOrHtmlDocument(await navEntry.async('string'));
      navDoc.querySelectorAll('nav a[href]').forEach((a) => {
        const href = a.getAttribute('href') ?? '';
        const label = (a.textContent ?? '').replace(/\s+/g, ' ').trim();
        const targetPath = resolveZipRelative(navDir, href);
        if (targetPath && label && !tocTitleMap.has(targetPath)) {
          tocTitleMap.set(targetPath, label);
        }
      });
    }
  } else if (ncxId && manifest.has(ncxId)) {
    const ncxPath = resolveZipRelative(opfDir, manifest.get(ncxId)!.href);
    const ncxEntry =
      zipLookup.get(ncxPath) ?? zipLookup.get(ncxPath.toLowerCase());
    if (ncxEntry) {
      const ncxDir = getDirPath(ncxPath);
      const ncxDoc = new DOMParser().parseFromString(
        await ncxEntry.async('string'),
        'application/xml'
      );
      ncxDoc.querySelectorAll('navPoint').forEach((pt) => {
        const label =
          pt.querySelector('navLabel > text')?.textContent?.trim() ?? '';
        const src = pt.querySelector('content')?.getAttribute('src') ?? '';
        const targetPath = resolveZipRelative(ncxDir, src);
        if (targetPath && label && !tocTitleMap.has(targetPath)) {
          tocTitleMap.set(targetPath, label);
        }
      });
    }
  }

  const spineIds: string[] = [];
  opfDoc.querySelectorAll('spine > itemref').forEach((ref) => {
    const idref = ref.getAttribute('idref');
    if (idref && ref.getAttribute('linear') !== 'no') {
      spineIds.push(idref);
    }
  });
  if (spineIds.length === 0) {
    manifest.forEach((v, id) => {
      if (v.mediaType.includes('html')) spineIds.push(id);
    });
  }

  const imageCache = new Map<string, string>();
  const chapters: StoredNovelChapter[] = [];

  for (const idref of spineIds) {
    const item = manifest.get(idref);
    if (!item) continue;
    const chapterPath = resolveZipRelative(opfDir, item.href);
    const entry =
      zipLookup.get(chapterPath) ?? zipLookup.get(chapterPath.toLowerCase());
    if (!entry) continue;

    const rawXhtml = await entry.async('string');
    const doc = parseXmlOrHtmlDocument(rawXhtml);
    const body = doc.body ?? doc.documentElement;
    if (!body) continue;

    const chapterDir = getDirPath(chapterPath);
    const cleaned = await sanitizeChapterRoot(
      body,
      chapterDir,
      zipLookup,
      imageCache
    );

    if (cleaned.charCount === 0 && !cleaned.hasMedia) {
      continue;
    }

    const headingText = body
      .querySelector('h1, h2, h3')
      ?.textContent?.replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);

    const chapterTitle =
      tocTitleMap.get(chapterPath) ||
      headingText ||
      (cleaned.charCount === 0 && cleaned.hasMedia
        ? `Ilustrasi (${chapters.length + 1})`
        : `Bab ${chapters.length + 1}`);

    chapters.push({
      id: idref,
      title: chapterTitle,
      html: cleaned.html,
      charCount: cleaned.charCount,
    });
  }

  if (chapters.length === 0) {
    throw new Error(
      'Tidak ada isi teks atau bab yang terbaca di dalam file EPUB ini.'
    );
  }

  const totalChars = chapters.reduce((acc, ch) => acc + ch.charCount, 0);
  const resolvedTitle = metaTitle || options.fallbackTitle || baseFileNameTitle;
  const preserved = await resolvePreservedProgress(
    options.storageKey,
    file.name,
    resolvedTitle,
    chapters.length
  );

  return {
    storageKey: options.storageKey,
    catalogItemId: options.catalogItemId,
    title: resolvedTitle,
    author: metaAuthor || undefined,
    fileName: file.name,
    coverDataUrl,
    coverHdV2: Boolean(coverDataUrl),
    chapters,
    totalChars,
    currentChapter: preserved.currentChapter,
    scrollRatio: preserved.scrollRatio,
    vnIndex: preserved.vnIndex,
    bookmarks: preserved.bookmarks,
    updatedAt: Date.now(),
  };
}
