/** Penerjemah otomatis DOM (ID → EN/JA) untuk teks yang belum diterjemahkan manual. */

import { supabase } from './supabase';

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
  'OPTION',
  'KBD',
  'svg',
  'SVG',
]);

const SKIP_SELECTOR =
  '[data-no-autotranslate], [data-reader-dict-popup], [aria-busy="true"], [role="progressbar"], [contenteditable="true"]';

function isSkippedElement(el: Element | null): boolean {
  if (!el) return true;
  if (SKIP.has(el.tagName)) return true;
  if (el.closest(SKIP_SELECTOR)) return true;
  return false;
}

function translatable(text: string) {
  const t = text.trim();
  if (t.length < 3) return false;
  if (!/[a-zA-Z]/.test(t)) return false;
  if (/^https?:\/\//i.test(t)) return false;
  // Do not rewrite live progress counters / percentages / file sizes
  if (/\b\d+\s*%/.test(t) || /\b\d+\s*(?:ms|s|kb|mb|gb)\b/i.test(t)) return false;
  return true;
}

async function fetchWithTimeout(url: string, timeoutMs = 4000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function requestGoogle(text: string, lang: string) {
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx' +
    `&sl=id&tl=${lang}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetchWithTimeout(url, 4000);
  if (!res.ok) throw new Error(`google ${res.status}`);
  const data = (await res.json()) as unknown;
  const first = Array.isArray(data) ? (data[0] as unknown) : null;
  if (!Array.isArray(first)) throw new Error('google shape');
  const out = (first as Array<Array<unknown>>)
    .map((c) => (Array.isArray(c) ? String(c[0] ?? '') : ''))
    .join('');
  if (!out || out === text) throw new Error('google empty');
  return out;
}

async function requestMyMemory(text: string, lang: string) {
  const url =
    'https://api.mymemory.translated.net/get?q=' +
    encodeURIComponent(text) +
    `&langpair=id|${encodeURIComponent(lang)}`;
  const res = await fetchWithTimeout(url, 4000);
  if (!res.ok) throw new Error(`mymemory ${res.status}`);
  const data = (await res.json()) as {
    responseData?: { translatedText?: string };
    responseStatus?: number | string;
  };
  const out = (data.responseData?.translatedText || '').trim();
  if (
    !out ||
    out === text ||
    /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE/i.test(out)
  ) {
    throw new Error('mymemory empty');
  }
  return out;
}

/**
 * Provider dicoba berurutan. Kalau satu kena limit/error, provider itu
 * dilewati sementara (10 menit) supaya tidak menghajar endpoint yang sama.
 */
const GOOGLE_COOLDOWN_MS = 10 * 60 * 1000;
const MYMEMORY_COOLDOWN_MS = 60 * 60 * 1000;

let deeplBlockedUntil = 0;
let googleBlockedUntil = 0;
let myMemoryBlockedUntil = 0;

type DeepLJob = {
  text: string;
  lang: string;
  resolve: (value: string | null) => void;
};

let deeplQueue: DeepLJob[] = [];
let deeplTimer: ReturnType<typeof setTimeout> | null = null;

/** Kumpulkan beberapa teks sebentar, lalu kirim satu request (hemat invocation). */
function scheduleDeepL(text: string, lang: string): Promise<string | null> {
  return new Promise((resolve) => {
    deeplQueue.push({ text, lang, resolve });
    if (deeplTimer) return;
    deeplTimer = setTimeout(() => {
      deeplTimer = null;
      void flushDeepL();
    }, 60);
  });
}

async function flushDeepL(): Promise<void> {
  if (!deeplQueue.length) return;
  const batchLang = deeplQueue[0].lang;
  const batch: DeepLJob[] = [];
  const rest: DeepLJob[] = [];
  let chars = 0;
  deeplQueue.forEach((job) => {
    const fits =
      job.lang === batchLang &&
      batch.length < 20 &&
      (batch.length === 0 || chars + job.text.length < 5000);
    if (fits) {
      batch.push(job);
      chars += job.text.length;
    } else {
      rest.push(job);
    }
  });
  deeplQueue = rest;
  if (deeplQueue.length) {
    deeplTimer = setTimeout(() => {
      deeplTimer = null;
      void flushDeepL();
    }, 60);
  }

  try {
    const texts = batch.map((job) => job.text);
    const { data, error } = await supabase.functions.invoke('translate', {
      body: { texts, lang: batchLang },
    });
    if (error) throw error;
    const list = (data as { translations?: string[] } | null)?.translations;
    if (!Array.isArray(list) || list.length !== texts.length) {
      throw new Error('bad batch');
    }
    batch.forEach((job, i) => job.resolve(list[i] ?? null));
  } catch {
    batch.forEach((job) => job.resolve(null));
  }
}

async function request(text: string, lang: string): Promise<string> {
  const now = Date.now();

  if (now > deeplBlockedUntil) {
    const out = await scheduleDeepL(text, lang);
    if (out !== null) return out;
    deeplBlockedUntil = Date.now() + 60 * 1000;
  }

  if (now > googleBlockedUntil) {
    try {
      return await requestGoogle(text, lang);
    } catch {
      googleBlockedUntil = Date.now() + GOOGLE_COOLDOWN_MS;
    }
  }

  if (now > myMemoryBlockedUntil) {
    try {
      return await requestMyMemory(text, lang);
    } catch {
      myMemoryBlockedUntil = Date.now() + MYMEMORY_COOLDOWN_MS;
    }
  }

  return text;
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
let lastWritten = new Map<Text, string>();
let attrOriginals = new Map<Element, Record<string, string>>();
let observer: MutationObserver | null = null;
let lang = 'id';
let runGen = 0;
let queue: Array<() => Promise<void>> = [];
let running = 0;

function pump() {
  while (running < 6 && queue.length) {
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
  // Cap backlog so rapid UI updates (e.g. dictionary import) never freeze the app
  if (queue.length > 150) return;
  queue.push(task);
  pump();
}

async function doText(node: Text, myGen: number) {
  if (myGen !== runGen || !node.isConnected) return;
  if (isSkippedElement(node.parentElement)) return;
  const current = node.nodeValue ?? '';
  // If we wrote this exact string ourselves, ignore the echo
  if (lastWritten.get(node) === current) return;
  // React legitimately updated this node's text; treat the new text as the source
  const source = current;
  originals.set(node, source);
  if (!translatable(source)) return;
  const out = await translateString(source, lang);
  // Abort if language changed, node unmounted, or React updated the text while in flight
  if (myGen !== runGen || !observer || !node.isConnected) return;
  if ((node.nodeValue ?? '') !== source) return;
  if (out && out !== source) {
    lastWritten.set(node, out);
    node.nodeValue = out;
  }
}

async function doAttr(el: Element, name: string, myGen: number) {
  if (myGen !== runGen || !el.isConnected || isSkippedElement(el)) return;
  const value = el.getAttribute(name);
  if (!value || !translatable(value)) return;
  const store = attrOriginals.get(el) ?? {};
  if (!(name in store)) {
    store[name] = value;
    attrOriginals.set(el, store);
  }
  const out = await translateString(value, lang);
  if (myGen !== runGen || !observer || !el.isConnected) return;
  if (el.getAttribute(name) !== value) return;
  if (out && out !== value) el.setAttribute(name, out);
}

function scan(root: ParentNode, myGen: number) {
  if (!root || myGen !== runGen) return;
  if (root instanceof Element && isSkippedElement(root)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const parent = (node as Text).parentElement;
    if (parent && !isSkippedElement(parent)) {
      const textNode = node as Text;
      push(() => doText(textNode, myGen));
    }
    node = walker.nextNode();
  }
  if (root instanceof Element || root instanceof Document) {
    (root as ParentNode)
      .querySelectorAll('[placeholder],[title],[aria-label]')
      .forEach((el) => {
        if (isSkippedElement(el)) return;
        ['placeholder', 'title', 'aria-label'].forEach((name) => {
          if (el.hasAttribute(name)) push(() => doAttr(el, name, myGen));
        });
      });
  }
}

export function installAutoTranslator(nextLang: string): void {
  if (nextLang === 'id') {
    uninstallAutoTranslator();
    return;
  }
  if (lang !== nextLang) {
    uninstallAutoTranslator();
  }
  lang = nextLang;
  const myGen = runGen;
  scan(document.body, myGen);
  if (!observer) {
    observer = new MutationObserver((mutations) => {
      if (myGen !== runGen) return;
      mutations.forEach((m) => {
        if (m.type === 'childList') {
          m.addedNodes.forEach((n) => {
            if (n.nodeType === Node.TEXT_NODE) {
              const t = n as Text;
              if (!isSkippedElement(t.parentElement)) {
                push(() => doText(t, myGen));
              }
            } else if (n.nodeType === Node.ELEMENT_NODE) {
              scan(n as Element, myGen);
            }
          });
        } else if (m.type === 'characterData') {
          const t = m.target as Text;
          if (!isSkippedElement(t.parentElement)) {
            push(() => doText(t, myGen));
          }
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
  runGen += 1;
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  queue = [];
  originals.forEach((src, node) => {
    if (node.isConnected && lastWritten.get(node) === node.nodeValue && node.nodeValue !== src) {
      node.nodeValue = src;
    }
  });
  originals = new Map();
  lastWritten = new Map();
  attrOriginals.forEach((store, el) => {
    if (el.isConnected) {
      Object.entries(store).forEach(([name, v]) => el.setAttribute(name, v));
    }
  });
  attrOriginals = new Map();
}
