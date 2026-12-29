import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Cloud,
  Compass,
  Database,
  Download,
  ExternalLink,
  FileArchive,
  FileUp,
  FolderInput,
  Gauge,
  LayoutGrid,
  Library,
  List,
  Loader2,
  MoreVertical,
  Plus,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useCatalog } from '../lib/catalogLoader';
import {
  deleteStoredNovelBook,
  deleteStoredNovelBookmark,
  getLastOpenedNovelKey,
  importNovelFileToLibrary,
  isNovelBookCompleted,
  listStoredNovelBooks,
  loadNovelProgressMirror,
  requestPersistentLibraryStorage,
  setLastOpenedNovelKey,
  setStoredNovelCompleted,
  type NovelBookmark,
  type NovelProgressSnapshot,
  type StoredNovelSummary,
} from '../lib/epubReaderStore';
import {
  exportFullLibraryBackup,
  importFullLibraryBackup,
  pullCloudLibraryState,
  pushCloudLibraryNow,
  scheduleCloudLibraryPush,
} from '../lib/libraryCloudSync';
import {
  deleteNovelFromCloud,
  downloadSingleNovelFromCloud,
  getNovelCloudSyncStatus,
  NOVEL_CLOUD_SYNC_STATUS_EVENT,
  syncNovelsWithCloud,
  type NovelCloudSyncStatus,
} from '../lib/novelCloudSync';
import {
  LIBRARY_DATA_CHANGED_EVENT,
  loadUserWatchlist,
  loadWatchedEpisodesMap,
  toggleUserWatchlistItem,
} from '../lib/mediaCinematicDetails';
import type { NovelReaderTarget } from './JapaneseNovelReaderModal';
const JapaneseNovelReaderModal = lazy(() =>
  import('./JapaneseNovelReaderModal').then((m) => ({
    default: m.JapaneseNovelReaderModal,
  }))
);
const YatsuImportModal = lazy(() =>
  import('./YatsuImportModal').then((m) => ({ default: m.YatsuImportModal }))
);
const LibraryReadingStats = lazy(() =>
  import('./LibraryReadingStats').then((m) => ({
    default: m.LibraryReadingStats,
  }))
);
import { type SheetCatalogItem } from './MediaCatalogBrowser';
import type { ImmersionLog } from '../types';
import { MediaCover } from './MediaCover';
import { PhiliaLogo } from './PhiliaLogo';

interface LibrarySectionProps {
  userId?: string;
  logs?: ImmersionLog[];
  dailyGoal?: number;
  onLogReadingSession: (
    title: string,
    durationMinutes: number,
    characters?: number
  ) => void;
  onOpenCatalogItem: (title: string) => void;
  onGoToCatalog: () => void;
  onImportedProgress?: () => void;
}

type LibrarySubTab = 'novels' | 'stats' | 'watchlist' | 'notes';
type LibraryViewMode = 'grid' | 'list';
type NovelSortMode = 'recent' | 'progress' | 'title';
type NovelCompletionFilter = 'all' | 'reading' | 'completed';

const READING_LOG_CATEGORIES = new Set<string>([
  'light_novel',
  'book',
  'manga',
  'visual_novel',
  'reading',
]);

const LIBRARY_VIEW_STORAGE_KEY = 'philia_library_view_v1';

function loadLibraryViewMode(): LibraryViewMode {
  try {
    const saved = localStorage.getItem(LIBRARY_VIEW_STORAGE_KEY);
    if (saved === 'list' || saved === 'grid') return saved;
  } catch {
    // ignore storage errors
  }
  return 'grid';
}

function formatCompactChars(chars: number): string {
  if (chars >= 1000) {
    return `${(chars / 1000).toFixed(chars >= 10_000 ? 0 : 1)}k huruf`;
  }
  return `${chars.toLocaleString('id-ID')} huruf`;
}

/** Original cozy reading mascot peeking out of a book box for empty Library state. */
const EmptyLibraryMascot: React.FC = () => (
  <svg
    viewBox="0 0 220 190"
    className="w-44 h-40 sm:w-52 sm:h-44 drop-shadow-xl select-none"
    fill="none"
    aria-hidden="true"
  >
    {/* Cardboard box back interior */}
    <path
      d="M54 96 L166 96 L154 128 L66 128 Z"
      fill="#7c4e2d"
      stroke="#f8fafc"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    {/* Cute sky-violet bookmark tag */}
    <g transform="rotate(14 128 38)">
      <rect
        x="116"
        y="12"
        width="26"
        height="46"
        rx="6"
        fill="#a78bfa"
        stroke="#f8fafc"
        strokeWidth="4"
      />
      <line
        x1="129"
        y1="22"
        x2="129"
        y2="34"
        stroke="#2e1065"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="129" cy="40" r="2.2" fill="#2e1065" />
    </g>
    {/* Cozy round mascot body */}
    <path
      d="M66 112 C62 72 80 46 110 46 C140 46 158 72 154 112 Z"
      fill="#5b4fc7"
      stroke="#f8fafc"
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
    {/* Little waving arms */}
    <path
      d="M69 92 C55 88 50 76 58 70 C65 65 73 74 75 84"
      fill="#5b4fc7"
      stroke="#f8fafc"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M151 92 C165 88 170 76 162 70 C155 65 147 74 145 84"
      fill="#5b4fc7"
      stroke="#f8fafc"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Soft fur tuft dots */}
    <circle cx="92" cy="58" r="2.6" fill="#8b80f9" opacity="0.7" />
    <circle cx="128" cy="58" r="2.6" fill="#8b80f9" opacity="0.7" />
    <circle cx="110" cy="54" r="2.2" fill="#8b80f9" opacity="0.7" />
    {/* Bright expressive eyes */}
    <ellipse cx="94" cy="79" rx="9" ry="10" fill="#ffffff" />
    <ellipse cx="126" cy="79" rx="9" ry="10" fill="#ffffff" />
    <circle cx="95.5" cy="80" r="4.5" fill="#1e1b4b" />
    <circle cx="124.5" cy="80" r="4.5" fill="#1e1b4b" />
    <circle cx="97" cy="77.8" r="1.8" fill="#ffffff" />
    <circle cx="126" cy="77.8" r="1.8" fill="#ffffff" />
    {/* Rosy cheeks & tiny happy mouth */}
    <ellipse cx="81" cy="91" rx="5.5" ry="3" fill="#f472b6" opacity="0.55" />
    <ellipse cx="139" cy="91" rx="5.5" ry="3" fill="#f472b6" opacity="0.55" />
    <path
      d="M104 91 Q110 98 116 91"
      stroke="#f8fafc"
      strokeWidth="3"
      strokeLinecap="round"
      fill="none"
    />
    {/* Open mini book held over box edge */}
    <path
      d="M84 106 Q97 101 110 107 Q123 101 136 106 L136 122 Q123 118 110 123 Q97 118 84 122 Z"
      fill="#e0e7ff"
      stroke="#1e1b4b"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <line
      x1="110"
      y1="107"
      x2="110"
      y2="122"
      stroke="#6366f1"
      strokeWidth="2"
    />
    {/* Cardboard box front & flaps */}
    <path
      d="M54 104 L166 104 L158 168 L62 168 Z"
      fill="#c98e54"
      stroke="#f8fafc"
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
    <path
      d="M54 104 L30 120 L48 134 L62 118 Z"
      fill="#dfa66d"
      stroke="#f8fafc"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <path
      d="M166 104 L190 120 L172 134 L158 118 Z"
      fill="#dfa66d"
      stroke="#f8fafc"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <path
      d="M110 104 L110 168"
      stroke="#9f6939"
      strokeWidth="3"
      opacity="0.45"
    />
  </svg>
);

function formatRelativeTimeId(timestamp: number): string {
  if (!timestamp || timestamp <= 0) return 'Baru ditambahkan';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays} hari lalu`;
  return new Date(timestamp).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function toLocalDateKey(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function parseDateKeyLocal(dateKey: string): Date | null {
  if (!DATE_KEY_RE.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatShortDateId(tsOrDate: number | string): string {
  const date =
    typeof tsOrDate === 'string'
      ? parseDateKeyLocal(tsOrDate)
      : Number.isFinite(tsOrDate) && tsOrDate > 0
        ? new Date(tsOrDate)
        : null;
  if (!date) return '—';
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatCompactDayMonthId(dateKey: string): string {
  const date = parseDateKeyLocal(dateKey);
  if (!date) return dateKey;
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
}

function formatMinutesCompactId(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${rounded} mnt`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m ? `${h} jam ${m} mnt` : `${h} jam`;
}

function normalizeTitleMatch(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

interface BookReadingTrail {
  firstDateKey: string;
  lastUpdatedAt: number;
  allDateKeys: string[];
  totalLogMinutes: number;
  logSessionsCount: number;
}

function resolveBookReadingTrail(
  sb: StoredNovelSummary,
  readingLogs: ImmersionLog[]
): BookReadingTrail {
  const dateSet = new Set<string>();
  const normBook = normalizeTitleMatch(sb.title);
  const normFile = normalizeTitleMatch(
    sb.fileName.replace(/\.(epub|txt|html|htm|xhtml)$/i, '')
  );

  if (typeof sb.startedAt === 'number' && sb.startedAt > 0) {
    const k = toLocalDateKey(sb.startedAt);
    if (k) dateSet.add(k);
  }
  if (typeof sb.updatedAt === 'number' && sb.updatedAt > 0) {
    const k = toLocalDateKey(sb.updatedAt);
    if (k) dateSet.add(k);
  }
  for (const d of sb.readDates ?? []) {
    if (DATE_KEY_RE.test(d)) dateSet.add(d);
  }
  for (const bm of sb.bookmarks ?? []) {
    if (typeof bm.createdAt === 'number' && bm.createdAt > 0) {
      const k = toLocalDateKey(bm.createdAt);
      if (k) dateSet.add(k);
    }
  }

  let totalLogMinutes = 0;
  let logSessionsCount = 0;
  for (const log of readingLogs) {
    const normLog = normalizeTitleMatch(log.title || '');
    if (!normLog) continue;
    const isMatch =
      (normBook && (normLog === normBook || normLog.includes(normBook) || normBook.includes(normLog))) ||
      (normFile.length >= 4 && (normLog === normFile || normLog.includes(normFile) || normFile.includes(normLog)));
    if (!isMatch) continue;
    if (DATE_KEY_RE.test(log.logged_date)) {
      dateSet.add(log.logged_date);
    }
    totalLogMinutes += log.duration_minutes || 0;
    logSessionsCount += 1;
  }

  const allDateKeys = Array.from(dateSet).sort();
  const fallbackKey =
    (sb.startedAt && toLocalDateKey(sb.startedAt)) ||
    (sb.updatedAt && toLocalDateKey(sb.updatedAt)) ||
    toLocalDateKey(Date.now());
  const firstDateKey = allDateKeys[0] || fallbackKey;

  return {
    firstDateKey,
    lastUpdatedAt: sb.updatedAt,
    allDateKeys: allDateKeys.length > 0 ? allDateKeys : [firstDateKey],
    totalLogMinutes,
    logSessionsCount,
  };
}

function computeBookProgressPct(sb: StoredNovelSummary): number {
  if (isNovelBookCompleted(sb)) return 100;
  if (sb.chapterCount <= 0) return 0;
  const raw =
    ((sb.currentChapter + Math.min(1, Math.max(0, sb.scrollRatio))) /
      sb.chapterCount) *
    100;
  return Math.min(100, Math.max(0, Math.round(raw)));
}

function formatCheckpointParts(sb: StoredNovelSummary): string {
  const parts = [`Bab ${sb.currentChapter + 1}/${Math.max(1, sb.chapterCount)}`];
  if (sb.currentChapterTitle?.trim()) {
    parts.push(sb.currentChapterTitle.trim());
  }
  if ((sb.vnIndex ?? 0) > 0) {
    parts.push(`Paragraf #${sb.vnIndex! + 1}`);
  } else if (sb.scrollRatio > 0.005) {
    parts.push(`${Math.round(sb.scrollRatio * 100)}% bab`);
  }
  return parts.join(' • ');
}

export const LibrarySection: React.FC<LibrarySectionProps> = ({
  userId,
  logs = [],
  dailyGoal = 0,
  onLogReadingSession,
  onOpenCatalogItem,
  onGoToCatalog,
  onImportedProgress,
}) => {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const [savedNovels, setSavedNovels] = useState<StoredNovelSummary[]>([]);
  const [yatsuImportOpen, setYatsuImportOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastOpenedKey, setLastOpenedKeyState] = useState<string>(
    getLastOpenedNovelKey
  );

  const [watchlistIds, setWatchlistIds] = useState<string[]>(loadUserWatchlist);
  const [watchedEpisodesMap, setWatchedEpisodesMap] = useState<
    Record<string, number[]>
  >(loadWatchedEpisodesMap);

  const [subTab, setSubTab] = useState<LibrarySubTab>('novels');
  const [statsBookKey, setStatsBookKey] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<LibraryViewMode>(loadLibraryViewMode);
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [openCardMenuKey, setOpenCardMenuKey] = useState<string | null>(null);
  const { items: allCatalogItems } = useCatalog<SheetCatalogItem>(
    subTab === 'watchlist'
  );

  const handleToggleViewMode = () => {
    setViewMode((prev) => {
      const next: LibraryViewMode = prev === 'grid' ? 'list' : 'grid';
      try {
        localStorage.setItem(LIBRARY_VIEW_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!importMenuOpen && !moreMenuOpen && !openCardMenuKey) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        target instanceof Element &&
        (target.closest('[data-library-menu-root="true"]') ||
          target.closest('[data-card-menu-root="true"]'))
      ) {
        return;
      }
      setImportMenuOpen(false);
      setMoreMenuOpen(false);
      setOpenCardMenuKey(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setImportMenuOpen(false);
        setMoreMenuOpen(false);
        setOpenCardMenuKey(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [importMenuOpen, moreMenuOpen, openCardMenuKey]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<NovelSortMode>('recent');
  const [completionFilter, setCompletionFilter] =
    useState<NovelCompletionFilter>('all');
  const [expandedBookmarks, setExpandedBookmarks] = useState<
    Record<string, boolean>
  >({});

  const [importing, setImporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [draggingOver, setDraggingOver] = useState(false);

  const [readerTarget, setReaderTarget] = useState<NovelReaderTarget | null>(
    null
  );
  const [cloudOnlyNovels, setCloudOnlyNovels] = useState<
    NovelProgressSnapshot[]
  >([]);
  const [missingBook, setMissingBook] = useState<NovelProgressSnapshot | null>(
    null
  );
  const [downloadingBookKey, setDownloadingBookKey] = useState<string | null>(
    null
  );
  const [cloudSyncStatus, setCloudSyncStatus] = useState<NovelCloudSyncStatus>(
    () => getNovelCloudSyncStatus()
  );

  const refreshLibrary = useCallback(async () => {
    const books = await listStoredNovelBooks();
    setSavedNovels(books);
    setLastOpenedKeyState(getLastOpenedNovelKey());
    setWatchlistIds(loadUserWatchlist());
    setWatchedEpisodesMap(loadWatchedEpisodesMap());
    const localKeys = new Set(books.map((book) => book.storageKey));
    const mirror = loadNovelProgressMirror();
    setCloudOnlyNovels(
      Object.values(mirror)
        .filter((snap) => !localKeys.has(snap.storageKey))
        .sort((a, b) => b.updatedAt - a.updatedAt)
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    void requestPersistentLibraryStorage().then(() => refreshLibrary());
  }, [refreshLibrary]);

  useEffect(() => {
    const onStatus = (e: Event) => {
      const detail = (e as CustomEvent<NovelCloudSyncStatus>).detail;
      if (detail) setCloudSyncStatus(detail);
    };
    window.addEventListener(NOVEL_CLOUD_SYNC_STATUS_EVENT, onStatus);
    return () =>
      window.removeEventListener(NOVEL_CLOUD_SYNC_STATUS_EVENT, onStatus);
  }, []);

  useEffect(() => {
    if (!userId) return;
    void pullCloudLibraryState(userId).then((pulled) => {
      if (pulled) {
        void refreshLibrary();
      }
      void syncNovelsWithCloud(userId).then((res) => {
        if (res.pulled > 0) {
          void refreshLibrary();
          toast.success(
            res.pulled === 1
              ? '1 novel otomatis disinkronkan dari Cloud!'
              : `${res.pulled} novel otomatis disinkronkan dari Cloud!`
          );
        }
      });
    });
  }, [userId, refreshLibrary]);

  useEffect(() => {
    const onChanged = () => {
      void refreshLibrary();
    };
    window.addEventListener(LIBRARY_DATA_CHANGED_EVENT, onChanged);
    return () =>
      window.removeEventListener(LIBRARY_DATA_CHANGED_EVENT, onChanged);
  }, [refreshLibrary]);

  const handleImportNovelFiles = async (files: FileList | File[] | null) => {
    const fileArray = files ? Array.from(files) : [];
    if (fileArray.length === 0) return;

    setImporting(true);
    let addedCount = 0;
    let updatedCount = 0;
    let lastTitle = '';

    try {
      for (const file of fileArray) {
        const res = await importNovelFileToLibrary(file);
        lastTitle = res.book.title;
        if (res.deduplicated) {
          updatedCount += 1;
        } else {
          addedCount += 1;
        }
        setLastOpenedNovelKey(res.book.storageKey);
      }

      await refreshLibrary();
      scheduleCloudLibraryPush(userId);
      if (userId) {
        void syncNovelsWithCloud(userId, { force: true }).then((syncRes) => {
          if (syncRes.pushed > 0) {
            toast.success('Buku tersinkron ke cloud');
          } else if (syncRes.failed.length > 0) {
            toast.error(
              `Gagal unggah ke Cloud (${syncRes.failed[0].title}): ${syncRes.failed[0].error}`
            );
          }
        });
      }
      setSubTab('novels');

      if (fileArray.length === 1) {
        toast.success(
          updatedCount > 0
            ? `ã€Œ${lastTitle}ã€ sudah ada di Library — progres baca tetap terjaga!`
            : `ã€Œ${lastTitle}ã€ tersimpan di Library permanen!`
        );
      } else {
        toast.success(
          `${addedCount} buku ditambahkan${
            updatedCount > 0 ? `, ${updatedCount} dilanjutkan` : ''
          } ke Library!`
        );
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal menambahkan file EPUB/TXT ke Library.'
      );
    } finally {
      setImporting(false);
    }
  };

  const handleSyncAndSaveNow = async () => {
    setSyncingNow(true);
    try {
      const res = await pushCloudLibraryNow(userId);
      let fileSync = { pulled: 0, pushed: 0, failed: [] as Array<{ key: string; title: string; error: string }> };
      if (userId) {
        await pullCloudLibraryState(userId);
        fileSync = await syncNovelsWithCloud(userId, { force: true });
      }
      await refreshLibrary();
      if (fileSync.failed.length > 0) {
        toast.error(
          `Sinkron sebagian gagal (${fileSync.failed[0].title}): ${fileSync.failed[0].error}`
        );
      } else if (fileSync.pulled > 0 || fileSync.pushed > 0) {
        const parts: string[] = [];
        if (fileSync.pulled > 0) parts.push(`${fileSync.pulled} novel diunduh`);
        if (fileSync.pushed > 0) parts.push(`${fileSync.pushed} novel diunggah`);
        toast.success(`Cloud tersinkron · ${parts.join(', ')}`);
      } else {
        toast.success(
          res === 'synced'
            ? 'Riwayat baca & file novel sudah sinkron penuh dengan Cloud!'
            : 'Riwayat baca & Library tersimpan aman di penyimpanan lokal permanen!'
        );
      }
    } finally {
      setSyncingNow(false);
    }
  };

  const handleOpenCloudNovel = async (snap: NovelProgressSnapshot) => {
    if (!userId) {
      setMissingBook(snap);
      return;
    }
    if (downloadingBookKey) return;
    setDownloadingBookKey(snap.storageKey);
    try {
      const downloaded = await downloadSingleNovelFromCloud(userId, snap);
      if (downloaded) {
        await refreshLibrary();
        setMissingBook(null);
        toast.success(
          `「${downloaded.title}」 berhasil diunduh dari Cloud (Bab ${downloaded.currentChapter + 1})!`
        );
        handleOpenBook({
          ...downloaded,
          chapterCount: downloaded.chapters.length,
          bookmarkCount: downloaded.bookmarks?.length ?? 0,
          currentChapterTitle:
            downloaded.chapters[downloaded.currentChapter]?.title,
        });
        return;
      }
      // Belum ada di bucket — tampilkan info jelas + tombol cek ulang
      setMissingBook(snap);
    } finally {
      setDownloadingBookKey(null);
    }
  };

  const handleExportBackup = async () => {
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
        `Backup (${backup.bookCount} novel, ${backup.watchlistCount} Daftar Saya) diunduh!`
      );
    } catch {
      toast.error('Gagal mengunduh file backup Library.');
    }
  };

  const handleRestoreBackup = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    try {
      const raw = await file.text();
      const res = await importFullLibraryBackup(raw, userId);
      await refreshLibrary();
      if (userId) void syncNovelsWithCloud(userId);
      toast.success(
        `Dipulihkan: ${res.booksImported} novel & ${res.watchlistCount} Daftar Saya!`
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memulihkan file backup.'
      );
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  };

  const handleOpenBook = (
    sb: StoredNovelSummary,
    bookmark?: NovelBookmark
  ) => {
    setLastOpenedNovelKey(sb.storageKey);
    setLastOpenedKeyState(sb.storageKey);
    try {
      localStorage.setItem('philia_reader_open_v1', String(Date.now()));
    } catch {
      // abaikan
    }
    setReaderTarget({
      storageKey: sb.storageKey,
      catalogItemId: sb.catalogItemId,
      title: sb.title,
      ...(bookmark
        ? {
            initialChapter: bookmark.chapterIndex,
            initialScrollRatio: bookmark.scrollRatio,
            initialVnIndex: bookmark.vnIndex,
          }
        : {}),
    });
  };

  const handleToggleCompleted = async (sb: StoredNovelSummary) => {
    const nextDone = !isNovelBookCompleted(sb);
    await setStoredNovelCompleted(sb.storageKey, nextDone);
    await refreshLibrary();
    scheduleCloudLibraryPush(userId);
    if (userId) void syncNovelsWithCloud(userId);
    toast.success(
      nextDone
        ? `「${sb.title}」 ditandai Tamat / Selesai! ✓`
        : `Status Tamat untuk 「${sb.title}」 dibatalkan.`
    );
  };

  // Bersihkan salinan cloud di latar belakang. Jangan pernah menahan update
  // UI menunggu jaringan — di HP (sinyal lambat) itu bikin tombol hapus
  // kelihatan tidak bereaksi.
  const cleanupDeletedBookInCloud = (storageKey: string, meta: { title?: string; fileName?: string }) => {
    if (!userId) return;
    void (async () => {
      try {
        await deleteNovelFromCloud(userId, storageKey, meta);
        await pushCloudLibraryNow(userId);
      } catch {
        // best-effort; data lokal + tombstone sudah terhapus
      }
    })();
  };

  const handleDeleteBook = async (sb: StoredNovelSummary) => {
    try {
      await deleteStoredNovelBook(sb.storageKey, {
        title: sb.title,
        fileName: sb.fileName,
      });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menghapus buku dari Library.'
      );
      return;
    }
    await refreshLibrary();
    toast.success(`「${sb.title}」 dihapus permanen dari Library & Cloud.`);
    cleanupDeletedBookInCloud(sb.storageKey, {
      title: sb.title,
      fileName: sb.fileName,
    });
  };

  const handleDeleteCloudOnlyBook = async (snap: NovelProgressSnapshot) => {
    try {
      await deleteStoredNovelBook(snap.storageKey, {
        title: snap.title,
        fileName: snap.fileName,
      });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menghapus buku dari Library.'
      );
      return;
    }
    if (missingBook?.storageKey === snap.storageKey) {
      setMissingBook(null);
    }
    await refreshLibrary();
    toast.success(`「${snap.title}」 dihapus permanen dari Cloud & Library.`);
    cleanupDeletedBookInCloud(snap.storageKey, {
      title: snap.title,
      fileName: snap.fileName,
    });
  };


  const handleDeleteBookmark = async (
    storageKey: string,
    bookmarkId: string
  ) => {
    await deleteStoredNovelBookmark(storageKey, bookmarkId);
    await refreshLibrary();
    scheduleCloudLibraryPush(userId);
    toast.success('Titik simpan (Bookmark) dihapus.');
  };

  const handleRemoveWatchlist = (item: SheetCatalogItem) => {
    const res = toggleUserWatchlistItem(item.id);
    setWatchlistIds(res.list);
    scheduleCloudLibraryPush(userId);
    toast.success(`ã€Œ${item.title}ã€ dihapus dari Daftar Saya.`);
  };

  const lastOpenedBook = useMemo<StoredNovelSummary | null>(() => {
    if (savedNovels.length === 0) return null;
    if (lastOpenedKey) {
      const match = savedNovels.find((b) => b.storageKey === lastOpenedKey);
      if (match) return match;
    }
    return savedNovels[0];
  }, [savedNovels, lastOpenedKey]);

  // Setelah refresh, buka lagi buku yang terakhir dibaca (posisi tetap tersimpan).
  const readerRestoredRef = useRef(false);
  useEffect(() => {
    if (readerRestoredRef.current) return;
    if (loading || savedNovels.length === 0) return;
    let lastOpenTs = 0;
    try {
      const raw = localStorage.getItem('philia_reader_open_v1');
      lastOpenTs = raw && raw !== '1' ? Number(raw) : 0;
      // Flag sekali pakai: hapus biar tidak buka buku sendiri lagi
      localStorage.removeItem('philia_reader_open_v1');
    } catch {
      lastOpenTs = 0;
    }
    // Hanya pulihkan kalau halaman barusan di-reload saat reader masih terbuka
    if (!lastOpenTs || Date.now() - lastOpenTs > 15_000) return;
    const book = lastOpenedBook ?? savedNovels[0];
    if (!book) return;
    readerRestoredRef.current = true;
    setReaderTarget({
      storageKey: book.storageKey,
      catalogItemId: book.catalogItemId,
      title: book.title,
    });
  }, [loading, savedNovels, lastOpenedBook]);

  // Tandai reader sedang terbuka. Kalau user pindah tab (komponen unmount),
  // flag dihapus supaya tidak tiba-tiba masuk ke buku lagi saat balik.
  useEffect(() => {
    if (!readerTarget) return;
    const markOpen = () => {
      try {
        localStorage.setItem('philia_reader_open_v1', String(Date.now()));
      } catch {
        // abaikan
      }
    };
    markOpen();
    window.addEventListener('pagehide', markOpen);
    window.addEventListener('beforeunload', markOpen);
    return () => {
      window.removeEventListener('pagehide', markOpen);
      window.removeEventListener('beforeunload', markOpen);
      try {
        localStorage.removeItem('philia_reader_open_v1');
      } catch {
        // abaikan
      }
    };
  }, [readerTarget]);

  const completedNovelsCount = useMemo(
    () => savedNovels.filter((sb) => isNovelBookCompleted(sb)).length,
    [savedNovels]
  );

  const filteredNovels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = savedNovels.filter((sb) => {
      const done = isNovelBookCompleted(sb);
      if (completionFilter === 'completed' && !done) return false;
      if (completionFilter === 'reading' && done) return false;
      if (!q) return true;
      return (
        sb.title.toLowerCase().includes(q) ||
        (sb.author && sb.author.toLowerCase().includes(q)) ||
        sb.fileName.toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered];
    if (sortMode === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'ja'));
    } else if (sortMode === 'progress') {
      sorted.sort(
        (a, b) => computeBookProgressPct(b) - computeBookProgressPct(a)
      );
    } else {
      sorted.sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return sorted;
  }, [savedNovels, searchQuery, sortMode, completionFilter]);

  const watchlistItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const idSet = new Set(watchlistIds);
    return allCatalogItems.filter((item) => {
      if (!idSet.has(item.id)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.romajiTitle && item.romajiTitle.toLowerCase().includes(q)) ||
        item.section.toLowerCase().includes(q)
      );
    });
  }, [allCatalogItems, watchlistIds, searchQuery]);

  const allBookmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const entries: Array<{ book: StoredNovelSummary; bookmark: NovelBookmark }> =
      [];
    for (const book of savedNovels) {
      for (const bm of book.bookmarks ?? []) {
        if (q) {
          const hay = `${book.title} ${bm.chapterTitle ?? ''} ${bm.excerpt ?? ''}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        entries.push({ book, bookmark: bm });
      }
    }
    entries.sort((a, b) => (b.bookmark.createdAt ?? 0) - (a.bookmark.createdAt ?? 0));
    return entries;
  }, [savedNovels, searchQuery]);

  const recentReadBooks = useMemo(() => {
    return [...savedNovels]
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 6);
  }, [savedNovels]);

  const allReadingLogs = useMemo(
    () => logs.filter((l) => READING_LOG_CATEGORIES.has(l.category)),
    [logs]
  );

  const recentReadingLogs = useMemo(() => {
    return [...allReadingLogs]
      .sort(
        (a, b) =>
          (b.logged_date || '').localeCompare(a.logged_date || '') ||
          (b.created_at || '').localeCompare(a.created_at || '')
      )
      .slice(0, 6);
  }, [allReadingLogs]);

  const bookTrailMap = useMemo(() => {
    const map = new Map<string, BookReadingTrail>();
    for (const sb of savedNovels) {
      map.set(sb.storageKey, resolveBookReadingTrail(sb, allReadingLogs));
    }
    return map;
  }, [savedNovels, allReadingLogs]);

  return (
    <div
      className="space-y-5 animate-tab-in"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setDraggingOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setDraggingOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingOver(false);
        void handleImportNovelFiles(e.dataTransfer?.files ?? null);
      }}
    >
      {/* Hidden inputs */}
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept=".epub,.txt,.html,.htm,.xhtml"
        onChange={(e) => {
          void handleImportNovelFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleRestoreBackup}
        className="hidden"
      />

      {draggingOver && (
        <div className="fixed inset-0 z-50 bg-[var(--bg-page,#131314)]/75 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none">
          <div className="p-8 rounded-3xl border-2 border-dashed border-[var(--db-border,var(--border-subtle,#333537))] bg-[var(--bg-surface,#1e1f20)]/90 text-center space-y-2 shadow-2xl max-w-md">
            <FileUp className="w-10 h-10 text-[var(--db-accent,var(--accent,#a8c7fa))] mx-auto" />
            <div className="text-base font-extrabold text-white">
              Lepaskan File Novel (.EPUB / .TXT)
            </div>
            <p className="text-xs text-slate-300">
              Buku otomatis disimpan ke Library tanpa menimpa riwayat baca
              sebelumnya.
            </p>
          </div>
        </div>
      )}

      {/* YATSU-STYLE FLOATING PILL TOP TOOLBAR */}
      <div
        className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end justify-between gap-2.5 pt-0.5 border-b"
        style={{ borderColor: 'var(--border-subtle, var(--db-border, #333537))' }}
      >
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 max-w-full">
          <div className="hidden sm:inline-flex items-center gap-2 shrink-0 pl-0.5 pb-2">
            <PhiliaLogo className="w-7 h-7 rounded-lg" withShadow={false} />
          </div>

          <nav
            aria-label="Menu Library"
            className="flex items-center gap-5 flex-nowrap overflow-x-auto max-w-full -mb-px"
          >
            {(
              [
                {
                  id: 'novels',
                  label: 'Library',
                  icon: Library,
                  count: savedNovels.length,
                },
                {
                  id: 'stats',
                  label: 'Statistik',
                  icon: Gauge,
                },
                {
                  id: 'watchlist',
                  label: 'Watchlist',
                  icon: Bookmark,
                  count: watchlistIds.length,
                },
                {
                  id: 'notes',
                  label: 'Catatan',
                  icon: StickyNote,
                  count: allBookmarks.length,
                },
              ] as Array<{
                id: LibrarySubTab;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
                count?: number;
              }>
            ).map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`library-tab-${tab.id}`}
                  onClick={() => {
                    setSubTab(tab.id);
                    setOpenCardMenuKey(null);
                  }}
                  className="pb-2.5 pt-1 text-sm font-medium border-b-2 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  style={
                    active
                      ? {
                          borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                          color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                        }
                      : {
                          borderColor: 'transparent',
                          color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                        }
                  }
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && tab.count > 0 && (
                    <span className="text-xs tabular-nums opacity-70">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Flat Action Buttons (no outer capsule tray) */}
        <div className="flex items-center gap-1.5 pb-1.5 relative shrink-0">
          <div className="relative" data-library-menu-root="true">
            <button
              type="button"
              data-testid="library-import-menu-btn"
              disabled={importing || restoring}
              onClick={() => {
                setImportMenuOpen((prev) => !prev);
                setMoreMenuOpen(false);
              }}
              className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))]"
              style={{
                borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
              }}
            >
              {importing || restoring ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileUp className="w-3.5 h-3.5" />
              )}
              <span>Import</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {importMenuOpen && (
              <div
                data-testid="library-import-menu"
                className="animate-scale-in absolute right-0 top-full mt-2 w-56 rounded-xl border p-1.5 z-40 space-y-0.5 shadow-xl"
                style={{
                  backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setImportMenuOpen(false);
                    uploadInputRef.current?.click();
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-medium text-left inline-flex items-center gap-2.5 hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer transition"
                >
                  <Upload className="w-3.5 h-3.5 text-[var(--accent,var(--db-accent,#a8c7fa))] shrink-0" />
                  <span>Tambah File (.EPUB / .TXT)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMenuOpen(false);
                    setYatsuImportOpen(true);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-medium text-left inline-flex items-center gap-2.5 hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer transition"
                >
                  <FileArchive className="w-3.5 h-3.5 text-[var(--accent,var(--db-accent,#a8c7fa))] shrink-0" />
                  <span>Impor dari Yatsu</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMenuOpen(false);
                    backupInputRef.current?.click();
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-medium text-left inline-flex items-center gap-2.5 hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer transition"
                >
                  <FolderInput className="w-3.5 h-3.5 text-[var(--accent,var(--db-accent,#a8c7fa))] shrink-0" />
                  <span>Pulihkan Backup (.json)</span>
                </button>
                <div
                  className="my-1 h-px"
                  style={{ backgroundColor: 'var(--border-subtle, var(--db-border, #333537))' }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setImportMenuOpen(false);
                    onGoToCatalog();
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-medium text-left inline-flex items-center gap-2.5 hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer transition"
                >
                  <Compass className="w-3.5 h-3.5 text-[var(--accent,var(--db-accent,#a8c7fa))] shrink-0" />
                  <span>Jelajahi Katalog Novel</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={syncingNow}
            onClick={() => void handleSyncAndSaveNow()}
            title="Simpan & Sinkron ke Cloud"
            aria-label="Simpan dan Sinkron ke Cloud"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))]"
            style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
          >
            {syncingNow ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent,var(--db-accent,#a8c7fa))]" />
            ) : (
              <Database className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleViewMode}
            title={
              viewMode === 'grid'
                ? 'Ubah ke Tampilan Daftar'
                : 'Ubah ke Tampilan Grid'
            }
            aria-label="Ganti tampilan Grid atau Daftar"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))]"
            style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
          >
            {viewMode === 'grid' ? (
              <List className="w-3.5 h-3.5" />
            ) : (
              <LayoutGrid className="w-3.5 h-3.5" />
            )}
          </button>

          <div className="relative" data-library-menu-root="true">
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen((prev) => !prev);
                setImportMenuOpen(false);
              }}
              title="Urutkan & Backup"
              aria-label="Menu lainnya Library"
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))]"
              style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>

            {moreMenuOpen && (
              <div
                className="animate-scale-in absolute right-0 top-full mt-2 w-52 rounded-xl border p-1.5 z-40 space-y-0.5 shadow-xl"
                style={{
                  backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              >
                <div
                  className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                >
                  Urutkan Buku
                </div>
                {(
                  [
                    { id: 'recent', label: 'Terakhir Dibaca' },
                    { id: 'progress', label: 'Progres Tertinggi' },
                    { id: 'title', label: 'Judul A–Z' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSortMode(opt.id);
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg text-xs font-medium text-left inline-flex items-center justify-between gap-2 hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer transition"
                  >
                    <span>{opt.label}</span>
                    {sortMode === opt.id && (
                      <Check className="w-3.5 h-3.5 text-[var(--accent,var(--db-accent,#a8c7fa))]" />
                    )}
                  </button>
                ))}
                <div
                  className="my-1 h-px"
                  style={{ backgroundColor: 'var(--border-subtle, var(--db-border, #333537))' }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleExportBackup();
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-medium text-left inline-flex items-center gap-2.5 hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer transition"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent,var(--db-accent,#a8c7fa))] shrink-0" />
                  <span>Unduh Backup (.json)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Cloud Book Upload/Download Indicator */}
      {cloudSyncStatus.active && cloudSyncStatus.detail && (
        <div
          data-testid="library-cloud-sync-pill"
          className="px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-2"
          style={{
            backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
            color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
          }}
        >
          <Loader2
            className="w-3.5 h-3.5 animate-spin shrink-0"
            style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
          />
          <span className="truncate">{cloudSyncStatus.detail}</span>
        </div>
      )}

      {/* Compact Single-Row Search Bar */}
      {subTab !== 'stats' &&
        (subTab !== 'novels' ||
          savedNovels.length > 0 ||
          searchQuery.trim().length > 0) && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative w-full sm:w-72">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    subTab === 'novels'
                      ? 'Cari buku di Library...'
                      : subTab === 'notes'
                        ? 'Cari catatan atau bookmark...'
                        : 'Cari Daftar Saya...'
                  }
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))] transition"
                  style={{
                    backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
                    borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                    color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                  }}
                />
              </div>

              {subTab === 'novels' && savedNovels.length > 0 && (
                <div
                  data-testid="library-completion-filter"
                  className="flex items-center gap-1.5 flex-wrap"
                >
                  {(
                    [
                      {
                        id: 'all',
                        label: `Semua (${savedNovels.length})`,
                      },
                      {
                        id: 'reading',
                        label: `Dibaca (${savedNovels.length - completedNovelsCount})`,
                      },
                      {
                        id: 'completed',
                        label: `Tamat (${completedNovelsCount})`,
                      },
                    ] as Array<{ id: NovelCompletionFilter; label: string }>
                  ).map((tab) => {
                    const active = completionFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCompletionFilter(tab.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--accent-soft, var(--db-accent-soft, rgba(168,199,250,0.12)))',
                                color: 'var(--accent, var(--db-accent, #a8c7fa))',
                              }
                            : {
                                color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                              }
                        }
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {subTab === 'novels' && recentReadBooks.length > 0 && (
              <span
                className="text-xs inline-flex items-center gap-1.5 self-start sm:self-auto"
                style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
              >
                <Clock
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
                />
                <span>
                  Terakhir dibuka:{' '}
                  <strong style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}>
                    {formatRelativeTimeId(recentReadBooks[0].updatedAt)}
                  </strong>
                </span>
              </span>
            )}
          </div>
        )}

      {/* "TERAKHIR DIBACA" CONTINUE READING CARD */}
      {!loading &&
        subTab === 'novels' &&
        lastOpenedBook &&
        !searchQuery.trim() && (() => {
          const pct = computeBookProgressPct(lastOpenedBook);
          const lastCompleted = isNovelBookCompleted(lastOpenedBook);
          const trail =
            bookTrailMap.get(lastOpenedBook.storageKey) ??
            resolveBookReadingTrail(lastOpenedBook, allReadingLogs);
          return (
            <div
              data-testid="library-continue-card"
              onClick={() => handleOpenBook(lastOpenedBook)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleOpenBook(lastOpenedBook);
                }
              }}
              className="rounded-xl border p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-4 transition cursor-pointer group"
              style={{
                backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
                borderColor: 'var(--border-subtle, var(--db-border, #333537))',
              }}
            >
              <div
                className="w-11 h-16 sm:w-12 sm:h-[70px] rounded-lg overflow-hidden border shrink-0"
                style={{
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                }}
              >
                {lastOpenedBook.coverDataUrl ? (
                  <img
                    src={lastOpenedBook.coverDataUrl}
                    alt={lastOpenedBook.title}
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <MediaCover
                    title={lastOpenedBook.title}
                    category="light_novel"
                    className="w-full h-full"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div
                  className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"
                  style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                >
                  <span>{lastCompleted ? 'Selesai dibaca' : 'Terakhir dibaca'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{trail.allDateKeys.length} hari baca</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTimeId(lastOpenedBook.updatedAt)}</span>
                </div>

                <div
                  className="text-sm font-semibold truncate transition-colors"
                  style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
                >
                  {lastOpenedBook.title}
                </div>

                <div className="flex items-center gap-2.5">
                  <span
                    className="text-xs truncate max-w-[14rem] sm:max-w-sm"
                    style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                  >
                    {formatCheckpointParts(lastOpenedBook)}
                  </span>
                  <div
                    className="hidden sm:block flex-1 max-w-[14rem] h-1 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(4, pct)}%`,
                        backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                      }}
                    />
                  </div>
                  <span
                    className="text-xs font-medium tabular-nums shrink-0"
                    style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                  >
                    {lastCompleted ? '100%' : `${pct}%`}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenBook(lastOpenedBook);
                }}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-opacity hover:opacity-90 shrink-0 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                  color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                }}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {lastCompleted ? 'Baca Lagi' : 'Lanjutkan'}
                </span>
                <ChevronRight className="w-3.5 h-3.5 sm:hidden" />
              </button>
            </div>
          );
        })()}

      {/* MAIN BODY */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="aspect-[2/3] rounded-2xl bg-slate-200/60 dark:bg-white/[0.06] animate-pulse"
            />
          ))}
        </div>
      ) : subTab === 'novels' ? (
        savedNovels.length === 0 && cloudOnlyNovels.length === 0 ? (
          <div
            data-testid="library-empty-state"
            className="min-h-[58vh] flex flex-col items-center justify-center text-center px-4 py-10 gap-4 animate-fade-up"
          >
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 app-canvas-title">
              Library kamu masih kosong.
            </h2>

            <EmptyLibraryMascot />

            <p className="text-xs sm:text-sm font-medium text-slate-500 app-canvas-subtitle max-w-sm">
              Tarik &amp; lepas file buku <strong>.EPUB</strong> atau{' '}
              <strong>.TXT</strong> ke sini untuk mulai membaca.
            </p>

            <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
              <button
                type="button"
                disabled={importing}
                onClick={() => uploadInputRef.current?.click()}
                className="px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                  color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Pilih File .EPUB / .TXT</span>
              </button>
              <button
                type="button"
                onClick={onGoToCatalog}
                className="px-4 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))]"
                style={{
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Jelajahi Katalog</span>
              </button>
            </div>
          </div>
        ) : filteredNovels.length === 0 &&
          (cloudOnlyNovels.length === 0 || completionFilter !== 'all') ? (
          <div className="card-pro p-8 text-center space-y-2">
            <p className="text-sm font-bold text-slate-700 app-canvas-title">
              {searchQuery
                ? `Tidak ada buku yang cocok dengan pencarian “${searchQuery}”.`
                : completionFilter === 'completed'
                  ? 'Belum ada buku yang selesai / tamat dibaca.'
                  : 'Semua buku di Library sudah ditandai Tamat!'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCompletionFilter('all');
              }}
              className="text-xs font-bold text-[var(--db-accent,var(--accent,#a8c7fa))] hover:underline cursor-pointer"
            >
              Tampilkan Semua Buku
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          <div
            data-testid="library-grid"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5"
          >
            {filteredNovels.map((sb, idx) => {
              const pct = computeBookProgressPct(sb);
              const completed = isNovelBookCompleted(sb);
              const isLast = lastOpenedBook?.storageKey === sb.storageKey;
              const menuOpen = openCardMenuKey === sb.storageKey;

              return (
                <div
                  key={sb.storageKey}
                  className="animate-book-card group relative flex flex-col gap-2"
                  style={{ animationDelay: `${Math.min(idx, 9) * 35}ms` }}
                >
                  {/* Primary clickable book card (cover + title) */}
                  <button
                    type="button"
                    onClick={() => handleOpenBook(sb)}
                    className="w-full text-left cursor-pointer flex flex-col gap-2 focus:outline-none"
                  >
                    <div
                      className={`relative w-full aspect-[2/3] rounded-2xl overflow-hidden border shadow-lg bg-[var(--bg-surface,#1e1f20)]/50 transition-shadow duration-200 group-hover:shadow-xl ${
                        completed
                          ? 'border-[var(--db-border,var(--border-subtle,#333537))] group-hover:border-[var(--db-border,var(--border-subtle,#333537))]'
                          : 'border-white/10 group-hover:border-[var(--db-border,var(--border-subtle,#333537))]'
                      }`}
                    >
                      {sb.coverDataUrl ? (
                        <img
                          src={sb.coverDataUrl}
                          alt={sb.title}
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <MediaCover
                          title={sb.title}
                          category="light_novel"
                          className="w-full h-full"
                        />
                      )}

                      {/* Top-left Tamat / Selesai ribbon pill */}
                      {completed && (
                        <span
                          data-testid="book-completed-badge"
                          className="absolute top-2.5 left-2.5 z-10 px-2 py-0.5 rounded-full bg-[#131314]/85 border border-[var(--db-border,var(--border-subtle,#333537))] text-white text-[9px] font-extrabold uppercase tracking-wider shadow-md shadow-black/45 inline-flex items-center gap-1 leading-none"
                        >
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                          <span>Tamat</span>
                        </span>
                      )}

                      {/* Bottom progress overlay bar */}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-7 pb-2 px-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          {isLast ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#131314]/85 text-white text-[9px] font-extrabold shadow leading-none">
                              Terakhir
                            </span>
                          ) : completed ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#131314]/85 text-white text-[9px] font-extrabold shadow leading-none">
                              Selesai
                            </span>
                          ) : (
                            <span />
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded-md bg-black/65 text-[10px] font-mono font-extrabold leading-none ${
                              completed ? 'text-[var(--db-accent,var(--accent,#a8c7fa))]' : 'text-[var(--db-accent,var(--accent,#a8c7fa))]'
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1 rounded-full bg-white/20 overflow-hidden">
                          <div
                            className={`h-full rounded-full bg-gradient-to-r ${
                              completed
                                ? 'from-[var(--db-accent,var(--accent,#a8c7fa))] to-[var(--db-accent,var(--accent,#a8c7fa))]'
                                : 'from-[var(--db-accent,var(--accent,#a8c7fa))] to-[var(--db-accent,var(--accent,#a8c7fa))]'
                            }`}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="px-0.5 space-y-0.5 min-w-0">
                      <div className="text-xs sm:text-[13px] font-bold leading-snug line-clamp-2 text-slate-900 app-canvas-title group-hover:text-[var(--db-accent,var(--accent,#a8c7fa))] transition-colors">
                        {sb.title}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 app-canvas-subtitle truncate flex items-center gap-1">
                        <span className="truncate">
                          Bab {sb.currentChapter + 1}/
                          {Math.max(1, sb.chapterCount)}
                          {completed ? ' • Tamat' : ''} •{' '}
                          {formatCompactChars(sb.totalChars)}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500/85 app-canvas-subtitle inline-flex items-center gap-1 truncate max-w-full">
                        <Calendar className="w-2.5 h-2.5 text-[var(--db-accent,var(--accent,#a8c7fa))] shrink-0" />
                        <span className="truncate">
                          Mulai{' '}
                          {formatCompactDayMonthId(
                            (
                              bookTrailMap.get(sb.storageKey) ??
                              resolveBookReadingTrail(sb, allReadingLogs)
                            ).firstDateKey
                          )}{' '}
                          • {formatRelativeTimeId(sb.updatedAt)}
                        </span>
                      </div>
                    </div>
                  </button>

                  {/* Top-right ⋮ quick actions trigger */}
                  <button
                    type="button"
                    data-card-menu-root="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenCardMenuKey(menuOpen ? null : sb.storageKey);
                    }}
                    aria-label={`Menu untuk ${sb.title}`}
                    className="lib-card-menu-btn absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white/90 inline-flex items-center justify-center focus:opacity-100 transition cursor-pointer z-10"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {menuOpen && (
                    <div
                      data-card-menu-root="true"
                      className="yatsu-popover animate-scale-in absolute right-1 top-10 w-48 rounded-2xl p-1.5 z-30 space-y-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuKey(null);
                          handleOpenBook(sb);
                        }}
                        className="w-full px-3 py-1.5 rounded-xl text-xs font-bold text-left inline-flex items-center gap-2 hover:bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                        <span>{completed ? 'Baca Lagi' : 'Lanjutkan Baca'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuKey(null);
                          setStatsBookKey(sb.storageKey);
                          setSubTab('stats');
                        }}
                        className="w-full px-3 py-1.5 rounded-xl text-xs font-bold text-left inline-flex items-center gap-2 hover:bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] cursor-pointer"
                      >
                        <Gauge className="w-3.5 h-3.5 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                        <span>Statistik Novel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuKey(null);
                          void handleToggleCompleted(sb);
                        }}
                        className="w-full px-3 py-1.5 rounded-xl text-xs font-bold text-left inline-flex items-center gap-2 hover:bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] cursor-pointer"
                      >
                        {completed ? (
                          <>
                            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                            <span>Batal Tandai Tamat</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                            <span>Tandai Tamat (Selesai)</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuKey(null);
                          onLogReadingSession(sb.title, 30);
                        }}
                        className="w-full px-3 py-1.5 rounded-xl text-xs font-bold text-left inline-flex items-center gap-2 hover:bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                        <span>Catat Sesi (+Log)</span>
                      </button>
                      <div className="my-1 h-px bg-current/10" />
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuKey(null);
                          void handleDeleteBook(sb);
                        }}
                        className="w-full px-3 py-1.5 rounded-xl text-xs font-bold text-left inline-flex items-center gap-2 text-red-400 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Buku</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {cloudOnlyNovels
              .filter((snap) => {
                const done = isNovelBookCompleted(snap);
                if (completionFilter === 'completed' && !done) return false;
                if (completionFilter === 'reading' && done) return false;
                return true;
              })
              .map((snap) => {
              const snapDone = isNovelBookCompleted(snap);
              const pct = snapDone
                ? 100
                : Math.min(
                    100,
                    Math.max(
                      0,
                      Math.round(
                        ((snap.currentChapter + (snap.scrollRatio || 0)) /
                          Math.max(1, snap.chapterCount)) *
                          100
                      )
                    )
                  );
              return (
                <div
                  key={snap.storageKey}
                  className="group relative flex flex-col gap-2"
                >
                  <button
                    type="button"
                    data-testid="cloud-only-novel-card"
                    disabled={downloadingBookKey === snap.storageKey}
                    onClick={() => void handleOpenCloudNovel(snap)}
                    className="flex flex-col gap-2 text-left cursor-pointer disabled:opacity-75"
                  >
                    <div className="relative w-full aspect-[2/3] rounded-2xl overflow-hidden border-2 border-dashed border-[var(--db-border,var(--border-subtle,#333537))] bg-[var(--bg-surface,#1e1f20)]/40 flex flex-col items-center justify-center p-3 text-center gap-2 group-hover:border-[var(--db-border,var(--border-subtle,#333537))] transition">
                      {snapDone && (
                        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-[#131314]/85 text-white text-[9px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1 leading-none">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                          <span>Tamat</span>
                        </span>
                      )}
                      {downloadingBookKey === snap.storageKey ? (
                        <>
                          <Loader2 className="w-7 h-7 text-[var(--db-accent,var(--accent,#a8c7fa))] animate-spin" />
                          <span className="text-[10px] font-extrabold text-[var(--db-accent,var(--accent,#a8c7fa))]">
                            Mengunduh dari Cloud...
                          </span>
                        </>
                      ) : (
                        <>
                          <Cloud className="w-7 h-7 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                          <span className="text-[10px] font-extrabold text-[var(--db-accent,var(--accent,#a8c7fa))]">
                            Klik untuk Unduh &amp; Baca
                          </span>
                        </>
                      )}
                      <span className="text-[10px] font-mono opacity-65">
                        {snapDone ? 'Tamat • 100%' : `${pct}%`}
                      </span>
                    </div>
                    <div className="px-0.5 space-y-0.5 min-w-0">
                      <div className="text-xs sm:text-[13px] font-bold leading-snug line-clamp-2 text-slate-900 app-canvas-title">
                        {snap.title}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 app-canvas-subtitle">
                        Bab {snap.currentChapter + 1}/{snap.chapterCount}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    data-testid="cloud-only-delete-btn"
                    title="Hapus kartu novel ini permanen dari Cloud & Library"
                    aria-label={`Hapus ${snap.title} dari Cloud`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteCloudOnlyBook(snap);
                    }}
                    className="absolute top-2.5 right-2.5 z-10 w-7 h-7 rounded-full bg-[var(--bg-page,#131314)]/80 hover:bg-rose-600 border border-white/15 hover:border-rose-400 text-slate-300 hover:text-white inline-flex items-center justify-center shadow-md transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          /* LIST VIEW */
          <div className="space-y-3">
            <div className="grid md:grid-cols-2 gap-3.5">
              {filteredNovels.map((sb, idx) => {
                const pct = computeBookProgressPct(sb);
                const completed = isNovelBookCompleted(sb);
                const bookmarks = sb.bookmarks ?? [];
                const showBm = Boolean(expandedBookmarks[sb.storageKey]);
                const isLast = lastOpenedBook?.storageKey === sb.storageKey;

                return (
                  <div
                    key={sb.storageKey}
                    className="card-pro animate-book-card p-3.5 flex flex-col justify-between gap-3"
                    style={{ animationDelay: `${Math.min(idx, 9) * 30}ms` }}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => handleOpenBook(sb)}
                        className="shrink-0 cursor-pointer"
                      >
                        {sb.coverDataUrl ? (
                          <img
                            src={sb.coverDataUrl}
                            alt={sb.title}
                            decoding="async"
                            className="w-14 h-20 rounded-xl object-cover border border-white/10"
                          />
                        ) : (
                          <MediaCover
                            title={sb.title}
                            category="light_novel"
                            className="w-14 h-20 rounded-xl"
                          />
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenBook(sb)}
                            className="text-left min-w-0 cursor-pointer group"
                          >
                            <div className="text-sm font-bold text-slate-900 group-hover:text-[var(--db-accent,var(--accent,#a8c7fa))] line-clamp-2 leading-snug">
                              {sb.title}
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            {completed && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] border border-[var(--db-border,var(--border-subtle,#333537))] text-[10px] font-extrabold inline-flex items-center gap-1">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                                <span>Tamat</span>
                              </span>
                            )}
                            {isLast && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] text-[10px] font-extrabold">
                                Terakhir
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {formatCheckpointParts(sb)} • {formatCompactChars(sb.totalChars)} • Mulai{' '}
                          {formatShortDateId(
                            (
                              bookTrailMap.get(sb.storageKey) ??
                              resolveBookReadingTrail(sb, allReadingLogs)
                            ).firstDateKey
                          )}{' '}
                          • {formatRelativeTimeId(sb.updatedAt)}
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-current/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full bg-gradient-to-r ${
                                completed
                                  ? 'from-[var(--db-accent,var(--accent,#a8c7fa))] to-[var(--db-accent,var(--accent,#a8c7fa))]'
                                  : 'from-[var(--db-accent,var(--accent,#a8c7fa))] to-[var(--db-accent,var(--accent,#a8c7fa))]'
                              }`}
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                          <span
                            className={`text-[10px] font-mono font-bold shrink-0 ${
                              completed ? 'text-[var(--db-accent,var(--accent,#a8c7fa))]' : 'text-[var(--db-accent,var(--accent,#a8c7fa))]'
                            }`}
                          >
                            {completed ? 'Tamat • 100%' : `${pct}%`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {bookmarks.length > 0 && (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedBookmarks((prev) => ({
                              ...prev,
                              [sb.storageKey]: !prev[sb.storageKey],
                            }))
                          }
                          className="w-full px-2.5 py-1 rounded-xl border border-current/10 text-[11px] font-bold inline-flex items-center justify-between hover:bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Bookmark className="w-3 h-3 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                            <span>Bookmark ({bookmarks.length})</span>
                          </span>
                          {showBm ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {showBm && (
                          <div className="space-y-1 max-h-36 overflow-y-auto">
                            {bookmarks.map((bm) => (
                              <div
                                key={bm.id}
                                className="px-2.5 py-1.5 rounded-xl bg-current/5 flex items-start justify-between gap-2"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleOpenBook(sb, bm)}
                                  className="flex-1 min-w-0 text-left cursor-pointer group"
                                >
                                  <div className="text-[11px] font-bold text-[var(--db-accent,var(--accent,#a8c7fa))] group-hover:underline truncate">
                                    Bab {bm.chapterIndex + 1}: {bm.chapterTitle || `Bagian ${bm.chapterIndex + 1}`}
                                  </div>
                                  {bm.excerpt && (
                                    <div className="text-[11px] opacity-75 line-clamp-1">
                                      {bm.excerpt}
                                    </div>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeleteBookmark(sb.storageKey, bm.id)
                                  }
                                  title="Hapus bookmark"
                                  className="p-1 rounded-lg opacity-60 hover:opacity-100 hover:text-red-400 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-current/10">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenBook(sb)}
                          className="px-3 py-1.5 rounded-full bg-[var(--db-accent,var(--accent,#a8c7fa))] hover:bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Lanjutkan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStatsBookKey(sb.storageKey);
                            setSubTab('stats');
                          }}
                          className="px-3 py-1.5 rounded-full border border-current/15 text-xs font-bold inline-flex items-center gap-1 hover:bg-current/5 cursor-pointer"
                        >
                          <Gauge className="w-3 h-3 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                          <span>Statistik</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onLogReadingSession(sb.title, 30)}
                          className="px-3 py-1.5 rounded-full border border-current/15 text-xs font-bold inline-flex items-center gap-1 hover:bg-current/5 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>+ Log</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBook(sb)}
                        title="Hapus buku"
                        className="p-1.5 rounded-full opacity-60 hover:opacity-100 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {cloudOnlyNovels.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold opacity-70">
                  <Cloud className="w-3.5 h-3.5 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
                  <span>Dari perangkat lain ({cloudOnlyNovels.length})</span>
                </div>
                <div className="grid md:grid-cols-2 gap-3">
                  {cloudOnlyNovels.map((snap) => (
                    <div
                      key={snap.storageKey}
                      className="card-pro p-3 flex items-center gap-2 hover:border-[var(--db-border,var(--border-subtle,#333537))] transition"
                    >
                      <button
                        type="button"
                        disabled={downloadingBookKey === snap.storageKey}
                        onClick={() => void handleOpenCloudNovel(snap)}
                        className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer disabled:opacity-75"
                      >
                        {downloadingBookKey === snap.storageKey ? (
                          <Loader2 className="w-5 h-5 text-[var(--db-accent,var(--accent,#a8c7fa))] shrink-0 animate-spin" />
                        ) : (
                          <Cloud className="w-5 h-5 text-[var(--db-accent,var(--accent,#a8c7fa))] shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate">
                            {snap.title}
                          </div>
                          <div className="text-[11px] opacity-65">
                            {downloadingBookKey === snap.storageKey
                              ? 'Mengunduh file novel dari Cloud...'
                              : `Bab ${snap.currentChapter + 1}/${snap.chapterCount} • Klik untuk unduh & baca`}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        title="Hapus permanen dari Cloud & Library"
                        aria-label={`Hapus ${snap.title} dari Cloud`}
                        onClick={() => void handleDeleteCloudOnlyBook(snap)}
                        className="p-2 rounded-xl opacity-70 hover:opacity-100 hover:bg-rose-500/15 hover:text-rose-400 transition cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      ) : subTab === 'stats' ? (
        <Suspense
          fallback={
            <div className="card-pro p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Memuat statistik baca...</span>
            </div>
          }
        >
          <LibraryReadingStats
            logs={logs}
            dailyGoal={dailyGoal}
            savedNovels={savedNovels}
            cloudOnlyNovels={cloudOnlyNovels}
            selectedBookKey={statsBookKey}
            onSelectBookKey={setStatsBookKey}
            onOpenBook={handleOpenBook}
          />
        </Suspense>
      ) : subTab === 'notes' ? (
        allBookmarks.length === 0 ? (
          <div className="min-h-[42vh] flex flex-col items-center justify-center text-center px-4 py-10 gap-3 animate-fade-up">
            <div className="w-12 h-12 rounded-2xl bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] border border-[var(--db-border,var(--border-subtle,#333537))] flex items-center justify-center">
              <StickyNote className="w-6 h-6 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
            </div>
            <div className="space-y-1 max-w-sm">
              <h3 className="text-base font-extrabold text-slate-900 app-canvas-title">
                {searchQuery
                  ? `Tidak ada catatan cocok dengan "${searchQuery}"`
                  : 'Belum ada catatan atau bookmark.'}
              </h3>
              <p className="text-xs text-slate-500 app-canvas-subtitle">
                Simpan bookmark saat membaca buku agar muncul teratur di sini.
              </p>
            </div>
          </div>
        ) : (
          <div
            data-testid="library-notes-list"
            className="grid md:grid-cols-2 gap-3.5"
          >
            {allBookmarks.map(({ book, bookmark }) => (
              <div
                key={`${book.storageKey}-${bookmark.id}`}
                className="card-pro p-4 flex items-start justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => handleOpenBook(book, bookmark)}
                  className="flex-1 min-w-0 text-left space-y-1 cursor-pointer group"
                >
                  <div className="text-[11px] font-bold text-[var(--db-accent,var(--accent,#a8c7fa))] truncate">
                    {book.title}
                  </div>
                  <div className="text-xs font-extrabold group-hover:underline truncate">
                    Bab {bookmark.chapterIndex + 1}:{' '}
                    {bookmark.chapterTitle || `Bagian ${bookmark.chapterIndex + 1}`}
                    {typeof bookmark.vnIndex === 'number' && bookmark.vnIndex > 0
                      ? ` • Paragraf #${bookmark.vnIndex + 1}`
                      : ''}
                  </div>
                  {bookmark.excerpt && (
                    <p className="text-xs opacity-75 line-clamp-2">
                      {bookmark.excerpt}
                    </p>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleDeleteBookmark(book.storageKey, bookmark.id)
                  }
                  title="Hapus bookmark"
                  className="p-1.5 rounded-full opacity-60 hover:opacity-100 hover:text-red-400 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )
      ) : watchlistItems.length === 0 ? (
        <div className="min-h-[42vh] flex flex-col items-center justify-center text-center px-4 py-10 gap-3 animate-fade-up">
          <div className="w-12 h-12 rounded-2xl bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] border border-[var(--db-border,var(--border-subtle,#333537))] flex items-center justify-center">
            <Bookmark className="w-6 h-6 text-[var(--db-accent,var(--accent,#a8c7fa))]" />
          </div>
          <div className="space-y-1 max-w-sm">
            <h3 className="text-base font-extrabold text-slate-900 app-canvas-title">
              {searchQuery
                ? `Tidak ada media cocok dengan "${searchQuery}"`
                : 'Watchlist masih kosong.'}
            </h3>
            <p className="text-xs text-slate-500 app-canvas-subtitle">
              Tandai anime, manga, visual novel, atau novel favorit dari Katalog.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToCatalog}
            className="px-4 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))]"
            style={{
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
              color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
            }}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Jelajahi Katalog</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
          {watchlistItems.map((item) => {
            const watchedEps = watchedEpisodesMap[item.id] ?? [];
            return (
              <div
                key={item.id}
                className="card-pro p-3 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-2">
                  <div className="w-full aspect-[2/3] rounded-xl overflow-hidden border border-white/10">
                    <MediaCover
                      title={item.title}
                      category={item.category}
                      coverImage={item.coverImage}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-bold text-[var(--db-accent,var(--accent,#a8c7fa))]">
                      {item.section}
                    </span>
                    <div className="text-xs font-bold line-clamp-2 leading-snug">
                      {item.title}
                    </div>
                    {watchedEps.length > 0 && (
                      <div className="text-[10px] font-mono text-[var(--db-accent,var(--accent,#a8c7fa))] font-bold">
                        {watchedEps.length} ep selesai
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-current/10">
                  <button
                    type="button"
                    onClick={() => onOpenCatalogItem(item.title)}
                    className="px-2.5 py-1 rounded-full bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Buka</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveWatchlist(item)}
                    title="Hapus dari Watchlist"
                    className="p-1 rounded-full opacity-60 hover:opacity-100 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* RIWAYAT TERAKHIR BACA */}
      {!loading &&
        subTab === 'novels' &&
        !searchQuery.trim() &&
        (recentReadBooks.length > 0 || recentReadingLogs.length > 0) && (
          <section
            data-testid="library-reading-history"
            className="pt-2 space-y-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h3 className="db-section-title">Riwayat terakhir baca</h3>
                <span className="db-muted tabular-nums">
                  {recentReadBooks.length} novel
                </span>
              </div>
              {recentReadingLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSubTab('stats')}
                  className="db-btn-text shrink-0"
                >
                  Lihat statistik →
                </button>
              )}
            </div>

            <div className="grid gap-8 grid-cols-1 lg:grid-cols-2">
              {recentReadBooks.length > 0 && (
                <div className="space-y-2.5">
                  <div className="db-label">Novel terakhir dibuka</div>
                  <div className="db-ledger-list">
                    {recentReadBooks.map((sb) => {
                      const pct = computeBookProgressPct(sb);
                      const completed = isNovelBookCompleted(sb);
                      const trail =
                        bookTrailMap.get(sb.storageKey) ??
                        resolveBookReadingTrail(sb, allReadingLogs);
                      const allDates = trail.allDateKeys;
                      return (
                        <div key={`hist-${sb.storageKey}`} className="db-ledger-item">
                          <button
                            type="button"
                            onClick={() => handleOpenBook(sb)}
                            className="db-ledger-row w-full text-left cursor-pointer items-start"
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <div
                                className="w-9 h-12 rounded-[6px] overflow-hidden shrink-0 mt-0.5"
                                style={{
                                  backgroundColor: 'var(--db-surface-subtle)',
                                  border: '1px solid var(--db-border)',
                                }}
                              >
                                {sb.coverDataUrl ? (
                                  <img
                                    src={sb.coverDataUrl}
                                    alt={sb.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <MediaCover
                                    title={sb.title}
                                    category="light_novel"
                                    className="w-full h-full"
                                  />
                                )}
                              </div>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div
                                  className="text-xs sm:text-sm font-semibold truncate"
                                  style={{ color: 'var(--db-ink)' }}
                                >
                                  {sb.title}
                                </div>
                                <div className="db-muted truncate">
                                  {formatCheckpointParts(sb)}
                                </div>
                                <div className="db-faint tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                  <span>Mulai {formatShortDateId(trail.firstDateKey)}</span>
                                  <span>·</span>
                                  <span>{allDates.length} hari baca</span>
                                  {trail.totalLogMinutes > 0 && (
                                    <>
                                      <span>·</span>
                                      <span>{formatMinutesCompactId(trail.totalLogMinutes)}</span>
                                    </>
                                  )}
                                  <span>·</span>
                                  <span>Terakhir {formatRelativeTimeId(sb.updatedAt)}</span>
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 text-right tabular-nums pt-0.5">
                              {completed ? (
                                <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--db-ink)' }}>
                                  <span className="db-status-dot" />
                                  <span>Tamat</span>
                                </span>
                              ) : (
                                <span className="text-xs font-semibold" style={{ color: 'var(--db-ink)' }}>
                                  {pct}%
                                </span>
                              )}
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {recentReadingLogs.length > 0 && (
                <div className="space-y-2.5">
                  <div className="db-label">Sesi baca tercatat</div>
                  <div className="db-ledger-list">
                    {recentReadingLogs.map((log) => (
                      <div key={`rlog-${log.id}`} className="db-ledger-item">
                        <div className="db-ledger-row items-center py-2.5">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div
                              className="text-xs sm:text-sm font-semibold truncate"
                              style={{ color: 'var(--db-ink)' }}
                            >
                              {log.title}
                            </div>
                            <div className="db-faint tabular-nums">
                              {log.logged_date}
                            </div>
                          </div>
                          <div className="shrink-0 text-right tabular-nums text-xs">
                            <span
                              className="font-semibold"
                              style={{ color: 'var(--db-ink)' }}
                            >
                              {Math.round(log.duration_minutes || 0)} mnt
                            </span>
                            {(log.characters_read ?? 0) > 0 && (
                              <span className="db-muted">
                                {' · '}
                                {Number(log.characters_read).toLocaleString('id-ID')} huruf
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

      {missingBook &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-[var(--bg-page,#131314)]/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setMissingBook(null)}
          >
          <div
            className="w-full max-w-sm rounded-2xl app-surface p-5 space-y-3 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] border border-[var(--db-border,var(--border-subtle,#333537))] text-[var(--db-accent,var(--accent,#a8c7fa))]">
                <Cloud className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-extrabold text-slate-900">
                File novel belum selesai terunggah ke Cloud
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              <b>{missingBook.title}</b> sudah tercatat di Bab{' '}
              {missingBook.currentChapter + 1} (
              {Math.min(
                100,
                Math.round(
                  ((missingBook.currentChapter + (missingBook.scrollRatio || 0)) /
                    Math.max(1, missingBook.chapterCount)) *
                    100
                )
              )}
              %), tetapi file bukunya belum ada di Cloud Storage (kemungkinan
              browser/HP tempat import sempat ditutup sebelum unggah selesai
              atau ukuran file sebelumnya terlalu besar).
            </p>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 space-y-1.5">
              <p className="font-bold text-slate-800">Cara sinkron otomatis:</p>
              <p>
                1. Buka sebentar tab <b>Library</b> di HP / browser tempat kamu
                pertama kali import buku ini — sekarang file besar otomatis
                dikompres &amp; dipecah agar pasti masuk Cloud.
              </p>
              <p>
                2. Setelah selesai, klik <b>Cek &amp; Unduh dari Cloud</b> di
                bawah (otomatis langsung buka di Bab{' '}
                {missingBook.currentChapter + 1}).
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                data-testid="missing-book-retry-cloud"
                disabled={downloadingBookKey === missingBook.storageKey}
                onClick={() => void handleOpenCloudNovel(missingBook)}
                className="w-full btn-crimson py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {downloadingBookKey === missingBook.storageKey ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Cek &amp; Unduh dari Cloud Sekarang</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMissingBook(null);
                    uploadInputRef.current?.click();
                  }}
                  className="py-2 px-3 rounded-xl border border-slate-300/60 hover:bg-slate-100/10 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import File</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMissingBook(null)}
                  className="py-2 px-3 rounded-xl border border-slate-300/60 hover:bg-slate-100/10 text-xs font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
              <button
                type="button"
                data-testid="missing-book-delete-cloud"
                onClick={() => void handleDeleteCloudOnlyBook(missingBook)}
                className="w-full py-2 px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/35 text-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Permanen dari Cloud &amp; Library</span>
              </button>
            </div>
          </div>
          </div>,
          document.body
        )}

      {readerTarget && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[120] bg-[var(--bg-page,#131314)]/75 flex items-center justify-center text-white gap-2 text-sm font-bold animate-fade-in">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Membuka reader...</span>
            </div>
          }
        >
          <JapaneseNovelReaderModal
            target={readerTarget}
            userId={userId}
            onClose={() => {
              try {
                localStorage.removeItem('philia_reader_open_v1');
              } catch {
                // abaikan
              }
              setReaderTarget(null);
            }}
            onLogReadingSession={(title, mins, chars) =>
              onLogReadingSession(title, mins, chars)
            }
            onBookLibraryChanged={() => {
              void refreshLibrary();
              scheduleCloudLibraryPush(userId);
            }}
          />
        </Suspense>
      )}

      {yatsuImportOpen && (
        <Suspense fallback={null}>
          <YatsuImportModal
            open={yatsuImportOpen}
            onClose={() => setYatsuImportOpen(false)}
            userId={userId}
            onImported={() => onImportedProgress?.()}
          />
        </Suspense>
      )}
    </div>
  );
};
