import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Flame,
  Gauge,
  Type,
} from 'lucide-react';
import { ActivityHeatmap } from './ActivityHeatmap';
import { MediaCover } from './MediaCover';
import {
  isNovelBookCompleted,
  type NovelProgressSnapshot,
  type StoredNovelSummary,
} from '../lib/epubReaderStore';
import {
  computeCharsPerHour,
  formatEstimatedRemaining,
  getLocalDateKey,
  loadReaderStats,
  READER_STATS_CHANGED_EVENT,
  type ReaderBookLifetimeStats,
  type ReaderSessionRecord,
} from '../lib/readerStatsStore';
import type { ImmersionLog } from '../types';

interface LibraryReadingStatsProps {
  logs: ImmersionLog[];
  dailyGoal: number;
  savedNovels?: StoredNovelSummary[];
  cloudOnlyNovels?: NovelProgressSnapshot[];
  selectedBookKey?: string | null;
  onSelectBookKey?: (bookKey: string | null) => void;
  onOpenBook?: (book: StoredNovelSummary) => void;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAY_NAMES_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

const READING_CATEGORIES = new Set<string>([
  'light_novel',
  'book',
  'manga',
  'visual_novel',
  'reading',
]);

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((part) => Number(part));
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  return `${d} ${MONTH_NAMES_ID[m - 1]?.slice(0, 3)} ${y} · ${DAY_NAMES_ID[date.getDay()]}`;
}

function formatShortDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((part) => Number(part));
  if (!y || !m || !d) return dateKey;
  return `${d} ${MONTH_NAMES_ID[m - 1]?.slice(0, 3)} ${y}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map((part) => Number(part));
  if (!y || !m) return monthKey;
  return `${MONTH_NAMES_ID[m - 1] ?? m} ${y}`;
}

function formatDuration(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '0 mnt';
  if (totalMinutes < 1) return '< 1 mnt';
  if (totalMinutes < 60) return `${Math.round(totalMinutes)} mnt`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = Math.round(totalMinutes % 60);
  return minutes ? `${hours} jam ${minutes} mnt` : `${hours} jam`;
}

function normalizeTitle(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function titlesMatch(a: string, b: string): boolean {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4) {
    return na.includes(nb) || nb.includes(na);
  }
  return false;
}

interface DailyStatBucket {
  dateKey: string;
  minutes: number;
  chars: number;
  sessions: number;
}

interface PerNovelStatItem {
  key: string;
  title: string;
  author?: string;
  coverDataUrl?: string;
  inLibrary: boolean;
  summaryBook?: StoredNovelSummary;
  isCompleted: boolean;
  currentChapter: number;
  chapterCount: number;
  progressPct: number;
  totalBookChars: number;
  checkpointChars: number;
  trackedChars: number;
  displayChars: number;
  charsSource: 'tracked' | 'progress' | 'none';
  minutes: number;
  sessionsCount: number;
  activeDays: number;
  firstDateKey: string;
  lastDateKey: string;
  cpm: number;
  cph: number;
  bestCph: number;
  pairedMinutesForSpeed: number;
  pairedCharsForSpeed: number;
  dailyBuckets: DailyStatBucket[];
  syntheticLogs: ImmersionLog[];
}

export const LibraryReadingStats: React.FC<LibraryReadingStatsProps> = ({
  logs,
  dailyGoal,
  savedNovels = [],
  cloudOnlyNovels = [],
  selectedBookKey = null,
  onSelectBookKey,
  onOpenBook,
}) => {
  const [internalSelectedKey, setInternalSelectedKey] = useState<string | null>(
    selectedBookKey
  );
  const [statsTick, setStatsTick] = useState(0);
  const [historyMode, setHistoryMode] = useState<'daily' | 'monthly' | 'yearly'>(
    'monthly'
  );

  useEffect(() => {
    setInternalSelectedKey(selectedBookKey ?? null);
  }, [selectedBookKey]);

  useEffect(() => {
    const onChanged = () => setStatsTick((t) => t + 1);
    window.addEventListener(READER_STATS_CHANGED_EVENT, onChanged);
    return () =>
      window.removeEventListener(READER_STATS_CHANGED_EVENT, onChanged);
  }, []);

  const activeKey = onSelectBookKey ? selectedBookKey ?? null : internalSelectedKey;
  const selectKey = (next: string | null) => {
    if (onSelectBookKey) onSelectBookKey(next);
    else setInternalSelectedKey(next);
  };

  const readingLogs = useMemo(
    () => logs.filter((log) => READING_CATEGORIES.has(log.category)),
    [logs]
  );

  const readerStats = useMemo(() => {
    void statsTick;
    return loadReaderStats();
  }, [statsTick]);

  // Build unified, non-double-counted per-novel statistics across Library + ReaderStats + ImmersionLogs
  const { novelStats, externalStats, allCombinedLogs } = useMemo(() => {
    const claimedLogIds = new Set<string>();
    const claimedReaderKeys = new Set<string>();
    const claimedSessionIds = new Set<string>();

    const buildLibraryEntry = (
      book: {
        storageKey: string;
        title: string;
        author?: string;
        fileName: string;
        coverDataUrl?: string;
        totalChars: number;
        chapterCount: number;
        currentChapter: number;
        scrollRatio: number;
        isCompleted?: boolean;
        completionOverridden?: boolean;
        startedAt?: number;
        readDates?: string[];
        updatedAt: number;
      },
      summaryBook?: StoredNovelSummary
    ): PerNovelStatItem => {
      const baseFileName = book.fileName.replace(/\.(epub|txt|html?|xhtml)$/i, '');

      const matchedLogs = readingLogs.filter((l) => {
        if (claimedLogIds.has(l.id)) return false;
        return (
          titlesMatch(l.title, book.title) ||
          (baseFileName.length >= 4 && titlesMatch(l.title, baseFileName))
        );
      });
      matchedLogs.forEach((l) => claimedLogIds.add(l.id));

      let matchedReaderBook: ReaderBookLifetimeStats | null =
        readerStats.books[book.storageKey] ?? null;
      if (matchedReaderBook) {
        claimedReaderKeys.add(book.storageKey);
      } else {
        for (const [k, rb] of Object.entries(readerStats.books)) {
          if (claimedReaderKeys.has(k)) continue;
          if (titlesMatch(rb.bookTitle, book.title)) {
            matchedReaderBook = rb;
            claimedReaderKeys.add(k);
            break;
          }
        }
      }

      const matchedSessions: ReaderSessionRecord[] = readerStats.sessions.filter(
        (s) => {
          if (claimedSessionIds.has(s.id)) return false;
          return (
            s.bookKey === book.storageKey ||
            (matchedReaderBook && s.bookKey === matchedReaderBook.bookKey) ||
            titlesMatch(s.bookTitle, book.title)
          );
        }
      );
      matchedSessions.forEach((s) => claimedSessionIds.add(s.id));

      // Aggregate per-date without double-counting between ImmersionLogs and local ReaderSessions
      const logByDate = new Map<
        string,
        { minutes: number; chars: number; sessions: number }
      >();
      for (const l of matchedLogs) {
        if (!DATE_KEY_RE.test(l.logged_date)) continue;
        const cur = logByDate.get(l.logged_date) ?? {
          minutes: 0,
          chars: 0,
          sessions: 0,
        };
        cur.minutes += l.duration_minutes || 0;
        cur.chars += Math.max(0, l.characters_read ?? 0);
        cur.sessions += 1;
        logByDate.set(l.logged_date, cur);
      }

      const readerByDate = new Map<
        string,
        { minutes: number; chars: number; sessions: number; sec: number }
      >();
      for (const s of matchedSessions) {
        if (!DATE_KEY_RE.test(s.dateStr)) continue;
        const cur = readerByDate.get(s.dateStr) ?? {
          minutes: 0,
          chars: 0,
          sessions: 0,
          sec: 0,
        };
        cur.sec += Math.max(0, s.activeSec || 0);
        cur.minutes = cur.sec / 60;
        cur.chars += Math.max(0, s.charsRead || 0);
        cur.sessions += 1;
        readerByDate.set(s.dateStr, cur);
      }

      const dateSet = new Set<string>([
        ...logByDate.keys(),
        ...readerByDate.keys(),
      ]);
      for (const rd of book.readDates ?? []) {
        if (DATE_KEY_RE.test(rd)) dateSet.add(rd);
      }
      if (book.startedAt && book.startedAt > 0) {
        dateSet.add(getLocalDateKey(book.startedAt));
      }
      if (book.updatedAt && book.updatedAt > 0) {
        dateSet.add(getLocalDateKey(book.updatedAt));
      }

      const dailyBuckets: DailyStatBucket[] = [];
      let totalMinsFromDays = 0;
      let totalCharsFromDays = 0;
      let totalSessionsFromDays = 0;
      let pairedMinutesForSpeed = 0;
      let pairedCharsForSpeed = 0;

      for (const dk of Array.from(dateSet).sort()) {
        const lg = logByDate.get(dk);
        const rd = readerByDate.get(dk);
        const minutes = Math.max(lg?.minutes ?? 0, rd?.minutes ?? 0);
        const chars = Math.max(lg?.chars ?? 0, rd?.chars ?? 0);
        const sessions = Math.max(lg?.sessions ?? 0, rd?.sessions ?? 0);
        if (minutes > 0 || chars > 0 || sessions > 0) {
          dailyBuckets.push({ dateKey: dk, minutes, chars, sessions });
          totalMinsFromDays += minutes;
          totalCharsFromDays += chars;
          totalSessionsFromDays += sessions;
          if (minutes > 0 && chars > 0) {
            pairedMinutesForSpeed += minutes;
            pairedCharsForSpeed += chars;
          }
        }
      }

      const lifetimeReaderMins = (matchedReaderBook?.totalActiveSec ?? 0) / 60;
      const lifetimeReaderChars = matchedReaderBook?.totalCharsRead ?? 0;

      const minutes = Math.max(totalMinsFromDays, lifetimeReaderMins);
      const trackedChars = Math.max(totalCharsFromDays, lifetimeReaderChars);
      const sessionsCount = Math.max(
        totalSessionsFromDays,
        matchedReaderBook?.sessionsCount ?? 0
      );

      if (
        pairedMinutesForSpeed <= 0 &&
        lifetimeReaderMins > 0 &&
        lifetimeReaderChars > 0
      ) {
        pairedMinutesForSpeed = lifetimeReaderMins;
        pairedCharsForSpeed = lifetimeReaderChars;
      }

      const completed = isNovelBookCompleted(book);
      const safeChapters = Math.max(1, book.chapterCount);
      const clampedRatio = Math.min(1, Math.max(0, book.scrollRatio || 0));
      const progressPct = completed
        ? 100
        : Math.min(
            100,
            Math.max(
              0,
              Math.round(((book.currentChapter + clampedRatio) / safeChapters) * 100)
            )
          );
      const checkpointChars =
        book.totalChars > 0
          ? completed
            ? book.totalChars
            : Math.min(
                book.totalChars,
                Math.round(
                  ((book.currentChapter + clampedRatio) / safeChapters) *
                    book.totalChars
                )
              )
          : 0;

      const displayChars = Math.max(trackedChars, checkpointChars);
      const charsSource: 'tracked' | 'progress' | 'none' =
        trackedChars > 0
          ? 'tracked'
          : checkpointChars > 0
            ? 'progress'
            : 'none';

      const cph =
        pairedMinutesForSpeed >= 0.15 && pairedCharsForSpeed > 0
          ? computeCharsPerHour(
              pairedCharsForSpeed,
              Math.round(pairedMinutesForSpeed * 60)
            )
          : 0;
      const cpm = cph > 0 ? Math.round(cph / 60) : 0;

      const sortedDates = Array.from(dateSet).filter((d) => DATE_KEY_RE.test(d)).sort();
      const firstDateKey = sortedDates[0] ?? '';
      const lastDateKey = sortedDates[sortedDates.length - 1] ?? '';

      // Synthetic logs for ActivityHeatmap & per-novel timeline (includes local Reader sessions not yet in Supabase)
      const syntheticLogs: ImmersionLog[] = [...matchedLogs];
      for (const b of dailyBuckets) {
        const lg = logByDate.get(b.dateKey);
        const extraMins = Math.max(0, Math.round(b.minutes - (lg?.minutes ?? 0)));
        const extraChars = Math.max(0, Math.round(b.chars - (lg?.chars ?? 0)));
        if (extraMins > 0 || extraChars > 0) {
          syntheticLogs.push({
            id: `reader-syn-${book.storageKey}-${b.dateKey}`,
            user_id: 'local',
            title: book.title,
            category: 'light_novel',
            duration_minutes: Math.max(1, extraMins),
            cards_mined: 0,
            characters_read: extraChars,
            notes: 'Philia Reader',
            logged_date: b.dateKey,
            created_at: `${b.dateKey}T12:00:00Z`,
          });
        }
      }

      return {
        key: book.storageKey,
        title: book.title,
        author: book.author,
        coverDataUrl: book.coverDataUrl,
        inLibrary: true,
        summaryBook,
        isCompleted: completed,
        currentChapter: book.currentChapter,
        chapterCount: safeChapters,
        progressPct,
        totalBookChars: book.totalChars,
        checkpointChars,
        trackedChars,
        displayChars,
        charsSource,
        minutes,
        sessionsCount,
        activeDays: Math.max(dailyBuckets.length, sortedDates.length),
        firstDateKey,
        lastDateKey,
        cpm,
        cph,
        bestCph: Math.max(cph, matchedReaderBook?.bestCph ?? 0),
        pairedMinutesForSpeed,
        pairedCharsForSpeed,
        dailyBuckets: dailyBuckets.sort((a, b) =>
          b.dateKey.localeCompare(a.dateKey)
        ),
        syntheticLogs,
      };
    };

    const libItems: PerNovelStatItem[] = [];
    for (const sb of savedNovels) {
      libItems.push(buildLibraryEntry(sb, sb));
    }
    for (const snap of cloudOnlyNovels) {
      libItems.push(buildLibraryEntry(snap, undefined));
    }

    // Remaining external reading logs (e.g. Fushi, Yatsu Reader, Manga, etc.)
    const extMap = new Map<
      string,
      {
        title: string;
        logs: ImmersionLog[];
        byDate: Map<string, { minutes: number; chars: number; sessions: number }>;
      }
    >();

    for (const l of readingLogs) {
      if (claimedLogIds.has(l.id)) continue;
      const key = normalizeTitle(l.title) || l.title;
      const cur = extMap.get(key) ?? {
        title: l.title,
        logs: [] as ImmersionLog[],
        byDate: new Map<
          string,
          { minutes: number; chars: number; sessions: number }
        >(),
      };
      cur.logs.push(l);
      if (DATE_KEY_RE.test(l.logged_date)) {
        const d = cur.byDate.get(l.logged_date) ?? {
          minutes: 0,
          chars: 0,
          sessions: 0,
        };
        d.minutes += l.duration_minutes || 0;
        d.chars += Math.max(0, l.characters_read ?? 0);
        d.sessions += 1;
        cur.byDate.set(l.logged_date, d);
      }
      extMap.set(key, cur);
    }

    const extItems: PerNovelStatItem[] = [];
    for (const [normKey, entry] of extMap.entries()) {
      const dailyBuckets: DailyStatBucket[] = [];
      let totalMins = 0;
      let totalChars = 0;
      let totalSessions = 0;
      let pairedMins = 0;
      let pairedChars = 0;
      for (const [dk, v] of entry.byDate.entries()) {
        dailyBuckets.push({
          dateKey: dk,
          minutes: v.minutes,
          chars: v.chars,
          sessions: v.sessions,
        });
        totalMins += v.minutes;
        totalChars += v.chars;
        totalSessions += v.sessions;
        if (v.minutes > 0 && v.chars > 0) {
          pairedMins += v.minutes;
          pairedChars += v.chars;
        }
      }
      dailyBuckets.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
      const cph =
        pairedMins >= 0.15 && pairedChars > 0
          ? computeCharsPerHour(pairedChars, Math.round(pairedMins * 60))
          : 0;
      extItems.push({
        key: `ext:${normKey}`,
        title: entry.title,
        inLibrary: false,
        isCompleted: false,
        currentChapter: 0,
        chapterCount: 0,
        progressPct: 0,
        totalBookChars: 0,
        checkpointChars: 0,
        trackedChars: totalChars,
        displayChars: totalChars,
        charsSource: totalChars > 0 ? 'tracked' : 'none',
        minutes: totalMins,
        sessionsCount: totalSessions,
        activeDays: dailyBuckets.length,
        firstDateKey: dailyBuckets[dailyBuckets.length - 1]?.dateKey ?? '',
        lastDateKey: dailyBuckets[0]?.dateKey ?? '',
        cpm: cph > 0 ? Math.round(cph / 60) : 0,
        cph,
        bestCph: cph,
        pairedMinutesForSpeed: pairedMins,
        pairedCharsForSpeed: pairedChars,
        dailyBuckets,
        syntheticLogs: entry.logs,
      });
    }

    libItems.sort(
      (a, b) =>
        b.displayChars - a.displayChars ||
        b.minutes - a.minutes ||
        b.lastDateKey.localeCompare(a.lastDateKey)
    );
    extItems.sort((a, b) => b.minutes - a.minutes || b.displayChars - a.displayChars);

    const combinedLogs: ImmersionLog[] = [
      ...libItems.flatMap((i) => i.syntheticLogs),
      ...extItems.flatMap((i) => i.syntheticLogs),
    ];

    return {
      novelStats: libItems,
      externalStats: extItems,
      allCombinedLogs: combinedLogs,
    };
  }, [readingLogs, readerStats, savedNovels, cloudOnlyNovels]);

  const allItems = useMemo(
    () => [...novelStats, ...externalStats],
    [novelStats, externalStats]
  );

  const selectedNovel = useMemo(
    () => (activeKey ? allItems.find((item) => item.key === activeKey) ?? null : null),
    [activeKey, allItems]
  );

  // Scoped metrics (either 1 specific novel OR combined across all reading)
  const scopedSummary = useMemo(() => {
    const scopeItems = selectedNovel ? [selectedNovel] : allItems;
    const scopeLogs = selectedNovel
      ? selectedNovel.syntheticLogs
      : allCombinedLogs;

    const totalMinutes = scopeItems.reduce((s, b) => s + b.minutes, 0);
    const totalChars = scopeItems.reduce((s, b) => s + b.displayChars, 0);
    const trackedCharsOnly = scopeItems.reduce((s, b) => s + b.trackedChars, 0);
    const totalSessions = scopeItems.reduce((s, b) => s + b.sessionsCount, 0);

    const pairedMins = scopeItems.reduce((s, b) => s + b.pairedMinutesForSpeed, 0);
    const pairedChars = scopeItems.reduce((s, b) => s + b.pairedCharsForSpeed, 0);
    const avgCph =
      pairedMins >= 0.15 && pairedChars > 0
        ? computeCharsPerHour(pairedChars, Math.round(pairedMins * 60))
        : 0;
    const avgCpm = avgCph > 0 ? Math.round(avgCph / 60) : 0;

    // Build daily / monthly / yearly history from scoped items
    const dailyMap = new Map<string, DailyStatBucket>();
    const activeDaySet = new Set<string>();

    for (const item of scopeItems) {
      if (item.firstDateKey) activeDaySet.add(item.firstDateKey);
      if (item.lastDateKey) activeDaySet.add(item.lastDateKey);
      for (const b of item.dailyBuckets) {
        activeDaySet.add(b.dateKey);
        const cur = dailyMap.get(b.dateKey) ?? {
          dateKey: b.dateKey,
          minutes: 0,
          chars: 0,
          sessions: 0,
        };
        cur.minutes += b.minutes;
        cur.chars += b.chars;
        cur.sessions += b.sessions;
        dailyMap.set(b.dateKey, cur);
      }
    }

    const monthlyMap = new Map<
      string,
      {
        key: string;
        minutes: number;
        chars: number;
        sessions: number;
        days: Set<string>;
      }
    >();
    const yearlyMap = new Map<
      string,
      {
        key: string;
        minutes: number;
        chars: number;
        sessions: number;
        days: Set<string>;
        months: Set<string>;
      }
    >();

    for (const d of dailyMap.values()) {
      const mKey = d.dateKey.slice(0, 7);
      const m = monthlyMap.get(mKey) ?? {
        key: mKey,
        minutes: 0,
        chars: 0,
        sessions: 0,
        days: new Set<string>(),
      };
      m.minutes += d.minutes;
      m.chars += d.chars;
      m.sessions += d.sessions;
      m.days.add(d.dateKey);
      monthlyMap.set(mKey, m);

      const yKey = d.dateKey.slice(0, 4);
      const y = yearlyMap.get(yKey) ?? {
        key: yKey,
        minutes: 0,
        chars: 0,
        sessions: 0,
        days: new Set<string>(),
        months: new Set<string>(),
      };
      y.minutes += d.minutes;
      y.chars += d.chars;
      y.sessions += d.sessions;
      y.days.add(d.dateKey);
      y.months.add(mKey);
      yearlyMap.set(yKey, y);
    }

    const activeDays = Math.max(dailyMap.size, activeDaySet.size);
    const minutesPerDay = activeDays > 0 ? totalMinutes / activeDays : 0;

    return {
      totalMinutes,
      totalChars,
      trackedCharsOnly,
      totalSessions,
      activeDays,
      minutesPerDay,
      avgCpm,
      avgCph,
      titleCount: scopeItems.length,
      scopeLogs,
      daily: Array.from(dailyMap.values()).sort((a, b) =>
        b.dateKey.localeCompare(a.dateKey)
      ),
      monthly: Array.from(monthlyMap.values()).sort((a, b) =>
        b.key.localeCompare(a.key)
      ),
      yearly: Array.from(yearlyMap.values()).sort((a, b) =>
        b.key.localeCompare(a.key)
      ),
    };
  }, [selectedNovel, allItems, allCombinedLogs]);

  if (allItems.length === 0) {
    return (
      <div className="card-pro p-8 sm:p-10 text-center space-y-3 border-2 border-dashed border-white/15">
        <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center mx-auto">
          <BookOpen className="w-7 h-7 text-indigo-400" />
        </div>
        <h3 className="text-base font-extrabold text-slate-900 app-canvas-title">
          Belum ada statistik baca
        </h3>
        <p className="text-xs text-slate-500 app-canvas-subtitle max-w-md mx-auto">
          Impor file EPUB/TXT ke Library lalu mulai membaca di Philia Reader —
          waktu baca, jumlah karakter, dan kecepatan baca per novel akan tercatat
          otomatis di sini dan di Riwayat Activity.
        </p>
      </div>
    );
  }

  return (
    <div data-testid="library-stats-root" className="space-y-4 animate-fade-in">
      {/* PER-NOVEL SCOPE SELECTOR BAR */}
      {novelStats.length > 0 && (
        <div
          data-testid="stats-novel-selector"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
        >
          <button
            type="button"
            onClick={() => selectKey(null)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition shrink-0 cursor-pointer ${
              !selectedNovel
                ? 'bg-indigo-500 text-white border-indigo-400 shadow-sm'
                : 'yatsu-pill-tray yatsu-pill-btn border-white/10 opacity-85 hover:opacity-100'
            }`}
          >
            Semua Bacaan ({allItems.length})
          </button>

          {novelStats.map((item) => {
            const active = selectedNovel?.key === item.key;
            return (
              <button
                key={`pill-${item.key}`}
                type="button"
                onClick={() => selectKey(active ? null : item.key)}
                className={`pl-1.5 pr-3 py-1 rounded-full text-xs font-bold border inline-flex items-center gap-2 transition shrink-0 max-w-[230px] cursor-pointer ${
                  active
                    ? item.isCompleted
                      ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))] shadow-sm'
                      : 'bg-indigo-500 text-white border-indigo-400 shadow-sm'
                    : 'yatsu-pill-tray yatsu-pill-btn border-white/10 opacity-85 hover:opacity-100'
                }`}
              >
                <span className="w-5 h-5 rounded-full overflow-hidden bg-[var(--bg-elevated,#282a2c)] shrink-0 inline-flex items-center justify-center border border-white/15">
                  {item.coverDataUrl ? (
                    <img
                      src={item.coverDataUrl}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <BookOpen className="w-3 h-3 text-indigo-300" />
                  )}
                </span>
                <span className="truncate">{item.title}</span>
                {item.isCompleted ? (
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] text-[9px] font-extrabold leading-none shrink-0">
                    ✓
                  </span>
                ) : (
                  <span className="text-[10px] font-mono opacity-80 shrink-0">
                    {item.progressPct}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* SELECTED NOVEL DETAIL HERO CARD */}
      {selectedNovel && (
        <div
          data-testid="stats-selected-novel-card"
          className="card-pro p-4 flex flex-col sm:flex-row sm:items-center gap-4 border border-indigo-400/30"
        >
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div className="w-16 h-24 rounded-xl overflow-hidden border border-white/15 shadow-md shrink-0 bg-[var(--bg-surface,#1e1f20)]/60">
              {selectedNovel.coverDataUrl ? (
                <img
                  src={selectedNovel.coverDataUrl}
                  alt={selectedNovel.title}
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              ) : (
                <MediaCover
                  title={selectedNovel.title}
                  category="light_novel"
                  className="w-full h-full"
                />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => selectKey(null)}
                  className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/15 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>Semua Novel</span>
                </button>
                {selectedNovel.isCompleted && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] border border-[var(--db-border,var(--border-subtle,#333537))] text-[var(--db-accent,var(--accent,#a8c7fa))] text-[10px] font-extrabold inline-flex items-center gap-1 leading-none">
                    <Check className="w-3 h-3 stroke-[3]" />
                    <span>Tamat / Selesai</span>
                  </span>
                )}
                {selectedNovel.firstDateKey && (
                  <span className="text-[10px] font-mono text-slate-400 inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-indigo-400" />
                    <span>
                      Mulai {formatShortDate(selectedNovel.firstDateKey)}
                      {selectedNovel.lastDateKey &&
                      selectedNovel.lastDateKey !== selectedNovel.firstDateKey
                        ? ` → ${formatShortDate(selectedNovel.lastDateKey)}`
                        : ''}
                    </span>
                  </span>
                )}
              </div>

              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 app-canvas-title leading-snug">
                  {selectedNovel.title}
                </h3>
                {selectedNovel.author && (
                  <div className="text-[11px] text-slate-500 app-canvas-subtitle">
                    {selectedNovel.author}
                  </div>
                )}
              </div>

              {selectedNovel.inLibrary && selectedNovel.totalBookChars > 0 && (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-slate-500 app-canvas-subtitle">
                      Bab {selectedNovel.currentChapter + 1}/
                      {selectedNovel.chapterCount} •{' '}
                      {selectedNovel.checkpointChars.toLocaleString('id-ID')} /{' '}
                      {selectedNovel.totalBookChars.toLocaleString('id-ID')} huruf
                    </span>
                    <span
                      className={`font-mono font-extrabold ${
                        selectedNovel.isCompleted
                          ? 'text-[var(--db-accent,var(--accent,#a8c7fa))]'
                          : 'text-indigo-400'
                      }`}
                    >
                      {selectedNovel.isCompleted
                        ? 'Tamat • 100%'
                        : `${selectedNovel.progressPct}% • ${formatEstimatedRemaining(
                            Math.max(
                              0,
                              selectedNovel.totalBookChars -
                                selectedNovel.checkpointChars
                            ),
                            selectedNovel.cph
                          )}`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${
                        selectedNovel.isCompleted
                          ? 'from-[var(--db-accent,var(--accent,#a8c7fa))] to-[var(--db-accent,var(--accent,#a8c7fa))]'
                          : 'from-indigo-400 to-[var(--db-accent,var(--accent,#a8c7fa))]'
                      }`}
                      style={{ width: `${Math.max(4, selectedNovel.progressPct)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {selectedNovel.summaryBook && onOpenBook && (
            <button
              type="button"
              onClick={() => onOpenBook(selectedNovel.summaryBook!)}
              className="px-4 py-2 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-500/20 transition shrink-0 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{selectedNovel.isCompleted ? 'Baca Lagi' : 'Buka Reader'}</span>
            </button>
          )}
        </div>
      )}

      {/* 4 TOP KPI CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card-pro p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Total Waktu Baca
            <Clock className="w-3.5 h-3.5 text-indigo-400" />
          </div>
          <div className="text-xl font-extrabold font-mono text-slate-900 app-canvas-title">
            {formatDuration(scopedSummary.totalMinutes)}
          </div>
          <div className="text-[11px] text-slate-500 app-canvas-subtitle">
            {selectedNovel
              ? `${scopedSummary.totalSessions} sesi tercatat`
              : `${scopedSummary.titleCount} judul • ${scopedSummary.totalSessions} sesi`}
          </div>
        </div>

        <div className="card-pro p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Total Karakter
            <Type className="w-3.5 h-3.5 text-indigo-400" />
          </div>
          <div
            data-testid="stats-total-chars"
            className="text-xl font-extrabold font-mono text-slate-900 app-canvas-title"
          >
            {scopedSummary.totalChars.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-500 app-canvas-subtitle">
            {selectedNovel && selectedNovel.totalBookChars > 0
              ? `dari ${selectedNovel.totalBookChars.toLocaleString('id-ID')} huruf buku`
              : scopedSummary.trackedCharsOnly > 0
                ? 'dari sesi Reader & progres buku'
                : 'dari progres novel di Library'}
          </div>
        </div>

        <div className="card-pro p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Hari Aktif
            <Flame className="w-3.5 h-3.5 text-indigo-400" />
          </div>
          <div className="text-xl font-extrabold font-mono text-slate-900 app-canvas-title">
            {scopedSummary.activeDays} hari
          </div>
          <div className="text-[11px] text-slate-500 app-canvas-subtitle">
            {scopedSummary.totalMinutes > 0
              ? `rata-rata ${formatDuration(scopedSummary.minutesPerDay)}/hari`
              : 'mulai baca di Reader untuk ukur durasi'}
          </div>
        </div>

        <div className="card-pro p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Kecepatan Baca
            <Gauge className="w-3.5 h-3.5 text-indigo-400" />
          </div>
          <div
            data-testid="stats-reading-speed"
            className="text-xl font-extrabold font-mono text-slate-900 app-canvas-title"
          >
            {scopedSummary.avgCpm > 0
              ? scopedSummary.avgCpm.toLocaleString('id-ID')
              : '—'}
          </div>
          <div className="text-[11px] text-slate-500 app-canvas-subtitle">
            {scopedSummary.avgCph > 0
              ? `kar/mnt (~${scopedSummary.avgCph.toLocaleString('id-ID')}/jam)`
              : 'otomatis terukur saat baca di Reader'}
          </div>
        </div>
      </div>

      {/* DEDICATED PER-NOVEL BREAKDOWN (PROMINENTLY ABOVE HEATMAP) */}
      {!selectedNovel && novelStats.length > 0 && (
        <div
          data-testid="stats-per-novel-list"
          className="card-pro p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-slate-900 app-canvas-title">
                Statistik per Novel di Library
              </div>
              <div className="text-[11px] text-slate-500 app-canvas-subtitle">
                Klik salah satu novel untuk melihat detail grafik, heatmap, dan riwayat khusus novel tersebut
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 text-[11px] font-mono font-bold shrink-0">
              {novelStats.length} novel
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {novelStats.map((book) => (
              <button
                key={book.key}
                type="button"
                data-testid={`novel-stat-card-${book.key}`}
                onClick={() => selectKey(book.key)}
                className="w-full text-left p-3 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-indigo-500/10 hover:border-indigo-400/40 transition flex items-start gap-3 cursor-pointer group"
              >
                <div className="w-12 h-[72px] rounded-xl overflow-hidden border border-white/10 shrink-0 bg-[var(--bg-surface,#1e1f20)]/60">
                  {book.coverDataUrl ? (
                    <img
                      src={book.coverDataUrl}
                      alt={book.title}
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <MediaCover
                      title={book.title}
                      category="light_novel"
                      className="w-full h-full"
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-extrabold text-slate-900 app-canvas-title group-hover:text-indigo-400 transition-colors line-clamp-1">
                      {book.title}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {book.isCompleted ? (
                        <span className="px-1.5 py-0.5 rounded-full bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] border border-[var(--db-border,var(--border-subtle,#333537))] text-[9px] font-extrabold inline-flex items-center gap-0.5 leading-none">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                          <span>Tamat</span>
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 text-[10px] font-mono font-extrabold leading-none">
                          {book.progressPct}%
                        </span>
                      )}
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${
                        book.isCompleted
                          ? 'from-[var(--db-accent,var(--accent,#a8c7fa))] to-[var(--db-accent,var(--accent,#a8c7fa))]'
                          : 'from-indigo-400 to-[var(--db-accent,var(--accent,#a8c7fa))]'
                      }`}
                      style={{ width: `${Math.max(4, book.progressPct)}%` }}
                    />
                  </div>

                  {/* Key metrics grid */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono text-slate-500 app-canvas-subtitle">
                    <span>
                      <strong className="text-slate-700 app-canvas-title">
                        {book.displayChars.toLocaleString('id-ID')}
                      </strong>
                      {book.totalBookChars > 0
                        ? ` / ${book.totalBookChars.toLocaleString('id-ID')} huruf`
                        : ' huruf'}
                    </span>
                    <span>•</span>
                    <span>{formatDuration(book.minutes)}</span>
                    <span>•</span>
                    <span>
                      {book.cpm > 0
                        ? `${book.cpm.toLocaleString('id-ID')} kar/mnt`
                        : `Bab ${book.currentChapter + 1}/${book.chapterCount}`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-slate-500/85 app-canvas-subtitle">
                    <span>{book.activeDays} hari baca</span>
                    {book.firstDateKey && (
                      <>
                        <span>•</span>
                        <span>Mulai {formatShortDate(book.firstDateKey)}</span>
                      </>
                    )}
                    {book.sessionsCount > 0 && (
                      <>
                        <span>•</span>
                        <span>{book.sessionsCount} sesi</span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ACTIVITY HEATMAP */}
      <div className="card-pro p-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="text-xs font-extrabold text-slate-900 app-canvas-title">
            {selectedNovel
              ? `Aktivitas Baca — ${selectedNovel.title}`
              : 'Aktivitas Baca'}
          </div>
          {selectedNovel && (
            <span className="text-[11px] font-mono text-slate-500 app-canvas-subtitle">
              {scopedSummary.activeDays} hari aktif
            </span>
          )}
        </div>
        <ActivityHeatmap logs={scopedSummary.scopeLogs} dailyGoal={dailyGoal} />
      </div>

      {/* RIWAYAT BACA (TAHUNAN / BULANAN / HARIAN) */}
      <div className="card-pro p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div className="text-xs font-extrabold text-slate-900 app-canvas-title">
              {selectedNovel
                ? `Riwayat Baca — ${selectedNovel.title}`
                : 'Riwayat Baca'}
            </div>
            <div className="text-[11px] text-slate-500 app-canvas-subtitle">
              {scopedSummary.daily.length} hari • {scopedSummary.monthly.length} bulan •{' '}
              {scopedSummary.yearly.length} tahun tercatat
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'yearly', label: 'Tahunan' },
                { id: 'monthly', label: 'Bulanan' },
                { id: 'daily', label: 'Harian' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setHistoryMode(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  historyMode === opt.id
                    ? 'bg-indigo-500 text-white border-indigo-400'
                    : 'bg-white/[0.04] text-slate-500 border-white/10 hover:border-indigo-400/40'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {scopedSummary.daily.length === 0 ? (
          <div className="text-xs text-slate-500 app-canvas-subtitle py-4 text-center">
            Belum ada sesi harian tercatat untuk novel ini — mulai membaca di
            Philia Reader untuk mencatat otomatis.
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1">
            {historyMode === 'yearly'
              ? scopedSummary.yearly.map((year) => (
                  <div
                    key={year.key}
                    className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 app-canvas-title">
                        Tahun {year.key}
                      </div>
                      <div className="text-[11px] text-slate-500 app-canvas-subtitle">
                        {year.months.size} bulan • {year.days.size} hari •{' '}
                        {year.sessions} sesi •{' '}
                        {year.chars.toLocaleString('id-ID')} karakter
                      </div>
                    </div>
                    <div className="text-xs font-extrabold font-mono text-indigo-400 shrink-0">
                      {formatDuration(year.minutes)}
                    </div>
                  </div>
                ))
              : historyMode === 'monthly'
                ? scopedSummary.monthly.map((month) => (
                    <div
                      key={month.key}
                      className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 app-canvas-title">
                          {formatMonthLabel(month.key)}
                        </div>
                        <div className="text-[11px] text-slate-500 app-canvas-subtitle">
                          {month.days.size} hari • {month.sessions} sesi •{' '}
                          {month.chars.toLocaleString('id-ID')} karakter
                        </div>
                      </div>
                      <div className="text-xs font-extrabold font-mono text-indigo-400 shrink-0">
                        {formatDuration(month.minutes)}
                      </div>
                    </div>
                  ))
                : scopedSummary.daily.map((day) => (
                    <div
                      key={day.dateKey}
                      className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 app-canvas-title">
                          {formatDayLabel(day.dateKey)}
                        </div>
                        <div className="text-[11px] text-slate-500 app-canvas-subtitle">
                          {day.sessions} sesi •{' '}
                          {day.chars.toLocaleString('id-ID')} karakter
                        </div>
                      </div>
                      <div className="text-xs font-extrabold font-mono text-indigo-400 shrink-0">
                        {formatDuration(day.minutes)}
                      </div>
                    </div>
                  ))}
          </div>
        )}
      </div>

      {/* EXTERNAL READING TITLES (FUSHI, YATSU, MANGA, ETC.) */}
      {!selectedNovel && externalStats.length > 0 && (
        <div className="card-pro p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-slate-900 app-canvas-title">
              Bacaan Lainnya (Dari Tracker / Aplikasi Luar)
            </div>
            <span className="text-[11px] font-mono text-slate-500 app-canvas-subtitle">
              {externalStats.length} judul
            </span>
          </div>

          <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
            {externalStats.map((book) => (
              <button
                key={book.key}
                type="button"
                onClick={() => selectKey(book.key)}
                className="w-full text-left p-3 rounded-xl bg-white/[0.03] border border-white/10 hover:border-indigo-400/40 transition flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 app-canvas-title truncate">
                    {book.title}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 app-canvas-subtitle">
                    {formatDuration(book.minutes)} •{' '}
                    {book.displayChars.toLocaleString('id-ID')} karakter •{' '}
                    {book.activeDays} hari
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] font-extrabold text-indigo-400 font-mono">
                    {book.cpm > 0
                      ? `${book.cpm.toLocaleString('id-ID')} c/m`
                      : `${book.sessionsCount} sesi`}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {book.lastDateKey || '—'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
