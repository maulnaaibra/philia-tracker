import type { ImmersionCategory } from '../types';

export type JejakMediaGroupKey = 'novel' | 'anime' | 'manga' | 'other';
export type JejakSelectionMode = 'auto' | 'manual';

export interface JejakPinnedItem {
  key: string;
  title: string;
  group: JejakMediaGroupKey;
  category: ImmersionCategory;
  coverImage?: string;
}

export interface JejakImmersionPrefs {
  selectionMode: JejakSelectionMode;
  selectedKeys: string[];
  hiddenKeys: string[];
  pinnedItems: JejakPinnedItem[];
  showNovel: boolean;
  showAnime: boolean;
  showManga: boolean;
  showOther: boolean;
  showFeed: boolean;
  onlyCompleted: boolean;
  maxItemsPerGroup: 5 | 10 | 0; // 0 = tampilkan semua
}

export const DEFAULT_JEJAK_PREFS: JejakImmersionPrefs = {
  selectionMode: 'auto',
  selectedKeys: [],
  hiddenKeys: [],
  pinnedItems: [],
  showNovel: true,
  showAnime: true,
  showManga: true,
  showOther: false,
  showFeed: true,
  onlyCompleted: false,
  maxItemsPerGroup: 5,
};

export const PHILIA_JEJAK_PREFS_UPDATED_EVENT = 'philia:jejak-prefs-updated';
const STORAGE_KEY_PREFIX = 'philia_jejak_prefs_v1_';

function storageKey(userId?: string): string {
  return `${STORAGE_KEY_PREFIX}${userId || 'default'}`;
}

export function normalizeJejakBaseTitle(raw: string): string {
  return (raw || '')
    .trim()
    .replace(
      /\s*[（(](?:episode|episodes|ep\.?|eps\.?|vol\.?|volume|chapter|ch\.?|bab|bagian)\s*\d+(?:\s*[-–~]\s*\d+)?[)）]\s*$/i,
      ''
    )
    .replace(
      /\s+(?:[-–—]\s*)?(?:episode|ep\.?|vol\.?|volume|chapter|ch\.?)\s*\d+(?:\s*[-–~]\s*\d+)?\s*$/i,
      ''
    )
    .trim();
}

export function makeJejakNormKey(title: string): string {
  return normalizeJejakBaseTitle(title)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

const EXACT_NOISY_TITLE_KEYS = new Set<string>([
  'fushi',
  'yatsu',
  'yatsureader',
  'libraryyatsureader',
  'settingsyatsureader',
  'epubmoe',
  'ttsureader',
  'ttsu',
  'hoshireader',
  'mokuro',
  'manatan',
  'anki',
  'ankireview',
  'ankisrsmining',
  'texthooker',
  'textractor',
  'lunatranslator',
  'chrome',
  'googlechrome',
  'brave',
  'bravebrowser',
  'edge',
  'microsoftedge',
  'firefox',
  'mozillafirefox',
  'opera',
  'vivaldi',
  'safari',
  'browser',
  'vlc',
  'vlcmediaplayer',
  'mediainformation',
  'currentmediainformation',
  'codecdetails',
  'streamandmediainfo',
  'openmedia',
  'openfile',
  'opendisc',
  'opennetwork',
  'playlist',
  'audiodevice',
  'effectsandfilters',
  'adjustmentsandeffects',
  'networkstream',
  'convertandsave',
  'messages',
  'mpv',
  'potplayer',
  'mpchc',
  'foobar2000',
  'musicbee',
  'spotify',
  'applemusic',
  'soundcloud',
  'youtube',
  'youtubemusic',
  'bettermelon',
  'mangadex',
  'anilist',
  'netflix',
  'crunchyroll',
  'bilibili',
  'twitch',
  'discord',
  'steam',
  'philia',
  'philiatracker',
  'philiareader',
  'newtab',
  'tabbaru',
  'untitled',
  'home',
  'library',
  'settings',
  'pengaturan',
  'dashboard',
  'login',
  'signin',
  'account',
  'accounts',
  'アカウントにサインイン',
  'ログイン',
  'サインイン',
  'ホーム',
  '設定',
  '新しいタブ',
]);

const NOISY_TITLE_RE =
  /^(?:spotify\s*[-–—:]\s*web player.*|(?:library|settings|home|discover|search|explore|account|login|sign\s*in)\s*[|｜\-–—]\s*(?:yatsu|epub\.moe|bettermelon|mangadex|spotify|youtube|netflix|crunchyroll|anilist|google|chrome|brave).*|sign\s*in\b.*|アカウントにサインイン.*|google\s*chrome\b.*|brave\s*browser\b.*|microsoft\s*edge\b.*|mozilla\s*firefox\b.*|sesi\s*immersion\b.*|(?:current\s*)?media\s*information\b.*|codec\s*details\b.*|stream\s*and\s*media\s*info.*|open\s*(?:file|disc|network|media)\b.*)$/i;

/**
 * Blocks bare app/browser/login-page spam (Fushi, Chrome, Brave, Yatsu Library,
 * "アカウントにサインイン", "Spotify - Web Player", etc.) from cluttering Jejak Immersion.
 */
export function isNoisyJejakTitle(rawTitle: string): boolean {
  const clean = (rawTitle || '').trim();
  if (!clean || clean.length < 2) return true;
  if (NOISY_TITLE_RE.test(clean)) return true;
  const norm = makeJejakNormKey(clean);
  if (!norm || norm.length < 2) return true;
  return EXACT_NOISY_TITLE_KEYS.has(norm);
}

export function loadJejakPrefs(userId?: string): JejakImmersionPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_JEJAK_PREFS };
  try {
    const raw =
      window.localStorage.getItem(storageKey(userId)) ??
      (userId ? window.localStorage.getItem(storageKey('default')) : null);
    if (!raw) return { ...DEFAULT_JEJAK_PREFS };
    const parsed = JSON.parse(raw) as Partial<JejakImmersionPrefs>;
    const maxRaw = parsed?.maxItemsPerGroup;
    const maxItemsPerGroup: 5 | 10 | 0 =
      maxRaw === 0 || maxRaw === 5 || maxRaw === 10
        ? maxRaw
        : DEFAULT_JEJAK_PREFS.maxItemsPerGroup;
    const selectionMode: JejakSelectionMode =
      parsed?.selectionMode === 'manual' ? 'manual' : 'auto';
    const selectedKeys = Array.isArray(parsed?.selectedKeys)
      ? Array.from(
          new Set(parsed.selectedKeys.map((x) => String(x)).filter(Boolean))
        )
      : [];
    const hiddenKeys = Array.isArray(parsed?.hiddenKeys)
      ? Array.from(
          new Set(parsed.hiddenKeys.map((x) => String(x)).filter(Boolean))
        )
      : [];
    const pinnedItems: JejakPinnedItem[] = Array.isArray(parsed?.pinnedItems)
      ? parsed.pinnedItems.filter(
          (p): p is JejakPinnedItem =>
            Boolean(p && typeof p.key === 'string' && typeof p.title === 'string')
        )
      : [];
    return {
      selectionMode,
      selectedKeys,
      hiddenKeys,
      pinnedItems,
      showNovel:
        typeof parsed?.showNovel === 'boolean'
          ? parsed.showNovel
          : DEFAULT_JEJAK_PREFS.showNovel,
      showAnime:
        typeof parsed?.showAnime === 'boolean'
          ? parsed.showAnime
          : DEFAULT_JEJAK_PREFS.showAnime,
      showManga:
        typeof parsed?.showManga === 'boolean'
          ? parsed.showManga
          : DEFAULT_JEJAK_PREFS.showManga,
      showOther:
        typeof parsed?.showOther === 'boolean'
          ? parsed.showOther
          : DEFAULT_JEJAK_PREFS.showOther,
      showFeed:
        typeof parsed?.showFeed === 'boolean'
          ? parsed.showFeed
          : DEFAULT_JEJAK_PREFS.showFeed,
      onlyCompleted:
        typeof parsed?.onlyCompleted === 'boolean'
          ? parsed.onlyCompleted
          : DEFAULT_JEJAK_PREFS.onlyCompleted,
      maxItemsPerGroup,
    };
  } catch {
    return { ...DEFAULT_JEJAK_PREFS };
  }
}

export function saveJejakPrefs(
  prefs: JejakImmersionPrefs,
  userId?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = JSON.stringify(prefs);
    window.localStorage.setItem(storageKey(userId), raw);
    if (userId) {
      window.localStorage.setItem(storageKey('default'), raw);
    }
    window.dispatchEvent(
      new CustomEvent(PHILIA_JEJAK_PREFS_UPDATED_EVENT, {
        detail: { userId, prefs },
      })
    );
  } catch {
    // ignore storage errors
  }
}
