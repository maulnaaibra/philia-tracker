/**
 * Pembersih HTML untuk konten yang berasal dari berkas pengguna (EPUB/VN).
 * Tujuan: mencegah XSS dari berkas yang tidak dipercaya sebelum HTML
 * dimasukkan lewat dangerouslySetInnerHTML.
 */

const BLOCKED_TAGS = new Set([
  'SCRIPT',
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

const UNSAFE_URL = /^\s*(javascript|vbscript|data:text\/html|data:application\/xhtml)/i;
const SANITIZE_CACHE_MAX = 160;
const sanitizeCache = new Map<string, string>();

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
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
          return;
        }
        if (name === 'srcdoc') {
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
    return html;
  }
}
