import { useEffect, useState } from 'react';
import {
  CATALOG_TOTAL,
  getCatalogSync,
  isCatalogLoaded,
  loadCatalog,
  subscribeCatalogLoaded,
} from './catalogLoader';
import { getCategoryMeta, type ImmersionCategory } from '../types';
import { detectMediaLogo, looksLikeLiveTvTitle } from './mediaLogos';

export { CATALOG_TOTAL };

const COVERS_CACHE_KEY = 'immersiontrack_covers_v3';
const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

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

export function generateAnkiLogoDataUrl(title: string): string {
  const cleanTitle = title.trim() || 'Anki Review';
  const shortTitle =
    cleanTitle.length > 22 ? `${cleanTitle.slice(0, 21)}…` : cleanTitle;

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

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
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

  const shortTitle =
    cleanTitle.length > 24 ? `${cleanTitle.slice(0, 23)}…` : cleanTitle;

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

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function getAniListMediaType(
  category: ImmersionCategory | string
): 'ANIME' | 'MANGA' | null {
  if (category === 'anime' || category === 'movie' || category === 'watching') {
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
    .replace(/\s+[-–|]\s+.*$/, '')
    .trim();
}

function normalizeComparableTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9faf]+/g, '');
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
  const queryTokens = tokenizeTitle(searchQuery);

  for (const cand of candidates) {
    const normCand = normalizeComparableTitle(cand);
    if (!normCand || !normQuery) continue;
    if (
      normQuery.length >= 3 &&
      (normCand.includes(normQuery) || normQuery.includes(normCand))
    ) {
      return true;
    }
    if (queryTokens.length > 0) {
      const candTokens = new Set(tokenizeTitle(cand));
      let hits = 0;
      for (const tok of queryTokens) {
        if (candTokens.has(tok) || normCand.includes(tok)) {
          hits += 1;
        }
      }
      if (hits >= Math.ceil(queryTokens.length * 0.5)) {
        return true;
      }
    }
  }
  return false;
}

async function resolveAniListCover(
  title: string,
  category: ImmersionCategory | string
): Promise<string | null> {
  if (isAnkiMedia(title, category)) return null;
  if (looksLikeLiveTvTitle(title)) return null;
  if (detectMediaLogo(title, undefined, category)) return null;

  const mediaType = getAniListMediaType(category);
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
          variables: { search, type: mediaType },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) return null;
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
      const validUrl =
        rawUrl && isAniListTitleRelevant(search, media) ? rawUrl : '';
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
  explicitCoverImage?: string
) {
  const key = makeCacheKey(title, category);
  const isAnki = isAnkiMedia(title, category);
  const fallbackUrl = generatePosterSvgDataUrl(title, category);

  const [, setCatalogVersion] = useState(0);

  useEffect(() => {
    if (isCatalogLoaded()) return;
    return subscribeCatalogLoaded(() => {
      ensureCatalogIndexed();
      setCatalogVersion((v) => v + 1);
    });
  }, []);

  const localCatalogUrl = isAnki
    ? null
    : explicitCoverImage
      ? resolveCoverUrl(explicitCoverImage)
      : findLocalCatalogCover(title);

  const [resolved, setResolved] = useState<{ key: string; url: string } | null>(
    () => {
      if (isAnki || localCatalogUrl) return null;
      const cached = readCoverCache()[key];
      return cached ? { key, url: cached } : null;
    }
  );

  useEffect(() => {
    if (!enabled || isAnki || localCatalogUrl) return;
    let active = true;
    const cached = readCoverCache()[key];
    if (cached) {
      return;
    }
    if (!getAniListMediaType(category) || title.trim().length < 2) {
      return;
    }

    const fetchAfterCatalog = async () => {
      if (!explicitCoverImage && !isCatalogLoaded()) {
        try {
          await loadCatalog();
        } catch {
          // fall through to AniList lookup
        }
        if (!active) return;
        ensureCatalogIndexed();
        if (findLocalCatalogCover(title)) {
          setCatalogVersion((v) => v + 1);
          return;
        }
      }
      const url = await resolveAniListCover(title, category);
      if (active && url) {
        setResolved({ key, url });
      }
    };

    void fetchAfterCatalog();

    return () => {
      active = false;
    };
  }, [key, title, category, enabled, isAnki, localCatalogUrl, explicitCoverImage]);

  const cachedNow = isAnki || localCatalogUrl ? null : readCoverCache()[key];
  const remoteUrl = isAnki
    ? null
    : localCatalogUrl ||
      cachedNow ||
      (resolved && resolved.key === key ? resolved.url : null);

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
