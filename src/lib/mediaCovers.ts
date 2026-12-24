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
import { getCategoryMeta, type ImmersionCategory } from '../types';
import {
  detectMediaLogo,
  extractSourceUrlFromNotes,
  extractThumbUrlFromNotes,
  looksLikeLiveTvTitle,
  looksLikeMusicTrackTitle,
} from './mediaLogos';

export { CATALOG_TOTAL };

const COVERS_CACHE_KEY = 'immersiontrack_covers_v6';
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
    .replace(/[\s\p{P}\p{S}]+/gu, '');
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
  const withoutEp = title
    .replace(/\s*[（(](?:episode|episodes|ep\.?|eps\.?|vol\.?|volume|chapter|ch\.?)\s*\d+[)）]\s*$/i, '')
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
    return `<g transform="translate(120 132)">
      <rect x="-54" y="-34" width="108" height="72" rx="14" fill="rgba(15,23,42,0.88)" stroke="${color}" stroke-width="3.2"/>
      <path d="M-24 -34 L0 -58 M24 -34 L0 -58" stroke="#e2e8f0" stroke-width="3.2" stroke-linecap="round"/>
      <circle cx="0" cy="-60" r="4" fill="#fb7185"/>
      <path d="M-12 -10 L18 4 L-12 18 Z" fill="#f8fafc"/>
      <rect x="-26" y="44" width="52" height="6" rx="3" fill="rgba(226,232,240,0.75)"/>
    </g>`;
  }

  if (category === 'audio' || category === 'listening') {
    return `<g transform="translate(120 134)">
      <path d="M-42 10 A42 42 0 0 1 42 10" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round"/>
      <rect x="-48" y="4" width="16" height="32" rx="8" fill="#f8fafc"/>
      <rect x="32" y="4" width="16" height="32" rx="8" fill="#f8fafc"/>
      <path d="M-14 14 V-4 M0 20 V-10 M14 14 V-4" stroke="#7dd3fc" stroke-width="4" stroke-linecap="round"/>
    </g>`;
  }

  if (
    category === 'manga' ||
    category === 'light_novel' ||
    category === 'book' ||
    category === 'reading'
  ) {
    return `<g transform="translate(120 134)">
      <path d="M0 -30 C-18 -36 -38 -32 -48 -24 V28 C-38 20 -18 18 0 24 C18 18 38 20 48 28 V-24 C38 -32 18 -36 0 -30 Z" fill="rgba(248,250,252,0.12)" stroke="#f8fafc" stroke-width="3.2" stroke-linejoin="round"/>
      <line x1="0" y1="-30" x2="0" y2="24" stroke="${color}" stroke-width="3.2"/>
      <path d="M-36 -10 H-12 M-36 4 H-12 M12 -10 H36 M12 4 H36" stroke="${color}" stroke-width="3" stroke-linecap="round"/>
    </g>`;
  }

  if (category === 'visual_novel') {
    return `<g transform="translate(120 134)">
      <rect x="-46" y="-32" width="92" height="58" rx="14" fill="rgba(15,23,42,0.88)" stroke="${color}" stroke-width="3.2"/>
      <path d="M-16 26 L-4 40 L8 26" fill="rgba(15,23,42,0.88)" stroke="${color}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M-28 -10 H24 M-28 6 H10" stroke="#f8fafc" stroke-width="4" stroke-linecap="round"/>
    </g>`;
  }

  return `<g transform="translate(120 134)">
    <circle cx="0" cy="0" r="42" fill="rgba(15,23,42,0.84)" stroke="${color}" stroke-width="3.2"/>
    <path d="M-13 -20 L24 0 L-13 20 Z" fill="#f8fafc"/>
  </g>`;
}

export function generatePosterSvgDataUrl(
  title: string,
  category: ImmersionCategory | string
): string {
  if (isAnkiMedia(title, category)) {
    return generateAnkiLogoDataUrl(title);
  }

  const meta = getCategoryMeta(category);
  const cleanTitle = title.trim() || meta.label;
  const isLiveTv = looksLikeLiveTvTitle(cleanTitle);
  const badgeLabel = isLiveTv ? 'LIVE TV' : meta.shortLabel.toUpperCase();
  const accentHex = isLiveTv ? '#38bdf8' : meta.color;
  const glyphSvg = getFallbackVectorGlyph(cleanTitle, category, accentHex);

  const shortTitle = truncateCodePoints(cleanTitle, 24);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320" width="240" height="320">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#e11d48"/>
      <stop offset="100%" stop-color="${accentHex}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.42" r="0.62">
      <stop offset="0%" stop-color="${accentHex}" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="${accentHex}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="240" height="320" rx="16" fill="url(#bg)"/>
  <rect width="240" height="320" rx="16" fill="url(#glow)"/>
  <rect x="0" y="0" width="240" height="6" fill="url(#accent)"/>
  <circle cx="195" cy="54" r="76" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
  <rect x="18" y="22" width="96" height="22" rx="11" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
  <circle cx="30" cy="33" r="3.5" fill="${accentHex}"/>
  <text x="41" y="37" font-family="'Plus Jakarta Sans',system-ui,sans-serif" font-size="10" font-weight="700" fill="#f8fafc">${escapeXml(
    badgeLabel
  )}</text>
  ${glyphSvg}
  <line x1="18" y1="248" x2="222" y2="248" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>
  <text x="18" y="274" font-family="'Plus Jakarta Sans','Noto Sans JP',system-ui,sans-serif" font-size="13.5" font-weight="700" fill="#ffffff">${escapeXml(
    shortTitle
  )}</text>
  <text x="18" y="294" font-family="'Plus Jakarta Sans',system-ui,sans-serif" font-size="10.5" font-weight="600" fill="#94a3b8">${escapeXml(
    isLiveTv ? 'Televisi / Siaran' : meta.label
  )}</text>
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
    /\((?:episode|ep\.?)\s*\d+\)|\b(?:episode|ep\.?)\s*\d+\b/i.test(title)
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
  const isReadingCategory =
    category === 'light_novel' || category === 'book' || category === 'reading';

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

  const embeddedThumbUrl = extractThumbUrlFromNotes(sourceNotes);
  const sourceUrl = extractSourceUrlFromNotes(sourceNotes);
  const youtubeThumbUrl =
    extractYouTubeThumbUrl(sourceUrl) ||
    extractYouTubeThumbUrl(sourceNotes) ||
    extractYouTubeThumbUrl(title);
  const spotifyUrl =
    extractSpotifyMediaUrl(sourceUrl) || extractSpotifyMediaUrl(sourceNotes);
  const localReaderCoverUrl = isReadingCategory
    ? findLocalReaderCover(title)
    : null;

  const instantArtworkUrl = isAnki
    ? null
    : explicitCoverImage
      ? resolveCoverUrl(explicitCoverImage)
      : embeddedThumbUrl ||
        youtubeThumbUrl ||
        localReaderCoverUrl ||
        findLocalCatalogCover(title);

  const cacheKeyForLookup = spotifyUrl ? `sp:${spotifyUrl}` : key;
  const audioLookupKey = `it:${cleanAudioSearchQuery(title).toLowerCase()}`;

  const [resolved, setResolved] = useState<{ key: string; url: string } | null>(
    () => {
      if (isAnki || instantArtworkUrl) return null;
      const cache = readCoverCache();
      if (spotifyUrl && cache[`sp:${spotifyUrl}`]) {
        return { key: cacheKeyForLookup, url: cache[`sp:${spotifyUrl}`] };
      }
      if (cache[key]) return { key, url: cache[key] };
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
      if (
        getAniListMediaType(category, title) &&
        !isGenericPlatformOnlyTitle(title) &&
        title.trim().length >= 2
      ) {
        const url = await resolveAniListCover(title, category, sourceNotes);
        if (active && url) {
          setResolved({ key: cacheKeyForLookup, url });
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
