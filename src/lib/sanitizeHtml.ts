/**
 * Pembersih HTML untuk konten yang berasal dari berkas pengguna (EPUB/VN).
 * Tujuan: mencegah XSS dari berkas yang tidak dipercaya sebelum HTML
 * dimasukkan lewat dangerouslySetInnerHTML.
 */

const BLOCKED_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'SVG',
  'IFRAME',
  'FRAME',
  'FRAMESET',
  'OBJECT',
  'EMBED',
  'APPLET',
  'FORM',
  'INPUT',
  'BUTTON',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'META',
  'LINK',
  'BASE',
]);

const UNSAFE_URL =
  /^\s*(javascript|vbscript|data:\s*text\/|data:\s*application\/xhtml|data:\s*image\/svg)/i;
const SAFE_CSS_URL =
  /^(?:#[A-Za-z0-9_-]+|data:\s*image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+)$/i;
const SANITIZE_CACHE_MAX = 160;
const sanitizeCache = new Map<string, string>();

/**
 * Pembersih CSS kustom pengguna sebelum disisipkan ke elemen <style>.
 * Mencegah breakout `</style>`, `@import`, CSS expression, serta eksfiltrasi
 * lewat `url(http...)` eksternal.
 */
export function sanitizeCustomCss(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let css = raw.slice(0, 8000);
  // Buang komentar agar trik pemecah keyword (mis. `</sty/**/le>`) gagal.
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // Cegah keluar dari tag <style> maupun memuat stylesheet eksternal.
  css = css.replace(/<\/?\s*style\b[^>]*>/gi, '');
  css = css.replace(/<\/?\s*style/gi, '');
  css = css.replace(/@import\b[^;]*(?:;|$)/gi, '');
  css = css.replace(/@charset\b[^;]*(?:;|$)/gi, '');
  // Buang vektor legacy JS/HTC di CSS.
  css = css.replace(/expression\s*\(/gi, 'invalid(');
  css = css.replace(/-moz-binding\s*:/gi, 'invalid:');
  css = css.replace(/behavior\s*:/gi, 'invalid:');
  css = css.replace(/(?:javascript|vbscript)\s*:/gi, 'invalid:');
  // Izinkan hanya fragment lokal (#id) atau data:image aman; blokir URL eksternal/SVG.
  css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (_full, _q, target) => {
    const cleanTarget = String(target || '').trim();
    if (SAFE_CSS_URL.test(cleanTarget)) {
      return `url("${cleanTarget}")`;
    }
    return 'none';
  });
  return css.trim();
}

export function sanitizeBookHtml(html: string): string {
  if (!html) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return html;
  }

  const cached = sanitizeCache.get(html);
  if (cached !== undefined) {
    return cached;
  }

  try {
    const doc = new DOMParser().parseFromString(
      `<body>${html}</body>`,
      'text/html'
    );

    doc.body.querySelectorAll('*').forEach((el) => {
      const upperTag = el.tagName.toUpperCase();
      if (BLOCKED_TAGS.has(upperTag)) {
        el.remove();
        return;
      }
      if (upperTag === 'IMG') {
        if (!el.getAttribute('loading')) {
          el.setAttribute('loading', 'lazy');
        }
        if (!el.getAttribute('decoding')) {
          el.setAttribute('decoding', 'async');
        }
      }
      Array.from(el.attributes).forEach((attr) => {
        const name = attr.name.toLowerCase();
        const value = attr.value;
        if (name.startsWith('on') || name === 'srcdoc' || name === 'style') {
          el.removeAttribute(attr.name);
          return;
        }
        if (
          (name === 'href' ||
            name === 'src' ||
            name === 'xlink:href' ||
            name === 'action') &&
          UNSAFE_URL.test(value)
        ) {
          el.removeAttribute(attr.name);
        }
      });
    });

    const sanitized = doc.body.innerHTML;
    if (sanitizeCache.size >= SANITIZE_CACHE_MAX) {
      const oldestKey = sanitizeCache.keys().next().value;
      if (oldestKey !== undefined) {
        sanitizeCache.delete(oldestKey);
      }
    }
    sanitizeCache.set(html, sanitized);
    return sanitized;
  } catch {
    // Fail-closed: jangan pernah mengembalikan HTML mentah bila parser gagal.
    return '';
  }
}
