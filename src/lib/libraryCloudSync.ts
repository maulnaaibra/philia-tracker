import {
  buildNovelProgressPayloadForCloud,
  deleteStoredNovelBook,
  getNovelDeletionTimestamp,
  getReaderPrefsUpdatedAt,
  getStoredNovelBook,
  listAllStoredNovelBooksFull,
  loadDeletedNovelTombstones,
  loadNovelProgressMirror,
  loadReaderPrefs,
  loadYatsuBookLinks,
  mergeNovelProgressSnapshots,
  saveAllYatsuBookLinks,
  saveReaderPrefs,
  saveStoredNovelBook,
  type NovelProgressSnapshot,
  type ReaderPreferences,
  type StoredNovelBook,
} from './epubReaderStore';
import {
  LIBRARY_DATA_CHANGED_EVENT,
  loadUserWatchlist,
  loadWatchedEpisodesMap,
  saveUserWatchlist,
  saveWatchedEpisodesMap,
} from './mediaCinematicDetails';
import { isSupabaseConfigured, SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from './supabase';
import { syncNovelsWithCloud } from './novelCloudSync';

export interface LibraryBackupPayload {
  v: 1;
  exportedAt: string;
  books: StoredNovelBook[];
  progressMirror: Record<string, NovelProgressSnapshot>;
  watchlist: string[];
  watchedEpisodes: Record<string, number[]>;
  yatsuLinks: Record<string, string>;
  readerPrefs?: ReaderPreferences;
}

let cloudLibraryTableAvailable = true;
let cloudSyncTimer: number | null = null;
let cachedAccessToken = '';
let authTokenListenerStarted = false;

function ensureAuthTokenCache(): void {
  if (authTokenListenerStarted || !isSupabaseConfigured || typeof window === 'undefined') {
    return;
  }
  authTokenListenerStarted = true;
  void supabase.auth
    .getSession()
    .then(({ data }) => {
      cachedAccessToken = data.session?.access_token ?? '';
    })
    .catch(() => {
      // ignore
    });
  supabase.auth.onAuthStateChange((_event, session) => {
    cachedAccessToken = session?.access_token ?? '';
  });
}

function stableJsonForDiff(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableJsonForDiff(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJsonForDiff(obj[k])}`).join(',')}}`;
}

function isMissingCloudTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as {
    code?: string;
    status?: number;
    message?: string;
    details?: string;
  };
  if (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    err.status === 404
  ) {
    return true;
  }
  const msg = `${err.message ?? ''} ${err.details ?? ''}`.toLowerCase();
  return (
    msg.includes('user_library_state') &&
    (msg.includes('does not exist') ||
      msg.includes('not found') ||
      msg.includes('schema cache'))
  );
}

function sanitizeReaderPrefsForCloud(
  prefs: ReaderPreferences
): Partial<ReaderPreferences> {
  const { bgImageUrl, ...rest } = prefs;
  if (
    bgImageUrl &&
    !bgImageUrl.startsWith('data:') &&
    !bgImageUrl.startsWith('idb:')
  ) {
    return { ...rest, bgImageUrl };
  }
  return rest;
}

function mergeWatchlistIds(localIds: string[], cloudIds: unknown): string[] {
  const incoming = Array.isArray(cloudIds) ? cloudIds.map(String) : [];
  return Array.from(new Set([...localIds, ...incoming])).filter(Boolean);
}

function mergeWatchedEpisodesMaps(
  localMap: Record<string, number[]>,
  cloudMap: unknown
): Record<string, number[]> {
  const merged: Record<string, number[]> = { ...localMap };
  if (cloudMap && typeof cloudMap === 'object' && !Array.isArray(cloudMap)) {
    for (const [mediaId, eps] of Object.entries(
      cloudMap as Record<string, unknown>
    )) {
      if (!Array.isArray(eps)) continue;
      const existing = Array.isArray(merged[mediaId]) ? merged[mediaId] : [];
      const incoming = eps.filter(
        (n): n is number => typeof n === 'number' && Number.isFinite(n)
      );
      merged[mediaId] = Array.from(new Set([...existing, ...incoming])).sort(
        (a, b) => a - b
      );
    }
  }
  return merged;
}

function mergeYatsuLinkMaps(
  localLinks: Record<string, string>,
  cloudLinks: unknown
): Record<string, string> {
  const merged: Record<string, string> = {};
  if (
    cloudLinks &&
    typeof cloudLinks === 'object' &&
    !Array.isArray(cloudLinks)
  ) {
    for (const [k, v] of Object.entries(cloudLinks as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        merged[k] = v.trim();
      }
    }
  }
  for (const [k, v] of Object.entries(localLinks)) {
    if (typeof v === 'string' && v.trim()) {
      merged[k] = v.trim();
    }
  }
  return merged;
}

async function applyMergedSnapshotsToStoredBooks(
  merged: Record<string, NovelProgressSnapshot>
): Promise<void> {
  const tombstones = loadDeletedNovelTombstones();
  if (Object.keys(tombstones).length > 0) {
    const allLocal = await listAllStoredNovelBooksFull();
    for (const localBook of allLocal) {
      const delTs = getNovelDeletionTimestamp(localBook, tombstones);
      if (delTs > 0 && (localBook.updatedAt ?? 0) <= delTs) {
        await deleteStoredNovelBook(localBook.storageKey, {
          title: localBook.title,
          fileName: localBook.fileName,
        });
      }
    }
  }

  for (const snap of Object.values(merged)) {
    const existing = await getStoredNovelBook(snap.storageKey);
    if (!existing) continue;
    if (snap.updatedAt > existing.updatedAt) {
      const maxChapter = Math.max(0, existing.chapters.length - 1);
      await saveStoredNovelBook({
        ...existing,
        currentChapter: Math.min(maxChapter, Math.max(0, snap.currentChapter)),
        scrollRatio: Math.min(1, Math.max(0, snap.scrollRatio)),
        vnIndex: Math.max(0, snap.vnIndex),
        bookmarks:
          snap.bookmarks.length >= (existing.bookmarks?.length ?? 0)
            ? snap.bookmarks
            : existing.bookmarks,
        isCompleted: snap.isCompleted ?? existing.isCompleted,
        completedAt: snap.completedAt ?? existing.completedAt,
        completionOverridden:
          snap.completionOverridden ?? existing.completionOverridden,
        updatedAt: snap.updatedAt,
      });
    }
  }
}

function dispatchLibraryChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIBRARY_DATA_CHANGED_EVENT));
  }
}

export async function exportFullLibraryBackup(): Promise<{
  fileName: string;
  json: string;
  bookCount: number;
  watchlistCount: number;
}> {
  const books = await listAllStoredNovelBooksFull();
  const progressMirror = loadNovelProgressMirror();
  const watchlist = loadUserWatchlist();
  const watchedEpisodes = loadWatchedEpisodesMap();
  const yatsuLinks = loadYatsuBookLinks();
  const readerPrefs = loadReaderPrefs();

  const payload: LibraryBackupPayload = {
    v: 1,
    exportedAt: new Date().toISOString(),
    books,
    progressMirror,
    watchlist,
    watchedEpisodes,
    yatsuLinks,
    readerPrefs,
  };

  const today = new Date().toISOString().slice(0, 10);
  return {
    fileName: `immersiontrack-library-${today}.json`,
    json: JSON.stringify(payload),
    bookCount: books.length,
    watchlistCount: watchlist.length,
  };
}

export async function importFullLibraryBackup(
  rawJson: string,
  userId?: string
): Promise<{ booksImported: number; watchlistCount: number }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('File backup tidak valid (bukan format JSON yang benar).');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Struktur file backup library tidak dikenali.');
  }

  const payload = parsed as Partial<LibraryBackupPayload>;
  if (payload.v !== 1) {
    throw new Error('Versi file backup tidak didukung.');
  }

  const snapshotsToMerge: Record<string, NovelProgressSnapshot> = {};
  if (
    payload.progressMirror &&
    typeof payload.progressMirror === 'object' &&
    !Array.isArray(payload.progressMirror)
  ) {
    Object.assign(snapshotsToMerge, payload.progressMirror);
  }

  let booksImported = 0;
  if (Array.isArray(payload.books)) {
    for (const rawBook of payload.books) {
      if (
        !rawBook ||
        typeof rawBook !== 'object' ||
        typeof rawBook.storageKey !== 'string' ||
        typeof rawBook.title !== 'string' ||
        !Array.isArray(rawBook.chapters)
      ) {
        continue;
      }

      const incomingBook = rawBook as StoredNovelBook;
      const existing = await getStoredNovelBook(incomingBook.storageKey);

      const useIncomingProgress =
        !existing || (incomingBook.updatedAt ?? 0) >= existing.updatedAt;
      const mergedBook: StoredNovelBook = {
        ...incomingBook,
        currentChapter: useIncomingProgress
          ? incomingBook.currentChapter
          : existing.currentChapter,
        scrollRatio: useIncomingProgress
          ? incomingBook.scrollRatio
          : existing.scrollRatio,
        vnIndex: useIncomingProgress
          ? (incomingBook.vnIndex ?? 0)
          : (existing.vnIndex ?? 0),
        bookmarks:
          (incomingBook.bookmarks?.length ?? 0) >=
          (existing?.bookmarks?.length ?? 0)
            ? incomingBook.bookmarks
            : existing?.bookmarks,
        coverDataUrl:
          (incomingBook.coverHdV2 && incomingBook.coverDataUrl) ||
          (existing?.coverHdV2 && existing?.coverDataUrl) ||
          ((incomingBook.coverDataUrl?.length ?? 0) >=
          (existing?.coverDataUrl?.length ?? 0)
            ? incomingBook.coverDataUrl
            : existing?.coverDataUrl) ||
          incomingBook.coverDataUrl ||
          existing?.coverDataUrl,
        coverHdV2: incomingBook.coverHdV2 || existing?.coverHdV2,
        isCompleted: useIncomingProgress
          ? (incomingBook.isCompleted ?? existing?.isCompleted)
          : (existing?.isCompleted ?? incomingBook.isCompleted),
        completedAt: incomingBook.completedAt || existing?.completedAt,
        completionOverridden: useIncomingProgress
          ? incomingBook.completionOverridden
          : existing?.completionOverridden,
        updatedAt: Math.max(
          incomingBook.updatedAt ?? Date.now(),
          existing?.updatedAt ?? 0
        ),
      };

      await saveStoredNovelBook(mergedBook);
      booksImported += 1;
    }
  }

  const mergedMirror = mergeNovelProgressSnapshots(snapshotsToMerge);
  await applyMergedSnapshotsToStoredBooks(mergedMirror);

  const mergedWatchlist = saveUserWatchlist(
    mergeWatchlistIds(loadUserWatchlist(), payload.watchlist)
  );
  saveWatchedEpisodesMap(
    mergeWatchedEpisodesMaps(loadWatchedEpisodesMap(), payload.watchedEpisodes)
  );
  saveAllYatsuBookLinks(
    mergeYatsuLinkMaps(loadYatsuBookLinks(), payload.yatsuLinks)
  );

  if (payload.readerPrefs && typeof payload.readerPrefs === 'object') {
    const currentPrefs = loadReaderPrefs();
    const keepCurrentBg =
      Boolean(currentPrefs.bgImageUrl) &&
      (currentPrefs.bgImageUrl.startsWith('data:') ||
        currentPrefs.bgImageUrl.startsWith('idb:'));
    const incomingBg =
      payload.readerPrefs.bgImageUrl &&
      !payload.readerPrefs.bgImageUrl.startsWith('idb:')
        ? payload.readerPrefs.bgImageUrl
        : undefined;
    const nextBgImageUrl = keepCurrentBg
      ? currentPrefs.bgImageUrl
      : incomingBg ?? currentPrefs.bgImageUrl;
    saveReaderPrefs({
      ...currentPrefs,
      ...payload.readerPrefs,
      bgImageUrl: nextBgImageUrl,
    });
  }

  dispatchLibraryChanged();
  scheduleCloudLibraryPush(userId);

  return {
    booksImported,
    watchlistCount: mergedWatchlist.length,
  };
}

export async function pullCloudLibraryState(userId: string): Promise<boolean> {
  if (!userId || !isSupabaseConfigured || !cloudLibraryTableAvailable) {
    return false;
  }
  ensureAuthTokenCache();

  try {
    const { data, error } = await supabase
      .from('user_library_state')
      .select(
        'watchlist, watched_episodes, yatsu_links, novel_progress, reader_prefs, updated_at'
      )
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      if (isMissingCloudTableError(error)) {
        cloudLibraryTableAvailable = false;
      }
      return false;
    }

    if (!data) {
      scheduleCloudLibraryPush(userId);
      return true;
    }

    const row = data as {
      watchlist?: unknown;
      watched_episodes?: unknown;
      yatsu_links?: unknown;
      novel_progress?: unknown;
      reader_prefs?: unknown;
      updated_at?: string | null;
    };

    const mergedWatchlist = mergeWatchlistIds(loadUserWatchlist(), row.watchlist);
    const mergedEpisodes = mergeWatchedEpisodesMaps(
      loadWatchedEpisodesMap(),
      row.watched_episodes
    );
    const mergedYatsu = mergeYatsuLinkMaps(loadYatsuBookLinks(), row.yatsu_links);
    saveUserWatchlist(mergedWatchlist);
    saveWatchedEpisodesMap(mergedEpisodes);
    saveAllYatsuBookLinks(mergedYatsu);

    let needsCloudPush = false;
    if (
      stableJsonForDiff(mergedWatchlist) !==
        stableJsonForDiff(Array.isArray(row.watchlist) ? row.watchlist : []) ||
      stableJsonForDiff(mergedEpisodes) !==
        stableJsonForDiff(
          row.watched_episodes && typeof row.watched_episodes === 'object'
            ? row.watched_episodes
            : {}
        ) ||
      stableJsonForDiff(mergedYatsu) !==
        stableJsonForDiff(
          row.yatsu_links && typeof row.yatsu_links === 'object'
            ? row.yatsu_links
            : {}
        )
    ) {
      needsCloudPush = true;
    }

    if (
      row.novel_progress &&
      typeof row.novel_progress === 'object' &&
      !Array.isArray(row.novel_progress)
    ) {
      const mergedMirror = mergeNovelProgressSnapshots(
        row.novel_progress as Record<string, NovelProgressSnapshot>
      );
      await applyMergedSnapshotsToStoredBooks(mergedMirror);
      // Hanya push balik kalau hasil gabungan benar-benar berbeda dari cloud
      // (mencegah updated_at terus naik tiap 2 menit saat tidak ada perubahan).
      const nextCloudPayload = buildNovelProgressPayloadForCloud();
      if (
        stableJsonForDiff(nextCloudPayload) !==
        stableJsonForDiff(row.novel_progress)
      ) {
        needsCloudPush = true;
      }
    }

    if (
      row.reader_prefs &&
      typeof row.reader_prefs === 'object' &&
      !Array.isArray(row.reader_prefs)
    ) {
      const localUpdatedAt = getReaderPrefsUpdatedAt();
      const cloudUpdatedAt = row.updated_at ? Date.parse(row.updated_at) : 0;
      if (
        localUpdatedAt === 0 ||
        (Number.isFinite(cloudUpdatedAt) && cloudUpdatedAt > localUpdatedAt)
      ) {
        const localPrefs = loadReaderPrefs();
        const cloudPrefs = row.reader_prefs as Partial<ReaderPreferences>;
        const keepLocalBinaryBg =
          Boolean(localPrefs.bgImageUrl) &&
          (localPrefs.bgImageUrl.startsWith('data:') ||
            localPrefs.bgImageUrl.startsWith('idb:'));
        saveReaderPrefs(
          {
            ...localPrefs,
            ...cloudPrefs,
            bgImageUrl: keepLocalBinaryBg
              ? localPrefs.bgImageUrl
              : (cloudPrefs.bgImageUrl ?? localPrefs.bgImageUrl),
          },
          {
            fromCloud: true,
            updatedAt:
              Number.isFinite(cloudUpdatedAt) && cloudUpdatedAt > 0
                ? cloudUpdatedAt
                : Date.now(),
          }
        );
      } else if (localUpdatedAt > cloudUpdatedAt) {
        needsCloudPush = true;
      }
    }

    if (needsCloudPush) {
      scheduleCloudLibraryPush(userId);
    }

    dispatchLibraryChanged();
    return true;
  } catch {
    return false;
  }
}

async function performCloudLibraryUpsert(
  userId?: string
): Promise<'synced' | 'local-only'> {
  if (!userId || !isSupabaseConfigured || !cloudLibraryTableAvailable) {
    return 'local-only';
  }
  ensureAuthTokenCache();
  try {
    // Gabung dulu dengan data cloud supaya perangkat yang progress-nya lebih
    // lama tidak menimpa progress atau pengaturan baca perangkat lain.
    let readerPrefsForCloud: Partial<ReaderPreferences> =
      sanitizeReaderPrefsForCloud(loadReaderPrefs());
    const localPrefsUpdatedAt = getReaderPrefsUpdatedAt();

    const { data: cloudRow, error: readError } = await supabase
      .from('user_library_state')
      .select(
        'watchlist, watched_episodes, yatsu_links, novel_progress, reader_prefs, updated_at'
      )
      .eq('user_id', userId)
      .maybeSingle();
    if (!readError && cloudRow) {
      const cr = cloudRow as {
        watchlist?: unknown;
        watched_episodes?: unknown;
        yatsu_links?: unknown;
        novel_progress?: unknown;
        reader_prefs?: unknown;
        updated_at?: string | null;
      };
      if (cr.watchlist !== undefined) {
        saveUserWatchlist(mergeWatchlistIds(loadUserWatchlist(), cr.watchlist));
      }
      if (cr.watched_episodes !== undefined) {
        saveWatchedEpisodesMap(
          mergeWatchedEpisodesMaps(
            loadWatchedEpisodesMap(),
            cr.watched_episodes
          )
        );
      }
      if (cr.yatsu_links !== undefined) {
        saveAllYatsuBookLinks(
          mergeYatsuLinkMaps(loadYatsuBookLinks(), cr.yatsu_links)
        );
      }
      if (cr.novel_progress) {
        const merged = mergeNovelProgressSnapshots(
          cr.novel_progress as Record<string, NovelProgressSnapshot>
        );
        await applyMergedSnapshotsToStoredBooks(merged);
      }
      if (
        cr.reader_prefs &&
        typeof cr.reader_prefs === 'object' &&
        !Array.isArray(cr.reader_prefs)
      ) {
        const cloudUpdatedAt = cr.updated_at ? Date.parse(cr.updated_at) : 0;
        if (
          Number.isFinite(cloudUpdatedAt) &&
          cloudUpdatedAt > localPrefsUpdatedAt
        ) {
          readerPrefsForCloud = cr.reader_prefs as Partial<ReaderPreferences>;
        }
      }
    }

    const { error } = await supabase.from('user_library_state').upsert(
      {
        user_id: userId,
        watchlist: loadUserWatchlist(),
        watched_episodes: loadWatchedEpisodesMap(),
        yatsu_links: loadYatsuBookLinks(),
        novel_progress: buildNovelProgressPayloadForCloud(),
        reader_prefs: readerPrefsForCloud,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) {
      if (isMissingCloudTableError(error)) {
        cloudLibraryTableAvailable = false;
      }
      return 'local-only';
    }
    return 'synced';
  } catch {
    return 'local-only';
  }
}

export function hasPendingCloudLibraryPush(): boolean {
  return cloudSyncTimer !== null;
}

export function pushCloudLibraryKeepalive(userId?: string): void {
  if (
    !userId ||
    !isSupabaseConfigured ||
    !cloudLibraryTableAvailable ||
    typeof fetch !== 'function'
  ) {
    return;
  }
  ensureAuthTokenCache();
  if (!cachedAccessToken) {
    void pushCloudLibraryNow(userId);
    return;
  }
  if (cloudSyncTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(cloudSyncTimer);
    cloudSyncTimer = null;
  }
  try {
    const body = JSON.stringify({
      user_id: userId,
      watchlist: loadUserWatchlist(),
      watched_episodes: loadWatchedEpisodesMap(),
      yatsu_links: loadYatsuBookLinks(),
      novel_progress: buildNovelProgressPayloadForCloud(),
      reader_prefs: sanitizeReaderPrefsForCloud(loadReaderPrefs()),
      updated_at: new Date().toISOString(),
    });
    // Batas spesifikasi keepalive fetch browser ~64 KB.
    if (body.length > 60_000) {
      void performCloudLibraryUpsert(userId);
      return;
    }
    void fetch(
      `${SUPABASE_URL}/rest/v1/user_library_state?on_conflict=user_id`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${cachedAccessToken}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body,
        keepalive: true,
      }
    ).catch(() => {
      // ignore unload network errors; localStorage mirror already holds latest state
    });
  } catch {
    // ignore serialization errors
  }
}

export async function pushCloudLibraryNow(
  userId?: string
): Promise<'synced' | 'local-only'> {
  if (cloudSyncTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(cloudSyncTimer);
    cloudSyncTimer = null;
  }
  return performCloudLibraryUpsert(userId);
}

export function scheduleCloudLibraryPush(userId?: string): void {
  if (
    !userId ||
    !isSupabaseConfigured ||
    !cloudLibraryTableAvailable ||
    typeof window === 'undefined'
  ) {
    return;
  }

  if (cloudSyncTimer !== null) {
    window.clearTimeout(cloudSyncTimer);
  }

  cloudSyncTimer = window.setTimeout(() => {
    cloudSyncTimer = null;
    void performCloudLibraryUpsert(userId);
  }, 1500);
}

/**
 * Sinkron otomatis dua arah: tarik data cloud saat tab kembali aktif/fokus,
 * saat jaringan kembali, dan tiap 2 menit. Jadi buka di HP setelah baca di
 * laptop tetap dapat posisi terbaru.
 */
export function startLibraryCloudAutoSync(userId?: string): () => void {
  if (!userId || typeof window === 'undefined') return () => {};
  const run = () => {
    void pullCloudLibraryState(userId).then(() => {
      void syncNovelsWithCloud(userId);
    });
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') run();
  };
  window.addEventListener('focus', run);
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', onVisible);
  const timer = window.setInterval(run, 120_000);
  return () => {
    window.removeEventListener('focus', run);
    window.removeEventListener('online', run);
    document.removeEventListener('visibilitychange', onVisible);
    window.clearInterval(timer);
  };
}
