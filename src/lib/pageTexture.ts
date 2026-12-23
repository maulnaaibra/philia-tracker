/**
 * Rasterize the reader's visible-page snapshot (live DOM) into a canvas so the
 * WebGL page-curl can sample it as a texture.
 *
 * Strategy: serialize the snapshot into `<svg><foreignObject>` and let the
 * browser's own renderer paint it — pixel-perfect for text (incl. vertical
 * writing), themes, blend modes and CSS variables. The catch: SVG loaded as an
 * image blocks every external resource, so:
 *   - all document stylesheets are inlined as `<style>` text,
 *   - Google Fonts @font-face rules are filtered to the unicode-range subsets
 *     this page's text actually uses, then fetched (CORS-enabled) and inlined
 *     as data: URLs (cached across turns),
 *   - every remaining `url(...)`, `<img src>` and `<canvas>` becomes a data:
 *     URL before serialization.
 */

const GOOGLE_FONTS_CSS =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@200..900&family=Noto+Serif+JP:wght@200..900&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap';

const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const SVG_NS = 'http://www.w3.org/2000/svg';

let googleCssPromise: Promise<string | null> | null = null;
const urlDataCache = new Map<string, Promise<string | null>>();

function fetchGoogleFontCss(): Promise<string | null> {
  if (!googleCssPromise) {
    googleCssPromise = fetch(GOOGLE_FONTS_CSS, { cache: 'force-cache' })
      .then((r) => (r.ok ? r.text() : null))
      .catch(() => null);
  }
  return googleCssPromise;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Fetch any url(...) target once and hand back a data: URL (null on failure). */
function resolveUrlData(raw: string): Promise<string | null> {
  let pending = urlDataCache.get(raw);
  if (!pending) {
    pending = (async () => {
      try {
        const abs = new URL(raw, location.href).href;
        const res = await fetch(abs, { cache: 'force-cache' });
        if (!res.ok) return null;
        return await blobToDataUrl(await res.blob());
      } catch {
        return null;
      }
    })();
    urlDataCache.set(raw, pending);
  }
  return pending;
}

const URL_RE = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

/**
 * Rewrite every non-data url(...) inside a CSS string to a data: URL.
 * When the fetch fails the url is neutralized to an empty data: URL instead —
 * a leftover external reference can load inside the SVG image and taint the
 * canvas, which would block WebGL upload entirely.
 */
async function embedCssUrls(css: string): Promise<string> {
  const raws: string[] = [];
  const seen = new Set<string>();
  URL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = URL_RE.exec(css))) {
    const raw = m[2].trim();
    if (!raw || raw.startsWith('data:') || raw.startsWith('#')) continue;
    if (seen.has(raw)) continue;
    seen.add(raw);
    raws.push(raw);
  }
  if (raws.length === 0) return css;
  // Fetch unique targets in parallel: Google Fonts splits Japanese into many
  // woff2 subsets and awaiting them one by one made the first rasterization
  // take seconds (so it timed out and skipped the curl animation).
  const resolved = await Promise.all(raws.map((raw) => resolveUrlData(raw)));
  const replacements = new Map<string, string>();
  raws.forEach((raw, i) => replacements.set(raw, resolved[i] ?? 'data:,'));
  return css.replace(URL_RE, (full, _q, raw) => {
    const rep = replacements.get(String(raw).trim());
    return rep ? `url("${rep}")` : full;
  });
}

/** Collect every same-origin stylesheet rule (dynamic <style> tags included). */
function collectDocumentCss(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // cross-origin sheet without CORS — handled separately
    }
    for (const rule of Array.from(rules)) {
      if (rule.type === CSSRule.IMPORT_RULE) {
        const imported = (rule as CSSImportRule).styleSheet;
        if (imported) {
          try {
            for (const inner of Array.from(imported.cssRules)) {
              parts.push(inner.cssText);
            }
          } catch {
            // ignore unreadable import
          }
        }
        continue;
      }
      parts.push(rule.cssText);
    }
  }
  return parts.join('\n');
}

// Base document CSS is the same on every page turn, but collecting every rule
// and resolving/regexing every url() is main-thread heavy (notably on phones).
// Cache the embedded result, keyed by stylesheet/rule count so dynamic changes
// still invalidate it.
let baseCssCache: { key: string; promise: Promise<string> } | null = null;

function getBaseCssText(): Promise<string> {
  let count = 0;
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      count += sheet.cssRules.length;
    } catch {
      // cross-origin sheet — not readable, doesn't affect key beyond count
    }
  }
  const key = `${document.styleSheets.length}:${count}`;
  if (!baseCssCache || baseCssCache.key !== key) {
    const promise = embedCssUrls(collectDocumentCss());
    baseCssCache = { key, promise };
  }
  return baseCssCache.promise;
}

function collectChars(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const cp = text.codePointAt(i);
    if (cp === undefined) continue;
    out.push(cp);
    if (cp > 0xffff) i += 1;
  }
  out.sort((a, b) => a - b);
  return out;
}

function parseRangeToken(token: string): Array<[number, number]> {
  const body = token.trim().toUpperCase().replace(/^U\+/, '');
  if (!body || !/^[0-9A-F?]+$/.test(body)) return [];
  const q = body.indexOf('?');
  if (q >= 0) {
    const prefix = body.slice(0, q);
    const start = parseInt(prefix + '0'.repeat(body.length - q), 16);
    const end = parseInt(prefix + 'F'.repeat(body.length - q), 16);
    return Number.isFinite(start) && Number.isFinite(end) ? [[start, end]] : [];
  }
  const dash = body.indexOf('-');
  if (dash > 0) {
    const a = parseInt(body.slice(0, dash), 16);
    const b = parseInt(body.slice(dash + 1), 16);
    return Number.isFinite(a) && Number.isFinite(b) ? [[a, b]] : [];
  }
  const a = parseInt(body, 16);
  return Number.isFinite(a) ? [[a, a]] : [];
}

function sortedHasInRange(sorted: number[], lo: number, hi: number): boolean {
  // Binary search for any code point inside [lo, hi].
  let l = 0;
  let r = sorted.length;
  while (l < r) {
    const mid = (l + r) >> 1;
    if (sorted[mid] < lo) l = mid + 1;
    else r = mid;
  }
  return l < sorted.length && sorted[l] <= hi;
}

/**
 * Drop external @font-face blocks whose unicode-range does not intersect the
 * page text (Japanese webfonts ship 100+ subsets; embedding only the used ones
 * keeps the fetch to a few dozen KB).
 */
function filterFontFaces(css: string, sortedChars: number[]): string {
  return css.replace(/@font-face\s*\{[^}]*\}/gi, (block) => {
    if (!/url\(\s*https?:/i.test(block)) return block; // local/data urls: keep
    const m = block.match(/unicode-range\s*:\s*([^;]+);/i);
    if (!m) return block;
    const ranges: Array<[number, number]> = [];
    for (const tok of m[1].split(',')) ranges.push(...parseRangeToken(tok));
    for (const [a, b] of ranges) {
      if (sortedHasInRange(sortedChars, a, b)) return block;
    }
    return '';
  });
}

// Filtered + inlined Google Fonts CSS, keyed by the filtered rule text so
// repeat turns on the same text skip re-serializing hundreds of KB of data
// URLs (each individual woff2 is already cached in urlDataCache).
const embeddedFontCssCache = new Map<string, Promise<string>>();

function embedFontFaces(
  css: string,
  sortedChars: number[]
): Promise<string> {
  const filtered = filterFontFaces(css, sortedChars);
  const cached = embeddedFontCssCache.get(filtered);
  if (cached) return cached;
  const promise = embedCssUrls(filtered);
  embeddedFontCssCache.set(filtered, promise);
  if (embeddedFontCssCache.size > 4) {
    const oldest = embeddedFontCssCache.keys().next().value;
    if (oldest !== undefined) embeddedFontCssCache.delete(oldest);
  }
  return promise;
}

/** Convert <img src>, inline style url(...) and <canvas> inside the clone. */
async function inlineCloneResources(clone: HTMLElement): Promise<void> {
  for (const cv of Array.from(clone.querySelectorAll('canvas'))) {
    try {
      const img = document.createElement('img');
      img.alt = '';
      img.src = cv.toDataURL('image/png');
      cv.replaceWith(img);
    } catch {
      cv.remove(); // tainted or zero-sized canvas
    }
  }
  clone.querySelectorAll('video, iframe').forEach((node) => node.remove());

  for (const img of Array.from(clone.querySelectorAll('img'))) {
    const src = img.getAttribute('src');
    if (!src || src.startsWith('data:')) continue;
    const data = await resolveUrlData(src);
    if (data) img.setAttribute('src', data);
    else img.removeAttribute('src');
  }

  // NOTE: querySelectorAll skips the root — the snapshot wrapper itself can
  // carry a wallpaper url(...) in its inline style (that one tainted the
  // canvas in testing), so the root is walked too.
  const styleEls: Element[] = [clone, ...Array.from(clone.querySelectorAll('[style]'))];
  for (const el of styleEls) {
    if (!(el instanceof HTMLElement)) continue;
    const st = el.style;
    if (!st) continue;
    for (let i = 0; i < st.length; i += 1) {
      const prop = st.item(i);
      const val = st.getPropertyValue(prop);
      if (!val || !val.includes('url(')) continue;
      const next = await embedCssUrls(val);
      if (next !== val) st.setProperty(prop, next);
    }
  }
}

/**
 * Render the snapshot (must be built by captureVisiblePageSnapshot) onto a
 * canvas at devicePixelRatio. Returns null on any failure so callers can fall
 * back to a plain CSS animation.
 *
 * The snapshot is attached to an off-screen holder during rasterization so
 * getComputedStyle/getBoundingClientRect resolve against the real document.
 */
export async function rasterizeSnapshot(
  snapshot: HTMLElement
): Promise<HTMLCanvasElement | null> {
  let holder: HTMLDivElement | null = null;
  const dbg: Record<string, unknown> = { t: Date.now() };
  try {
    holder = document.createElement('div');
    holder.style.cssText =
      'position:fixed;left:-99999px;top:0;pointer-events:none;visibility:hidden;';
    holder.appendChild(snapshot);
    document.body.appendChild(holder);

    const rect = snapshot.getBoundingClientRect();
    const W = Math.round(rect.width);
    const H = Math.round(rect.height);
    if (W < 40 || H < 40) return null;

    // 1.5x is plenty for a texture that is only visible mid-turn (it is shaded
    // by the curl), while cutting raster/upload work ~45% vs DPR 2 on phones.
    const dpr = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
    const outW = Math.max(2, Math.round(W * dpr));
    const outH = Math.max(2, Math.round(H * dpr));

    const sortedChars = collectChars(snapshot.textContent || '');
    const [googleCss, baseCss] = await Promise.all([
      fetchGoogleFontCss(),
      getBaseCssText(),
    ]);
    let styleText = baseCss;
    if (googleCss) {
      // SVG loaded as an image cannot fetch ANY external resource (fonts
      // included), so the @font-face URLs must be inlined as data: URLs too —
      // otherwise the snapshot falls back to a system font, the vertical text
      // reflows differently and the flipping sheet shows a different page
      // slice than the one on screen.
      styleText += '\n' + (await embedFontFaces(googleCss, sortedChars));
    }
    dbg.W = W;
    dbg.H = H;
    dbg.chars = sortedChars.length;
    dbg.google = !!googleCss;
    dbg.cssLen = styleText.length;

    const clone = snapshot.cloneNode(true) as HTMLElement;
    // Scale via SVG viewBox instead of CSS zoom on the clone: changing zoom
    // here would change the layout zoom the browser lays text out with and
    // reflow the vertical columns (sheet showing a different page).
    await inlineCloneResources(clone);
    dbg.imgs = clone.querySelectorAll('img').length;
    dbg.imgNoSrc = Array.from(clone.querySelectorAll('img')).filter(
      (i) => !i.getAttribute('src')
    ).length;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('xmlns', SVG_NS);
    svg.setAttribute('width', String(outW));
    svg.setAttribute('height', String(outH));
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const fo = document.createElementNS(SVG_NS, 'foreignObject');
    fo.setAttribute('width', String(W));
    fo.setAttribute('height', String(H));
    const style = document.createElementNS(XHTML_NS, 'style');
    style.textContent = styleText;
    const root = document.createElementNS(XHTML_NS, 'div');
    root.appendChild(clone);
    fo.appendChild(style);
    fo.appendChild(root);
    svg.appendChild(fo);

    const str = new XMLSerializer().serializeToString(svg);
    // NOTE: in Chromium, an SVG loaded from a blob: URL that contains a
    // foreignObject taints the drawing canvas (SecurityError on read/upload);
    // the identical SVG from a data: URL draws clean. Use data: always.
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
    const img = new Image();
    img.width = outW;
    img.height = outH;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('svg-image-failed'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      dbg.fail = 'no-2d-ctx';
      return null;
    }
    ctx.drawImage(img, 0, 0, outW, outH);
    // Taint probe: a single pixel read throws if anything external slipped
    // into the SVG. Return null so the caller falls back to plain CSS.
    try {
      ctx.getImageData(0, 0, 1, 1);
    } catch (e) {
      dbg.fail = 'tainted';
      dbg.taintErr = String(e);
      return null;
    }
    dbg.ok = true;
    return canvas;
  } catch (e) {
    dbg.fail = 'exception';
    dbg.err = String((e as Error)?.message || e);
    return null;
  } finally {
    holder?.remove();
    // The caller may want to re-attach the snapshot (CSS fallback); detaching
    // from the holder must not destroy it — holder.remove() only unlinks.
  }
}
