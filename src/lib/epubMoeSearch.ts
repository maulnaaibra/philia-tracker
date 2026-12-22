export interface EpubMoeSearchResult {
  md5: string;
  title: string;
  author?: string;
  cover_url?: string;
  download_url?: string;
}

export interface EpubMoeSearchResponse {
  total: number;
  results: EpubMoeSearchResult[];
}

const HAS_CJK_REGEX = /[\u3040-\u30ff\u3400-\u9fff]/;

/**
 * Live search result titles are formatted as "Judul Jepang (Romaji)".
 * Epub.moe works best with the Japanese part alone, so strip a trailing
 * parenthetical romaji suffix when the main title is Japanese.
 */
export function stripRomajiParenthetical(rawTitle: string): string {
  const trimmed = (rawTitle || '').trim();
  const match = trimmed.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (
    match &&
    HAS_CJK_REGEX.test(match[1]) &&
    !HAS_CJK_REGEX.test(match[2])
  ) {
    return match[1].trim();
  }
  return trimmed;
}

export function getEpubMoeDownloadUrl(item: {
  md5?: string;
  download_url?: string;
}): string {
  if (item.download_url) {
    return item.download_url.startsWith('http')
      ? item.download_url
      : `https://epub.moe${item.download_url.startsWith('/') ? '' : '/'}${item.download_url}`;
  }
  const md5 = item.md5 || '';
  return `https://epub.moe/books/${encodeURIComponent(md5)}/download`;
}

export function getEpubMoeReaderUrl(md5: string): string {
  return `https://reader.epub.moe/?md5=${encodeURIComponent(md5)}`;
}

export async function searchEpubMoe(
  query: string,
  signal?: AbortSignal
): Promise<EpubMoeSearchResponse> {
  const clean = query.trim();
  if (!clean) return { total: 0, results: [] };

  const res = await fetch(
    `https://epub.moe/api/search?q=${encodeURIComponent(clean)}&language=on`,
    {
      signal,
      headers: { Accept: 'application/json' },
    }
  );
  if (!res.ok) {
    throw new Error(`Epub.moe HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    success?: boolean;
    total?: number;
    results?: EpubMoeSearchResult[];
  };
  if (!data || data.success === false) {
    throw new Error('Pencarian Epub.moe gagal.');
  }
  const results = Array.isArray(data.results)
    ? data.results.filter((item) => item && item.md5 && item.title)
    : [];
  return {
    total: typeof data.total === 'number' ? data.total : results.length,
    results,
  };
}

/**
 * Robust clipboard copy: Clipboard API first, then a synchronous
 * textarea + execCommand fallback for mobile browsers / lost focus.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy copy
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '-9999px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, area.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
