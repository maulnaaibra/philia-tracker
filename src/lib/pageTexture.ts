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

import { CURL_DPR_CAP } from './pageCurlGL';

const GOOGLE_FONTS_CSS =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@200..900&family=Noto+Serif+JP:wght@200..900&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap';

const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const SVG_NS = 'http://www.w3.org/2000/svg';

let googleCssPromise: Promise<string | null> | null = null;
const urlDataCache = new Map<string, Promise<string | null>>();
const MAX_URL_DATA_CACHE = 48;

function stripLoneSurrogates(s: string): string {
  return s.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '\uFFFD'
  );
}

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
    if (urlDataCache.size > MAX_URL_DATA_CACHE) {
      const oldest = urlDataCache.keys().next().value;
      if (oldest !== undefined) urlDataCache.delete(oldest);
    }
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
 * Drop external @font-face blocks whose family isn't used by the snapshot or
 * whose unicode-range does not intersect the page text.
 */
function filterFontFaces(
  css: string,
  sortedChars: number[],
  families: string[]
): string {
  return css.replace(/@font-face\s*\{[^}]*\}/gi, (block) => {
    if (!/url\(\s*https?:/i.test(block)) return block; // local/data urls: keep
    const fam = block.match(/font-family\s*:\s*['"]?([^;'"]+)/i);
    const famName = fam ? fam[1].trim().toLowerCase() : '';
    if (
      families.length > 0 &&
      !families.some((f) => f.toLowerCase() === famName)
    ) {
      return '';
    }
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

const WEBFONT_FAMILIES = [
  'Noto Sans JP',
  'Noto Serif JP',
  'Plus Jakarta Sans',
];
// Google Fonts' `text=` subset request stops working past ~8KB URL (it
// silently falls back to the full ~120-subset stylesheet). One request is a
// hard requirement: the SVG loaded as an image only reliably applies a single
// @font-face resource per family — several faces (or glyphs missing from the
// subset) fall back to the system font, vertical columns reflow and the
// flipping sheet shows a different page slice than the screen.
const SUBSET_CHUNK_MAX = 800;

function usedWebfontFamilies(snapshot: HTMLElement): string[] {
  const probe =
    snapshot.querySelector('.jp-novel-reader-content') || snapshot;
  const ff = getComputedStyle(probe).fontFamily || '';
  const names = ff
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''));
  // Only the first webfont family in the stack actually draws the page text
  // (fallbacks below it are only used for glyphs missing from the first).
  const hit = names
    .map((n) => WEBFONT_FAMILIES.find((w) => w.toLowerCase() === n.toLowerCase()))
    .find((w): w is string => Boolean(w));
  return hit ? [hit] : [];
}

// Subset @font-face CSS (already data:-inlined) keyed by family + chunk text.
// Each entry is tiny (one font file covering the chunk's glyphs) and shared
// between the precache and the actual page turn.
const subsetFontCache = new Map<string, Promise<string | null>>();

async function fetchSubsetFace(
  family: string,
  chars: string
): Promise<string | null> {
  const key = `${family}|${chars}`;
  const cached = subsetFontCache.get(key);
  if (cached) return cached;
  const promise = (async () => {
    try {
      const fam = encodeURIComponent(family).replace(/%20/g, '+');
      const url = `https://fonts.googleapis.com/css2?family=${fam}:wght@200..900&text=${encodeURIComponent(chars)}`;
      const res = await fetch(url, { cache: 'force-cache' });
      if (!res.ok) return null;
      const css = await res.text();
      const blocks = css.match(/@font-face\s*\{[^}]*\}/gi) || [];
      // Google fell back to the full multi-subset stylesheet (text= ignored)
      // or split the response into several faces: reject it so the caller
      // never feeds multiple font resources to the SVG image.
      if (blocks.length !== 1) return null;
      const out: string[] = [];
      for (const block of blocks) {
        const m = block.match(/url\(\s*['"]?(https?:[^'")]+)['"]?\s*\)/i);
        if (!m) continue;
        const data = await resolveUrlData(m[1]);
        if (!data) continue;
        let next = block.replace(m[0], `url("${data}")`);
        // PENTING: buang unicode-range. Chrome memperlakukan @font-face
        // ber-unicode-range sebagai face "sebagian": metrik baris vertikal
        // dihitung beda (kotak inline 21px vs 27px di font penuh), sehingga
        // semua glyph bergeser ~2-3px ke samping di dalam kolom dan teks
        // terlihat ngegeter tepat saat halaman berubah jadi lembaran animasi.
        // Tanpa unicode-range, glyph yang tidak ada di subset tetap fallback
        // ke font berikutnya di stack (sudah diuji, bukan tofu).
        next = next.replace(/\s*unicode-range\s*:\s*[^;]+;/i, '');
        out.push(next);
      }
      return out.length === 1 ? out[0] : null;
    } catch {
      return null;
    }
  })();
  subsetFontCache.set(key, promise);
  if (subsetFontCache.size > 24) {
    const oldest = subsetFontCache.keys().next().value;
    if (oldest !== undefined) subsetFontCache.delete(oldest);
  }
  return promise;
}

/**
 * Fonts for the snapshot's @font-face rules. SVG loaded as an image cannot
 * fetch ANY external resource (fonts included), so the fonts must be inlined
 * as data: URLs — otherwise the sheet falls back to a system font, the
 * vertical text reflows differently and the flipping sheet shows a different
 * page slice than the one on screen.
 *
 * Embedding the whole Google Fonts unicode-range set (70+ subsets, ~3MB per
 * rasterization) made every page turn take seconds on phones, so we ask
 * Google for ONE `text=` subset covering every glyph in the snapshot (the
 * snapshot only contains the visible blocks, ~150-300 unique chars). Exactly
 * one face per family is required: with several faces the SVG image fails to
 * apply the webfont consistently and the layout shifts.
 */
async function buildFontCssForSnapshot(
  snapshot: HTMLElement,
  sortedChars: number[]
): Promise<string> {
  const families = usedWebfontFamilies(snapshot);
  if (families.length === 0) return '';
  const chars = Array.from(
    new Set(sortedChars.map((cp) => String.fromCodePoint(cp)))
  );
  // Kalau kebetulan satu halaman punya > batas karakter unik, utamakan glyph
  // yang paling sering muncul supaya teks utama tetap memakai webfont.
  if (chars.length > SUBSET_CHUNK_MAX) {
    const text = snapshot.textContent || '';
    const counts = new Map<string, number>();
    for (const cp of sortedChars) {
      const ch = String.fromCodePoint(cp);
      counts.set(ch, 0);
    }
    for (const ch of text) {
      if (counts.has(ch)) counts.set(ch, (counts.get(ch) || 0) + 1);
    }
    chars.sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0));
    chars.length = SUBSET_CHUNK_MAX;
  }
  const parts: string[] = [];
  let allOk = true;
  for (const family of families) {
    const css = await fetchSubsetFace(family, chars.join(''));
    if (!css) {
      allOk = false;
      break;
    }
    parts.push(css);
  }
  if (allOk && parts.length > 0) return parts.join('\n');
  // Fallback: full Google CSS filtered by used families + unicode-range.
  const full = await fetchGoogleFontCss();
  if (!full) return '';
  const kept = filterFontFaces(full, sortedChars, families);
  return embedCssUrls(kept);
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
  snapshot: HTMLElement,
  pixelSize?: { width: number; height: number }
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
    // Pakai ukuran pecahan persis (bukan Math.round): wrapper snapshot
    // 1332x550.656px, kalau viewBox dibulatkan ke 551 tinggi teks dikompresi
    // ~0.5px di bawah relatif terhadap halaman live.
    const W = rect.width;
    const H = rect.height;
    if (W < 40 || H < 40) return null;

    // Ukuran piksel tekstur dibatasi CURL_DPR_CAP (hemat raster/upload saat
    // animasi), TAPI layout di dalam SVG harus tetap dirender di
    // devicePixelRatio ASLI. Di perangkat DPR tinggi (HP 2.75x / 3x, layar
    // 200%, zoom browser), merender layout di zoom 1.5x membuat Chrome
    // membulatkan advance glyph & lebar baris di satuan yang beda dari
    // halaman live — kolom bergeser beberapa px dan teks terlihat "gerak"
    // begitu lembaran gulung muncul. Jadi: layout di DPR asli, lalu
    // di-downscale ke ukuran piksel output kalau perlu.
    const realDpr = Math.max(1, window.devicePixelRatio || 1);
    const outDpr = Math.min(CURL_DPR_CAP, realDpr);
    // Pemanggil bisa meminta ukuran piksel persis sama dengan backing canvas
    // WebGL (round(vpRect * dpr)). Kalau tekstur dan backing beda 1px, frame
    // datar p=0 di-resample bilinear dan teks tampak bergeser/blur tepat saat
    // halaman berubah jadi lembaran.
    const outW = Math.max(
      2,
      Math.round(pixelSize?.width ?? W * outDpr)
    );
    const outH = Math.max(
      2,
      Math.round(pixelSize?.height ?? H * outDpr)
    );
    const layoutW = Math.max(2, Math.round(W * realDpr));
    const layoutH = Math.max(2, Math.round(H * realDpr));

    const sortedChars = collectChars(snapshot.textContent || '');
    const [fontCss, baseCss] = await Promise.all([
      buildFontCssForSnapshot(snapshot, sortedChars),
      getBaseCssText(),
    ]);
    const styleText = fontCss ? baseCss + '\n' + fontCss : baseCss;
    dbg.W = W;
    dbg.H = H;
    dbg.chars = sortedChars.length;
    dbg.fontCss = fontCss.length;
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

    // PENTING: jangan andalkan penskalaan viewBox untuk membesarkan snapshot.
    // Di dalam SVG image, Chrome membulatkan advance glyph & lebar baris ke
    // satuan CSS/SVG (mis. font 20.9px -> 21px) lalu baru diskalakan viewBox,
    // sedangkan halaman live membulatkannya ke piksel device (20.9*1.375 ->
    // 29 device px). Selisih ~0.1px per glyph menumpuk jadi 2-3px di dasar
    // kolom (teks terlihat ngegeter/merapat tepat saat halaman berubah jadi
    // lembaran). Render 1:1 dengan piksel device: foreignObject seukuran
    // layoutW x layoutH (W * DPR asli), dan snapshot dibesarkan lewat CSS
    // zoom = realDpr supaya layout-nya ikut satuan device — hasilnya identik
    // dengan live. Kalau ukuran output lebih kecil dari layout (cap DPR),
    // gambar di-downscale saat digambar ke canvas.
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('xmlns', SVG_NS);
    svg.setAttribute('width', String(layoutW));
    svg.setAttribute('height', String(layoutH));
    svg.setAttribute('viewBox', `0 0 ${layoutW} ${layoutH}`);
    const fo = document.createElementNS(SVG_NS, 'foreignObject');
    fo.setAttribute('width', String(layoutW));
    fo.setAttribute('height', String(layoutH));
    const style = document.createElementNS(XHTML_NS, 'style');
    style.textContent = styleText;
    const root = document.createElementNS(XHTML_NS, 'div');
    root.setAttribute('style', `width:${W}px;height:${H}px;zoom:${realDpr};`);
    root.appendChild(clone);
    fo.appendChild(style);
    fo.appendChild(root);
    svg.appendChild(fo);

    const str = new XMLSerializer().serializeToString(svg);
    // NOTE: in Chromium, an SVG loaded from a blob: URL that contains a
    // foreignObject taints the drawing canvas (SecurityError on read/upload);
    // the identical SVG from a data: URL draws clean. Use data: always.
    const url =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(stripLoneSurrogates(str));
    const img = new Image();
    img.width = layoutW;
    img.height = layoutH;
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
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, layoutW, layoutH, 0, 0, outW, outH);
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
