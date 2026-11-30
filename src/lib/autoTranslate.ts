/**
 * Penerjemah otomatis DOM untuk teks yang belum punya terjemahan manual.
 * Hanya aktif saat bahasa selain Indonesia. Hasil disimpan di localStorage.
 */

const CACHE_KEY = 'immersiontrack_autotrans_v1';

type Cache = Record<string, string>;

let cache: Cache = {};
let saveTimer: ReturnType<typeof setTimeout> | null = null;

try {
  const raw = localStorage.getItem(CACHE_KEY);
  if (raw) cache = JSON.parse(raw) as Cache;
} catch {
  cache = {};
}

function persist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch {
      // storage full / unavailable
    }
  }, 800);
}

function cacheKey(lang: string, text: string) {
  return `${lang}\u0000${text}`;
}

function keepSpacing(original: string, translated: string) {
  const lead = original.match(/^\s*/)?.[0] ?? '';
  const trail = original.match(/\s*$/)?.[0] ?? '';
  return `${lead}${translated.trim()}${trail}`;
}

const ID_WORDS =
  /\b(dan|yang|untuk|dengan|dari|ini|itu|tidak|sudah|belum|bisa|akan|pada|juga|atau|agar|kamu|saya|aku|kita|semua|masih|lebih|sangat|tanpa|dalam|adalah|oleh|saat|setelah|sebelum|hari|jam|menit|detik|sesi|kartu|target|level|tahap|catat|riwayat|pengaturan|simpan|hapus|ubah|masuk|daftar|keluar|media|judul|tanggal|durasi|kategori|pilih|cari|lihat|buka|tutup|aktif|rasio|rekor|terbaik|bulan|minggu|tahun|dasar|pemula|menengah|mahir|lancar|grafik|peringkat|aktivitas|catatan|jumlah|rata|total|progres|konsistensi|pelajar|belajar|bahasa|kata|mingguan|harian|perangkat|koneksi|sinkron|unggah|unduh|berhasil|gagal|sedang|waktu)\b/i;

function looksIndonesian(text: string): boolean {
  return ID_WORDS.test(text);
}

function looksTranslatable(text: string) {
  const t = text.trim();
  if (t.length < 3) return false;
  if (!/[a-zA-Z]/.test(t)) return false;
  if (/^https?:\/\//i.test(t)) return false;
  if (/^[\d\s.,%:/+-]+$/.test(t)) return false;
  return true;
}

async function requestTranslation(text: string, lang: string): Promise<string> {
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx' +
    `&sl=id&tl=${lang}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`translate ${res.status}`);
  const data = (await res.json()) as unknown;
  const first = Array.isArray(data) ? (data[0] as unknown) : null;
  if (!Array.isArray(first)) return text;
  const parts = (first as Array<Array<unknown>>)
    .map((chunk) => (Array.isArray(chunk) ? String(chunk[0] ?? '') : ''))
    .join('');
  return parts || text;
}

export async function translateString(text: string, lang: string): Promise<string> {
  if (!looksTranslatable(text) || !looksIndonesian(text)) return text;
  const k = cacheKey(lang, text.trim());
  if (cache[k]) return keepSpacing(text, cache[k]);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const translated = await requestTranslation(text, lang);
      if (translated && translated !== text) {
        cache[k] = translated;
        persist();
      }
      return keepSpacing(text, translated);
    } catch {
      if (attempt === 0) await new Promise((r) => setTimeout(r, 900));
    }
  }
  return text;
}

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'KBD',
  'SVG',
  'PATH',
]);

let originals = new Map<Node, string>();
let originalAttrs = new Map<Element, Record<string, string>>();
let observer: MutationObserver | null = null;
let currentLang = 'id';
let queue: Array<() => Promise<void>> = [];
let running = 0;
let scheduled = false;

const CONCURRENCY = 5;

function enqueue(task: () => Promise<void>) {
  queue.push(task);
  pump();
}

function pump() {
  while (running < CONCURRENCY && queue.length > 0) {
    const task = queue.shift();
    if (!task) break;
    running += 1;
    void task().finally(() => {
      running -= 1;
      pump();
    });
  }
}

async function translateTextNode(node: Text) {
  const original = originals.get(node) ?? node.nodeValue ?? '';
  if (!originals.has(node)) originals.set(node, original);
  if (!looksTranslatable(original)) return;
  const translated = await translateString(original, currentLang);
  if (translated && translated !== (node.nodeValue ?? '') && node.isConnected) {
    node.nodeValue = translated;
  }
}

async function translateAttr(el: Element, attr: string) {
  const value = el.getAttribute(attr);
  if (!value || !looksTranslatable(value)) return;
  const stored = originalAttrs.get(el) ?? {};
  if (!(attr in stored)) {
    stored[attr] = value;
    originalAttrs.set(el, stored);
  }
  const translated = await translateString(value, currentLang);
  if (translated && translated !== value) el.setAttribute(attr, translated);
}

function scan(root: ParentNode) {
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.closest('[data-no-i18n]')) return NodeFilter.FILTER_REJECT;
        const value = node.nodeValue ?? '';
        if (!looksTranslatable(value)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let node = walker.nextNode();
    while (node) {
      const textNode = node as Text;
      enqueue(() => translateTextNode(textNode));
      node = walker.nextNode();
    }

    if (root instanceof Element || root instanceof Document) {
      const attrEls = (root as ParentNode).querySelectorAll(
        '[placeholder],[title],[aria-label]'
      );
      attrEls.forEach((el) => {
        ['placeholder', 'title', 'aria-label'].forEach((attr) => {
          if (el.hasAttribute(attr)) enqueue(() => translateAttr(el, attr));
        });
      });
    }
  } catch {
    // ignore DOM errors
  }
}

export function installAutoTranslator(lang: string): void {
  if (lang === 'id') {
    uninstallAutoTranslator();
    return;
  }
  currentLang = lang;

  if (!observer) {
    scan(document.body);
    observer = new MutationObserver((mutations) => {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        mutations.forEach((mutation) => {
          if (mutation.type === 'childList') {
            mutation.addedNodes.forEach((n) => {
              if (n.nodeType === Node.TEXT_NODE) {
                const textNode = n as Text;
                enqueue(() => translateTextNode(textNode));
              } else if (n.nodeType === Node.ELEMENT_NODE) {
                scan(n as Element);
              }
            });
          } else if (mutation.type === 'characterData') {
            const target = mutation.target as Text;
            const stored = originals.get(target);
            const now = target.nodeValue ?? '';
            if (stored !== undefined && now !== stored) {
              // React menulis ulang teks asli → terjemahkan lagi
              enqueue(() => translateTextNode(target));
            }
          }
        });
      }, 120);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  } else {
    // bahasa berubah: paksa scan ulang dengan cache baru
    scan(document.body);
  }
}

export function uninstallAutoTranslator(): void {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  queue = [];
  originals.forEach((original, node) => {
    if (node.isConnected && (node as Text).nodeValue !== original) {
      (node as Text).nodeValue = original;
    }
  });
  originals = new Map();
  originalAttrs.forEach((attrs, el) => {
    if (el.isConnected) {
      Object.entries(attrs).forEach(([attr, value]) => el.setAttribute(attr, value));
    }
  });
  originalAttrs = new Map();
}
