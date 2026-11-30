/** Penerjemah otomatis DOM (ID → EN/JA) untuk teks yang belum diterjemahkan manual. */

const CACHE_KEY = 'immersiontrack_autotrans_v1';

type Cache = Record<string, string>;

let cache: Cache = {};
try {
  cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') as Cache;
} catch {
  cache = {};
}

function persist() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

const key = (lang: string, text: string) => `${lang}\u0000${text}`;

const SKIP = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'KBD',
  'svg',
  'SVG',
]);

function translatable(text: string) {
  const t = text.trim();
  if (t.length < 3) return false;
  if (!/[a-zA-Z]/.test(t)) return false;
  if (/^https?:\/\//i.test(t)) return false;
  return true;
}

async function request(text: string, lang: string) {
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx' +
    `&sl=id&tl=${lang}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  const data = (await res.json()) as unknown;
  const first = Array.isArray(data) ? (data[0] as unknown) : null;
  if (!Array.isArray(first)) return text;
  const out = (first as Array<Array<unknown>>)
    .map((c) => (Array.isArray(c) ? String(c[0] ?? '') : ''))
    .join('');
  return out || text;
}

export async function translateString(text: string, lang: string): Promise<string> {
  if (!translatable(text)) return text;
  const k = key(lang, text.trim());
  if (cache[k]) return cache[k];
  try {
    const out = await request(text, lang);
    if (out && out !== text) {
      cache[k] = out;
      persist();
    }
    return out;
  } catch {
    return text;
  }
}

let originals = new Map<Text, string>();
let attrOriginals = new Map<Element, Record<string, string>>();
let observer: MutationObserver | null = null;
let lang = 'id';
let queue: Array<() => Promise<void>> = [];
let running = 0;

function pump() {
  while (running < 5 && queue.length) {
    const task = queue.shift();
    if (!task) return;
    running += 1;
    void task().finally(() => {
      running -= 1;
      pump();
    });
  }
}

function push(task: () => Promise<void>) {
  queue.push(task);
  pump();
}

async function doText(node: Text) {
  const source = originals.get(node) ?? node.nodeValue ?? '';
  if (!originals.has(node)) originals.set(node, source);
  if (!translatable(source)) return;
  const out = await translateString(source, lang);
  if (out && out !== node.nodeValue && node.isConnected) {
    node.nodeValue = out;
  }
}

async function doAttr(el: Element, name: string) {
  const value = el.getAttribute(name);
  if (!value || !translatable(value)) return;
  const store = attrOriginals.get(el) ?? {};
  if (!(name in store)) {
    store[name] = value;
    attrOriginals.set(el, store);
  }
  const out = await translateString(value, lang);
  if (out && out !== value) el.setAttribute(name, out);
}

function scan(root: ParentNode) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const parent = (node as Text).parentElement;
    if (parent && !SKIP.has(parent.tagName)) {
      const textNode = node as Text;
      push(() => doText(textNode));
    }
    node = walker.nextNode();
  }
  if (root instanceof Element || root instanceof Document) {
    (root as ParentNode)
      .querySelectorAll('[placeholder],[title],[aria-label]')
      .forEach((el) => {
        ['placeholder', 'title', 'aria-label'].forEach((name) => {
          if (el.hasAttribute(name)) push(() => doAttr(el, name));
        });
      });
  }
}

export function installAutoTranslator(nextLang: string): void {
  if (nextLang === 'id') {
    uninstallAutoTranslator();
    return;
  }
  lang = nextLang;
  scan(document.body);
  if (!observer) {
    observer = new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        if (m.type === 'childList') {
          m.addedNodes.forEach((n) => {
            if (n.nodeType === Node.TEXT_NODE) {
              const t = n as Text;
              push(() => doText(t));
            } else if (n.nodeType === Node.ELEMENT_NODE) {
              scan(n as Element);
            }
          });
        } else if (m.type === 'characterData') {
          const t = m.target as Text;
          push(() => doText(t));
        }
      });
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
}

export function uninstallAutoTranslator(): void {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  queue = [];
  originals.forEach((src, node) => {
    if (node.isConnected && node.nodeValue !== src) node.nodeValue = src;
  });
  originals = new Map();
  attrOriginals.forEach((store, el) => {
    if (el.isConnected) {
      Object.entries(store).forEach(([name, v]) => el.setAttribute(name, v));
    }
  });
  attrOriginals = new Map();
}
