import { katakanaToHiragana } from './japaneseCoreLexicon';
import { isSupabaseConfigured, supabase } from './supabase';

export const DICT_DB_NAME = 'philia_yomitan_dict_db';
const DICT_DB_VERSION = 2;
const STORE_DICTS = 'dicts';
const STORE_TERMS = 'terms';
const STORE_TERMS_V2 = 'terms_v2';
const STORE_META = 'meta';

/** Format simpan baru: entri dikelompokkan per-bucket hash agar import 1 juta
 * entri hanya menulis ribuan record besar (bukan 1 juta record kecil). */
const V2_BUCKET_COUNT = 4096;
const V2_FLUSH_ENTRIES = 60000;

export const DICT_PREFS_KEY = 'philia_dict_prefs_v1';
export const DICT_UPDATED_EVENT = 'philia:dict-updated';

export type DictLookupTrigger = 'click' | 'shift-hover' | 'hover' | 'off';
export type DictPopupTheme = 'auto' | 'dark' | 'light';
export type DictPopupFont = 'system' | 'noto-sans' | 'noto-serif' | 'rounded';
export type DictGlossaryLayout = 'default' | 'compact';
export type DictPopupPositionMode =
  | 'auto'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'custom';

/** Tampilan popup kamus — diadaptasi dari halaman Design ekstensi Hachidori. */
export interface DictPopupPrefs {
  /** auto = ikut tema reader, atau paksa gelap/terang. */
  theme: DictPopupTheme;
  /** Posisi popup kamus: otomatis dekat kata, pojok tetap, atau bebas pilih pojok. */
  positionMode: DictPopupPositionMode;
  /** Pilihan pojok untuk mode custom (0 = kiri/atas, 100 = kanan/bawah). */
  customLeftPct: number;
  /** Pilihan pojok untuk mode custom (0 = kiri/atas, 100 = kanan/bawah). */
  customTopPct: number;
  /** Skala ukuran kotak popup (%), 50–140. */
  scalePercent: number;
  /** Lebar popup (px), 240–760. */
  widthPx: number;
  /** Tinggi maksimum popup (px), 160–800. */
  heightPx: number;
  /** Skala ukuran teks (%), 85–150. */
  textScalePercent: number;
  /** Ukuran kanji/kata yang di-lookup (%), 100–260. */
  wordScalePercent: number;
  /** Font isi popup kamus. */
  fontFamily: DictPopupFont;
  /** Tampilkan romaji di bawah bacaan kana. */
  showRomaji: boolean;
  /** Ukuran teks romaji (%), 70–150. */
  romajiScalePercent: number;
  /** Opasitas latar popup (%), 55–100. */
  opacityPercent: number;
  /** default = daftar poin, compact = satu baris dipisah " | ". */
  glossaryLayout: DictGlossaryLayout;
  /** Ringkasan arti di header popup. */
  showSummary: boolean;
  /** Jumlah arti ringkasan di header, 1–4. */
  summaryCount: number;
  /** Sembunyikan tag grammar/POS di entri. */
  hideGrammarTags: boolean;
  /** Tampilkan grafik pitch accent. */
  showPitchGraph: boolean;
  /** Tampilkan bacaan/teks pada pitch accent. */
  showPitchText: boolean;
  /** Tampilkan angka posisi pitch accent, mis. [0]. */
  showPitchNumber: boolean;
  /** CSS kustom pengguna, disisipkan ke dalam popup. */
  customCss: string;
  /** Gambar watermark di pojok kanan bawah popup. */
  watermarkEnabled: boolean;
  watermarkUrl: string;
  /** Ukuran gambar watermark (px), 120–640. */
  watermarkSizePx: number;
  /** Opasitas watermark (%), 0–100. */
  watermarkOpacityPercent: number;
}

export const DEFAULT_DICT_POPUP_PREFS: DictPopupPrefs = {
  theme: 'auto',
  positionMode: 'auto',
  customLeftPct: 0,
  customTopPct: 0,
  scalePercent: 100,
  widthPx: 400,
  heightPx: 380,
  textScalePercent: 100,
  wordScalePercent: 140,
  fontFamily: 'system',
  showRomaji: false,
  romajiScalePercent: 100,
  opacityPercent: 100,
  glossaryLayout: 'default',
  showSummary: true,
  summaryCount: 2,
  hideGrammarTags: false,
  showPitchGraph: true,
  showPitchText: true,
  showPitchNumber: true,
  customCss: '',
  watermarkEnabled: true,
  watermarkUrl: 'https://i.imgur.com/oshuzU5.png',
  watermarkSizePx: 360,
  watermarkOpacityPercent: 30,
};

export type DictActivationKey = string;
export type DictScanResolution = 'word' | 'character';

export const DICT_POPUP_SIZE_PRESETS = [
  { id: 'small', label: 'Kecil', scalePercent: 70, widthPx: 280, heightPx: 220 },
  { id: 'normal', label: 'Normal', scalePercent: 100, widthPx: 400, heightPx: 360 },
  { id: 'large', label: 'Besar', scalePercent: 130, widthPx: 520, heightPx: 480 },
] as const;

export const DICT_POPUP_FONT_OPTIONS: ReadonlyArray<{
  value: DictPopupFont;
  label: string;
  css: string;
}> = [
  {
    value: 'system',
    label: 'Default / Sistem',
    css: "'Inter', 'Noto Sans JP', system-ui, sans-serif",
  },
  {
    value: 'noto-sans',
    label: 'Noto Sans JP',
    css: "'Noto Sans JP', 'Inter', system-ui, sans-serif",
  },
  {
    value: 'noto-serif',
    label: 'Noto Serif JP',
    css: "'Noto Serif JP', 'Yu Mincho', Georgia, serif",
  },
  {
    value: 'rounded',
    label: 'Zen Maru Gothic (Rounded)',
    css: "'Zen Maru Gothic', 'Noto Sans JP', 'Inter', sans-serif",
  },
];

export function resolveDictPopupFontCss(font?: DictPopupFont): string {
  return (
    DICT_POPUP_FONT_OPTIONS.find((o) => o.value === font)?.css ??
    DICT_POPUP_FONT_OPTIONS[0].css
  );
}

export const DICT_ACTIVATION_MOUSE_OPTIONS: ReadonlyArray<{
  value: DictActivationKey;
  label: string;
}> = [
  { value: 'mouse-1', label: 'Middle mouse button' },
  { value: 'mouse-2', label: 'Right mouse button' },
  { value: 'mouse-3', label: 'Back mouse button (mouse 4)' },
  { value: 'mouse-4', label: 'Forward mouse button (mouse 5)' },
];

export const DICT_ACTIVATION_KEY_OPTIONS: ReadonlyArray<{
  value: DictActivationKey;
  label: string;
}> = [
  { value: 'Shift', label: 'Shift' },
  { value: 'Control', label: 'Control' },
  { value: 'Alt', label: 'Alt' },
  { value: 'Meta', label: 'Meta / Windows' },
  { value: 'Space', label: 'Space' },
  { value: 'Enter', label: 'Enter' },
  { value: 'Escape', label: 'Escape' },
  { value: 'Backspace', label: 'Backspace' },
  { value: 'Delete', label: 'Delete' },
];

export const DICT_SCAN_RESOLUTION_OPTIONS: ReadonlyArray<{
  value: DictScanResolution;
  label: string;
  desc: string;
}> = [
  { value: 'word', label: 'Word', desc: 'Mulai scan dari batas kata' },
  { value: 'character', label: 'Character', desc: 'Mulai scan tepat dari karakter di bawah kursor' },
];

export function formatActivationKeyLabel(key: string): string {
  if (!key || key === 'none') return 'No key (hover otomatis)';
  const mouse = DICT_ACTIVATION_MOUSE_OPTIONS.find((o) => o.value === key);
  if (mouse) return mouse.label;
  const kb = DICT_ACTIVATION_KEY_OPTIONS.find((o) => o.value === key);
  if (kb) return kb.label;
  if (key.startsWith('mouse-')) return `Mouse button ${Number(key.slice(6)) + 1}`;
  return key.length === 1 ? key.toUpperCase() : key;
}

/**
 * Single source of truth for popup width, max-height, and scale factor,
 * shared identically by Preview Live and live lookup popups.
 */
export function resolveDictPopupDimensions(
  popupPrefs: DictPopupPrefs,
  vw: number,
  vh: number,
  resizeDims?: { width: number; height: number } | null
): { scaleFactor: number; width: number; maxHeight: number; paddingScale: number } {
  const isMobile = vw < 768;
  const EDGE = isMobile ? 12 : 16;
  const scaleFactor = Math.max(
    0.5,
    Math.min(1.4, (popupPrefs.scalePercent ?? 100) / 100)
  );
  // Skala kotak mengatur ukuran kotak popup (lebar, tinggi, padding) secara proporsional —
  // TIDAK membesarkan ukuran teks (Ukuran Teks & Ukuran Kanji terpisah).
  const paddingScale = Math.max(0.72, Math.min(1.18, 0.72 + (scaleFactor - 0.5) * 0.51));
  const scaledWidth = Math.round(popupPrefs.widthPx * scaleFactor);
  const scaledHeight = Math.round(popupPrefs.heightPx * scaleFactor);
  const effectiveWidthPref = resizeDims?.width ?? scaledWidth;
  const effectiveHeightPref = resizeDims?.height ?? scaledHeight;
  const minW = isMobile ? 220 : 240;
  const minH = isMobile ? 160 : 180;
  const mobileCapH = Math.max(160, Math.min(Math.round(vh * 0.52), vh - 148));
  const width = Math.max(minW, Math.min(effectiveWidthPref, vw - EDGE * 2));
  const maxHeight = Math.max(
    minH,
    Math.min(
      effectiveHeightPref,
      isMobile ? mobileCapH : vh - 84
    )
  );
  return { scaleFactor, width, maxHeight, paddingScale };
}

export interface DictPrefs {
  lookupTrigger: DictLookupTrigger;
  activationKey: DictActivationKey;
  scanMiddleMouse: boolean;
  scanResolution: DictScanResolution;
  selectMatchedText: boolean;
  keepPopupOpen: boolean;
  scanLength: number;
  maxResults: number;
  autoAudio: boolean;
  popup: DictPopupPrefs;
}

export const DEFAULT_DICT_PREFS: DictPrefs = {
  lookupTrigger: 'click',
  activationKey: 'Shift',
  scanMiddleMouse: true,
  scanResolution: 'word',
  selectMatchedText: true,
  keepPopupOpen: true,
  scanLength: 16,
  maxResults: 12,
  autoAudio: false,
  popup: DEFAULT_DICT_POPUP_PREFS,
};

export interface InstalledDictionary {
  id: string;
  title: string;
  revision: string;
  author: string;
  description: string;
  attribution: string;
  termCount: number;
  metaCount: number;
  keyCount: number;
  sizeBytes: number;
  enabled: boolean;
  priority: number; // smaller = higher priority
  kind: 'term' | 'pitch' | 'freq' | 'mixed';
  /** True kalau diimpor dengan parser definisi terstruktur (gaya Hachidori). */
  supportsStructured?: boolean;
  /** Kode bahasa sumber dari index.json (mis. "en", "ja"). */
  sourceLang?: string;
  /** 2 = entri disimpan di terms_v2 (bucket hash, import jauh lebih cepat). */
  storageVersion?: 2;
  importedAt: number;
}

/** Compact tuple stored in IndexedDB to minimize space & parse overhead:
 * [expression, reading, tags, rules, score, glossary[], display?]
 */
export interface DictDisplayExample {
  ja: string;
  id?: string;
}

export interface DictDisplayNote {
  label?: string;
  text: string;
}

export interface DictDisplaySense {
  tags: string[];
  glosses: string[];
  notes: DictDisplayNote[];
  examples: DictDisplayExample[];
  xrefs: string[];
}

export interface DictDisplayData {
  info: DictDisplayNote[];
  senses: DictDisplaySense[];
  notes: DictDisplayNote[];
  examples: DictDisplayExample[];
  xrefs: string[];
}

type CompactTermEntry = [
  expression: string,
  reading: string,
  tags: string,
  rules: string,
  score: number,
  glossary: string[],
  display?: DictDisplayData,
];

/** Compact meta entry stored in IndexedDB:
 * type 'p' = pitch ([reading, 'p', positionNum])
 * type 'f' = freq  ([reading, 'f', label])
 */
type CompactMetaEntry = [reading: string, kind: 'p' | 'f', value: string | number];

interface TermBucketRow {
  dictId: string;
  k: string;
  v: CompactTermEntry[];
}

interface MetaBucketRow {
  dictId: string;
  k: string;
  v: CompactMetaEntry[];
}

interface TermBucketV2Row {
  dictId: string;
  bucket: number;
  seq: number;
  /** JSON string dari Array<[key, CompactTermEntry[]]> — string jauh lebih cepat ditulis ke IndexedDB daripada objek bersarang. */
  s: string;
}

function dictKeyBucket(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % V2_BUCKET_COUNT;
}

export interface DictLookupEntry {
  expression: string;
  reading: string;
  matchedSurface: string;
  dictId: string;
  dictTitle: string;
  dictPriority: number;
  tags: string[];
  rules: string[];
  score: number;
  glossary: string[];
  display?: DictDisplayData;
  pitches: number[];
  freqs: string[];
  deinflectNote?: string;
}

export interface DictLookupResult {
  queryText: string;
  matchedText: string;
  candidates: string[];
  entries: DictLookupEntry[];
  elapsedMs: number;
}

export interface DictImportProgress {
  phase: 'reading' | 'parsing' | 'saving' | 'done';
  message: string;
  pct: number;
  entriesSoFar: number;
}

const DICT_PREFS_UPDATED_AT_KEY = 'philia_dict_prefs_updated_at_v1';

function normalizeDictPrefs(input: unknown): DictPrefs {
  const parsed = (
    input && typeof input === 'object' ? input : {}
  ) as Partial<DictPrefs> & {
    popup?: Partial<DictPopupPrefs>;
  };
  const trigger: DictLookupTrigger =
    parsed.lookupTrigger === 'click' ||
    parsed.lookupTrigger === 'shift-hover' ||
    parsed.lookupTrigger === 'hover' ||
    parsed.lookupTrigger === 'off'
      ? parsed.lookupTrigger
      : DEFAULT_DICT_PREFS.lookupTrigger;
  const maxResults =
    typeof parsed.maxResults === 'number' && Number.isFinite(parsed.maxResults)
      ? Math.min(30, Math.max(4, Math.round(parsed.maxResults)))
      : DEFAULT_DICT_PREFS.maxResults;
  const activationKey: DictActivationKey =
    typeof parsed.activationKey === 'string' && parsed.activationKey.trim()
      ? parsed.activationKey.trim()
      : trigger === 'hover'
        ? 'none'
        : DEFAULT_DICT_PREFS.activationKey;
  const scanMiddleMouse =
    typeof parsed.scanMiddleMouse === 'boolean'
      ? parsed.scanMiddleMouse
      : DEFAULT_DICT_PREFS.scanMiddleMouse;
  const scanResolution: DictScanResolution =
    parsed.scanResolution === 'character' || parsed.scanResolution === 'word'
      ? parsed.scanResolution
      : DEFAULT_DICT_PREFS.scanResolution;
  const selectMatchedText =
    typeof parsed.selectMatchedText === 'boolean'
      ? parsed.selectMatchedText
      : DEFAULT_DICT_PREFS.selectMatchedText;
  const keepPopupOpen =
    typeof parsed.keepPopupOpen === 'boolean'
      ? parsed.keepPopupOpen
      : DEFAULT_DICT_PREFS.keepPopupOpen;
  const scanLength =
    typeof parsed.scanLength === 'number' && Number.isFinite(parsed.scanLength)
      ? Math.min(40, Math.max(4, Math.round(parsed.scanLength)))
      : DEFAULT_DICT_PREFS.scanLength;
  const rawPopup = (
    parsed.popup && typeof parsed.popup === 'object' ? parsed.popup : {}
  ) as Partial<DictPopupPrefs>;
  const clampInt = (value: unknown, min: number, max: number, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(max, Math.max(min, Math.round(value)))
      : fallback;
  const bool = (value: unknown, fallback: boolean) =>
    typeof value === 'boolean' ? value : fallback;
  const validPositionModes: DictPopupPositionMode[] = [
    'auto',
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
    'custom',
  ];
  const popup: DictPopupPrefs = {
    theme:
      rawPopup.theme === 'dark' || rawPopup.theme === 'light' || rawPopup.theme === 'auto'
        ? rawPopup.theme
        : DEFAULT_DICT_POPUP_PREFS.theme,
    positionMode:
      typeof rawPopup.positionMode === 'string' &&
      validPositionModes.includes(rawPopup.positionMode as DictPopupPositionMode)
        ? (rawPopup.positionMode as DictPopupPositionMode)
        : DEFAULT_DICT_POPUP_PREFS.positionMode,
    customLeftPct: clampInt(
      rawPopup.customLeftPct,
      0,
      100,
      DEFAULT_DICT_POPUP_PREFS.customLeftPct
    ),
    customTopPct: clampInt(
      rawPopup.customTopPct,
      0,
      100,
      DEFAULT_DICT_POPUP_PREFS.customTopPct
    ),
    scalePercent: clampInt(
      rawPopup.scalePercent,
      50,
      140,
      DEFAULT_DICT_POPUP_PREFS.scalePercent
    ),
    widthPx: clampInt(rawPopup.widthPx, 240, 760, DEFAULT_DICT_POPUP_PREFS.widthPx),
    heightPx: clampInt(rawPopup.heightPx, 160, 800, DEFAULT_DICT_POPUP_PREFS.heightPx),
    textScalePercent: clampInt(
      rawPopup.textScalePercent,
      85,
      150,
      DEFAULT_DICT_POPUP_PREFS.textScalePercent
    ),
    wordScalePercent: clampInt(
      rawPopup.wordScalePercent,
      100,
      260,
      DEFAULT_DICT_POPUP_PREFS.wordScalePercent
    ),
    fontFamily:
      rawPopup.fontFamily === 'noto-sans' ||
      rawPopup.fontFamily === 'noto-serif' ||
      rawPopup.fontFamily === 'rounded'
        ? rawPopup.fontFamily
        : DEFAULT_DICT_POPUP_PREFS.fontFamily,
    showRomaji: bool(rawPopup.showRomaji, DEFAULT_DICT_POPUP_PREFS.showRomaji),
    romajiScalePercent: clampInt(
      rawPopup.romajiScalePercent,
      70,
      150,
      DEFAULT_DICT_POPUP_PREFS.romajiScalePercent
    ),
    opacityPercent: clampInt(
      rawPopup.opacityPercent,
      55,
      100,
      DEFAULT_DICT_POPUP_PREFS.opacityPercent
    ),
    glossaryLayout:
      rawPopup.glossaryLayout === 'compact' ? 'compact' : 'default',
    showSummary: bool(rawPopup.showSummary, DEFAULT_DICT_POPUP_PREFS.showSummary),
    summaryCount: clampInt(
      rawPopup.summaryCount,
      1,
      4,
      DEFAULT_DICT_POPUP_PREFS.summaryCount
    ),
    hideGrammarTags: bool(
      rawPopup.hideGrammarTags,
      DEFAULT_DICT_POPUP_PREFS.hideGrammarTags
    ),
    showPitchGraph: bool(
      rawPopup.showPitchGraph,
      DEFAULT_DICT_POPUP_PREFS.showPitchGraph
    ),
    showPitchText: bool(rawPopup.showPitchText, DEFAULT_DICT_POPUP_PREFS.showPitchText),
    showPitchNumber: bool(
      rawPopup.showPitchNumber,
      DEFAULT_DICT_POPUP_PREFS.showPitchNumber
    ),
    customCss:
      typeof rawPopup.customCss === 'string' ? rawPopup.customCss.slice(0, 8000) : '',
    watermarkEnabled: bool(
      rawPopup.watermarkEnabled,
      DEFAULT_DICT_POPUP_PREFS.watermarkEnabled
    ),
    watermarkUrl:
      typeof rawPopup.watermarkUrl === 'string'
        ? rawPopup.watermarkUrl.trim().slice(0, 2000)
        : DEFAULT_DICT_POPUP_PREFS.watermarkUrl,
    watermarkSizePx: clampInt(
      rawPopup.watermarkSizePx,
      120,
      640,
      DEFAULT_DICT_POPUP_PREFS.watermarkSizePx
    ),
    watermarkOpacityPercent: clampInt(
      rawPopup.watermarkOpacityPercent,
      0,
      100,
      DEFAULT_DICT_POPUP_PREFS.watermarkOpacityPercent
    ),
  };
  const autoAudio = bool(parsed.autoAudio, DEFAULT_DICT_PREFS.autoAudio);
  return {
    lookupTrigger: trigger,
    activationKey,
    scanMiddleMouse,
    scanResolution,
    selectMatchedText,
    keepPopupOpen,
    scanLength,
    maxResults,
    autoAudio,
    popup,
  };
}

export function loadDictPrefs(): DictPrefs {
  try {
    const raw = localStorage.getItem(DICT_PREFS_KEY);
    if (!raw) return DEFAULT_DICT_PREFS;
    return normalizeDictPrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_DICT_PREFS;
  }
}

function getLocalDictPrefsUpdatedAt(): number {
  try {
    const raw = localStorage.getItem(DICT_PREFS_UPDATED_AT_KEY);
    const num = Number(raw || '0');
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

let dictPrefsPushTimer: number | null = null;

function scheduleDictPrefsCloudPush(prefs: DictPrefs, updatedAt: number): void {
  if (!isSupabaseConfigured || typeof window === 'undefined') return;
  if (dictPrefsPushTimer !== null) {
    window.clearTimeout(dictPrefsPushTimer);
  }
  dictPrefsPushTimer = window.setTimeout(() => {
    dictPrefsPushTimer = null;
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session?.user) return;
        await supabase.auth.updateUser({
          data: {
            app_dict_prefs_v1: { updatedAt, prefs },
          },
        });
      } catch {
        // ignore cloud sync failure for dictionary prefs
      }
    })();
  }, 600);
}

export function saveDictPrefs(
  prefs: DictPrefs,
  opts?: { fromCloud?: boolean; updatedAt?: number }
): void {
  const ts =
    typeof opts?.updatedAt === 'number' && Number.isFinite(opts.updatedAt)
      ? opts.updatedAt
      : Date.now();
  try {
    localStorage.setItem(DICT_PREFS_KEY, JSON.stringify(prefs));
    localStorage.setItem(DICT_PREFS_UPDATED_AT_KEY, String(ts));
    window.dispatchEvent(new CustomEvent(DICT_UPDATED_EVENT));
  } catch {
    // ignore storage errors
  }
  if (!opts?.fromCloud) {
    scheduleDictPrefsCloudPush(prefs, ts);
  }
}

/** Tarik pengaturan kamus dari akun (user_metadata) saat login / buka app. */
export function pullDictPrefsFromUserMeta(
  authMeta?: Record<string, unknown> | null
): boolean {
  const raw = authMeta?.app_dict_prefs_v1;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const cloud = raw as { updatedAt?: unknown; prefs?: unknown };
  const cloudUpdatedAt = Number(cloud.updatedAt);
  if (!Number.isFinite(cloudUpdatedAt) || cloudUpdatedAt <= 0) return false;
  if (cloudUpdatedAt <= getLocalDictPrefsUpdatedAt()) return false;
  const prefs = normalizeDictPrefs(cloud.prefs);
  saveDictPrefs(prefs, { fromCloud: true, updatedAt: cloudUpdatedAt });
  return true;
}

function emitDictUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DICT_UPDATED_EVENT));
  }
}

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openDictDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      cachedDbPromise = null;
      reject(new Error('Browser ini tidak mendukung IndexedDB untuk kamus.'));
      return;
    }
    const req = indexedDB.open(DICT_DB_NAME, DICT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DICTS)) {
        db.createObjectStore(STORE_DICTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TERMS)) {
        const s = db.createObjectStore(STORE_TERMS, { keyPath: ['dictId', 'k'] });
        s.createIndex('by_k', 'k', { unique: false });
        s.createIndex('by_dict', 'dictId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        const s = db.createObjectStore(STORE_META, { keyPath: ['dictId', 'k'] });
        s.createIndex('by_k', 'k', { unique: false });
        s.createIndex('by_dict', 'dictId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_TERMS_V2)) {
        db.createObjectStore(STORE_TERMS_V2, {
          keyPath: ['dictId', 'bucket', 'seq'],
        });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error ?? new Error('Gagal membuka database kamus lokal.'));
    };
  });
  return cachedDbPromise;
}

export async function listInstalledDictionaries(): Promise<InstalledDictionary[]> {
  try {
    const db = await openDictDb();
    return await new Promise<InstalledDictionary[]>((resolve) => {
      const tx = db.transaction(STORE_DICTS, 'readonly');
      const req = tx.objectStore(STORE_DICTS).getAll();
      req.onsuccess = () => {
        const list = ((req.result as InstalledDictionary[]) ?? []).sort(
          (a, b) => a.priority - b.priority || a.importedAt - b.importedAt
        );
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function updateDictionaryMeta(
  dictId: string,
  patch: Partial<Pick<InstalledDictionary, 'enabled' | 'priority'>>
): Promise<InstalledDictionary[]> {
  const db = await openDictDb();
  const list = await listInstalledDictionaries();
  const target = list.find((d) => d.id === dictId);
  if (!target) return list;
  const updated: InstalledDictionary = { ...target, ...patch };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DICTS, 'readwrite');
    tx.objectStore(STORE_DICTS).put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal memperbarui kamus.'));
  });
  emitDictUpdated();
  return listInstalledDictionaries();
}

export async function reorderDictionary(
  dictId: string,
  direction: -1 | 1
): Promise<InstalledDictionary[]> {
  const list = await listInstalledDictionaries();
  const idx = list.findIndex((d) => d.id === dictId);
  const nextIdx = idx + direction;
  if (idx < 0 || nextIdx < 0 || nextIdx >= list.length) return list;
  const reordered = [...list];
  const [moved] = reordered.splice(idx, 1);
  reordered.splice(nextIdx, 0, moved);
  const db = await openDictDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DICTS, 'readwrite');
    const store = tx.objectStore(STORE_DICTS);
    reordered.forEach((d, i) => {
      store.put({ ...d, priority: i });
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal mengurutkan kamus.'));
  });
  emitDictUpdated();
  return listInstalledDictionaries();
}

async function deleteStoreEntriesByDict(
  db: IDBDatabase,
  storeName: string,
  dictId: string
): Promise<void> {
  // Primary key is ['dictId', 'k']: a single key-range delete removes all rows
  // for dictId instantly without queuing up to 1,000,000 cursor delete ops in RAM.
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite', {
      durability: 'relaxed',
    });
    const store = tx.objectStore(storeName);
    store.delete(IDBKeyRange.bound([dictId], [dictId, []]));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Gagal menghapus ${storeName}.`));
    tx.onabort = () => reject(tx.error ?? new Error(`Gagal menghapus ${storeName}.`));
  });
}

export async function deleteInstalledDictionary(dictId: string): Promise<void> {
  const db = await openDictDb();
  await deleteStoreEntriesByDict(db, STORE_TERMS, dictId);
  await deleteStoreEntriesByDict(db, STORE_TERMS_V2, dictId);
  await deleteStoreEntriesByDict(db, STORE_META, dictId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DICTS, 'readwrite');
    tx.objectStore(STORE_DICTS).delete(dictId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menghapus kamus.'));
  });
  emitDictUpdated();
}

// === STRUCTURED GLOSSARY EXTRACTION (Yomitan v1/v3 + Jitendex + JMdict) ===

function extractStructuredNodeText(node: unknown, out: string[], inlineBuf: string[]): void {
  if (node == null) return;
  if (typeof node === 'string' || typeof node === 'number') {
    inlineBuf.push(String(node));
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      extractStructuredNodeText(child, out, inlineBuf);
    }
    return;
  }
  if (typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  if (obj.type === 'image') return;
  if (obj.type === 'structured-content') {
    extractStructuredNodeText(obj.content, out, inlineBuf);
    return;
  }
  const tag = typeof obj.tag === 'string' ? obj.tag.toLowerCase() : '';
  const data = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null;
  const contentType = typeof data?.content === 'string' ? data.content : '';
  // Skip noisy attribution/example/extra links inside Jitendex structured content
  if (contentType === 'attribution' || contentType === 'backlink' || tag === 'rt' || tag === 'rp') {
    return;
  }
  if (tag === 'br') {
    const line = inlineBuf.join('').replace(/\s+/g, ' ').trim();
    if (line) out.push(line);
    inlineBuf.length = 0;
    return;
  }
  const isBlock =
    tag === 'li' ||
    tag === 'div' ||
    tag === 'p' ||
    tag === 'tr' ||
    tag === 'ul' ||
    tag === 'ol' ||
    tag === 'table' ||
    tag === 'details' ||
    tag === 'summary';
  if (isBlock) {
    const prev = inlineBuf.join('').replace(/\s+/g, ' ').trim();
    if (prev) out.push(prev);
    inlineBuf.length = 0;
    const childBuf: string[] = [];
    extractStructuredNodeText(obj.content, out, childBuf);
    const line = childBuf.join('').replace(/\s+/g, ' ').trim();
    if (line) {
      if (tag === 'li' && contentType !== 'glossary' && out.length > 0 && line.length > 1) {
        out.push(line);
      } else {
        out.push(line);
      }
    }
    return;
  }
  if (tag === 'ruby' && obj.content) {
    extractStructuredNodeText(obj.content, out, inlineBuf);
    return;
  }
  extractStructuredNodeText(obj.content, out, inlineBuf);
  if (tag === 'td' || tag === 'th') {
    inlineBuf.push(' ');
  }
}

function extractGlossaryLines(rawGlossary: unknown): string[] {
  if (!Array.isArray(rawGlossary)) {
    if (typeof rawGlossary === 'string' && rawGlossary.trim()) {
      return [rawGlossary.trim().slice(0, 420)];
    }
    return [];
  }
  const out: string[] = [];
  for (const item of rawGlossary) {
    if (typeof item === 'string') {
      const clean = item.replace(/\s+/g, ' ').trim();
      if (clean) out.push(clean);
    } else if (Array.isArray(item)) {
      // Yomitan deinflection tuple [target, [rules...]]
      if (typeof item[0] === 'string' && item[0].trim()) {
        out.push(item[0].trim());
      }
    } else if (item && typeof item === 'object') {
      const buf: string[] = [];
      extractStructuredNodeText(item, out, buf);
      const tail = buf.join('').replace(/\s+/g, ' ').trim();
      if (tail) out.push(tail);
    }
    if (out.length >= 10) break;
  }
  // Deduplicate & trim noisy single-char separators
  const seen = new Set<string>();
  const finalLines: string[] = [];
  for (const line of out) {
    const clean = line.replace(/\s{2,}/g, ' ').trim();
    if (!clean || clean === '·' || clean === ',' || clean === ';') continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    finalLines.push(clean.length > 360 ? `${clean.slice(0, 357)}…` : clean);
    if (finalLines.length >= 8) break;
  }
  return finalLines;
}

let lastImportYieldAt = 0;

function yieldToUi(delayMs = 0): Promise<void> {
  lastImportYieldAt = Date.now();
  return new Promise((resolve) => window.setTimeout(resolve, delayMs));
}

async function maybeYieldToUi(budgetMs = 60): Promise<void> {
  if (Date.now() - lastImportYieldAt >= budgetMs) {
    await yieldToUi();
  }
}

interface FastZipEntry {
  name: string;
  method: number;
  compSize: number;
  localOff: number;
}

interface FastZipReader {
  names: string[];
  readText(name: string): Promise<string>;
}

/**
 * Lightweight ZIP reader backed by the browser's native C++ DecompressionStream
 * ('deflate-raw'). ~3–4x faster than JSZip's pure-JS inflate for large dicts.
 * Returns null if ZIP64 or DecompressionStream isn't available so caller falls back to JSZip.
 */
function openFastZipReader(buffer: ArrayBuffer): FastZipReader | null {
  if (typeof DecompressionStream === 'undefined' || typeof Response === 'undefined') {
    return null;
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 22) return null;
  const dv = new DataView(buffer);

  let eocd = -1;
  const minPos = Math.max(0, bytes.byteLength - 65558);
  for (let i = bytes.byteLength - 22; i >= minPos; i -= 1) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;

  const cdCount = dv.getUint16(eocd + 10, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (cdCount === 0xffff || cdOffset === 0xffffffff) return null;

  const decoder = new TextDecoder('utf-8');
  const map = new Map<string, FastZipEntry>();
  let pos = cdOffset;
  for (let i = 0; i < cdCount; i += 1) {
    if (pos + 46 > bytes.byteLength || dv.getUint32(pos, true) !== 0x02014b50) {
      return null;
    }
    const method = dv.getUint16(pos + 10, true);
    const compSize = dv.getUint32(pos + 20, true);
    const uncompSize = dv.getUint32(pos + 24, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const localOff = dv.getUint32(pos + 42, true);
    if (
      compSize === 0xffffffff ||
      uncompSize === 0xffffffff ||
      localOff === 0xffffffff
    ) {
      return null;
    }
    if (method !== 0 && method !== 8) return null;
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    if (!name.endsWith('/')) {
      map.set(name, { name, method, compSize, localOff });
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }

  return {
    names: Array.from(map.keys()),
    async readText(name: string): Promise<string> {
      const entry = map.get(name);
      if (!entry) throw new Error(`Entry ${name} tidak ditemukan.`);
      if (
        entry.localOff + 30 > bytes.byteLength ||
        dv.getUint32(entry.localOff, true) !== 0x04034b50
      ) {
        throw new Error(`Header ZIP ${name} tidak valid.`);
      }
      const lNameLen = dv.getUint16(entry.localOff + 26, true);
      const lExtraLen = dv.getUint16(entry.localOff + 28, true);
      const start = entry.localOff + 30 + lNameLen + lExtraLen;
      const slice = bytes.subarray(start, start + entry.compSize);
      if (entry.method === 0) {
        return decoder.decode(slice);
      }
      const stream = new Blob([slice])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(stream).text();
    },
  };
}

/**
 * Collapses simple structured displays (no examples/notes/xrefs/info, uniform tags)
 * into flat tags + glossary strings to cut IndexedDB payload ~65% and write 3x faster.
 */
function compactDisplayForStorage(
  display: DictDisplayData,
  existingTags: string
): { tags: string; display?: DictDisplayData } {
  if (
    display.info.length > 0 ||
    display.notes.length > 0 ||
    display.examples.length > 0 ||
    display.xrefs.length > 0 ||
    display.senses.length === 0
  ) {
    return { tags: existingTags, display };
  }
  const firstTagKey = display.senses[0].tags.join('\0');
  for (const s of display.senses) {
    if (s.notes.length > 0 || s.examples.length > 0 || s.xrefs.length > 0) {
      return { tags: existingTags, display };
    }
    if (s.tags.join('\0') !== firstTagKey) {
      return { tags: existingTags, display };
    }
  }
  const mergedTags = existingTags
    ? existingTags
    : display.senses[0].tags.length > 0
      ? display.senses[0].tags.some((t) => /\s/.test(t))
        ? `|${display.senses[0].tags.join('|')}`
        : display.senses[0].tags.join(' ')
      : '';
  return { tags: mergedTags, display: undefined };
}

// === STRUCTURED DISPLAY PARSER (Jitendex / Yomitan v3 ala Hachidori) ===

const DICT_TAG_CONTENT_TYPES = new Set([
  'part-of-speech-info',
  'misc-info',
  'field-info',
  'dialect-info',
]);

function cleanDictDisplayText(value: string): string {
  const trimmed = value.trim();
  if (!/[\u00a0]| {2,}|[\t\n\r\f\v]/.test(trimmed)) return trimmed;
  return trimmed.replace(/[\u00a0\s]+/g, ' ');
}

function clipDictDisplayText(value: string, max = 420): string {
  const clean = cleanDictDisplayText(value);
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function structuredNodeText(node: unknown): string {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(structuredNodeText).join('');
  if (typeof node !== 'object') return '';
  const obj = node as Record<string, unknown>;
  if (obj.type === 'image') return '';
  const tag = typeof obj.tag === 'string' ? obj.tag.toLowerCase() : '';
  if (tag === 'rt' || tag === 'rp') return '';
  if (tag === 'br') return ' ';
  const data =
    obj.data && typeof obj.data === 'object'
      ? (obj.data as Record<string, unknown>)
      : null;
  const contentType = typeof data?.content === 'string' ? data.content : '';
  if (
    contentType === 'attribution' ||
    contentType === 'attribution-footnote' ||
    contentType === 'backlink' ||
    contentType === 'graphic-attribution'
  ) {
    return '';
  }
  return structuredNodeText(obj.content);
}

function findStructuredNodeByContent(
  node: unknown,
  target: string
): Record<string, unknown> | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findStructuredNodeByContent(child, target);
      if (found) return found;
    }
    return null;
  }
  if (typeof node !== 'object') return null;
  const obj = node as Record<string, unknown>;
  const data =
    obj.data && typeof obj.data === 'object'
      ? (obj.data as Record<string, unknown>)
      : null;
  if (data?.content === target) return obj;
  return findStructuredNodeByContent(obj.content, target);
}

function findStructuredTextByContent(node: unknown, target: string): string {
  const found = findStructuredNodeByContent(node, target);
  return found ? structuredNodeText(found.content) : '';
}

function collectStructuredGroupTags(content: unknown): string[] {
  const tags: string[] = [];
  const walk = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    if (typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    const data =
      obj.data && typeof obj.data === 'object'
        ? (obj.data as Record<string, unknown>)
        : null;
    const ct = typeof data?.content === 'string' ? data.content : '';
    if (ct === 'sense') return;
    if (DICT_TAG_CONTENT_TYPES.has(ct)) {
      const text = clipDictDisplayText(structuredNodeText(obj.content), 42);
      if (text && !tags.includes(text)) tags.push(text);
    }
    walk(obj.content);
  };
  walk(content);
  return tags.slice(0, 6);
}

function collectStructuredLinkTexts(content: unknown): string[] {
  const links: string[] = [];
  const walk = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    if (typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    const tag = typeof obj.tag === 'string' ? obj.tag.toLowerCase() : '';
    if (tag === 'a') {
      const text = clipDictDisplayText(structuredNodeText(obj.content), 60);
      if (text && !links.includes(text)) links.push(text);
      return;
    }
    walk(obj.content);
  };
  walk(content);
  return links;
}

/**
 * Jalur cepat untuk kamus hasil rework EN-IDict WTY+ yang strukturnya seragam:
 * satu structured-content berisi info-gloss + sense-group + forms.
 * Mengembalikan null bila ada bentuk yang tidak dikenal agar parser umum dipakai.
 */
function parseGeneratedDisplay(rawGlossary: unknown): DictDisplayData | null {
  if (!Array.isArray(rawGlossary) || rawGlossary.length === 0) return null;
  const display: DictDisplayData = {
    info: [],
    senses: [],
    notes: [],
    examples: [],
    xrefs: [],
  };
  let nodeCount = 0;

  for (const item of rawGlossary) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const block = item as Record<string, unknown>;
    if (block.type !== 'structured-content') return null;
    const nodes = Array.isArray(block.content) ? block.content : [block.content];
    if (!Array.isArray(nodes) || nodes.length === 0) return null;
    for (const node of nodes) {
      if (!node || typeof node !== 'object' || Array.isArray(node)) return null;
      const n = node as Record<string, unknown>;
      const data =
        n.data && typeof n.data === 'object' && !Array.isArray(n.data)
          ? (n.data as Record<string, unknown>)
          : null;
      const ct = typeof data?.content === 'string' ? data.content : '';
      nodeCount += 1;

      if (ct === 'info-gloss') {
        const children = Array.isArray(n.content) ? n.content : [];
        let label = 'Konsep';
        let text = '';
        for (const ch of children) {
          if (!ch || typeof ch !== 'object' || Array.isArray(ch)) return null;
          const c = ch as Record<string, unknown>;
          const cd =
            c.data && typeof c.data === 'object' && !Array.isArray(c.data)
              ? (c.data as Record<string, unknown>)
              : null;
          const cct = typeof cd?.content === 'string' ? cd.content : '';
          if (cct === 'info-gloss-label' && typeof c.content === 'string') {
            label = clipDictDisplayText(c.content, 40) || 'Konsep';
          } else if (cct === 'info-gloss-content' && typeof c.content === 'string') {
            text = clipDictDisplayText(c.content, 440);
          } else {
            return null;
          }
        }
        if (text && display.info.length < 3) display.info.push({ label, text });
        continue;
      }

      if (ct === 'sense-group') {
        const group = Array.isArray(n.content) ? n.content : [];
        let posLabel = '';
        let senseNode: Record<string, unknown> | null = null;
        for (const gch of group) {
          if (!gch || typeof gch !== 'object' || Array.isArray(gch)) return null;
          const g = gch as Record<string, unknown>;
          const gd =
            g.data && typeof g.data === 'object' && !Array.isArray(g.data)
              ? (g.data as Record<string, unknown>)
              : null;
          const gct = typeof gd?.content === 'string' ? gd.content : '';
          if (gct === 'part-of-speech-info') {
            if (typeof g.content !== 'string') return null;
            posLabel = clipDictDisplayText(g.content, 42);
          } else if (gct === 'sense') {
            senseNode = g;
          } else {
            return null;
          }
        }
        if (!senseNode) return null;
        const sense: DictDisplaySense = {
          tags: posLabel ? [posLabel] : [],
          glosses: [],
          notes: [],
          examples: [],
          xrefs: [],
        };
        display.senses.push(sense);
        const senseChildren = Array.isArray(senseNode.content)
          ? senseNode.content
          : [senseNode.content];
        for (const sch of senseChildren) {
          if (!sch || typeof sch !== 'object' || Array.isArray(sch)) return null;
          const s = sch as Record<string, unknown>;
          const sd =
            s.data && typeof s.data === 'object' && !Array.isArray(s.data)
              ? (s.data as Record<string, unknown>)
              : null;
          const sct = typeof sd?.content === 'string' ? sd.content : '';
          if (sct === 'glossary') {
            const glNodes = Array.isArray(s.content) ? s.content : [s.content];
            for (const gnode of glNodes) {
              if (!gnode || typeof gnode !== 'object' || Array.isArray(gnode)) return null;
              const gn = gnode as Record<string, unknown>;
              if (String(gn.tag ?? '').toLowerCase() !== 'ul') return null;
              const lis = Array.isArray(gn.content) ? gn.content : [gn.content];
              for (const li of lis) {
                if (!li || typeof li !== 'object' || Array.isArray(li)) return null;
                const lin = li as Record<string, unknown>;
                if (String(lin.tag ?? '').toLowerCase() !== 'li') return null;
                if (typeof lin.content !== 'string') return null;
                const t = clipDictDisplayText(lin.content, 280);
                if (t && sense.glosses.length < 7) sense.glosses.push(t);
              }
            }
            continue;
          }
          if (sct === 'sense-note') {
            const children = Array.isArray(s.content) ? s.content : [];
            let label = 'Catatan';
            let text = '';
            for (const ch of children) {
              if (!ch || typeof ch !== 'object' || Array.isArray(ch)) return null;
              const c = ch as Record<string, unknown>;
              const cd =
                c.data && typeof c.data === 'object' && !Array.isArray(c.data)
                  ? (c.data as Record<string, unknown>)
                  : null;
              const cct = typeof cd?.content === 'string' ? cd.content : '';
              if (cct === 'sense-note-label' && typeof c.content === 'string') {
                label = clipDictDisplayText(c.content, 40) || 'Catatan';
              } else if (cct === 'sense-note-content' && typeof c.content === 'string') {
                text = clipDictDisplayText(c.content, 460);
              } else {
                return null;
              }
            }
            if (text && sense.notes.length < 3) sense.notes.push({ label, text });
            continue;
          }
          if (sct === 'example-sentence') {
            const children = Array.isArray(s.content) ? s.content : [];
            let a = '';
            let b = '';
            for (const ch of children) {
              if (!ch || typeof ch !== 'object' || Array.isArray(ch)) return null;
              const c = ch as Record<string, unknown>;
              const cd =
                c.data && typeof c.data === 'object' && !Array.isArray(c.data)
                  ? (c.data as Record<string, unknown>)
                  : null;
              const cct = typeof cd?.content === 'string' ? cd.content : '';
              if (cct === 'example-sentence-a' && typeof c.content === 'string') {
                a = clipDictDisplayText(c.content, 240);
              } else if (cct === 'example-sentence-b' && typeof c.content === 'string') {
                b = clipDictDisplayText(c.content, 240);
              } else {
                return null;
              }
            }
            if (a || b) {
              const example: DictDisplayExample = { ja: a, ...(b ? { id: b } : {}) };
              if (sense.examples.length < 2) sense.examples.push(example);
            }
            continue;
          }
          return null;
        }
        continue;
      }

      if (ct === 'forms') {
        // forms tables tidak ditampilkan di popup.
        continue;
      }
      return null;
    }
  }

  return nodeCount > 0 ? display : null;
}

function parseStructuredDisplay(rawGlossary: unknown): DictDisplayData | null {
  const fast = parseGeneratedDisplay(rawGlossary);
  if (fast) return fast;
  if (!Array.isArray(rawGlossary)) return null;
  const display: DictDisplayData = {
    info: [],
    senses: [],
    notes: [],
    examples: [],
    xrefs: [],
  };
  let sawStructuredObject = false;
  const plainLines: string[] = [];

  const pushNote = (target: DictDisplayNote[], label: string, text: string) => {
    if (!text || target.length >= 3) return;
    target.push({ label, text });
  };

  const walk = (
    node: unknown,
    groupTags: string[],
    currentSense: DictDisplaySense | null,
    parentContentType: string
  ): void => {
    if (node == null) return;
    if (typeof node === 'string' || typeof node === 'number') {
      if (parentContentType === 'glossary' || parentContentType === 'xref-glossary') {
        const text = clipDictDisplayText(String(node), 280);
        if (text && currentSense && currentSense.glosses.length < 7) {
          currentSense.glosses.push(text);
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const child of node) {
        walk(child, groupTags, currentSense, parentContentType);
      }
      return;
    }
    if (typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    if (obj.type === 'image') return;
    const data =
      obj.data && typeof obj.data === 'object'
        ? (obj.data as Record<string, unknown>)
        : null;
    const ct = typeof data?.content === 'string' ? data.content : '';
    const tag = typeof obj.tag === 'string' ? obj.tag.toLowerCase() : '';
    if (
      ct === 'attribution' ||
      ct === 'attribution-footnote' ||
      ct === 'backlink' ||
      ct === 'graphic' ||
      ct === 'graphic-attribution' ||
      ct === 'forms'
    ) {
      return;
    }
    if (obj.type === 'structured-content') {
      sawStructuredObject = true;
      walk(obj.content, groupTags, currentSense, parentContentType);
      return;
    }

    if (ct === 'info-gloss') {
      const label =
        clipDictDisplayText(findStructuredTextByContent(obj.content, 'info-gloss-label'), 40) ||
        'Konsep';
      const text = clipDictDisplayText(
        findStructuredTextByContent(obj.content, 'info-gloss-content'),
        440
      );
      if (text && display.info.length < 3) display.info.push({ label, text });
      return;
    }

    if (ct === 'sense-groups') {
      walk(obj.content, groupTags, currentSense, ct);
      return;
    }

    if (ct === 'sense-group') {
      const tags = collectStructuredGroupTags(obj.content);
      walk(obj.content, tags, null, ct);
      return;
    }

    if (ct === 'sense') {
      const sense: DictDisplaySense = {
        tags: [...groupTags],
        glosses: [],
        notes: [],
        examples: [],
        xrefs: [],
      };
      display.senses.push(sense);
      walk(obj.content, groupTags, sense, ct);
      return;
    }

    if (ct === 'sense-note') {
      const label =
        clipDictDisplayText(findStructuredTextByContent(obj.content, 'sense-note-label'), 40) ||
        'Catatan';
      const text = clipDictDisplayText(
        findStructuredTextByContent(obj.content, 'sense-note-content'),
        460
      );
      if (text) {
        if (currentSense) pushNote(currentSense.notes, label, text);
        else pushNote(display.notes, label, text);
      }
      return;
    }

    if (ct === 'examples') {
      walk(obj.content, groupTags, currentSense, ct);
      return;
    }

    if (ct === 'examples-label') {
      return;
    }

    if (ct === 'example') {
      const enText = clipDictDisplayText(
        findStructuredTextByContent(obj.content, 'example-en'),
        240
      );
      const idText = clipDictDisplayText(
        findStructuredTextByContent(obj.content, 'example-id'),
        240
      );
      if (enText || idText) {
        const example: DictDisplayExample = {
          ja: enText,
          ...(idText ? { id: idText } : {}),
        };
        if (currentSense) {
          if (currentSense.examples.length < 2) currentSense.examples.push(example);
        } else if (display.examples.length < 2) {
          display.examples.push(example);
        }
      }
      return;
    }

    if (ct === 'example-sentence') {
      const ja = clipDictDisplayText(
        findStructuredTextByContent(obj.content, 'example-sentence-a'),
        240
      );
      const idText = clipDictDisplayText(
        findStructuredTextByContent(obj.content, 'example-sentence-b'),
        240
      );
      if (ja || idText) {
        const example: DictDisplayExample = {
          ja,
          ...(idText ? { id: idText } : {}),
        };
        if (currentSense) {
          if (currentSense.examples.length < 2) currentSense.examples.push(example);
        } else if (display.examples.length < 2) {
          display.examples.push(example);
        }
      }
      return;
    }

    if (ct === 'xref' || ct === 'antonym') {
      const label =
        clipDictDisplayText(findStructuredTextByContent(obj.content, 'reference-label'), 30) ||
        (ct === 'antonym' ? 'Antonim' : 'Lihat juga');
      const contentNode =
        findStructuredNodeByContent(obj.content, 'xref-content') ??
        findStructuredNodeByContent(obj.content, 'antonym-content') ??
        obj.content;
      const links = collectStructuredLinkTexts(contentNode);
      let target = links.join(', ');
      if (!target) {
        const raw = cleanDictDisplayText(structuredNodeText(contentNode));
        target = raw.startsWith(label) ? raw.slice(label.length).trim() : raw;
      }
      const gloss = clipDictDisplayText(
        findStructuredTextByContent(obj.content, 'xref-glossary') ||
          findStructuredTextByContent(obj.content, 'antonym-glossary'),
        160
      );
      const line = clipDictDisplayText(
        `${label}${target ? `: ${target}` : ''}${gloss ? ` — ${gloss}` : ''}`,
        240
      );
      if (line) {
        if (currentSense) {
          if (currentSense.xrefs.length < 4) currentSense.xrefs.push(line);
        } else if (display.xrefs.length < 4) {
          display.xrefs.push(line);
        }
      }
      return;
    }

    if (ct === 'glossary' || ct === 'redirect-glossary') {
      walk(obj.content, groupTags, currentSense, ct);
      return;
    }

    if (ct === 'xref-glossary' || ct === 'antonym-glossary') {
      if (tag === 'li') {
        const text = clipDictDisplayText(structuredNodeText(obj.content), 200);
        if (text) {
          if (currentSense) {
            if (currentSense.xrefs.length < 4) currentSense.xrefs.push(text);
          } else if (display.xrefs.length < 4) {
            display.xrefs.push(text);
          }
        }
        return;
      }
      walk(obj.content, groupTags, currentSense, ct);
      return;
    }

    if (tag === 'li') {
      const text = clipDictDisplayText(structuredNodeText(obj.content), 280);
      if (text) {
        if (parentContentType === 'glossary' || parentContentType === 'redirect-glossary') {
          if (currentSense) {
            if (currentSense.glosses.length < 7) currentSense.glosses.push(text);
          } else {
            plainLines.push(text);
          }
        } else {
          plainLines.push(text);
        }
      }
      return;
    }

    if (ct === 'gloss') {
      const text = clipDictDisplayText(structuredNodeText(obj.content), 280);
      if (text) {
        if (currentSense) {
          if (currentSense.glosses.length < 7) currentSense.glosses.push(text);
        } else {
          plainLines.push(text);
        }
      }
      return;
    }

    if (DICT_TAG_CONTENT_TYPES.has(ct)) {
      return;
    }

    if (typeof obj.content === 'string') {
      if (!ct) {
        const text = clipDictDisplayText(obj.content, 280);
        if (text) plainLines.push(text);
      }
      return;
    }

    if (obj.content) {
      walk(obj.content, groupTags, currentSense, ct || parentContentType);
    }
  };

  for (const item of rawGlossary) {
    if (typeof item === 'string') {
      const text = clipDictDisplayText(item, 320);
      if (text) plainLines.push(text);
      continue;
    }
    if (Array.isArray(item)) {
      if (typeof item[0] === 'string') {
        const text = clipDictDisplayText(item[0], 320);
        if (text) plainLines.push(text);
      }
      continue;
    }
    if (item && typeof item === 'object') {
      walk(item, [], null, '');
    }
  }

  display.senses = display.senses.filter(
    (s) =>
      s.glosses.length > 0 ||
      s.notes.length > 0 ||
      s.examples.length > 0 ||
      s.xrefs.length > 0
  );

  if (display.senses.length === 0 && plainLines.length > 0) {
    // Bukan struktur Jitendex yang dikenali — biar fallback lama yang urus.
    return null;
  }

  const hasAny =
    display.info.length > 0 ||
    display.senses.length > 0 ||
    display.notes.length > 0 ||
    display.examples.length > 0 ||
    display.xrefs.length > 0;
  if (!hasAny && !sawStructuredObject) return null;
  return hasAny ? display : null;
}

function buildFlatGlossaryFromDisplay(display: DictDisplayData): string[] {
  const lines: string[] = [];
  for (const sense of display.senses) {
    for (const g of sense.glosses) {
      if (g && !lines.includes(g)) lines.push(g);
      if (lines.length >= 10) return lines;
    }
  }
  for (const info of display.info) {
    if (info.text && !lines.includes(info.text)) lines.push(info.text);
    if (lines.length >= 10) return lines;
  }
  return lines;
}

/**
 * Fixed 1 MB Bloom filter (8,388,608 bits, k=3 hashes) replacing Set<string>
 * which grew to ~180 MB RAM for 1M+ dictionary keys and triggered browser tab OOM reloads.
 * Zero false negatives; ~2.7% false positives safely fall back to store.get().
 */
class KeyBloomFilter {
  private readonly bits = new Uint8Array(1 << 20);
  private static readonly MASK = (1 << 23) - 1;

  private hashes(key: string): [number, number, number] {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b1;
    for (let i = 0; i < key.length; i += 1) {
      const c = key.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    const a = (h1 >>> 0) & KeyBloomFilter.MASK;
    const b = (h2 >>> 0) & KeyBloomFilter.MASK;
    const c = ((h1 + Math.imul(h2, 3)) >>> 0) & KeyBloomFilter.MASK;
    return [a, b, c];
  }

  has(key: string): boolean {
    const [a, b, c] = this.hashes(key);
    return (
      (this.bits[a >>> 3] & (1 << (a & 7))) !== 0 &&
      (this.bits[b >>> 3] & (1 << (b & 7))) !== 0 &&
      (this.bits[c >>> 3] & (1 << (c & 7))) !== 0
    );
  }

  add(key: string): void {
    const [a, b, c] = this.hashes(key);
    this.bits[a >>> 3] |= 1 << (a & 7);
    this.bits[b >>> 3] |= 1 << (b & 7);
    this.bits[c >>> 3] |= 1 << (c & 7);
  }
}

async function mergeBucketsIntoStore<T>(
  db: IDBDatabase,
  storeName: string,
  dictId: string,
  entries: Array<[string, T[]]>,
  maxPerKey: number,
  seenKeys?: KeyBloomFilter
): Promise<void> {
  if (entries.length === 0) return;
  // CHUNK 2500 + durability 'relaxed' + 1 MB Bloom filter keeps IndexedDB IPC
  // buffer & JS heap small so importing 1M+ rows never OOM-reloads the tab.
  const CHUNK = 2500;
  for (let i = 0; i < entries.length; i += CHUNK) {
    const chunk = entries.slice(i, i + CHUNK);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite', {
        durability: 'relaxed',
      });
      const store = tx.objectStore(storeName);
      for (const [k, v] of chunk) {
        if (seenKeys && !seenKeys.has(k)) {
          seenKeys.add(k);
          store.put({ dictId, k, v: v.slice(0, maxPerKey) });
          continue;
        }
        const req = store.get([dictId, k]);
        req.onsuccess = () => {
          const existing = req.result as
            | { dictId: string; k: string; v: T[] }
            | undefined;
          const merged = existing
            ? [...existing.v, ...v].slice(0, maxPerKey)
            : v.slice(0, maxPerKey);
          store.put({ dictId, k, v: merged });
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error(`Gagal menyimpan data ${storeName}.`));
      tx.onabort = () =>
        reject(tx.error ?? new Error(`Gagal menyimpan data ${storeName}.`));
    });
    await maybeYieldToUi(32);
  }
}

function parseFreqDisplay(rawData: unknown): string | null {
  if (typeof rawData === 'number' && Number.isFinite(rawData)) {
    return String(rawData);
  }
  if (typeof rawData === 'string' && rawData.trim()) {
    return rawData.trim().slice(0, 24);
  }
  if (rawData && typeof rawData === 'object') {
    const o = rawData as {
      displayValue?: unknown;
      value?: unknown;
      frequency?: unknown;
    };
    if (typeof o.displayValue === 'string' && o.displayValue.trim()) {
      return o.displayValue.trim().slice(0, 24);
    }
    if (typeof o.value === 'number' && Number.isFinite(o.value)) {
      return String(o.value);
    }
    if (o.frequency !== undefined) {
      return parseFreqDisplay(o.frequency);
    }
  }
  return null;
}

function extractPitchPositions(rawData: unknown): number[] {
  if (!rawData || typeof rawData !== 'object') return [];
  const o = rawData as { pitches?: unknown };
  if (!Array.isArray(o.pitches)) return [];
  const out: number[] = [];
  for (const p of o.pitches) {
    if (!p || typeof p !== 'object') continue;
    const pos = (p as { position?: unknown }).position;
    if (typeof pos === 'number' && Number.isFinite(pos) && pos >= 0) {
      out.push(Math.round(pos));
    }
  }
  return out;
}

export async function importYomitanDictionaryZip(
  file: File,
  onProgress?: (progress: DictImportProgress) => void
): Promise<InstalledDictionary> {
  if (!file.name.toLowerCase().endsWith('.zip')) {
    throw new Error(
      'Format kamus harus arsip .zip format Yomitan/Yomichan/Hachidori (contoh: JMdict_english.zip atau Jitendex.zip).'
    );
  }
  onProgress?.({
    phase: 'reading',
    message: `Membuka arsip ${file.name}...`,
    pct: 5,
    entriesSoFar: 0,
  });
  const buffer = await file.arrayBuffer();
  return await importYomitanDictionaryBuffer(buffer, file.name, file.size, onProgress);
}

async function importYomitanDictionaryBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  sizeBytes: number,
  onProgress?: (progress: DictImportProgress) => void
): Promise<InstalledDictionary> {
  onProgress?.({
    phase: 'reading',
    message: `Membaca daftar file ${fileName}...`,
    pct: 6,
    entriesSoFar: 0,
  });

  let reader: FastZipReader | null = openFastZipReader(buffer);
  let jsZipFallback: {
    files: Record<string, { dir: boolean }>;
    file: (name: string) => { async: (t: 'string') => Promise<string> } | null;
  } | null = null;

  if (!reader) {
    const JSZip = (await import('jszip')).default;
    const loaded = await JSZip.loadAsync(buffer);
    jsZipFallback = loaded;
    const names = Object.keys(loaded.files).filter((n) => !loaded.files[n].dir);
    reader = {
      names,
      readText: async (n) => await loaded.file(n)!.async('string'),
    };
  }

  const indexName =
    reader.names.find((n) => n === 'index.json') ??
    reader.names.find((n) => /(^|\/)index\.json$/i.test(n));
  if (!indexName) {
    throw new Error(
      'File index.json tidak ditemukan di dalam .zip. Pastikan file ini kamus format Yomitan/Hachidori (jangan di-unzip).'
    );
  }

  let indexJson: Record<string, unknown>;
  try {
    indexJson = JSON.parse(await reader.readText(indexName)) as Record<string, unknown>;
  } catch {
    if (!jsZipFallback) {
      const JSZip = (await import('jszip')).default;
      const loaded = await JSZip.loadAsync(buffer);
      jsZipFallback = loaded;
      const names = Object.keys(loaded.files).filter((n) => !loaded.files[n].dir);
      reader = {
        names,
        readText: async (n) => await loaded.file(n)!.async('string'),
      };
      indexJson = JSON.parse(await reader.readText(indexName)) as Record<string, unknown>;
    } else {
      throw new Error('File index.json di dalam kamus tidak valid.');
    }
  }

  const title =
    typeof indexJson.title === 'string' && indexJson.title.trim()
      ? indexJson.title.trim()
      : fileName.replace(/\.zip$/i, '');
  const revision =
    typeof indexJson.revision === 'string' || typeof indexJson.revision === 'number'
      ? String(indexJson.revision)
      : '1';
  const author = typeof indexJson.author === 'string' ? indexJson.author.trim() : '';
  const description =
    typeof indexJson.description === 'string' ? indexJson.description.trim() : '';
  const attribution =
    typeof indexJson.attribution === 'string' ? indexJson.attribution.trim() : '';
  const sourceLang =
    typeof indexJson.sourceLanguage === 'string'
      ? indexJson.sourceLanguage.trim().toLowerCase()
      : '';
  const isEnglishDict = sourceLang === 'en' || /\ben-idict\b/i.test(title);


  const allEntries = reader.names;
  const termBanks = allEntries
    .filter((name) => /(^|\/)term_bank_\d+\.json$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/term_bank_(\d+)\.json$/i)?.[1] ?? 0);
      const nb = Number(b.match(/term_bank_(\d+)\.json$/i)?.[1] ?? 0);
      return na - nb;
    });
  const metaBanks = allEntries
    .filter((name) => /(^|\/)term_meta_bank_\d+\.json$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/term_meta_bank_(\d+)\.json$/i)?.[1] ?? 0);
      const nb = Number(b.match(/term_meta_bank_(\d+)\.json$/i)?.[1] ?? 0);
      return na - nb;
    });

  if (termBanks.length === 0 && metaBanks.length === 0) {
    throw new Error(
      'Tidak ditemukan file term_bank_*.json atau term_meta_bank_*.json di dalam arsip kamus ini.'
    );
  }

  const existingDicts = await listInstalledDictionaries();
  const replacingDict = existingDicts.find(
    (d) => d.title.toLowerCase() === title.toLowerCase()
  );
  const dictId = `dict-${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28) || 'yomitan'}-${Date.now().toString(36)}`;
  const nextPriority = replacingDict ? replacingDict.priority : existingDicts.length;

  const db = await openDictDb();

  let termCount = 0;
  let metaCount = 0;
  let hasPitch = false;
  let hasFreq = false;
  let totalKeys = 0;
  const totalBanks = termBanks.length + metaBanks.length;
  let doneBanks = 0;
  const metaSeenKeys = new KeyBloomFilter();

  // Buffer entri per-bucket hash. Ditulis ke IndexedDB sebagai record besar
  // (ribuan record, bukan jutaan) sehingga import kamus 1 juta entri jauh lebih cepat.
  const pendingBuckets = new Map<number, Map<string, CompactTermEntry[]>>();
  let pendingEntryCount = 0;
  let flushSeq = 0;
  const flushTermBuckets = async (): Promise<void> => {
    if (pendingEntryCount === 0) return;
    const seq = flushSeq++;
    const rows: TermBucketV2Row[] = [];
    for (const [bucket, keyMap] of pendingBuckets) {
      const e: Array<[string, CompactTermEntry[]]> = [];
      for (const [k, list] of keyMap) {
        e.push([k, list.length > 24 ? list.slice(0, 24) : list]);
      }
      rows.push({ dictId, bucket, seq, s: JSON.stringify(e) });
    }
    pendingBuckets.clear();
    pendingEntryCount = 0;
    const ROW_CHUNK = 512;
    for (let i = 0; i < rows.length; i += ROW_CHUNK) {
      const chunk = rows.slice(i, i + ROW_CHUNK);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_TERMS_V2, 'readwrite', {
          durability: 'relaxed',
        });
        const store = tx.objectStore(STORE_TERMS_V2);
        for (const row of chunk) store.put(row);
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('Gagal menyimpan data kamus.'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('Gagal menyimpan data kamus.'));
      });
      await maybeYieldToUi(16);
    }
  };

  try {
    // Proses 1 bank per iterasi dengan C++ DecompressionStream + pemangkasan
    // display sederhana + Bloom filter 1 MB agar RAM tetap rendah & stabil
    // (mencegah browser kehabisan memori / auto-refresh menjelang 100%).
    for (const bankName of termBanks) {
      doneBanks += 1;
      const pct = 10 + Math.round((doneBanks / Math.max(1, totalBanks)) * 80);
      onProgress?.({
        phase: 'parsing',
        message: `Memproses ${bankName.split('/').pop()} (${doneBanks}/${totalBanks})...`,
        pct,
        entriesSoFar: termCount + metaCount,
      });

      const addTerm = (key: string, entry: CompactTermEntry) => {
        if (!key) return;
        const bucket = dictKeyBucket(key);
        let keyMap = pendingBuckets.get(bucket);
        if (!keyMap) {
          keyMap = new Map();
          pendingBuckets.set(bucket, keyMap);
        }
        let list = keyMap.get(key);
        if (!list) {
          list = [];
          keyMap.set(key, list);
          totalKeys += 1;
        }
        if (list.length < 24) {
          list.push(entry);
          pendingEntryCount += 1;
        }
      };

      const rawText = await reader!.readText(bankName);
      const rows = JSON.parse(rawText) as unknown[];
      if (Array.isArray(rows)) {
        for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
          const row = rows[rIdx];
          if (!Array.isArray(row) || row.length < 6) continue;
          const expression = String(row[0] ?? '').trim();
          if (!expression) continue;
          const reading = String(row[1] ?? '').trim();
          const rawTags = String(row[2] ?? '').trim();
          const rules = String(row[3] ?? '').trim();
          const score =
            typeof row[4] === 'number' && Number.isFinite(row[4]) ? row[4] : 0;
          const parsedDisplay = parseStructuredDisplay(row[5]);
          const glossary = parsedDisplay
            ? buildFlatGlossaryFromDisplay(parsedDisplay)
            : extractGlossaryLines(row[5]);
          if (glossary.length === 0 && !parsedDisplay) continue;

          const compacted = parsedDisplay
            ? compactDisplayForStorage(parsedDisplay, rawTags)
            : { tags: rawTags, display: undefined };

          const compact: CompactTermEntry = [
            expression,
            reading,
            compacted.tags,
            rules,
            score,
            glossary,
            compacted.display,
          ];
          const termKey = isEnglishDict ? expression.toLowerCase() : expression;
          addTerm(termKey, compact);
          if (reading && reading !== expression) {
            const readKey = isEnglishDict ? reading.toLowerCase() : reading;
            if (readKey !== termKey) addTerm(readKey, compact);
            const hira = isEnglishDict ? '' : katakanaToHiragana(reading);
            if (hira && hira !== reading && hira !== expression) {
              addTerm(hira, compact);
            }
          }
          termCount += 1;
        }
      }

      if (pendingEntryCount >= V2_FLUSH_ENTRIES) {
        await flushTermBuckets();
      }
      await yieldToUi(16);
    }
    await flushTermBuckets();

    for (const bankName of metaBanks) {
      doneBanks += 1;
      const pct = 10 + Math.round((doneBanks / Math.max(1, totalBanks)) * 80);
      onProgress?.({
        phase: 'parsing',
        message: `Memproses metadata ${bankName.split('/').pop()} (${doneBanks}/${totalBanks})...`,
        pct,
        entriesSoFar: termCount + metaCount,
      });

      const metaBuckets = new Map<string, CompactMetaEntry[]>();
      const addMeta = (key: string, entry: CompactMetaEntry) => {
        if (!key) return;
        let bucket = metaBuckets.get(key);
        if (!bucket) {
          bucket = [];
          metaBuckets.set(key, bucket);
        }
        if (bucket.length < 16) {
          bucket.push(entry);
        }
      };

      const rawText = await reader!.readText(bankName);
      const rows = JSON.parse(rawText) as unknown[];
      if (Array.isArray(rows)) {
        for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
          const row = rows[rIdx];
          if (!Array.isArray(row) || row.length < 3) continue;
          const expression = String(row[0] ?? '').trim();
          const mode = String(row[1] ?? '').trim();
          const rawData = row[2];
          if (!expression) continue;
          if (mode === 'pitch') {
            const reading =
              rawData && typeof rawData === 'object'
                ? String((rawData as { reading?: unknown }).reading ?? '').trim()
                : '';
            const positions = extractPitchPositions(rawData);
            if (positions.length > 0) {
              hasPitch = true;
              for (const pos of positions) {
                addMeta(expression, [reading, 'p', pos]);
              }
              metaCount += 1;
            }
          } else if (mode === 'freq') {
            let reading = '';
            let freqLabel: string | null = null;
            if (rawData && typeof rawData === 'object' && 'reading' in rawData) {
              reading = String((rawData as { reading?: unknown }).reading ?? '').trim();
              freqLabel = parseFreqDisplay(
                (rawData as { frequency?: unknown }).frequency
              );
            } else {
              freqLabel = parseFreqDisplay(rawData);
            }
            if (freqLabel) {
              hasFreq = true;
              addMeta(expression, [reading, 'f', freqLabel]);
              metaCount += 1;
            }
          }
        }
      }

      const entries = Array.from(metaBuckets.entries());
      totalKeys += entries.length;
      metaBuckets.clear();
      await mergeBucketsIntoStore(db, STORE_META, dictId, entries, 16, metaSeenKeys);
      entries.length = 0;
      await yieldToUi(16);
    }

    // Drop zip buffer references before final metadata write & old dict cleanup.
    reader = null;
    jsZipFallback = null;
  } catch (err) {
    // Bersihkan data setengah jadi supaya tidak menumpuk di IndexedDB.
    try {
      await deleteStoreEntriesByDict(db, STORE_TERMS, dictId);
      await deleteStoreEntriesByDict(db, STORE_TERMS_V2, dictId);
      await deleteStoreEntriesByDict(db, STORE_META, dictId);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }

  if (totalKeys === 0) {
    throw new Error('Tidak ada entri kamus yang bisa dibaca dari file ini.');
  }

  const kind: InstalledDictionary['kind'] =
    termCount > 0 && metaCount > 0
      ? 'mixed'
      : termCount > 0
        ? 'term'
        : hasPitch && !hasFreq
          ? 'pitch'
          : hasPitch && hasFreq
            ? 'mixed'
            : 'freq';

  const record: InstalledDictionary = {
    id: dictId,
    title,
    revision,
    author,
    description,
    attribution,
    termCount,
    metaCount,
    keyCount: totalKeys,
    sizeBytes,
    enabled: true,
    priority: nextPriority,
    kind,
    supportsStructured: termCount > 0,
    ...(sourceLang ? { sourceLang } : {}),
    storageVersion: 2,
    importedAt: Date.now(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DICTS, 'readwrite');
    tx.objectStore(STORE_DICTS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan info kamus.'));
  });

  if (replacingDict && replacingDict.id !== dictId) {
    await deleteStoreEntriesByDict(db, STORE_TERMS, replacingDict.id);
    await deleteStoreEntriesByDict(db, STORE_TERMS_V2, replacingDict.id);
    await deleteStoreEntriesByDict(db, STORE_META, replacingDict.id);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DICTS, 'readwrite');
      tx.objectStore(STORE_DICTS).delete(replacingDict.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal membersihkan kamus lama.'));
    });
  }

  onProgress?.({
    phase: 'done',
    message:
      termCount > 0
        ? `Selesai! ${termCount.toLocaleString('id-ID')} kata berhasil dimuat.`
        : `Selesai! ${metaCount.toLocaleString('id-ID')} metadata (pitch/freq) berhasil dimuat.`,
    pct: 100,
    entriesSoFar: termCount + metaCount,
  });

  emitDictUpdated();
  return record;
}

// === KAMUS BAWAAN (otomatis terpasang sekali di browser pengguna) ===

export interface BuiltinDictionarySpec {
  id: string;
  title: string;
  fileName: string;
  url: string;
  /** Jika ditentukan, versi lama dengan revisi berbeda akan diganti otomatis. */
  revision?: string;
  /** Judul versi lama agar kamus lama ikut diganti (bukan diduplikasi). */
  legacyTitles?: string[];
  /** Bahasa sumber utama kamus bawaan. */
  lang: 'ja' | 'en';
}

const BUILTIN_SEEDED_KEY = 'philia_builtin_dicts_seeded_v1';

const DICT_BASE_URL = import.meta.env.BASE_URL || '/';

export const BUILTIN_DICTIONARIES: BuiltinDictionarySpec[] = [
  {
    id: 'jitendex-jp-id',
    title: 'Jitendex JP-ID',
    fileName: 'jitendex-jp-id.zip',
    url: `${DICT_BASE_URL}dicts/jitendex-jp-id.zip`,
    revision: '2026.12.21.0',
    lang: 'ja',
  },
  {
    id: 'jlpt',
    title: 'JLPT',
    fileName: 'jlpt.zip',
    url: `${DICT_BASE_URL}dicts/jlpt.zip`,
    lang: 'ja',
  },
  {
    id: 'en-idict-wty-plus',
    title: 'EN-IDict WTY+ [2026-12-25]',
    fileName: 'en-idict-wty-plus.zip',
    url: `${DICT_BASE_URL}dicts/en-idict-wty-plus.zip`,
    revision: '2026.12.25.1',
    legacyTitles: ['EN-IDict WTY+ [2026-12-24]'],
    lang: 'en',
  },
  {
    id: 'bees-ultimate-grammar',
    title: "Bee's Ultimate Grammar Dictionary",
    fileName: 'bees-ultimate-grammar-dictionary.zip',
    url: `${DICT_BASE_URL}dicts/bees-ultimate-grammar-dictionary.zip`,
    revision: '2026.12.25',
    lang: 'ja',
  },
  {
    id: 'bees-ultimate-grammar-en',
    title: "Bee's Ultimate Grammar Dictionary (English)",
    fileName: 'bees-ultimate-grammar-dictionary-en.zip',
    url: `${DICT_BASE_URL}dicts/bees-ultimate-grammar-dictionary-en.zip`,
    revision: '2026.12.25',
    lang: 'en',
  },
];

/** Kamus bawaan yang dulu ikut terpasang otomatis lalu dihentikan. */
const RETIRED_BUILTIN_DICT_IDS = ['tmw-v2'];
const RETIRED_BUILTIN_DICT_TITLES = ['tmw v2'];
const RETIRED_CLEANUP_DONE_KEY = 'philia_retired_dict_cleanup_v1';

/**
 * Bersihkan kamus lama yang sudah tidak dipakai (TMW v2) di browser ini —
 * baik yang terpasang lewat seeding bawaan maupun hasil upload manual dulu.
 * Dijalankan sekali per browser.
 */
export async function cleanupRetiredBuiltinDictionaries(): Promise<void> {
  try {
    let done = false;
    try {
      done = localStorage.getItem(RETIRED_CLEANUP_DONE_KEY) === '1';
    } catch {
      done = false;
    }
    if (done) return;
    const installed = await listInstalledDictionaries();
    for (const d of installed) {
      const title = d.title.trim().toLowerCase();
      if (
        RETIRED_BUILTIN_DICT_TITLES.includes(title) ||
        title.startsWith('tmw v2')
      ) {
        await deleteInstalledDictionary(d.id);
      }
    }
    const seeded = loadSeededBuiltinIds();
    const next = seeded.filter(
      (id) => !RETIRED_BUILTIN_DICT_IDS.includes(id)
    );
    try {
      localStorage.setItem(BUILTIN_SEEDED_KEY, JSON.stringify(next));
      localStorage.setItem(RETIRED_CLEANUP_DONE_KEY, '1');
    } catch {
      // ignore
    }
  } catch {
    // ignore cleanup failure
  }
}

function loadSeededBuiltinIds(): string[] {
  try {
    const raw = localStorage.getItem(BUILTIN_SEEDED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

function markBuiltinSeeded(id: string): void {
  const ids = loadSeededBuiltinIds();
  if (ids.includes(id)) return;
  ids.push(id);
  try {
    localStorage.setItem(BUILTIN_SEEDED_KEY, JSON.stringify(ids));
  } catch {
    // abaikan kalau localStorage penuh / diblokir
  }
}

export async function getPendingBuiltinDictionaries(opts?: {
  lang?: 'ja' | 'en';
}): Promise<BuiltinDictionarySpec[]> {
  const installed = await listInstalledDictionaries();
  const seeded = new Set(loadSeededBuiltinIds());
  const byTitle = new Map(
    installed.map((d) => [d.title.trim().toLowerCase(), d])
  );
  return BUILTIN_DICTIONARIES.filter((spec) => {
    if (opts?.lang && spec.lang !== opts.lang) return false;
    const existing = byTitle.get(spec.title.trim().toLowerCase());
    if (existing) {
      if (spec.revision && existing.revision !== spec.revision) {
        return true;
      }
      return false;
    }
    if (spec.revision) return true;
    return !seeded.has(spec.id);
  });
}

const BUILTIN_DECLINED_KEY = 'philia_builtin_dicts_declined_v1';
const BUILTIN_DECLINED_UPDATED_AT_KEY =
  'philia_builtin_dicts_declined_updated_at_v1';

function getLocalBuiltinDeclinedUpdatedAt(): number {
  try {
    const raw = localStorage.getItem(BUILTIN_DECLINED_UPDATED_AT_KEY);
    const num = Number(raw || '0');
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function isBuiltinInstallDeclined(): boolean {
  try {
    return localStorage.getItem(BUILTIN_DECLINED_KEY) === '1';
  } catch {
    return false;
  }
}

let builtinOptinPushTimer: number | null = null;

function scheduleBuiltinOptinCloudPush(
  declined: boolean,
  updatedAt: number
): void {
  if (!isSupabaseConfigured || typeof window === 'undefined') return;
  if (builtinOptinPushTimer !== null) {
    window.clearTimeout(builtinOptinPushTimer);
  }
  builtinOptinPushTimer = window.setTimeout(() => {
    builtinOptinPushTimer = null;
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session?.user) return;
        await supabase.auth.updateUser({
          data: {
            app_dict_builtin_optin_v1: { updatedAt, declined },
          },
        });
      } catch {
        // ignore cloud sync failure
      }
    })();
  }, 600);
}

export function setBuiltinInstallDeclined(
  declined: boolean,
  opts?: { fromCloud?: boolean; updatedAt?: number }
): void {
  const ts =
    typeof opts?.updatedAt === 'number' && Number.isFinite(opts.updatedAt)
      ? opts.updatedAt
      : Date.now();
  try {
    if (declined) localStorage.setItem(BUILTIN_DECLINED_KEY, '1');
    else localStorage.removeItem(BUILTIN_DECLINED_KEY);
    localStorage.setItem(BUILTIN_DECLINED_UPDATED_AT_KEY, String(ts));
  } catch {
    // ignore
  }
  if (!opts?.fromCloud) {
    scheduleBuiltinOptinCloudPush(declined, ts);
  }
}

export function pullBuiltinOptinFromUserMeta(
  authMeta?: Record<string, unknown> | null
): boolean {
  const raw = authMeta?.app_dict_builtin_optin_v1;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const cloud = raw as { updatedAt?: unknown; declined?: unknown };
  const cloudUpdatedAt = Number(cloud.updatedAt);
  if (!Number.isFinite(cloudUpdatedAt) || cloudUpdatedAt <= 0) return false;
  if (cloudUpdatedAt <= getLocalBuiltinDeclinedUpdatedAt()) return false;
  setBuiltinInstallDeclined(cloud.declined === true, {
    fromCloud: true,
    updatedAt: cloudUpdatedAt,
  });
  return true;
}

const BUILTIN_ATTEMPT_KEY = 'philia_builtin_dicts_last_attempt_v1';
const BUILTIN_RETRY_COOLDOWN_MS = 30 * 60 * 1000;

function getLastBuiltinAttemptAt(): number {
  try {
    const raw = localStorage.getItem(BUILTIN_ATTEMPT_KEY);
    const num = Number(raw || '0');
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

function setLastBuiltinAttemptAt(ts: number): void {
  try {
    if (ts > 0) localStorage.setItem(BUILTIN_ATTEMPT_KEY, String(ts));
    else localStorage.removeItem(BUILTIN_ATTEMPT_KEY);
  } catch {
    // ignore
  }
}

function isBuiltinCooldownActive(): boolean {
  const last = getLastBuiltinAttemptAt();
  return last > 0 && Date.now() - last < BUILTIN_RETRY_COOLDOWN_MS;
}

export async function hasPendingBuiltinDictionaries(opts?: {
  force?: boolean;
  lang?: 'ja' | 'en';
}): Promise<boolean> {
  if (!opts?.force && isBuiltinCooldownActive()) return false;
  const pending = await getPendingBuiltinDictionaries({ lang: opts?.lang });
  return pending.length > 0;
}

let builtinEnsurePromise: Promise<InstalledDictionary[]> | null = null;

export function ensureBuiltinDictionaries(
  onProgress?: (progress: DictImportProgress) => void,
  opts?: { force?: boolean; lang?: 'ja' | 'en' }
): Promise<InstalledDictionary[]> {
  if (builtinEnsurePromise) return builtinEnsurePromise;
  builtinEnsurePromise = (async () => {
    if (!opts?.force && isBuiltinCooldownActive()) return [];
    const installed = await listInstalledDictionaries();
    const findInstalledForSpec = (spec: BuiltinDictionarySpec) => {
      const names = new Set<string>([spec.title.trim().toLowerCase()]);
      for (const legacy of spec.legacyTitles ?? []) {
        names.add(legacy.trim().toLowerCase());
      }
      return installed.find((d) => names.has(d.title.trim().toLowerCase()));
    };
    const seeded = new Set(loadSeededBuiltinIds());
    const pending: BuiltinDictionarySpec[] = [];
    for (const spec of BUILTIN_DICTIONARIES) {
      if (opts?.lang && spec.lang !== opts.lang) continue;
      const existing = findInstalledForSpec(spec);
      if (existing) {
        if (spec.revision && existing.revision !== spec.revision) {
          pending.push(spec);
          continue;
        }
        // Sudah ada dengan revisi terbaru — anggap beres.
        markBuiltinSeeded(spec.id);
        continue;
      }
      if (seeded.has(spec.id) && !spec.revision) continue;
      pending.push(spec);
    }
    if (pending.length === 0) return [];

    // Tandai percobaan dimulai. Kalau tab mati / kehabisan memori di tengah
    // jalan, pembukaan berikutnya tidak langsung mengulang download terus-menerus.
    setLastBuiltinAttemptAt(Date.now());
    try {
      const results: InstalledDictionary[] = [];
      for (const spec of pending) {
        onProgress?.({
          phase: 'reading',
          message: `Mengunduh kamus bawaan ${spec.title}...`,
          pct: 1,
          entriesSoFar: 0,
        });
        const res = await fetch(spec.url);
        if (!res.ok) {
          throw new Error(
            `Gagal mengunduh kamus bawaan ${spec.title} (HTTP ${res.status}).`
          );
        }
        const total = Number(res.headers.get('content-length')) || 0;
        let buffer: ArrayBuffer;
        if (res.body && total > 0) {
          const reader = res.body.getReader();
          const chunks: Uint8Array[] = [];
          let received = 0;
          let lastStep = -1;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              received += value.length;
              const step = Math.floor((received / total) * 20);
              if (step !== lastStep) {
                lastStep = step;
                onProgress?.({
                  phase: 'reading',
                  message: `Mengunduh ${spec.title} (${(received / 1048576).toFixed(
                    1
                  )} / ${(total / 1048576).toFixed(1)} MB)...`,
                  pct: Math.min(30, Math.round((received / total) * 30)),
                  entriesSoFar: 0,
                });
              }
            }
          }
          const merged = new Uint8Array(received);
          let offset = 0;
          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.length;
          }
          buffer = merged.buffer;
        } else {
          buffer = await res.arrayBuffer();
        }

        const existingToReplace = findInstalledForSpec(spec);
        if (
          existingToReplace &&
          spec.revision &&
          existingToReplace.revision !== spec.revision
        ) {
          await deleteInstalledDictionary(existingToReplace.id);
        }
        const record = await importYomitanDictionaryBuffer(
          buffer,
          spec.fileName,
          buffer.byteLength,
          (p) => {
            onProgress?.({
              ...p,
              pct: 30 + Math.round(p.pct * 0.7),
              message: `${spec.title}: ${p.message}`,
            });
          }
        );
        results.push(record);
        markBuiltinSeeded(spec.id);
      }
      setLastBuiltinAttemptAt(0);
      return results;
    } catch (err) {
      setLastBuiltinAttemptAt(Date.now());
      throw err;
    }
  })().finally(() => {
    builtinEnsurePromise = null;
  });
  return builtinEnsurePromise;
}

// === JAPANESE DEINFLECTOR (multi-step, Hachidori / Yomitan-style) ===

interface DeinflectCandidate {
  term: string;
  note?: string;
}

const SIMPLE_DEINFLECT_RULES: Array<[suffix: string, add: string, note: string]> = [
  // Polite & continuous compound
  ['ませんでした', 'る', 'lampau negatif sopan'],
  ['ませんでした', 'う', 'lampau negatif sopan'],
  ['ませんでした', 'く', 'lampau negatif sopan'],
  ['ませんでした', 'ぐ', 'lampau negatif sopan'],
  ['ませんでした', 'す', 'lampau negatif sopan'],
  ['ませんでした', 'つ', 'lampau negatif sopan'],
  ['ませんでした', 'ぬ', 'lampau negatif sopan'],
  ['ませんでした', 'ぶ', 'lampau negatif sopan'],
  ['ませんでした', 'む', 'lampau negatif sopan'],
  ['していました', 'する', '～ていた sopan'],
  ['しています', 'する', '～ている sopan'],
  ['していた', 'する', '～ていた'],
  ['している', 'する', '～ている'],
  ['してる', 'する', '～てる'],
  ['してた', 'する', '～てた'],
  ['しました', 'する', 'lampau sopan'],
  ['しません', 'する', 'negatif sopan'],
  ['しない', 'する', 'negatif'],
  ['しなかった', 'する', 'lampau negatif'],
  ['したい', 'する', 'keinginan ～たい'],
  ['したかった', 'する', 'lampau ～たい'],
  ['して', 'する', 'bentuk ～て'],
  ['した', 'する', 'bentuk lampau'],
  ['します', 'する', 'bentuk sopan'],
  ['される', 'する', 'pasif'],
  ['された', 'する', 'pasif lampau'],
  ['させる', 'する', 'kausatif'],
  ['させた', 'する', 'kausatif lampau'],
  ['できない', 'できる', 'negatif'],
  ['できた', 'できる', 'lampau'],
  ['できます', 'できる', 'sopan'],
  // Te-iru / te-shimau / chau / etc.
  ['ていました', 'て', '～ていた sopan'],
  ['ています', 'て', '～ている sopan'],
  ['ていた', 'て', '～ていた'],
  ['ている', 'て', '～ている'],
  ['てる', 'て', '～てる'],
  ['てた', 'て', '～てた'],
  ['てしまう', 'て', '～てしまう'],
  ['てしまった', 'て', '～てしまった'],
  ['ちゃった', 'て', '～ちゃった'],
  ['ちゃう', 'て', '～ちゃう'],
  ['でいました', 'で', '～でいた sopan'],
  ['でいます', 'で', '～でいる sopan'],
  ['でいた', 'で', '～でいた'],
  ['でいる', 'で', '～でいる'],
  ['でる', 'で', '～でる'],
  ['でた', 'で', '～でた'],
  ['じゃった', 'で', '～じゃった'],
  ['じゃう', 'で', '～じゃう'],
  ['ておく', 'て', '～ておく'],
  ['ておいた', 'て', '～ておいた'],
  ['てある', 'て', '～てある'],
  ['てみる', 'て', '～てみる'],
  ['てみた', 'て', '～てみた'],
  ['てくる', 'て', '～てくる'],
  ['てきた', 'て', '～てきた'],
  ['ていく', 'て', '～ていく'],
  ['ていった', 'て', '～ていった'],
  ['てくれ', 'て', '～てくれ'],
  ['てくれる', 'て', '～てくれる'],
  ['てくれた', 'て', '～てくれた'],
  ['てもらう', 'て', '～てもらう'],
  ['てほしい', 'て', '～てほしい'],
  ['ながら', 'る', 'sambil ～ながら'],
  ['ながら', 'い', 'sambil ～ながら'],
  // Ichidan / Godan past, te, neg, masu, potential, passive, causative
  ['ました', 'る', 'lampau sopan'],
  ['ました', 'う', 'lampau sopan'],
  ['ました', 'く', 'lampau sopan'],
  ['ました', 'ぐ', 'lampau sopan'],
  ['ました', 'す', 'lampau sopan'],
  ['ました', 'つ', 'lampau sopan'],
  ['ました', 'ぬ', 'lampau sopan'],
  ['ました', 'ぶ', 'lampau sopan'],
  ['ました', 'む', 'lampau sopan'],
  ['ません', 'る', 'negatif sopan'],
  ['ます', 'る', 'bentuk sopan'],
  ['ます', 'い', 'bentuk sopan'],
  ['かった', 'い', 'lampau adj-い'],
  ['くなかった', 'い', 'negatif lampau adj-い'],
  ['くない', 'い', 'negatif adj-い'],
  ['くて', 'い', 'bentuk ～て adj-い'],
  ['ければ', 'い', 'kondisional adj-い'],
  ['すぎる', 'い', 'terlalu ～すぎる'],
  ['すぎた', 'い', 'terlalu ～すぎた'],
  ['く', 'い', 'adverbia adj-い'],
  ['さ', 'い', 'nomina ～さ'],
  ['なかった', 'る', 'lampau negatif'],
  ['なかった', 'う', 'lampau negatif'],
  ['なかった', 'く', 'lampau negatif'],
  ['なかった', 'ぐ', 'lampau negatif'],
  ['なかった', 'す', 'lampau negatif'],
  ['なかった', 'つ', 'lampau negatif'],
  ['なかった', 'ぶ', 'lampau negatif'],
  ['なかった', 'む', 'lampau negatif'],
  ['ない', 'る', 'bentuk negatif'],
  ['ない', 'う', 'bentuk negatif'],
  ['ず', 'る', 'negatif ～ず'],
  ['ぬ', 'る', 'negatif ～ぬ'],
  ['たくなかった', 'る', 'negatif lampau ～たい'],
  ['たくない', 'る', 'negatif ～たい'],
  ['たかった', 'る', 'lampau ～たい'],
  ['たい', 'る', 'keinginan ～たい'],
  ['たい', 'う', 'keinginan ～たい'],
  ['たい', 'く', 'keinginan ～たい'],
  ['たい', 'ぐ', 'keinginan ～たい'],
  ['たい', 'す', 'keinginan ～たい'],
  ['たい', 'つ', 'keinginan ～たい'],
  ['たい', 'ぶ', 'keinginan ～たい'],
  ['たい', 'む', 'keinginan ～たい'],
  ['られる', 'る', 'pasif/potensial'],
  ['られた', 'る', 'pasif/potensial'],
  ['られない', 'る', 'pasif/potensial neg'],
  ['させる', 'る', 'kausatif'],
  ['させた', 'る', 'kausatif'],
  ['れる', 'る', 'pasif'],
  ['れた', 'る', 'pasif lampau'],
  ['れた', 'う', 'pasif lampau'],
  ['れた', 'く', 'pasif lampau'],
  ['れた', 'ぐ', 'pasif lampau'],
  ['れた', 'す', 'pasif lampau'],
  ['れた', 'つ', 'pasif lampau'],
  ['れた', 'ぶ', 'pasif lampau'],
  ['れた', 'む', 'pasif lampau'],
  ['せた', 'る', 'kausatif lampau'],
  ['せる', 'る', 'kausatif'],
  ['った', 'う', 'bentuk lampau'],
  ['った', 'つ', 'bentuk lampau'],
  ['った', 'る', 'bentuk lampau'],
  ['って', 'う', 'bentuk ～て'],
  ['って', 'つ', 'bentuk ～て'],
  ['って', 'る', 'bentuk ～て'],
  ['いた', 'く', 'bentuk lampau'],
  ['いて', 'く', 'bentuk ～て'],
  ['いだ', 'ぐ', 'bentuk lampau'],
  ['いで', 'ぐ', 'bentuk ～て'],
  ['んだ', 'む', 'bentuk lampau'],
  ['んだ', 'ぶ', 'bentuk lampau'],
  ['んだ', 'ぬ', 'bentuk lampau'],
  ['んで', 'む', 'bentuk ～て'],
  ['んで', 'ぶ', 'bentuk ～て'],
  ['んで', 'ぬ', 'bentuk ～て'],
  ['した', 'す', 'bentuk lampau'],
  ['して', 'す', 'bentuk ～て'],
  ['た', 'る', 'bentuk lampau'],
  ['て', 'る', 'bentuk ～て'],
  ['った', 'いく', 'lampau 行く'],
  ['って', 'いく', '～て 行く'],
  ['きた', 'くる', 'lampau 来る'],
  ['きて', 'くる', '～て 来る'],
  ['来た', '来る', 'lampau'],
  ['来て', '来る', '～て'],
  ['来ない', '来る', 'negatif'],
  ['来ます', '来る', 'sopan'],
  ['行っ', '行く', 'stem'],
  ['たら', 'る', 'kondisional ～たら'],
  ['たら', 'た', 'kondisional ～たら'],
  ['だら', 'だ', 'kondisional ～だら'],
  ['えば', 'う', 'kondisional ～ば'],
  ['けば', 'く', 'kondisional ～ば'],
  ['げば', 'ぐ', 'kondisional ～ば'],
  ['せば', 'す', 'kondisional ～ば'],
  ['てば', 'つ', 'kondisional ～ば'],
  ['ねば', 'ぬ', 'kondisional ～ば'],
  ['べば', 'ぶ', 'kondisional ～ば'],
  ['めば', 'む', 'kondisional ～ば'],
  ['れば', 'る', 'kondisional ～ば'],
  ['おう', 'う', 'ajakan ～おう'],
  ['こう', 'く', 'ajakan ～おう'],
  ['ごう', 'ぐ', 'ajakan ～おう'],
  ['そう', 'す', 'ajakan ～おう'],
  ['とう', 'つ', 'ajakan ～おう'],
  ['のう', 'ぬ', 'ajakan ～おう'],
  ['ぼう', 'ぶ', 'ajakan ～おう'],
  ['もう', 'む', 'ajakan ～おう'],
  ['よう', 'る', 'ajakan ～よう'],
  ['ろう', 'る', 'ajakan ～ろう'],
  ['える', 'う', 'potensial'],
  ['ける', 'く', 'potensial'],
  ['げる', 'ぐ', 'potensial'],
  ['せる', 'す', 'potensial'],
  ['てる', 'つ', 'potensial'],
  ['ねる', 'ぬ', 'potensial'],
  ['べる', 'ぶ', 'potensial'],
  ['める', 'む', 'potensial'],
  ['れる', 'る', 'potensial'],
  ['かない', 'く', 'negatif'],
  ['がない', 'ぐ', 'negatif'],
  ['さない', 'す', 'negatif'],
  ['たない', 'つ', 'negatif'],
  ['なない', 'ぬ', 'negatif'],
  ['ばない', 'ぶ', 'negatif'],
  ['まない', 'む', 'negatif'],
  ['らない', 'る', 'negatif'],
  ['わない', 'う', 'negatif'],
  ['き', 'く', 'stem'],
  ['ぎ', 'ぐ', 'stem'],
  ['し', 'す', 'stem'],
  ['ち', 'つ', 'stem'],
  ['び', 'ぶ', 'stem'],
  ['み', 'む', 'stem'],
  ['り', 'る', 'stem'],
  ['い', 'う', 'stem'],
];

const GODAN_NEGATIVE_MAP: Array<[string, string]> = [
  ['わか', 'う'],
  ['か', 'く'],
  ['が', 'ぐ'],
  ['さ', 'す'],
  ['た', 'つ'],
  ['な', 'ぬ'],
  ['ば', 'ぶ'],
  ['ま', 'む'],
  ['ら', 'る'],
  ['わ', 'う'],
];

function generateDeinflections(surface: string): DeinflectCandidate[] {
  const seen = new Map<string, DeinflectCandidate>();
  const add = (term: string, note?: string) => {
    if (!term || seen.has(term)) return;
    seen.set(term, { term, note });
  };

  add(surface);
  const hira = katakanaToHiragana(surface);
  if (hira && hira !== surface) add(hira);

  // One-step & two-step expansion (handles e.g. 食べていなかった -> 食べて -> 食べる)
  const queue: Array<{ term: string; depth: number; note?: string }> = [
    { term: surface, depth: 0 },
  ];
  while (queue.length > 0 && seen.size < 42) {
    const cur = queue.shift()!;
    if (cur.depth >= 2) continue;
    for (const [suffix, rep, note] of SIMPLE_DEINFLECT_RULES) {
      if (
        cur.term.length > suffix.length &&
        cur.term.endsWith(suffix)
      ) {
        const nextTerm = cur.term.slice(0, -suffix.length) + rep;
        if (!seen.has(nextTerm)) {
          const finalNote = cur.note ? `${cur.note}` : note;
          add(nextTerm, finalNote);
          queue.push({ term: nextTerm, depth: cur.depth + 1, note: finalNote });
        }
      }
    }
    // Special godan passive/causative/negative stems: e.g. 殺される -> 殺す, 食べさせ -> 食べる
    if (cur.term.endsWith('れる') && cur.term.length > 2) {
      const stem = cur.term.slice(0, -2);
      for (const [aEnding, dictEnding] of GODAN_NEGATIVE_MAP) {
        if (stem.endsWith(aEnding) && stem.length > aEnding.length) {
          add(stem.slice(0, -aEnding.length) + dictEnding, cur.note || 'bentuk pasif');
        }
      }
    }
    if (cur.term.endsWith('ない') && cur.term.length > 2) {
      const stem = cur.term.slice(0, -2);
      for (const [aEnding, dictEnding] of GODAN_NEGATIVE_MAP) {
        if (stem.endsWith(aEnding) && stem.length >= aEnding.length) {
          add(stem.slice(0, -aEnding.length) + dictEnding, cur.note || 'bentuk negatif');
        }
      }
    }
    if (cur.term.endsWith('ます') && cur.term.length > 2) {
      const stem = cur.term.slice(0, -2);
      const masuMap: Array<[string, string]> = [
        ['い', 'う'],
        ['き', 'く'],
        ['ぎ', 'ぐ'],
        ['し', 'す'],
        ['ち', 'つ'],
        ['に', 'ぬ'],
        ['び', 'ぶ'],
        ['み', 'む'],
        ['り', 'る'],
      ];
      for (const [iEnding, dictEnding] of masuMap) {
        if (stem.endsWith(iEnding)) {
          add(stem.slice(0, -iEnding.length) + dictEnding, cur.note || 'bentuk sopan');
        }
      }
    }
  }

  return Array.from(seen.values());
}

const STOP_CHAR_RE = /[\s、。．，！？「」『』（）()［］[\]{}〈〉《》・･…―—ｰ\-～〜:;"'`.,!?]/;
const JP_CHAR_RE = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF\u3400-\u4DBF々ヶー]/;

function generateEnglishDeinflections(surface: string): DeinflectCandidate[] {
  const seen = new Map<string, DeinflectCandidate>();
  const add = (term: string, note?: string) => {
    const k = term.trim().toLowerCase();
    if (!k || seen.has(k)) return;
    seen.set(k, { term: k, note });
  };

  const lower = surface.toLowerCase();
  add(lower);

  const base =
    lower.endsWith("'s") || lower.endsWith('’s')
      ? lower.slice(0, -2)
      : lower;
  if (base !== lower && base.length >= 2) {
    add(base, 'kepemilikan / singkatan');
  }

  const stem = base;
  if (stem.length > 3 && stem.endsWith('ies')) {
    add(`${stem.slice(0, -3)}y`, 'bentuk dasar');
  }
  if (stem.length > 3 && stem.endsWith('ves')) {
    add(`${stem.slice(0, -3)}f`, 'jamak');
    add(`${stem.slice(0, -3)}fe`, 'jamak');
  }
  if (stem.length > 3 && stem.endsWith('es')) {
    add(stem.slice(0, -2), 'bentuk dasar');
    add(stem.slice(0, -1), 'bentuk dasar');
  }
  if (stem.length > 2 && stem.endsWith('s') && !stem.endsWith('ss')) {
    add(stem.slice(0, -1), 'jamak / orang ke-3');
  }
  if (stem.length > 4 && stem.endsWith('ied')) {
    add(`${stem.slice(0, -3)}y`, 'lampau');
  }
  if (stem.length > 3 && stem.endsWith('ed')) {
    const noEd = stem.slice(0, -2);
    add(noEd, 'lampau');
    add(`${noEd}e`, 'lampau');
    if (
      noEd.length >= 3 &&
      noEd[noEd.length - 1] === noEd[noEd.length - 2] &&
      /[bcdfghjklmnpqrstvwxz]/.test(noEd[noEd.length - 1])
    ) {
      add(noEd.slice(0, -1), 'lampau');
    }
  }
  if (stem.length > 4 && stem.endsWith('ying')) {
    add(`${stem.slice(0, -4)}ie`, 'bentuk -ing');
  }
  if (stem.length > 4 && stem.endsWith('ing')) {
    const noIng = stem.slice(0, -3);
    add(noIng, 'bentuk -ing');
    add(`${noIng}e`, 'bentuk -ing');
    if (
      noIng.length >= 3 &&
      noIng[noIng.length - 1] === noIng[noIng.length - 2] &&
      /[bcdfghjklmnpqrstvwxz]/.test(noIng[noIng.length - 1])
    ) {
      add(noIng.slice(0, -1), 'bentuk -ing');
    }
  }
  if (stem.length > 4 && stem.endsWith('ier')) {
    add(`${stem.slice(0, -3)}y`, 'komparatif');
  }
  if (stem.length > 5 && stem.endsWith('iest')) {
    add(`${stem.slice(0, -4)}y`, 'superlatif');
  }
  if (stem.length > 3 && stem.endsWith('er')) {
    const noEr = stem.slice(0, -2);
    add(noEr, 'komparatif');
    add(`${noEr}e`, 'komparatif');
    if (
      noEr.length >= 3 &&
      noEr[noEr.length - 1] === noEr[noEr.length - 2] &&
      /[bcdfghjklmnpqrstvwxz]/.test(noEr[noEr.length - 1])
    ) {
      add(noEr.slice(0, -1), 'komparatif');
    }
  }
  if (stem.length > 4 && stem.endsWith('est')) {
    const noEst = stem.slice(0, -3);
    add(noEst, 'superlatif');
    add(`${noEst}e`, 'superlatif');
  }
  if (stem.length > 4 && stem.endsWith('ily')) {
    add(`${stem.slice(0, -3)}y`, 'adverbia');
  }
  if (stem.length > 4 && stem.endsWith('ly')) {
    add(stem.slice(0, -2), 'adverbia');
  }
  return Array.from(seen.values());
}

function isEnglishDictionaryRecord(d: InstalledDictionary): boolean {
  return (
    d.sourceLang === 'en' || /\ben-idict\b/i.test(d.title)
  );
}

function trimQueryChunk(raw: string): string {
  const clean = raw.replace(/\r?\n/g, '').trimStart();
  if (!JP_CHAR_RE.test(clean.slice(0, 16))) {
    return clean
      .trim()
      .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9'’-]+$/g, '')
      .slice(0, 48);
  }
  let out = '';
  for (let i = 0; i < Math.min(16, clean.length); i += 1) {
    const ch = clean[i];
    if (i > 0 && STOP_CHAR_RE.test(ch)) break;
    out += ch;
  }
  return out;
}

async function getBucketsByKeysBatch<T>(
  db: IDBDatabase,
  storeName: string,
  keys: string[]
): Promise<Array<{ key: string; rows: T[] }>> {
  if (keys.length === 0) return [];
  return await new Promise<Array<{ key: string; rows: T[] }>>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const idx = tx.objectStore(storeName).index('by_k');
      const results: Array<{ key: string; rows: T[] }> = keys.map((key) => ({
        key,
        rows: [],
      }));
      let remaining = keys.length;
      const done = () => {
        remaining -= 1;
        if (remaining === 0) resolve(results);
      };
      keys.forEach((key, i) => {
        const req = idx.getAll(IDBKeyRange.only(key));
        req.onsuccess = () => {
          results[i].rows = (req.result as T[]) ?? [];
          done();
        };
        req.onerror = done;
      });
      tx.onerror = () => resolve(results);
      tx.onabort = () => resolve(results);
    } catch {
      resolve(keys.map((key) => ({ key, rows: [] })));
    }
  });
}

async function getV2BucketsByKeysBatch(
  db: IDBDatabase,
  dictIds: string[],
  keys: string[]
): Promise<Array<{ key: string; rows: TermBucketRow[] }>> {
  const results = keys.map((key) => ({ key, rows: [] as TermBucketRow[] }));
  if (keys.length === 0 || dictIds.length === 0) return results;

  const keySet = new Set(keys);
  const keyToIdx = new Map(keys.map((key, idx) => [key, idx]));
  const buckets = Array.from(new Set(keys.map((key) => dictKeyBucket(key))));
  const perKey = new Map<string, Map<string, CompactTermEntry[]>>();

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_TERMS_V2, 'readonly');
      const store = tx.objectStore(STORE_TERMS_V2);
      let remaining = dictIds.length * buckets.length;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const tick = () => {
        remaining -= 1;
        if (remaining <= 0) finish();
      };
      for (const dictId of dictIds) {
        for (const bucket of buckets) {
          const req = store.getAll(
            IDBKeyRange.bound(
              [dictId, bucket, 0],
              [dictId, bucket, Number.MAX_SAFE_INTEGER]
            )
          );
          req.onsuccess = () => {
            const rows = (req.result as TermBucketV2Row[] | undefined) ?? [];
            for (const row of rows) {
              if (typeof row.s !== 'string') continue;
              let parsed: Array<[string, CompactTermEntry[]]>;
              try {
                parsed = JSON.parse(row.s) as Array<[string, CompactTermEntry[]]>;
              } catch {
                continue;
              }
              for (const pair of parsed) {
                const k = pair[0];
                if (!keySet.has(k)) continue;
                let byDict = perKey.get(k);
                if (!byDict) {
                  byDict = new Map();
                  perKey.set(k, byDict);
                }
                let list = byDict.get(dictId);
                if (!list) {
                  list = [];
                  byDict.set(dictId, list);
                }
                for (const entry of pair[1]) {
                  if (list.length < 24) list.push(entry);
                }
              }
            }
            tick();
          };
          req.onerror = () => tick();
        }
      }
      tx.onerror = () => finish();
      tx.onabort = () => finish();
    } catch {
      resolve();
    }
  });

  for (const [key, byDict] of perKey) {
    const idx = keyToIdx.get(key);
    if (idx === undefined) continue;
    for (const [dictId, entries] of byDict) {
      results[idx].rows.push({ dictId, k: key, v: entries });
    }
  }
  return results;
}

export async function lookupWordInDictionaries(
  rawText: string,
  opts?: {
    maxResults?: number;
    exactOnly?: boolean;
    skipMeta?: boolean;
    lang?: 'ja' | 'en';
  }
): Promise<DictLookupResult> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const queryText = trimQueryChunk(rawText);
  if (!queryText) {
    return { queryText: '', matchedText: '', candidates: [], entries: [], elapsedMs: 0 };
  }

  const isLatinQuery = !JP_CHAR_RE.test(queryText);
  const dicts = await listInstalledDictionaries();
  const allEnabledDicts = dicts.filter((d) => d.enabled);
  let enabledDicts = allEnabledDicts;
  if (opts?.lang === 'en') {
    enabledDicts = allEnabledDicts.filter(isEnglishDictionaryRecord);
  } else if (opts?.lang === 'ja') {
    enabledDicts = allEnabledDicts.filter((d) => !isEnglishDictionaryRecord(d));
  } else if (isLatinQuery) {
    const enOnly = allEnabledDicts.filter(isEnglishDictionaryRecord);
    if (enOnly.length > 0) enabledDicts = enOnly;
  } else {
    const jpOnly = allEnabledDicts.filter((d) => !isEnglishDictionaryRecord(d));
    if (jpOnly.length > 0) enabledDicts = jpOnly;
  }
  const enabledById = new Map(enabledDicts.map((d) => [d.id, d]));
  const hasEnabledTermDict = enabledDicts.some((d) => d.termCount > 0);
  if (!hasEnabledTermDict) {
    return {
      queryText,
      matchedText: '',
      candidates: [],
      entries: [],
      elapsedMs: 0,
    };
  }

  const db = await openDictDb();

  // Generate candidates: English uses exact/lowercase + morphology (no random prefix truncation);
  // Japanese uses longest-to-shortest prefixes & multi-step deinflections.
  const termToMatches = new Map<
    string,
    Array<{ surface: string; note?: string; surfaceLen: number }>
  >();

  if (isLatinQuery) {
    const cands = generateEnglishDeinflections(queryText);
    for (const c of cands) {
      const list = termToMatches.get(c.term) ?? [];
      list.push({
        surface: queryText,
        note: c.note,
        surfaceLen: queryText.length,
      });
      termToMatches.set(c.term, list);
    }
    if (queryText !== queryText.toLowerCase()) {
      const list = termToMatches.get(queryText) ?? [];
      list.push({ surface: queryText, surfaceLen: queryText.length });
      termToMatches.set(queryText, list);
    }
  } else {
    const minLen = 1;
    const maxLen = opts?.exactOnly ? queryText.length : Math.min(12, queryText.length);
    const startLen = maxLen;
    for (let len = startLen; len >= minLen; len -= 1) {
      const surface = queryText.slice(0, len);
      if (opts?.exactOnly && len !== queryText.length) continue;
      const cands = generateDeinflections(surface);
      for (const c of cands) {
        let list = termToMatches.get(c.term);
        if (!list) {
          list = [];
          termToMatches.set(c.term, list);
        }
        if (!list.some((x) => x.surface === surface)) {
          list.push({ surface, note: c.note, surfaceLen: len });
        }
      }
    }
  }

  const uniqueKeys = Array.from(termToMatches.keys()).slice(0, 72);
  const v2TermDictIds = enabledDicts
    .filter((d) => d.termCount > 0 && d.storageVersion === 2)
    .map((d) => d.id);
  const hasV1TermDict = enabledDicts.some(
    (d) => d.termCount > 0 && d.storageVersion !== 2
  );
  const emptyRows = () =>
    uniqueKeys.map((key) => ({ key, rows: [] as TermBucketRow[] }));
  const [v1Fetched, v2Fetched] = await Promise.all([
    hasV1TermDict
      ? getBucketsByKeysBatch<TermBucketRow>(db, STORE_TERMS, uniqueKeys)
      : Promise.resolve(emptyRows()),
    v2TermDictIds.length > 0
      ? getV2BucketsByKeysBatch(db, v2TermDictIds, uniqueKeys)
      : Promise.resolve(emptyRows()),
  ]);
  const fetched = uniqueKeys.map((key, i) => ({
    key,
    rows: [...v1Fetched[i].rows, ...v2Fetched[i].rows],
  }));

  const collected: DictLookupEntry[] = [];
  const seenEntryKey = new Set<string>();
  const pitchQueryKeys = new Set<string>();

  for (const { key, rows } of fetched) {
    if (rows.length === 0) continue;
    const surfaceInfos = termToMatches.get(key) ?? [];
    // Pick longest matched surface for this candidate key
    const bestSurface = surfaceInfos.sort((a, b) => b.surfaceLen - a.surfaceLen)[0];
    if (!bestSurface) continue;

    for (const row of rows) {
      const dict = enabledById.get(row.dictId);
      if (!dict) continue;
      for (const tuple of row.v) {
        const [expression, reading, tagsRaw, rulesRaw, score, glossary, display] = tuple;
        const dedupeKey = `${dict.id}|${expression}|${reading}|${glossary[0] ?? display?.info[0]?.text ?? ''}`;
        if (seenEntryKey.has(dedupeKey)) continue;
        seenEntryKey.add(dedupeKey);
        pitchQueryKeys.add(expression);
        collected.push({
          expression,
          reading,
          matchedSurface: bestSurface.surface,
          dictId: dict.id,
          dictTitle: dict.title,
          dictPriority: dict.priority,
          tags: tagsRaw
            ? (tagsRaw.includes('|') ? tagsRaw.split('|') : tagsRaw.split(/ +/))
                .map((t) => cleanDictDisplayText(t))
                .filter(Boolean)
                .slice(0, 6)
            : [],
          rules: rulesRaw
            ? rulesRaw
                .split(/ +/)
                .map((t) => cleanDictDisplayText(t))
                .filter(Boolean)
                .slice(0, 6)
            : [],
          score,
          glossary,
          display,
          pitches: [],
          freqs: [],
          deinflectNote:
            bestSurface.surface.toLowerCase() !== expression.toLowerCase() &&
            bestSurface.surface !== reading
              ? bestSurface.note
              : undefined,
        });
      }
    }
  }

  // Sort: longest matched surface first -> exact headword match -> dict priority -> Yomitan score
  collected.sort((a, b) => {
    const lenDiff = b.matchedSurface.length - a.matchedSurface.length;
    if (lenDiff !== 0) return lenDiff;
    const surfLowA = a.matchedSurface.toLowerCase();
    const surfLowB = b.matchedSurface.toLowerCase();
    const exactA =
      a.expression.toLowerCase() === surfLowA || a.reading === a.matchedSurface
        ? 1
        : 0;
    const exactB =
      b.expression.toLowerCase() === surfLowB || b.reading === b.matchedSurface
        ? 1
        : 0;
    if (exactB !== exactA) return exactB - exactA;
    if (a.dictPriority !== b.dictPriority) return a.dictPriority - b.dictPriority;
    return b.score - a.score;
  });

  const maxResults = opts?.maxResults ?? 12;
  const topEntries = collected.slice(0, maxResults);

  // Enrich top entries with pitch accent & frequency metadata from enabled meta dicts
  const hasEnabledMetaDict =
    !opts?.skipMeta && enabledDicts.some((d) => d.metaCount > 0);
  if (hasEnabledMetaDict && topEntries.length > 0) {
    const metaKeys = Array.from(new Set(topEntries.map((e) => e.expression))).slice(0, 16);
    const metaResults = await getBucketsByKeysBatch<MetaBucketRow>(
      db,
      STORE_META,
      metaKeys
    );
    const metaByKey = new Map<string, CompactMetaEntry[]>();
    for (const mr of metaResults) {
      const list: CompactMetaEntry[] = [];
      for (const row of mr.rows) {
        if (!enabledById.has(row.dictId)) continue;
        list.push(...row.v);
      }
      if (list.length > 0) metaByKey.set(mr.key, list);
    }
    for (const entry of topEntries) {
      const metas = metaByKey.get(entry.expression);
      if (!metas) continue;
      for (const [mReading, kind, val] of metas) {
        if (
          mReading &&
          entry.reading &&
          mReading !== entry.reading &&
          katakanaToHiragana(mReading) !== katakanaToHiragana(entry.reading)
        ) {
          continue;
        }
        if (kind === 'p' && typeof val === 'number') {
          if (!entry.pitches.includes(val)) entry.pitches.push(val);
        } else if (kind === 'f' && typeof val === 'string') {
          if (!entry.freqs.includes(val) && entry.freqs.length < 3) {
            entry.freqs.push(val);
          }
        }
      }
    }
  }

  const matchedText = topEntries[0]?.matchedSurface ?? '';
  const candidates = Array.from(new Set(topEntries.map((e) => e.matchedSurface)));
  const elapsedMs = Math.max(
    0,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );

  return {
    queryText,
    matchedText,
    candidates,
    entries: topEntries,
    elapsedMs,
  };
}

export function extractSentenceAtOffset(
  fullText: string,
  startIdx: number
): string {
  const len = fullText.length;
  if (len === 0) return '';
  const idx = Math.max(0, Math.min(len - 1, startIdx));
  const BOUNDARY_RE = /[。！？!?\n｡」』]/;
  const CLOSING_RE = /[」』）》"'”’]/;

  let left = idx;
  while (left > 0 && !BOUNDARY_RE.test(fullText[left - 1])) {
    left -= 1;
  }

  let right = idx;
  while (right < len && !BOUNDARY_RE.test(fullText[right])) {
    right += 1;
  }
  if (right < len && BOUNDARY_RE.test(fullText[right]) && fullText[right] !== '\n') {
    right += 1;
    while (right < len && CLOSING_RE.test(fullText[right])) {
      right += 1;
    }
  }

  let sentence = fullText.slice(left, right).replace(/\s+/g, ' ').trim();
  if (sentence.length > 260) {
    const rel = idx - left;
    const winStart = Math.max(0, rel - 80);
    const winEnd = Math.min(sentence.length, rel + 120);
    sentence = sentence.slice(winStart, winEnd).trim();
  }
  return sentence;
}

/**
 * Extracts text starting at the exact clicked/hovered character inside the reader,
 * cleanly skipping <rt>/<rp> furigana ruby text so kanji lookups work accurately.
 */
export function extractLookupTextAtPoint(
  clientX: number,
  clientY: number,
  rootEl: HTMLElement | null,
  strict = false,
  scanLength = 16,
  scanResolution: DictScanResolution = 'word'
): {
  text: string;
  sentence: string;
  startOffset: number;
  blockEl: HTMLElement;
  anchorRect: { top: number; left: number; bottom: number; width: number };
  getMatchedRange: (matchedLen: number) => Range | null;
  getMatchedTokens: (matchedLen: number) => HTMLElement[];
} | null {
  if (!rootEl || typeof document === 'undefined') return null;

  let node: Node | null = null;
  let offset = 0;
  const docWithCaret = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (
      x: number,
      y: number
    ) => { offsetNode: Node; offset: number } | null;
  };

  if (typeof docWithCaret.caretRangeFromPoint === 'function') {
    const r = docWithCaret.caretRangeFromPoint(clientX, clientY);
    if (r) {
      node = r.startContainer;
      offset = r.startOffset;
    }
  } else if (typeof docWithCaret.caretPositionFromPoint === 'function') {
    const pos = docWithCaret.caretPositionFromPoint(clientX, clientY);
    if (pos) {
      node = pos.offsetNode;
      offset = pos.offset;
    }
  }

  if (!node || !rootEl.contains(node)) return null;

  let resolvedFromRuby = false;

  // Klik pada furigana (<rt>/<rp>) otomatis diarahkan ke teks kanji dasar di dalam <ruby>.
  const startParentEl =
    node.nodeType === Node.TEXT_NODE
      ? node.parentElement
      : (node as HTMLElement);
  if (startParentEl?.closest('button, a, input, select, textarea')) return null;

  const findFirstBaseTextNode = (container: Element): Text | null => {
    const w = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(candidate) {
        const p = candidate.parentElement;
        if (!p || p.closest('rt, rp, button, a, input, select, textarea')) {
          return NodeFilter.FILTER_REJECT;
        }
        return (candidate.textContent ?? '').trim().length > 0
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      },
    });
    return w.nextNode() as Text | null;
  };

  if (startParentEl?.closest('rt, rp')) {
    const rubyEl = startParentEl.closest('ruby');
    const baseText = rubyEl ? findFirstBaseTextNode(rubyEl) : null;
    if (!baseText) return null;
    node = baseText;
    offset = 0;
    resolvedFromRuby = true;
  } else if (node.nodeType !== Node.TEXT_NODE) {
    const el = node as Element;
    const hitEl = document.elementFromPoint(clientX, clientY);
    const candidateRuby =
      hitEl?.closest('ruby') || (el.tagName === 'RUBY' ? el : null);
    const candidateTok =
      hitEl?.closest('.jp-tok') || (el.classList?.contains('jp-tok') ? el : null);
    let resolved: Text | null = null;
    if (candidateRuby && rootEl.contains(candidateRuby)) {
      resolved = findFirstBaseTextNode(candidateRuby);
      resolvedFromRuby = Boolean(resolved);
    } else if (candidateTok && rootEl.contains(candidateTok)) {
      resolved = findFirstBaseTextNode(candidateTok);
    } else if (el.childNodes[offset]?.nodeType === Node.TEXT_NODE) {
      resolved = el.childNodes[offset] as Text;
    } else if (
      el.tagName === 'RB' ||
      el.tagName === 'SPAN' ||
      el.tagName === 'RUBY'
    ) {
      resolved = findFirstBaseTextNode(el);
    }
    if (!resolved || !rootEl.contains(resolved)) return null;
    node = resolved;
    offset = 0;
  }

  const parentEl = node.parentElement;
  if (parentEl?.closest('rt, rp, button, a, input, select, textarea')) return null;

  // Walk text nodes inside the paragraph/block skipping <rt>/<rp>
  const blockEl =
    parentEl?.closest('p, li, h1, h2, h3, h4, h5, h6, [data-sync-para], div') ?? rootEl;
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT, {
    acceptNode(candidate) {
      const p = candidate.parentElement;
      if (p?.closest('rt, rp')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const segments: Array<{ node: Text; start: number; end: number }> = [];
  let fullText = '';
  let startIdx = -1;
  let cur: Node | null;
  while ((cur = walker.nextNode())) {
    const textNode = cur as Text;
    const len = textNode.textContent?.length ?? 0;
    const segStart = fullText.length;
    if (cur === node) {
      startIdx = segStart + offset;
    }
    if (len > 0) {
      segments.push({ node: textNode, start: segStart, end: segStart + len });
      fullText += textNode.textContent ?? '';
    }
  }

  if (startIdx < 0) return null;
  if (startIdx >= fullText.length && fullText.length > 0) {
    startIdx = fullText.length - 1;
  }

  const LATIN_CHAR_RE = /[A-Za-z]/;
  const LATIN_WORD_RE = /[A-Za-z'-]/;

  // If clicked between characters / slightly after a word, nudge back 1 char if needed
  let ch = fullText[startIdx] ?? '';
  let isLatin = false;
  if (!JP_CHAR_RE.test(ch) && startIdx > 0 && JP_CHAR_RE.test(fullText[startIdx - 1] ?? '')) {
    startIdx -= 1;
    ch = fullText[startIdx] ?? '';
  }
  if (!JP_CHAR_RE.test(ch)) {
    if (LATIN_CHAR_RE.test(ch)) {
      isLatin = true;
    } else if (startIdx > 0 && LATIN_CHAR_RE.test(fullText[startIdx - 1] ?? '')) {
      startIdx -= 1;
      isLatin = true;
    } else {
      return null;
    }
  }

  let latinEndIdx = startIdx;
  if (isLatin) {
    while (startIdx > 0 && LATIN_WORD_RE.test(fullText[startIdx - 1] ?? '')) {
      startIdx -= 1;
    }
    latinEndIdx = startIdx;
    while (latinEndIdx < fullText.length && LATIN_WORD_RE.test(fullText[latinEndIdx] ?? '')) {
      latinEndIdx += 1;
    }
  } else if (scanResolution === 'word') {
    // Word resolution: snap to token / Japanese word boundary so scanning anywhere inside a word starts cleanly.
    const tokEl = parentEl?.closest('.jp-tok');
    if (tokEl && blockEl.contains(tokEl)) {
      const firstSeg = segments.find((seg) => tokEl.contains(seg.node));
      if (firstSeg && JP_CHAR_RE.test(fullText[firstSeg.start] ?? '')) {
        startIdx = firstSeg.start;
      }
    } else if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      try {
        const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
        for (const s of segmenter.segment(fullText)) {
          if (s.index <= startIdx && startIdx < s.index + s.segment.length) {
            if (JP_CHAR_RE.test(fullText[s.index] ?? '')) {
              startIdx = s.index;
            }
            break;
          }
        }
      } catch {
        // Fallback silently to character start
      }
    }
  }

  const safeScanLen = Math.min(40, Math.max(4, Math.round(scanLength || 16)));
  const slice = isLatin
    ? fullText.slice(startIdx, latinEndIdx).replace(/^['-]+|['-]+$/g, '')
    : fullText.slice(startIdx, startIdx + safeScanLen);
  if (!slice) return null;

  const range = document.createRange();
  const safeOffset = Math.min(offset, Math.max(0, (node.textContent?.length ?? 1) - 1));
  const safeEnd = Math.min(node.textContent?.length ?? safeOffset + 1, safeOffset + 1);
  range.setStart(node, safeOffset);
  range.setEnd(node, Math.max(safeOffset, safeEnd));
  const rect = range.getBoundingClientRect();

  // Toleransi klik yang nyaman agar tap pada tepi huruf maupun furigana tidak gagal.
  if (rect.width > 0 || rect.height > 0) {
    const padX = strict ? 14 : 16;
    const padY = strict ? 18 : 16;
    const outX = clientX < rect.left - padX || clientX > rect.right + padX;
    const outY =
      !resolvedFromRuby &&
      (clientY < rect.top - padY || clientY > rect.bottom + padY);
    if (outX || outY) {
      return null;
    }
  }

  const getMatchedRange = (matchedLen: number): Range | null => {
    const spanLen = Math.max(1, matchedLen);
    const targetStart = startIdx;
    const targetEnd = Math.min(fullText.length, startIdx + spanLen);
    let startNode: Text | null = null;
    let startOff = 0;
    let endNode: Text | null = null;
    let endOff = 0;
    for (const seg of segments) {
      if (!startNode && seg.end > targetStart) {
        startNode = seg.node;
        startOff = Math.max(0, targetStart - seg.start);
      }
      if (seg.start < targetEnd && seg.end >= targetEnd) {
        endNode = seg.node;
        endOff = Math.min(seg.end - seg.start, targetEnd - seg.start);
        break;
      }
      if (seg.end <= targetEnd) {
        endNode = seg.node;
        endOff = seg.end - seg.start;
      }
    }
    if (!startNode || !endNode) return null;
    try {
      const r = document.createRange();
      r.setStart(startNode, startOff);
      r.setEnd(endNode, endOff);
      return r;
    } catch {
      return null;
    }
  };

  const getMatchedTokens = (matchedLen: number): HTMLElement[] => {
    const spanLen = Math.max(1, matchedLen);
    const targetStart = startIdx;
    const targetEnd = Math.min(fullText.length, startIdx + spanLen);
    const seen = new Set<HTMLElement>();
    const tokens: HTMLElement[] = [];
    for (const seg of segments) {
      if (seg.end <= targetStart) continue;
      if (seg.start >= targetEnd) break;
      const tok = seg.node.parentElement?.closest('.jp-tok') as HTMLElement | null;
      if (tok && !seen.has(tok)) {
        seen.add(tok);
        tokens.push(tok);
      }
    }
    return tokens;
  };

  return {
    text: slice,
    sentence: extractSentenceAtOffset(fullText, startIdx),
    startOffset: startIdx,
    blockEl: blockEl as HTMLElement,
    anchorRect: {
      top: rect.width || rect.height ? rect.top : clientY - 12,
      left: rect.width || rect.height ? rect.left : clientX - 8,
      bottom: rect.width || rect.height ? rect.bottom : clientY + 12,
      width: Math.max(16, rect.width || 24),
    },
    getMatchedRange,
    getMatchedTokens,
  };
}
