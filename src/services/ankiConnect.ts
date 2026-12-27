import { bridgeAnkiConnect, hasPhiliaExtension } from '../lib/localBridge';
import { resolvePhiliaWordAudioUrl } from '../lib/philiaAudio';
import type { DictLookupEntry } from '../lib/yomitanDictStore';

export const DEFAULT_ANKI_CONNECT_URL = 'http://127.0.0.1:8765';
export const ANKI_MINING_CONFIG_KEY = 'philia_reader_anki_mining_v1';
export const ANKI_MINING_CONFIG_EVENT = 'philia:anki-mining-config';

const MAX_PICTURE_BYTES = 12 * 1024 * 1024;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MIN_AUDIO_BYTES = 128;
const KANJI_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

export type AnkiConnectionTransport = 'extension' | 'direct';

let lastAnkiTransport: AnkiConnectionTransport | null = null;

export function getLastAnkiTransport(): AnkiConnectionTransport | null {
  return lastAnkiTransport;
}

export type AnkiConnectErrorCode =
  | 'OFFLINE'
  | 'CORS'
  | 'AUTH'
  | 'MIXED_CONTENT'
  | 'TIMEOUT'
  | 'API_ERROR';

export class AnkiConnectError extends Error {
  code: AnkiConnectErrorCode;
  hint?: string;
  constructor(message: string, code: AnkiConnectErrorCode, hint?: string) {
    super(message);
    this.name = 'AnkiConnectError';
    this.code = code;
    this.hint = hint;
  }
}

export interface AnkiConnectClientOptions {
  url?: string;
  apiKey?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface AnkiNotePayload {
  deckName: string;
  modelName: string;
  fields: Record<string, string>;
  options?: {
    allowDuplicate?: boolean;
    duplicateScope?: 'deck' | 'collection';
    duplicateScopeOptions?: {
      deckName?: string;
      checkChildren?: boolean;
      checkAllModels?: boolean;
    };
  };
  tags?: string[];
}

export interface StoreMediaFileParams {
  filename: string;
  data?: string;
  url?: string;
  deleteExisting?: boolean;
}

export interface AnkiMiningConfig {
  enabled: boolean;
  url: string;
  apiKey: string;
  deckName: string;
  modelName: string;
  fieldMappings: Record<string, string>;
  cachedFields: string[];
  tags: string;
  allowDuplicate: boolean;
  includeAudio: boolean;
  includePicture: boolean;
  lastConnectedVersion: number | null;
}

export const DEFAULT_ANKI_MINING_CONFIG: AnkiMiningConfig = {
  enabled: false,
  url: DEFAULT_ANKI_CONNECT_URL,
  apiKey: '',
  deckName: '',
  modelName: '',
  fieldMappings: {},
  cachedFields: [],
  tags: 'philia-reader',
  allowDuplicate: false,
  includeAudio: true,
  includePicture: true,
  lastConnectedVersion: null,
};

export interface AnkiFieldTokenDef {
  token: string;
  label: string;
  description: string;
}

export const ANKI_FIELD_TOKENS: ReadonlyArray<AnkiFieldTokenDef> = [
  {
    token: '{expression}',
    label: 'Expression',
    description: 'Kata/kanji utama',
  },
  {
    token: '{reading}',
    label: 'Reading',
    description: 'Bacaan kana',
  },
  {
    token: '{furigana}',
    label: 'Furigana',
    description: 'Format Anki 漢字[かんじ]',
  },
  {
    token: '{glossary}',
    label: 'Glossary',
    description: 'Arti Jitendex JP-ID (HTML rapi)',
  },
  {
    token: '{sentence}',
    label: 'Sentence',
    description: 'Kalimat konteks polos',
  },
  {
    token: '{sentence-bold}',
    label: 'Sentence Bold',
    description: 'Kalimat dengan kata target <b>tebal</b>',
  },
  {
    token: '{translation}',
    label: 'Sentence Translation',
    description: 'Terjemahan kalimat (Sub Indo)',
  },
  {
    token: '{source-title}',
    label: 'Source Title',
    description: 'Judul novel / bab',
  },
  {
    token: '{picture}',
    label: 'Picture / GIF',
    description: 'Tag <img src="..."> (GIF tetap animasi)',
  },
  {
    token: '{audio}',
    label: 'Audio',
    description: 'Tag [sound:namafile.mp3]',
  },
];

export interface AnkiMinePayload {
  entry: DictLookupEntry;
  matchedText?: string;
  sentence?: string;
  sentenceTranslation?: string;
  sourceTitle?: string;
  pictureSrc?: string;
}

export interface AnkiMediaUploadResult {
  tag: string;
  filename?: string;
  warning?: string;
}

export interface AnkiMineResult {
  noteId: number;
  warnings: string[];
  pictureFilename?: string;
  audioFilename?: string;
}

interface AnkiRpcEnvelope<T> {
  result: T;
  error: string | null;
}

function normalizeUrl(raw?: string): string {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '');
  return cleaned || DEFAULT_ANKI_CONNECT_URL;
}

function getCurrentOrigin(): string {
  if (typeof window === 'undefined') return 'https://philiatracker.my.id';
  return window.location.origin || 'https://philiatracker.my.id';
}

function classifyAnkiError(err: unknown, url: string): AnkiConnectError {
  if (err instanceof AnkiConnectError) return err;

  const raw = err instanceof Error ? err.message : String(err ?? '');
  const status = (err as { status?: number } | null)?.status;

  if (err instanceof Error && err.name === 'AbortError') {
    return new AnkiConnectError(
      'Koneksi ke AnkiConnect melewati batas waktu (timeout).',
      'TIMEOUT',
      'Pastikan Anki Desktop sedang terbuka dan tidak sedang hang/modal dialog.'
    );
  }

  if (status === 403 || /cors|origin|forbidden/i.test(raw)) {
    return new AnkiConnectError(
      `Origin ${getCurrentOrigin()} ditolak oleh AnkiConnect.`,
      'CORS',
      `Tambahkan "${getCurrentOrigin()}" ke "webCorsOriginList" di pengaturan add-on AnkiConnect (kode 2055492159), lalu restart Anki.`
    );
  }

  if (/api\s*key|valid\s*api\s*key|unauthorized/i.test(raw) || status === 401) {
    return new AnkiConnectError(
      'API Key AnkiConnect tidak valid atau dibutuhkan.',
      'AUTH',
      'Cocokkan kolom API Key di tab Anki dengan nilai "apiKey" pada konfigurasi add-on AnkiConnect.'
    );
  }

  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    url.startsWith('http://') &&
    !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(url)
  ) {
    return new AnkiConnectError(
      'Halaman HTTPS tidak diizinkan memanggil endpoint HTTP eksternal (mixed content).',
      'MIXED_CONTENT',
      'Gunakan URL https:// atau akses AnkiConnect lokal di http://127.0.0.1:8765.'
    );
  }

  if (raw && !/failed to fetch|networkerror|load failed|fetch/i.test(raw)) {
    return new AnkiConnectError(raw, 'API_ERROR');
  }

  return new AnkiConnectError(
    'Tidak dapat terhubung ke AnkiConnect.',
    'OFFLINE',
    `Pastikan Anki Desktop terbuka, add-on AnkiConnect (2055492159) terpasang, dan "${getCurrentOrigin()}" sudah ada di webCorsOriginList.`
  );
}

function isLoopbackAnkiUrl(url: string): boolean {
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url);
}

async function invokeAnkiConnect<T>(
  action: string,
  params: Record<string, unknown> = {},
  options: AnkiConnectClientOptions = {}
): Promise<T> {
  const url = normalizeUrl(options.url);
  const timeoutMs = Math.min(8000, Math.max(1500, options.timeoutMs ?? 7000));
  const apiKey = options.apiKey?.trim();

  if (options.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  let rawText: string | null = null;
  let transportErr: unknown = null;

  // Priority 1: Always route loopback AnkiConnect through Philia Extension Bridge
  // when installed so users never need manual webCorsOriginList setup.
  if (isLoopbackAnkiUrl(url) && (await hasPhiliaExtension())) {
    const bridged = await bridgeAnkiConnect(
      { url, action, params, apiKey },
      timeoutMs
    );
    if (bridged) {
      if (bridged.ok) {
        if (bridged.status && bridged.status >= 400) {
          const bErr = new Error(`HTTP ${bridged.status}`) as Error & {
            status?: number;
          };
          bErr.status = bridged.status;
          throw classifyAnkiError(bErr, url);
        }
        lastAnkiTransport = 'extension';
        rawText = bridged.text ?? '';
      } else {
        transportErr = new Error(bridged.error || 'Gagal menghubungi AnkiConnect via Extension Bridge');
        if (/abort|timeout/i.test(String(bridged.error || ''))) {
          throw new AnkiConnectError(
            'Koneksi ke AnkiConnect melewati batas waktu (timeout).',
            'TIMEOUT',
            'Pastikan Anki Desktop sedang terbuka dan tidak sedang hang/modal dialog.'
          );
        }
      }
    }
  }

  // Priority 2 (Fallback): Direct browser fetch only if Extension Bridge is unavailable
  if (rawText === null && transportErr === null) {
    const payloadObj: Record<string, unknown> = {
      action,
      version: 6,
      params,
    };
    if (apiKey) {
      payloadObj.key = apiKey;
    }
    const body = JSON.stringify(payloadObj);
    const headers = { 'Content-Type': 'application/json' };

    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });
      if (!res.ok) {
        const httpErr = new Error(`HTTP ${res.status}`) as Error & { status?: number };
        httpErr.status = res.status;
        throw httpErr;
      }
      lastAnkiTransport = 'direct';
      rawText = await res.text();
    } catch (err) {
      if (options.signal?.aborted && !timedOut) {
        throw err;
      }
      transportErr = err;
    } finally {
      globalThis.clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  if (rawText === null) {
    throw classifyAnkiError(transportErr, url);
  }

  let parsed: AnkiRpcEnvelope<T>;
  try {
    parsed = JSON.parse(rawText) as AnkiRpcEnvelope<T>;
  } catch {
    throw new AnkiConnectError(
      'Respons dari port AnkiConnect bukan JSON valid.',
      'API_ERROR',
      'Pastikan port 8765 tidak sedang dipakai aplikasi lain.'
    );
  }

  if (parsed.error) {
    throw classifyAnkiError(new Error(parsed.error), url);
  }
  return parsed.result;
}

export async function version(options?: AnkiConnectClientOptions): Promise<number> {
  return invokeAnkiConnect<number>('version', {}, options);
}

export async function deckNames(options?: AnkiConnectClientOptions): Promise<string[]> {
  return invokeAnkiConnect<string[]>('deckNames', {}, options);
}

export async function modelNames(options?: AnkiConnectClientOptions): Promise<string[]> {
  return invokeAnkiConnect<string[]>('modelNames', {}, options);
}

export async function modelFieldNames(
  modelName: string,
  options?: AnkiConnectClientOptions
): Promise<string[]> {
  return invokeAnkiConnect<string[]>('modelFieldNames', { modelName }, options);
}

export async function canAddNotes(
  notes: AnkiNotePayload[],
  options?: AnkiConnectClientOptions
): Promise<boolean[]> {
  return invokeAnkiConnect<boolean[]>('canAddNotes', { notes }, options);
}

export async function storeMediaFile(
  params: StoreMediaFileParams,
  options?: AnkiConnectClientOptions
): Promise<string> {
  const payload: Record<string, unknown> = {
    filename: params.filename,
    deleteExisting: params.deleteExisting ?? true,
  };
  if (params.data) {
    payload.data = params.data;
  } else if (params.url) {
    payload.url = params.url;
  } else {
    throw new AnkiConnectError('storeMediaFile membutuhkan data base64 atau url.', 'API_ERROR');
  }
  return invokeAnkiConnect<string>('storeMediaFile', payload, {
    ...options,
    timeoutMs: Math.min(8000, options?.timeoutMs ?? 7500),
  });
}

export async function addNote(
  note: AnkiNotePayload,
  options?: AnkiConnectClientOptions
): Promise<number> {
  const id = await invokeAnkiConnect<number | null>('addNote', { note }, options);
  if (typeof id !== 'number') {
    throw new AnkiConnectError(
      'AnkiConnect menolak menambahkan kartu (kemungkinan duplikat atau field utama kosong).',
      'API_ERROR'
    );
  }
  return id;
}

export function loadAnkiMiningConfig(): AnkiMiningConfig {
  try {
    const raw = localStorage.getItem(ANKI_MINING_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_ANKI_MINING_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AnkiMiningConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      url:
        typeof parsed.url === 'string' && parsed.url.trim()
          ? parsed.url.trim()
          : DEFAULT_ANKI_CONNECT_URL,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      deckName: typeof parsed.deckName === 'string' ? parsed.deckName : '',
      modelName: typeof parsed.modelName === 'string' ? parsed.modelName : '',
      fieldMappings:
        parsed.fieldMappings && typeof parsed.fieldMappings === 'object'
          ? (parsed.fieldMappings as Record<string, string>)
          : {},
      cachedFields: Array.isArray(parsed.cachedFields)
        ? parsed.cachedFields.filter((f): f is string => typeof f === 'string')
        : [],
      tags:
        typeof parsed.tags === 'string'
          ? parsed.tags
          : DEFAULT_ANKI_MINING_CONFIG.tags,
      allowDuplicate: Boolean(parsed.allowDuplicate),
      includeAudio: parsed.includeAudio ?? true,
      includePicture: parsed.includePicture ?? true,
      lastConnectedVersion:
        typeof parsed.lastConnectedVersion === 'number'
          ? parsed.lastConnectedVersion
          : null,
    };
  } catch {
    return { ...DEFAULT_ANKI_MINING_CONFIG };
  }
}

export function saveAnkiMiningConfig(config: AnkiMiningConfig): void {
  try {
    localStorage.setItem(ANKI_MINING_CONFIG_KEY, JSON.stringify(config));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ANKI_MINING_CONFIG_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

export function parseAnkiTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,;\n]+/)
        .map((t) => t.trim().replace(/\s+/g, '_'))
        .filter(Boolean)
    )
  );
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats expression + reading into Anki bracket furigana syntax,
 * stripping shared okurigana prefix/suffix so e.g. 食べる + たべる -> 食[た]べる.
 */
export function buildAnkiFurigana(expression: string, reading?: string): string {
  const expr = expression.trim();
  const read = (reading ?? '').trim();
  if (!expr) return '';
  if (!read || read === expr || !KANJI_RE.test(expr)) {
    return expr;
  }

  let prefixLen = 0;
  while (
    prefixLen < expr.length &&
    prefixLen < read.length &&
    expr[prefixLen] === read[prefixLen]
  ) {
    prefixLen += 1;
  }

  let exprEnd = expr.length;
  let readEnd = read.length;
  while (
    exprEnd > prefixLen &&
    readEnd > prefixLen &&
    expr[exprEnd - 1] === read[readEnd - 1]
  ) {
    exprEnd -= 1;
    readEnd -= 1;
  }

  const prefix = expr.slice(0, prefixLen);
  const exprCore = expr.slice(prefixLen, exprEnd);
  const readCore = read.slice(prefixLen, readEnd);
  const suffix = expr.slice(exprEnd);

  if (!exprCore || !readCore) {
    return `${expr}[${read}]`;
  }
  return `${prefix}${exprCore}[${readCore}]${suffix}`;
}

const GLOSSARY_TAG_SYNONYMS: Record<string, string> = {
  'adj-i': 'adjektiva-i',
  'adjektiva-i': 'adjektiva-i',
  'adj-na': 'adjektiva-na',
  'adjektiva-na': 'adjektiva-na',
  n: 'nomina',
  nomina: 'nomina',
  v1: 'verba',
  v5: 'verba',
  vk: 'verba',
  vs: 'verba',
  verba: 'verba',
  adv: 'adverbia',
  adverbia: 'adverbia',
  prt: 'partikel',
  partikel: 'partikel',
};

function dedupeLabelList(labels: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of labels) {
    const clean = raw.trim();
    if (!clean) continue;
    const norm = clean.toLowerCase().replace(/\s+/g, ' ');
    const key = GLOSSARY_TAG_SYNONYMS[norm] ?? norm;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * Pure vertical, single-column HTML serializer for Anki {glossary} field.
 * Zero flex/grid/Tailwind classes so Note Types can never collapse entries side-by-side.
 */
export function formatGlossaryHtml(entry: DictLookupEntry): string {
  const blocks: string[] = [];

  if (entry.display) {
    for (const info of entry.display.info) {
      const label = info.label ? `<b>${escapeHtml(info.label)}:</b> ` : '';
      blocks.push(
        `<div class="philia-concept" style="display:block; margin-bottom:8px;">${label}${escapeHtml(info.text)}</div>`
      );
    }

    const items: string[] = [];
    for (const sense of entry.display.senses) {
      const uniqueTags = dedupeLabelList(sense.tags);
      const tagPrefix =
        uniqueTags.length > 0
          ? `<i>(${uniqueTags.map(escapeHtml).join(', ')})</i> `
          : '';
      const glossText = sense.glosses.map(escapeHtml).join('; ');
      const subBlocks: string[] = [];

      if (tagPrefix || glossText) {
        subBlocks.push(`<div style="display:block;">${tagPrefix}${glossText}</div>`);
      }
      for (const note of sense.notes) {
        const label = note.label ? `<b>${escapeHtml(note.label)}:</b> ` : '';
        subBlocks.push(
          `<div style="display:block; font-size:0.9em; opacity:0.82; margin-top:2px;">${label}${escapeHtml(note.text)}</div>`
        );
      }
      for (const ex of sense.examples) {
        const tr = ex.id ? `<div style="display:block; opacity:0.8;">${escapeHtml(ex.id)}</div>` : '';
        subBlocks.push(
          `<div style="display:block; font-size:0.9em; margin-top:3px; padding-left:8px; border-left:2px solid rgba(128,128,128,0.4);">${escapeHtml(ex.ja)}${tr}</div>`
        );
      }
      if (subBlocks.length > 0) {
        items.push(`<li style="display:list-item; margin-bottom:6px;">${subBlocks.join('')}</li>`);
      }
    }

    if (items.length > 0) {
      blocks.push(
        `<ol style="display:block; margin:0; padding-left:20px; list-style-position:outside;">${items.join('')}</ol>`
      );
    }

    for (const note of entry.display.notes) {
      const label = note.label ? `<b>${escapeHtml(note.label)}:</b> ` : '';
      blocks.push(
        `<div style="display:block; font-size:0.9em; opacity:0.82; margin-top:6px;">${label}${escapeHtml(note.text)}</div>`
      );
    }

    for (const ex of entry.display.examples) {
      const tr = ex.id ? `<div style="display:block; opacity:0.8;">${escapeHtml(ex.id)}</div>` : '';
      blocks.push(
        `<div style="display:block; font-size:0.9em; margin-top:4px; padding-left:8px; border-left:2px solid rgba(128,128,128,0.4);">${escapeHtml(ex.ja)}${tr}</div>`
      );
    }
  } else if (entry.glossary.length > 0) {
    const items = entry.glossary
      .map((g) => `<li style="display:list-item; margin-bottom:6px;">${escapeHtml(g)}</li>`)
      .join('');
    blocks.push(
      `<ol style="display:block; margin:0; padding-left:20px; list-style-position:outside;">${items}</ol>`
    );
  }

  if (blocks.length === 0) return '';
  return `<div style="display:block; text-align:left; line-height:1.55;">${blocks.join('\n')}</div>`;
}

export function formatSentenceBoldHtml(sentence: string, targetWord: string): string {
  const s = sentence.trim();
  if (!s) return '';
  const target = targetWord.trim();
  if (!target) return escapeHtml(s);

  const idx = s.indexOf(target);
  if (idx < 0) return escapeHtml(s);

  const before = escapeHtml(s.slice(0, idx));
  const hit = escapeHtml(s.slice(idx, idx + target.length));
  const after = escapeHtml(s.slice(idx + target.length));
  return `${before}<b>${hit}</b>${after}`;
}

export function autoMapAnkiFields(fieldNames: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const hasExplicitBoldSentence = fieldNames.some((f) =>
    /sentence.*(bold|hl|highlight)|bold.*sentence/i.test(f)
  );
  const hasExplicitGlossaryField = fieldNames.some(
    (fn) =>
      /(glossary|meaning|definition|arti|definisi)/i.test(
        fn.replace(/[\s_-]+/g, '')
      ) ||
      fn.trim().toLowerCase() === 'back' ||
      /意味/.test(fn)
  );

  for (const field of fieldNames) {
    const f = field.trim();
    const lower = f.toLowerCase();
    const compact = lower.replace(/[\s_-]+/g, '');

    if (/furigana|furi/.test(compact) && !/sentence/.test(compact)) {
      mapping[field] = '{furigana}';
    } else if (
      /^(expression|word|vocab|vocabulary|term|kanji|front|kata|lemma|targetword)$/.test(
        compact
      ) ||
      /単語|見出し|言葉|語彙/.test(f)
    ) {
      mapping[field] = '{expression}';
    } else if (
      /^(reading|kana|yomi|pronunciation|bacaan|hiragana)$/.test(compact) ||
      /読み|仮名|ふりがな/.test(f)
    ) {
      mapping[field] = '{reading}';
    } else if (
      /sentence.*(translation|meaning|trans|indo|id)|terjemah.*kalimat|subindo/i.test(
        compact
      ) ||
      (hasExplicitGlossaryField &&
        /^(translation|terjemahan|sub|subtitletranslation)$/i.test(compact))
    ) {
      mapping[field] = '{translation}';
    } else if (
      /(glossary|meaning|definition|translation|arti|terjemah|definisi)/.test(compact) ||
      compact === 'back' ||
      /意味|訳/.test(f)
    ) {
      mapping[field] = '{glossary}';
    } else if (
      /sentence.*(bold|hl|highlight)|bold.*sentence/.test(lower)
    ) {
      mapping[field] = '{sentence-bold}';
    } else if (
      /(sentence|example|context|kalimat|contoh)/.test(compact) ||
      /例文|文脈|文/.test(f)
    ) {
      mapping[field] = hasExplicitBoldSentence ? '{sentence}' : '{sentence-bold}';
    } else if (
      /(picture|image|screenshot|img|snap|photo|gambar|ilustrasi)/.test(compact) ||
      /画像|写真/.test(f)
    ) {
      mapping[field] = '{picture}';
    } else if (
      /(audio|sound|voice|tts|suara)/.test(compact) ||
      /音声|発音/.test(f)
    ) {
      mapping[field] = '{audio}';
    } else if (
      /(source|title|book|novel|chapter|sumber|judul|bab)/.test(compact) ||
      /出典|作品|タイトル/.test(f)
    ) {
      mapping[field] = '{source-title}';
    } else {
      mapping[field] = '';
    }
  }

  return mapping;
}

export function renderAnkiNoteFields(
  config: AnkiMiningConfig,
  payload: AnkiMinePayload,
  media: { pictureTag?: string; audioTag?: string } = {}
): Record<string, string> {
  const expression = (payload.entry.expression || payload.matchedText || '').trim();
  const reading = (payload.entry.reading || expression).trim();
  const furigana = buildAnkiFurigana(expression, reading);
  const glossary = formatGlossaryHtml(payload.entry);
  const sentencePlain = (payload.sentence ?? '').trim();
  const sentenceTranslation = (payload.sentenceTranslation ?? '').trim();
  const targetForBold =
    (payload.matchedText && sentencePlain.includes(payload.matchedText)
      ? payload.matchedText
      : expression) || '';
  const sentenceBold = formatSentenceBoldHtml(sentencePlain, targetForBold);
  const sourceTitle = (payload.sourceTitle ?? '').trim();

  const tokenValues: Record<string, string> = {
    '{expression}': expression,
    '{reading}': reading,
    '{furigana}': furigana,
    '{glossary}': glossary,
    '{sentence}': escapeHtml(sentencePlain),
    '{sentence-bold}': sentenceBold,
    '{translation}': escapeHtml(sentenceTranslation),
    '{sentence-translation}': escapeHtml(sentenceTranslation),
    '{source-title}': escapeHtml(sourceTitle),
    '{picture}': media.pictureTag ?? '',
    '{audio}': media.audioTag ?? '',
  };

  const fields: Record<string, string> = {};
  const fieldList =
    config.cachedFields.length > 0
      ? config.cachedFields
      : Object.keys(config.fieldMappings);

  for (const fieldName of fieldList) {
    const template = config.fieldMappings[fieldName] ?? '';
    if (!template) {
      fields[fieldName] = '';
      continue;
    }
    let out = template;
    for (const [token, val] of Object.entries(tokenValues)) {
      if (out.includes(token)) {
        out = out.split(token).join(val);
      }
    }
    fields[fieldName] = out.trim();
  }

  return fields;
}

function makeMediaFilename(prefix: string, ext: string): string {
  const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now()}-${rand}.${cleanExt}`;
}

function detectImageExt(mime: string, urlOrSrc: string): string {
  const m = mime.toLowerCase();
  if (m.includes('gif')) return 'gif';
  if (m.includes('webp')) return 'webp';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('png')) return 'png';
  if (m.includes('svg')) return 'svg';

  const pathMatch = urlOrSrc.split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i);
  if (pathMatch) {
    const e = pathMatch[1].toLowerCase();
    if (e === 'gif' || e === 'webp' || e === 'png' || e === 'jpg' || e === 'jpeg') {
      return e === 'jpeg' ? 'jpg' : e;
    }
  }
  return 'png';
}

function detectAudioExt(mime: string, url: string): string {
  const m = mime.toLowerCase();
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('webm')) return 'webm';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';

  const pathMatch = url.split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i);
  if (pathMatch) {
    const e = pathMatch[1].toLowerCase();
    if (['mp3', 'ogg', 'wav', 'm4a', 'webm', 'opus'].includes(e)) return e;
  }
  return 'mp3';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca blob media.'));
    reader.readAsDataURL(blob);
  });
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onAbort);
    }
  }
}

/**
 * Uploads an image or animated GIF directly to Anki media collection.
 * NEVER routes through <canvas> so .gif animations stay intact.
 * Emits <img> ONLY after storeMediaFile succeeds cleanly.
 */
export async function uploadPictureToAnki(
  pictureSrc: string,
  options?: AnkiConnectClientOptions
): Promise<AnkiMediaUploadResult> {
  const src = pictureSrc.trim();
  if (!src) return { tag: '' };

  try {
    // Direct data URI handling (preserves exact base64 bytes & .gif format)
    const dataUriMatch = src.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
    if (dataUriMatch) {
      const mime = dataUriMatch[1];
      const base64 = dataUriMatch[2].replace(/\s+/g, '');
      const estimatedBytes = Math.floor((base64.length * 3) / 4);
      if (estimatedBytes <= 0 || estimatedBytes > MAX_PICTURE_BYTES) {
        return { tag: '', warning: 'Gambar tidak valid atau terlalu besar (>12 MB), dilewati.' };
      }
      const ext = detectImageExt(mime, '');
      const filename = makeMediaFilename('philia', ext);
      const stored = await storeMediaFile({ filename, data: base64 }, { ...options, timeoutMs: 7500 });
      if (typeof stored !== 'string' || !stored.trim()) {
        return { tag: '', warning: 'Gagal menyimpan gambar ke Anki, dilewati.' };
      }
      return { tag: `<img src="${stored}">`, filename: stored };
    }

    // Fetch raw Blob with strict 5s timeout (preserves animated GIF bytes)
    const res = await fetchWithTimeout(src, 5000, options?.signal);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (
      blob.size <= 0 ||
      blob.size > MAX_PICTURE_BYTES ||
      /^(text\/|application\/json|application\/xml)/i.test(blob.type)
    ) {
      return { tag: '', warning: 'Gambar tidak valid atau terlalu besar (>12 MB), dilewati.' };
    }
    const ext = detectImageExt(blob.type, src);
    const filename = makeMediaFilename('philia', ext);
    const base64 = await blobToBase64(blob);
    const stored = await storeMediaFile({ filename, data: base64 }, { ...options, timeoutMs: 7500 });
    if (typeof stored !== 'string' || !stored.trim()) {
      return { tag: '', warning: 'Gagal menyimpan gambar/GIF ke Anki, dilewati.' };
    }
    return { tag: `<img src="${stored}">`, filename: stored };
  } catch {
    return {
      tag: '',
      warning: 'Gambar/GIF gagal diunduh atau disimpan, kartu tetap disimpan tanpa gambar.',
    };
  }
}

/**
 * Strictly validates audio bytes (>128 B, non-HTML/JSON) and ONLY emits
 * [sound:...] AFTER storeMediaFile confirms success — zero dead/gray play buttons.
 */
export async function uploadAudioToAnki(
  expression: string,
  reading: string | undefined,
  options?: AnkiConnectClientOptions
): Promise<AnkiMediaUploadResult> {
  const lookupController = new AbortController();
  const lookupTimer = globalThis.setTimeout(() => lookupController.abort(), 4500);
  let audioUrl: string | null = null;
  try {
    audioUrl = await resolvePhiliaWordAudioUrl(
      expression,
      reading,
      lookupController.signal
    );
  } catch {
    audioUrl = null;
  } finally {
    globalThis.clearTimeout(lookupTimer);
  }

  if (!audioUrl) {
    return { tag: '', warning: 'Audio pelafalan tidak tersedia, field audio dikosongkan.' };
  }

  try {
    const res = await fetchWithTimeout(audioUrl, 5000, options?.signal);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (
      blob.size < MIN_AUDIO_BYTES ||
      blob.size > MAX_AUDIO_BYTES ||
      /^(text\/|application\/json|application\/xml)/i.test(blob.type)
    ) {
      return { tag: '', warning: 'File audio tidak valid/kosong, field audio dikosongkan.' };
    }
    const ext = detectAudioExt(blob.type, audioUrl);
    const filename = makeMediaFilename('philia', ext);
    const base64 = await blobToBase64(blob);
    if (!base64) {
      return { tag: '', warning: 'Gagal memproses data audio, field audio dikosongkan.' };
    }
    const stored = await storeMediaFile(
      { filename, data: base64 },
      { ...options, timeoutMs: 7500 }
    );
    if (typeof stored !== 'string' || !stored.trim()) {
      return { tag: '', warning: 'Gagal menyimpan audio ke Anki, field audio dikosongkan.' };
    }
    return { tag: `[sound:${stored}]`, filename: stored };
  } catch {
    return {
      tag: '',
      warning: 'Audio gagal diunduh/disimpan ke Anki, field audio dikosongkan.',
    };
  }
}

export type CanAddStatus = 'can-add' | 'duplicate' | 'offline' | 'unconfigured';

/**
 * Lightweight, non-blocking duplicate check against AnkiConnect.
 * Never throws or spams console errors when Anki Desktop is closed.
 */
export async function checkCanAddAnkiNote(
  config: AnkiMiningConfig,
  payload: AnkiMinePayload,
  signal?: AbortSignal
): Promise<CanAddStatus> {
  if (!config.enabled || !config.deckName.trim() || !config.modelName.trim()) {
    return 'unconfigured';
  }
  const fields = renderAnkiNoteFields(config, payload);
  const firstFieldName = config.cachedFields[0] ?? Object.keys(fields)[0];
  if (!firstFieldName || !(fields[firstFieldName] ?? '').trim()) {
    return 'unconfigured';
  }
  if (config.allowDuplicate) {
    return 'can-add';
  }

  try {
    const res = await canAddNotes(
      [
        {
          deckName: config.deckName,
          modelName: config.modelName,
          fields,
          options: {
            allowDuplicate: false,
            duplicateScope: 'deck',
            duplicateScopeOptions: {
              deckName: config.deckName,
              checkChildren: false,
              checkAllModels: false,
            },
          },
          tags: parseAnkiTags(config.tags),
        },
      ],
      {
        url: config.url,
        apiKey: config.apiKey,
        timeoutMs: 4000,
        signal,
      }
    );
    if (!Array.isArray(res) || typeof res[0] !== 'boolean') {
      return 'offline';
    }
    return res[0] ? 'can-add' : 'duplicate';
  } catch {
    return 'offline';
  }
}

export async function mineEntryToAnki(
  config: AnkiMiningConfig,
  payload: AnkiMinePayload,
  opts?: { forceAllowDuplicate?: boolean; signal?: AbortSignal }
): Promise<AnkiMineResult> {
  if (!config.deckName.trim()) {
    throw new AnkiConnectError('Pilih Deck tujuan terlebih dahulu di Pengaturan Anki.', 'API_ERROR');
  }
  if (!config.modelName.trim()) {
    throw new AnkiConnectError('Pilih Note Type terlebih dahulu di Pengaturan Anki.', 'API_ERROR');
  }

  const clientOpts: AnkiConnectClientOptions = {
    url: config.url,
    apiKey: config.apiKey,
    timeoutMs: 7500,
    signal: opts?.signal,
  };

  const mappedValues = Object.values(config.fieldMappings);
  const wantsPicture =
    config.includePicture &&
    Boolean(payload.pictureSrc?.trim()) &&
    mappedValues.some((v) => v.includes('{picture}'));
  const wantsAudio =
    config.includeAudio &&
    mappedValues.some((v) => v.includes('{audio}'));

  const warnings: string[] = [];
  let pictureTag = '';
  let pictureFilename: string | undefined;
  let audioTag = '';
  let audioFilename: string | undefined;

  if (wantsPicture || wantsAudio) {
    const [picRes, audRes] = await Promise.all([
      wantsPicture && payload.pictureSrc
        ? uploadPictureToAnki(payload.pictureSrc, clientOpts)
        : Promise.resolve<AnkiMediaUploadResult>({ tag: '' }),
      wantsAudio
        ? uploadAudioToAnki(
            payload.entry.expression || payload.matchedText || '',
            payload.entry.reading,
            clientOpts
          )
        : Promise.resolve<AnkiMediaUploadResult>({ tag: '' }),
    ]);

    pictureTag = picRes.tag;
    pictureFilename = picRes.filename;
    if (picRes.warning) warnings.push(picRes.warning);

    audioTag = audRes.tag;
    audioFilename = audRes.filename;
    if (audRes.warning) warnings.push(audRes.warning);
  }

  const fields = renderAnkiNoteFields(config, payload, {
    pictureTag,
    audioTag,
  });

  const hasNonEmptyField = Object.values(fields).some((v) => v.trim().length > 0);
  if (!hasNonEmptyField) {
    throw new AnkiConnectError(
      'Belum ada field yang terpetakan. Buka Pengaturan → Anki lalu klik Auto-Map.',
      'API_ERROR'
    );
  }

  const allowDuplicate = Boolean(opts?.forceAllowDuplicate || config.allowDuplicate);

  const noteId = await addNote(
    {
      deckName: config.deckName,
      modelName: config.modelName,
      fields,
      options: {
        allowDuplicate,
        duplicateScope: 'deck',
        duplicateScopeOptions: {
          deckName: config.deckName,
          checkChildren: false,
          checkAllModels: false,
        },
      },
      tags: parseAnkiTags(config.tags),
    },
    clientOpts
  );

  return {
    noteId,
    warnings,
    pictureFilename,
    audioFilename,
  };
}
