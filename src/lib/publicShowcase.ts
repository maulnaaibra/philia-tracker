import type { PrimaryMediaCategory } from '../types';

export type CatalogLevelFilter =
  | 'all'
  | 'Pemula N5–N4'
  | 'Menengah N3'
  | 'Mahir N2–N1';

export interface CuratedMediaItem {
  title: string;
  category: PrimaryMediaCategory;
  level: Exclude<CatalogLevelFilter, 'all'>;
  summary: string;
  suggestedMinutes: number;
}

export type JlptMilestoneCode = 'N1' | 'N2' | 'N3' | 'N4' | 'N5';

export interface JlptMilestoneTarget {
  code: JlptMilestoneCode;
  label: string;
  subtitle: string;
  hours: number;
}

export interface AstraExamSummary {
  level: 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
  correct: number;
  total: number;
  percentage: number;
  durationText: string;
  date: string;
}

export interface CommunityLearner {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  bannerTheme?: string;
  bio?: string;
  discordHandle?: string | null;
  astraDisplayName?: string | null;
  astraExam?: AstraExamSummary | null;
  jlptLevel?: string;
  jlptTarget?: string;
  targetLanguage: string;
  rankTitle: string;
  stageCode?: string;
  streak: number;
  longestStreak?: number;
  totalHours: number;
  totalMinutes?: number;
  totalSessions?: number;
  totalCards?: number;
  favoriteMedia: string;
  isSelf?: boolean;
  snapshot?: import('./profileMeta').PublicProfileSnapshot;
}

export type CommunityLeaderboardEntry = CommunityLearner;

export interface CommunityFeedItem {
  id: string;
  userId?: string;
  userName: string;
  username?: string;
  avatarUrl?: string | null;
  action: string;
  title: string;
  category: PrimaryMediaCategory;
  minutes: number;
  cardsMined?: number;
  sourceUrl?: string;
  timeAgo: string;
}

export const JLPT_MILESTONES: JlptMilestoneTarget[] = [
  { code: 'N1', label: 'JLPT N1 · 2.600 Jam', subtitle: 'Pemahaman Native', hours: 2600 },
  { code: 'N2', label: 'JLPT N2 · 1.600 Jam', subtitle: 'Lancar Anime & Novel', hours: 1600 },
  { code: 'N3', label: 'JLPT N3 · 950 Jam', subtitle: 'Percakapan & Manga', hours: 950 },
  { code: 'N4', label: 'JLPT N4 · 400 Jam', subtitle: 'Dasar Sehari-hari', hours: 400 },
  { code: 'N5', label: 'JLPT N5 · 150 Jam', subtitle: 'Fondasi Awal', hours: 150 },
];

export const CURATED_MEDIA_CATALOG: CuratedMediaItem[] = [
  {
    title: 'Shirokuma Cafe',
    category: 'anime',
    level: 'Pemula N5–N4',
    summary: 'Dialog sehari-hari yang jelas dengan tempo santai dan kosakata umum.',
    suggestedMinutes: 24,
  },
  {
    title: 'Yotsuba&! Vol. 4',
    category: 'manga',
    level: 'Pemula N5–N4',
    summary: 'Manga slice-of-life dengan furigana penuh, ideal untuk transisi membaca.',
    suggestedMinutes: 30,
  },
  {
    title: 'NHK News Web Easy',
    category: 'book',
    level: 'Pemula N5–N4',
    summary: 'Berita Jepang ringkas harian lengkap dengan furigana dan audio narasi.',
    suggestedMinutes: 20,
  },
  {
    title: 'Sousou no Frieren',
    category: 'anime',
    level: 'Menengah N3',
    summary: 'Pelafalan jernih dengan campuran percakapan santai dan kosakata fantasi.',
    suggestedMinutes: 24,
  },
  {
    title: 'Bocchi the Rock!',
    category: 'anime',
    level: 'Menengah N3',
    summary: 'Dialog natural remaja modern untuk melatih pemahaman kecepatan normal.',
    suggestedMinutes: 24,
  },
  {
    title: 'Spy x Family',
    category: 'manga',
    level: 'Menengah N3',
    summary: 'Komedi keluarga & aksi dengan kombinasi kalimat formal dan kasual.',
    suggestedMinutes: 30,
  },
  {
    title: 'Steins;Gate',
    category: 'visual_novel',
    level: 'Mahir N2–N1',
    summary: 'Visual novel penuh suara dengan dialog padat untuk mendongkrak reading speed.',
    suggestedMinutes: 45,
  },
  {
    title: 'Re:Zero kara Hajimeru Isekai Seikatsu',
    category: 'light_novel',
    level: 'Mahir N2–N1',
    summary: 'Light novel deskriptif untuk memperluas perbendaharaan kata sastra dan kanji.',
    suggestedMinutes: 40,
  },
];

export const COMMUNITY_LEADERBOARD: CommunityLearner[] = [];

export const COMMUNITY_ACTIVITY_FEED: CommunityFeedItem[] = [];
