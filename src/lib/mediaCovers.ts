import { useEffect, useState } from 'react';
import {
  CATALOG_TOTAL,
  getCatalogSync,
  isCatalogLoaded,
  loadCatalog,
  subscribeCatalogLoaded,
} from './catalogLoader';
import { listStoredNovelBooks } from './epubReaderStore';
import { LIBRARY_DATA_CHANGED_EVENT } from './mediaCinematicDetails';
import {
  CURATED_VIDEOS_BY_LANG,
  loadWatchHistory,
  searchYouTubeViaCompanion,
} from './youtubeTranscript';
import { type ImmersionCategory } from '../types';
import {
  detectMediaLogo,
  extractSourceUrlFromNotes,
  extractThumbUrlFromNotes,
  looksLikeLiveTvTitle,
  looksLikeMusicTrackTitle,
} from './mediaLogos';

export { CATALOG_TOTAL };

const COVERS_CACHE_KEY = 'immersiontrack_covers_v6';
const LOCAL_VIDEO_THUMBS_KEY = 'philia_local_video_thumbs_v1';
const LOCAL_VIDEO_THUMBS_EVENT = 'philia:local-thumb-updated';
const MAX_LOCAL_VIDEO_THUMBS = 30;
const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const SPOTIFY_OEMBED_ENDPOINT = 'https://open.spotify.com/oembed';
const ITUNES_SEARCH_ENDPOINT = 'https://itunes.apple.com/search';

const GENERIC_PLATFORM_TITLE_RE =
  /^(?:spotify|spotify\s*[-–—:]\s*web player.*|youtube|youtube music|apple music|soundcloud|brave|chrome|google chrome|microsoft edge|firefox|anki|vlc|vlc media player|media information|current media information|codec details|stream and media info.*|open media|playlist|mpv|potplayer|foobar2000|musicbee|philia(?:\s+tracker|\s+reader)?|home|new tab|tab baru|アカウントにサインイン|sign in|login)$/i;
const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function extractYouTubeThumbUrl(raw?: string | null): string | null {
  const txt = String(raw || '').trim();
  if (!txt) return null;
  const urlMatch = txt.match(
    /https?:\/\/(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\/[^\s\])"']+/i
  );
  if (!urlMatch) return null;
  try {
    const parsed = new URL(urlMatch[0]);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let id = '';
    if (host === 'youtu.be') {
      id = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host.endsWith('youtube.com')) {
      id = parsed.searchParams.get('v') || '';
      if (!id) {
        const segs = parsed.pathname.split('/').filter(Boolean);
        if (
          (segs[0] === 'shorts' || segs[0] === 'live' || segs[0] === 'embed') &&
          segs[1]
        ) {
          id = segs[1];
        }
      }
    }
    if (YOUTUBE_VIDEO_ID_RE.test(id)) {
      return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    }
  } catch {
    return null;
  }
  return null;
}

function extractSpotifyMediaUrl(raw?: string | null): string | null {
  const txt = String(raw || '').trim();
  if (!txt) return null;
  const match = txt.match(
    /https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|episode|show|artist|playlist)\/[a-zA-Z0-9]+/i
  );
  return match ? match[0] : null;
}

export function isGenericPlatformOnlyTitle(title: string): boolean {
  const clean = (title || '').trim();
  if (!clean || clean.length < 2) return true;
  return GENERIC_PLATFORM_TITLE_RE.test(clean);
}

function cleanAudioSearchQuery(rawTitle: string): string {
  return rawTitle
    .replace(/^\s*(?:\(\d+\)|\[\d+\])\s*/, '')
    .replace(
      /^\s*(?:spotify|apple music|youtube(?:\s+music)?|soundcloud|tidal|deezer|amazon music)\s*[-–—:|•·]\s*/i,
      ''
    )
    .replace(/\s*[-–—|]\s*(?:spotify|apple music|youtube(?:\s+music)?|soundcloud|podcast|vlc media player|mpv).*$/i, '')
    .replace(/\s*[•·]\s*(?:spotify|apple music|youtube).*$/i, '')
    .replace(/\.(?:mp3|flac|m4a|wav|opus|ogg|aac|wma|alac)\s*$/i, '')
    .replace(/\s*\((?:official\s*(?:music\s*)?video|mv|audio|lyrics?|feat\.?[^)]*|episode\s*\d+|ep\.?\s*\d+)\)/gi, '')
    .replace(/\s*【[^】]*(?:mv|official|pv|full|歌ってみた|公式)[^】]*】/gi, '')
    .replace(/\s*[|｜].*$/, '')
    .replace(/\s*[-–—/•·・]\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function shouldTryAudioArtworkSearch(
  title: string,
  category: ImmersionCategory | string,
  source?: string
): boolean {
  if (isGenericPlatformOnlyTitle(title)) return false;
  if (looksLikeLiveTvTitle(title)) return false;
  if (looksLikeMusicTrackTitle(title, source)) return true;
  const cat = String(category || '').toLowerCase();
  const src = String(source || '').toLowerCase();
  if (
    cat === 'audio' ||
    cat === 'listening' ||
    src.includes('spotify') ||
    src.includes('apple music') ||
    src.includes('podcast') ||
    src.includes('audible') ||
    /podcast|ラジオ|teppei|sakura tips|yuyu|nihongo/i.test(title)
  ) {
    return true;
  }
  return false;
}

async function resolveSpotifyOembedThumb(
  spotifyUrl: string
): Promise<string | null> {
  const key = `sp:${spotifyUrl}`;
  const cache = readCoverCache();
  if (key in cache) return cache[key] || null;
  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const reqPromise = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `${SPOTIFY_OEMBED_ENDPOINT}?url=${encodeURIComponent(spotifyUrl)}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return null;
      const json = (await res.json()) as { thumbnail_url?: string };
      const thumb =
        typeof json?.thumbnail_url === 'string' &&
        json.thumbnail_url.startsWith('https://')
          ? json.thumbnail_url
          : '';
      const next = readCoverCache();
      next[key] = thumb;
      writeCoverCache(next);
      return thumb || null;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, reqPromise);
  return reqPromise;
}

async function resolveItunesArtwork(
  title: string,
  category: ImmersionCategory | string,
  source?: string
): Promise<string | null> {
  const query = cleanAudioSearchQuery(title);
  if (query.length < 2 || isGenericPlatformOnlyTitle(query)) return null;

  const key = `it:${query.toLowerCase()}`;
  const cache = readCoverCache();
  if (key in cache) return cache[key] || null;
  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const isPodcast = /podcast|teppei|sakura tips|radio|ラジオ|yuyu|show|episode|ep\.?\s*\d+/i.test(
    `${title} ${source || ''} ${category}`
  );
  const entity = isPodcast ? 'podcast,song,album' : 'song,album,podcast';

  const reqPromise = (async () => {
    try {
      const fetchItunes = async (country: string) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        try {
          const res = await fetch(
            `${ITUNES_SEARCH_ENDPOINT}?term=${encodeURIComponent(query)}&entity=${encodeURIComponent(entity)}&limit=5&country=${country}`,
            { signal: controller.signal }
          );
          if (!res.ok) return [];
          const json = (await res.json()) as {
            results?: Array<{
              artworkUrl100?: string;
              artworkUrl600?: string;
              trackName?: string;
              collectionName?: string;
              artistName?: string;
            }>;
          };
          return json.results ?? [];
        } finally {
          clearTimeout(timer);
        }
      };

      const strippedTitle = title
        .replace(/^\s*(?:\(\d+\)|\[\d+\])\s*/, '')
        .replace(
          /^\s*(?:spotify|apple music|youtube(?:\s+music)?|soundcloud|tidal|deezer|amazon music)\s*[-–—:|•·]\s*/i,
          ''
        )
        .trim();
      const normQ = normalizeComparableTitle(query);
      const qTokens = tokenizeTitle(query);
      const bulletSplit = strippedTitle.match(/^(.+?)\s*[•·・]\s*([^•·・]+)$/);
      const artistSplit = strippedTitle.match(/^([^–—\-/|｜]+?)\s*[-–—/|｜]\s*(.+)$/);
      const normArtistHint = bulletSplit
        ? normalizeComparableTitle(bulletSplit[2])
        : artistSplit
          ? normalizeComparableTitle(artistSplit[1])
          : '';

      const matchItems = (
        items: Array<{
          artworkUrl100?: string;
          artworkUrl600?: string;
          trackName?: string;
          collectionName?: string;
          artistName?: string;
        }>
      ) =>
        items.filter((r) => {
          const resArtist = normalizeComparableTitle(r.artistName || '');
          const resTrack = normalizeComparableTitle(r.trackName || '');
          const resCol = normalizeComparableTitle(r.collectionName || '');
          const hay = `${resArtist}${resTrack}${resCol}`;
          if (!hay || !normQ) return false;
          if (hay.includes(normQ) || (resTrack.length >= 3 && normQ.includes(resTrack))) {
            return true;
          }
          // Artist prefix/suffix match allows JP romaji song queries like
          // "Spotify - Yuzutsu • RADWIMPS" or "back number - Takaneno Hanakosan"
          // to match official JP/US artwork returned by iTunes Search.
          if (
            normArtistHint.length >= 3 &&
            resArtist.length >= 3 &&
            (resArtist === normArtistHint ||
              resArtist.includes(normArtistHint) ||
              normArtistHint.includes(resArtist))
          ) {
            return true;
          }
          if (qTokens.length >= 2) {
            const hayTokens = new Set(
              tokenizeTitle(
                `${r.artistName || ''} ${r.trackName || ''} ${r.collectionName || ''}`
              )
            );
            let hits = 0;
            for (const tok of qTokens) {
              if (hayTokens.has(tok)) hits += 1;
            }
            if (hits >= Math.ceil(qTokens.length * 0.6)) return true;
          }
          return false;
        });

      let matching = matchItems(await fetchItunes('JP'));
      if (matching.length === 0) {
        matching = matchItems(await fetchItunes('US'));
      }

      // Prefer studio release artwork over live/karaoke/instrumental versions
      matching.sort((a, b) => {
        const aLive = /\(live\b|live\s+at|karaoke|instrumental/i.test(
          `${a.trackName || ''} ${a.collectionName || ''}`
        );
        const bLive = /\(live\b|live\s+at|karaoke|instrumental/i.test(
          `${b.trackName || ''} ${b.collectionName || ''}`
        );
        if (aLive !== bLive) return aLive ? 1 : -1;
        return 0;
      });

      const best = matching[0];
      const rawArt = best?.artworkUrl600 || best?.artworkUrl100 || '';
      const hiRes = rawArt
        ? rawArt.replace(/\/100x100bb\.(jpg|png)$/i, '/600x600bb.$1')
        : '';
      const next = readCoverCache();
      next[key] = hiRes;
      writeCoverCache(next);
      return hiRes || null;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, reqPromise);
  return reqPromise;
}

const inflightRequests = new Map<string, Promise<string | null>>();

const CATALOG_COVER_BY_TITLE = new Map<string, string>();
const CATALOG_CATEGORY_BY_TITLE = new Map<string, string>();
const CATALOG_ROMAJI_BY_TITLE = new Map<string, string>();
const GENERIC_PAREN_ALIAS_RE =
  /^(?:tv|ova|ona|oad|special|movie|hd|sd|4k|raw|sub|dub|part\s*\d+|season\s*\d+|\d{4})$/i;

let catalogIndexed = false;

function ensureCatalogIndexed(): void {
  if (catalogIndexed) return;
  const raw = getCatalogSync<{
    title?: string;
    titleRomaji?: string;
    romajiTitle?: string;
    titleNative?: string;
    category?: string;
    coverImage?: string;
  }>();
  if (!raw) return;
  catalogIndexed = true;
  for (const entry of raw) {
    if (entry.title && entry.romajiTitle) {
      CATALOG_ROMAJI_BY_TITLE.set(
        entry.title.trim().toLowerCase(),
        entry.romajiTitle.trim()
      );
    }
    if (!entry.coverImage) continue;
    const names = [entry.title, entry.titleRomaji, entry.titleNative];
    names.forEach((name) => {
      const value = (name || '').trim();
      if (!value) return;
      CATALOG_COVER_BY_TITLE.set(value.toLowerCase(), entry.coverImage!);
      if (entry.category) {
        CATALOG_CATEGORY_BY_TITLE.set(value.toLowerCase(), entry.category);
      }
      // alias di dalam tanda kurung: "葬送のフリーレン (Frieren: Beyond Journey's End)"
      const paren = value.match(/[（(]([^)）]{4,80})[)）]/);
      if (paren && paren[1]) {
        const aliasKey = paren[1].trim().toLowerCase();
        if (!GENERIC_PAREN_ALIAS_RE.test(aliasKey)) {
          CATALOG_COVER_BY_TITLE.set(aliasKey, entry.coverImage!);
          if (entry.category) {
            CATALOG_CATEGORY_BY_TITLE.set(aliasKey, entry.category);
          }
        }
      }
    });
  }
}

ensureCatalogIndexed();
subscribeCatalogLoaded(ensureCatalogIndexed);

export function resolveCoverUrl(rawPath?: string): string {
  if (!rawPath) return '';
  if (
    rawPath.startsWith('https://') ||
    rawPath.startsWith('http://') ||
    rawPath.startsWith('data:')
  ) {
    return rawPath;
  }
  return `${import.meta.env.BASE_URL}${rawPath.replace(/^\/+/, '')}`;
}

const READER_COVERS_BY_KEY = new Map<string, string>();
let readerCoversLoadPromise: Promise<void> | null = null;
let readerCoversListenerBound = false;
const readerCoverSubscribers = new Set<() => void>();

function normalizeReaderCoverKey(title: string): string {
  return (title || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\.(?:mp4|mkv|webm|avi|mov|m4v|epub)$/i, '')
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

const localVideoThumbSubscribers = new Set<() => void>();
let localVideoThumbEventBound = false;

function readLocalVideoThumbs(): Array<{ k: string; url: string; ts: number }> {
  try {
    const raw = localStorage.getItem(LOCAL_VIDEO_THUMBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is { k: string; url: string; ts: number } =>
        x && typeof x.k === 'string' && typeof x.url === 'string' && typeof x.ts === 'number'
    );
  } catch {
    return [];
  }
}

export function saveLocalVideoThumbnail(title: string, dataUrl: string): void {
  if (typeof window === 'undefined' || !title || !dataUrl) return;
  if (!/^data:image\/(?:jpeg|jpg|png|webp);base64,/i.test(dataUrl)) return;
  const key = normalizeReaderCoverKey(title);
  if (!key) return;
  try {
    const list = readLocalVideoThumbs().filter((x) => x.k !== key);
    list.unshift({ k: key, url: dataUrl, ts: Date.now() });
    const trimmed = list.slice(0, MAX_LOCAL_VIDEO_THUMBS);
    localStorage.setItem(LOCAL_VIDEO_THUMBS_KEY, JSON.stringify(trimmed));
    window.dispatchEvent(new CustomEvent(LOCAL_VIDEO_THUMBS_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function findLocalVideoThumbnail(title: string): string | null {
  if (typeof window === 'undefined' || !title) return null;
  const key = normalizeReaderCoverKey(title);
  if (!key) return null;
  const list = readLocalVideoThumbs();
  const exact = list.find((x) => x.k === key);
  if (exact) return exact.url;
  return null;
}

let watchHistoryCache: { ts: number; items: Array<{ norm: string; thumb: string }> } = {
  ts: 0,
  items: [],
};

function findWatchHistoryThumbnail(title: string): string | null {
  if (typeof window === 'undefined' || !title) return null;
  const now = Date.now();
  if (now - watchHistoryCache.ts > 5000) {
    try {
      const history = loadWatchHistory();
      const items: Array<{ norm: string; thumb: string }> = [];
      for (const h of history) {
        const norm = normalizeReaderCoverKey(h.title || '');
        if (!norm) continue;
        let thumb = '';
        if (h.videoId && YOUTUBE_VIDEO_ID_RE.test(h.videoId)) {
          thumb = `https://i.ytimg.com/vi/${h.videoId}/hqdefault.jpg`;
        } else if (
          typeof h.thumbnailUrl === 'string' &&
          /^https:\/\//i.test(h.thumbnailUrl)
        ) {
          thumb = h.thumbnailUrl;
        }
        if (thumb) items.push({ norm, thumb });
      }
      watchHistoryCache = { ts: now, items };
    } catch {
      watchHistoryCache = { ts: now, items: [] };
    }
  }
  const key = normalizeReaderCoverKey(title);
  if (!key) return null;
  const exact = watchHistoryCache.items.find((x) => x.norm === key);
  if (exact) return exact.thumb;
  if (key.length >= 6) {
    const partial = watchHistoryCache.items.find(
      (x) =>
        x.norm.length >= 6 &&
        (x.norm.startsWith(key) || key.startsWith(x.norm))
    );
    if (partial) return partial.thumb;
  }
  return null;
}

let curatedYtItemsCache: Array<{ norm: string; thumb: string }> | null = null;

function findCuratedYouTubeThumbnail(title: string): string | null {
  if (!title) return null;
  if (!curatedYtItemsCache) {
    const all = [...CURATED_VIDEOS_BY_LANG.ja, ...CURATED_VIDEOS_BY_LANG.en];
    curatedYtItemsCache = all
      .filter((v) => v?.videoId && YOUTUBE_VIDEO_ID_RE.test(v.videoId) && v.title)
      .map((v) => ({
        norm: normalizeReaderCoverKey(v.title),
        thumb: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      }))
      .filter((x) => x.norm.length > 0);
  }
  const key = normalizeReaderCoverKey(title);
  if (!key) return null;
  const exact = curatedYtItemsCache.find((x) => x.norm === key);
  if (exact) return exact.thumb;
  if (key.length >= 6) {
    const partial = curatedYtItemsCache.find(
      (x) =>
        x.norm.length >= 6 &&
        (x.norm.startsWith(key) || key.startsWith(x.norm))
    );
    if (partial) return partial.thumb;
  }
  return null;
}

function cleanYouTubeLookupTitle(raw: string): string {
  return String(raw || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s*[-–—|]\s*youtube\s*$/i, '')
    .replace(/\s*(?:…|\.{2,})\s*$/u, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

async function resolveYouTubeVideoThumbnail(title: string): Promise<string | null> {
  if (isGenericPlatformOnlyTitle(title) || looksLikeLiveTvTitle(title)) return null;
  if (/\.(?:mp4|mkv|webm|avi|mov|m4v|epub)$/i.test(title.trim())) return null;

  const cleanQuery = cleanYouTubeLookupTitle(title);
  const normQuery = normalizeReaderCoverKey(cleanQuery);
  if (cleanQuery.length < 4 || normQuery.length < 4) return null;

  const cacheKey = `yt:${normQuery}`;
  const cache = readCoverCache();
  if (cacheKey in cache) return cache[cacheKey] || null;
  const existing = inflightRequests.get(cacheKey);
  if (existing) return existing;

  const isJapanese = /[\u3040-\u30ff\u4e00-\u9faf]/.test(cleanQuery);
  const reqPromise = (async () => {
    try {
      const results = await searchYouTubeViaCompanion(
        cleanQuery,
        isJapanese ? 'ja' : 'en'
      );
      const validResults = results.filter(
        (r) => r?.videoId && YOUTUBE_VIDEO_ID_RE.test(r.videoId)
      );
      if (validResults.length === 0) {
        const next = readCoverCache();
        next[cacheKey] = '';
        writeCoverCache(next);
        return null;
      }

      const queryTokens = tokenizeTitle(cleanQuery);
      let best = validResults.find((r) => {
        const normCand = normalizeReaderCoverKey(r.title || '');
        if (!normCand) return false;
        if (normCand === normQuery) return true;
        if (
          normQuery.length >= 6 &&
          normCand.length >= 6 &&
          (normCand.startsWith(normQuery) || normQuery.startsWith(normCand))
        ) {
          return true;
        }
        if (queryTokens.length >= 2) {
          const candTokens = new Set(tokenizeTitle(r.title || ''));
          let hits = 0;
          for (const tok of queryTokens) {
            if (candTokens.has(tok)) hits += 1;
          }
          if (hits >= Math.ceil(queryTokens.length * 0.5)) return true;
        }
        return false;
      });

      if (!best && (isJapanese || cleanQuery.length >= 8)) {
        best = validResults[0];
      }

      const thumbUrl = best
        ? `https://i.ytimg.com/vi/${best.videoId}/hqdefault.jpg`
        : '';
      const next = readCoverCache();
      next[cacheKey] = thumbUrl;
      writeCoverCache(next);
      return thumbUrl || null;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(cacheKey);
    }
  })();

  inflightRequests.set(cacheKey, reqPromise);
  return reqPromise;
}

function ensureLocalThumbListenerBound(): void {
  if (typeof window === 'undefined' || localVideoThumbEventBound) return;
  localVideoThumbEventBound = true;
  window.addEventListener(LOCAL_VIDEO_THUMBS_EVENT, () => {
    watchHistoryCache.ts = 0;
    localVideoThumbSubscribers.forEach((fn) => fn());
  });
}

function isValidDirectImageUrl(raw?: string | null): boolean {
  const val = String(raw || '').trim();
  if (!val) return false;
  if (/^data:image\/svg\+xml/i.test(val)) return false;
  if (/^data:image\/(?:jpeg|jpg|png|webp);base64,/i.test(val)) return true;
  return /^https?:\/\//i.test(val);
}

export function resolveMediaThumbnail(params: {
  title: string;
  category?: ImmersionCategory | string;
  source?: string | null;
  thumbnailUrl?: string | null;
  mediaUrl?: string | null;
}): string | null {
  const { title, category = '', source, thumbnailUrl, mediaUrl } = params;
  // 1. Explicit thumbnailUrl (never SVG placeholder)
  if (isValidDirectImageUrl(thumbnailUrl)) {
    return resolveCoverUrl(String(thumbnailUrl).trim());
  }
  // 2. YouTube videoId from mediaUrl / source / title
  const sourceUrl = extractSourceUrlFromNotes(source ?? undefined);
  const ytThumb =
    extractYouTubeThumbUrl(mediaUrl) ||
    extractYouTubeThumbUrl(sourceUrl) ||
    extractYouTubeThumbUrl(source) ||
    extractYouTubeThumbUrl(title);
  if (ytThumb) return ytThumb;
  // 3. Explicit embedded image URL from notes/source
  const embedded = extractThumbUrlFromNotes(source ?? undefined);
  if (embedded && isValidDirectImageUrl(embedded)) return embedded;
  // 4. Captured frame thumbnail for local .mp4/.mkv videos
  const localVideoThumb = findLocalVideoThumbnail(title);
  if (localVideoThumb) return localVideoThumb;
  // 5. Legacy YouTube logs matched against Video Immersion watch history
  const historyThumb = findWatchHistoryThumbnail(title);
  if (historyThumb) return historyThumb;
  // 5b. Curated Video Immersion catalog match
  const curatedYtThumb = findCuratedYouTubeThumbnail(title);
  if (curatedYtThumb) return curatedYtThumb;
  // 6. Local Library EPUB cover
  const isReadingCategory =
    category === 'light_novel' || category === 'book' || category === 'reading';
  if (isReadingCategory) {
    const readerCover = findLocalReaderCover(title);
    if (readerCover) return readerCover;
  }
  // 7. 3,014+ local Catalog cover
  const catalogCover = findLocalCatalogCover(title);
  if (catalogCover) return catalogCover;
  return null;
}

async function refreshReaderCoversCache(): Promise<void> {
  try {
    const books = await listStoredNovelBooks();
    READER_COVERS_BY_KEY.clear();
    for (const b of books) {
      if (!b?.title || !b.coverDataUrl) continue;
      const key = normalizeReaderCoverKey(b.title);
      if (key) READER_COVERS_BY_KEY.set(key, b.coverDataUrl);
    }
    readerCoverSubscribers.forEach((fn) => fn());
  } catch {
    // ignore IndexedDB errors
  }
}

function ensureReaderCoversLoaded(): void {
  if (typeof window === 'undefined') return;
  if (!readerCoversListenerBound) {
    readerCoversListenerBound = true;
    window.addEventListener(LIBRARY_DATA_CHANGED_EVENT, () => {
      void refreshReaderCoversCache();
    });
  }
  if (!readerCoversLoadPromise) {
    readerCoversLoadPromise = refreshReaderCoversCache();
  }
}

export function findLocalReaderCover(title: string): string | null {
  const key = normalizeReaderCoverKey(title);
  if (!key) return null;
  const exact = READER_COVERS_BY_KEY.get(key);
  if (exact) return exact;
  return null;
}

function extractSeriesPrefix(title: string): string | null {
  const trimmed = (title || '').trim();
  // e.g. "この素晴らしい世界に祝福を！ あぁ、駄女神さま" -> "この素晴らしい世界に祝福を！"
  // Also handles shorter CJK names like "無職転生！ ..."
  const m = trimmed.match(/^(.{2,60}?[！!？?：:])\s+\S/);
  if (m && m[1] && m[1].trim().length >= 3) return m[1].trim();
  const fullSpace = trimmed.match(/^(.{2,60}?)[\u3000]\S/);
  if (fullSpace && fullSpace[1] && fullSpace[1].trim().length >= 3) {
    return fullSpace[1].trim();
  }
  return null;
}

export function findLocalCatalogCover(title: string): string | null {
  ensureCatalogIndexed();
  const key = title.trim().toLowerCase();
  if (!key) return null;
  const exact = CATALOG_COVER_BY_TITLE.get(key);
  if (exact) return resolveCoverUrl(exact);
  const cleanedFile = title
    .replace(/\.(?:mp4|mkv|webm|avi|mov|m4v|epub)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .toLowerCase();
  if (cleanedFile && cleanedFile !== key) {
    const byFile = CATALOG_COVER_BY_TITLE.get(cleanedFile);
    if (byFile) return resolveCoverUrl(byFile);
  }
  const withoutEp = (cleanedFile || title)
    .replace(/\s*[（(](?:episode|episodes|ep\.?|eps\.?|vol\.?|volume|chapter|ch\.?)\s*\d+[)）]\s*$/i, '')
    .replace(/\s+\d{1,3}$/i, '')
    .trim()
    .toLowerCase();
  if (withoutEp && withoutEp !== key) {
    const byEp = CATALOG_COVER_BY_TITLE.get(withoutEp);
    if (byEp) return resolveCoverUrl(byEp);
  }
  const prefix = extractSeriesPrefix(title);
  if (prefix) {
    const byPrefix = CATALOG_COVER_BY_TITLE.get(prefix.toLowerCase());
    if (byPrefix) return resolveCoverUrl(byPrefix);
  }
  return null;
}

function readCoverCache(): Record<string, string> {
  try {
    const raw = localStorage.getItem(COVERS_CACHE_KEY);
    if (raw) return JSON.parse(raw) as Record<string, string>;
  } catch {
    // ignore storage errors
  }
  return {};
}

function writeCoverCache(cache: Record<string, string>): void {
  try {
    localStorage.setItem(COVERS_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage errors
  }
}

function makeCacheKey(title: string, category: string): string {
  return `${category}:${title.trim().toLowerCase()}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function isAnkiMedia(
  title: string,
  category: ImmersionCategory | string
): boolean {
  return category === 'study' || /\banki\b/i.test(title);
}

function stripLoneSurrogates(text: string): string {
  return text.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    ''
  );
}

function truncateCodePoints(text: string, maxCodePoints: number): string {
  const safe = stripLoneSurrogates(text);
  const chars = Array.from(safe);
  return chars.length > maxCodePoints
    ? `${chars.slice(0, maxCodePoints - 1).join('')}…`
    : safe;
}

export function generateAnkiLogoDataUrl(title: string): string {
  const cleanTitle = title.trim() || 'Anki Review';
  const shortTitle = truncateCodePoints(cleanTitle, 22);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320" width="240" height="320">
  <defs>
    <linearGradient id="ankiBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="55%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#09111e"/>
    </linearGradient>
    <radialGradient id="ankiHalo" cx="0.5" cy="0.42" r="0.46">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="#0ea5e9" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ankiStar" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0%" stop-color="#7dd3fc"/>
      <stop offset="50%" stop-color="#0ea5e9"/>
      <stop offset="100%" stop-color="#0284c7"/>
    </linearGradient>
  </defs>
  <rect width="240" height="320" rx="18" fill="url(#ankiBg)"/>
  <rect width="240" height="320" rx="18" fill="url(#ankiHalo)"/>
  <rect x="0" y="0" width="240" height="6" fill="#0ea5e9"/>
  <rect x="18" y="20" width="70" height="24" rx="12" fill="rgba(56,189,248,0.18)" stroke="rgba(125,211,252,0.45)" stroke-width="1"/>
  <text x="53" y="36" text-anchor="middle" font-family="'Plus Jakarta Sans',system-ui,sans-serif" font-size="11" font-weight="800" letter-spacing="0.8" fill="#e0f2fe">ANKI</text>
  <g transform="translate(120 142) rotate(-12)">
    <rect x="-56" y="-56" width="112" height="112" rx="26" fill="rgba(15,23,42,0.75)" stroke="rgba(125,211,252,0.3)" stroke-width="2"/>
    <path d="M0 -42 L12.4 -15.8 L41.2 -12.6 L19.8 7.4 L25.6 36 L0 21.8 L-25.6 36 L-19.8 7.4 L-41.2 -12.6 L-12.4 -15.8 Z"
      fill="url(#ankiStar)" stroke="#e0f2fe" stroke-width="4" stroke-linejoin="round"/>
  </g>
  <line x1="18" y1="246" x2="222" y2="246" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>
  <text x="18" y="272" font-family="'Plus Jakarta Sans','Noto Sans JP',system-ui,sans-serif" font-size="13.5" font-weight="700" fill="#f8fafc">${escapeXml(
    shortTitle
  )}</text>
  <text x="18" y="294" font-family="'Plus Jakarta Sans',system-ui,sans-serif" font-size="10.5" font-weight="600" fill="#7dd3fc">Spaced Repetition</text>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stripLoneSurrogates(svg))}`;
}

function getFallbackVectorGlyph(
  title: string,
  category: ImmersionCategory | string,
  color: string
): string {
  if (looksLikeLiveTvTitle(title)) {
    return `<g transform="translate(120 160)" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
      <rect x="-40" y="-26" width="80" height="54" rx="10"/>
      <path d="M-16 -26 L0 -44 M16 -26 L0 -44"/>
    </g>`;
  }

  if (category === 'audio' || category === 'listening') {
    return `<g transform="translate(120 160)" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M-32 10 A32 32 0 0 1 32 10"/>
      <rect x="-36" y="4" width="12" height="24" rx="6"/>
      <rect x="24" y="4" width="12" height="24" rx="6"/>
    </g>`;
  }

  if (
    category === 'manga' ||
    category === 'light_novel' ||
    category === 'book' ||
    category === 'reading'
  ) {
    return `<g transform="translate(120 160)" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M0 -24 C-14 -28 -30 -25 -38 -18 V24 C-30 18 -14 16 0 22 C14 16 30 18 38 24 V-18 C30 -25 14 -28 0 -24 Z"/>
      <line x1="0" y1="-24" x2="0" y2="22"/>
    </g>`;
  }

  return `<g transform="translate(120 160)" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <rect x="-38" y="-28" width="76" height="56" rx="8"/>
    <path d="M-10 -12 L16 0 L-10 12 Z"/>
  </g>`;
}

export function generatePosterSvgDataUrl(
  title: string,
  category: ImmersionCategory | string
): string {
  if (isAnkiMedia(title, category)) {
    return generateAnkiLogoDataUrl(title);
  }

  const cleanTitle = title.trim();
  const glyphSvg = getFallbackVectorGlyph(cleanTitle, category, '#9aa0a6');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320" width="240" height="320">
  <rect width="240" height="320" rx="12" fill="#282a2c"/>
  ${glyphSvg}
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stripLoneSurrogates(svg))}`;
}

function getAniListMediaType(
  category: ImmersionCategory | string,
  title?: string
): 'ANIME' | 'MANGA' | null {
  if (category === 'anime' || category === 'movie' || category === 'watching') {
    return 'ANIME';
  }
  if (
    category === 'video' &&
    title &&
    (/\((?:episode|ep\.?)\s*\d+\)|\b(?:episode|ep\.?)\s*\d+\b/i.test(title) ||
      /\.(?:mp4|mkv|webm|avi|mov|m4v)$/i.test(title.trim()))
  ) {
    return 'ANIME';
  }
  if (
    category === 'manga' ||
    category === 'light_novel' ||
    category === 'book' ||
    category === 'reading'
  ) {
    return 'MANGA';
  }
  return null;
}

function cleanSearchTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\.(?:mp4|mkv|webm|avi|mov|m4v|epub)$/i, '')
    .replace(
      /\s*\((?:episode|episodes|ep\.?|eps\.?|season|part|vol\.?|volume|1080[pi]|720p|480p|not\s*24\/7)[^)]*\)/gi,
      ''
    )
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\b(vol\.?|volume|ep\.?|episode|ch\.?|chapter)\s*\d+.*$/i, '')
    .replace(
      /\s+[-–—|]\s+(?:Google Chrome|Microsoft\u200b? Edge|Mozilla Firefox|Brave|Opera|Vivaldi|Arc|VLC media player|mpv|YouTube|Netflix|Crunchyroll|Bettermelon|MangaDex|Spotify)$/i,
      ''
    )
    .replace(/[_-]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const ANILIST_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'this',
  'that',
  'back',
  'number',
  'end',
  'love',
  'day',
  'new',
  'one',
  'big',
  'red',
  'blue',
  'live',
  'ver',
  'full',
  'mv',
  'tv',
  'movie',
  'part',
  'season',
  'media',
  'information',
  'video',
  'audio',
  'music',
  'official',
]);

function normalizeComparableTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9faf]+/g, '');
}

function kunreiToHepburn(text: string): string {
  return text
    .replace(/sy([auo])/gi, (_, v: string) => `sh${v}`)
    .replace(/ty([auo])/gi, (_, v: string) => `ch${v}`)
    .replace(/zy([auo])/gi, (_, v: string) => `j${v}`)
    .replace(/si/gi, 'shi')
    .replace(/ti/gi, 'chi')
    .replace(/tu/gi, 'tsu')
    .replace(/hu/gi, 'fu')
    .replace(/zi/gi, 'ji');
}

function foldRomajiComparable(norm: string): string {
  return norm
    .replace(/sh([auo])/g, 'sy$1')
    .replace(/ch([auo])/g, 'ty$1')
    .replace(/j([auo])/g, 'zy$1')
    .replace(/shi/g, 'si')
    .replace(/chi/g, 'ti')
    .replace(/tsu/g, 'tu')
    .replace(/fu/g, 'hu')
    .replace(/ji/g, 'zi')
    .replace(/dzu/g, 'zu')
    .replace(/wo/g, 'o');
}

function tokenizeTitle(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9\u3040-\u30ff\u4e00-\u9faf]+/i)
    .filter((t) => t.length >= 2);
}

function isAniListTitleRelevant(
  searchQuery: string,
  media?: {
    title?: {
      romaji?: string | null;
      english?: string | null;
      native?: string | null;
      userPreferred?: string | null;
    } | null;
    synonyms?: Array<string | null> | null;
  } | null
): boolean {
  if (!media) return false;
  const candidates = [
    media.title?.romaji,
    media.title?.english,
    media.title?.native,
    media.title?.userPreferred,
    ...(media.synonyms ?? []),
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  if (candidates.length === 0) return false;

  const normQuery = normalizeComparableTitle(searchQuery);
  const foldedQuery = foldRomajiComparable(normQuery);
  const rawTokens = tokenizeTitle(searchQuery);
  const queryTokens = rawTokens.filter((t) => !ANILIST_STOPWORDS.has(t));
  if (!normQuery || normQuery.length < 2) return false;

  for (const cand of candidates) {
    const normCand = normalizeComparableTitle(cand);
    const foldedCand = foldRomajiComparable(normCand);
    if (!normCand) continue;
    if (normCand === normQuery || foldedCand === foldedQuery) return true;

    const minLen = Math.min(foldedCand.length, foldedQuery.length);
    const maxLen = Math.max(foldedCand.length, foldedQuery.length);
    if (
      minLen >= 4 &&
      minLen / maxLen >= 0.65 &&
      (foldedCand.includes(foldedQuery) || foldedQuery.includes(foldedCand))
    ) {
      return true;
    }

    // Light novel volume subtitles (e.g. "この素晴らしい世界に祝福を！ あぁ、駄女神さま")
    const hasCjk = /[\u3040-\u30ff\u4e00-\u9faf]/.test(normCand);
    if (
      (minLen >= 6 || (hasCjk && minLen >= 3)) &&
      (foldedQuery.startsWith(foldedCand) || foldedCand.startsWith(foldedQuery))
    ) {
      return true;
    }

    if (queryTokens.length > 0) {
      const candTokens = new Set(tokenizeTitle(cand).map(foldRomajiComparable));
      let hits = 0;
      for (const tok of queryTokens) {
        if (candTokens.has(foldRomajiComparable(tok))) hits += 1;
      }
      const requiredHits =
        queryTokens.length >= 2
          ? Math.max(2, Math.ceil(queryTokens.length * 0.8))
          : 1;
      if (hits >= requiredHits && rawTokens.length <= candTokens.size + 2) {
        return true;
      }
    }
  }
  return false;
}

async function resolveAniListCover(
  title: string,
  category: ImmersionCategory | string,
  sourceNotes?: string
): Promise<string | null> {
  if (isAnkiMedia(title, category)) return null;
  if (isGenericPlatformOnlyTitle(title)) return null;
  if (looksLikeLiveTvTitle(title)) return null;
  if (looksLikeMusicTrackTitle(title, sourceNotes)) return null;
  if (detectMediaLogo(title, undefined, category)) return null;

  const mediaType = getAniListMediaType(category, title);
  if (!mediaType) return null;

  const key = makeCacheKey(title, category);
  const cache = readCoverCache();
  if (key in cache) {
    return cache[key] || null;
  }

  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const search = cleanSearchTitle(title);
  if (search.length < 2) return null;

  const reqPromise = (async () => {
    try {
      const fetchAniListCandidate = async (
        searchTerm: string
      ): Promise<string> => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const res = await fetch(ANILIST_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `query ($search: String, $type: MediaType) {
              Media(search: $search, type: $type) {
                title {
                  romaji
                  english
                  native
                  userPreferred
                }
                synonyms
                coverImage {
                  large
                }
              }
            }`,
            variables: { search: searchTerm, type: mediaType },
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) return '';
        const json = (await res.json()) as {
          data?: {
            Media?: {
              title?: {
                romaji?: string | null;
                english?: string | null;
                native?: string | null;
                userPreferred?: string | null;
              } | null;
              synonyms?: Array<string | null> | null;
              coverImage?: { large?: string } | null;
            } | null;
          };
        };
        const media = json.data?.Media;
        const rawUrl = media?.coverImage?.large ?? '';
        return rawUrl && isAniListTitleRelevant(searchTerm, media) ? rawUrl : '';
      };

      let validUrl = await fetchAniListCandidate(search);
      if (!validUrl) {
        const hepburn = kunreiToHepburn(search);
        if (hepburn && hepburn !== search) {
          validUrl = await fetchAniListCandidate(hepburn);
        }
      }
      if (!validUrl) {
        const prefix = extractSeriesPrefix(search);
        if (prefix && prefix !== search) {
          validUrl = await fetchAniListCandidate(prefix);
          if (!validUrl) {
            const hepburnPrefix = kunreiToHepburn(prefix);
            if (hepburnPrefix && hepburnPrefix !== prefix) {
              validUrl = await fetchAniListCandidate(hepburnPrefix);
            }
          }
        }
      }

      const nextCache = readCoverCache();
      nextCache[key] = validUrl;
      writeCoverCache(nextCache);
      return validUrl || null;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, reqPromise);
  return reqPromise;
}

export function useMediaCover(
  title: string,
  category: ImmersionCategory | string,
  enabled = true,
  explicitCoverImage?: string,
  sourceNotes?: string
) {
  const key = makeCacheKey(title, category);
  const isAnki = isAnkiMedia(title, category);
  const fallbackUrl = generatePosterSvgDataUrl(title, category);

  const [, setCatalogVersion] = useState(0);
  const [, setReaderCoverVersion] = useState(0);
  const [, setLocalThumbVersion] = useState(0);
  const isReadingCategory =
    category === 'light_novel' || category === 'book' || category === 'reading';

  useEffect(() => {
    if (!enabled) return;
    const onThumb = () => setLocalThumbVersion((v) => v + 1);
    localVideoThumbSubscribers.add(onThumb);
    ensureLocalThumbListenerBound();
    return () => {
      localVideoThumbSubscribers.delete(onThumb);
    };
  }, [enabled]);

  useEffect(() => {
    if (isCatalogLoaded()) return;
    return subscribeCatalogLoaded(() => {
      ensureCatalogIndexed();
      setCatalogVersion((v) => v + 1);
    });
  }, []);

  useEffect(() => {
    if (!enabled || !isReadingCategory || explicitCoverImage) return;
    const onUpdate = () => setReaderCoverVersion((v) => v + 1);
    readerCoverSubscribers.add(onUpdate);
    ensureReaderCoversLoaded();
    return () => {
      readerCoverSubscribers.delete(onUpdate);
    };
  }, [enabled, isReadingCategory, explicitCoverImage]);

  const sourceUrl = extractSourceUrlFromNotes(sourceNotes);
  const spotifyUrl =
    extractSpotifyMediaUrl(sourceUrl) || extractSpotifyMediaUrl(sourceNotes);

  const instantArtworkUrl = isAnki
    ? null
    : resolveMediaThumbnail({
        title,
        category,
        source: sourceNotes,
        thumbnailUrl: explicitCoverImage,
      });

  const cacheKeyForLookup = spotifyUrl ? `sp:${spotifyUrl}` : key;
  const audioLookupKey = `it:${cleanAudioSearchQuery(title).toLowerCase()}`;
  const ytLookupKey = `yt:${normalizeReaderCoverKey(cleanYouTubeLookupTitle(title))}`;

  const [resolved, setResolved] = useState<{ key: string; url: string } | null>(
    () => {
      if (isAnki || instantArtworkUrl) return null;
      const cache = readCoverCache();
      if (spotifyUrl && cache[`sp:${spotifyUrl}`]) {
        return { key: cacheKeyForLookup, url: cache[`sp:${spotifyUrl}`] };
      }
      if (cache[key]) return { key, url: cache[key] };
      if (category === 'video' && ytLookupKey.length > 3 && cache[ytLookupKey]) {
        return { key: cacheKeyForLookup, url: cache[ytLookupKey] };
      }
      if (
        shouldTryAudioArtworkSearch(title, category, sourceNotes) &&
        cache[audioLookupKey]
      ) {
        return { key: cacheKeyForLookup, url: cache[audioLookupKey] };
      }
      return null;
    }
  );

  useEffect(() => {
    if (!enabled || isAnki || instantArtworkUrl) return;
    let active = true;

    const runLookup = async () => {
      // 1. Spotify exact URL oEmbed -> song/album/podcast/artist thumbnail
      if (spotifyUrl) {
        const spThumb = await resolveSpotifyOembedThumb(spotifyUrl);
        if (active && spThumb) {
          setResolved({ key: cacheKeyForLookup, url: spThumb });
          return;
        }
      }

      // 2. Local catalog check once catalog finishes loading
      if (!explicitCoverImage && !isCatalogLoaded()) {
        try {
          await loadCatalog();
        } catch {
          // continue to remote resolvers
        }
        if (!active) return;
        ensureCatalogIndexed();
        if (findLocalCatalogCover(title)) {
          setCatalogVersion((v) => v + 1);
          return;
        }
      }

      // 3. Spotify / Audio / Podcast / Music track title lookup via iTunes Search (600px artwork)
      const isMusicOrAudio = shouldTryAudioArtworkSearch(title, category, sourceNotes);
      if (isMusicOrAudio) {
        const art = await resolveItunesArtwork(title, category, sourceNotes);
        if (active && art) {
          setResolved({ key: cacheKeyForLookup, url: art });
        }
        return;
      }

      // 4. AniList lookup for genuine Anime / Movie / Manga / Light Novel / Book (and Episode-tagged Video)
      const aniListType = getAniListMediaType(category, title);
      if (
        aniListType &&
        !isGenericPlatformOnlyTitle(title) &&
        title.trim().length >= 2
      ) {
        const url = await resolveAniListCover(title, category, sourceNotes);
        if (active && url) {
          setResolved({ key: cacheKeyForLookup, url });
        }
        return;
      }

      // 5. Async YouTube thumbnail auto-lookup for legacy video logs missing URL/thumbnail
      if (category === 'video' && !isGenericPlatformOnlyTitle(title)) {
        const ytUrl = await resolveYouTubeVideoThumbnail(title);
        if (active && ytUrl) {
          setResolved({ key: cacheKeyForLookup, url: ytUrl });
        }
      }
    };

    void runLookup();

    return () => {
      active = false;
    };
  }, [
    key,
    cacheKeyForLookup,
    title,
    category,
    enabled,
    isAnki,
    instantArtworkUrl,
    explicitCoverImage,
    spotifyUrl,
    sourceNotes,
  ]);

  const cacheNow = isAnki || instantArtworkUrl ? null : readCoverCache();
  const cachedUrl = cacheNow
    ? (spotifyUrl ? cacheNow[`sp:${spotifyUrl}`] : '') ||
      cacheNow[key] ||
      (category === 'video' && ytLookupKey.length > 3 ? cacheNow[ytLookupKey] : '') ||
      (shouldTryAudioArtworkSearch(title, category, sourceNotes)
        ? cacheNow[audioLookupKey]
        : '') ||
      null
    : null;

  const remoteUrl = isAnki
    ? null
    : instantArtworkUrl ||
      cachedUrl ||
      (resolved && resolved.key === cacheKeyForLookup ? resolved.url : null);

  return {
    coverUrl: remoteUrl || fallbackUrl,
    fallbackUrl,
    hasRemoteCover: Boolean(remoteUrl),
  };
}


export function findLocalCatalogCategory(title: string): string | null {
  ensureCatalogIndexed();
  const key = (title || '').trim().toLowerCase();
  if (!key) return null;
  return CATALOG_CATEGORY_BY_TITLE.get(key) ?? null;
}

/** Tampilkan judul romaji bila tersedia (bukan judul Jepang asli). */
export function toRomajiTitle(title: string): string {
  ensureCatalogIndexed();
  const clean = (title || '').trim();
  if (!clean) return clean;
  return CATALOG_ROMAJI_BY_TITLE.get(clean.toLowerCase()) ?? clean;
}
