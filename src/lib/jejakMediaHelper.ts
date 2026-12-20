import {
  isNovelBookCompleted,
  type NovelProgressSnapshot,
  type StoredNovelSummary,
} from './epubReaderStore';
import {
  isNoisyJejakTitle,
  makeJejakNormKey,
  normalizeJejakBaseTitle,
  type JejakMediaGroupKey,
  type JejakPinnedItem,
} from './jejakPrefs';
import {
  findLocalCatalogCategory,
  findLocalCatalogCover,
} from './mediaCovers';
import { looksLikeMusicTrackTitle } from './mediaLogos';
import type { PublicProfileSnapshot } from './profileMeta';
import type { ImmersionCategory, ImmersionLog } from '../types';

export interface CatalogSlimItem {
  id: string;
  title: string;
  category: ImmersionCategory;
  coverImage?: string;
}

export interface JejakMediaItem {
  key: string;
  group: JejakMediaGroupKey;
  title: string;
  category: ImmersionCategory;
  coverImage?: string;
  sampleNotes?: string;
  completed: boolean;
  progressPct?: number;
  chapterLabel?: string;
  episodeCount?: number;
  totalMinutes: number;
  sessions: number;
  fromReader?: boolean;
  isPinned?: boolean;
  lastActivityTs: number;
}

const WHOLE_SERIES_COMPLETE_RE =
  /(?:^|[\s,.;:!?()[\]#])(tamat|completed?|finished|読了|視聴完了|全話)(?:$|[\s,.;:!?()[\]])/i;
const PARTIAL_UNIT_BEFORE_SELESAI_RE =
  /(?:episode|episodes|ep\.?|eps\.?|bab|chapter|ch\.?|vol\.?|volume|bagian|sesi|part)\s*(?:\d+\s*)?selesai/i;

export function hasJejakCompletionSignal(
  notes?: string | null,
  tags?: string[] | null
): boolean {
  const check = (txt?: string | null) => {
    if (!txt) return false;
    if (WHOLE_SERIES_COMPLETE_RE.test(txt)) return true;
    const stripped = txt.replace(PARTIAL_UNIT_BEFORE_SELESAI_RE, '');
    return /(?:^|[\s,.;:!?()[\]#])selesai(?:$|[\s,.;:!?()[\]])/i.test(stripped);
  };
  if (check(notes)) return true;
  if (Array.isArray(tags)) {
    for (const tag of tags) {
      if (check(tag)) return true;
    }
  }
  return false;
}

export function categoryToJejakGroup(
  category: ImmersionCategory | string
): JejakMediaGroupKey {
  switch (category) {
    case 'light_novel':
    case 'book':
    case 'reading':
      return 'novel';
    case 'anime':
    case 'watching':
      return 'anime';
    case 'manga':
      return 'manga';
    default:
      return 'other';
  }
}

function computeReaderPct(
  currentChapter: number,
  scrollRatio: number,
  chapterCount: number,
  completed: boolean
): number {
  if (completed) return 100;
  if (chapterCount <= 0) return 0;
  const raw =
    ((currentChapter + Math.min(1, Math.max(0, scrollRatio || 0))) /
      chapterCount) *
    100;
  return Math.min(100, Math.max(0, Math.round(raw)));
}

function parseDateTs(raw?: string | number | null): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const t = Date.parse(raw);
    if (Number.isFinite(t)) return t;
  }
  return 0;
}

export function buildJejakMediaList(params: {
  isOwn: boolean;
  catalogItems: CatalogSlimItem[];
  readerBooks: StoredNovelSummary[];
  mirrorBooks: Record<string, NovelProgressSnapshot>;
  watchlistIds: string[];
  watchedEpisodesMap: Record<string, number[]>;
  logs?: ImmersionLog[];
  topMedia?: PublicProfileSnapshot['topMedia'];
  recentLogs?: PublicProfileSnapshot['recentLogs'];
  pinnedItems?: JejakPinnedItem[];
}): { items: JejakMediaItem[]; spamFilteredCount: number } {
  const {
    isOwn,
    catalogItems,
    readerBooks,
    mirrorBooks,
    watchlistIds,
    watchedEpisodesMap,
    logs,
    topMedia,
    recentLogs,
    pinnedItems = [],
  } = params;

  const byKey = new Map<string, JejakMediaItem>();
  const pinnedKeys = new Set(pinnedItems.map((p) => p.key));
  const filteredNoiseKeys = new Set<string>();
  const catalogById = new Map<string, CatalogSlimItem>();
  for (const c of catalogItems) {
    if (c && c.id) catalogById.set(c.id, c);
  }

  const upsert = (incoming: JejakMediaItem) => {
    const existing = byKey.get(incoming.key);
    if (!existing) {
      byKey.set(incoming.key, incoming);
      return;
    }
    const preferIncomingGroup = incoming.fromReader && !existing.fromReader;
    byKey.set(incoming.key, {
      ...existing,
      group: preferIncomingGroup ? incoming.group : existing.group,
      category: preferIncomingGroup ? incoming.category : existing.category,
      title: existing.fromReader
        ? existing.title
        : incoming.fromReader
          ? incoming.title
          : existing.title,
      coverImage: existing.coverImage || incoming.coverImage,
      sampleNotes: incoming.sampleNotes?.includes('[thumb:')
        ? incoming.sampleNotes
        : existing.sampleNotes || incoming.sampleNotes,
      completed: existing.completed || incoming.completed,
      progressPct:
        incoming.progressPct !== undefined
          ? Math.max(existing.progressPct ?? 0, incoming.progressPct)
          : existing.progressPct,
      chapterLabel: existing.chapterLabel || incoming.chapterLabel,
      episodeCount:
        Math.max(existing.episodeCount ?? 0, incoming.episodeCount ?? 0) ||
        undefined,
      totalMinutes: Math.max(existing.totalMinutes, incoming.totalMinutes),
      sessions: Math.max(existing.sessions, incoming.sessions),
      fromReader: Boolean(existing.fromReader || incoming.fromReader),
      isPinned: Boolean(existing.isPinned || incoming.isPinned),
      lastActivityTs: Math.max(existing.lastActivityTs, incoming.lastActivityTs),
    });
  };

  if (isOwn) {
    for (const sb of readerBooks) {
      const cleanTitle = (sb.title || '').trim();
      const key = makeJejakNormKey(cleanTitle);
      if (!key) continue;
      const completed = isNovelBookCompleted(sb);
      const pct = computeReaderPct(
        sb.currentChapter,
        sb.scrollRatio,
        sb.chapterCount,
        completed
      );
      const curBab = Math.min(
        Math.max(1, sb.chapterCount),
        sb.currentChapter + 1
      );
      upsert({
        key,
        group: 'novel',
        title: cleanTitle,
        category: 'light_novel',
        coverImage:
          sb.coverDataUrl || findLocalCatalogCover(cleanTitle) || undefined,
        completed,
        progressPct: pct,
        chapterLabel:
          sb.chapterCount > 0 ? `Bab ${curBab}/${sb.chapterCount}` : undefined,
        totalMinutes: 0,
        sessions: 0,
        fromReader: true,
        lastActivityTs: sb.completedAt || sb.updatedAt || 0,
      });
    }

    for (const snap of Object.values(mirrorBooks)) {
      const cleanTitle = (snap.title || '').trim();
      const key = makeJejakNormKey(cleanTitle);
      if (!key) continue;
      const completed = isNovelBookCompleted(snap);
      const pct = computeReaderPct(
        snap.currentChapter,
        snap.scrollRatio,
        snap.chapterCount,
        completed
      );
      const curBab = Math.min(
        Math.max(1, snap.chapterCount),
        snap.currentChapter + 1
      );
      upsert({
        key,
        group: 'novel',
        title: cleanTitle,
        category: 'light_novel',
        coverImage: findLocalCatalogCover(cleanTitle) || undefined,
        completed,
        progressPct: pct,
        chapterLabel:
          snap.chapterCount > 0
            ? `Bab ${curBab}/${snap.chapterCount}`
            : undefined,
        totalMinutes: 0,
        sessions: 0,
        fromReader: true,
        lastActivityTs: snap.completedAt || snap.updatedAt || 0,
      });
    }

    const libIds = new Set<string>([
      ...watchlistIds,
      ...Object.keys(watchedEpisodesMap),
    ]);
    for (const itemId of libIds) {
      const cat = catalogById.get(itemId);
      if (!cat) continue;
      const key = makeJejakNormKey(cat.title);
      if (!key) continue;
      const eps = watchedEpisodesMap[itemId] ?? [];
      upsert({
        key,
        group: categoryToJejakGroup(cat.category),
        title: cat.title,
        category: cat.category,
        coverImage: findLocalCatalogCover(cat.title) || cat.coverImage || undefined,
        completed: false,
        episodeCount: eps.length > 0 ? eps.length : undefined,
        totalMinutes: 0,
        sessions: 0,
        lastActivityTs: 0,
      });
    }
  }

  const logRows: Array<{
    title: string;
    category: ImmersionCategory;
    duration_minutes: number;
    logged_date: string;
    notes: string | null;
    tags?: string[] | null;
  }> =
    logs && logs.length > 0
      ? logs
      : recentLogs && recentLogs.length > 0
        ? recentLogs
        : [];

  if (logRows.length > 0) {
    const logAgg = new Map<
      string,
      {
        title: string;
        category: ImmersionCategory;
        minutes: number;
        sessions: number;
        sampleNotes: string;
        completedHint: boolean;
        lastTs: number;
      }
    >();
    const epNumbersByKey = new Map<string, Set<number>>();

    for (const row of logRows) {
      const rawTitle = (row.title || '').trim();
      if (!rawTitle) continue;
      const baseTitle = normalizeJejakBaseTitle(rawTitle) || rawTitle;
      const key = makeJejakNormKey(baseTitle);
      if (!key) continue;

      // Filter noisy app/browser/login spam unless user explicitly pinned it
      if (!pinnedKeys.has(key) && isNoisyJejakTitle(baseTitle)) {
        filteredNoiseKeys.add(key);
        continue;
      }

      const epMatch = /(?:episode|ep\.?|eps\.?)\s*(\d+)/i.exec(rawTitle);
      if (epMatch) {
        const epNum = Number(epMatch[1]);
        if (Number.isFinite(epNum) && epNum > 0) {
          const set = epNumbersByKey.get(key) ?? new Set<number>();
          set.add(epNum);
          epNumbersByKey.set(key, set);
        }
      }

      const catFromCatalog = findLocalCatalogCategory(baseTitle) as
        | ImmersionCategory
        | null;
      const isMusicTrack =
        !catFromCatalog &&
        (row.category === 'anime' ||
          row.category === 'video' ||
          row.category === 'lainnya') &&
        looksLikeMusicTrackTitle(baseTitle, row.notes);
      const resolvedCat: ImmersionCategory =
        row.category === 'lainnya' && catFromCatalog
          ? catFromCatalog
          : isMusicTrack
            ? 'audio'
            : row.category;

      const prev = logAgg.get(key);
      const rowTs = parseDateTs(row.logged_date);
      const rowCompleted = hasJejakCompletionSignal(row.notes, row.tags);
      const noteStr = row.notes ?? '';
      if (!prev) {
        logAgg.set(key, {
          title: baseTitle,
          category: resolvedCat,
          minutes: Math.max(0, row.duration_minutes || 0),
          sessions: 1,
          sampleNotes: noteStr,
          completedHint: rowCompleted,
          lastTs: rowTs,
        });
      } else {
        prev.minutes += Math.max(0, row.duration_minutes || 0);
        prev.sessions += 1;
        if (noteStr.includes('[thumb:') || (!prev.sampleNotes && noteStr)) {
          prev.sampleNotes = noteStr;
        }
        if (rowCompleted) prev.completedHint = true;
        if (rowTs > prev.lastTs) prev.lastTs = rowTs;
      }
    }

    for (const [key, agg] of logAgg.entries()) {
      const epSet = epNumbersByKey.get(key);
      const existing = byKey.get(key);
      if (existing) {
        byKey.set(key, {
          ...existing,
          totalMinutes: agg.minutes,
          sessions: agg.sessions,
          sampleNotes: agg.sampleNotes.includes('[thumb:')
            ? agg.sampleNotes
            : existing.sampleNotes || agg.sampleNotes,
          completed: existing.completed || agg.completedHint,
          episodeCount:
            Math.max(existing.episodeCount ?? 0, epSet?.size ?? 0) || undefined,
          lastActivityTs: Math.max(existing.lastActivityTs, agg.lastTs),
        });
      } else {
        upsert({
          key,
          group: categoryToJejakGroup(agg.category),
          title: agg.title,
          category: agg.category,
          coverImage: findLocalCatalogCover(agg.title) || undefined,
          sampleNotes: agg.sampleNotes,
          completed: agg.completedHint,
          episodeCount: epSet && epSet.size > 0 ? epSet.size : undefined,
          totalMinutes: agg.minutes,
          sessions: agg.sessions,
          lastActivityTs: agg.lastTs,
        });
      }
    }
  }

  if (topMedia && topMedia.length > 0) {
    for (const tm of topMedia) {
      const baseTitle = normalizeJejakBaseTitle(tm.title) || tm.title.trim();
      const key = makeJejakNormKey(baseTitle);
      if (!key) continue;
      if (!pinnedKeys.has(key) && isNoisyJejakTitle(baseTitle)) {
        filteredNoiseKeys.add(key);
        continue;
      }
      const catFromCatalog = findLocalCatalogCategory(baseTitle) as
        | ImmersionCategory
        | null;
      const isMusicTrack =
        !catFromCatalog &&
        (tm.category === 'anime' ||
          tm.category === 'video' ||
          tm.category === 'lainnya') &&
        looksLikeMusicTrackTitle(baseTitle, undefined);
      const resolvedCat: ImmersionCategory =
        tm.category === 'lainnya' && catFromCatalog
          ? catFromCatalog
          : isMusicTrack
            ? 'audio'
            : tm.category;
      upsert({
        key,
        group: categoryToJejakGroup(resolvedCat),
        title: baseTitle,
        category: resolvedCat,
        coverImage: findLocalCatalogCover(baseTitle) || undefined,
        completed: false,
        totalMinutes: Math.max(0, tm.totalMinutes || 0),
        sessions: Math.max(0, tm.sessions || 0),
        lastActivityTs: 0,
      });
    }
  }

  // Merge user-pinned catalog items so users can display ANY Anime/Novel/Manga manually
  for (const p of pinnedItems) {
    if (!p?.key || !p?.title) continue;
    upsert({
      key: p.key,
      group: p.group,
      title: p.title,
      category: p.category,
      coverImage: p.coverImage || findLocalCatalogCover(p.title) || undefined,
      completed: false,
      totalMinutes: 0,
      sessions: 0,
      isPinned: true,
      lastActivityTs: 0,
    });
  }

  const list = Array.from(byKey.values());
  list.sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? -1 : 1;
    if ((b.progressPct ?? -1) !== (a.progressPct ?? -1)) {
      return (b.progressPct ?? -1) - (a.progressPct ?? -1);
    }
    if (b.lastActivityTs !== a.lastActivityTs) {
      return b.lastActivityTs - a.lastActivityTs;
    }
    if (b.totalMinutes !== a.totalMinutes) {
      return b.totalMinutes - a.totalMinutes;
    }
    return a.title.localeCompare(b.title);
  });

  return { items: list, spamFilteredCount: filteredNoiseKeys.size };
}
