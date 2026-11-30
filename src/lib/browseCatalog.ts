export type BrowseKind = 'manga' | 'anime' | 'novel' | 'mixed';

export interface SourceRepo {
  id: string;
  name: string;
  url: string;
  kind: BrowseKind;
  builtin: boolean;
  note?: string;
}

export interface RepoSourceEntry {
  name: string;
  lang: string;
  id: string;
  baseUrl?: string;
}

export interface RepoExtension {
  name: string;
  pkg: string;
  apk: string;
  lang: string;
  version: string;
  code?: number;
  nsfw?: number;
  icon?: string;
  sources?: RepoSourceEntry[];
}

const REPO_STORAGE_KEY = 'immersiontrack_browse_repos_v1';

/** Repo bawaan. Semua bisa dihapus, dan bisa dipulihkan lagi. */
export const DEFAULT_SOURCE_REPOS: SourceRepo[] = [
  {
    id: 'yuzono-anime',
    name: 'Yūzōnō (Anime)',
    url: 'https://raw.githubusercontent.com/yuzono/anime-repo/repo/index.min.json',
    kind: 'anime',
    builtin: true,
    note: 'Repo yang sama seperti di Fushi — 248+ extension anime.',
  },
  {
    id: 'aniyomi-anime',
    name: 'Aniyomi Official (Anime)',
    url: 'https://raw.githubusercontent.com/aniyomiorg/aniyomi-extensions/repo/index.min.json',
    kind: 'anime',
    builtin: true,
    note: 'Repo resmi Aniyomi untuk extension video/anime.',
  },
  {
    id: 'keiyoushi-manga',
    name: 'Keiyoushi (Manga & Novel)',
    url: 'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.json',
    kind: 'manga',
    builtin: true,
    note: 'Repo Tachiyomi/Keiyoushi terbesar — termasuk source novel seperti ReadNovelFull (butuh host Suwayomi).',
  },
];

export function loadSourceRepos(): SourceRepo[] {
  try {
    const raw = localStorage.getItem(REPO_STORAGE_KEY);
    if (!raw) return [...DEFAULT_SOURCE_REPOS];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...DEFAULT_SOURCE_REPOS];
    return parsed
      .filter((r): r is SourceRepo => Boolean(r) && typeof (r as SourceRepo).url === 'string')
      .map((r) => ({
        id: r.id || `custom-${Math.random().toString(36).slice(2, 9)}`,
        name: r.name || 'Repo tanpa nama',
        url: r.url,
        kind: (['manga', 'anime', 'novel', 'mixed'] as const).includes(r.kind)
          ? r.kind
          : 'mixed',
        builtin: Boolean(r.builtin),
        note: r.note,
      }));
  } catch {
    return [...DEFAULT_SOURCE_REPOS];
  }
}

export function saveSourceRepos(repos: SourceRepo[]): void {
  try {
    localStorage.setItem(REPO_STORAGE_KEY, JSON.stringify(repos));
  } catch {
    // ignore storage errors
  }
}

export function resetSourceRepos(): SourceRepo[] {
  try {
    localStorage.removeItem(REPO_STORAGE_KEY);
  } catch {
    // ignore
  }
  return [...DEFAULT_SOURCE_REPOS];
}

/** Normalisasi URL repo: dukung link GitHub biasa, raw, atau .pb. */
export function normalizeRepoUrl(raw: string): string {
  const url = raw.trim();
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'github.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 4 && parts[2] === 'raw') {
        return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${parts.slice(3).join('/')}`;
      }
      if (parts.length >= 4 && parts[2] === 'blob') {
        return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${parts.slice(3).join('/')}`;
      }
      if (parts.length >= 4 && parts[2] === 'tree') {
        return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${parts[3]}/index.min.json`;
      }
      if (parts.length >= 2) {
        return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/main/index.min.json`;
      }
    }
    return url;
  } catch {
    return url;
  }
}

/** Validasi keamanan URL repo: wajib https, tolak jaringan privat/localhost. */
export function isSafeRepoUrl(raw: string): { ok: boolean; reason?: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: 'URL tidak valid.' };
  }
  if (url.protocol !== 'https:') {
    return { ok: false, reason: 'Repo harus memakai https://' };
  }
  const host = url.hostname.toLowerCase();
  const isPrivate =
    host === 'localhost' ||
    host.endsWith('.local') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (isPrivate) {
    return {
      ok: false,
      reason: 'URL mengarah ke jaringan privat/localhost — tidak diizinkan.',
    };
  }
  return { ok: true };
}

export interface LoadedRepo {
  loadedAt: number;
  extensions: RepoExtension[];
}

export async function fetchRepoExtensions(url: string): Promise<RepoExtension[]> {
  if (/\.pb(\?|$)/i.test(url)) {
    throw new Error(
      'Repo ini memakai format protobuf (index.pb) yang hanya bisa dibaca host extension (Fushi/Aniyomi/Suwayomi). Tambahkan versi index.min.json-nya kalau ada.'
    );
  }
  const res = await fetch(normalizeRepoUrl(url), { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Repo tidak bisa dimuat (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as unknown;
  const list = Array.isArray(data) ? data : [];
  return list
    .map((item) => item as RepoExtension)
    .filter((item) => item && typeof item.name === 'string');
}

/* ------------------------------ MangaDex ------------------------------ */

const MDX_BASE = 'https://api.mangadex.org';

export interface MangaResult {
  id: string;
  title: string;
  description: string;
  coverUrl: string | null;
  year: number | null;
  status: string;
  originalLanguage: string;
  tags: string[];
}

interface MdxManga {
  id: string;
  attributes: {
    title: Record<string, string>;
    altTitles?: Array<Record<string, string>>;
    description?: Record<string, string>;
    year?: number | null;
    status?: string;
    originalLanguage?: string;
    tags?: Array<{ attributes?: { name?: Record<string, string> } }>;
  };
  relationships?: Array<{
    type: string;
    attributes?: { fileName?: string };
  }>;
}

function pickLocalized(map?: Record<string, string> | null): string {
  if (!map) return '';
  return map.id || map.en || map['ja-ro'] || Object.values(map)[0] || '';
}

function mapManga(item: MdxManga): MangaResult {
  const coverRel = item.relationships?.find((r) => r.type === 'cover_art');
  const fileName = coverRel?.attributes?.fileName;
  return {
    id: item.id,
    title:
      pickLocalized(item.attributes.title) ||
      pickLocalized(item.attributes.altTitles?.[0]) ||
      'Tanpa judul',
    description: pickLocalized(item.attributes.description),
    coverUrl: fileName
      ? `https://uploads.mangadex.org/covers/${item.id}/${fileName}.256.jpg`
      : null,
    year: item.attributes.year ?? null,
    status: item.attributes.status ?? '',
    originalLanguage: item.attributes.originalLanguage ?? '',
    tags: (item.attributes.tags ?? [])
      .map((t) => pickLocalized(t.attributes?.name))
      .filter(Boolean)
      .slice(0, 4),
  };
}

export async function searchMangaDex(
  query: string,
  limit = 18,
  offset = 0
): Promise<MangaResult[]> {
  const params = new URLSearchParams();
  if (query.trim()) params.set('title', query.trim());
  params.set('limit', String(limit));
  params.set('offset', String(offset));
  params.append('includes[]', 'cover_art');
  params.append('contentRating[]', 'safe');
  params.append('contentRating[]', 'suggestive');
  params.set('order[relevance]', 'desc');
  params.set('hasAvailableChapters', 'true');

  const res = await fetch(`${MDX_BASE}/manga?${params.toString()}`);
  if (!res.ok) throw new Error(`MangaDex error HTTP ${res.status}`);
  const json = (await res.json()) as { data?: MdxManga[] };
  return (json.data ?? []).map(mapManga);
}

export async function fetchMangaDexPopular(limit = 18): Promise<MangaResult[]> {
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  params.append('includes[]', 'cover_art');
  params.append('contentRating[]', 'safe');
  params.append('contentRating[]', 'suggestive');
  params.set('order[followedCount]', 'desc');
  params.set('hasAvailableChapters', 'true');

  const res = await fetch(`${MDX_BASE}/manga?${params.toString()}`);
  if (!res.ok) throw new Error(`MangaDex error HTTP ${res.status}`);
  const json = (await res.json()) as { data?: MdxManga[] };
  return (json.data ?? []).map(mapManga);
}

export interface MangaChapter {
  id: string;
  chapter: string;
  title: string;
  lang: string;
  pages: number;
  group: string;
  publishAt: string;
}

export async function fetchMangaDexChapters(
  mangaId: string,
  lang = 'id'
): Promise<MangaChapter[]> {
  const params = new URLSearchParams();
  params.set('limit', '200');
  params.append('translatedLanguage[]', lang);
  if (lang !== 'en') params.append('translatedLanguage[]', 'en');
  params.append('contentRating[]', 'safe');
  params.append('contentRating[]', 'suggestive');
  params.set('order[chapter]', 'asc');
  params.append('includes[]', 'scanlation_group');

  const res = await fetch(`${MDX_BASE}/manga/${mangaId}/feed?${params.toString()}`);
  if (!res.ok) throw new Error(`MangaDex error HTTP ${res.status}`);
  const json = (await res.json()) as {
    data?: Array<{
      id: string;
      attributes: {
        chapter?: string | null;
        title?: string | null;
        translatedLanguage?: string;
        pages?: number;
        publishAt?: string;
      };
      relationships?: Array<{ type: string; attributes?: { name?: string } }>;
    }>;
  };

  return (json.data ?? []).map((c) => ({
    id: c.id,
    chapter: c.attributes.chapter ?? '-',
    title: c.attributes.title ?? '',
    lang: c.attributes.translatedLanguage ?? lang,
    pages: c.attributes.pages ?? 0,
    group:
      c.relationships?.find((r) => r.type === 'scanlation_group')?.attributes
        ?.name ?? 'Unknown group',
    publishAt: c.attributes.publishAt?.slice(0, 10) ?? '',
  }));
}

export async function fetchMangaDexPages(
  chapterId: string
): Promise<{ pages: string[]; hash: string }> {
  const res = await fetch(`${MDX_BASE}/at-home/server/${chapterId}`);
  if (!res.ok) throw new Error(`MangaDex error HTTP ${res.status}`);
  const json = (await res.json()) as {
    baseUrl: string;
    chapter: { hash: string; data: string[] };
  };
  return {
    hash: json.chapter.hash,
    pages: json.chapter.data.map(
      (file) => `${json.baseUrl}/data/${json.chapter.hash}/${file}`
    ),
  };
}

/* ------------------------------- Jikan -------------------------------- */

export interface AnimeResult {
  id: number;
  title: string;
  titleEnglish: string;
  synopsis: string;
  imageUrl: string;
  score: number | null;
  episodes: number | null;
  year: number | null;
  type: string;
  youtubeId: string | null;
  url: string;
}

interface JikanAnime {
  mal_id: number;
  title: string;
  title_english?: string | null;
  synopsis?: string | null;
  images?: { jpg?: { large_image_url?: string; image_url?: string } };
  score?: number | null;
  episodes?: number | null;
  year?: number | null;
  type?: string;
  url?: string;
  trailer?: { youtube_id?: string | null };
}

export async function searchJikanAnime(
  query: string,
  limit = 18
): Promise<AnimeResult[]> {
  const params = new URLSearchParams();
  params.set('q', query.trim() || 'japanese');
  params.set('limit', String(limit));
  params.set('sfw', 'true');
  params.set('order_by', 'members');

  const res = await fetch(`https://api.jikan.moe/v4/anime?${params.toString()}`);
  if (!res.ok) throw new Error(`Jikan error HTTP ${res.status}`);
  const json = (await res.json()) as { data?: JikanAnime[] };
  return (json.data ?? []).map((a) => ({
    id: a.mal_id,
    title: a.title,
    titleEnglish: a.title_english ?? '',
    synopsis: a.synopsis ?? '',
    imageUrl:
      a.images?.jpg?.large_image_url ?? a.images?.jpg?.image_url ?? '',
    score: a.score ?? null,
    episodes: a.episodes ?? null,
    year: a.year ?? null,
    type: a.type ?? 'TV',
    youtubeId: a.trailer?.youtube_id ?? null,
    url: a.url ?? `https://myanimelist.net/anime/${a.mal_id}`,
  }));
}

/* ------------------------------ Helpers ------------------------------- */

export function formatRepoAge(ts: number): string {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return `${Math.round(hours / 24)} hari lalu`;
}


/* ------------------------------ AniList ------------------------------- */

interface AniListMedia {
  id: number;
  title?: { romaji?: string; english?: string };
  coverImage?: { large?: string; extraLarge?: string };
  averageScore?: number | null;
  episodes?: number | null;
  seasonYear?: number | null;
  format?: string;
  siteUrl?: string;
  trailer?: { id?: string | null; site?: string | null };
}

export async function searchAniListAnime(
  query: string,
  limit = 18
): Promise<AnimeResult[]> {
  const gql = `query ($q: String, $n: Int) {
    Page(perPage: $n) {
      media(search: $q, type: ANIME, isAdult: false) {
        id
        title { romaji english }
        coverImage { large extraLarge }
        averageScore episodes seasonYear format siteUrl
        trailer { id site }
      }
    }
  }`;

  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: gql, variables: { q: query.trim() || 'anime', n: limit } }),
  });
  if (!res.ok) throw new Error(`AniList error HTTP ${res.status}`);
  const json = (await res.json()) as { data?: { Page?: { media?: AniListMedia[] } } };
  const list = json.data?.Page?.media ?? [];
  return list.map((m) => ({
    id: m.id,
    title: m.title?.romaji || m.title?.english || 'Untitled',
    titleEnglish: m.title?.english ?? '',
    synopsis: '',
    imageUrl: m.coverImage?.extraLarge || m.coverImage?.large || '',
    score: m.averageScore ?? null,
    episodes: m.episodes ?? null,
    year: m.seasonYear ?? null,
    type: m.format ?? 'TV',
    youtubeId: m.trailer?.site === 'youtube' ? m.trailer.id ?? null : null,
    url: m.siteUrl ?? `https://anilist.co/anime/${m.id}`,
  }));
}
