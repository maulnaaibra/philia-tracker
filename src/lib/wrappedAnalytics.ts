import { normalizeMediaDisplayTitle, parseLogSourceAndMeta } from './mediaLogos';
import type { CommunityLearner } from './publicShowcase';
import {
  getCategoryMeta,
  type ImmersionCategory,
  type ImmersionLog,
} from '../types';
import {
  calculateLongestStreak,
  calculateStreak,
  getActiveDates,
  getImmersionStage,
  getLocalDateString,
  type ImmersionStageInfo,
  type JlptLevelSetting,
} from '../utils/stats';
import { levelFromXp, logXp, type XpInfo } from '../utils/xp';

export type WrappedPeriod = 'year' | 'month' | 'all';
export type WrappedVisualStyle =
  | 'ocean'
  | 'glacier'
  | 'horizon'
  | 'twilight'
  | 'silver';
export type WrappedCardTheme = WrappedVisualStyle;
export type WrappedSlideId =
  | 'intro'
  | 'minutes'
  | 'quiz'
  | 'categories'
  | 'reading'
  | 'top-media'
  | 'pack-rip'
  | 'atmosphere'
  | 'twin'
  | 'time-machine'
  | 'summary';

export interface WrappedCategoryItem {
  id: ImmersionCategory;
  label: string;
  shortLabel: string;
  minutes: number;
  hours: number;
  sessions: number;
  pct: number;
  color: string;
}

export interface WrappedMediaItem {
  rank: number;
  title: string;
  category: ImmersionCategory;
  categoryLabel: string;
  minutes: number;
  hours: number;
  sessions: number;
  chars: number;
  words: number;
  cards: number;
  xp: number;
  sharePct: number;
  rarity: 'MYTHIC' | 'LEGENDARY' | 'EPIC' | 'RARE';
}

export interface WrappedAppItem {
  id: string;
  label: string;
  kind: 'browser' | 'app' | 'site' | 'tool';
  minutes: number;
  sessions: number;
  sharePct: number;
}

export interface WrappedCollectibleCard {
  rank: number;
  kind: 'media' | 'app';
  title: string;
  subtitle: string;
  category: ImmersionCategory;
  appId?: string;
  siteId?: string;
  statPrimary: string;
  statSecondary: string;
  sharePct: number;
  rarity: 'MYTHIC' | 'LEGENDARY' | 'EPIC' | 'RARE';
  funFact: string;
}

export interface WrappedMonthPoint {
  key: string;
  label: string;
  minutes: number;
  hours: number;
  chars: number;
  sessions: number;
  isPeak: boolean;
}

export interface WrappedTwinMatch {
  id: string | null;
  name: string;
  username: string;
  avatarUrl: string | null;
  locationLabel: string;
  similarityPct: number;
  stageCode: string;
  totalHours: number;
  sharedHabitText: string;
  recommendationTitle: string;
  recommendationNote: string;
  isVirtual: boolean;
}

export interface WrappedAtmosphere {
  locationTitle: string;
  locationSubtitle: string;
  peakHourLabel: string;
  peakDayName: string;
  peakMonthName: string;
  peakMonthMinutes: number;
  favoriteApp: WrappedAppItem | null;
}

export interface WrappedSummary {
  year: number;
  period: WrappedPeriod;
  periodLabel: string;
  isSampleData: boolean;
  userId: string;
  userName: string;
  username: string;
  avatarUrl: string | null;
  targetLanguage: string;
  jlptLevel: string;
  firstLog: {
    date: string;
    dateFormatted: string;
    title: string;
    categoryLabel: string;
  };
  totalMinutes: number;
  totalHours: number;
  totalSessions: number;
  activeDays: number;
  totalXp: number;
  levelInfo: XpInfo;
  stageInfo: ImmersionStageInfo;
  totalCards: number;
  totalChars: number;
  totalWords: number;
  totalPages: number;
  avgCharsPerHour: number;
  animeEpisodesEq: number;
  lightNovelsEq: number;
  longestStreak: number;
  currentStreak: number;
  categoriesExplored: number;
  uniqueTitlesCount: number;
  topCategories: WrappedCategoryItem[];
  listeningMinutes: number;
  readingMinutes: number;
  studyMinutes: number;
  listeningPct: number;
  readingPct: number;
  studyPct: number;
  persona: {
    title: string;
    subtitle: string;
    gradient: string;
    accentHex: string;
  };
  immersionAge: {
    age: number;
    quizAnswer: string;
    quizOptions: string[];
    explanation: string;
  };
  topMedia: WrappedMediaItem[];
  topApps: WrappedAppItem[];
  collectibleDeck: WrappedCollectibleCard[];
  atmosphere: WrappedAtmosphere;
  monthlyJourney: WrappedMonthPoint[];
  communityTwin: WrappedTwinMatch;
}

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const MONTH_FULL_ID = [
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

const WEEKDAY_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

function normalizeBaseMediaTitle(title: string): string {
  const cleaned = String(title || '')
    .replace(/\s*\((?:episode|eps?\.?|chapter|ch\.?|bab)\s*\d+\)\s*$/i, '')
    .trim();
  return cleaned || 'Sesi Immersion';
}

function formatDateIndonesian(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = match[1];
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  const day = Number(match[3]);
  return `${day} ${MONTH_FULL_ID[monthIdx]} ${year}`;
}

function rarityForRank(rank: number): WrappedMediaItem['rarity'] {
  if (rank === 1) return 'MYTHIC';
  if (rank === 2) return 'LEGENDARY';
  if (rank === 3) return 'EPIC';
  return 'RARE';
}

export function buildSampleWrappedLogs(): ImmersionLog[] {
  const now = new Date();
  const year = now.getFullYear();
  const templates: Array<{
    monthOffset: number;
    day: number;
    hour: number;
    title: string;
    category: ImmersionCategory;
    duration_minutes: number;
    cards_mined: number;
    characters_read: number | null;
    notes: string;
  }> = [
    {
      monthOffset: 0,
      day: 12,
      hour: 21,
      title: 'Shirokuma Cafe (Episode 1)',
      category: 'anime',
      duration_minutes: 48,
      cards_mined: 6,
      characters_read: null,
      notes: 'Auto-tracked MPV Sub [app:mpv]',
    },
    {
      monthOffset: 1,
      day: 18,
      hour: 22,
      title: 'Yotsuba&! Vol. 1 (Chapter 4)',
      category: 'manga',
      duration_minutes: 65,
      cards_mined: 9,
      characters_read: 4250,
      notes: 'Baca santai pakai Mokuro OCR [app:brave] [site:mokuro] [words:1560] [pages:32]',
    },
    {
      monthOffset: 2,
      day: 9,
      hour: 20,
      title: 'Frieren: Beyond Journey\'s End (Episode 12)',
      category: 'anime',
      duration_minutes: 120,
      cards_mined: 12,
      characters_read: null,
      notes: 'Maraton sub JP [app:mpv]',
    },
    {
      monthOffset: 3,
      day: 15,
      hour: 19,
      title: 'Dandadan (Chapter 28)',
      category: 'manga',
      duration_minutes: 95,
      cards_mined: 11,
      characters_read: 8640,
      notes: 'Baca chapter baru [app:chrome] [site:mangadex] [words:3120] [pages:48]',
    },
    {
      monthOffset: 4,
      day: 21,
      hour: 23,
      title: 'Steins;Gate (Chapter 3)',
      category: 'visual_novel',
      duration_minutes: 150,
      cards_mined: 18,
      characters_read: 14200,
      notes: 'Texthooker + Yomitan lookup [app:texthooker] [words:5100] [pages:64]',
    },
    {
      monthOffset: 5,
      day: 7,
      hour: 8,
      title: 'YUYUの日本語Podcast',
      category: 'listening',
      duration_minutes: 110,
      cards_mined: 4,
      characters_read: null,
      notes: 'Dengerin sambil jalan pagi [app:spotify]',
    },
    {
      monthOffset: 6,
      day: 14,
      hour: 21,
      title: 'Japanese Core 2k',
      category: 'study',
      duration_minutes: 90,
      cards_mined: 45,
      characters_read: null,
      notes: 'AnkiConnect sync [app:anki]',
    },
    {
      monthOffset: 7,
      day: 23,
      hour: 22,
      title: 'Frieren: Beyond Journey\'s End (Episode 18)',
      category: 'anime',
      duration_minutes: 144,
      cards_mined: 14,
      characters_read: null,
      notes: 'Auto-tracked Bettermelon [app:brave] [site:bettermelon]',
    },
    {
      monthOffset: 8,
      day: 11,
      hour: 20,
      title: 'また、同じ夢を見ていた',
      category: 'light_novel',
      duration_minutes: 135,
      cards_mined: 15,
      characters_read: 18400,
      notes: 'Baca di Philia Reader [app:reader] [words:6680] [pages:72]',
    },
    {
      monthOffset: 9,
      day: 19,
      hour: 21,
      title: 'Yotsuba&! Vol. 2 (Chapter 9)',
      category: 'manga',
      duration_minutes: 115,
      cards_mined: 10,
      characters_read: 9100,
      notes: 'Fokus dialog kasual [app:brave] [site:mokuro] [words:3380] [pages:54]',
    },
    {
      monthOffset: 10,
      day: 25,
      hour: 22,
      title: 'Kaguya-sama wa Kokurasetai (Episode 9)',
      category: 'anime',
      duration_minutes: 96,
      cards_mined: 8,
      characters_read: null,
      notes: 'Nonton via MPV [app:mpv]',
    },
    {
      monthOffset: Math.min(11, now.getMonth()),
      day: Math.min(28, now.getDate()),
      hour: 21,
      title: 'Frieren: Beyond Journey\'s End (Episode 24)',
      category: 'anime',
      duration_minutes: 168,
      cards_mined: 16,
      characters_read: null,
      notes: 'Arc ujian penyihir [app:brave] [site:bettermelon]',
    },
  ];

  return templates.map((tpl, idx) => {
    const m = Math.max(0, Math.min(11, tpl.monthOffset));
    const d = Math.min(28, Math.max(1, tpl.day));
    const loggedDate = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return {
      id: `sample-wrapped-${idx + 1}`,
      user_id: 'sample-user',
      title: tpl.title,
      category: tpl.category,
      duration_minutes: tpl.duration_minutes,
      cards_mined: tpl.cards_mined,
      characters_read: tpl.characters_read,
      notes: tpl.notes,
      logged_date: loggedDate,
      created_at: `${loggedDate}T${String(tpl.hour).padStart(2, '0')}:20:00`,
    };
  });
}

export function computePhiliaWrapped(
  rawLogs: ImmersionLog[],
  options: {
    period: WrappedPeriod;
    userId: string;
    userName: string;
    username: string;
    avatarUrl: string | null;
    targetLanguage: string;
    jlptLevel?: string;
    jlptTarget?: string;
    communityMembers: CommunityLearner[];
    forceSample?: boolean;
  }
): WrappedSummary {
  const currentYear = new Date().getFullYear();
  const todayStr = getLocalDateString();
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 30);
  const cutoffStr = getLocalDateString(cutoffDate);

  const filterLogs = (items: ImmersionLog[]): ImmersionLog[] => {
    if (options.period === 'all') return items;
    if (options.period === 'month') {
      return items.filter(
        (l) => l.logged_date >= cutoffStr && l.logged_date <= todayStr
      );
    }
    const prefix = `${currentYear}-`;
    return items.filter((l) => (l.logged_date || '').startsWith(prefix));
  };

  let filtered = filterLogs(rawLogs);
  const isSampleData = Boolean(options.forceSample || filtered.length === 0);
  if (isSampleData) {
    filtered = filterLogs(buildSampleWrappedLogs());
    if (filtered.length === 0) {
      filtered = buildSampleWrappedLogs();
    }
  }

  const periodLabel =
    options.period === 'year'
      ? `Tahun ${currentYear}`
      : options.period === 'month'
        ? '30 Hari Terakhir'
        : 'Sepanjang Masa';

  const sortedChrono = [...filtered].sort((a, b) =>
    `${a.logged_date}_${a.created_at}`.localeCompare(
      `${b.logged_date}_${b.created_at}`
    )
  );
  const earliest = sortedChrono[0];
  const firstLog = {
    date: earliest?.logged_date || todayStr,
    dateFormatted: formatDateIndonesian(earliest?.logged_date || todayStr),
    title: normalizeBaseMediaTitle(earliest?.title || 'Sesi Pertama'),
    categoryLabel: getCategoryMeta(earliest?.category || 'anime').label,
  };

  let totalMinutes = 0;
  let totalXp = 0;
  let totalCards = 0;
  let totalChars = 0;
  let totalWords = 0;
  let totalPages = 0;
  let listeningMinutes = 0;
  let readingMinutes = 0;
  let readingLoggedMinutes = 0;
  let studyMinutes = 0;

  const catMap = new Map<
    ImmersionCategory,
    { minutes: number; sessions: number }
  >();
  const mediaMap = new Map<
    string,
    {
      title: string;
      category: ImmersionCategory;
      minutes: number;
      sessions: number;
      chars: number;
      words: number;
      cards: number;
      xp: number;
    }
  >();
  const appMap = new Map<
    string,
    {
      id: string;
      label: string;
      kind: 'browser' | 'app' | 'site' | 'tool';
      minutes: number;
      sessions: number;
    }
  >();
  const hourCounts = new Array<number>(24).fill(0);
  const weekdayMinutes = new Array<number>(7).fill(0);
  const monthBuckets = MONTH_SHORT_ID.map((label, idx) => ({
    key: `${currentYear}-${String(idx + 1).padStart(2, '0')}`,
    label,
    minutes: 0,
    chars: 0,
    sessions: 0,
  }));

  for (const log of filtered) {
    const mins = Math.max(0, Number(log.duration_minutes || 0));
    const cards = Math.max(0, Number(log.cards_mined || 0));
    const chars = Math.max(0, Number(log.characters_read || 0));
    const xp = logXp(log);
    const meta = getCategoryMeta(log.category);
    const parsed = parseLogSourceAndMeta(log);

    totalMinutes += mins;
    totalXp += xp;
    totalCards += cards;
    totalChars += chars;
    const estWords =
      parsed.wordsRead > 0
        ? parsed.wordsRead
        : chars > 0
          ? Math.max(1, Math.round(chars / 2.7))
          : 0;
    totalWords += estWords;
    totalPages += parsed.pagesRead > 0 ? parsed.pagesRead : 0;

    if (meta.track === 'listening') listeningMinutes += mins;
    else if (meta.track === 'reading') {
      readingMinutes += mins;
      if (chars > 0) readingLoggedMinutes += mins;
    } else studyMinutes += mins;

    const catPrev = catMap.get(log.category) ?? { minutes: 0, sessions: 0 };
    catMap.set(log.category, {
      minutes: catPrev.minutes + mins,
      sessions: catPrev.sessions + 1,
    });

    const baseTitle = normalizeBaseMediaTitle(log.title);
    const mediaKey = `${log.category}::${baseTitle.toLowerCase()}`;
    const mPrev = mediaMap.get(mediaKey) ?? {
      title: baseTitle,
      category: log.category,
      minutes: 0,
      sessions: 0,
      chars: 0,
      words: 0,
      cards: 0,
      xp: 0,
    };
    mediaMap.set(mediaKey, {
      ...mPrev,
      minutes: mPrev.minutes + mins,
      sessions: mPrev.sessions + 1,
      chars: mPrev.chars + chars,
      words: mPrev.words + estWords,
      cards: mPrev.cards + cards,
      xp: mPrev.xp + xp,
    });

    const badges = [parsed.appBadge, parsed.siteBadge].filter(
      (b, idx, arr): b is NonNullable<typeof b> =>
        Boolean(b) && arr.findIndex((x) => x?.id === b?.id) === idx
    );
    for (const badge of badges) {
      const aPrev = appMap.get(badge.id) ?? {
        id: badge.id,
        label: badge.label,
        kind: badge.kind,
        minutes: 0,
        sessions: 0,
      };
      appMap.set(badge.id, {
        ...aPrev,
        minutes: aPrev.minutes + mins,
        sessions: aPrev.sessions + 1,
      });
    }

    const createdAt = log.created_at ? new Date(log.created_at) : null;
    if (createdAt && !Number.isNaN(createdAt.getTime())) {
      hourCounts[createdAt.getHours()] += Math.max(1, mins);
    }

    const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(log.logged_date || '');
    if (dMatch) {
      const mIdx = Math.max(0, Math.min(11, Number(dMatch[2]) - 1));
      monthBuckets[mIdx].minutes += mins;
      monthBuckets[mIdx].chars += chars;
      monthBuckets[mIdx].sessions += 1;

      const dt = new Date(
        Number(dMatch[1]),
        Number(dMatch[2]) - 1,
        Number(dMatch[3])
      );
      if (!Number.isNaN(dt.getTime())) {
        weekdayMinutes[dt.getDay()] += mins;
      }
    }
  }

  const safeTotalMinutes = Math.max(1, totalMinutes);
  const totalHours = Number((totalMinutes / 60).toFixed(1));
  const avgCharsPerHour =
    readingLoggedMinutes > 0 && totalChars > 0
      ? Math.round((totalChars / readingLoggedMinutes) * 60)
      : readingMinutes > 0 && totalChars > 0
        ? Math.round((totalChars / readingMinutes) * 60)
        : 0;

  const activeDates = getActiveDates(filtered);
  const longestStreak = Math.max(
    calculateLongestStreak(filtered),
    filtered.length > 0 ? 1 : 0
  );
  const currentStreak = calculateStreak(filtered);
  const levelInfo = levelFromXp(totalXp);
  const stageInfo = getImmersionStage(
    totalHours,
    (options.jlptLevel as JlptLevelSetting) || 'auto'
  );

  const listeningPct = Math.round((listeningMinutes / safeTotalMinutes) * 100);
  const readingPct = Math.round((readingMinutes / safeTotalMinutes) * 100);
  const studyPct = Math.max(0, 100 - listeningPct - readingPct);

  const topCategories: WrappedCategoryItem[] = Array.from(catMap.entries())
    .sort((a, b) => b[1].minutes - a[1].minutes)
    .slice(0, 5)
    .map(([id, val]) => {
      const meta = getCategoryMeta(id);
      return {
        id,
        label: meta.label,
        shortLabel: meta.shortLabel,
        minutes: val.minutes,
        hours: Number((val.minutes / 60).toFixed(1)),
        sessions: val.sessions,
        pct: Math.max(1, Math.round((val.minutes / safeTotalMinutes) * 100)),
        color: meta.color,
      };
    });

  const GENERIC_BROWSER_MEDIA_RE =
    /^(?:spotify(?:\s*[–-]\s*web player(?:\s*:\s*music for everyone)?)?|youtube(?:\s*music)?|apple\s*music|netflix|twitch|browser|unknown|idle)$/i;
  const allMediaEntries = Array.from(mediaMap.values()).sort(
    (a, b) => b.minutes - a.minutes
  );
  const immersionMediaEntries = allMediaEntries.filter(
    (item) =>
      item.category !== 'study' &&
      item.category !== 'lainnya' &&
      !GENERIC_BROWSER_MEDIA_RE.test(item.title.trim())
  );
  const nonGenericEntries = allMediaEntries.filter(
    (item) => !GENERIC_BROWSER_MEDIA_RE.test(item.title.trim())
  );
  const preferredMediaEntries =
    immersionMediaEntries.length > 0
      ? immersionMediaEntries
      : nonGenericEntries.length > 0
        ? nonGenericEntries
        : allMediaEntries;

  const topMedia: WrappedMediaItem[] = preferredMediaEntries
    .slice(0, 5)
    .map((item, idx) => {
      const rank = idx + 1;
      const meta = getCategoryMeta(item.category);
      return {
        rank,
        title: normalizeMediaDisplayTitle(item.title),
        category: item.category,
        categoryLabel: meta.label,
        minutes: item.minutes,
        hours: Number((item.minutes / 60).toFixed(1)),
        sessions: item.sessions,
        chars: item.chars,
        words: item.words,
        cards: item.cards,
        xp: item.xp,
        sharePct: Math.max(1, Math.round((item.minutes / safeTotalMinutes) * 100)),
        rarity: rarityForRank(rank),
      };
    });

  const topApps: WrappedAppItem[] = Array.from(appMap.values())
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 5)
    .map((app) => ({
      ...app,
      sharePct: Math.max(1, Math.round((app.minutes / safeTotalMinutes) * 100)),
    }));

  // Build 5-card collectible deck (#5 -> #1) mixing media and source apps
  const deckCandidates: WrappedCollectibleCard[] = [];
  if (topMedia[0]) {
    deckCandidates.push({
      rank: 1,
      kind: 'media',
      title: topMedia[0].title,
      subtitle: `${topMedia[0].categoryLabel} • #1 Teratas`,
      category: topMedia[0].category,
      statPrimary: `${topMedia[0].minutes.toLocaleString('id-ID')} menit`,
      statSecondary:
        topMedia[0].chars > 0
          ? `${topMedia[0].chars.toLocaleString('id-ID')} karakter JP`
          : `${topMedia[0].sessions} sesi immersion`,
      sharePct: topMedia[0].sharePct,
      rarity: 'MYTHIC',
      funFact: `Menyumbang ${topMedia[0].sharePct}% dari total waktumu (${topMedia[0].xp.toLocaleString('id-ID')} EXP).`,
    });
  }
  if (topMedia[1]) {
    deckCandidates.push({
      rank: 2,
      kind: 'media',
      title: topMedia[1].title,
      subtitle: `${topMedia[1].categoryLabel} • Runner-Up`,
      category: topMedia[1].category,
      statPrimary: `${topMedia[1].minutes.toLocaleString('id-ID')} menit`,
      statSecondary:
        topMedia[1].chars > 0
          ? `${topMedia[1].chars.toLocaleString('id-ID')} karakter JP`
          : `${topMedia[1].sessions} sesi aktif`,
      sharePct: topMedia[1].sharePct,
      rarity: 'LEGENDARY',
      funFact: `${topMedia[1].cards > 0 ? `${topMedia[1].cards} kartu Anki tertambang dari judul ini.` : `Teman setia kedua sepanjang periode.`}`,
    });
  }
  if (topMedia[2]) {
    deckCandidates.push({
      rank: 3,
      kind: 'media',
      title: topMedia[2].title,
      subtitle: `${topMedia[2].categoryLabel} • Podium #3`,
      category: topMedia[2].category,
      statPrimary: `${topMedia[2].minutes.toLocaleString('id-ID')} menit`,
      statSecondary: `${topMedia[2].sessions} sesi`,
      sharePct: topMedia[2].sharePct,
      rarity: 'EPIC',
      funFact: `Konsisten menyumbang ${topMedia[2].hours} jam jam terbang.`,
    });
  }
  for (const app of topApps.slice(0, 2)) {
    if (deckCandidates.length >= 5) break;
    const rank = deckCandidates.length + 1;
    deckCandidates.push({
      rank,
      kind: 'app',
      title: app.label,
      subtitle: 'Aplikasi / Browser Andalan',
      category: 'anime',
      appId: app.id,
      statPrimary: `${app.minutes.toLocaleString('id-ID')} menit`,
      statSecondary: `${app.sessions} kali dipakai`,
      sharePct: app.sharePct,
      rarity: 'RARE',
      funFact: `Platform favorit untuk ${app.sharePct}% durasi belajarmu.`,
    });
  }
  for (const extra of topMedia.slice(3)) {
    if (deckCandidates.length >= 5) break;
    const rank = deckCandidates.length + 1;
    deckCandidates.push({
      rank,
      kind: 'media',
      title: extra.title,
      subtitle: extra.categoryLabel,
      category: extra.category,
      statPrimary: `${extra.minutes.toLocaleString('id-ID')} menit`,
      statSecondary: `${extra.sessions} sesi`,
      sharePct: extra.sharePct,
      rarity: 'RARE',
      funFact: `Tambahan solid yang memperkaya input bahasamu.`,
    });
  }
  // Order #5 -> #1 so user opens suspensefully towards #1
  const collectibleDeck = [...deckCandidates].sort((a, b) => b.rank - a.rank);

  // Peak hour, day, month, and poetic atmosphere
  let peakHour = 21;
  let peakHourScore = -1;
  hourCounts.forEach((score, h) => {
    if (score > peakHourScore) {
      peakHourScore = score;
      peakHour = h;
    }
  });
  const peakHourLabel = `${String(peakHour).padStart(2, '0')}:00`;

  let peakDayIdx = 0;
  let peakDayScore = -1;
  weekdayMinutes.forEach((m, idx) => {
    if (m > peakDayScore) {
      peakDayScore = m;
      peakDayIdx = idx;
    }
  });

  let peakMonthIdx = 0;
  let peakMonthMinutes = -1;
  monthBuckets.forEach((mb, idx) => {
    if (mb.minutes > peakMonthMinutes) {
      peakMonthMinutes = mb.minutes;
      peakMonthIdx = idx;
    }
  });

  const monthlyJourney: WrappedMonthPoint[] = monthBuckets.map((mb, idx) => ({
    key: mb.key,
    label: mb.label,
    minutes: mb.minutes,
    hours: Number((mb.minutes / 60).toFixed(1)),
    chars: mb.chars,
    sessions: mb.sessions,
    isPeak: idx === peakMonthIdx && mb.minutes > 0,
  }));

  const isNightOwl = peakHour >= 21 || peakHour < 4;
  const isEarlyBird = peakHour >= 5 && peakHour < 10;
  const isReaderHeavy = readingPct >= 50;
  const atmosphere: WrappedAtmosphere = {
    locationTitle: isNightOwl
      ? isReaderHeavy
        ? 'Pojok Baca Neon Pukul 22.00'
        : 'Begadang di Bawah Lampu Neon Tokyo'
      : isEarlyBird
        ? 'Kopi Pagi & Input Segar'
        : peakDayIdx === 0 || peakDayIdx === 6
          ? 'Maraton Akhir Pekan Tanpa Henti'
          : 'Zona Fokus Senja Penuh Cerita',
    locationSubtitle: `Sesi teraktifmu biasanya dimulai sekitar pukul ${peakHourLabel} di hari ${WEEKDAY_ID[peakDayIdx]}.`,
    peakHourLabel,
    peakDayName: WEEKDAY_ID[peakDayIdx],
    peakMonthName: MONTH_FULL_ID[peakMonthIdx],
    peakMonthMinutes: Math.max(0, peakMonthMinutes),
    favoriteApp: topApps[0] ?? null,
  };

  // Persona derivation
  let persona = {
    title: 'Penjelajah Semesta Jepang',
    subtitle: 'Seimbang antara menonton, membaca, dan mengasah kosakata.',
    gradient: 'from-rose-500 via-amber-400 to-cyan-400',
    accentHex: '#38bdf8',
  };
  if (listeningPct >= 55) {
    persona = {
      title: 'Binge-Watcher & Penyerap Audio',
      subtitle: `${listeningPct}% waktumu diisi telinga yang makin terlatih intonasi natural.`,
      gradient: 'from-fuchsia-500 via-rose-500 to-amber-400',
      accentHex: '#f43f5e',
    };
  } else if (readingPct >= 45 || totalChars >= 5000) {
    persona = {
      title: 'Speed-Reader Kanji & Manga',
      subtitle: `${totalChars.toLocaleString('id-ID')} karakter Jepang sukses dilahap mata tanpa gentar.`,
      gradient: 'from-cyan-400 via-sky-500 to-indigo-500',
      accentHex: '#22d3ee',
    };
  } else if (totalCards >= 50 || studyPct >= 30) {
    persona = {
      title: 'Arsitek Kosakata Anki',
      subtitle: `${totalCards.toLocaleString('id-ID')} kartu baru & review konsisten membangun fondasi solid.`,
      gradient: 'from-emerald-400 via-teal-500 to-sky-400',
      accentHex: '#34d399',
    };
  }

  // Immersion Age & interactive quiz
  const ageScore = Math.min(
    42,
    Math.max(
      18,
      Math.round(
        18 +
          Math.min(10, totalHours / 12) +
          Math.min(8, longestStreak / 2) +
          Math.min(6, totalChars / 15000)
      )
    )
  );
  const quizAnswer =
    ageScore >= 32
      ? 'Veteran Native'
      : ageScore >= 24
        ? 'Pejuang N3–N2'
        : 'Pemula Santai';
  const immersionAge = {
    age: ageScore,
    quizAnswer,
    quizOptions: ['Pemula Santai', 'Pejuang N3–N2', 'Veteran Native'],
    explanation: `Dengan ${totalHours} jam, rekor streak ${longestStreak} hari, dan ${catMap.size} kategori berbeda, ritme belajarmu terasa setara pembelajar matang berusia jiwa ${ageScore} tahun.`,
  };

  // Community Twin
  const candidates = options.communityMembers.filter(
    (m) => m.id !== options.userId && !m.isSelf
  );
  let communityTwin: WrappedTwinMatch;
  if (candidates.length > 0) {
    const scored = candidates
      .map((member) => {
        const hourDiff = Math.abs((member.totalHours || 0) - totalHours);
        const langBonus =
          member.targetLanguage.toLowerCase() ===
          options.targetLanguage.toLowerCase()
            ? 25
            : 0;
        const levelBonus =
          options.jlptLevel && member.jlptLevel === options.jlptLevel ? 18 : 6;
        const hoursScore = Math.max(5, 50 - Math.min(45, hourDiff / 8));
        const rawSim = Math.min(
          98,
          Math.max(68, Math.round(langBonus + levelBonus + hoursScore * 0.72))
        );
        return { member, score: rawSim };
      })
      .sort((a, b) => b.score - a.score);

    const best = scored[0];
    const recMedia =
      best.member.favoriteMedia &&
      best.member.favoriteMedia !== topMedia[0]?.title
        ? best.member.favoriteMedia
        : topMedia[0]?.title === 'Yotsuba&!'
          ? 'Shirokuma Cafe'
          : 'また、同じ夢を見ていた';

    communityTwin = {
      id: best.member.id,
      name: best.member.name,
      username: best.member.username || 'learner',
      avatarUrl: best.member.avatarUrl,
      locationLabel: 'Komunitas Philia Space',
      similarityPct: best.score,
      stageCode: best.member.stageCode || best.member.jlptLevel || 'N4',
      totalHours: Number((best.member.totalHours || 0).toFixed(1)),
      sharedHabitText: `Kalian sama-sama mendalami ${options.targetLanguage} dengan total ritme belajar yang nyaris paralel.`,
      recommendationTitle: recMedia,
      recommendationNote: `Populer di kalangan pembelajar dengan level ${best.member.stageCode || 'serupa'} minggu ini.`,
      isVirtual: false,
    };
  } else {
    const recMedia =
      topMedia[0]?.title === 'Yotsuba&! Vol. 1'
        ? "Frieren: Beyond Journey's End"
        : 'Yotsuba&!';
    communityTwin = {
      id: null,
      name: 'Sora (AI Twin)',
      username: 'sora_kawaguchi',
      avatarUrl: null,
      locationLabel: 'Kawaguchi, Jepang',
      similarityPct: 91,
      stageCode: stageInfo.code,
      totalHours: Math.max(totalHours, 28.4),
      sharedHabitText: `Kembaran virtualmu juga gemar belajar sekitar pukul ${peakHourLabel} sambil berburu ${topCategories[0]?.shortLabel || 'Manga & Anime'}.`,
      recommendationTitle: recMedia,
      recommendationNote:
        'Rekomendasi tepat untuk menjaga momentum immersion pekan depan.',
      isVirtual: true,
    };
  }

  return {
    year: currentYear,
    period: options.period,
    periodLabel,
    isSampleData,
    userId: options.userId,
    userName: options.userName || 'Learner',
    username: options.username || 'philia_user',
    avatarUrl: options.avatarUrl,
    targetLanguage: options.targetLanguage || 'Japanese',
    jlptLevel: stageInfo.code,
    firstLog,
    totalMinutes,
    totalHours,
    totalSessions: filtered.length,
    activeDays: Math.max(activeDates.length, filtered.length > 0 ? 1 : 0),
    totalXp,
    levelInfo,
    stageInfo,
    totalCards,
    totalChars,
    totalWords,
    totalPages,
    avgCharsPerHour,
    animeEpisodesEq: Math.max(1, Math.round(totalMinutes / 24)),
    lightNovelsEq: Number((totalChars / 90000).toFixed(1)),
    longestStreak,
    currentStreak,
    categoriesExplored: catMap.size,
    uniqueTitlesCount: mediaMap.size,
    topCategories,
    listeningMinutes,
    readingMinutes,
    studyMinutes,
    listeningPct,
    readingPct,
    studyPct,
    persona,
    immersionAge,
    topMedia,
    topApps,
    collectibleDeck,
    atmosphere,
    monthlyJourney,
    communityTwin,
  };
}

export interface WrappedVisualStyleConfig {
  label: string;
  shortDesc: string;
  swatchGradient: string;
  bg: string;
  glowA: string;
  glowB: string;
  glowC: string;
  accent: string;
  pillBg: string;
  fluted?: boolean;
}

export const WRAPPED_VISUAL_STYLES: Record<
  WrappedVisualStyle,
  WrappedVisualStyleConfig
> = {
  ocean: {
    label: 'Philia Aurora',
    shortDesc: 'Langit Cyan, Mint & Biru Malam',
    swatchGradient:
      'linear-gradient(135deg, #061020 0%, #1d64b8 36%, #38bdf8 68%, #5eead4 100%)',
    bg: '#060c18',
    glowA: 'rgba(56, 189, 248, 0.44)',
    glowB: 'rgba(94, 234, 212, 0.34)',
    glowC: 'rgba(129, 140, 248, 0.34)',
    accent: '#7dd3fc',
    pillBg: 'rgba(125, 211, 252, 0.14)',
  },
  glacier: {
    label: 'Glacier Prism',
    shortDesc: 'Kaca Beralur Cyan & Lavender',
    swatchGradient:
      'linear-gradient(90deg, #081428 0%, #2563eb 28%, #56ccf2 58%, #c4b5fd 85%, #93c5fd 100%)',
    bg: '#060d1a',
    glowA: 'rgba(56, 189, 248, 0.42)',
    glowB: 'rgba(167, 139, 250, 0.34)',
    glowC: 'rgba(37, 99, 235, 0.4)',
    accent: '#bae6fd',
    pillBg: 'rgba(186, 230, 253, 0.14)',
    fluted: true,
  },
  horizon: {
    label: 'Calm Horizon',
    shortDesc: 'Teal, Mint & Sentuhan Peach Adem',
    swatchGradient:
      'linear-gradient(135deg, #071018 0%, #0f766e 38%, #5eead4 68%, #f2b59f 100%)',
    bg: '#070e15',
    glowA: 'rgba(45, 212, 191, 0.4)',
    glowB: 'rgba(242, 181, 159, 0.32)',
    glowC: 'rgba(56, 189, 248, 0.32)',
    accent: '#99f6e4',
    pillBg: 'rgba(153, 246, 228, 0.14)',
  },
  twilight: {
    label: 'Soft Twilight',
    shortDesc: 'Cobalt, Cyan & Kabut Periwinkle',
    swatchGradient:
      'linear-gradient(135deg, #070b18 0%, #2563eb 36%, #818cf8 68%, #67e8f9 100%)',
    bg: '#070a16',
    glowA: 'rgba(99, 102, 241, 0.4)',
    glowB: 'rgba(103, 232, 249, 0.36)',
    glowC: 'rgba(232, 165, 200, 0.28)',
    accent: '#a5b4fc',
    pillBg: 'rgba(165, 180, 252, 0.14)',
  },
  silver: {
    label: 'Denoise Mist',
    shortDesc: 'Obsidian & Kabut Perak Sejuk',
    swatchGradient:
      'linear-gradient(135deg, #07090e 0%, #26354a 48%, #7ea2c7 78%, #cbd5e1 100%)',
    bg: '#07090e',
    glowA: 'rgba(126, 162, 199, 0.36)',
    glowB: 'rgba(148, 163, 184, 0.3)',
    glowC: 'rgba(51, 65, 85, 0.36)',
    accent: '#e2e8f0',
    pillBg: 'rgba(226, 232, 240, 0.12)',
  },
};

export const WRAPPED_CARD_THEMES = WRAPPED_VISUAL_STYLES;

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function loadPhiliaLogoImage(): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 1500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    const baseUrl = import.meta.env.BASE_URL || '/';
    img.src = `${baseUrl}philia-logo.svg`;
  });
}

export async function exportWrappedCardPng(
  summary: WrappedSummary,
  theme: WrappedCardTheme,
  format: 'story' | 'wide' = 'story'
): Promise<void> {
  const logoImg = await loadPhiliaLogoImage();
  const width = format === 'story' ? 1080 : 1600;
  const height = format === 'story' ? 1920 : 900;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const palette = WRAPPED_CARD_THEMES[theme] || WRAPPED_VISUAL_STYLES.ocean;

  // Obsidian background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // Chromatic thermal blobs
  const blobs = [
    { x: width * 0.18, y: height * 0.16, r: width * 0.55, color: palette.glowA },
    { x: width * 0.85, y: height * 0.42, r: width * 0.5, color: palette.glowB },
    { x: width * 0.35, y: height * 0.88, r: width * 0.52, color: palette.glowC },
  ];
  for (const b of blobs) {
    const grad = ctx.createRadialGradient(b.x, b.y, 10, b.x, b.y, b.r);
    grad.addColorStop(0, b.color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Optical vertical fluted-glass refraction ribs when selected
  if (palette.fluted) {
    const ribWidth = format === 'story' ? 32 : 38;
    for (let rx = 0; rx < width; rx += ribWidth) {
      const ribGrad = ctx.createLinearGradient(rx, 0, rx + ribWidth, 0);
      ribGrad.addColorStop(0, 'rgba(255, 255, 255, 0.055)');
      ribGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0.014)');
      ribGrad.addColorStop(0.58, 'rgba(5, 7, 13, 0.22)');
      ribGrad.addColorStop(0.85, 'rgba(255, 255, 255, 0.02)');
      ribGrad.addColorStop(1, 'rgba(255, 255, 255, 0.055)');
      ctx.fillStyle = ribGrad;
      ctx.fillRect(rx, 0, ribWidth, height);
    }
  }

  const pad = format === 'story' ? 72 : 64;
  const headerLogoSize = format === 'story' ? 44 : 38;
  let headerTextX = pad;
  if (logoImg) {
    ctx.save();
    drawRoundRect(ctx, pad, pad, headerLogoSize, headerLogoSize, 10);
    ctx.clip();
    ctx.drawImage(logoImg, pad, pad, headerLogoSize, headerLogoSize);
    ctx.restore();
    headerTextX = pad + headerLogoSize + 14;
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${format === 'story' ? 28 : 22}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    `PHILIA WRAPPED ${summary.year} • ${summary.periodLabel.toUpperCase()}`,
    headerTextX,
    pad + (logoImg ? Math.round(headerLogoSize * 0.68) : 32)
  );

  ctx.fillStyle = palette.accent;
  ctx.font = `900 ${format === 'story' ? 68 : 52}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(summary.userName, pad, pad + (format === 'story' ? 116 : 96));

  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = `600 ${format === 'story' ? 28 : 22}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    `@${summary.username} • ${summary.targetLanguage} (${summary.jlptLevel}) • ${summary.persona.title}`,
    pad,
    pad + (format === 'story' ? 164 : 134)
  );

  // Main KPI panel
  const kpiY = format === 'story' ? 290 : 230;
  const kpiW = format === 'story' ? width - pad * 2 : 680;
  const kpiH = format === 'story' ? 300 : 250;
  drawRoundRect(ctx, pad, kpiY, kpiW, kpiH, 36);
  ctx.fillStyle = 'rgba(12, 14, 22, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('TOTAL WAKTU IMMERSION', pad + 40, kpiY + 56);

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${format === 'story' ? 104 : 84}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    `${summary.totalMinutes.toLocaleString('id-ID')} mnt`,
    pad + 40,
    kpiY + (format === 'story' ? 168 : 150)
  );

  ctx.fillStyle = palette.accent;
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${summary.totalHours} jam • ${summary.longestStreak} hari streak • ${summary.totalXp.toLocaleString('id-ID')} EXP`,
    pad + 40,
    kpiY + kpiH - 42
  );

  // Top 5 Media panel
  const listX = format === 'story' ? pad : pad + kpiW + 44;
  const listY = format === 'story' ? kpiY + kpiH + 48 : kpiY;
  const listW = format === 'story' ? width - pad * 2 : width - listX - pad;
  const listH = format === 'story' ? 690 : 530;

  drawRoundRect(ctx, listX, listY, listW, listH, 36);
  ctx.fillStyle = 'rgba(12, 14, 22, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('TOP 5 MEDIA TERATAS', listX + 40, listY + 56);

  summary.topMedia.slice(0, 5).forEach((item, idx) => {
    const rowY = listY + 115 + idx * (format === 'story' ? 112 : 82);
    ctx.fillStyle = idx === 0 ? palette.accent : '#ffffff';
    ctx.font = `900 ${format === 'story' ? 38 : 30}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(`#${item.rank}`, listX + 40, rowY);

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${format === 'story' ? 34 : 27}px system-ui, -apple-system, sans-serif`;
    const maxChars = format === 'story' ? 28 : 26;
    const clipped =
      item.title.length > maxChars
        ? `${item.title.slice(0, maxChars - 1)}…`
        : item.title;
    ctx.fillText(clipped, listX + 116, rowY);

    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = `600 ${format === 'story' ? 22 : 18}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(
      `${item.categoryLabel} • ${item.minutes.toLocaleString('id-ID')} menit (${item.sharePct}%)`,
      listX + 116,
      rowY + (format === 'story' ? 34 : 26)
    );
  });

  // Reading & Apps footer box
  const statsY = format === 'story' ? listY + listH + 44 : kpiY + kpiH + 36;
  const statsW = format === 'story' ? width - pad * 2 : kpiW;
  const statsH = format === 'story' ? 330 : 244;
  drawRoundRect(ctx, pad, statsY, statsW, statsH, 36);
  ctx.fillStyle = 'rgba(12, 14, 22, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('REKOR BACA & APLIKASI FAVORIT', pad + 40, statsY + 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${format === 'story' ? 34 : 26}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    `${summary.totalChars.toLocaleString('id-ID')} Karakter • ${summary.totalCards.toLocaleString('id-ID')} Kartu Anki`,
    pad + 40,
    statsY + 114
  );

  const appLine =
    summary.topApps
      .slice(0, 3)
      .map((a) => `${a.label} (${a.minutes}m)`)
      .join('  •  ') || 'Browser & Pemutar Media';
  ctx.fillStyle = palette.accent;
  ctx.font = `700 ${format === 'story' ? 26 : 22}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(appLine, pad + 40, statsY + (format === 'story' ? 174 : 162));

  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `600 ${format === 'story' ? 22 : 19}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    `Listening ${summary.listeningPct}% • Reading ${summary.readingPct}% • Study ${summary.studyPct}%`,
    pad + 40,
    statsY + statsH - 42
  );

  // Subtle classic analog film grain pass
  try {
    const grainCanvas = document.createElement('canvas');
    grainCanvas.width = 128;
    grainCanvas.height = 128;
    const gctx = grainCanvas.getContext('2d');
    if (gctx) {
      const img = gctx.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(Math.random() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 26;
      }
      gctx.putImageData(img, 0, 0);
      const pattern = ctx.createPattern(grainCanvas, 'repeat');
      if (pattern) {
        ctx.save();
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  } catch {
    // ignore grain overlay failure in headless environments
  }

  // Watermark + official Philia logo badge
  let watermarkX = pad;
  if (logoImg) {
    const wmSize = 24;
    const wmY = height - 56;
    ctx.save();
    drawRoundRect(ctx, pad, wmY, wmSize, wmSize, 6);
    ctx.clip();
    ctx.drawImage(logoImg, pad, wmY, wmSize, wmSize);
    ctx.restore();
    watermarkX = pad + wmSize + 10;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `philiatracker.my.id • Philia Wrapped ${summary.year}`,
    watermarkX,
    height - 38
  );

  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = `philia-wrapped-${summary.year}-${summary.username}-${format}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function buildWrappedShareText(summary: WrappedSummary): string {
  const topLines = summary.topMedia
    .slice(0, 3)
    .map(
      (m) =>
        `#${m.rank} ${m.title} (${m.minutes.toLocaleString('id-ID')} mnt)`
    )
    .join('\n');

  return [
    `✨ Philia Wrapped ${summary.year} (${summary.periodLabel}) — ${summary.userName}`,
    `🔥 ${summary.totalMinutes.toLocaleString('id-ID')} menit (${summary.totalHours} jam) • Rekor Streak ${summary.longestStreak} hari`,
    `📖 ${summary.totalChars.toLocaleString('id-ID')} karakter JP • 🃏 ${summary.totalCards} kartu Anki`,
    `🎭 Persona: ${summary.persona.title} (Usia Jiwa Immersion: ${summary.immersionAge.age})`,
    topLines ? `\nTop Media:\n${topLines}` : '',
    `\nDicatat di philiatracker.my.id`,
  ]
    .filter(Boolean)
    .join('\n');
}
