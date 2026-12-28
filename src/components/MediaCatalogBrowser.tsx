import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Home,
  Library,
  Loader2,
  Play,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useCatalog } from '../lib/catalogLoader';
import { useAuth } from '../context/AuthContext';
import {
  getUniversalDirectSearchPortals,
  isContentNsfwOrHentai,
  searchLiveCatalogMedia,
} from '../lib/liveCatalogSearch';
import {
  getCatalogMediaDestinations,
  type EpubMoeVolume,
} from '../lib/mediaLinks';
import {
  getLastOpenedNovelKey,
  listStoredNovelBooks,
  requestPersistentLibraryStorage,
  setLastOpenedNovelKey,
  type StoredNovelSummary,
} from '../lib/epubReaderStore';
import {
  LIBRARY_DATA_CHANGED_EVENT,
  fetchEnrichedCinematicMedia,
  loadUserWatchlist,
  loadWatchedEpisodesMap,
  toggleUserWatchlistItem,
  toggleWatchedEpisode,
  type EnrichedCinematicMedia,
} from '../lib/mediaCinematicDetails';
import {
  pullCloudLibraryState,
  scheduleCloudLibraryPush,
} from '../lib/libraryCloudSync';
import { resolveCoverUrl, toRomajiTitle } from '../lib/mediaCovers';
import {
  JapaneseNovelReaderModal,
  type NovelReaderTarget,
} from './JapaneseNovelReaderModal';
import { MediaCover } from './MediaCover';
import { EpubMoeSearchPanel } from './EpubMoeSearchPanel';
import {
  copyTextToClipboard,
  stripRomajiParenthetical,
} from '../lib/epubMoeSearch';
import { getCategoryMeta, type PrimaryMediaCategory } from '../types';

export type CatalogSection =
  | 'Semua'
  | 'Novels'
  | 'Anime'
  | 'Manga'
  | 'Visual Novels'
  | 'Video Games'
  | 'Drama & TV'
  | 'YouTube'
  | 'VTubers'
  | 'Podcasts';

export type DifficultyTier =
  | 'all'
  | 'Very Easy'
  | 'Easy'
  | 'Medium'
  | 'Hard'
  | 'Very Hard';

export interface BettermelonLanguageStats {
  jlptLevel?: string;
  bmDifficulty?: string;
  bmScore?: string;
  wordCount?: number;
  uniqueWords?: number;
  uniqueKanji?: number;
  speechSpeed?: number;
  speechDuration?: string;
}

export interface SheetCatalogItem {
  id: string;
  section: Exclude<CatalogSection, 'Semua'>;
  category: PrimaryMediaCategory;
  ranking: string;
  difficultyTier: string;
  title: string;
  difficultyExplanation: string;
  description: string;
  exampleVideo?: string;
  coverImage?: string;
  suggestedMinutes: number;
  romajiTitle?: string;
  anilistId?: number;
  epubMoeMd5?: string;
  epubMoeVolumes?: EpubMoeVolume[];
  mangadexId?: string;
  sourceUrl?: string;
  sampleUrl?: string;
  directUrl?: string;
  watchUrl?: string;
  downloadUrl?: string;
  bmStats?: BettermelonLanguageStats;
  isNsfw?: boolean;
}

const PENDING_EPISODE_KEY = 'philia_pending_episode_v1';

interface PendingEpisode {
  itemId: string;
  ep: number;
  minutes: number;
  startedAt: number;
}

function savePendingEpisode(pending: PendingEpisode) {
  try {
    localStorage.setItem(PENDING_EPISODE_KEY, JSON.stringify(pending));
  } catch {
    // ignore storage error
  }
}

function loadPendingEpisode(): PendingEpisode | null {
  try {
    const raw = localStorage.getItem(PENDING_EPISODE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingEpisode;
    if (!parsed?.itemId || !parsed.ep || !parsed.startedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearPendingEpisode() {
  try {
    localStorage.removeItem(PENDING_EPISODE_KEY);
  } catch {
    // ignore
  }
}

const SECTION_ORDER: CatalogSection[] = [
  'Semua',
  'Anime',
  'Novels',
  'Manga',
  'Visual Novels',
  'Video Games',
  'Drama & TV',
  'YouTube',
  'VTubers',
  'Podcasts',
];

const DIFFICULTY_FILTERS: Array<{ id: DifficultyTier; label: string }> = [
  { id: 'all', label: 'Semua Level' },
  { id: 'Very Easy', label: 'Beginner • N5' },
  { id: 'Easy', label: 'Easy • N4' },
  { id: 'Medium', label: 'Average • N3' },
  { id: 'Hard', label: 'Hard • N2' },
  { id: 'Very Hard', label: 'Expert / Insane • N1' },
];

function getTierDotColor(tier: string): string {
  switch (tier) {
    case 'Very Easy':
      return '#6ee7b7';
    case 'Easy':
      return '#7dd3fc';
    case 'Medium':
      return '#fcd34d';
    case 'Hard':
      return '#fda4af';
    case 'Very Hard':
      return '#fb7185';
    default:
      return '#a1a1aa';
  }
}

function formatCompactTierLabel(item: SheetCatalogItem): string {
  if (item.bmStats?.jlptLevel) {
    const lvl = String(item.bmStats.jlptLevel).trim();
    return lvl.toUpperCase().startsWith('N') ? lvl.toUpperCase() : `N${lvl}`;
  }
  const m = String(item.ranking || '').match(/N[1-5]/i);
  if (m) return m[0].toUpperCase();
  return item.ranking;
}

interface MediaCatalogBrowserProps {
  onStartMedia: (
    title: string,
    category: PrimaryMediaCategory,
    suggestedMinutes: number,
    characters?: number
  ) => void;
  defaultSection?: CatalogSection;
  pageSize?: number;
  compact?: boolean;
  initialSelectedTitle?: string | null;
  onClearInitialSelected?: () => void;
  onBackToOverview?: () => void;
  onOpenLibrary?: () => void;
  onDetailChange?: (isOpen: boolean) => void;
}

const CATALOG_SECTION_STORAGE_KEY = 'immersiontrack_catalog_section_v2';
const CATALOG_TIER_STORAGE_KEY = 'immersiontrack_catalog_tier_v1';
const CATALOG_DETAIL_ITEM_CACHE_KEY = 'immersiontrack_catalog_detail_item_v1';

export const MediaCatalogBrowser: React.FC<MediaCatalogBrowserProps> = ({
  onStartMedia,
  defaultSection = 'Anime',
  pageSize: customPageSize,
  compact = false,
  initialSelectedTitle = null,
  onClearInitialSelected,
  onBackToOverview,
  onOpenLibrary,
  onDetailChange,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [section, setSection] = useState<CatalogSection>(() => {
    try {
      const saved = sessionStorage.getItem(CATALOG_SECTION_STORAGE_KEY);
      if (saved && SECTION_ORDER.includes(saved as CatalogSection)) {
        return saved as CatalogSection;
      }
    } catch {
      // ignore
    }
    return defaultSection;
  });
  const [tierFilter, setTierFilter] = useState<DifficultyTier>(() => {
    try {
      const saved = sessionStorage.getItem(CATALOG_TIER_STORAGE_KEY);
      if (
        saved &&
        DIFFICULTY_FILTERS.some((f) => f.id === (saved as DifficultyTier))
      ) {
        return saved as DifficultyTier;
      }
    } catch {
      // ignore
    }
    return 'all';
  });
  const [onlyWatchlist, setOnlyWatchlist] = useState(false);
  const [watchlistIds, setWatchlistIds] = useState<string[]>(loadUserWatchlist);
  const [watchedEpisodesMap, setWatchedEpisodesMap] = useState<
    Record<string, number[]>
  >(loadWatchedEpisodesMap);

  const [searchQuery, setSearchQuery] = useState('');
  const [cachedLiveDetail, setCachedLiveDetail] =
    useState<SheetCatalogItem | null>(() => {
      try {
        const raw = sessionStorage.getItem(CATALOG_DETAIL_ITEM_CACHE_KEY);
        return raw ? (JSON.parse(raw) as SheetCatalogItem) : null;
      } catch {
        return null;
      }
    });

  const [liveResults, setLiveResults] = useState<SheetCatalogItem[]>([]);
  const [searchingLive, setSearchingLive] = useState(false);

  const { user } = useAuth();
  const { items: allItems, loading: loadingCatalog } =
    useCatalog<SheetCatalogItem>();

  const [readerTarget, setReaderTarget] = useState<NovelReaderTarget | null>(
    null
  );
  const [savedNovels, setSavedNovels] = useState<StoredNovelSummary[]>([]);

  const storedBooksMap = useMemo(() => {
    const map: Record<
      string,
      { totalChars: number; currentChapter: number; chapterCount: number }
    > = {};
    for (const item of savedNovels) {
      map[item.storageKey] = {
        totalChars: item.totalChars,
        currentChapter: item.currentChapter,
        chapterCount: item.chapterCount,
      };
    }
    return map;
  }, [savedNovels]);

  const refreshStoredBooks = useCallback(async () => {
    const items = await listStoredNovelBooks();
    setSavedNovels(items);
  }, []);

  useEffect(() => {
    void requestPersistentLibraryStorage();
    void refreshStoredBooks();
  }, [refreshStoredBooks]);

  useEffect(() => {
    if (!user?.id) return;
    void pullCloudLibraryState(user.id).then((pulled) => {
      if (pulled) {
        setWatchlistIds(loadUserWatchlist());
        setWatchedEpisodesMap(loadWatchedEpisodesMap());
        void refreshStoredBooks();
      }
    });
  }, [user?.id, refreshStoredBooks]);

  useEffect(() => {
    const syncLocalViews = () => {
      setWatchlistIds(loadUserWatchlist());
      setWatchedEpisodesMap(loadWatchedEpisodesMap());
      void refreshStoredBooks();
    };
    window.addEventListener(LIBRARY_DATA_CHANGED_EVENT, syncLocalViews);
    return () =>
      window.removeEventListener(LIBRARY_DATA_CHANGED_EVENT, syncLocalViews);
  }, [refreshStoredBooks]);

  const mediaIdFromUrl = searchParams.get('media');

  const selectedDetail = useMemo<SheetCatalogItem | null>(() => {
    if (!mediaIdFromUrl) return null;
    const fromStatic = allItems.find((i) => i.id === mediaIdFromUrl);
    if (fromStatic) return fromStatic;
    const fromLive = liveResults.find((i) => i.id === mediaIdFromUrl);
    if (fromLive) return fromLive;
    if (cachedLiveDetail && cachedLiveDetail.id === mediaIdFromUrl) {
      return cachedLiveDetail;
    }
    return null;
  }, [mediaIdFromUrl, allItems, liveResults, cachedLiveDetail]);

  useEffect(() => {
    onDetailChange?.(Boolean(selectedDetail));
  }, [selectedDetail, onDetailChange]);

  useEffect(() => {
    return () => {
      onDetailChange?.(false);
    };
  }, [onDetailChange]);

  // Deep link dari profil / luar katalog: ?media=<id>&read=1 -> langsung buka Reader Philia.
  const readDeepLink = searchParams.get('read');
  const autoReadOpenedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (readDeepLink !== '1' || !selectedDetail) return;
    if (selectedDetail.section !== 'Novels') return;
    if (autoReadOpenedRef.current.has(selectedDetail.id)) return;
    autoReadOpenedRef.current.add(selectedDetail.id);
    const dest = getCatalogMediaDestinations(selectedDetail);
    setReaderTarget({
      storageKey: `catalog:${selectedDetail.id}`,
      catalogItemId: selectedDetail.id,
      title: selectedDetail.title,
      coverUrl: selectedDetail.coverImage,
      downloadUrl: 'https://epub.moe/',
      volumes: dest.volumes,
    });
  }, [readDeepLink, selectedDetail]);

  const setSelectedDetail = useCallback(
    (item: SheetCatalogItem | null) => {
      if (item) {
        setCachedLiveDetail(item);
        try {
          sessionStorage.setItem(
            CATALOG_DETAIL_ITEM_CACHE_KEY,
            JSON.stringify(item)
          );
        } catch {
          // ignore
        }
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.set('media', item.id);
          return next;
        });
      } else {
        setSearchParams((prev) => {
          if (!prev.has('media')) return prev;
          const next = new URLSearchParams(prev);
          next.delete('media');
          return next;
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [setSearchParams]
  );

  useEffect(() => {
    try {
      sessionStorage.setItem(CATALOG_SECTION_STORAGE_KEY, section);
    } catch {
      // ignore
    }
  }, [section]);

  useEffect(() => {
    try {
      sessionStorage.setItem(CATALOG_TIER_STORAGE_KEY, tierFilter);
    } catch {
      // ignore
    }
  }, [tierFilter]);

  const [enrichedMedia, setEnrichedMedia] =
    useState<EnrichedCinematicMedia | null>(null);
  const [loadingEnriched, setLoadingEnriched] = useState(false);

  const pageSize = customPageSize ?? (compact ? 12 : 24);
  const [visibleLimit, setVisibleLimit] = useState(pageSize);

  // Open initial selected title if passed from Overview
  useEffect(() => {
    if (!initialSelectedTitle || allItems.length === 0) return;
    const norm = initialSelectedTitle.trim().toLowerCase();
    const match = allItems.find(
      (i) =>
        i.title.trim().toLowerCase() === norm ||
        (i.romajiTitle && i.romajiTitle.trim().toLowerCase() === norm)
    );
    if (match) {
      setSelectedDetail(match);
    }
    onClearInitialSelected?.();
  }, [initialSelectedTitle, allItems, onClearInitialSelected, setSelectedDetail]);

  // Fetch rich cinematic details (backdrop banner, score, episodes, cast & seiyuu) when an item is selected
  useEffect(() => {
    if (!selectedDetail) {
      setEnrichedMedia(null);
      return;
    }
    let active = true;
    setLoadingEnriched(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    fetchEnrichedCinematicMedia(selectedDetail)
      .then((res) => {
        if (!active) return;
        setEnrichedMedia(res);
      })
      .finally(() => {
        if (active) setLoadingEnriched(false);
      });

    return () => {
      active = false;
    };
  }, [selectedDetail]);

  // Keyboard shortcuts inside Cinematic Showcase View (Esc / Backspace = Back, P = Play, L = Add to List)
  useEffect(() => {
    if (!selectedDetail || readerTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        setSelectedDetail(null);
      } else if (
        (e.key === 'p' || e.key === 'P') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        const dest = getCatalogMediaDestinations(selectedDetail);
        if (selectedDetail.section === 'Novels') {
          setReaderTarget({
            storageKey: `catalog:${selectedDetail.id}`,
            catalogItemId: selectedDetail.id,
            title: selectedDetail.title,
            coverUrl: selectedDetail.coverImage,
            downloadUrl: 'https://epub.moe/',
            volumes: dest.volumes,
          });
        } else {
          window.open(dest.primary.url, '_blank', 'noopener,noreferrer');
        }
      } else if (
        (e.key === 'l' || e.key === 'L') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        const res = toggleUserWatchlistItem(selectedDetail.id);
        setWatchlistIds(res.list);
        toast.success(
          res.added
            ? `「${selectedDetail.title}」 ditambahkan ke Daftar Saya!`
            : `「${selectedDetail.title}」 dihapus dari Daftar Saya`
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDetail, setSelectedDetail, readerTarget]);

  // Live API Search (AniList Anime/Manga/Novel + VNDB)
  useEffect(() => {
    const clean = searchQuery.trim();
    if (clean.length < 2 || isContentNsfwOrHentai({ text: clean })) {
      setLiveResults([]);
      setSearchingLive(false);
      return;
    }

    let cancelled = false;
    setSearchingLive(true);
    const timer = setTimeout(async () => {
      try {
        const fetched = await searchLiveCatalogMedia(clean, section);
        if (!cancelled) {
          setLiveResults(fetched);
        }
      } catch {
        if (!cancelled) {
          setLiveResults([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingLive(false);
        }
      }
    }, 380);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, section]);

  // Permanent safe items (all NSFW/Hentai/18+ items are strictly excluded)
  const safeCatalogItems = useMemo(() => {
    return allItems.filter(
      (item) =>
        !item.isNsfw &&
        !isContentNsfwOrHentai({
          text: `${item.title} ${item.romajiTitle ?? ''} ${item.description}`,
        })
    );
  }, [allItems]);

  const sectionCounts = useMemo(() => {
    const counts: Record<string, number> = { Semua: safeCatalogItems.length };
    for (const item of safeCatalogItems) {
      counts[item.section] = (counts[item.section] ?? 0) + 1;
    }
    return counts;
  }, [safeCatalogItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q && isContentNsfwOrHentai({ text: q })) {
      return [];
    }

    const localMatched = safeCatalogItems.filter((item) => {
      if (onlyWatchlist && !watchlistIds.includes(item.id)) return false;
      if (section !== 'Semua' && item.section !== section) return false;
      if (tierFilter !== 'all' && item.difficultyTier !== tierFilter)
        return false;
      if (!q) return true;
      const haystack = [
        item.title ?? '',
        item.romajiTitle ?? '',
        item.description ?? '',
        item.difficultyExplanation ?? '',
        item.ranking ?? '',
        item.section ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    if (!q && section === 'Semua') {
      const sectionOrderRank: Record<string, number> = {
        Anime: 0,
        Manga: 1,
        Novels: 2,
        'Visual Novels': 3,
        'Drama & TV': 4,
        'Video Games': 5,
        YouTube: 6,
        VTubers: 7,
        Podcasts: 8,
      };
      localMatched.sort((a, b) => {
        const ra = sectionOrderRank[a.section] ?? 9;
        const rb = sectionOrderRank[b.section] ?? 9;
        return ra - rb;
      });
    }

    if (!q || liveResults.length === 0 || onlyWatchlist) {
      return localMatched;
    }

    const seenAnilist = new Set<number>();
    const seenTitles = new Set<string>();
    for (const item of localMatched) {
      if (item.anilistId) seenAnilist.add(item.anilistId);
      seenTitles.add(item.title.trim().toLowerCase());
    }

    const extraLive = liveResults.filter((item) => {
      if (item.isNsfw) return false;
      if (section !== 'Semua' && item.section !== section) return false;
      if (tierFilter !== 'all' && item.difficultyTier !== tierFilter)
        return false;
      if (item.anilistId && seenAnilist.has(item.anilistId)) return false;
      const norm = item.title.trim().toLowerCase();
      if (seenTitles.has(norm)) return false;
      if (item.anilistId) seenAnilist.add(item.anilistId);
      seenTitles.add(norm);
      return true;
    });

    return [...localMatched, ...extraLive];
  }, [
    safeCatalogItems,
    section,
    tierFilter,
    searchQuery,
    liveResults,
    onlyWatchlist,
    watchlistIds,
  ]);

  const universalPortals = useMemo(() => {
    const portals = getUniversalDirectSearchPortals(searchQuery);
    if (section === 'Semua') return portals;
    const filtered = portals.filter((p) => p.section === section);
    return filtered.length > 0 ? filtered : portals;
  }, [searchQuery, section]);

  const visibleItems = filteredItems.slice(0, visibleLimit);
  const hasMore = visibleLimit < filteredItems.length;

  const handleSelectSection = (nextSection: CatalogSection) => {
    setSection(nextSection);
    setVisibleLimit(pageSize);
  };

  const handleSelectTier = (nextTier: DifficultyTier) => {
    setTierFilter(nextTier);
    setVisibleLimit(pageSize);
  };

  const handleExternalLaunch = (
    title: string,
    siteName: string,
    _category: PrimaryMediaCategory = 'anime',
    _url?: string
  ) => {
    void copyTextToClipboard(stripRomajiParenthetical(title));
    toast.success(`Membuka ${siteName} · ${title}`);
  };

  const handleToggleWatchlist = (item: SheetCatalogItem) => {
    const res = toggleUserWatchlistItem(item.id);
    setWatchlistIds(res.list);
    scheduleCloudLibraryPush(user?.id);
    toast.success(
      res.added
        ? `「${item.title}」 ditambahkan ke Daftar Saya!`
        : `「${item.title}」 dihapus dari Daftar Saya`
    );
  };

  const handleToggleEpisodeWatched = (
    item: SheetCatalogItem,
    epNum: number,
    autoLog = false
  ) => {
    const updated = toggleWatchedEpisode(item.id, epNum);
    setWatchedEpisodesMap((prev) => ({ ...prev, [item.id]: updated }));
    scheduleCloudLibraryPush(user?.id);
    if (autoLog && updated.includes(epNum)) {
      onStartMedia(
        `${item.title} (Episode ${epNum})`,
        item.category,
        item.suggestedMinutes
      );
    }
  };

  // Tandai episode selesai otomatis setelah durasi tontonnya lewat.
  useEffect(() => {
    const checkPendingEpisode = () => {
      const pending = loadPendingEpisode();
      if (!pending) return;
      const elapsedMs = Date.now() - pending.startedAt;
      const neededMs = Math.max(5, pending.minutes) * 60_000 * 0.9;
      if (elapsedMs < neededMs) return;

      const item = allItems.find((entry) => entry.id === pending.itemId);
      if (!item && loadingCatalog) return;
      clearPendingEpisode();
      if (!item) return;

      const watched = loadWatchedEpisodesMap()[item.id] ?? [];
      if (watched.includes(pending.ep)) return;

      handleToggleEpisodeWatched(item, pending.ep, false);
      toast.success(
        `Episode ${pending.ep} ditandai selesai otomatis (${pending.minutes} menit).`
      );
    };

    checkPendingEpisode();
    const timer = window.setInterval(checkPendingEpisode, 30_000);
    const onFocus = () => checkPendingEpisode();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [handleToggleEpisodeWatched, allItems, loadingCatalog]);

  const handleOpenLastOrFirstLibraryBook = () => {
    const lastKey = getLastOpenedNovelKey();
    const matched =
      savedNovels.find((b) => b.storageKey === lastKey) ?? savedNovels[0];
    if (matched) {
      setLastOpenedNovelKey(matched.storageKey);
      setReaderTarget({
        storageKey: matched.storageKey,
        catalogItemId: matched.catalogItemId,
        title: matched.title,
      });
      return;
    }
    setReaderTarget({
      storageKey: 'local:library',
      title: 'Reader Novel EPUB (Support Philia)',
    });
  };

  const handleCopyTitle = async (title: string) => {
    const cleaned = stripRomajiParenthetical(title);
    const ok = await copyTextToClipboard(cleaned);
    if (ok) {
      toast.success(`Judul disalin`);
    } else {
      toast.error('Gagal menyalin judul');
    }
  };

  const openOfficialEpubMoe = async (rawTitle: string) => {
    const cleaned = stripRomajiParenthetical(rawTitle);
    const copied = await copyTextToClipboard(cleaned);
    window.open('https://epub.moe/', '_blank', 'noopener,noreferrer');
    if (copied) {
      toast.success(
        `Judul 「${cleaned}」 disalin — tinggal tempel di Epub.moe lalu unggah .EPUB ke Philia Reader!`,
        { duration: 4500 }
      );
    } else {
      toast('Membuka Epub.moe resmi — salin & cari judul novelnya di sana.');
    }
  };

  const readerModal = readerTarget ? (
    <JapaneseNovelReaderModal
      target={readerTarget}
      userId={user?.id}
      onClose={() => setReaderTarget(null)}
      onLogReadingSession={(title, mins, chars) =>
        onStartMedia(title, 'light_novel', mins, chars)
      }
      onBookLibraryChanged={() => {
        void refreshStoredBooks();
        scheduleCloudLibraryPush(user?.id);
      }}
    />
  ) : null;

  // ============================================================================
  // CINEMATIC SHOWCASE & TIMELINE VIEW (Movy / Netflix Theater Layout)
  // Rendered when user clicks any media item instead of jumping directly out!
  // ============================================================================
  if (selectedDetail) {
    const dest = getCatalogMediaDestinations(selectedDetail);
    const inWatchlist = watchlistIds.includes(selectedDetail.id);
    const watchedEps = watchedEpisodesMap[selectedDetail.id] ?? [];

    const coverUrl =
      enrichedMedia?.coverExtraLarge ||
      resolveCoverUrl(selectedDetail.coverImage);
    const wideBannerUrl =
      enrichedMedia?.bannerImage || enrichedMedia?.widescreenStill || null;

    const scoreDisplay =
      enrichedMedia?.averageScore ??
      (selectedDetail.bmStats?.bmScore
        ? Number(selectedDetail.bmStats.bmScore)
        : 8.6);
    const yearDisplay = enrichedMedia?.seasonYear ?? 2024;
    const totalEpisodes =
      enrichedMedia?.episodes ||
      (selectedDetail.section === 'Anime'
        ? 12
        : selectedDetail.section === 'Drama & TV'
          ? 10
          : 0);
    const durationText =
      selectedDetail.section === 'Anime'
        ? `${enrichedMedia?.durationMinutes ?? selectedDetail.suggestedMinutes}m / eps`
        : `~${selectedDetail.suggestedMinutes}m / sesi`;

    const genresList =
      enrichedMedia?.genres && enrichedMedia.genres.length > 0
        ? enrichedMedia.genres
        : [selectedDetail.section, selectedDetail.ranking];

    const synopsisText =
      selectedDetail.description ||
      enrichedMedia?.synopsisHtml ||
      selectedDetail.difficultyExplanation ||
      'Klik tombol Play di bawah untuk mulai menonton atau membaca konten ini dalam bahasa Jepang asli, lengkap dengan pelacakan durasi otomatis.';

    const playUrl =
      selectedDetail.section === 'Anime' && selectedDetail.anilistId
        ? `https://bettermelon.ru/watch/${selectedDetail.anilistId}/${
            watchedEps.length > 0 ? Math.min(totalEpisodes || 99, Math.max(...watchedEps) + 1) : 1
          }`
        : dest.primary.url;

    const isNovel = selectedDetail.section === 'Novels';
    const isAozoraNovel = Boolean(
      selectedDetail.sourceUrl?.includes('aozora.gr.jp')
    );
    const novelOnlineUrl =
      isAozoraNovel && selectedDetail.sourceUrl
        ? selectedDetail.sourceUrl
        : `https://yomou.syosetu.com/search.php?word=${encodeURIComponent(
            selectedDetail.title
          )}`;

    const downloadOrSecondaryLink = isNovel
      ? 'https://epub.moe/'
      : dest.quickSecondary?.url ||
        dest.alternatives[0]?.url ||
        dest.primary.url;

    const anoboyAlt = dest.alternatives.find(
      (alt) => /anoboy/i.test(alt.siteName) || /anoboy/i.test(alt.url)
    );

    const episodeNumbers =
      totalEpisodes > 0
        ? Array.from({ length: Math.min(totalEpisodes, 48) }, (_, i) => i + 1)
        : [];

    const novelStorageKey = `catalog:${selectedDetail.id}`;
    const hasSavedBook = Boolean(storedBooksMap[novelStorageKey]);
    const backdropSrc = wideBannerUrl || coverUrl;

    const glassCardStyle: React.CSSProperties = {
      backgroundColor: 'color-mix(in srgb, var(--db-surface) 76%, transparent)',
      borderColor: 'var(--db-border)',
    };
    const glassBtnStyle: React.CSSProperties = {
      backgroundColor: 'color-mix(in srgb, var(--db-surface) 80%, transparent)',
      borderColor: 'var(--db-border)',
      color: 'var(--db-ink)',
    };

    return (
      <div className="relative rounded-2xl overflow-hidden bg-[var(--db-bg)] text-[var(--db-ink)] border border-[var(--db-border)] animate-fade-in">
        {/* Ambient Blurred Backdrop Layer */}
        {backdropSrc && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[380px] sm:h-[460px] overflow-hidden"
          >
            <img
              src={backdropSrc}
              alt=""
              className="w-full h-full object-cover object-center scale-110 blur-[28px] opacity-30 dark:opacity-35"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(to bottom, color-mix(in srgb, var(--db-bg) 28%, transparent) 0%, color-mix(in srgb, var(--db-bg) 76%, transparent) 62%, var(--db-bg) 100%)',
              }}
            />
          </div>
        )}

        {/* DEDICATED TOP BACK NAVIGATION BAR */}
        <div
          className="relative z-10 px-3.5 sm:px-6 py-2.5 sm:py-3 backdrop-blur-md border-b border-[var(--db-border)] flex items-center justify-between gap-2"
          style={{
            backgroundColor:
              'color-mix(in srgb, var(--db-surface) 68%, transparent)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              style={glassBtnStyle}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition hover:opacity-85 cursor-pointer shrink-0 backdrop-blur-md"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Kembali ke Katalog</span>
            </button>

            {onBackToOverview && (
              <button
                type="button"
                onClick={onBackToOverview}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-transparent hover:border-[var(--db-border)] text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <Home className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Overview</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {loadingEnriched && (
              <span
                style={glassBtnStyle}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] text-[var(--db-ink-muted)] backdrop-blur-md"
              >
                <Loader2
                  className="w-3.5 h-3.5 animate-spin"
                  style={{ color: 'var(--db-accent)' }}
                />
                <span className="hidden sm:inline">Memuat info...</span>
              </span>
            )}
            <span className="text-[11px] font-medium text-[var(--db-ink-muted)] px-1">
              {selectedDetail.section}
            </span>
          </div>
        </div>

        {/* HERO STAGE */}
        <div className="relative z-10 px-4 sm:px-8 lg:px-10 pt-6 sm:pt-9 pb-7 sm:pb-9 flex flex-col lg:flex-row lg:items-end justify-between gap-6 sm:gap-8">
          <div className="flex flex-col sm:flex-row sm:items-end gap-5 sm:gap-6 max-w-3xl min-w-0">
            {coverUrl && (
              <div className="shrink-0">
                <img
                  src={coverUrl}
                  alt={selectedDetail.title}
                  className="w-28 sm:w-40 aspect-[2/3] object-cover rounded-xl border border-[var(--db-border)] shadow-xl"
                />
              </div>
            )}

            <div className="space-y-3 min-w-0 flex-1">
              {selectedDetail.romajiTitle &&
                selectedDetail.romajiTitle !== selectedDetail.title && (
                  <div
                    className="text-xs font-medium tracking-wide truncate"
                    style={{ color: 'var(--db-accent)' }}
                  >
                    {selectedDetail.romajiTitle}
                  </div>
                )}

              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[var(--db-ink)] leading-[1.15]">
                {toRomajiTitle(selectedDetail.title)}
              </h1>

              {/* Quiet Typographic Metadata Line */}
              <div className="flex items-center gap-2 flex-wrap text-xs sm:text-[13px] text-[var(--db-ink-muted)]">
                <span
                  className="inline-flex items-center gap-1 font-semibold"
                  style={{ color: 'var(--db-ink)' }}
                >
                  <Star
                    className="w-3.5 h-3.5"
                    style={{
                      fill: 'var(--db-accent)',
                      color: 'var(--db-accent)',
                    }}
                  />
                  {scoreDisplay}
                </span>

                <span>·</span>

                {selectedDetail.bmStats?.uniqueKanji ? (
                  <span className="inline-flex items-center gap-1">
                    {selectedDetail.bmStats.uniqueKanji.toLocaleString('id-ID')}{' '}
                    kanji
                  </span>
                ) : enrichedMedia?.popularity ? (
                  <span>↑ {(enrichedMedia.popularity / 1000).toFixed(1)}k</span>
                ) : null}

                <span>·</span>
                <span>{yearDisplay}</span>

                <span>·</span>
                <span>{durationText}</span>

                {totalEpisodes > 0 && (
                  <>
                    <span>·</span>
                    <span>{totalEpisodes} Ep</span>
                  </>
                )}

                <span
                  className="px-2 py-0.5 rounded-md border text-[11px] font-medium text-[var(--db-ink-muted)]"
                  style={{
                    backgroundColor:
                      'color-mix(in srgb, var(--db-surface) 72%, transparent)',
                    borderColor: 'var(--db-border)',
                  }}
                >
                  SUB JP
                </span>

                <span
                  className="px-2 py-0.5 rounded-md border text-[11px] font-medium"
                  style={{
                    backgroundColor:
                      'color-mix(in srgb, var(--db-accent) 12%, transparent)',
                    borderColor:
                      'color-mix(in srgb, var(--db-accent) 32%, transparent)',
                    color: 'var(--db-accent)',
                  }}
                >
                  {selectedDetail.bmStats?.jlptLevel
                    ? `JLPT ${selectedDetail.bmStats.jlptLevel}`
                    : formatCompactTierLabel(selectedDetail)}
                </span>
              </div>

              {/* Genres Row */}
              <div className="text-xs text-[var(--db-ink-muted)] flex items-center gap-1.5 flex-wrap">
                {genresList.map((g, idx) => (
                  <React.Fragment key={g}>
                    {idx > 0 && <span className="opacity-45">·</span>}
                    <span>{g}</span>
                  </React.Fragment>
                ))}
                {enrichedMedia?.studio && (
                  <>
                    <span className="opacity-45">·</span>
                    <span className="text-[var(--db-ink)] font-medium">
                      {enrichedMedia.studio}
                    </span>
                  </>
                )}
              </div>

              {/* Synopsis */}
              <p className="text-xs sm:text-sm text-[var(--db-ink-muted)] leading-relaxed line-clamp-4 max-w-2xl">
                {synopsisText}
              </p>

              {/* Primary & Frosted Secondary Actions */}
              <div className="flex items-center gap-2 flex-wrap pt-1">
                {isNovel ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setReaderTarget({
                          storageKey: novelStorageKey,
                          catalogItemId: selectedDetail.id,
                          title: selectedDetail.title,
                          coverUrl: selectedDetail.coverImage,
                          downloadUrl: downloadOrSecondaryLink,
                          volumes: dest.volumes,
                        })
                      }
                      style={{
                        backgroundColor: 'var(--db-accent)',
                        color: 'var(--db-accent-contrast)',
                      }}
                      className="px-4 sm:px-5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm hover:opacity-90 transition cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4 shrink-0" />
                      <span>
                        {hasSavedBook
                          ? 'Lanjut Baca'
                          : 'Baca di Reader'}
                      </span>
                    </button>

                    <a
                      href={novelOnlineUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        handleExternalLaunch(
                          selectedDetail.title,
                          isAozoraNovel ? 'Aozora Bunko' : 'Syosetu',
                          selectedDetail.category,
                          novelOnlineUrl
                        )
                      }
                      style={glassBtnStyle}
                      className="px-4 py-2.5 rounded-xl border backdrop-blur-md font-medium text-xs sm:text-sm inline-flex items-center gap-2 hover:opacity-85 transition cursor-pointer"
                    >
                      <Globe className="w-4 h-4 shrink-0" />
                      <span>
                        {isAozoraNovel ? 'Aozora Bunko' : 'Syosetu'}
                      </span>
                    </a>
                  </>
                ) : (
                  <a
                    href={playUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      handleExternalLaunch(
                        selectedDetail.title,
                        dest.primary.siteName,
                        selectedDetail.category,
                        playUrl
                      )
                    }
                    style={{
                      backgroundColor: 'var(--db-accent)',
                      color: 'var(--db-accent-contrast)',
                    }}
                    className="px-4 sm:px-5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm hover:opacity-90 transition cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {selectedDetail.section === 'Manga' ? 'Baca' : 'Play'}{' '}
                      {selectedDetail.section === 'Anime' &&
                      watchedEps.length > 0
                        ? `Ep ${Math.min(
                            totalEpisodes || 99,
                            Math.max(...watchedEps) + 1
                          )}`
                        : `(${dest.primary.siteName})`}
                    </span>
                  </a>
                )}

                {anoboyAlt && (
                  <a
                    href={anoboyAlt.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      handleExternalLaunch(
                        selectedDetail.title,
                        anoboyAlt.siteName,
                        selectedDetail.category,
                        anoboyAlt.url
                      )
                    }
                    title={anoboyAlt.description}
                    style={glassBtnStyle}
                    className="px-4 py-2.5 rounded-xl backdrop-blur-md border text-xs sm:text-sm font-medium inline-flex items-center gap-2 hover:opacity-85 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Anoboy (Sub Indo)</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => handleToggleWatchlist(selectedDetail)}
                  style={
                    inWatchlist
                      ? {
                          backgroundColor:
                            'color-mix(in srgb, var(--db-accent) 14%, transparent)',
                          borderColor:
                            'color-mix(in srgb, var(--db-accent) 36%, transparent)',
                          color: 'var(--db-accent)',
                        }
                      : glassBtnStyle
                  }
                  className="px-4 py-2.5 rounded-xl backdrop-blur-md border text-xs sm:text-sm font-medium inline-flex items-center gap-2 hover:opacity-85 transition cursor-pointer"
                >
                  {inWatchlist ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Di Daftar</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      <span>Simpan</span>
                    </>
                  )}
                </button>

                {isNovel ? (
                  <button
                    type="button"
                    onClick={() => {
                      void openOfficialEpubMoe(selectedDetail.title);
                      handleExternalLaunch(
                        selectedDetail.title,
                        'Epub.moe',
                        selectedDetail.category,
                        'https://epub.moe/'
                      );
                    }}
                    style={glassBtnStyle}
                    className="px-4 py-2.5 rounded-xl backdrop-blur-md border text-xs sm:text-sm font-medium inline-flex items-center gap-2 hover:opacity-85 transition cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Epub.moe</span>
                  </button>
                ) : (
                  <a
                    href={downloadOrSecondaryLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      handleExternalLaunch(
                        selectedDetail.title,
                        dest.quickSecondary?.siteName || dest.primary.siteName,
                        selectedDetail.category,
                        downloadOrSecondaryLink
                      )
                    }
                    style={glassBtnStyle}
                    className="px-4 py-2.5 rounded-xl backdrop-blur-md border text-xs sm:text-sm font-medium inline-flex items-center gap-2 hover:opacity-85 transition cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {dest.quickSecondary?.shortLabel || 'Portal Lain'}
                    </span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onStartMedia(
                      selectedDetail.title,
                      selectedDetail.category,
                      selectedDetail.suggestedMinutes
                    )
                  }
                  style={glassBtnStyle}
                  className="px-4 py-2.5 rounded-xl backdrop-blur-md border text-xs sm:text-sm font-medium inline-flex items-center gap-2 hover:opacity-85 transition cursor-pointer"
                >
                  <Clock className="w-4 h-4" />
                  <span>Catat (+{selectedDetail.suggestedMinutes}m)</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* LOWER SECTIONS */}
        <div className="relative z-10 px-4 sm:px-8 lg:px-10 pb-8 pt-6 space-y-8 border-t border-[var(--db-border)]">
          {/* 1. CAST & SEIYUU */}
          {enrichedMedia?.cast && enrichedMedia.cast.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base sm:text-lg font-semibold text-[var(--db-ink)] tracking-tight">
                  Cast &amp; Seiyuu
                </h2>
                <span className="text-xs text-[var(--db-ink-muted)]">
                  {enrichedMedia.cast.length} karakter
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {enrichedMedia.cast.map((c) => (
                  <div
                    key={c.id}
                    style={glassCardStyle}
                    className="group rounded-xl border backdrop-blur-md overflow-hidden transition flex flex-col"
                  >
                    <div className="aspect-[3/4] w-full bg-[var(--db-surface-subtle)] overflow-hidden relative">
                      {c.image ? (
                        <img
                          src={c.image}
                          alt={c.name}
                          loading="lazy"
                          className="w-full h-full object-cover object-top group-hover:scale-105 transition duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[var(--db-ink-faint)] text-xs">
                          No Image
                        </div>
                      )}
                    </div>
                    <div className="p-2.5 space-y-0.5 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="text-xs font-semibold text-[var(--db-ink)] truncate">
                          {c.nativeName || c.name}
                        </div>
                        {c.nativeName && c.name !== c.nativeName && (
                          <div className="text-[11px] text-[var(--db-ink-muted)] truncate">
                            {c.name}
                          </div>
                        )}
                      </div>
                      {(c.voiceActorNative || c.voiceActorName) && (
                        <div className="pt-1 text-[11px] text-[var(--db-ink-muted)] truncate">
                          CV: {c.voiceActorNative || c.voiceActorName}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. TIMELINE EPISODE / VOLUME */}
          <div className="space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-[var(--db-ink)] tracking-tight">
                  {selectedDetail.section === 'Anime' ||
                  selectedDetail.section === 'Drama & TV'
                    ? `Episode (${watchedEps.length}/${totalEpisodes || 12})`
                    : dest.volumes && dest.volumes.length > 0
                      ? `Volume Novel (${dest.volumes.length})`
                      : 'Sumber & Akses'}
                </h2>
                <p className="text-xs text-[var(--db-ink-muted)] mt-0.5">
                  Pilih episode atau volume untuk mulai, atau tandai selesai.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleCopyTitle(selectedDetail.title)}
                style={glassBtnStyle}
                className="self-start sm:self-auto px-3 py-1.5 rounded-lg border backdrop-blur-md text-xs font-medium hover:opacity-85 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Salin Judul Jepang
              </button>
            </div>

            {episodeNumbers.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {episodeNumbers.map((ep) => {
                  const isDone = watchedEps.includes(ep);
                  const epWatchUrl =
                    selectedDetail.section === 'Anime' &&
                    selectedDetail.anilistId
                      ? `https://bettermelon.ru/watch/${selectedDetail.anilistId}/${ep}`
                      : dest.primary.url;

                  return (
                    <div
                      key={ep}
                      style={
                        isDone
                          ? {
                              backgroundColor:
                                'color-mix(in srgb, var(--db-accent) 10%, var(--db-surface))',
                              borderColor:
                                'color-mix(in srgb, var(--db-accent) 32%, transparent)',
                            }
                          : glassCardStyle
                      }
                      className="p-3 rounded-xl border backdrop-blur-md transition flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--db-ink)]">
                          Ep {ep}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleEpisodeWatched(selectedDetail, ep, true)
                          }
                          title={
                            isDone
                              ? 'Batal tandai selesai'
                              : 'Tandai selesai & catat sesi'
                          }
                          className="p-1 rounded-md transition cursor-pointer hover:opacity-80"
                          style={{
                            color: isDone
                              ? 'var(--db-accent)'
                              : 'var(--db-ink-faint)',
                          }}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="text-[11px] text-[var(--db-ink-muted)] tabular-nums">
                        ~{enrichedMedia?.durationMinutes ?? selectedDetail.suggestedMinutes} mnt
                      </div>

                      <a
                        href={epWatchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          savePendingEpisode({
                            itemId: selectedDetail.id,
                            ep,
                            minutes:
                              enrichedMedia?.durationMinutes ??
                              selectedDetail.suggestedMinutes ??
                              24,
                            startedAt: Date.now(),
                          });
                          handleExternalLaunch(
                            `${selectedDetail.title} - Episode ${ep}`,
                            dest.primary.siteName,
                            selectedDetail.category,
                            epWatchUrl
                          );
                        }}
                        style={
                          isDone
                            ? glassBtnStyle
                            : {
                                backgroundColor: 'var(--db-accent)',
                                color: 'var(--db-accent-contrast)',
                                borderColor: 'transparent',
                              }
                        }
                        className="w-full py-1.5 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{isDone ? 'Ulang' : 'Putar'}</span>
                      </a>
                    </div>
                  );
                })}
              </div>
            )}

            {isNovel && (
              <EpubMoeSearchPanel
                key={selectedDetail.id}
                id="epub-moe-download-panel"
                title={selectedDetail.title}
                romajiTitle={selectedDetail.romajiTitle}
              />
            )}

            {dest.volumes && dest.volumes.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {dest.volumes.map((vol, idx) => {
                  const volKey = `vol:${vol.md5}`;
                  const volSaved = Boolean(storedBooksMap[volKey]);
                  return (
                    <div
                      key={vol.md5}
                      style={glassCardStyle}
                      className="p-3.5 rounded-xl border backdrop-blur-md flex flex-col justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] text-[var(--db-ink-muted)]">
                            Volume {idx + 1}
                            {volSaved ? ' · Siap baca' : ''}
                          </div>
                          <div className="text-xs font-semibold text-[var(--db-ink)] truncate">
                            {vol.title}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            setReaderTarget({
                              storageKey: volKey,
                              catalogItemId: selectedDetail.id,
                              title: vol.title,
                              coverUrl: selectedDetail.coverImage,
                              downloadUrl: 'https://epub.moe/',
                            })
                          }
                          style={{
                            backgroundColor: 'var(--db-accent)',
                            color: 'var(--db-accent-contrast)',
                          }}
                          className="flex-1 px-3 py-1.5 rounded-lg text-xs font-medium hover:opacity-90 inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>{volSaved ? 'Lanjut Baca' : 'Baca'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void openOfficialEpubMoe(vol.title)}
                          title="Salin judul volume & buka Epub.moe resmi"
                          style={glassBtnStyle}
                          className="px-2.5 py-1.5 rounded-lg border text-xs font-medium hover:opacity-85 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          EPUB
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Alternative Sources & Portals Bar */}
            <div
              style={glassCardStyle}
              className="p-4 rounded-xl border backdrop-blur-md space-y-2.5"
            >
              <div className="text-xs font-medium text-[var(--db-ink-muted)]">
                Sumber &amp; portal lain ({toRomajiTitle(selectedDetail.title)})
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={dest.primary.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    handleExternalLaunch(
                      selectedDetail.title,
                      dest.primary.siteName,
                      selectedDetail.category,
                      dest.primary.url
                    )
                  }
                  style={{
                    backgroundColor: 'var(--db-accent)',
                    color: 'var(--db-accent-contrast)',
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {dest.primary.label} ({dest.primary.siteName})
                </a>

                {dest.alternatives.map((alt) =>
                  isNovel && alt.siteName === 'Epub.moe' ? (
                    <button
                      key={alt.label}
                      type="button"
                      onClick={() => void openOfficialEpubMoe(selectedDetail.title)}
                      style={glassBtnStyle}
                      className="px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-85 transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {alt.label}
                    </button>
                  ) : (
                    <a
                      key={alt.label}
                      href={alt.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        handleExternalLaunch(
                          selectedDetail.title,
                          alt.siteName,
                          selectedDetail.category,
                          alt.url
                        )
                      }
                      style={glassBtnStyle}
                      className="px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-85 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {alt.label}
                    </a>
                  )
                )}
              </div>
            </div>
          </div>

          {/* 3. LANGUAGE DIFFICULTY & BETTERMELON METRICS */}
          {(selectedDetail.bmStats ||
            selectedDetail.difficultyExplanation) && (
            <div className="grid md:grid-cols-2 gap-4">
              {selectedDetail.bmStats && (
                <div
                  style={glassCardStyle}
                  className="p-4 sm:p-5 rounded-xl border backdrop-blur-md space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--db-ink)]">
                      Analisis bahasa &amp; JLPT
                    </span>
                    {selectedDetail.bmStats.jlptLevel && (
                      <span
                        className="text-xs font-medium"
                        style={{ color: 'var(--db-accent)' }}
                      >
                        JLPT {selectedDetail.bmStats.jlptLevel}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 text-xs pt-1 border-t border-[var(--db-border)]">
                    {selectedDetail.bmStats.bmDifficulty && (
                      <div>
                        <div className="text-[11px] text-[var(--db-ink-muted)]">
                          Level
                        </div>
                        <div className="font-semibold text-[var(--db-ink)] mt-0.5">
                          {selectedDetail.bmStats.bmDifficulty}
                        </div>
                      </div>
                    )}
                    {selectedDetail.bmStats.uniqueKanji && (
                      <div>
                        <div className="text-[11px] text-[var(--db-ink-muted)]">
                          Kanji Unik
                        </div>
                        <div className="font-semibold text-[var(--db-ink)] tabular-nums mt-0.5">
                          {selectedDetail.bmStats.uniqueKanji.toLocaleString(
                            'id-ID'
                          )}
                        </div>
                      </div>
                    )}
                    {selectedDetail.bmStats.speechSpeed && (
                      <div>
                        <div className="text-[11px] text-[var(--db-ink-muted)]">
                          Kecepatan
                        </div>
                        <div className="font-semibold text-[var(--db-ink)] tabular-nums mt-0.5">
                          {selectedDetail.bmStats.speechSpeed} mora/m
                        </div>
                      </div>
                    )}
                    {selectedDetail.bmStats.wordCount && (
                      <div>
                        <div className="text-[11px] text-[var(--db-ink-muted)]">
                          Total Kata
                        </div>
                        <div className="font-semibold text-[var(--db-ink)] tabular-nums mt-0.5">
                          {selectedDetail.bmStats.wordCount.toLocaleString(
                            'id-ID'
                          )}
                        </div>
                      </div>
                    )}
                    {selectedDetail.bmStats.uniqueWords && (
                      <div>
                        <div className="text-[11px] text-[var(--db-ink-muted)]">
                          Kosakata Unik
                        </div>
                        <div className="font-semibold text-[var(--db-ink)] tabular-nums mt-0.5">
                          {selectedDetail.bmStats.uniqueWords.toLocaleString(
                            'id-ID'
                          )}
                        </div>
                      </div>
                    )}
                    {selectedDetail.bmStats.speechDuration && (
                      <div>
                        <div className="text-[11px] text-[var(--db-ink-muted)]">
                          Durasi Dialog
                        </div>
                        <div className="font-semibold text-[var(--db-ink)] tabular-nums mt-0.5">
                          {selectedDetail.bmStats.speechDuration}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {selectedDetail.difficultyExplanation && (
                <div
                  style={glassCardStyle}
                  className="p-4 sm:p-5 rounded-xl border backdrop-blur-md space-y-2"
                >
                  <div className="text-xs font-semibold text-[var(--db-ink)]">
                    Catatan kesulitan
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--db-ink-muted)] leading-relaxed">
                    {selectedDetail.difficultyExplanation}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Bottom Back Bar */}
          <div className="pt-4 border-t border-[var(--db-border)] flex items-center justify-between gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              style={glassBtnStyle}
              className="min-h-[40px] px-4 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-2 hover:opacity-85 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Kembali ke Katalog
            </button>
            {onBackToOverview && (
              <button
                type="button"
                onClick={onBackToOverview}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] inline-flex items-center gap-2 transition cursor-pointer"
              >
                <Home className="w-4 h-4" />
                Overview
              </button>
            )}
          </div>
        </div>
        {readerModal}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Filter & Search Controls (Un-nested directly on canvas) */}
      <div className="space-y-3.5 pb-3 border-b border-[var(--db-border)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative w-full md:max-w-md">
            <Search className="w-4 h-4 text-[var(--db-ink-faint)] absolute left-3.5 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(pageSize);
              }}
              placeholder="Cari anime, novel, manga, VN, drama..."
              className="w-full pl-10 pr-9 py-2 rounded-xl bg-[var(--db-surface)] border border-[var(--db-border)] text-sm text-[var(--db-ink)] placeholder:text-[var(--db-ink-faint)] focus:outline-none focus:border-[var(--db-accent)] transition text-ellipsis"
            />
            {searchingLive ? (
              <Loader2
                className="w-4 h-4 animate-spin absolute right-3 top-2.5"
                style={{ color: 'var(--db-accent)' }}
              />
            ) : searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[var(--db-ink-faint)] hover:text-[var(--db-ink)] absolute right-3 top-2.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() =>
                onOpenLibrary ? onOpenLibrary() : handleOpenLastOrFirstLibraryBook()
              }
              className="px-3 py-1.5 rounded-lg border border-[var(--db-border)] bg-[var(--db-surface)] hover:bg-[var(--db-surface-subtle)] text-[var(--db-ink)] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Library className="w-3.5 h-3.5 text-[var(--db-ink-muted)]" />
              <span>Library ({savedNovels.length})</span>
            </button>
            {(section === 'Novels' || section === 'Semua') && (
              <button
                type="button"
                onClick={handleOpenLastOrFirstLibraryBook}
                style={{
                  backgroundColor: 'var(--db-accent)',
                  color: 'var(--db-accent-contrast)',
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90 transition cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Buka Reader</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOnlyWatchlist(!onlyWatchlist);
                setVisibleLimit(pageSize);
              }}
              style={
                onlyWatchlist
                  ? {
                      backgroundColor:
                        'color-mix(in srgb, var(--db-accent) 14%, transparent)',
                      borderColor:
                        'color-mix(in srgb, var(--db-accent) 36%, transparent)',
                      color: 'var(--db-accent)',
                    }
                  : undefined
              }
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                onlyWatchlist
                  ? ''
                  : 'bg-[var(--db-surface)] border-[var(--db-border)] text-[var(--db-ink-muted)] hover:text-[var(--db-ink)]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Daftar ({watchlistIds.length})</span>
            </button>
            <span className="text-xs text-[var(--db-ink-muted)] tabular-nums ml-auto md:ml-1">
              {filteredItems.length} judul
            </span>
          </div>
        </div>

        {/* Universal Direct Launch Bar */}
        {universalPortals.length > 0 && (
          <div className="p-3 rounded-xl bg-[var(--db-surface)] border border-[var(--db-border)] space-y-2 animate-fade-in">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-medium text-[var(--db-ink-muted)] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" style={{ color: 'var(--db-accent)' }} />
                Buka langsung{' '}
                <span className="text-[var(--db-ink)] font-semibold">
                  &ldquo;{searchQuery.trim()}&rdquo;
                </span>{' '}
                di portal:
              </span>
              {searchingLive && (
                <span
                  className="text-[11px] font-medium flex items-center gap-1"
                  style={{ color: 'var(--db-accent)' }}
                >
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Mencari...
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {universalPortals.map((portal) => (
                <a
                  key={portal.label}
                  href={portal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    handleExternalLaunch(searchQuery.trim(), portal.siteName)
                  }
                  className="px-2.5 py-1 rounded-lg bg-[var(--db-surface-subtle)] hover:opacity-85 text-[var(--db-ink)] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span>{portal.label}</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Section Underline Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-[var(--db-border)]">
          {SECTION_ORDER.map((sec) => {
            const active = section === sec;
            return (
              <button
                key={sec}
                type="button"
                onClick={() => handleSelectSection(sec)}
                className={`relative px-3 py-2 text-xs whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  active
                    ? 'font-semibold text-[var(--db-ink)]'
                    : 'font-medium text-[var(--db-ink-muted)] hover:text-[var(--db-ink)]'
                }`}
              >
                <span>{sec}</span>
                <span className="text-[10px] tabular-nums opacity-60">
                  {sectionCounts[sec] ?? 0}
                </span>
                {active && (
                  <span
                    className="absolute inset-x-1 bottom-0 h-[2px] rounded-full"
                    style={{ backgroundColor: 'var(--db-accent)' }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Difficulty / JLPT Horizontal Flat Row */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {DIFFICULTY_FILTERS.map((tf) => {
            const active = tierFilter === tf.id;
            return (
              <button
                key={tf.id}
                type="button"
                onClick={() => handleSelectTier(tf.id)}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--db-accent)',
                        color: 'var(--db-accent-contrast)',
                      }
                    : undefined
                }
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition cursor-pointer shrink-0 ${
                  active
                    ? ''
                    : 'bg-transparent text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)]'
                }`}
              >
                {tf.label}
              </button>
            );
          })}
        </div>
      </div>

      {section === 'Novels' && savedNovels.length > 0 && (
          <div className="card-pro p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {savedNovels[0].coverDataUrl ? (
                <img
                  src={savedNovels[0].coverDataUrl}
                  alt={savedNovels[0].title}
                  className="w-9 h-12 rounded-lg object-cover shrink-0 border border-slate-200"
                />
              ) : (
                <div className="w-9 h-12 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                  <Library className="w-4 h-4 text-rose-600" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-600">
                  Lanjut Baca Terakhir ({savedNovels.length} buku di Library)
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                  {savedNovels[0].title}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Bab {savedNovels[0].currentChapter + 1}/
                  {savedNovels[0].chapterCount}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onOpenLibrary
                    ? onOpenLibrary()
                    : handleOpenLastOrFirstLibraryBook()
                }
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Lihat Semua ({savedNovels.length})
              </button>
              <button
                type="button"
                onClick={handleOpenLastOrFirstLibraryBook}
                className="btn-crimson px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Lanjut Baca</span>
              </button>
            </div>
          </div>
      )}

      {/* Media Cards Grid */}
      {visibleItems.length === 0 ? (
        <div className="rounded-xl bg-[var(--db-surface)] border border-[var(--db-border)] p-8 text-center space-y-3">
          {searchingLive ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2
                className="w-6 h-6 animate-spin"
                style={{ color: 'var(--db-accent)' }}
              />
              <p className="text-sm font-medium text-[var(--db-ink)]">
                Mencari &ldquo;{searchQuery}&rdquo;...
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm text-[var(--db-ink-muted)]">
                {onlyWatchlist
                  ? 'Belum ada judul di Daftar Saya. Klik sebuah judul lalu pilih Simpan.'
                  : 'Tidak ada judul lokal yang cocok. Gunakan tautan portal di atas untuk membuka judul tersebut.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSection('Semua');
                  setTierFilter('all');
                  setOnlyWatchlist(false);
                  setSearchQuery('');
                }}
                className="px-4 py-2 rounded-lg bg-[var(--db-surface-subtle)] text-xs font-medium text-[var(--db-ink)] hover:opacity-85 cursor-pointer"
              >
                Reset Filter
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleItems.map((item, idx) => {
            const meta = getCategoryMeta(item.category);
            const destinations = getCatalogMediaDestinations(item);
            const inList = watchlistIds.includes(item.id);
            const watchedCount = (watchedEpisodesMap[item.id] ?? []).length;
            const novelSaved =
              item.section === 'Novels' &&
              Boolean(storedBooksMap[`catalog:${item.id}`]);
            const blurb =
              item.description ||
              item.difficultyExplanation ||
              'Rekomendasi media immersion bahasa Jepang.';
            const tierLabel = formatCompactTierLabel(item);
            const metaParts = [
              tierLabel,
              meta.shortLabel || item.section,
              watchedCount > 0 ? `${watchedCount} Ep` : null,
              item.suggestedMinutes > 0 ? `~${item.suggestedMinutes}m` : null,
              novelSaved ? 'Siap baca' : null,
            ].filter(Boolean);
            const statParts = item.bmStats
              ? [
                  item.bmStats.uniqueKanji
                    ? `${item.bmStats.uniqueKanji.toLocaleString('id-ID')} kanji`
                    : null,
                  item.bmStats.speechSpeed
                    ? `${item.bmStats.speechSpeed} mora/m`
                    : null,
                  item.bmStats.wordCount
                    ? `${(item.bmStats.wordCount / 1000).toFixed(1)}k kata`
                    : null,
                ].filter(Boolean)
              : [];

            return (
              <div
                key={item.id}
                onClick={() => setSelectedDetail(item)}
                style={{
                  animationDelay: `${Math.min(idx % pageSize, 8) * 30}ms`,
                }}
                className="rounded-xl bg-[var(--db-surface)] border border-[var(--db-border)] hover:border-[color-mix(in_srgb,var(--db-ink)_22%,transparent)] p-3.5 flex flex-col justify-between gap-3 group animate-fade-up transition cursor-pointer"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3">
                    <div className="shrink-0 relative w-[68px] aspect-[2/3] rounded-lg overflow-hidden bg-[var(--db-surface-subtle)]">
                      <MediaCover
                        title={item.title}
                        category={item.category}
                        coverImage={item.coverImage}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-semibold text-sm text-[var(--db-ink)] leading-snug line-clamp-2">
                        {toRomajiTitle(item.title)}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--db-ink-muted)] truncate">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: getTierDotColor(item.difficultyTier),
                          }}
                        />
                        <span className="truncate">{metaParts.join(' · ')}</span>
                      </div>
                      <div className="text-[11px] text-[var(--db-ink-faint)] truncate">
                        {destinations.primary.siteName}
                        {statParts.length > 0 ? ` · ${statParts.join(' · ')}` : ''}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--db-ink-muted)] leading-relaxed line-clamp-2">
                    {blurb}
                  </p>
                </div>

                <div
                  className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--db-border)]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDetail(item)}
                    className="text-xs font-medium text-[var(--db-ink)] hover:opacity-75 inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    {item.section === 'Novels' ? (
                      <>
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>{novelSaved ? 'Lanjut Baca' : 'Baca Novel'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 shrink-0" />
                        <span>Lihat Detail</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleToggleWatchlist(item)}
                      title={
                        inList ? 'Hapus dari Daftar' : 'Simpan ke Daftar'
                      }
                      aria-label={inList ? 'Hapus dari Daftar' : 'Simpan ke Daftar'}
                      className="p-1.5 rounded-lg hover:bg-[var(--db-surface-subtle)] transition cursor-pointer"
                      style={{
                        color: inList
                          ? 'var(--db-accent)'
                          : 'var(--db-ink-muted)',
                      }}
                    >
                      {inList ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Bookmark className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onStartMedia(
                          item.title,
                          item.category,
                          item.suggestedMinutes
                        )
                      }
                      title="Catat sesi immersion untuk judul ini"
                      className="px-2 py-1 rounded-lg hover:bg-[var(--db-surface-subtle)] text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Log</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + pageSize)}
            className="px-6 py-2.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-rose-600 text-xs font-bold shadow-xs transition cursor-pointer"
          >
            Muat {Math.min(pageSize, filteredItems.length - visibleLimit)} Judul
            Lainnya ({filteredItems.length - visibleLimit} tersisa)
          </button>
        </div>
      )}

      {readerModal}
    </div>
  );
};
