import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Clapperboard,
  Compass,
  Film,
  Images,
  Settings,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  fetchFeedReactions,
  fetchFeedReplyCounts,
  fetchUserFeedPosts,
  type FeedPost,
  type FeedReactionMap,
} from '../lib/feedPosts';
import {
  listStoredNovelBooks,
  loadNovelProgressMirror,
  type StoredNovelSummary,
} from '../lib/epubReaderStore';
import {
  LIBRARY_DATA_CHANGED_EVENT,
  loadUserWatchlist,
  loadWatchedEpisodesMap,
} from '../lib/mediaCinematicDetails';
import {
  buildJejakMediaList,
  type CatalogSlimItem,
  type JejakMediaItem,
} from '../lib/jejakMediaHelper';
import {
  loadJejakPrefs,
  PHILIA_JEJAK_PREFS_UPDATED_EVENT,
  type JejakImmersionPrefs,
  type JejakMediaGroupKey,
} from '../lib/jejakPrefs';
import { useCatalog } from '../lib/catalogLoader';
import type { PublicProfileSnapshot } from '../lib/profileMeta';
import { getCategoryMeta, type ImmersionLog } from '../types';
import { FeedPostTile } from './FeedPostTile';
import { MediaCover } from './MediaCover';
import { ProfilePreviewProvider } from './ProfilePreviewProvider';

type GalleryFilter = 'all' | JejakMediaGroupKey | 'feed';

interface FeedGalleryProps {
  userId: string;
  isOwn?: boolean;
  limit?: number;
  title?: string;
  logs?: ImmersionLog[];
  topMedia?: PublicProfileSnapshot['topMedia'];
  recentLogs?: PublicProfileSnapshot['recentLogs'];
  onOpenFeed?: () => void;
  onUpload?: () => void;
  onOpenDisplaySettings?: () => void;
}

function formatMinutesCompact(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded <= 0) return '';
  if (rounded < 60) return `${rounded} mnt`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m > 0 ? `${h}j ${m}m` : `${h} jam`;
}

const GROUP_META: Record<
  JejakMediaGroupKey,
  {
    label: string;
    pillLabel: string;
    icon: React.FC<{ className?: string }>;
  }
> = {
  novel: { label: 'Novel & Buku', pillLabel: 'Novel', icon: BookOpen },
  anime: { label: 'Anime', pillLabel: 'Anime', icon: Clapperboard },
  manga: { label: 'Manga', pillLabel: 'Manga', icon: Compass },
  other: { label: 'Media Lainnya', pillLabel: 'Lainnya', icon: Film },
};

/**
 * Jejak Immersion di halaman profil: menampilkan media pilihan pengguna
 * (diatur di Pengaturan -> Tampilan Jejak Immersion) + Feed Post dengan rapi.
 */
export const FeedGallery: React.FC<FeedGalleryProps> = ({
  userId,
  isOwn = false,
  limit = 18,
  title = 'Jejak Immersion',
  logs,
  topMedia,
  recentLogs,
  onOpenFeed,
  onUpload,
  onOpenDisplaySettings,
}) => {
  const navigate = useNavigate();
  const { items: catalogItems } = useCatalog<CatalogSlimItem>(true);

  const [prefs, setPrefs] = useState<JejakImmersionPrefs>(() =>
    loadJejakPrefs(userId)
  );
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [reactions, setReactions] = useState<FeedReactionMap>({});
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [readerBooks, setReaderBooks] = useState<StoredNovelSummary[]>([]);
  const [mirrorBooks, setMirrorBooks] = useState<
    ReturnType<typeof loadNovelProgressMirror>
  >({});
  const [watchlistIds, setWatchlistIds] = useState<string[]>([]);
  const [watchedEpisodesMap, setWatchedEpisodesMap] = useState<
    Record<string, number[]>
  >({});
  const [activeFilter, setActiveFilter] = useState<GalleryFilter>('all');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {}
  );

  useEffect(() => {
    setPrefs(loadJejakPrefs(userId));
    const sync = () => setPrefs(loadJejakPrefs(userId));
    window.addEventListener(PHILIA_JEJAK_PREFS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PHILIA_JEJAK_PREFS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  const loadPosts = useCallback(async () => {
    setLoadingPosts(true);
    try {
      const rows = await fetchUserFeedPosts(userId, limit);
      const counts = await fetchFeedReplyCounts(rows.map((row) => row.id));
      const withCounts = rows.map((row) => ({
        ...row,
        replyCount: counts[row.id] ?? row.replyCount,
      }));
      setPosts(withCounts);
      setReactions(
        await fetchFeedReactions(withCounts.map((row) => row.id))
      );
    } finally {
      setLoadingPosts(false);
    }
  }, [userId, limit]);

  const loadLocalLibrary = useCallback(async () => {
    if (!isOwn) {
      setReaderBooks([]);
      setMirrorBooks({});
      setWatchlistIds([]);
      setWatchedEpisodesMap({});
      return;
    }
    try {
      const books = await listStoredNovelBooks();
      setReaderBooks(books);
    } catch {
      setReaderBooks([]);
    }
    setMirrorBooks(loadNovelProgressMirror());
    setWatchlistIds(loadUserWatchlist());
    setWatchedEpisodesMap(loadWatchedEpisodesMap());
  }, [isOwn]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  useEffect(() => {
    void loadLocalLibrary();
    if (!isOwn) return;
    const onChanged = () => {
      void loadLocalLibrary();
    };
    window.addEventListener(LIBRARY_DATA_CHANGED_EVENT, onChanged);
    window.addEventListener('storage', onChanged);
    return () => {
      window.removeEventListener(LIBRARY_DATA_CHANGED_EVENT, onChanged);
      window.removeEventListener('storage', onChanged);
    };
  }, [isOwn, loadLocalLibrary]);

  const allMediaItems = useMemo<JejakMediaItem[]>(() => {
    return buildJejakMediaList({
      isOwn,
      catalogItems,
      readerBooks,
      mirrorBooks,
      watchlistIds,
      watchedEpisodesMap,
      logs,
      topMedia,
      recentLogs,
      pinnedItems: isOwn ? prefs.pinnedItems : [],
    }).items;
  }, [
    catalogItems,
    isOwn,
    logs,
    mirrorBooks,
    prefs.pinnedItems,
    readerBooks,
    recentLogs,
    topMedia,
    watchlistIds,
    watchedEpisodesMap,
  ]);

  const effectivePrefs: JejakImmersionPrefs = isOwn
    ? prefs
    : {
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

  const visibleGroups = useMemo(() => {
    const out: Record<JejakMediaGroupKey, JejakMediaItem[]> = {
      novel: [],
      anime: [],
      manga: [],
      other: [],
    };
    const isManual = effectivePrefs.selectionMode === 'manual';
    const selectedSet = new Set(effectivePrefs.selectedKeys);
    const hiddenSet = new Set(effectivePrefs.hiddenKeys);

    for (const item of allMediaItems) {
      if (isManual) {
        if (!selectedSet.has(item.key)) continue;
      } else {
        if (hiddenSet.has(item.key)) continue;
        if (effectivePrefs.onlyCompleted && !item.completed) continue;
        if (item.group === 'novel' && !effectivePrefs.showNovel) continue;
        if (item.group === 'anime' && !effectivePrefs.showAnime) continue;
        if (item.group === 'manga' && !effectivePrefs.showManga) continue;
        if (item.group === 'other' && !effectivePrefs.showOther) continue;
      }
      out[item.group].push(item);
    }
    return out;
  }, [allMediaItems, effectivePrefs]);

  const visiblePosts = effectivePrefs.showFeed ? posts : [];
  const visibleMediaCount =
    visibleGroups.novel.length +
    visibleGroups.anime.length +
    visibleGroups.manga.length +
    visibleGroups.other.length;
  const visibleCompletedCount =
    visibleGroups.novel.filter((i) => i.completed).length +
    visibleGroups.anime.filter((i) => i.completed).length +
    visibleGroups.manga.filter((i) => i.completed).length +
    visibleGroups.other.filter((i) => i.completed).length;

  const openInFeed = (post: FeedPost) => {
    onOpenFeed?.();
    navigate(
      `/dashboard?tab=feed&post=${encodeURIComponent(post.id)}&u=${encodeURIComponent(post.userId)}`
    );
  };

  const handleUploadClick = () => {
    if (onUpload) onUpload();
    else navigate('/dashboard?tab=feed');
  };

  const totalVisible = visibleMediaCount + visiblePosts.length;

  const renderMediaCard = (item: JejakMediaItem) => {
    const meta = getCategoryMeta(item.category);
    const statParts: string[] = [];
    if (item.chapterLabel) {
      statParts.push(
        item.completed
          ? 'Tamat · 100%'
          : `${item.chapterLabel} · ${item.progressPct ?? 0}%`
      );
    } else if (item.episodeCount && item.episodeCount > 0) {
      statParts.push(`${item.episodeCount} ep`);
    }
    const timeStr = formatMinutesCompact(item.totalMinutes);
    if (timeStr) statParts.push(timeStr);
    if (item.sessions > 0 && !item.chapterLabel) {
      statParts.push(`${item.sessions} sesi`);
    }
    if (statParts.length === 0) {
      statParts.push(item.completed ? 'Tamat / Selesai' : meta.shortLabel);
    }

    return (
      <div
        key={item.key}
        data-testid={`jejak-media-card-${item.group}`}
        data-completed={item.completed ? 'true' : 'false'}
        onClick={() => {
          if (item.fromReader && isOwn) {
            navigate('/dashboard?tab=library');
          }
        }}
        role={item.fromReader && isOwn ? 'button' : undefined}
        tabIndex={item.fromReader && isOwn ? 0 : undefined}
        onKeyDown={(e) => {
          if (
            item.fromReader &&
            isOwn &&
            (e.key === 'Enter' || e.key === ' ')
          ) {
            e.preventDefault();
            navigate('/dashboard?tab=library');
          }
        }}
        className={`group rounded-xl bg-slate-50 border border-slate-200/80 overflow-hidden flex flex-col transition hover:-translate-y-0.5 hover:border-rose-300 ${
          item.fromReader && isOwn ? 'cursor-pointer' : ''
        }`}
      >
        <div
          className={`relative w-full overflow-hidden bg-[var(--bg-surface,#1e1f20)] ${
            item.group === 'other' ? 'aspect-square' : 'aspect-[2/3]'
          }`}
        >
          <MediaCover
            title={item.title}
            category={item.category}
            coverImage={item.coverImage}
            source={item.sampleNotes}
            className="w-full h-full"
          />

          {item.completed && (
            <span
              data-testid="jejak-completed-badge"
              className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-[#131314]/85 text-white text-[9.5px] font-extrabold inline-flex items-center gap-0.5 shadow-sm"
            >
              <Check className="w-2.5 h-2.5 stroke-[3]" />
              <span>{item.group === 'novel' ? 'Tamat' : 'Selesai'}</span>
            </span>
          )}

          {typeof item.progressPct === 'number' && (
            <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/35">
              <div
                className={`h-full transition-all ${
                  item.completed ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))]' : 'bg-violet-400'
                }`}
                style={{
                  width: `${Math.min(100, Math.max(0, item.progressPct))}%`,
                }}
              />
            </div>
          )}
        </div>

        <div className="p-2.5 flex flex-col gap-0.5 min-w-0">
          <div
            className="text-[11.5px] font-bold text-slate-900 line-clamp-2 leading-snug"
            title={item.title}
          >
            {item.title}
          </div>
          <div className="text-[10px] font-medium text-slate-500 truncate">
            {statParts.join(' · ')}
          </div>
        </div>
      </div>
    );
  };

  const renderShelf = (group: JejakMediaGroupKey, items: JejakMediaItem[]) => {
    if (items.length === 0) return null;
    const meta = GROUP_META[group];
    const Icon = meta.icon;
    const limitPerGroup = effectivePrefs.maxItemsPerGroup;
    const isExpanded = Boolean(expandedGroups[group]);
    const displayItems =
      limitPerGroup > 0 && !isExpanded && activeFilter === 'all'
        ? items.slice(0, limitPerGroup)
        : items;
    const hasMore =
      limitPerGroup > 0 && activeFilter === 'all' && items.length > limitPerGroup;

    return (
      <div
        key={group}
        data-testid={`jejak-shelf-${group}`}
        className="space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Icon className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <h4 className="text-xs font-extrabold text-slate-900 tracking-tight truncate">
              {meta.label}
            </h4>
            <span className="text-[10.5px] font-mono text-slate-500">
              {items.length}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {hasMore && (
              <button
                type="button"
                onClick={() =>
                  setExpandedGroups((prev) => ({
                    ...prev,
                    [group]: !prev[group],
                  }))
                }
                className="text-[10.5px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
              >
                {isExpanded ? 'Ringkas' : `Lihat semua (${items.length})`}
              </button>
            )}
            {group === 'novel' && isOwn && (
              <button
                type="button"
                onClick={() => navigate('/dashboard?tab=library')}
                className="text-[10.5px] font-bold text-rose-600 hover:underline cursor-pointer"
              >
                Library
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {displayItems.map(renderMediaCard)}
        </div>
      </div>
    );
  };

  const renderFeedShelf = () => {
    if (!effectivePrefs.showFeed) return null;
    if (visiblePosts.length === 0 && !isOwn) return null;
    return (
      <div data-testid="jejak-shelf-feed" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Images className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <h4 className="text-xs font-extrabold text-slate-900 tracking-tight">
              Feed Post
            </h4>
            <span className="text-[10.5px] font-mono text-slate-500">
              {visiblePosts.length}
            </span>
          </div>
        </div>

        {loadingPosts ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-44 rounded-xl bg-slate-100 animate-pulse"
              />
            ))}
          </div>
        ) : visiblePosts.length === 0 ? (
          <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
            <p className="text-[11px] text-slate-500">
              Belum ada screenshot sesi di tab <b>Feed</b>.
            </p>
            {isOwn && (
              <button
                type="button"
                onClick={handleUploadClick}
                className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[10.5px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white transition cursor-pointer"
              >
                + Upload Jejak
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visiblePosts.map((post) => (
              <FeedPostTile
                key={post.id}
                post={post}
                reactions={reactions[post.id] ?? []}
                onOpen={openInFeed}
              />
            ))}
          </div>
        )}
      </div>
    );
  };

  if (loadingPosts && visibleMediaCount === 0) {
    return (
      <div className="card-pro p-5 space-y-3 mt-4">
        <div className="h-4 w-32 rounded bg-slate-100 animate-pulse" />
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="aspect-[2/3] rounded-xl bg-slate-100 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (totalVisible === 0 && !isOwn) return null;

  const filterPills: Array<{ id: GalleryFilter; label: string }> = [
    { id: 'all', label: `Semua (${totalVisible})` },
    ...(visibleGroups.novel.length > 0
      ? [{ id: 'novel' as const, label: `Novel (${visibleGroups.novel.length})` }]
      : []),
    ...(visibleGroups.anime.length > 0
      ? [{ id: 'anime' as const, label: `Anime (${visibleGroups.anime.length})` }]
      : []),
    ...(visibleGroups.manga.length > 0
      ? [{ id: 'manga' as const, label: `Manga (${visibleGroups.manga.length})` }]
      : []),
    ...(visibleGroups.other.length > 0
      ? [
          {
            id: 'other' as const,
            label: `Lainnya (${visibleGroups.other.length})`,
          },
        ]
      : []),
    ...(effectivePrefs.showFeed && (visiblePosts.length > 0 || isOwn)
      ? [{ id: 'feed' as const, label: `Feed (${visiblePosts.length})` }]
      : []),
  ];

  const effectiveFilter = filterPills.some((p) => p.id === activeFilter)
    ? activeFilter
    : 'all';

  return (
    <ProfilePreviewProvider>
      <div
        data-testid="jejak-immersion-section"
        className="card-pro p-5 space-y-4 mt-4"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-600">
              <Images className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">{title}</h3>
              <p className="text-[11px] text-slate-500">
                {totalVisible > 0
                  ? `${visibleMediaCount} media${
                      visibleCompletedCount > 0
                        ? ` · ${visibleCompletedCount} tamat`
                        : ''
                    }${
                      effectivePrefs.showFeed
                        ? ` · ${visiblePosts.length} feed post`
                        : ''
                    }`
                  : 'Belum ada media yang ditampilkan'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isOwn && (
              <button
                type="button"
                data-testid="jejak-open-settings"
                onClick={() => {
                  if (onOpenDisplaySettings) onOpenDisplaySettings();
                  else navigate('/settings');
                }}
                className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-700 hover:border-rose-300 inline-flex items-center gap-1 transition cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Atur Tampilan</span>
              </button>
            )}
            {isOwn && effectivePrefs.showFeed && (
              <button
                type="button"
                onClick={handleUploadClick}
                className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition cursor-pointer"
              >
                + Upload Jejak
              </button>
            )}
          </div>
        </div>

        {/* Clean split filter pills (only enabled categories) */}
        {totalVisible > 0 && filterPills.length > 2 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {filterPills.map((pill) => {
              const active = effectiveFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  data-testid={`jejak-filter-${pill.id}`}
                  onClick={() => setActiveFilter(pill.id)}
                  className={`px-2.5 py-1 rounded-full border text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? 'bg-rose-600 border-rose-500 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        )}

        {totalVisible === 0 ? (
          <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-6 text-center space-y-1.5">
            <Sparkles className="w-6 h-6 text-rose-500 mx-auto" />
            <p className="text-xs font-semibold text-slate-700">
              {effectivePrefs.selectionMode === 'manual' &&
              effectivePrefs.selectedKeys.length === 0
                ? 'Belum ada judul yang dipilih.'
                : 'Belum ada jejak media sesuai pengaturanmu.'}
            </p>
            <p className="text-[11px] text-slate-500">
              {effectivePrefs.selectionMode === 'manual' &&
              effectivePrefs.selectedKeys.length === 0
                ? 'Klik Atur Tampilan untuk memilih Anime, Novel, dan Manga yang mau tampil di profil.'
                : 'Atur kategori atau judul yang mau ditampilkan lewat Edit Profil → Tampilan Media.'}
            </p>
          </div>
        ) : effectiveFilter === 'all' ? (
          <div className="space-y-5">
            {renderShelf('novel', visibleGroups.novel)}
            {renderShelf('anime', visibleGroups.anime)}
            {renderShelf('manga', visibleGroups.manga)}
            {renderShelf('other', visibleGroups.other)}
            {renderFeedShelf()}
          </div>
        ) : effectiveFilter === 'feed' ? (
          renderFeedShelf()
        ) : (
          renderShelf(effectiveFilter, visibleGroups[effectiveFilter])
        )}
      </div>
    </ProfilePreviewProvider>
  );
};
