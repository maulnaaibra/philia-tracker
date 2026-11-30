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

export function sanitizeBookHtml(html: string): string {
  if (!html) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return html;
  }

  try {
    const doc = new DOMParser().parseFromString(
      `<body>${html}</body>`,
      'text/html'
    );

    doc.body.querySelectorAll('*').forEach((el) => {
      if (BLOCKED_TAGS.has(el.tagName.toUpperCase())) {
        el.remove();
        return;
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

    return doc.body.innerHTML;
  } catch {
    return html;
  }
}
