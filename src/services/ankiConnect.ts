import {
  bridgeAnkiConnect,
  bridgeAnkiStoreMediaFromUrl,
  hasPhiliaExtension,
} from '../lib/localBridge';
import { fetchPhiliaAudioSources } from '../lib/philiaAudio';
import type { DictLookupEntry } from '../lib/yomitanDictStore';

export const DEFAULT_ANKI_CONNECT_URL = 'http://127.0.0.1:8765';
export const ANKI_MINING_CONFIG_KEY = 'philia_reader_anki_mining_v1';
export const ANKI_MINING_CONFIG_EVENT = 'philia:anki-mining-config';

const MAX_PICTURE_BYTES = 16 * 1024 * 1024;
const MAX_AUDIO_BYTES = 16 * 1024 * 1024;
const MIN_AUDIO_BYTES = 128;
export const JPOD101_PLACEHOLDER_MD5 = '7e2c2f954ef6051373ba916f000168dc';
export const JPOD101_PLACEHOLDER_BYTES = 52288;
const DUMMY_TEST_MP3_BASE64 =
  '//uQxAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAACcQCA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAA//uQxAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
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
  includeSentenceAudio: boolean;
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
  includeSentenceAudio: true,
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
    label: 'Word Audio',
    description: 'Audio kata [sound:namafile.mp3]',
  },
  {
    token: '{sentence-audio}',
    label: 'Sentence Audio',
    description: 'Audio kalimat [sound:namafile.mp3]',
  },
];

export interface AnkiMinePayload {
  entry: DictLookupEntry;
  matchedText?: string;
  sentence?: string;
  sentenceTranslation?: string;
  sourceTitle?: string;
  pictureSrc?: string;
  audioSrc?: string;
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
  sentenceAudioFilename?: string;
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
  const timeoutCap = action === 'storeMediaFile' ? 18000 : 10000;
  const timeoutMs = Math.min(timeoutCap, Math.max(1500, options.timeoutMs ?? 7000));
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
  const safeName = sanitizeFilename(params.filename);
  const payload: Record<string, unknown> = {
    filename: safeName,
    deleteExisting: params.deleteExisting ?? true,
  };
  let transportHint = 'data';
  if (params.data) {
    const pureBase64 = stripBase64Prefix(params.data);
    if (!pureBase64) {
      throw new AnkiConnectError('Data base64 media tidak valid atau kosong.', 'API_ERROR');
    }
    payload.data = pureBase64;
  } else if (params.url) {
    transportHint = 'url';
    payload.url = params.url;
  } else {
    throw new AnkiConnectError('storeMediaFile membutuhkan data base64 atau url.', 'API_ERROR');
  }
  ankiLog('storeMediaFile:request', {
    filename: safeName,
    mode: transportHint,
    base64Length: typeof payload.data === 'string' ? payload.data.length : undefined,
    url: typeof payload.url === 'string' ? payload.url : undefined,
  });
  try {
    const result = await invokeAnkiConnect<string>('storeMediaFile', payload, {
      ...options,
      timeoutMs: Math.min(18000, options?.timeoutMs ?? 15000),
    });
    ankiLog('storeMediaFile:response', {
      filename: safeName,
      result,
      error: null,
      transport: getLastAnkiTransport(),
    });
    return typeof result === 'string' ? result.trim() : '';
  } catch (err) {
    ankiError('storeMediaFile:error', {
      filename: safeName,
      mode: transportHint,
      error: err instanceof Error ? err.message : String(err),
      transport: getLastAnkiTransport(),
    });
    throw err;
  }
}

export async function testAnkiStoreMediaFile(
  config: Pick<AnkiMiningConfig, 'url' | 'apiKey'>
): Promise<{
  ok: boolean;
  filename?: string;
  bytes: number;
  verified?: boolean;
  error?: string;
  transport?: AnkiConnectionTransport | null;
}> {
  const filename = makeMediaFilename('philia-test-audio', 'mp3');
  const approxBytes = Math.floor((DUMMY_TEST_MP3_BASE64.length * 3) / 4);
  const opts = { url: config.url, apiKey: config.apiKey, timeoutMs: 10000 };
  try {
    const stored = await storeMediaFile(
      { filename, data: DUMMY_TEST_MP3_BASE64, deleteExisting: true },
      opts
    );
    if (!stored) {
      return {
        ok: false,
        bytes: approxBytes,
        error: 'AnkiConnect mengembalikan nama file kosong.',
        transport: getLastAnkiTransport(),
      };
    }
    let verified = false;
    try {
      const retrieved = await invokeAnkiConnect<string | false>(
        'retrieveMediaFile',
        { filename: stored },
        opts
      );
      verified = typeof retrieved === 'string' && retrieved.length > 100;
    } catch {
      verified = false;
    }
    try {
      await invokeAnkiConnect<null>('deleteMediaFile', { filename: stored }, opts);
    } catch {
      // ignore cleanup failure
    }
    return {
      ok: true,
      filename: stored,
      bytes: approxBytes,
      verified,
      transport: getLastAnkiTransport(),
    };
  } catch (err) {
    return {
      ok: false,
      bytes: approxBytes,
      error: err instanceof Error ? err.message : String(err),
      transport: getLastAnkiTransport(),
    };
  }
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
      fieldMappings: sanitizeAnkiFieldMappings(
        parsed.fieldMappings && typeof parsed.fieldMappings === 'object'
          ? (parsed.fieldMappings as Record<string, string>)
          : {}
      ),
      cachedFields: Array.isArray(parsed.cachedFields)
        ? parsed.cachedFields.filter((f): f is string => typeof f === 'string')
        : [],
      tags:
        typeof parsed.tags === 'string'
          ? parsed.tags
          : DEFAULT_ANKI_MINING_CONFIG.tags,
      allowDuplicate: Boolean(parsed.allowDuplicate),
      includeAudio: parsed.includeAudio ?? true,
      includeSentenceAudio: parsed.includeSentenceAudio ?? true,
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
    const sanitized: AnkiMiningConfig = {
      ...config,
      fieldMappings: sanitizeAnkiFieldMappings(config.fieldMappings),
    };
    localStorage.setItem(ANKI_MINING_CONFIG_KEY, JSON.stringify(sanitized));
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

const SENTENCE_TERMINATOR_RE = /[。！？!?\n｡」』]/;
const SENTENCE_CLOSER_RE = /[」』）》"'”’]/;

export interface SentenceSegment {
  start: number;
  end: number;
  text: string;
}

/**
 * Memecah teks menjadi kalimat berdasarkan 。！？!? , baris baru, dan 」』.
 * Tanda kutip penutup yang menempel langsung setelah terminator ikut ke kalimat itu.
 */
export function splitSentenceSegments(text: string): SentenceSegment[] {
  const segs: SentenceSegment[] = [];
  let start = 0;
  let i = 0;
  const push = (end: number) => {
    const raw = text.slice(start, end);
    const trimmed = raw.trim();
    if (trimmed) {
      const lead = raw.length - raw.trimStart().length;
      segs.push({
        start: start + lead,
        end: start + lead + trimmed.length,
        text: trimmed,
      });
    }
  };
  while (i < text.length) {
    if (SENTENCE_TERMINATOR_RE.test(text[i])) {
      let end = i + 1;
      if (text[i] !== '\n') {
        while (end < text.length && SENTENCE_CLOSER_RE.test(text[end])) end += 1;
      }
      push(end);
      start = end;
      i = end;
      continue;
    }
    i += 1;
  }
  if (start < text.length) push(text.length);
  return segs;
}

/** Ambil HANYA satu kalimat (yang memuat kata target) dari teks yang mungkin berisi beberapa kalimat. */
export function clipSentenceToTarget(sentence: string, targets: string[]): string {
  const clean = sentence.replace(/\r/g, '').trim();
  if (!clean) return '';
  const segs = splitSentenceSegments(clean);
  if (segs.length <= 1) return clean.replace(/\s*\n\s*/g, ' ').trim();
  for (const t of targets) {
    const target = t.trim();
    if (!target) continue;
    const hit = segs.find((s) => s.text.includes(target));
    if (hit) return hit.text;
  }
  return segs[0].text;
}

/**
 * Selaraskan terjemahan kalimat ke satu kalimat aktif ketika teks asli terdiri
 * dari beberapa kalimat (mis. "Bagaimana jika bus terakhir tidak datang? biru").
 */
export function clipTranslationToSentence(
  translation: string,
  rawSentence: string,
  targets: string[]
): string {
  const cleanTrans = translation.replace(/\r/g, '').trim();
  if (!cleanTrans) return '';
  const srcSegs = splitSentenceSegments(rawSentence.replace(/\r/g, '').trim());
  if (srcSegs.length <= 1) return cleanTrans.replace(/\s*\n\s*/g, ' ').trim();

  let hitIdx = 0;
  for (const t of targets) {
    const target = t.trim();
    if (!target) continue;
    const idx = srcSegs.findIndex((s) => s.text.includes(target));
    if (idx >= 0) {
      hitIdx = idx;
      break;
    }
  }

  const transParts = cleanTrans
    .split(/(?<=[.!?。！？])\s+|\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (transParts.length > 1 && hitIdx < transParts.length) {
    return transParts[hitIdx];
  }
  return cleanTrans.replace(/\s*\n\s*/g, ' ').trim();
}

/** Nama field Note Type yang bersifat flag/mode kartu (mis. audioCard, sentenceCard): harus kosong. */
function compactFieldName(name: string): string {
  return name.toLowerCase().replace(/[\s_-]+/g, '');
}

/**
 * Membersihkan mapping field yang pasti salah:
 *  - field flag `*Card` (audioCard/sentenceCard) -> kosong (non-kosong mengubah tipe kartu)
 *  - field `sentenceAudio` -> kosong (di Senren dirender di slot fixed sempit 36px -> teks vertikal)
 *  - field bernama audio/sound lain -> tidak boleh berisi teks (sentence/glossary/dll), hanya {audio}
 *  - field duplikat `sentenceFurigana`/`example` -> dikosongkan bila `sentence` sudah terisi
 */
export function sanitizeAnkiFieldMappings(
  mappings: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = { ...mappings };
  for (const [name, tpl] of Object.entries(out)) {
    if (!tpl) continue;
    const compact = compactFieldName(name);
    if (/card$/.test(compact)) {
      out[name] = '';
      continue;
    }
    if (/sentence.*(audio|sound)|(audio|sound).*sentence/.test(compact)) {
      out[name] = tpl.includes('{sentence-audio}') ? '{sentence-audio}' : '';
      continue;
    }
    if (/(audio|sound|voice|suara)/.test(compact)) {
      out[name] = tpl.replace(/\{(?!audio\}|sentence-audio\})[a-z-]+\}/g, '').trim();
    }
  }

  const hasPrimarySentence = Object.entries(out).some(
    ([name, tpl]) =>
      compactFieldName(name) === 'sentence' &&
      /\{sentence(-bold)?\}/.test(tpl)
  );
  if (hasPrimarySentence) {
    for (const [name, tpl] of Object.entries(out)) {
      const compact = compactFieldName(name);
      if (
        (compact === 'sentencefurigana' || compact === 'example') &&
        /\{sentence(-bold)?\}/.test(tpl)
      ) {
        out[name] = tpl.replace(/\{sentence(-bold)?\}/g, '').trim();
      }
    }
  }

  return out;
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

    // Field flag/mode kartu & field non-konten: jangan pernah diisi otomatis.
    if (
      /card$/.test(compact) ||
      compact === 'sentencefurigana' ||
      /^(selectiontext|notes?|hint|misc.*|dictionarypreference|wallpaper|freqsort|frequenc.*|pitch.*)$/.test(
        compact
      )
    ) {
      mapping[field] = '';
      continue;
    }
    // Petakan field audio kalimat secara terpisah dari audio kata.
    if (/sentence.*(audio|sound)|(audio|sound).*sentence|contextaudio|exampleaudio/.test(compact)) {
      mapping[field] = '{sentence-audio}';
      continue;
    }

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

  // Satu token kalimat hanya boleh dipakai di SATU field (jangan menduplikasi ke field lain).
  for (const token of ['{sentence}', '{sentence-bold}']) {
    const owners = Object.keys(mapping).filter((k) => mapping[k].includes(token));
    if (owners.length > 1) {
      const primary =
        owners.find((k) => compactFieldName(k) === 'sentence') ?? owners[0];
      for (const k of owners) {
        if (k !== primary) mapping[k] = mapping[k].split(token).join('').trim();
      }
    }
  }

  // Pastikan {audio} hanya masuk ke SATU field audio kata utama (utamakan wordAudio / audio).
  const audioOwners = Object.keys(mapping).filter((k) =>
    mapping[k].includes('{audio}')
  );
  if (audioOwners.length > 1) {
    const primaryAudio =
      audioOwners.find((k) => compactFieldName(k) === 'wordaudio') ??
      audioOwners.find((k) => compactFieldName(k) === 'audio') ??
      audioOwners.find((k) => compactFieldName(k) === 'vocabaudio') ??
      audioOwners[0];
    for (const k of audioOwners) {
      if (k !== primaryAudio) {
        mapping[k] = mapping[k].split('{audio}').join('').trim();
      }
    }
  }

  // Pastikan {sentence-audio} hanya masuk ke SATU field audio kalimat utama.
  const sentAudioOwners = Object.keys(mapping).filter((k) =>
    mapping[k].includes('{sentence-audio}')
  );
  if (sentAudioOwners.length > 1) {
    const primarySentAudio =
      sentAudioOwners.find((k) => compactFieldName(k) === 'sentenceaudio') ??
      sentAudioOwners[0];
    for (const k of sentAudioOwners) {
      if (k !== primarySentAudio) {
        mapping[k] = mapping[k].split('{sentence-audio}').join('').trim();
      }
    }
  }

  return sanitizeAnkiFieldMappings(mapping);
}

export function renderAnkiNoteFields(
  config: AnkiMiningConfig,
  payload: AnkiMinePayload,
  media: { pictureTag?: string; audioTag?: string; sentenceAudioTag?: string } = {}
): Record<string, string> {
  const expression = (payload.entry.expression || payload.matchedText || '').trim();
  const reading = (payload.entry.reading || expression).trim();
  const furigana = buildAnkiFurigana(expression, reading);
  const glossary = formatGlossaryHtml(payload.entry);
  const sentencePlain = clipSentenceToTarget(payload.sentence ?? '', [
    payload.matchedText ?? '',
    expression,
  ]);
  const sentenceTranslation = clipTranslationToSentence(
    payload.sentenceTranslation ?? '',
    payload.sentence ?? '',
    [payload.matchedText ?? '', expression]
  );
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
    '{sentence-audio}': media.sentenceAudioTag ?? '',
  };

  const fields: Record<string, string> = {};
  const safeMappings = sanitizeAnkiFieldMappings(config.fieldMappings);
  const fieldList =
    config.cachedFields.length > 0
      ? config.cachedFields
      : Object.keys(config.fieldMappings);

  for (const fieldName of fieldList) {
    const template = safeMappings[fieldName] ?? '';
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

function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || `philia-${Date.now()}.bin`;
}

function makeMediaFilename(prefix: string, ext: string): string {
  const cleanPrefix =
    prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'philia';
  const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  const rand = Math.random().toString(36).slice(2, 7);
  return sanitizeFilename(`${cleanPrefix}-${Date.now()}-${rand}.${cleanExt}`);
}

function stripBase64Prefix(raw: string): string {
  const stripped = raw
    .replace(/^data:[^;,]+(?:;[^;,]+)*;base64,/i, '')
    .replace(/\s+/g, '');
  if (!stripped || !/^[A-Za-z0-9+/=]+$/.test(stripped)) return '';
  return stripped;
}

function decodeBase64HeaderBytes(base64: string, maxBytes = 16): Uint8Array {
  try {
    const slice = base64.slice(0, Math.ceil((maxBytes * 4) / 3) + 4);
    const padLen = (4 - (slice.length % 4)) % 4;
    const bin = atob(slice + '='.repeat(padLen));
    const len = Math.min(bin.length, maxBytes);
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return new Uint8Array(0);
  }
}

function detectExtFromMagicBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'gif';
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return 'webp';
  if (bytes.length >= 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return 'ogg';
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45
  ) return 'wav';
  if (
    (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2))
  ) return 'mp3';
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return 'mp4';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'webm';
  return null;
}

function detectImageExt(mime: string, urlOrSrc: string, headerBytes?: Uint8Array): string {
  if (headerBytes) {
    const magic = detectExtFromMagicBytes(headerBytes);
    if (magic === 'png' || magic === 'jpg' || magic === 'gif' || magic === 'webp') {
      return magic;
    }
  }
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

function detectAudioExt(mime: string, url: string, headerBytes?: Uint8Array): string {
  if (headerBytes) {
    const magic = detectExtFromMagicBytes(headerBytes);
    if (magic === 'ogg' || magic === 'wav' || magic === 'mp3' || magic === 'mp4' || magic === 'webm') {
      return magic;
    }
  }
  const m = mime.toLowerCase();
  if (m.includes('ogg') || m.includes('opus')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('webm')) return 'webm';
  if (m.includes('video/mp4') || m.includes('audio/mp4')) return 'mp4';
  if (m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';

  const pathMatch = url.split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i);
  if (pathMatch) {
    const e = pathMatch[1].toLowerCase();
    if (['mp3', 'ogg', 'wav', 'm4a', 'mp4', 'webm', 'opus'].includes(e)) return e;
  }
  return 'mp3';
}

/** Tolak respons HTML/JSON yang menyamar sebagai media (menghasilkan file rusak / tombol play abu-abu). */
async function isMarkupBlob(blob: Blob): Promise<boolean> {
  try {
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const first = head.find((b) => b !== 0x20 && b !== 0x0a && b !== 0x0d && b !== 0x09);
    return first === 0x3c || first === 0x7b; // '<' atau '{'
  } catch {
    return false;
  }
}

function ankiLog(stage: string, detail: Record<string, unknown>): void {
  console.log(`[philia-anki] ${stage}`, detail);
}

function ankiError(stage: string, detail: Record<string, unknown>): void {
  console.error(`[philia-anki] ${stage}`, detail);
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

async function uploadUrlMediaViaPipeline(
  mediaUrl: string,
  mediaKind: 'image' | 'audio' | 'video',
  options?: AnkiConnectClientOptions
): Promise<AnkiMediaUploadResult> {
  const url = normalizeUrl(options?.url);
  const label = mediaKind === 'image' ? 'picture' : 'audio';

  // 1) Preferred path: Philia Extension >=2.4.0 fetches URL CORS-free inside
  // the service worker, encodes pure base64, and calls storeMediaFile directly.
  if (isLoopbackAnkiUrl(url) && /^https?:\/\//i.test(mediaUrl)) {
    const bridged = await bridgeAnkiStoreMediaFromUrl(
      {
        url,
        mediaUrl,
        mediaKind,
        filenamePrefix: 'philia',
        apiKey: options?.apiKey,
      },
      15000
    );
    if (bridged) {
      if (bridged.ok && bridged.storedFilename) {
        ankiLog(`storeMediaFile:${label}`, {
          transport: 'extension-url-bridge',
          source: mediaUrl.slice(0, 120),
          mimeType: bridged.mimeType,
          byteLength: bridged.byteLength,
          base64Length: bridged.base64Length,
          result: bridged.storedFilename,
          error: null,
        });
        return {
          tag:
            mediaKind === 'image'
              ? `<img src="${bridged.storedFilename}">`
              : `[sound:${bridged.storedFilename}]`,
          filename: bridged.storedFilename,
        };
      }
      ankiError(`extension-bridge:${label}-failed`, {
        stage: bridged.stage,
        source: mediaUrl.slice(0, 120),
        mimeType: bridged.mimeType,
        byteLength: bridged.byteLength,
        error: bridged.error,
      });
    }
  }

  // 2) Browser fetch -> magic-byte detection -> pure base64 -> storeMediaFile
  try {
    const res = await fetchWithTimeout(mediaUrl, 8000, options?.signal);
    const mimeType = res.headers.get('content-type') || '';
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const headerBytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const maxBytes = mediaKind === 'image' ? MAX_PICTURE_BYTES : MAX_AUDIO_BYTES;
    const minBytes = mediaKind === 'image' ? 1 : MIN_AUDIO_BYTES;

    ankiLog(`source:${label}`, {
      source: mediaUrl.slice(0, 120),
      mimeType: blob.type || mimeType,
      byteLength: blob.size,
    });

    if (
      blob.size < minBytes ||
      blob.size > maxBytes ||
      (mediaKind === 'audio' && blob.size === JPOD101_PLACEHOLDER_BYTES) ||
      /^(text\/|application\/json|application\/xml)/i.test(blob.type || mimeType) ||
      (await isMarkupBlob(blob))
    ) {
      const reason = `Respons media tidak valid (${blob.size} B, ${blob.type || mimeType || 'unknown'}).`;
      ankiError(`validate:${label}`, { source: mediaUrl.slice(0, 120), reason });
      return { tag: '', warning: reason };
    }

    const ext =
      mediaKind === 'image'
        ? detectImageExt(blob.type || mimeType, mediaUrl, headerBytes)
        : detectAudioExt(blob.type || mimeType, mediaUrl, headerBytes);
    const filename = makeMediaFilename('philia', ext);
    const base64 = stripBase64Prefix(await blobToBase64(blob));
    if (!base64) {
      return { tag: '', warning: `Gagal mengonversi ${label} ke base64 murni.` };
    }

    const stored = await storeMediaFile(
      { filename, data: base64 },
      { ...options, timeoutMs: 15000 }
    );
    if (!stored) {
      return { tag: '', warning: `storeMediaFile mengembalikan hasil kosong untuk ${label}.` };
    }
    return {
      tag: mediaKind === 'image' ? `<img src="${stored}">` : `[sound:${stored}]`,
      filename: stored,
    };
  } catch (err) {
    const fetchErr = err instanceof Error ? err.message : String(err);
    ankiError(`fetch:${label}-failed`, {
      source: mediaUrl.slice(0, 120),
      error: fetchErr,
    });

    // 3) Final CORS-proof fallback: let AnkiConnect itself download the URL directly.
    if (/^https?:\/\//i.test(mediaUrl) && !options?.signal?.aborted) {
      const fallbackExt =
        mediaKind === 'image'
          ? detectImageExt('', mediaUrl)
          : detectAudioExt('', mediaUrl);
      const filename = makeMediaFilename('philia', fallbackExt);
      try {
        const stored = await storeMediaFile(
          { filename, url: mediaUrl },
          { ...options, timeoutMs: 15000 }
        );
        if (stored) {
          return {
            tag: mediaKind === 'image' ? `<img src="${stored}">` : `[sound:${stored}]`,
            filename: stored,
          };
        }
      } catch (urlErr) {
        const reason = urlErr instanceof Error ? urlErr.message : String(urlErr);
        ankiError(`anki-url-fallback:${label}-failed`, {
          source: mediaUrl.slice(0, 120),
          error: reason,
        });
        return {
          tag: '',
          warning: `Gagal menyimpan ${label} ke Anki: ${reason}`,
        };
      }
    }

    return {
      tag: '',
      warning: `Gagal mengambil ${label}: ${fetchErr}`,
    };
  }
}

/**
 * Uploads PNG / JPG / WebP / GIF directly to Anki media collection.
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
      const base64 = stripBase64Prefix(dataUriMatch[2]);
      const estimatedBytes = Math.floor((base64.length * 3) / 4);
      const headerBytes = decodeBase64HeaderBytes(base64);
      ankiLog('source:picture-data-uri', {
        mimeType: mime,
        byteLength: estimatedBytes,
        base64Length: base64.length,
      });
      if (!base64 || estimatedBytes <= 0 || estimatedBytes > MAX_PICTURE_BYTES) {
        return { tag: '', warning: 'Gambar tidak valid atau terlalu besar (>16 MB), dilewati.' };
      }
      const ext = detectImageExt(mime, '', headerBytes);
      const filename = makeMediaFilename('philia', ext);
      const stored = await storeMediaFile(
        { filename, data: base64 },
        { ...options, timeoutMs: 15000 }
      );
      if (!stored) {
        return { tag: '', warning: 'Gagal menyimpan gambar ke Anki, dilewati.' };
      }
      return { tag: `<img src="${stored}">`, filename: stored };
    }

    return await uploadUrlMediaViaPipeline(src, 'image', options);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    ankiError('uploadPictureToAnki:error', { error: reason });
    return {
      tag: '',
      warning: `Gambar/GIF gagal disimpan ke Anki: ${reason}`,
    };
  }
}

async function fetchAudioViaLocalCompanion(
  params: { mode: 'word' | 'sentence'; kanji?: string; kana?: string; text?: string },
  signal?: AbortSignal
): Promise<{ base64: string; byteLength: number; source: string } | null> {
  const qs = new URLSearchParams();
  qs.set('mode', params.mode);
  if (params.kanji) qs.set('kanji', params.kanji.trim());
  if (params.kana) qs.set('kana', params.kana.trim());
  if (params.text) qs.set('text', params.text.trim().slice(0, 200));

  for (const port of [8766, 8767, 8768]) {
    if (signal?.aborted) return null;
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    const timer = globalThis.setTimeout(() => controller.abort(), 5500);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/v1/audio?${qs.toString()}`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        ok?: boolean;
        data?: string;
        byteLength?: number;
        md5?: string;
        source?: string;
      };
      if (
        json?.ok &&
        typeof json.data === 'string' &&
        json.data.length > 200 &&
        json.md5 !== JPOD101_PLACEHOLDER_MD5 &&
        json.byteLength !== JPOD101_PLACEHOLDER_BYTES
      ) {
        return {
          base64: stripBase64Prefix(json.data),
          byteLength: Number(json.byteLength || 0),
          source: json.source || 'companion',
        };
      }
    } catch {
      // try next port / fallback
    } finally {
      globalThis.clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }
  return null;
}

function buildGoogleTtsJaUrl(text: string): string {
  const q = text.trim().slice(0, 200);
  return `https://translate.google.com/translate_tts?ie=UTF-8&tl=ja&client=tw-ob&q=${encodeURIComponent(q)}`;
}

export async function uploadSentenceAudioToAnki(
  sentence: string,
  options?: AnkiConnectClientOptions
): Promise<AnkiMediaUploadResult> {
  const clean = sentence.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!clean) return { tag: '' };

  // Priority A: CORS-free local Companion (/v1/audio?mode=sentence)
  const localAud = await fetchAudioViaLocalCompanion(
    { mode: 'sentence', text: clean },
    options?.signal
  );
  if (localAud?.base64) {
    const filename = makeMediaFilename('philia-sent', 'mp3');
    try {
      const stored = await storeMediaFile(
        { filename, data: localAud.base64 },
        { ...options, timeoutMs: 15000 }
      );
      if (stored) {
        ankiLog('storeMediaFile:sentence-audio', {
          source: localAud.source,
          byteLength: localAud.byteLength,
          filename: stored,
        });
        return { tag: `[sound:${stored}]`, filename: stored };
      }
    } catch (err) {
      ankiError('storeMediaFile:sentence-audio-failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Priority B: AnkiConnect native Python download (CORS-free even without Companion)
  try {
    const filename = makeMediaFilename('philia-sent', 'mp3');
    const stored = await storeMediaFile(
      { filename, url: buildGoogleTtsJaUrl(clean) },
      { ...options, timeoutMs: 15000 }
    );
    if (stored) {
      return { tag: `[sound:${stored}]`, filename: stored };
    }
  } catch (err) {
    ankiError('sentence-audio:tts-url-failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return { tag: '', warning: 'Audio kalimat gagal diunduh' };
}

/**
 * Strictly validates audio/video bytes (MP3, OGG, WAV, WebM, MP4), tries
 * Companion (/v1/audio: JPod101 filtered -> Philia -> Google TTS), then
 * Philia Audio Dict, then AnkiConnect native Google TTS download.
 */
export async function uploadAudioToAnki(
  expression: string,
  reading: string | undefined,
  options?: AnkiConnectClientOptions,
  explicitMediaSrc?: string
): Promise<AnkiMediaUploadResult> {
  const customSrc = explicitMediaSrc?.trim();
  if (customSrc) {
    const dataUriMatch = customSrc.match(/^data:((?:audio|video)\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
    if (dataUriMatch) {
      const mime = dataUriMatch[1];
      const base64 = stripBase64Prefix(dataUriMatch[2]);
      const estimatedBytes = Math.floor((base64.length * 3) / 4);
      const headerBytes = decodeBase64HeaderBytes(base64);
      ankiLog('source:audio-data-uri', {
        mimeType: mime,
        byteLength: estimatedBytes,
        base64Length: base64.length,
      });
      if (!base64 || estimatedBytes < MIN_AUDIO_BYTES || estimatedBytes > MAX_AUDIO_BYTES) {
        return { tag: '', warning: 'Audio tidak valid atau terlalu besar (>16 MB)' };
      }
      const ext = detectAudioExt(mime, '', headerBytes);
      const filename = makeMediaFilename('philia', ext);
      try {
        const stored = await storeMediaFile(
          { filename, data: base64 },
          { ...options, timeoutMs: 15000 }
        );
        if (!stored) {
          return { tag: '', warning: 'Gagal menyimpan audio ke Anki' };
        }
        return { tag: `[sound:${stored}]`, filename: stored };
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        return { tag: '', warning: `Gagal menyimpan audio ke Anki: ${reason}` };
      }
    }
    const kind = /\.mp4(\?|#|$)/i.test(customSrc) ? 'video' : 'audio';
    return await uploadUrlMediaViaPipeline(customSrc, kind, options);
  }

  // Priority A: CORS-free local Companion (/v1/audio -> JPod101 filtered -> Philia -> Google TTS)
  const localAud = await fetchAudioViaLocalCompanion(
    { mode: 'word', kanji: expression, kana: reading || expression },
    options?.signal
  );
  if (localAud?.base64) {
    const filename = makeMediaFilename('philia-word', 'mp3');
    try {
      const stored = await storeMediaFile(
        { filename, data: localAud.base64 },
        { ...options, timeoutMs: 15000 }
      );
      if (stored) {
        ankiLog('storeMediaFile:word-audio', {
          source: localAud.source,
          byteLength: localAud.byteLength,
          filename: stored,
        });
        return { tag: `[sound:${stored}]`, filename: stored };
      }
    } catch (err) {
      ankiError('storeMediaFile:word-audio-companion-failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Priority B: Philia Audio Dict
  const lookupController = new AbortController();
  const lookupTimer = globalThis.setTimeout(() => lookupController.abort(), 4500);
  let candidates: Array<{ name: string; url: string }> = [];
  try {
    const sources = await fetchPhiliaAudioSources(
      expression,
      reading,
      lookupController.signal
    );
    const recorded = sources.filter((s) => !/local\s*tts/i.test(s.name));
    const tts = sources.filter((s) => /local\s*tts/i.test(s.name));
    candidates = [...recorded, ...tts];
  } catch (err) {
    ankiError('audio-sources:lookup-failed', {
      expression,
      error: err instanceof Error ? err.message : String(err),
    });
    candidates = [];
  } finally {
    globalThis.clearTimeout(lookupTimer);
  }

  let lastWarning = 'Audio kata tidak tersedia';
  for (const candidate of candidates) {
    if (options?.signal?.aborted) break;
    const res = await uploadUrlMediaViaPipeline(candidate.url, 'audio', options);
    if (res.filename && res.tag) {
      return res;
    }
    if (res.warning) {
      lastWarning = res.warning;
    }
  }

  // Priority C: AnkiConnect native CORS-free Google Translate TTS download
  const ttsText = (reading || expression).trim();
  if (ttsText && !options?.signal?.aborted) {
    try {
      const filename = makeMediaFilename('philia-tts', 'mp3');
      const stored = await storeMediaFile(
        { filename, url: buildGoogleTtsJaUrl(ttsText) },
        { ...options, timeoutMs: 15000 }
      );
      if (stored) {
        return { tag: `[sound:${stored}]`, filename: stored };
      }
    } catch (err) {
      lastWarning = err instanceof Error ? err.message : lastWarning;
    }
  }

  ankiError('storeMediaFile:audio-all-failed', {
    expression,
    tried: candidates.length,
    lastWarning,
  });
  return { tag: '', warning: lastWarning };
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

  const safeMappings = sanitizeAnkiFieldMappings(config.fieldMappings);
  const mappedValues = Object.values(safeMappings);
  const clippedSentence = clipSentenceToTarget(payload.sentence ?? '', [
    payload.matchedText ?? '',
    payload.entry.expression || '',
  ]);
  const wantsPicture =
    config.includePicture &&
    Boolean(payload.pictureSrc?.trim()) &&
    mappedValues.some((v) => v.includes('{picture}'));
  const wantsAudio =
    config.includeAudio &&
    mappedValues.some((v) => v.includes('{audio}'));
  const wantsSentenceAudio =
    config.includeSentenceAudio !== false &&
    Boolean(clippedSentence) &&
    mappedValues.some((v) => v.includes('{sentence-audio}'));

  const warnings: string[] = [];
  let pictureTag = '';
  let pictureFilename: string | undefined;
  let audioTag = '';
  let audioFilename: string | undefined;
  let sentenceAudioTag = '';
  let sentenceAudioFilename: string | undefined;

  if (wantsPicture || wantsAudio || wantsSentenceAudio) {
    const [picRes, audRes, sentAudRes] = await Promise.all([
      wantsPicture && payload.pictureSrc
        ? uploadPictureToAnki(payload.pictureSrc, clientOpts)
        : Promise.resolve<AnkiMediaUploadResult>({ tag: '' }),
      wantsAudio
        ? uploadAudioToAnki(
            payload.entry.expression || payload.matchedText || '',
            payload.entry.reading,
            clientOpts,
            payload.audioSrc
          )
        : Promise.resolve<AnkiMediaUploadResult>({ tag: '' }),
      wantsSentenceAudio
        ? uploadSentenceAudioToAnki(clippedSentence, clientOpts)
        : Promise.resolve<AnkiMediaUploadResult>({ tag: '' }),
    ]);

    pictureTag = picRes.tag;
    pictureFilename = picRes.filename;
    if (picRes.warning) warnings.push(picRes.warning);

    audioTag = audRes.tag;
    audioFilename = audRes.filename;
    if (audRes.warning) warnings.push(audRes.warning);

    sentenceAudioTag = sentAudRes.tag;
    sentenceAudioFilename = sentAudRes.filename;
    if (sentAudRes.warning) warnings.push(sentAudRes.warning);
  }

  const fields = renderAnkiNoteFields(config, payload, {
    pictureTag,
    audioTag,
    sentenceAudioTag,
  });

  ankiLog('addNote', {
    deck: config.deckName,
    model: config.modelName,
    cachedFields: config.cachedFields,
    fields: Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [k, v.length > 110 ? `${v.slice(0, 110)}…` : v])
    ),
    audioStored: audioFilename ?? null,
    sentenceAudioStored: sentenceAudioFilename ?? null,
    pictureStored: pictureFilename ?? null,
    warnings,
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
    sentenceAudioFilename,
  };
}
