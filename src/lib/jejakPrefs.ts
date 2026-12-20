export interface JejakImmersionPrefs {
  showNovel: boolean;
  showAnime: boolean;
  showManga: boolean;
  showOther: boolean;
  showFeed: boolean;
  onlyCompleted: boolean;
  maxItemsPerGroup: 5 | 10 | 0; // 0 = tampilkan semua
}

export const DEFAULT_JEJAK_PREFS: JejakImmersionPrefs = {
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
    return {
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
