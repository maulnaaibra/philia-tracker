import type {
  AstraExamSummary,
  CommunityFeedItem,
  CommunityLearner,
} from './publicShowcase';
import { findLocalCatalogCategory, toRomajiTitle } from './mediaCovers';
import { AVATAR_FRAME_IDS } from './avatarFrames';
import {
  sanitizeSocialLinks,
  type ProfileSocialLink,
} from './socialPlatforms';
import {
  isSupabaseConfigured,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  supabase,
} from './supabase';
import {
  getCategoryMeta,
  PRIMARY_CATEGORIES,
  type ImmersionCategory,
  type ImmersionLog,
  type PrimaryMediaCategory,
  type Profile,
} from '../types';
import {
  calculateLongestStreak,
  calculateStreak,
  computeAchievements,
  getImmersionStage,
  getLocalDateString,
  extractSafeMediaSourceFromNotes,
  getReadingListeningBalance,
  getRecentMediaCards,
  type JlptLevelSetting,
} from '../utils/stats';

export type ProfileBannerThemeId =
  | 'sakura-crimson'
  | 'tokyo-neon'
  | 'kyoto-matcha'
  | 'fuji-dawn'
  | 'kanagawa-wave'
  | 'obsidian-gold';

export interface ProfileBannerTheme {
  id: ProfileBannerThemeId;
  name: string;
  gradientClass: string;
  accentText: string;
  backgroundStyle: string;
}

export const PROFILE_BANNER_THEMES: ProfileBannerTheme[] = [
  {
    id: 'sakura-crimson',
    name: 'Sakura Crimson',
    gradientClass: 'from-rose-600 via-rose-500 to-amber-500',
    accentText: 'text-rose-100',
    backgroundStyle:
      'radial-gradient(circle at 20% 20%, rgba(255,255,255,0.24) 0%, transparent 45%), radial-gradient(circle at 80% 70%, rgba(254,205,211,0.28) 0%, transparent 50%), linear-gradient(135deg, #e11d48 0%, #f43f5e 52%, #f59e0b 100%)',
  },
  {
    id: 'tokyo-neon',
    name: 'Tokyo Indigo',
    gradientClass: 'from-indigo-700 via-violet-600 to-rose-500',
    accentText: 'text-indigo-100',
    backgroundStyle:
      'radial-gradient(circle at 85% 20%, rgba(244,63,94,0.35) 0%, transparent 48%), radial-gradient(circle at 15% 80%, rgba(129,140,248,0.32) 0%, transparent 50%), linear-gradient(135deg, #4338ca 0%, #7c3aed 52%, #f43f5e 100%)',
  },
  {
    id: 'kyoto-matcha',
    name: 'Kyoto Matcha',
    gradientClass: 'from-emerald-700 via-teal-600 to-cyan-600',
    accentText: 'text-emerald-100',
    backgroundStyle:
      'radial-gradient(circle at 25% 25%, rgba(255,255,255,0.22) 0%, transparent 45%), radial-gradient(circle at 75% 75%, rgba(167,243,208,0.25) 0%, transparent 50%), linear-gradient(135deg, #047857 0%, #0d9488 54%, #0891b2 100%)',
  },
  {
    id: 'fuji-dawn',
    name: 'Fuji Sunrise',
    gradientClass: 'from-rose-700 via-orange-500 to-amber-400',
    accentText: 'text-amber-100',
    backgroundStyle:
      'radial-gradient(circle at 50% 15%, rgba(255,255,255,0.28) 0%, transparent 50%), linear-gradient(135deg, #be123c 0%, #f97316 55%, #fbbf24 100%)',
  },
  {
    id: 'kanagawa-wave',
    name: 'Kanagawa Ocean',
    gradientClass: 'from-sky-700 via-blue-600 to-indigo-700',
    accentText: 'text-sky-100',
    backgroundStyle:
      'radial-gradient(circle at 80% 25%, rgba(186,230,253,0.28) 0%, transparent 48%), linear-gradient(135deg, #0369a1 0%, #2563eb 54%, #4338ca 100%)',
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian Kuro',
    gradientClass: 'from-slate-900 via-slate-800 to-rose-900',
    accentText: 'text-rose-200',
    backgroundStyle:
      'radial-gradient(circle at 80% 20%, rgba(225,29,72,0.38) 0%, transparent 48%), linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #881337 100%)',
  },
];

function makeSceneryBannerDataUrl(
  c1: string,
  c2: string,
  c3: string,
  sunColor: string,
  kanji: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 360" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="55%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="${c3}"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="360" fill="url(#sky)"/>
    <circle cx="920" cy="145" r="95" fill="${sunColor}" opacity="0.85"/>
    <path d="M0 290 L220 190 L430 275 L680 150 L920 265 L1200 185 L1200 360 L0 360 Z" fill="rgba(15,23,42,0.42)"/>
    <path d="M180 360 L540 135 L600 135 L960 360 Z" fill="rgba(15,23,42,0.62)"/>
    <path d="M495 163 L540 135 L600 135 L645 163 L615 172 L570 155 L525 172 Z" fill="rgba(255,255,255,0.85)"/>
    <text x="1140" y="315" text-anchor="end" fill="rgba(255,255,255,0.14)" font-family="sans-serif" font-weight="900" font-size="140">${kanji}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface BannerImagePreset {
  id: string;
  label: string;
  subtitle?: string;
  url: string;
}

export const DEFAULT_PROFILE_BANNER_URL =
  'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21519-1ayMXgNlmByb.jpg';

export const BANNER_IMAGE_PRESETS: BannerImagePreset[] = [
  {
    id: 'kimi-no-na-wa',
    label: 'Kimi no Na wa. (君の名は。)',
    subtitle: 'Langit Komet & Senja Tokyo',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21519-1ayMXgNlmByb.jpg',
  },
  {
    id: 'frieren',
    label: 'Sousou no Frieren (葬送のフリーレン)',
    subtitle: 'Petualangan Fantasi & Padang Bunga',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg',
  },
  {
    id: 'tenki-no-ko',
    label: 'Tenki no Ko (天気の子)',
    subtitle: 'Awan Cerah di Atas Langit Jepang',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/106286-3oKwiwjd7Wkm.jpg',
  },
  {
    id: 'byousoku-5cm',
    label: '5 Centimeters per Second',
    subtitle: 'Kereta & Kelopak Bunga Sakura',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/1689.jpg',
  },
  {
    id: 'violet-evergarden',
    label: 'Violet Evergarden',
    subtitle: 'Estetika Klasik & Danau Zamrud',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21827-ROucgYiiiSpR.jpg',
  },
  {
    id: 'spirited-away',
    label: 'Spirited Away (千と千尋の神隠し)',
    subtitle: 'Studio Ghibli & Lentera Malam',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/199-Sm2RU5PSqw7T.jpg',
  },
  {
    id: 'koe-no-katachi',
    label: 'Koe no Katachi (聲の形)',
    subtitle: 'Musim Semi & Jembatan Sungai',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/20954-f30bHMXa5Qoe.jpg',
  },
  {
    id: 'kusuriya',
    label: 'Kusuriya no Hitorigoto (薬屋のひとりごと)',
    subtitle: 'Taman Istana Klasik',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/161645-oqzTZYIvviWI.jpg',
  },
  {
    id: 'kimetsu',
    label: 'Kimetsu no Yaiba (鬼滅の刃)',
    subtitle: 'Malam Bunga Wisteria',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-33MtJGsUSxga.jpg',
  },
  {
    id: 'jujutsu-kaisen',
    label: 'Jujutsu Kaisen (呪術廻戦)',
    subtitle: 'Tokyo Modern & Energi Kutukan',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
  },
  {
    id: 'bocchi',
    label: 'Bocchi the Rock! (ぼっち・ざ・ろっく！)',
    subtitle: 'Shimokitazawa Starry Livehouse',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/130003-5F90a7BtsPQN.jpg',
  },
  {
    id: 'steins-gate',
    label: 'Steins;Gate (シュタインズ・ゲート)',
    subtitle: 'Akihabara Future Gadget Lab',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/n9253-JIhmKgBKsWUN.jpg',
  },
  {
    id: 'fuji-crimson',
    label: 'Mt. Fuji Dusk (富士山)',
    subtitle: 'Ilustrasi Senja Gunung Fuji',
    url: makeSceneryBannerDataUrl('#1e1b4b', '#be123c', '#f97316', '#fde047', '富士'),
  },
  {
    id: 'tokyo-cyber',
    label: 'Tokyo Night (東京夜景)',
    subtitle: 'Ilustrasi Malam Neon Tokyo',
    url: makeSceneryBannerDataUrl('#090d16', '#312e81', '#e11d48', '#38bdf8', '東京'),
  },
  {
    id: 'kyoto-forest',
    label: 'Kyoto Arashiyama (京都)',
    subtitle: 'Ilustrasi Hutan Bambu Kyoto',
    url: makeSceneryBannerDataUrl('#022c22', '#0f766e', '#10b981', '#fef08a', '京都'),
  },
  {
    id: 'sakura-dream',
    label: 'Sakura Horizon (桜花)',
    subtitle: 'Ilustrasi Langit Musim Semi',
    url: makeSceneryBannerDataUrl('#881337', '#e11d48', '#fda4af', '#fff1f2', '桜花'),
  },
];

function makeSvgAvatarDataUrl(
  bg1: string,
  bg2: string,
  kanji: string,
  sub: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="60" fill="url(#g)"/>
    <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="2"/>
    <text x="60" y="68" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-weight="800" font-size="44">${kanji}</text>
    <text x="60" y="96" text-anchor="middle" fill="rgba(255,255,255,0.82)" font-family="sans-serif" font-weight="700" font-size="11" letter-spacing="1">${sub}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface AvatarPreset {
  id: string;
  label: string;
  url: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'sakura',
    label: '桜 Sakura',
    url: makeSvgAvatarDataUrl('#e11d48', '#fb7185', '桜', 'SAKURA'),
  },
  {
    id: 'shinobi',
    label: '忍 Shinobi',
    url: makeSvgAvatarDataUrl('#1e293b', '#475569', '忍', 'SHINOBI'),
  },
  {
    id: 'kitsune',
    label: '狐 Kitsune',
    url: makeSvgAvatarDataUrl('#ea580c', '#f59e0b', '狐', 'KITSUNE'),
  },
  {
    id: 'ryu',
    label: '龍 Ryuu',
    url: makeSvgAvatarDataUrl('#0284c7', '#38bdf8', '龍', 'RYUU'),
  },
  {
    id: 'matcha',
    label: '茶 Matcha',
    url: makeSvgAvatarDataUrl('#059669', '#34d399', '茶', 'MATCHA'),
  },
  {
    id: 'tsuki',
    label: '月 Tsuki',
    url: makeSvgAvatarDataUrl('#4f46e5', '#818cf8', '月', 'TSUKI'),
  },
  {
    id: 'hon',
    label: '本 Dokusho',
    url: makeSvgAvatarDataUrl('#be123c', '#e11d48', '本', 'READER'),
  },
  {
    id: 'hikari',
    label: '光 Hikari',
    url: makeSvgAvatarDataUrl('#9333ea', '#ec4899', '光', 'HIKARI'),
  },
];

export interface ExtendedUserProfile {
  id: string;
  full_name: string;
  username: string;
  avatar_url: string | null;
  avatar_frame?: string | null;
  banner_url?: string | null;
  banner_theme: ProfileBannerThemeId;
  bio: string;
  jlpt_level: JlptLevelSetting;
  jlpt_target: 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
  favorite_media: string;
  favorite_category: PrimaryMediaCategory;
  location: string;
  discord_handle: string;
  social_links?: ProfileSocialLink[];
  astra_display_name?: string;
  astra_exam?: AstraExamSummary | null;
  target_language: string;
  daily_goal_minutes: number;
  is_public: boolean;
  created_at: string;
}

export interface PublicProfileSnapshot {
  v: 1;
  profile: ExtendedUserProfile;
  stats: {
    totalHours: number;
    streak: number;
    longestStreak: number;
    totalCards: number;
    totalSessions: number;
    todayMinutes: number;
    stageCode: string;
    stageLabel: string;
    stageProgressPct: number;
    nextTargetHours: number;
    stageIsManual?: boolean;
    listeningHours: number;
    readingHours: number;
    studyHours: number;
    listeningPct?: number;
    readingPct?: number;
    studyPct?: number;
    inputListeningPct?: number;
    inputReadingPct?: number;
    ratioLabel: string;
  };
  topMedia: Array<{
    title: string;
    category: ImmersionCategory;
    totalMinutes: number;
    sessions: number;
    totalCards: number;
    source?: string | null;
  }>;
  recentLogs: Array<{
    id: string;
    title: string;
    category: ImmersionCategory;
    duration_minutes: number;
    cards_mined: number;
    logged_date: string;
    notes: string | null;
  }>;
  unlockedBadges: Array<{
    id: string;
    title: string;
    description: string;
    rarity: string;
  }>;
}

const LOCAL_PROFILE_META_PREFIX = 'Philia Tracker_profile_meta_v1_';

const BUILT_IN_PRESET_IMAGE_URLS = new Set<string>([
  ...AVATAR_PRESETS.map((p) => p.url),
  ...BANNER_IMAGE_PRESETS.map((p) => p.url),
  DEFAULT_PROFILE_BANNER_URL,
]);

export function normalizeAvatarFrame(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim();
  return AVATAR_FRAME_IDS.has(clean) ? clean : null;
}

export function sanitizeSafeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'none') return null;
  if (BUILT_IN_PRESET_IMAGE_URLS.has(trimmed)) {
    return trimmed;
  }
  if (
    /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed
    ) &&
    trimmed.length <= 1_500_000
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname &&
      !parsed.username &&
      !parsed.password
    ) {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return null;
}

export const MAX_BANNER_SLIDES = 8;
const BANNER_URL_SEPARATOR = '\n';

/** Pecah banner_url menjadi daftar URL (mendukung slideshow multi-gambar). */
export function splitBannerUrls(raw?: string | null): string[] {
  const source = (raw || '').trim();
  if (!source || source === 'none') return [];
  return source
    .split(/[\n|]+/)
    .map((part) => part.trim())
    .filter((part) => Boolean(part) && part !== 'none');
}

/** Gabungkan daftar URL banner jadi satu nilai tersimpan (maksimal 8 slide). */
export function joinBannerUrls(list: string[]): string {
  const unique = Array.from(
    new Set(list.map((url) => url.trim()).filter(Boolean))
  );
  return unique.slice(0, MAX_BANNER_SLIDES).join(BANNER_URL_SEPARATOR);
}

/** Sanitasi nilai banner_url yang mungkin berisi beberapa URL sekaligus. */
export function sanitizeBannerValue(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'none') return null;
  const cleaned = splitBannerUrls(trimmed)
    .map((url) => sanitizeSafeImageUrl(url))
    .filter((url): url is string => Boolean(url));
  if (!cleaned.length) return null;
  return joinBannerUrls(cleaned);
}

export function normalizeJlptLevelSetting(raw: unknown): JlptLevelSetting {
  if (
    raw === 'auto' ||
    raw === 'N5' ||
    raw === 'N4' ||
    raw === 'N3' ||
    raw === 'N2' ||
    raw === 'N1' ||
    raw === 'Native' ||
    raw === 'A1' ||
    raw === 'A2' ||
    raw === 'B1' ||
    raw === 'B2' ||
    raw === 'C1' ||
    raw === 'C2'
  ) {
    return raw;
  }
  return 'auto';
}

export function sanitizeUsername(raw: string, fallbackName?: string): string {
  const base = (raw || fallbackName || 'learner')
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 24);
  return base || 'learner';
}

const BIO_DISCORD_TAG_RE = /\[dc:([^\]\n]{1,64})\]/i;
const BIO_SOCIAL_TAG_RE = /\[soc:([^\]\n]{1,360})\]/i;
const BIO_ASTRA_NAME_TAG_RE = /\[astra:([^\]\n]{1,64})\]/i;
const BIO_ASTRA_EXAM_TAG_RE =
  /\[astra_exam:(N[1-5]):(\d+)\/(\d+):(\d+:\d{2}(?::\d{2})?):(\d{4}-\d{2}-\d{2})\]/i;

function parseSocialBioTag(raw?: string | null): ProfileSocialLink[] {
  if (!raw) return [];
  const pairs = raw.split('|').filter(Boolean);
  const parsed: Array<{ platform: string; value: string }> = [];
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const platform = pair.slice(0, eqIdx).trim();
    const encodedVal = pair.slice(eqIdx + 1).trim();
    if (!platform || !encodedVal) continue;
    try {
      parsed.push({ platform, value: decodeURIComponent(encodedVal) });
    } catch {
      parsed.push({ platform, value: encodedVal });
    }
  }
  return sanitizeSocialLinks(parsed);
}

function encodeSocialBioTag(
  links?: ProfileSocialLink[] | null,
  maxLen = 320
): string {
  const safe = sanitizeSocialLinks(links);
  if (safe.length === 0) return '';
  const parts: string[] = [];
  let len = 0;
  for (const item of safe) {
    const piece = `${item.platform}=${encodeURIComponent(item.value)}`;
    const addLen = piece.length + (parts.length > 0 ? 1 : 0);
    if (len + addLen > maxLen) break;
    parts.push(piece);
    len += addLen;
  }
  return parts.join('|');
}

export function extractBioMetadataTags(rawBio?: string | null): {
  cleanBio: string;
  discordHandle: string;
  socialLinks: ProfileSocialLink[];
  astraDisplayName: string;
  astraExam: AstraExamSummary | null;
} {
  const source = typeof rawBio === 'string' ? rawBio : '';
  const dcMatch = source.match(BIO_DISCORD_TAG_RE);
  const socMatch = source.match(BIO_SOCIAL_TAG_RE);
  const astraNameMatch = source.match(BIO_ASTRA_NAME_TAG_RE);
  const astraExamMatch = source.match(BIO_ASTRA_EXAM_TAG_RE);

  let astraExam: AstraExamSummary | null = null;
  if (astraExamMatch) {
    const level = astraExamMatch[1].toUpperCase() as AstraExamSummary['level'];
    const correct = Math.max(0, Number(astraExamMatch[2]) || 0);
    const total = Math.max(1, Number(astraExamMatch[3]) || 1);
    const percentage = Math.min(100, Math.round((correct / total) * 100));
    astraExam = {
      level,
      correct,
      total,
      percentage,
      durationText: astraExamMatch[4],
      date: astraExamMatch[5],
    };
  }

  const cleanBio = source
    .replace(BIO_DISCORD_TAG_RE, '')
    .replace(BIO_SOCIAL_TAG_RE, '')
    .replace(BIO_ASTRA_NAME_TAG_RE, '')
    .replace(BIO_ASTRA_EXAM_TAG_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    cleanBio,
    discordHandle: dcMatch ? dcMatch[1].trim() : '',
    socialLinks: parseSocialBioTag(socMatch ? socMatch[1] : null),
    astraDisplayName: astraNameMatch ? astraNameMatch[1].trim() : '',
    astraExam,
  };
}

export function composeBioWithMetadataTags(
  cleanBio: string,
  meta: {
    discordHandle?: string;
    socialLinks?: ProfileSocialLink[];
    astraDisplayName?: string;
    astraExam?: AstraExamSummary | null;
  }
): string {
  const stripped = extractBioMetadataTags(cleanBio).cleanBio;
  const tags: string[] = [];
  const dc = (meta.discordHandle || '').replace(/[\[\]\r\n]/g, '').trim().slice(0, 48);
  const astra = (meta.astraDisplayName || '')
    .replace(/[\[\]\r\n]/g, '')
    .trim()
    .slice(0, 48);
  if (dc) tags.push(`[dc:${dc}]`);
  if (astra) tags.push(`[astra:${astra}]`);
  if (meta.astraExam) {
    const ex = meta.astraExam;
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(ex.date)
      ? ex.date
      : new Date().toISOString().slice(0, 10);
    const safeDur = /^\d+:\d{2}(?::\d{2})?$/.test(ex.durationText)
      ? ex.durationText
      : '0:00';
    tags.push(
      `[astra_exam:${ex.level}:${Math.max(0, Math.round(ex.correct))}/${Math.max(1, Math.round(ex.total))}:${safeDur}:${safeDate}]`
    );
  }
  const fixedLen = tags.join(' ').length;
  const availableForSoc = Math.max(0, 460 - Math.min(200, stripped.length) - fixedLen - 12);
  if (availableForSoc >= 16) {
    const socEncoded = encodeSocialBioTag(
      meta.socialLinks,
      Math.min(320, availableForSoc)
    );
    if (socEncoded) tags.push(`[soc:${socEncoded}]`);
  }
  const suffix = tags.length > 0 ? ` ${tags.join(' ')}` : '';
  const maxBodyLen = Math.max(40, 500 - suffix.length);
  const body = stripped.slice(0, maxBodyLen).trim();
  return `${body}${suffix}`.trim().slice(0, 500);
}

export function extractDiscordIdentityFromAuthMeta(
  authMeta?: Record<string, unknown> | null,
  provider?: string | null
): { discordHandle: string; displayName: string } {
  const meta = (authMeta ?? {}) as Record<string, unknown>;
  const customClaims =
    meta.custom_claims && typeof meta.custom_claims === 'object'
      ? (meta.custom_claims as Record<string, unknown>)
      : {};
  const explicit =
    typeof meta.discord_handle === 'string' ? meta.discord_handle.trim() : '';
  if (explicit) {
    return {
      discordHandle: explicit,
      displayName:
        (typeof meta.astra_display_name === 'string' &&
          meta.astra_display_name.trim()) ||
        (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
        explicit.replace(/^@/, ''),
    };
  }
  if (provider === 'discord') {
    const handle =
      (typeof customClaims.global_name === 'string' &&
        customClaims.global_name.trim()) ||
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      (typeof meta.preferred_username === 'string' &&
        meta.preferred_username.trim()) ||
      '';
    return {
      discordHandle: handle ? (handle.startsWith('@') ? handle : `@${handle}`) : '',
      displayName: handle,
    };
  }
  return { discordHandle: '', displayName: '' };
}

const MAX_DB_MEDIA_DATA_LENGTH = 240_000;
const MAX_DB_FAVORITE_MEDIA_LENGTH = 180;

function trimFavoriteMediaForDb(
  raw: string,
  maxLen = MAX_DB_FAVORITE_MEDIA_LENGTH
): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length <= maxLen) return trimmed;
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed) as unknown;
      if (Array.isArray(arr)) {
        const items = arr.map((x) => String(x).trim()).filter(Boolean);
        while (items.length > 0 && JSON.stringify(items).length > maxLen) {
          if (items.length > 1) {
            items.pop();
          } else {
            const overhead = JSON.stringify(['']).length;
            items[0] = items[0].slice(0, Math.max(1, maxLen - overhead));
          }
        }
        return items.length > 0 ? JSON.stringify(items) : '';
      }
    } catch {
      // ignore invalid JSON, slice string below
    }
  }
  return trimmed.slice(0, maxLen);
}

function fitBannerUrlsForDb(
  bannerUrl: string | null | undefined,
  maxLen = MAX_DB_MEDIA_DATA_LENGTH
): string | null {
  if (bannerUrl === 'none') return 'none';
  if (!bannerUrl) return null;
  if (bannerUrl.length <= maxLen) return bannerUrl;
  const slides = splitBannerUrls(bannerUrl);
  const kept: string[] = [];
  for (let i = slides.length - 1; i >= 0; i -= 1) {
    const candidate = slides[i];
    if (candidate.length > maxLen) continue;
    const next = joinBannerUrls([candidate, ...kept]);
    if (next.length <= maxLen) {
      kept.unshift(candidate);
    }
  }
  return kept.length > 0 ? joinBannerUrls(kept) : null;
}

export function clearProfileMetaCache(userId?: string | null): void {
  if (!userId) return;
  try {
    localStorage.removeItem(`${LOCAL_PROFILE_META_PREFIX}${userId}`);
  } catch {
    // ignore storage error
  }
}

export function loadExtendedProfileMeta(
  userId: string,
  baseProfile: Profile | null,
  userEmail?: string | null,
  authMeta?: Record<string, unknown> | null
): ExtendedUserProfile {
  let cached: Partial<ExtendedUserProfile> = {};
  if (!baseProfile) {
    try {
      const raw = localStorage.getItem(`${LOCAL_PROFILE_META_PREFIX}${userId}`);
      if (raw) {
        cached = JSON.parse(raw) as Partial<ExtendedUserProfile>;
      }
    } catch {
      // ignore storage error
    }
  }

  const meta = (authMeta ?? {}) as Record<string, unknown>;
  const rowBioRaw = baseProfile?.bio ?? null;
  const bioParsed = extractBioMetadataTags(rowBioRaw);
  const metaDiscord = extractDiscordIdentityFromAuthMeta(
    meta,
    typeof meta.provider === 'string' ? meta.provider : null
  );

  const emailLocal =
    userEmail && !userEmail.endsWith('@phone.nihongotracker.my.id')
      ? userEmail.split('@')[0]
      : '';

  const metaFullName =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    '';
  const fullName =
    baseProfile?.full_name?.trim() ||
    (!baseProfile ? cached.full_name?.trim() || '' : '') ||
    metaFullName ||
    emailLocal ||
    'Pelajar Immersion';

  const username = sanitizeUsername(
    (baseProfile?.username?.trim() || '') ||
      (!baseProfile ? cached.username || '' : '') ||
      (typeof meta.username === 'string' ? meta.username : '') ||
      emailLocal ||
      fullName,
    fullName
  );

  const metaAstraExam =
    meta.astra_exam && typeof meta.astra_exam === 'object'
      ? (meta.astra_exam as AstraExamSummary)
      : null;

  const avatarUrl = baseProfile
    ? sanitizeSafeImageUrl(baseProfile.avatar_url)
    : sanitizeSafeImageUrl(cached.avatar_url);

  const avatarFrame = baseProfile
    ? 'avatar_frame' in baseProfile
      ? normalizeAvatarFrame(baseProfile.avatar_frame)
      : normalizeAvatarFrame(
          typeof meta.avatar_frame === 'string' ? meta.avatar_frame : null
        )
    : normalizeAvatarFrame(
        (cached.avatar_frame as string | undefined) ??
          (typeof meta.avatar_frame === 'string' ? meta.avatar_frame : null)
      );

  const rawDbBanner =
    typeof baseProfile?.banner_url === 'string'
      ? baseProfile.banner_url.trim()
      : '';
  const rawMetaBanner =
    typeof meta.banner_url === 'string' ? meta.banner_url.trim() : '';
  const hasExplicitEmptyCachedBanner =
    !baseProfile &&
    'banner_url' in cached &&
    (cached.banner_url === null || cached.banner_url === 'none');
  const rawBanner = baseProfile
    ? rawDbBanner || rawMetaBanner || DEFAULT_PROFILE_BANNER_URL
    : hasExplicitEmptyCachedBanner
      ? 'none'
      : (typeof cached.banner_url === 'string' && cached.banner_url.trim()) ||
        rawMetaBanner ||
        DEFAULT_PROFILE_BANNER_URL;
  const resolvedBannerUrl =
    rawBanner === 'none'
      ? null
      : sanitizeBannerValue(rawBanner) || DEFAULT_PROFILE_BANNER_URL;

  const candidateBannerTheme = baseProfile
    ? baseProfile.banner_theme ||
      (typeof meta.banner_theme === 'string' ? meta.banner_theme : undefined)
    : cached.banner_theme ||
      (typeof meta.banner_theme === 'string' ? meta.banner_theme : undefined);
  const resolvedBannerTheme =
    PROFILE_BANNER_THEMES.find((t) => t.id === candidateBannerTheme)?.id ??
    'sakura-crimson';

  const metaBioClean =
    typeof meta.bio === 'string'
      ? extractBioMetadataTags(meta.bio).cleanBio
      : '';
  const resolvedBio = baseProfile
    ? rowBioRaw !== null && rowBioRaw !== undefined
      ? bioParsed.cleanBio
      : metaBioClean ||
        'Belajar bahasa Jepang setiap hari melalui immersion anime, novel, dan Anki.'
    : cached.bio !== undefined
      ? extractBioMetadataTags(cached.bio).cleanBio
      : metaBioClean ||
        'Belajar bahasa Jepang setiap hari melalui immersion anime, novel, dan Anki.';

  const resolvedJlptLevel = normalizeJlptLevelSetting(
    baseProfile
      ? (baseProfile.jlpt_level ?? meta.jlpt_level)
      : (cached.jlpt_level ?? meta.jlpt_level)
  );

  const rawTarget = baseProfile
    ? baseProfile.jlpt_target ||
      (typeof meta.jlpt_target === 'string' ? meta.jlpt_target : undefined)
    : cached.jlpt_target ||
      (typeof meta.jlpt_target === 'string' ? meta.jlpt_target : undefined);
  const resolvedJlptTarget: ExtendedUserProfile['jlpt_target'] =
    rawTarget === 'N5' ||
    rawTarget === 'N4' ||
    rawTarget === 'N3' ||
    rawTarget === 'N2' ||
    rawTarget === 'N1'
      ? rawTarget
      : 'N2';

  const defaultFavorite = "葬送のフリーレン (Frieren: Beyond Journey's End)";
  const resolvedFavoriteMedia = baseProfile
    ? baseProfile.favorite_media !== null &&
      baseProfile.favorite_media !== undefined
      ? baseProfile.favorite_media
      : typeof meta.favorite_media === 'string'
        ? meta.favorite_media
        : defaultFavorite
    : cached.favorite_media ??
      (typeof meta.favorite_media === 'string'
        ? meta.favorite_media
        : defaultFavorite);

  const resolvedFavoriteCategory: PrimaryMediaCategory =
    (!baseProfile ? cached.favorite_category : undefined) ||
    (meta.favorite_category as PrimaryMediaCategory | undefined) ||
    'anime';

  const resolvedLocation =
    (!baseProfile ? cached.location : undefined) ??
    (typeof meta.location === 'string' ? meta.location : undefined) ??
    'Indonesia';

  const resolvedDiscordHandle = baseProfile
    ? bioParsed.discordHandle || metaDiscord.discordHandle || ''
    : cached.discord_handle ||
      bioParsed.discordHandle ||
      metaDiscord.discordHandle ||
      '';

  const metaSocialLinks = sanitizeSocialLinks(meta.social_links);
  const cachedSocialLinks = sanitizeSocialLinks(cached.social_links);
  const resolvedSocialLinks: ProfileSocialLink[] =
    metaSocialLinks.length > 0
      ? metaSocialLinks
      : bioParsed.socialLinks.length > 0
        ? bioParsed.socialLinks
        : cachedSocialLinks;

  const resolvedAstraDisplayName = baseProfile
    ? bioParsed.astraDisplayName ||
      (typeof meta.astra_display_name === 'string'
        ? meta.astra_display_name
        : '') ||
      metaDiscord.displayName ||
      ''
    : cached.astra_display_name ||
      bioParsed.astraDisplayName ||
      (typeof meta.astra_display_name === 'string'
        ? meta.astra_display_name
        : '') ||
      metaDiscord.displayName ||
      '';

  const resolvedAstraExam = baseProfile
    ? bioParsed.astraExam ?? metaAstraExam ?? null
    : cached.astra_exam ?? bioParsed.astraExam ?? metaAstraExam ?? null;

  const resolvedIsPublic =
    typeof baseProfile?.is_public === 'boolean'
      ? baseProfile.is_public
      : typeof meta.is_public === 'boolean'
        ? meta.is_public
        : !baseProfile && typeof cached.is_public === 'boolean'
          ? cached.is_public
          : true;

  return {
    id: userId,
    full_name: fullName,
    username,
    avatar_url: avatarUrl,
    avatar_frame: avatarFrame,
    banner_url: resolvedBannerUrl,
    banner_theme: resolvedBannerTheme,
    bio: resolvedBio,
    jlpt_level: resolvedJlptLevel,
    jlpt_target: resolvedJlptTarget,
    favorite_media: resolvedFavoriteMedia,
    favorite_category: resolvedFavoriteCategory,
    location: resolvedLocation,
    discord_handle: resolvedDiscordHandle,
    social_links: resolvedSocialLinks,
    astra_display_name: resolvedAstraDisplayName,
    astra_exam: resolvedAstraExam,
    target_language:
      baseProfile?.target_language ||
      (!baseProfile ? cached.target_language : '') ||
      'Japanese',
    daily_goal_minutes:
      baseProfile?.daily_goal_minutes ||
      (!baseProfile ? cached.daily_goal_minutes : 0) ||
      90,
    is_public: resolvedIsPublic,
    created_at: baseProfile?.created_at || new Date().toISOString(),
  };
}

export function syncProfileCacheFromCloud(
  userId: string,
  baseProfile: Profile | null,
  userEmail?: string | null,
  authMeta?: Record<string, unknown> | null
): ExtendedUserProfile {
  const resolved = loadExtendedProfileMeta(
    userId,
    baseProfile,
    userEmail,
    authMeta
  );
  if (baseProfile) {
    try {
      localStorage.setItem(
        `${LOCAL_PROFILE_META_PREFIX}${userId}`,
        JSON.stringify(resolved)
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return resolved;
}

export async function saveExtendedProfileMeta(
  userId: string,
  next: ExtendedUserProfile
): Promise<{ ok: boolean; error?: string }> {
  const safeAvatar = sanitizeSafeImageUrl(next.avatar_url);
  if (safeAvatar && safeAvatar.length > MAX_DB_MEDIA_DATA_LENGTH) {
    return {
      ok: false,
      error:
        'Ukuran foto profil terlalu besar untuk disinkronkan ke cloud. Pilih gambar yang lebih kecil.',
    };
  }

  const safeBanner =
    next.banner_url === 'none'
      ? 'none'
      : sanitizeBannerValue(next.banner_url);
  const cleanBioText = extractBioMetadataTags(next.bio).cleanBio.slice(0, 360);

  const cleaned: ExtendedUserProfile = {
    ...next,
    id: userId,
    full_name: next.full_name.trim().slice(0, 80) || 'Pelajar Immersion',
    username: sanitizeUsername(next.username, next.full_name),
    avatar_url: safeAvatar,
    avatar_frame: normalizeAvatarFrame(next.avatar_frame),
    banner_url: safeBanner,
    bio: cleanBioText,
    favorite_media: next.favorite_media.trim().slice(0, 2000),
    location: next.location.trim().slice(0, 80),
    discord_handle: next.discord_handle.trim().slice(0, 64),
    social_links: sanitizeSocialLinks(next.social_links),
    astra_display_name: (next.astra_display_name || '').trim().slice(0, 64),
    astra_exam: next.astra_exam ?? null,
    target_language: next.target_language.trim().slice(0, 40) || 'Japanese',
    daily_goal_minutes: Math.max(
      5,
      Math.min(1440, Math.round(Number(next.daily_goal_minutes) || 90))
    ),
  };

  const dbBannerUrl = fitBannerUrlsForDb(
    cleaned.banner_url,
    MAX_DB_MEDIA_DATA_LENGTH
  );
  const dbFavoriteMedia = trimFavoriteMediaForDb(
    cleaned.favorite_media,
    MAX_DB_FAVORITE_MEDIA_LENGTH
  );

  const storedBioWithTags = composeBioWithMetadataTags(cleaned.bio, {
    discordHandle: cleaned.discord_handle,
    socialLinks: cleaned.social_links,
    astraDisplayName: cleaned.astra_display_name,
    astraExam: cleaned.astra_exam,
  });

  const nowIso = new Date().toISOString();

  // 1. Update core columns in public.profiles
  let { error: profileErr } = await supabase.from('profiles').upsert({
    id: userId,
    full_name: cleaned.full_name,
    avatar_url: cleaned.avatar_url,
    avatar_frame: cleaned.avatar_frame ?? null,
    target_language: cleaned.target_language,
    daily_goal_minutes: cleaned.daily_goal_minutes,
    updated_at: nowIso,
  });

  if (
    profileErr &&
    profileErr.message.toLowerCase().includes('avatar_frame')
  ) {
    const retryCore = await supabase.from('profiles').upsert({
      id: userId,
      full_name: cleaned.full_name,
      avatar_url: cleaned.avatar_url,
      target_language: cleaned.target_language,
      daily_goal_minutes: cleaned.daily_goal_minutes,
      updated_at: nowIso,
    });
    profileErr = retryCore.error;
  }

  if (profileErr) {
    return { ok: false, error: profileErr.message };
  }

  // 2. Update extended columns in public.profiles
  let { error: extErr } = await supabase
    .from('profiles')
    .update({
      username: cleaned.username,
      bio: storedBioWithTags,
      avatar_frame: cleaned.avatar_frame ?? null,
      jlpt_level: cleaned.jlpt_level,
      jlpt_target: cleaned.jlpt_target,
      favorite_media: dbFavoriteMedia,
      banner_theme: cleaned.banner_theme,
      banner_url: dbBannerUrl,
      is_public: cleaned.is_public,
      updated_at: nowIso,
    })
    .eq('id', userId);

  if (extErr && extErr.message.toLowerCase().includes('avatar_frame')) {
    const retryExt = await supabase
      .from('profiles')
      .update({
        username: cleaned.username,
        bio: storedBioWithTags,
        jlpt_level: cleaned.jlpt_level,
        jlpt_target: cleaned.jlpt_target,
        favorite_media: dbFavoriteMedia,
        banner_theme: cleaned.banner_theme,
        banner_url: dbBannerUrl,
        is_public: cleaned.is_public,
        updated_at: nowIso,
      })
      .eq('id', userId);
    extErr = retryExt.error;
  }

  if (extErr) {
    return { ok: false, error: extErr.message };
  }

  // 3. Persist lightweight extended profile fields in Supabase Auth user_metadata
  // Avoid stuffing large base64 data URLs (>2000 chars) into JWT user_metadata
  const safeJwtAvatar =
    cleaned.avatar_url === null
      ? null
      : cleaned.avatar_url.length <= 2000
        ? cleaned.avatar_url
        : undefined;
  const safeJwtBanner =
    dbBannerUrl === null || dbBannerUrl === 'none'
      ? dbBannerUrl
      : dbBannerUrl.length <= 2000
        ? dbBannerUrl
        : undefined;

  try {
    await supabase.auth.updateUser({
      data: {
        full_name: cleaned.full_name,
        ...(safeJwtAvatar !== undefined ? { avatar_url: safeJwtAvatar } : {}),
        ...(safeJwtBanner !== undefined ? { banner_url: safeJwtBanner } : {}),
        avatar_frame: cleaned.avatar_frame ?? null,
        username: cleaned.username,
        banner_theme: cleaned.banner_theme,
        bio: cleaned.bio,
        jlpt_level: cleaned.jlpt_level,
        jlpt_target: cleaned.jlpt_target,
        favorite_media: dbFavoriteMedia,
        favorite_category: cleaned.favorite_category,
        location: cleaned.location,
        discord_handle: cleaned.discord_handle,
        social_links: cleaned.social_links ?? [],
        astra_display_name: cleaned.astra_display_name || undefined,
        astra_exam: cleaned.astra_exam ?? undefined,
        target_language: cleaned.target_language,
        daily_goal_minutes: cleaned.daily_goal_minutes,
        is_public: cleaned.is_public,
      },
    });
  } catch {
    // ignore JWT metadata size warnings
  }

  // 4. Mirror exact saved cloud state into local cache only after DB write succeeded
  const syncedCopy: ExtendedUserProfile = {
    ...cleaned,
    banner_url: dbBannerUrl === 'none' ? null : dbBannerUrl,
    favorite_media: dbFavoriteMedia,
  };
  try {
    localStorage.setItem(
      `${LOCAL_PROFILE_META_PREFIX}${userId}`,
      JSON.stringify(syncedCopy)
    );
  } catch {
    // ignore storage errors
  }

  return { ok: true };
}

async function uploadMediaToAvatarsBucket(
  fileOrBlob: Blob,
  path: string,
  contentType?: string
): Promise<string | null> {
  try {
    const { error } = await supabase.storage
      .from('avatars')
      .upload(path, fileOrBlob, {
        cacheControl: '3600',
        upsert: false,
        contentType: contentType || undefined,
      });
    if (error) return null;
    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    return sanitizeSafeImageUrl(data.publicUrl);
  } catch {
    return null;
  }
}

async function compressImageWithinLimit(
  file: File,
  maxChars: number,
  steps: Array<[number, number]>
): Promise<string> {
  const loadedImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('Format gambar tidak valid atau rusak.'));
      img.onload = () => resolve(img);
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });

  let lastDataUrl = '';
  for (const [maxWidth, quality] of steps) {
    const scale = Math.min(1, maxWidth / Math.max(1, loadedImg.width));
    const width = Math.max(1, Math.round(loadedImg.width * scale));
    const height = Math.max(1, Math.round(loadedImg.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas tidak tersedia.');
    }
    ctx.drawImage(loadedImg, 0, 0, width, height);
    lastDataUrl = canvas.toDataURL('image/jpeg', quality);
    if (lastDataUrl.length <= maxChars) {
      return lastDataUrl;
    }
  }
  return lastDataUrl;
}

export async function compressAvatarFile(file: File): Promise<string> {
  return compressImageWithinLimit(file, 220_000, [
    [360, 0.82],
    [300, 0.75],
    [240, 0.68],
    [192, 0.6],
  ]);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Simpan avatar: video diunggah ke storage, GIF/WebP animasi coba diunggah ke storage
 * (fallback data URI jika muat), gambar biasa dikompres agar selalu muat di cloud DB.
 */
export async function saveAvatarFile(
  file: File,
  userId: string
): Promise<string> {
  const isVideo = file.type.startsWith('video/');

  if (isVideo) {
    if (file.size > 8 * 1024 * 1024) {
      throw new Error('Video avatar maksimal 8 MB.');
    }
    const ext =
      (file.name.split('.').pop() || 'mp4')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '') || 'mp4';
    const path = `${userId}/avatar-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('avatars').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined,
    });
    if (error) throw error;
    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    return data.publicUrl;
  }

  // GIF / WebP animasi: usahakan unggah ke storage agar muat di cloud lintas perangkat.
  if (
    (file.type === 'image/gif' || file.type === 'image/webp') &&
    file.size <= 1_000_000
  ) {
    const ext = file.type === 'image/gif' ? 'gif' : 'webp';
    const uploadedUrl = await uploadMediaToAvatarsBucket(
      file,
      `${userId}/avatar-${Date.now()}.${ext}`,
      file.type
    );
    if (uploadedUrl) return uploadedUrl;

    const rawDataUrl = await readFileAsDataUrl(file);
    if (rawDataUrl.length <= MAX_DB_MEDIA_DATA_LENGTH) {
      return rawDataUrl;
    }
    return compressAvatarFile(file);
  }
  if (file.type === 'image/gif' || file.type === 'image/webp') {
    throw new Error('GIF/WebP animasi maksimal 1 MB. Kompres dulu filenya.');
  }

  return compressAvatarFile(file);
}

export async function compressBannerFile(file: File): Promise<string> {
  return compressImageWithinLimit(file, 180_000, [
    [1280, 0.78],
    [1024, 0.7],
    [860, 0.62],
    [720, 0.55],
    [560, 0.5],
  ]);
}

export async function saveBannerFile(
  file: File,
  userId: string
): Promise<string> {
  if (file.type.startsWith('image/') && file.size <= 6 * 1024 * 1024) {
    const ext =
      (file.name.split('.').pop() || 'jpg')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '') || 'jpg';
    const uploadedUrl = await uploadMediaToAvatarsBucket(
      file,
      `${userId}/banner-${Date.now()}.${ext}`,
      file.type || undefined
    );
    if (uploadedUrl) return uploadedUrl;
  }
  return compressBannerFile(file);
}

export function buildPublicProfileSnapshot(
  extProfile: ExtendedUserProfile,
  logs: ImmersionLog[]
): PublicProfileSnapshot {
  const totalMinutes = logs.reduce((acc, l) => acc + l.duration_minutes, 0);
  const totalHours = Number((totalMinutes / 60).toFixed(1));
  const totalCards = logs.reduce((acc, l) => acc + (l.cards_mined || 0), 0);
  const streak = calculateStreak(logs);
  const longestStreak = calculateLongestStreak(logs);
  const stage = getImmersionStage(totalHours, extProfile.jlpt_level);
  const balance = getReadingListeningBalance(logs);
  const todayStr = getLocalDateString();
  const todayMinutes = logs
    .filter((l) => l.logged_date === todayStr)
    .reduce((acc, l) => acc + l.duration_minutes, 0);

  const recentMedia = getRecentMediaCards(logs, 6);
  const achievements = computeAchievements(logs)
    .filter((a) => a.unlocked)
    .slice(0, 8)
    .map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      rarity: a.rarity,
    }));

  return {
    v: 1,
    profile: {
      ...extProfile,
    },
    stats: {
      totalHours,
      streak,
      longestStreak,
      totalCards,
      totalSessions: logs.length,
      todayMinutes,
      stageCode: stage.code,
      stageLabel: stage.label,
      stageProgressPct: stage.progressPct,
      nextTargetHours: stage.nextTargetHours,
      stageIsManual: stage.isManual,
      listeningHours: Number((balance.listeningMin / 60).toFixed(1)),
      readingHours: Number((balance.readingMin / 60).toFixed(1)),
      studyHours: Number((balance.studyMin / 60).toFixed(1)),
      listeningPct: balance.listeningPct,
      readingPct: balance.readingPct,
      studyPct: balance.studyPct,
      inputListeningPct: balance.inputListeningPct,
      inputReadingPct: balance.inputReadingPct,
      ratioLabel: balance.ratioLabel,
    },
    topMedia: recentMedia,
    recentLogs: logs.slice(0, 8).map((l) => ({
      id: l.id,
      title: l.title,
      category: l.category,
      duration_minutes: l.duration_minutes,
      cards_mined: l.cards_mined,
      logged_date: l.logged_date,
      notes: extractSafeMediaSourceFromNotes(l.notes),
    })),
    unlockedBadges: achievements,
  };
}

export function encodeProfileSnapshotToToken(
  snapshot: PublicProfileSnapshot
): string {
  try {
    const shareableAvatar =
      snapshot.profile.avatar_url &&
      snapshot.profile.avatar_url.startsWith('data:image/') &&
      !snapshot.profile.avatar_url.startsWith('data:image/svg+xml') &&
      snapshot.profile.avatar_url.length > 1800
        ? null
        : snapshot.profile.avatar_url;

    const shareableBanner =
      snapshot.profile.banner_url &&
      snapshot.profile.banner_url.startsWith('data:image/') &&
      !snapshot.profile.banner_url.startsWith('data:image/svg+xml') &&
      snapshot.profile.banner_url.length > 1800
        ? null
        : snapshot.profile.banner_url;

    const compactSnapshot: PublicProfileSnapshot = {
      ...snapshot,
      profile: {
        ...snapshot.profile,
        avatar_url: shareableAvatar,
        banner_url: shareableBanner,
      },
    };

    const jsonStr = JSON.stringify(compactSnapshot);
    const utf8Bytes = encodeURIComponent(jsonStr).replace(
      /%([0-9A-F]{2})/g,
      (_, p1: string) => String.fromCharCode(parseInt(p1, 16))
    );
    return btoa(utf8Bytes)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  } catch {
    return '';
  }
}

export function decodeProfileSnapshotFromToken(
  token: string
): PublicProfileSnapshot | null {
  if (!token || token.length > 24000) return null;
  try {
    const base64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      '='
    );
    const bin = atob(padded);
    const jsonStr = decodeURIComponent(
      bin
        .split('')
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join('')
    );
    const parsed = JSON.parse(jsonStr) as PublicProfileSnapshot;
    if (
      parsed &&
      parsed.v === 1 &&
      parsed.profile &&
      parsed.stats &&
      typeof parsed.profile.full_name === 'string'
    ) {
      return {
        ...parsed,
        profile: {
          ...parsed.profile,
          full_name: parsed.profile.full_name.slice(0, 80),
          username: sanitizeUsername(
            String(parsed.profile.username || ''),
            parsed.profile.full_name
          ),
          bio: String(parsed.profile.bio || '').slice(0, 500),
          favorite_media: String(parsed.profile.favorite_media || '').slice(
            0,
            2000
          ),
          location: String(parsed.profile.location || '').slice(0, 80),
          discord_handle: String(parsed.profile.discord_handle || '').slice(
            0,
            64
          ),
          social_links: sanitizeSocialLinks(parsed.profile.social_links),
          avatar_url: sanitizeSafeImageUrl(parsed.profile.avatar_url),
          avatar_frame: normalizeAvatarFrame(parsed.profile.avatar_frame),
          banner_url: sanitizeBannerValue(parsed.profile.banner_url),
        },
        topMedia: Array.isArray(parsed.topMedia)
          ? parsed.topMedia.slice(0, 10)
          : [],
        recentLogs: Array.isArray(parsed.recentLogs)
          ? parsed.recentLogs.slice(0, 8).map((l) => ({
              ...l,
              notes: null,
            }))
          : [],
        unlockedBadges: Array.isArray(parsed.unlockedBadges)
          ? parsed.unlockedBadges.slice(0, 12)
          : [],
      };
    }
    return null;
  } catch {
    return null;
  }
}

export interface RpcRecentLogRow {
  id: string;
  title: string;
  category: ImmersionCategory;
  duration_minutes: number;
  cards_mined: number;
  logged_date: string;
  notes?: string | null;
}

export interface RpcPublicProfileShowcase {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  avatar_frame?: string | null;
  banner_url?: string | null;
  bio: string | null;
  jlpt_level?: string | null;
  jlpt_target: string | null;
  favorite_media: string | null;
  banner_theme: string | null;
  target_language: string | null;
  daily_goal_minutes: number | null;
  created_at: string | null;
  total_minutes: number | null;
  total_cards: number | null;
  total_sessions: number | null;
  listening_minutes?: number | null;
  reading_minutes?: number | null;
  study_minutes?: number | null;
  active_dates?: string[] | null;
  top_media: Array<{
    title: string;
    category: ImmersionCategory;
    totalMinutes: number;
    sessions: number;
    totalCards: number;
  }> | null;
  recent_logs?: RpcRecentLogRow[] | null;
}

export interface RpcCommunityFeedRow {
  id: string;
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  title: string;
  category: string;
  duration_minutes: number;
  cards_mined: number;
  logged_date: string;
  created_at: string;
  source_url?: string | null;
}

function toPrimaryMediaCategory(
  raw: string | undefined | null
): PrimaryMediaCategory {
  if (raw && PRIMARY_CATEGORIES.includes(raw as PrimaryMediaCategory)) {
    return raw as PrimaryMediaCategory;
  }
  if (raw === 'listening') return 'audio';
  if (raw === 'reading') return 'book';
  return 'anime';
}

function formatRelativeTimeId(isoOrDate: string): string {
  const ts = Date.parse(isoOrDate);
  if (!Number.isFinite(ts)) return isoOrDate.slice(0, 10);
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays} hari lalu`;
  return isoOrDate.slice(0, 10);
}

function buildBadgesFromSummary(params: {
  totalHours: number;
  totalCards: number;
  totalSessions: number;
  longestStreak: number;
  listeningHours: number;
  readingHours: number;
  maxSessionMinutes: number;
}): PublicProfileSnapshot['unlockedBadges'] {
  const candidates: Array<{
    id: string;
    title: string;
    description: string;
    rarity: string;
    unlocked: boolean;
  }> = [
    {
      id: 'first-log',
      title: 'Langkah Pertama',
      description: 'Catat sesi immersion pertamamu.',
      rarity: 'common',
      unlocked: params.totalSessions >= 1,
    },
    {
      id: 'ten-logs',
      title: 'Kebiasaan Baru',
      description: 'Selesaikan 10 sesi immersion tercatat.',
      rarity: 'common',
      unlocked: params.totalSessions >= 10,
    },
    {
      id: 'streak-3',
      title: 'Pemanasan 3 Hari',
      description: 'Pertahankan streak 3 hari berturut-turut.',
      rarity: 'common',
      unlocked: params.longestStreak >= 3,
    },
    {
      id: 'hours-10',
      title: 'Sepuluh Jam Pertama',
      description: 'Kumpulkan total 10 jam immersion.',
      rarity: 'common',
      unlocked: params.totalHours >= 10,
    },
    {
      id: 'streak-7',
      title: 'Minggu Konsisten',
      description: 'Capai streak 7 hari berturut-turut.',
      rarity: 'uncommon',
      unlocked: params.longestStreak >= 7,
    },
    {
      id: 'cards-100',
      title: 'Penambang Kosakata',
      description: 'Tambang 100 kartu / kosakata baru.',
      rarity: 'uncommon',
      unlocked: params.totalCards >= 100,
    },
    {
      id: 'hours-25',
      title: 'Quarter Century',
      description: 'Kumpulkan total 25 jam immersion.',
      rarity: 'uncommon',
      unlocked: params.totalHours >= 25,
    },
    {
      id: 'marathon-90',
      title: 'Sesi Fokus 90 Menit',
      description: 'Catat satu sesi berdurasi minimal 90 menit.',
      rarity: 'uncommon',
      unlocked: params.maxSessionMinutes >= 90,
    },
    {
      id: 'listening-25',
      title: 'Telinga Tajam',
      description: 'Capai 25 jam listening immersion.',
      rarity: 'rare',
      unlocked: params.listeningHours >= 25,
    },
    {
      id: 'reading-25',
      title: 'Kutu Buku',
      description: 'Capai 25 jam reading immersion.',
      rarity: 'rare',
      unlocked: params.readingHours >= 25,
    },
    {
      id: 'streak-14',
      title: 'Dua Minggu Tanpa Putus',
      description: 'Capai streak 14 hari berturut-turut.',
      rarity: 'rare',
      unlocked: params.longestStreak >= 14,
    },
    {
      id: 'hours-100',
      title: 'Centurion Input',
      description: 'Tembus milestone 100 jam total immersion.',
      rarity: 'epic',
      unlocked: params.totalHours >= 100,
    },
    {
      id: 'cards-500',
      title: 'Kolektor 500 Kartu',
      description: 'Tambang total 500 kosakata baru.',
      rarity: 'epic',
      unlocked: params.totalCards >= 500,
    },
    {
      id: 'streak-30',
      title: 'Ritual 30 Hari',
      description: 'Bangun streak 30 hari penuh tanpa bolong.',
      rarity: 'epic',
      unlocked: params.longestStreak >= 30,
    },
    {
      id: 'hours-500',
      title: 'Master Immersion 500J',
      description: 'Capai 500 jam akumulasi immersion.',
      rarity: 'legendary',
      unlocked: params.totalHours >= 500,
    },
  ];
  return candidates
    .filter((b) => b.unlocked)
    .slice(-8)
    .map(({ id, title, description, rarity }) => ({
      id,
      title,
      description,
      rarity,
    }));
}

export function buildPublicShowcaseFromRpc(
  row: RpcPublicProfileShowcase
): PublicProfileSnapshot {
  const totalMinutes = Math.max(0, Number(row.total_minutes) || 0);
  const totalHours = Number((totalMinutes / 60).toFixed(1));
  const totalCards = Math.max(0, Number(row.total_cards) || 0);
  const totalSessions = Math.max(0, Number(row.total_sessions) || 0);
  const jlptLevel = normalizeJlptLevelSetting(row.jlpt_level);
  const stage = getImmersionStage(totalHours, jlptLevel);
  const fullName = row.full_name?.trim() || 'Pelajar Immersion';
  const username = sanitizeUsername(row.username || '', fullName);

  const activeDates = Array.isArray(row.active_dates)
    ? row.active_dates.filter((d): d is string => typeof d === 'string' && d.length >= 10)
    : [];
  const dateStubs: ImmersionLog[] = activeDates.map((d, i) => ({
    id: `active-${i}`,
    user_id: row.id,
    title: '-',
    category: 'anime',
    duration_minutes: 1,
    cards_mined: 0,
    notes: null,
    logged_date: d.slice(0, 10),
    created_at: d,
  }));
  const streak = calculateStreak(dateStubs);
  const longestStreak = calculateLongestStreak(dateStubs);

  const recentLogs: PublicProfileSnapshot['recentLogs'] = Array.isArray(row.recent_logs)
    ? row.recent_logs.slice(0, 8).map((l, idx) => ({
        id: l.id || `${row.id}-log-${idx}`,
        title: l.title || '-',
        category: l.category || 'anime',
        duration_minutes: Math.max(0, Number(l.duration_minutes) || 0),
        cards_mined: Math.max(0, Number(l.cards_mined) || 0),
        logged_date: String(l.logged_date || '').slice(0, 10),
        notes: null,
      }))
    : [];

  const todayStr = getLocalDateString();
  const todayMinutes = recentLogs
    .filter((l) => l.logged_date === todayStr)
    .reduce((sum, l) => sum + l.duration_minutes, 0);

  const listeningMin = Math.max(0, Number(row.listening_minutes) || 0);
  const readingMin = Math.max(0, Number(row.reading_minutes) || 0);
  const studyMin = Math.max(0, Number(row.study_minutes) || 0);
  const balanceLogs: ImmersionLog[] = [];
  if (listeningMin > 0) {
    balanceLogs.push({
      id: 'bal-l',
      user_id: row.id,
      title: 'Listening',
      category: 'anime',
      duration_minutes: listeningMin,
      cards_mined: 0,
      notes: null,
      logged_date: todayStr,
      created_at: todayStr,
    });
  }
  if (readingMin > 0) {
    balanceLogs.push({
      id: 'bal-r',
      user_id: row.id,
      title: 'Reading',
      category: 'light_novel',
      duration_minutes: readingMin,
      cards_mined: 0,
      notes: null,
      logged_date: todayStr,
      created_at: todayStr,
    });
  }
  if (studyMin > 0) {
    balanceLogs.push({
      id: 'bal-s',
      user_id: row.id,
      title: 'Study',
      category: 'study',
      duration_minutes: studyMin,
      cards_mined: 0,
      notes: null,
      logged_date: todayStr,
      created_at: todayStr,
    });
  }
  const balance = getReadingListeningBalance(balanceLogs);
  const listeningHours = Number((listeningMin / 60).toFixed(1));
  const readingHours = Number((readingMin / 60).toFixed(1));
  const studyHours = Number((studyMin / 60).toFixed(1));

  const topMedia = Array.isArray(row.top_media) ? row.top_media.slice(0, 6) : [];
  const favoriteMedia =
    row.favorite_media?.trim() ||
    topMedia[0]?.title ||
    'Belum ada media tercatat';
  const favoriteCategory = toPrimaryMediaCategory(topMedia[0]?.category);

  const maxSessionMinutes = recentLogs.reduce(
    (max, l) => Math.max(max, l.duration_minutes),
    0
  );

  const parsedBioTags = extractBioMetadataTags(row.bio);

  const ext: ExtendedUserProfile = {
    id: row.id,
    full_name: fullName,
    username,
    avatar_url: sanitizeSafeImageUrl(row.avatar_url),
    avatar_frame: normalizeAvatarFrame(
      (row as unknown as { avatar_frame?: string }).avatar_frame
    ),
    banner_url:
      row.banner_url === 'none'
        ? null
        : sanitizeBannerValue(row.banner_url) || DEFAULT_PROFILE_BANNER_URL,
    banner_theme:
      PROFILE_BANNER_THEMES.find((t) => t.id === row.banner_theme)?.id ??
      'sakura-crimson',
    bio: parsedBioTags.cleanBio || 'Pelajar aktif di Philia Tracker.',
    jlpt_level: jlptLevel,
    jlpt_target:
      row.jlpt_target === 'N5' ||
      row.jlpt_target === 'N4' ||
      row.jlpt_target === 'N3' ||
      row.jlpt_target === 'N2' ||
      row.jlpt_target === 'N1'
        ? row.jlpt_target
        : 'N2',
    favorite_media: favoriteMedia,
    favorite_category: favoriteCategory,
    location: '',
    discord_handle: parsedBioTags.discordHandle,
    social_links: parsedBioTags.socialLinks,
    astra_display_name: parsedBioTags.astraDisplayName,
    astra_exam: parsedBioTags.astraExam,
    target_language: row.target_language || 'Japanese',
    daily_goal_minutes: Math.max(
      5,
      Math.min(1440, Number(row.daily_goal_minutes) || 90)
    ),
    is_public: true,
    created_at: row.created_at || new Date().toISOString(),
  };

  return {
    v: 1,
    profile: ext,
    stats: {
      totalHours,
      streak,
      longestStreak,
      totalCards,
      totalSessions,
      todayMinutes,
      stageCode: stage.code,
      stageLabel: stage.label,
      stageProgressPct: stage.progressPct,
      nextTargetHours: stage.nextTargetHours,
      stageIsManual: stage.isManual,
      listeningHours,
      readingHours,
      studyHours,
      listeningPct: balance.listeningPct,
      readingPct: balance.readingPct,
      studyPct: balance.studyPct,
      inputListeningPct: balance.inputListeningPct,
      inputReadingPct: balance.inputReadingPct,
      ratioLabel: balance.ratioLabel,
    },
    topMedia,
    recentLogs,
    unlockedBadges: buildBadgesFromSummary({
      totalHours,
      totalCards,
      totalSessions,
      longestStreak,
      listeningHours,
      readingHours,
      maxSessionMinutes,
    }),
  };
}

async function callPublicCommunityRpc<T>(
  fnName: 'get_community_leaderboard' | 'get_community_activity_feed',
  params: Record<string, unknown>
): Promise<T[]> {
  if (!isSupabaseConfigured) return [];

  const { data, error } = await supabase.rpc(fnName, params);
  if (!error && Array.isArray(data)) {
    return data as T[];
  }

  const errMsg = error?.message || '';
  const isGatewayQuotaBlock =
    /402|exceed_|payment required|restricted/i.test(errMsg);
  if (error) {
    console.error(`[Philia Community] RPC ${fnName} gagal:`, {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
  }
  if (isGatewayQuotaBlock) {
    return [];
  }

  // Fallback: retry once using clean anon key without any stale user JWT
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      console.error(
        `[Philia Community] Anon fallback ${fnName} HTTP ${res.status}:`,
        bodyText.slice(0, 240)
      );
      return [];
    }
    const json = (await res.json()) as unknown;
    return Array.isArray(json) ? (json as T[]) : [];
  } catch (fallbackErr) {
    console.error(
      `[Philia Community] Anon fallback ${fnName} error:`,
      fallbackErr
    );
    return [];
  }
}

export async function fetchCommunityLeaderboard(
  limit = 50
): Promise<CommunityLearner[]> {
  const rows = await callPublicCommunityRpc<RpcPublicProfileShowcase>(
    'get_community_leaderboard',
    { p_limit: limit }
  );
  if (rows.length === 0) return [];

  return rows.map((row) => {
    const snapshot = buildPublicShowcaseFromRpc(row);
    const totalMinutes = Math.max(0, Number(row.total_minutes) || 0);
    return {
      id: snapshot.profile.id,
      name: snapshot.profile.full_name,
      username: snapshot.profile.username,
      avatarUrl: snapshot.profile.avatar_url,
      bannerUrl: snapshot.profile.banner_url,
      bannerTheme: snapshot.profile.banner_theme,
      bio: snapshot.profile.bio,
      discordHandle: snapshot.profile.discord_handle || null,
      astraDisplayName: snapshot.profile.astra_display_name || null,
      astraExam: snapshot.profile.astra_exam ?? null,
      jlptLevel: snapshot.profile.jlpt_level,
      jlptTarget: snapshot.profile.jlpt_target,
      targetLanguage: snapshot.profile.target_language,
      rankTitle: snapshot.stats.stageLabel,
      stageCode: snapshot.stats.stageCode,
      streak: snapshot.stats.streak,
      longestStreak: snapshot.stats.longestStreak,
      totalHours: snapshot.stats.totalHours,
      totalMinutes,
      totalSessions: snapshot.stats.totalSessions,
      totalCards: snapshot.stats.totalCards,
      favoriteMedia:
        snapshot.topMedia[0]?.title ||
        row.favorite_media?.trim() ||
        'Belum ada media',
      snapshot,
    };
  });
}

export interface ReadingLeaderboardEntry {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  readingMinutes: number;
  readingChars: number;
  readingSessions: number;
  readingDays: number;
}

export interface AnkiLeaderboardEntry {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  ankiCards: number;
  ankiMinutes: number;
  ankiSessions: number;
  ankiDays: number;
}

export async function fetchAnkiLeaderboard(
  limit = 50
): Promise<AnkiLeaderboardEntry[]> {
  const { data, error } = await supabase.rpc('get_anki_leaderboard', {
    p_limit: limit,
  });
  if (error || !Array.isArray(data)) return [];
  return (data as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id ?? ''),
    full_name: (row.full_name as string | null) ?? null,
    username: (row.username as string | null) ?? null,
    avatar_url: (row.avatar_url as string | null) ?? null,
    ankiCards: Number(row.anki_cards) || 0,
    ankiMinutes: Number(row.anki_minutes) || 0,
    ankiSessions: Number(row.anki_sessions) || 0,
    ankiDays: Number(row.anki_days) || 0,
  }));
}

export async function fetchReadingLeaderboard(
  limit = 50
): Promise<ReadingLeaderboardEntry[]> {
  const { data, error } = await supabase.rpc('get_reading_leaderboard', {
    p_limit: limit,
  });
  if (error || !Array.isArray(data)) {
    return [];
  }
  return (data as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id ?? ''),
    full_name: (row.full_name as string | null) ?? null,
    username: (row.username as string | null) ?? null,
    avatar_url: (row.avatar_url as string | null) ?? null,
    readingMinutes: Number(row.reading_minutes) || 0,
    readingChars: Number(row.reading_chars) || 0,
    readingSessions: Number(row.reading_sessions) || 0,
    readingDays: Number(row.reading_days) || 0,
  }));
}

export async function fetchCommunityActivityFeed(
  limit = 12
): Promise<CommunityFeedItem[]> {
  const rows = await callPublicCommunityRpc<RpcCommunityFeedRow>(
    'get_community_activity_feed',
    { p_limit: Math.min(100, Math.max(limit * 6, 60)) }
  );
  if (rows.length === 0) return [];

  const NON_MEDIA_FILE_RE =
    /\.(pdf|apk|exe|msi|zip|rar|7z|tar|gz|doc|docx|xls|xlsx|ppt|pptx|iso|dmg|bin|csv)\s*$/i;
  // Tolak tab/aplikasi non-immersion (meski mengandung username Jepang/Inggris).
  const NOISE_APP_RE =
    /^(?:\(\d+\)\s*)?discord\b|\bdiscord\s*\||\bphilia\s*space\b|\b(whatsapp|telegram|messenger|slack|microsoft teams|google meet|zoom meeting|philia tracker|supabase|github|localhost|new tab|tab baru|file explorer|visual studio code|chatgpt|gemini|claude)\b|^(untitled|video|audio|youtube|home|beranda|search|pencarian)$/i;
  // Harus mengandung aksara Jepang atau kata/penanda bahasa Inggris.
  const JA_SCRIPT_RE =
    /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF\u3400-\u4DBF]/;
  // Tolak judul berbahasa Indonesia / slang yang bukan target immersion JP/EN.
  const ID_NOISE_RE =
    /\b(yang|dan|untuk|dengan|tidak|nggak|bukan|kamu|aku|saya|gue|gua|kita|kami|mereka|sudah|udah|belum|banget|bikin|cara|belajar|bahasa|jepang|indonesia|sub\s*indo|pelari|kalcer|lagu|berita|cerita|kisah|resep|masak|wisata|hiburan|komedi|ngobrol|bareng|kenapa|gimana|bagaimana|kalau|kalo|tapi|terus|malah|memang|terbaru|hari\s+ini|kemarin|selamat|terima\s+kasih|video\s+lucu|lucu\s+banget|podcast\s+indonesia)\b/i;
  const EN_SIGNAL_RE =
    /\b(the|and|with|for|from|you|your|this|that|what|why|how|when|where|who|about|into|over|after|before|never|always|every|more|most|some|make|made|life|world|love|time|people|story|chapter|episode|ep|vol|season|part|official|music|podcast|news|interview|explained|lesson|course|listen|listening|speak|speaking|learn|learning|japanese|english|anime|manga|novel|movie|film|documentary|vlog|daily|study|grammar|review|guide|tutorial|in|of|to|on|at|is|are|was|were|be|my|our|we|they|it|its|can|will|just|like|good|best|new|all|no|not|out|up|down|one|two|first|last|real|true|night|day|home|school|work|city|japan|tokyo|kyoto|osaka)\b/i;

  const MEDIA_CATEGORIES = new Set([
    'anime',
    'manga',
    'light_novel',
    'visual_novel',
    'video',
    'movie',
    'audio',
    'book',
  ]);

  const isRealImmersionItem = (title: string, category: string) => {
    const clean = (title || '').trim();
    if (!clean) return false;
    if (NON_MEDIA_FILE_RE.test(clean)) return false;
    if (/\bpdf\b/i.test(clean)) return false;
    if (NOISE_APP_RE.test(clean)) return false;
    // Judul yang ada di katalog Philia = media immersion asli.
    if (findLocalCatalogCategory(clean)) return true;
    if (!MEDIA_CATEGORIES.has(category)) return false;
    // Lolos jika mengandung aksara Jepang.
    if (JA_SCRIPT_RE.test(clean)) return true;
    // Tolak jika jelas judul Indonesia.
    if (ID_NOISE_RE.test(clean)) return false;
    // Lolos jika terdeteksi bahasa Inggris.
    return EN_SIGNAL_RE.test(clean);
  };

  return rows
    .filter((row) => {
      const cat = toPrimaryMediaCategory(row.category);
      const displayTitle = toRomajiTitle(row.title);
      return (
        isRealImmersionItem(row.title, cat) ||
        isRealImmersionItem(displayTitle, cat)
      );
    })
    .map((row) => {
      const cat = toPrimaryMediaCategory(row.category);
      const meta = getCategoryMeta(cat);
      const userName =
        row.full_name?.trim() || row.username?.trim() || 'Pelajar Immersion';
      const baseVerb =
        meta.track === 'reading'
          ? 'membaca'
          : meta.track === 'study'
            ? 'belajar'
            : 'menyimak';
      const cardsSuffix =
        row.cards_mined > 0 ? ` & mining +${row.cards_mined} kartu` : '';

      return {
        id: row.id,
        userId: row.user_id,
        userName,
        username: sanitizeUsername(row.username || '', userName),
        avatarUrl: sanitizeSafeImageUrl(row.avatar_url),
        action: `${baseVerb}${cardsSuffix}`,
        title: toRomajiTitle(row.title),
        category: cat,
        minutes: Math.max(0, Number(row.duration_minutes) || 0),
        cardsMined: Math.max(0, Number(row.cards_mined) || 0),
        sourceUrl: row.source_url || undefined,
        timeAgo: formatRelativeTimeId(row.created_at || row.logged_date),
      };
    })
    .slice(0, limit);
}

export function getPublicProfileShareUrl(
  snapshot: PublicProfileSnapshot
): string {
  // Link publik harus bersih & pendek: cukup /u/<username>.
  // Snapshot dibaca langsung dari database, bukan dari token di URL.
  const handle = encodeURIComponent(
    snapshot.profile.username || snapshot.profile.id
  );
  return `${window.location.origin}${import.meta.env.BASE_URL}u/${handle}`;
}

export function buildCommunityMemberSnapshot(
  _memberIdOrName: string
): PublicProfileSnapshot | null {
  return null;
}


export interface BannerMediaInfo {
  kind: 'none' | 'image' | 'video' | 'youtube';
  url: string;
  embedUrl?: string;
}

/** Deteksi jenis banner: gambar biasa, video langsung, atau YouTube. */
export function parseBannerMedia(raw?: string | null): BannerMediaInfo {
  const url = (raw || '').trim();
  if (!url || url === 'none') return { kind: 'none', url: '' };

  const yt =
    url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/|v\/))([\w-]{6,})/i);
  if (yt) {
    const id = yt[1];
    return {
      kind: 'youtube',
      url,
      embedUrl: `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&controls=0&modestbranding=1&rel=0`,
    };
  }

  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d{6,})/i);
  if (vimeo) {
    return {
      kind: 'youtube',
      url,
      embedUrl: `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1&muted=1&loop=1&background=1`,
    };
  }

  if (/\.(mp4|webm|ogg|ogv|m4v|mov)([?#].*)?$/i.test(url)) {
    return { kind: 'video', url };
  }

  return { kind: 'image', url };
}

/** Pecah banner multi-slide menjadi daftar media (gambar/video/YouTube). */
export function parseBannerMediaList(raw?: string | null): BannerMediaInfo[] {
  return splitBannerUrls(raw).map((url) => parseBannerMedia(url));
}
