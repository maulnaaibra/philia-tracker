import { supabase, isSupabaseConfigured } from './supabase';
import {
  getNovelDeletionTimestamp,
  getNovelIdentity,
  getStoredNovelBook,
  listAllStoredNovelBooksFull,
  loadDeletedNovelTombstones,
  loadNovelProgressMirror,
  saveStoredNovelBook,
  type NovelProgressSnapshot,
  type StoredNovelBook,
  type StoredNovelChapter,
} from './epubReaderStore';
import { LIBRARY_DATA_CHANGED_EVENT } from './mediaCinematicDetails';

/**
 * Sinkronisasi FILE novel (isi buku + cover + progres) secara otomatis lintas browser & perangkat
 * menggunakan Supabase Storage (`novel-library`).
 *
 * Fitur ketahanan:
 * - Kompresi gambar inline adaptif + pemecahan chunk <= 3.6 MB (tetap `application/json`)
 *   supaya novel berilustrasi berat (20–60 MB) tetap terunggah stabil di iOS Safari & Free Tier.
 * - Penemuan otomatis lewat `storage.list(userId/books)` + `manifest.json` (self-healing kalau
 *   manifest lama/tertimpa).
 * - Fallback upload otomatis (`upsert: true` -> `remove + insert` -> versioned `insert`)
 *   sehingga tetap bekerja walaupun bucket belum memiliki policy UPDATE/DELETE.
 * - Penggabungan progres terbaru (`loadNovelProgressMirror`) sebelum menyimpan buku unduhan.
 */

const BUCKET = 'novel-library';
const NOVEL_SERVER_URL = (
  (import.meta.env.VITE_AI_SYNC_WORKER_URL as string | undefined) ||
  'https://ibrauhuy-1.tailabb513.ts.net'
)
  .trim()
  .replace(/\/+$/, '');

function stripUserPrefix(fullPath: string): string {
  // Server derives userId strictly from verified Supabase JWT, so strip `<uuid>/`.
  return fullPath.replace(/^[0-9a-f-]{36}\//i, '');
}

async function getAuthHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Drop-in Supabase Storage adapter backed by self-hosted Home Server storage.
const novelBucket = {
  async upload(
    fullPath: string,
    blob: Blob,
    _opts?: { upsert?: boolean; contentType?: string; cacheControl?: string }
  ): Promise<{ data: { path: string } | null; error: { message: string; status?: number } | null }> {
    try {
      const rel = stripUserPrefix(fullPath);
      const auth = await getAuthHeader();
      if (!auth.Authorization) {
        return { data: null, error: { message: 'Belum login akun Philia.', status: 401 } };
      }
      const res = await fetch(
        `${NOVEL_SERVER_URL}/novel-library/file/${encodeURIComponent(rel)}`,
        {
          method: 'PUT',
          headers: { ...auth, 'Content-Type': 'application/json' },
          body: blob,
        }
      );
      if (!res.ok) {
        return {
          data: null,
          error: { message: `Home server upload HTTP ${res.status}`, status: res.status },
        };
      }
      return { data: { path: rel }, error: null };
    } catch (err) {
      return {
        data: null,
        error: { message: err instanceof Error ? err.message : 'Upload gagal.' },
      };
    }
  },
  async download(
    fullPath: string
  ): Promise<{ data: Blob | null; error: { message: string; status?: number; statusCode?: number } | null }> {
    try {
      const rel = stripUserPrefix(fullPath);
      const auth = await getAuthHeader();
      if (!auth.Authorization) {
        return { data: null, error: { message: 'Belum login akun Philia.', status: 401 } };
      }
      const res = await fetch(
        `${NOVEL_SERVER_URL}/novel-library/file/${encodeURIComponent(rel)}`,
        { method: 'GET', headers: auth }
      );
      if (!res.ok) {
        return {
          data: null,
          error: {
            message: res.status === 404 ? 'Not found' : `Home server HTTP ${res.status}`,
            status: res.status,
            statusCode: res.status,
          },
        };
      }
      return { data: await res.blob(), error: null };
    } catch (err) {
      return {
        data: null,
        error: { message: err instanceof Error ? err.message : 'Download gagal.' },
      };
    }
  },
  async list(
    prefix: string,
    _opts?: { limit?: number; sortBy?: { column: string; order: string } }
  ): Promise<{ data: Array<{ name: string; updated_at: string; created_at: string }> | null; error: { message: string } | null }> {
    try {
      const folder = stripUserPrefix(prefix).replace(/\/+$/, '');
      const auth = await getAuthHeader();
      if (!auth.Authorization) {
        return { data: [], error: { message: 'Belum login akun Philia.' } };
      }
      const res = await fetch(
        `${NOVEL_SERVER_URL}/novel-library/list?folder=${encodeURIComponent(folder)}`,
        { method: 'GET', headers: auth }
      );
      if (!res.ok) {
        return { data: [], error: { message: `List HTTP ${res.status}` } };
      }
      const json = (await res.json()) as {
        items?: Array<{ name: string; updated_at: string }>;
      };
      const items = (json.items || []).map((i) => ({
        name: i.name,
        updated_at: i.updated_at,
        created_at: i.updated_at,
      }));
      return { data: items, error: null };
    } catch (err) {
      return {
        data: [],
        error: { message: err instanceof Error ? err.message : 'List gagal.' },
      };
    }
  },
  async remove(fullPaths: string[]): Promise<{ error: null }> {
    try {
      const auth = await getAuthHeader();
      if (!auth.Authorization) return { error: null };
      for (const fp of fullPaths) {
        const rel = stripUserPrefix(fp);
        await fetch(
          `${NOVEL_SERVER_URL}/novel-library/file/${encodeURIComponent(rel)}`,
          { method: 'DELETE', headers: auth }
        ).catch(() => {});
      }
    } catch {
      // non-fatal
    }
    return { error: null };
  },
};
void BUCKET;
const MANIFEST_NAME = 'manifest.json';
const CLOUD_COMPRESS_TRIGGER_BYTES = 4.5 * 1024 * 1024;
const CLOUD_CHUNK_TARGET_BYTES = 3.4 * 1024 * 1024;
const INLINE_IMG_DATA_RE =
  /data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]{120000,}/gi;

export const NOVEL_CLOUD_SYNC_STATUS_EVENT = 'philia:novel-cloud-sync-status';

export interface NovelCloudSyncStatus {
  active: boolean;
  phase: 'idle' | 'pulling' | 'pushing';
  detail?: string;
  lastSyncedAt?: number;
  lastError?: string;
}

export interface NovelCloudSyncResult {
  pulled: number;
  pushed: number;
  failed: Array<{ key: string; title: string; error: string }>;
}

interface ManifestEntry {
  key: string;
  title: string;
  file: string;
  updatedAt: number;
  sig: string;
  identity?: string;
  fileName?: string;
}

interface Manifest {
  v: 1;
  books: ManifestEntry[];
}

interface CloudBookV1Payload {
  v: 1;
  book: StoredNovelBook;
}

interface CloudBookV2IndexPayload {
  v: 2;
  chunked: true;
  bookMeta: Omit<StoredNovelBook, 'chapters'>;
  parts: string[];
}

interface CloudBookV2PartPayload {
  v: 2;
  partIndex: number;
  chapters: StoredNovelChapter[];
}

let currentStatus: NovelCloudSyncStatus = { active: false, phase: 'idle' };

export function getNovelCloudSyncStatus(): NovelCloudSyncStatus {
  return currentStatus;
}

function emitSyncStatus(next: NovelCloudSyncStatus): void {
  currentStatus = next;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<NovelCloudSyncStatus>(NOVEL_CLOUD_SYNC_STATUS_EVENT, {
        detail: next,
      })
    );
  }
}

export function hashNovelKey(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function contentSignature(book: StoredNovelBook): string {
  return [
    book.chapters?.length ?? 0,
    book.totalChars ?? 0,
    book.title ?? '',
    book.author ?? '',
    book.coverDataUrl ? hashNovelKey(book.coverDataUrl) : 'no-cover',
  ].join(':');
}

function manifestPath(userId: string): string {
  return `${userId}/${MANIFEST_NAME}`;
}

function bookPath(userId: string, file: string): string {
  return `${userId}/books/${file}`;
}

function bookPartPath(userId: string, partFile: string): string {
  return `${userId}/books/parts/${partFile}`;
}

function extractBaseHashFromFile(fileName: string): string | null {
  const m = /^([0-9a-f]{8})(?:-[a-z0-9]+)?\.json$/i.exec(fileName);
  return m ? m[1].toLowerCase() : null;
}

function isObjectNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { statusCode?: string | number; status?: number; message?: string };
  if (e.status === 404 || e.statusCode === 404 || e.statusCode === '404') {
    return true;
  }
  const msg = String(e.message ?? '').toLowerCase();
  return msg.includes('not found') || msg.includes('no such');
}

function formatStorageError(error: unknown): string {
  if (!error) return 'Gagal mengakses cloud storage.';
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? 'Storage error');
  }
  return String(error);
}

/**
 * Upload JSON ke Supabase Storage dengan 3 lapis ketahanan:
 * 1. `upsert: true` (butuh SELECT + INSERT + UPDATE)
 * 2. `remove` + `upsert: false` (butuh SELECT + INSERT + DELETE)
 * 3. Versioned filename baru `upsert: false` (cukup SELECT + INSERT saja!)
 */
async function uploadJsonResilient(
  userId: string,
  folderPrefix: 'root' | 'books' | 'parts',
  preferredFileName: string,
  jsonString: string,
  allowVersionedFallback: boolean
): Promise<string> {
  const makePath = (file: string) => {
    if (folderPrefix === 'root') return `${userId}/${file}`;
    if (folderPrefix === 'parts') return bookPartPath(userId, file);
    return bookPath(userId, file);
  };

  const blob = new Blob([jsonString], { type: 'application/json' });
  const primaryPath = makePath(preferredFileName);

  const attempt1 = await novelBucket.upload(primaryPath, blob, {
    upsert: true,
    contentType: 'application/json',
    cacheControl: '0',
  });
  if (!attempt1.error) {
    return preferredFileName;
  }

  // Fallback 1: hapus dulu lalu INSERT baru (aman jika policy UPDATE belum terpasang)
  try {
    await novelBucket.remove([primaryPath]);
  } catch {
    // lanjut cek insert / versioned fallback
  }
  const attempt2 = await novelBucket.upload(primaryPath, blob, {
    upsert: false,
    contentType: 'application/json',
    cacheControl: '0',
  });
  if (!attempt2.error) {
    return preferredFileName;
  }

  // Fallback 2: nama file ber-timestamp (pure INSERT — aman meski policy UPDATE & DELETE belum ada)
  if (allowVersionedFallback) {
    const stem = preferredFileName.replace(/\.json$/i, '');
    const versionedName = `${stem}-${Date.now().toString(36)}.json`;
    const attempt3 = await novelBucket
      .upload(makePath(versionedName), blob, {
        upsert: false,
        contentType: 'application/json',
        cacheControl: '0',
      });
    if (!attempt3.error) {
      return versionedName;
    }
    throw attempt3.error;
  }

  throw attempt2.error ?? attempt1.error;
}

async function recompressInlineImage(
  dataUrl: string,
  maxWidth: number,
  quality: number
): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }
  return await new Promise<string>((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      try {
        const srcW = Math.max(1, img.naturalWidth || img.width);
        const srcH = Math.max(1, img.naturalHeight || img.height);
        const scale = Math.min(1, maxWidth / srcW);
        const w = Math.max(1, Math.round(srcW * scale));
        const h = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL('image/jpeg', quality);
        resolve(out.length > 0 && out.length < dataUrl.length ? out : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.src = dataUrl;
  });
}

async function compressBookImagesForCloud(
  book: StoredNovelBook,
  maxWidth = 1150,
  quality = 0.78
): Promise<StoredNovelBook> {
  const cache = new Map<string, string>();
  const nextChapters: StoredNovelChapter[] = [];

  for (const ch of book.chapters ?? []) {
    if (!ch.html || ch.html.length < 120_000) {
      nextChapters.push(ch);
      continue;
    }
    INLINE_IMG_DATA_RE.lastIndex = 0;
    const matches = ch.html.match(INLINE_IMG_DATA_RE);
    if (!matches || matches.length === 0) {
      nextChapters.push(ch);
      continue;
    }
    let nextHtml = ch.html;
    for (const rawImg of matches) {
      let replacement = cache.get(rawImg);
      if (replacement === undefined) {
        replacement = await recompressInlineImage(rawImg, maxWidth, quality);
        cache.set(rawImg, replacement);
      }
      if (replacement !== rawImg) {
        nextHtml = nextHtml.split(rawImg).join(replacement);
      }
    }
    nextChapters.push(nextHtml === ch.html ? ch : { ...ch, html: nextHtml });
  }

  let nextCover = book.coverDataUrl;
  if (nextCover && nextCover.length > 260_000) {
    nextCover = await recompressInlineImage(nextCover, 720, 0.85);
  }

  return {
    ...book,
    coverDataUrl: nextCover,
    chapters: nextChapters,
  };
}

async function readManifest(userId: string): Promise<{
  manifest: Manifest;
  ok: boolean;
  notFound: boolean;
}> {
  try {
    const { data, error } = await novelBucket
      .download(manifestPath(userId));
    if (error) {
      if (isObjectNotFoundError(error)) {
        return { manifest: { v: 1, books: [] }, ok: true, notFound: true };
      }
      return { manifest: { v: 1, books: [] }, ok: false, notFound: false };
    }
    if (!data) {
      return { manifest: { v: 1, books: [] }, ok: false, notFound: false };
    }
    const text = await data.text();
    const parsed = JSON.parse(text) as Manifest;
    if (!parsed || !Array.isArray(parsed.books)) {
      return { manifest: { v: 1, books: [] }, ok: true, notFound: false };
    }
    return { manifest: { v: 1, books: parsed.books }, ok: true, notFound: false };
  } catch {
    return { manifest: { v: 1, books: [] }, ok: false, notFound: false };
  }
}

async function writeManifest(userId: string, manifest: Manifest): Promise<void> {
  try {
    await uploadJsonResilient(
      userId,
      'root',
      MANIFEST_NAME,
      JSON.stringify(manifest),
      false
    );
  } catch {
    // Tetap aman walaupun manifest gagal diperbarui: folder `books/` tetap jadi sumber kebenaran via `list()`.
  }
}

async function listRemoteBookFiles(
  userId: string
): Promise<Array<{ name: string; updatedAtMs: number; baseHash: string | null }>> {
  try {
    const { data, error } = await novelBucket
      .list(`${userId}/books`, {
        limit: 200,
        sortBy: { column: 'updated_at', order: 'desc' },
      });
    if (error || !Array.isArray(data)) return [];
    const results: Array<{
      name: string;
      updatedAtMs: number;
      baseHash: string | null;
    }> = [];
    for (const item of data) {
      if (!item?.name || !item.name.endsWith('.json')) continue;
      const tsRaw = item.updated_at || item.created_at || '';
      const tsMs = tsRaw ? Date.parse(tsRaw) : 0;
      results.push({
        name: item.name,
        updatedAtMs: Number.isFinite(tsMs) ? tsMs : 0,
        baseHash: extractBaseHashFromFile(item.name),
      });
    }
    return results;
  } catch {
    return [];
  }
}

async function uploadBook(
  userId: string,
  book: StoredNovelBook
): Promise<string> {
  const baseHash = hashNovelKey(book.storageKey);
  const preferredFile = `${baseHash}.json`;

  let preparedBook = book;
  let serializedV1 = JSON.stringify({
    v: 1,
    book: preparedBook,
  } satisfies CloudBookV1Payload);

  if (serializedV1.length > CLOUD_COMPRESS_TRIGGER_BYTES) {
    preparedBook = await compressBookImagesForCloud(book, 1150, 0.78);
    serializedV1 = JSON.stringify({
      v: 1,
      book: preparedBook,
    } satisfies CloudBookV1Payload);
  }

  // Jalur cepat: 1 file JSON utuh jika <= 3.6 MB
  if (serializedV1.length <= CLOUD_CHUNK_TARGET_BYTES) {
    return await uploadJsonResilient(
      userId,
      'books',
      preferredFile,
      serializedV1,
      true
    );
  }

  // Novel besar / penuh ilustrasi: pecah jadi beberapa part <= 3.4 MB (semua application/json!)
  // Pakai nama file deterministik (`${baseHash}-p${idx}.json`) supaya overwrite/upsert
  // tidak pernah menumpuk ribuan chunk yatim yang membuat Storage membengkak ke puluhan GB.
  const { chapters, ...bookMeta } = preparedBook;
  const partFiles: string[] = [];
  let batch: StoredNovelChapter[] = [];
  let batchBytes = 256;

  const flushPart = async () => {
    if (batch.length === 0) return;
    const partIndex = partFiles.length;
    const partFileName = `${baseHash}-p${partIndex}.json`;
    const partPayload = JSON.stringify({
      v: 2,
      partIndex,
      chapters: batch,
    } satisfies CloudBookV2PartPayload);
    const savedPart = await uploadJsonResilient(
      userId,
      'parts',
      partFileName,
      partPayload,
      false
    );
    partFiles.push(savedPart);
    batch = [];
    batchBytes = 256;
  };

  for (const rawCh of chapters ?? []) {
    let ch = rawCh;
    let chSize = JSON.stringify(ch).length;
    // Jika satu bab tunggal melebihi batas chunk karena ilustrasi raksasa, kompres lebih agresif bab itu saja
    if (chSize > CLOUD_CHUNK_TARGET_BYTES) {
      const miniBook = await compressBookImagesForCloud(
        { ...preparedBook, chapters: [ch] },
        880,
        0.7
      );
      ch = miniBook.chapters[0] ?? ch;
      chSize = JSON.stringify(ch).length;
    }
    if (batch.length > 0 && batchBytes + chSize > CLOUD_CHUNK_TARGET_BYTES) {
      await flushPart();
    }
    batch.push(ch);
    batchBytes += chSize + 4;
  }
  await flushPart();

  const indexPayload = JSON.stringify({
    v: 2,
    chunked: true,
    bookMeta,
    parts: partFiles,
  } satisfies CloudBookV2IndexPayload);

  const savedIndex = await uploadJsonResilient(
    userId,
    'books',
    preferredFile,
    indexPayload,
    false
  );

  // Bersihkan part lama/duplikat untuk buku ini supaya kuota Storage tetap kecil.
  try {
    const keepSet = new Set(partFiles);
    const { data: existingParts } = await novelBucket
      .list(`${userId}/books/parts`, { limit: 1000 });
    const stalePaths = (existingParts || [])
      .map((item) => item?.name || '')
      .filter((name) => name.startsWith(`${baseHash}-`) && name.endsWith('.json') && !keepSet.has(name))
      .map((name) => bookPartPath(userId, name));
    for (let i = 0; i < stalePaths.length; i += 100) {
      await novelBucket.remove(stalePaths.slice(i, i + 100));
    }
  } catch {
    // non-fatal cleanup
  }

  return savedIndex;
}

async function downloadBook(
  userId: string,
  file: string
): Promise<StoredNovelBook | null> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .download(bookPath(userId, file));
  if (error || !data) return null;

  try {
    const parsed = JSON.parse(await data.text()) as
      | CloudBookV1Payload
      | CloudBookV2IndexPayload;
    if (!parsed || typeof parsed !== 'object') return null;

    if (
      parsed.v === 2 &&
      'chunked' in parsed &&
      parsed.chunked &&
      Array.isArray(parsed.parts) &&
      parsed.bookMeta
    ) {
      const partResults: Array<StoredNovelChapter[] | null> = new Array(
        parsed.parts.length
      ).fill(null);

      // Unduh part dalam batch 3 paralel agar kencang tapi tetap ramah memori iOS Safari
      const concurrency = 3;
      for (let i = 0; i < parsed.parts.length; i += concurrency) {
        const slice = parsed.parts.slice(i, i + concurrency);
        await Promise.all(
          slice.map(async (partFile, offset) => {
            const idx = i + offset;
            const res = await novelBucket
              .download(bookPartPath(userId, partFile));
            if (res.error || !res.data) {
              throw new Error(`Part ${idx} gagal diunduh`);
            }
            const partJson = JSON.parse(
              await res.data.text()
            ) as CloudBookV2PartPayload;
            if (!partJson || !Array.isArray(partJson.chapters)) {
              throw new Error(`Part ${idx} rusak`);
            }
            partResults[idx] = partJson.chapters;
          })
        );
      }

      const chapters: StoredNovelChapter[] = [];
      for (const chList of partResults) {
        if (!chList) return null;
        chapters.push(...chList);
      }
      return {
        ...parsed.bookMeta,
        chapters,
      };
    }

    if ('book' in parsed && parsed.book) {
      return parsed.book;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Gabungkan progres terbaru dari `novel_progress` mirror lokal/cloud ke buku yang baru diunduh
 * supaya posisi baca (misal Bab 34, 76%) tidak pernah mundur ke checkpoint lama.
 */
function mergeLatestProgressIntoDownloadedBook(
  remote: StoredNovelBook,
  existingLocal?: StoredNovelBook | null
): StoredNovelBook {
  const mirror = loadNovelProgressMirror();
  const remoteIdentity = getNovelIdentity(remote);

  let bestSnap: NovelProgressSnapshot | null = mirror[remote.storageKey] ?? null;
  if (!bestSnap) {
    for (const snap of Object.values(mirror)) {
      if (
        snap.storageKey === remote.storageKey ||
        getNovelIdentity(snap) === remoteIdentity
      ) {
        if (!bestSnap || snap.updatedAt > bestSnap.updatedAt) {
          bestSnap = snap;
        }
      }
    }
  }

  const maxChapter = Math.max(0, (remote.chapters?.length ?? 1) - 1);
  let merged: StoredNovelBook = { ...remote };

  if (existingLocal && existingLocal.updatedAt > merged.updatedAt) {
    merged = {
      ...merged,
      currentChapter: Math.min(maxChapter, Math.max(0, existingLocal.currentChapter)),
      scrollRatio: Math.min(1, Math.max(0, existingLocal.scrollRatio)),
      vnIndex: Math.max(0, existingLocal.vnIndex ?? 0),
      bookmarks:
        (existingLocal.bookmarks?.length ?? 0) >= (merged.bookmarks?.length ?? 0)
          ? existingLocal.bookmarks
          : merged.bookmarks,
      startedAt:
        existingLocal.startedAt && merged.startedAt
          ? Math.min(existingLocal.startedAt, merged.startedAt)
          : existingLocal.startedAt || merged.startedAt,
      readDates: Array.from(
        new Set([...(existingLocal.readDates ?? []), ...(merged.readDates ?? [])])
      ).sort(),
      isCompleted: existingLocal.isCompleted ?? merged.isCompleted,
      completedAt: existingLocal.completedAt ?? merged.completedAt,
      completionOverridden:
        existingLocal.completionOverridden ?? merged.completionOverridden,
      updatedAt: existingLocal.updatedAt,
    };
  }

  if (bestSnap && bestSnap.updatedAt >= merged.updatedAt) {
    merged = {
      ...merged,
      currentChapter: Math.min(maxChapter, Math.max(0, bestSnap.currentChapter)),
      scrollRatio: Math.min(1, Math.max(0, bestSnap.scrollRatio)),
      vnIndex: Math.max(0, bestSnap.vnIndex ?? 0),
      bookmarks:
        (bestSnap.bookmarks?.length ?? 0) >= (merged.bookmarks?.length ?? 0)
          ? bestSnap.bookmarks
          : merged.bookmarks,
      startedAt:
        bestSnap.startedAt && merged.startedAt
          ? Math.min(bestSnap.startedAt, merged.startedAt)
          : bestSnap.startedAt || merged.startedAt,
      readDates: Array.from(
        new Set([...(bestSnap.readDates ?? []), ...(merged.readDates ?? [])])
      ).sort(),
      isCompleted: bestSnap.isCompleted ?? merged.isCompleted,
      completedAt: bestSnap.completedAt ?? merged.completedAt,
      completionOverridden:
        bestSnap.completionOverridden ?? merged.completionOverridden,
      updatedAt: bestSnap.updatedAt,
    };
  }

  return merged;
}

function dispatchLibraryChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIBRARY_DATA_CHANGED_EVENT));
  }
}

/**
 * Coba unduh 1 buku tertentu langsung dari Supabase Storage saat user mengklik kartu
 * "Ada di perangkat lain" (cek direct hash -> manifest -> scan folder `books/`).
 */
export async function downloadSingleNovelFromCloud(
  userId: string,
  snap: NovelProgressSnapshot
): Promise<StoredNovelBook | null> {
  if (!userId || !isSupabaseConfigured) return null;

  emitSyncStatus({
    active: true,
    phase: 'pulling',
    detail: `Mengunduh 「${snap.title}」 dari cloud...`,
  });

  try {
    const snapHash = hashNovelKey(snap.storageKey);
    const snapIdentity = getNovelIdentity(snap);
    const snapTitleId = getNovelIdentity({ title: snap.title });
    const candidateFiles: string[] = [`${snapHash}.json`];

    const [{ manifest }, listedFiles] = await Promise.all([
      readManifest(userId),
      listRemoteBookFiles(userId),
    ]);

    for (const entry of manifest.books) {
      const entryId =
        entry.identity ??
        getNovelIdentity({ fileName: entry.fileName, title: entry.title });
      if (
        entry.key === snap.storageKey ||
        entryId === snapIdentity ||
        getNovelIdentity({ title: entry.title }) === snapTitleId
      ) {
        if (!candidateFiles.includes(entry.file)) {
          candidateFiles.unshift(entry.file);
        }
      }
    }

    // Tambahkan file ber-hash sama (termasuk versioned `<hash>-<ts>.json` terbaru)
    for (const f of listedFiles) {
      if (f.baseHash === snapHash && !candidateFiles.includes(f.name)) {
        candidateFiles.unshift(f.name);
      }
    }

    let downloaded: StoredNovelBook | null = null;
    for (const file of candidateFiles) {
      const book = await downloadBook(userId, file);
      if (book) {
        downloaded = book;
        break;
      }
    }

    // Fallback terakhir: scan file lain di folder `books/` kalau storageKey beda normalisasi Unicode
    if (!downloaded && listedFiles.length > 0) {
      const tried = new Set(candidateFiles);
      const localBooks = await listAllStoredNovelBooksFull();
      const localHashes = new Set(localBooks.map((b) => hashNovelKey(b.storageKey)));
      for (const f of listedFiles) {
        if (tried.has(f.name)) continue;
        if (f.baseHash && localHashes.has(f.baseHash)) continue;
        const book = await downloadBook(userId, f.name);
        if (!book) continue;
        const bookId = getNovelIdentity(book);
        if (
          book.storageKey === snap.storageKey ||
          bookId === snapIdentity ||
          getNovelIdentity({ title: book.title }) === snapTitleId
        ) {
          downloaded = book;
          break;
        }
      }
    }

    if (!downloaded) {
      emitSyncStatus({ active: false, phase: 'idle' });
      return null;
    }

    const existing = await getStoredNovelBook(downloaded.storageKey);
    const merged = mergeLatestProgressIntoDownloadedBook(downloaded, existing);
    await saveStoredNovelBook(merged);
    dispatchLibraryChanged();

    emitSyncStatus({
      active: false,
      phase: 'idle',
      lastSyncedAt: Date.now(),
    });
    return merged;
  } catch (err: unknown) {
    emitSyncStatus({
      active: false,
      phase: 'idle',
      lastError: formatStorageError(err),
    });
    return null;
  }
}

/** Hapus buku (termasuk chunk parts & file ber-versi) dari cloud supaya tidak muncul lagi saat sinkron berikutnya. */
export async function deleteNovelFromCloud(
  userId: string,
  storageKey: string,
  meta?: { title?: string; fileName?: string }
): Promise<void> {
  if (!userId || !isSupabaseConfigured) return;
  try {
    const targetHash = hashNovelKey(storageKey);
    const targetIdentity = meta
      ? getNovelIdentity({ title: meta.title, fileName: meta.fileName })
      : '';
    const targetTitleId = meta?.title
      ? getNovelIdentity({ title: meta.title })
      : '';
    const [{ manifest, ok }, listedFiles] = await Promise.all([
      readManifest(userId),
      listRemoteBookFiles(userId),
    ]);

    const filesToDelete = new Set<string>();
    const matchingKeys = new Set<string>([storageKey]);
    for (const item of manifest.books) {
      const itemId =
        item.identity ??
        getNovelIdentity({ fileName: item.fileName, title: item.title });
      const itemTitleId = getNovelIdentity({ title: item.title });
      if (
        item.key === storageKey ||
        (targetIdentity && itemId === targetIdentity) ||
        (targetTitleId && itemTitleId === targetTitleId)
      ) {
        matchingKeys.add(item.key);
        if (item.file) filesToDelete.add(item.file);
      }
    }
    for (const f of listedFiles) {
      if (f.baseHash === targetHash) {
        filesToDelete.add(f.name);
      }
    }

    const partsToDelete: string[] = [];
    for (const file of filesToDelete) {
      try {
        const { data } = await novelBucket
          .download(bookPath(userId, file));
        if (data) {
          const parsed = JSON.parse(await data.text()) as Partial<CloudBookV2IndexPayload>;
          if (parsed?.v === 2 && parsed.chunked && Array.isArray(parsed.parts)) {
            partsToDelete.push(...parsed.parts.map((p) => bookPartPath(userId, p)));
          }
        }
      } catch {
        // best-effort cleanup parts
      }
    }

    const paths = [
      ...Array.from(filesToDelete).map((f) => bookPath(userId, f)),
      ...partsToDelete,
    ];
    if (paths.length > 0) {
      await novelBucket.remove(paths);
    }

    if (ok) {
      manifest.books = manifest.books.filter(
        (item) => !matchingKeys.has(item.key)
      );
      await writeManifest(userId, manifest);
    }
  } catch {
    // best-effort
  }
}

let inFlight: Promise<NovelCloudSyncResult> | null = null;
let lastCompletedAt = 0;

/**
 * Sinkronisasi dua arah otomatis & self-healing:
 * 1. Gabungkan daftar buku dari `manifest.json` + scan langsung folder `books/` (jadi tetap nemu
 *    buku dari HP/browser lain meski `manifest.json` gagal ter-upsert).
 * 2. Unduh semua buku cloud yang belum ada / lebih baru di perangkat ini, lalu gabungkan progres terbaru.
 * 3. Unggah buku lokal yang belum ada di cloud (otomatis kompres & pecah chunk <= 3.4 MB jika besar).
 */
export function syncNovelsWithCloud(
  userId: string,
  opts?: { force?: boolean }
): Promise<NovelCloudSyncResult> {
  if (!userId || !isSupabaseConfigured) {
    return Promise.resolve({ pulled: 0, pushed: 0, failed: [] });
  }
  if (inFlight) return inFlight;
  if (!opts?.force && Date.now() - lastCompletedAt < 8_000) {
    return Promise.resolve({ pulled: 0, pushed: 0, failed: [] });
  }

  inFlight = (async () => {
    let pulled = 0;
    let pushed = 0;
    const failed: Array<{ key: string; title: string; error: string }> = [];

    emitSyncStatus({
      active: true,
      phase: 'pulling',
      detail: 'Memeriksa novel di Cloud...',
    });

    try {
      const [{ manifest, ok: manifestOk }, listedFiles] = await Promise.all([
        readManifest(userId),
        listRemoteBookFiles(userId),
      ]);

      const remoteByKey = new Map<string, ManifestEntry>(
        manifest.books.map((entry) => [entry.key, entry])
      );
      const manifestFileSet = new Set(manifest.books.map((e) => e.file));
      const manifestHashSet = new Set(
        manifest.books.map((e) => hashNovelKey(e.key))
      );

      const localBooks = await listAllStoredNovelBooksFull();
      const localByKey = new Map(
        localBooks.map((book) => [book.storageKey, book])
      );
      const localIdentitySet = new Set(
        localBooks.map((book) => getNovelIdentity(book))
      );
      const localHashSet = new Set(
        localBooks.map((book) => hashNovelKey(book.storageKey))
      );

      let manifestDirty = false;
      const tombstones = loadDeletedNovelTombstones();

      // 1A. Unduh buku yang tercatat di manifest (lewati & bersihkan buku yang sudah dihapus user!)
      for (const entry of manifest.books) {
        const entryDelTs = getNovelDeletionTimestamp(
          {
            storageKey: entry.key,
            title: entry.title,
            fileName: entry.fileName,
          },
          tombstones
        );
        if (entryDelTs > 0 && (entry.updatedAt ?? 0) <= entryDelTs) {
          continue;
        }
        const local = localByKey.get(entry.key);
        if (local && local.updatedAt >= entry.updatedAt) continue;

        emitSyncStatus({
          active: true,
          phase: 'pulling',
          detail: `Mengunduh 「${entry.title}」 dari Cloud...`,
        });

        const remote = await downloadBook(userId, entry.file);
        if (!remote) continue;

        const remoteDelTs = getNovelDeletionTimestamp(remote, tombstones);
        if (remoteDelTs > 0 && (remote.updatedAt ?? 0) <= remoteDelTs) {
          continue;
        }

        const identity = getNovelIdentity(remote);
        if (localIdentitySet.has(identity) && !local) continue;

        const merged = mergeLatestProgressIntoDownloadedBook(remote, local);
        await saveStoredNovelBook(merged);
        localByKey.set(merged.storageKey, merged);
        localIdentitySet.add(identity);
        localHashSet.add(hashNovelKey(merged.storageKey));
        pulled += 1;
      }

      // 1B. Self-healing scan langsung dari folder `books/` — menangkap buku yang terunggah dari
      //     perangkat lain walaupun `manifest.json` gagal di-update atau terkena race condition!
      const latestFileByHash = new Map<
        string,
        { name: string; updatedAtMs: number }
      >();
      for (const f of listedFiles) {
        const groupKey = f.baseHash ?? f.name;
        const prev = latestFileByHash.get(groupKey);
        if (!prev || f.updatedAtMs > prev.updatedAtMs) {
          latestFileByHash.set(groupKey, {
            name: f.name,
            updatedAtMs: f.updatedAtMs,
          });
        }
      }

      for (const [hashGroup, fileInfo] of latestFileByHash.entries()) {
        if (manifestFileSet.has(fileInfo.name)) continue;
        // Jika sudah ada di lokal DAN sudah ada di manifest dengan hash sama, skip download
        if (localHashSet.has(hashGroup) && manifestHashSet.has(hashGroup)) {
          continue;
        }
        // Jika lokal sudah punya buku dengan hash sama dan tidak lebih lama dari file cloud, skip
        if (localHashSet.has(hashGroup)) {
          const matchingLocal = localBooks.find(
            (b) => hashNovelKey(b.storageKey) === hashGroup
          );
          if (
            matchingLocal &&
            matchingLocal.updatedAt >= fileInfo.updatedAtMs
          ) {
            continue;
          }
        }

        emitSyncStatus({
          active: true,
          phase: 'pulling',
          detail: 'Menyelaraskan novel dari perangkat lain...',
        });

        const remote = await downloadBook(userId, fileInfo.name);
        if (!remote) continue;

        const remoteDelTs = getNovelDeletionTimestamp(remote, tombstones);
        if (remoteDelTs > 0 && (remote.updatedAt ?? 0) <= remoteDelTs) {
          continue;
        }

        const local = localByKey.get(remote.storageKey);
        const identity = getNovelIdentity(remote);
        if (!local && !localIdentitySet.has(identity)) {
          const merged = mergeLatestProgressIntoDownloadedBook(remote, null);
          await saveStoredNovelBook(merged);
          localByKey.set(merged.storageKey, merged);
          localIdentitySet.add(identity);
          localHashSet.add(hashNovelKey(merged.storageKey));
          pulled += 1;
        } else if (local && remote.updatedAt > local.updatedAt) {
          const merged = mergeLatestProgressIntoDownloadedBook(remote, local);
          await saveStoredNovelBook(merged);
          localByKey.set(merged.storageKey, merged);
          pulled += 1;
        }

        // Perbaiki manifest yang sempat ketinggalan
        if (manifestOk && !remoteByKey.has(remote.storageKey)) {
          const entry: ManifestEntry = {
            key: remote.storageKey,
            title: remote.title,
            file: fileInfo.name,
            updatedAt: remote.updatedAt || fileInfo.updatedAtMs || Date.now(),
            sig: contentSignature(remote),
            identity,
            fileName: remote.fileName,
          };
          manifest.books.push(entry);
          remoteByKey.set(entry.key, entry);
          manifestDirty = true;
        }
      }

      if (pulled > 0) {
        dispatchLibraryChanged();
      }

      // 2. Unggah buku lokal yang belum ada di cloud (atau isi/cover-nya berubah)
      for (const book of localBooks) {
        const sig = contentSignature(book);
        const remote = remoteByKey.get(book.storageKey);
        const bookHash = hashNovelKey(book.storageKey);
        const existsInStorageFolder = latestFileByHash.has(bookHash);

        if (
          remote &&
          existsInStorageFolder &&
          remote.sig === sig &&
          remote.updatedAt >= book.updatedAt
        ) {
          continue;
        }

        emitSyncStatus({
          active: true,
          phase: 'pushing',
          detail: `Mengunggah 「${book.title}」 ke Cloud...`,
        });

        try {
          const file = await uploadBook(userId, book);
          const identity = getNovelIdentity(book);
          const stale: ManifestEntry[] = [];
          const bookTitleIdentity = getNovelIdentity({ title: book.title });

          manifest.books = manifest.books.filter((entry) => {
            if (entry.key === book.storageKey) return false;
            const otherIdentity =
              entry.identity ??
              getNovelIdentity({
                fileName: entry.fileName,
                title: entry.title,
              });
            if (
              otherIdentity === identity ||
              getNovelIdentity({ title: entry.title }) === bookTitleIdentity
            ) {
              stale.push(entry);
              return false;
            }
            return true;
          });

          for (const entry of stale) {
            if (entry.file !== file) {
              try {
                await novelBucket
                  .remove([bookPath(userId, entry.file)]);
              } catch {
                // ignore cleanup errors if DELETE policy missing
              }
            }
          }

          const newEntry: ManifestEntry = {
            key: book.storageKey,
            title: book.title,
            file,
            updatedAt: book.updatedAt,
            sig,
            identity,
            fileName: book.fileName,
          };
          manifest.books.push(newEntry);
          remoteByKey.set(book.storageKey, newEntry);
          manifestDirty = true;
          pushed += 1;
        } catch (err: unknown) {
          const msg = formatStorageError(err);
          failed.push({ key: book.storageKey, title: book.title, error: msg });
        }
      }

      if (manifestDirty && manifestOk) {
        await writeManifest(userId, manifest);
      }

      lastCompletedAt = Date.now();
      emitSyncStatus({
        active: false,
        phase: 'idle',
        lastSyncedAt: lastCompletedAt,
        lastError: failed[0]?.error,
      });
    } catch (err: unknown) {
      emitSyncStatus({
        active: false,
        phase: 'idle',
        lastError: formatStorageError(err),
      });
    }

    return { pulled, pushed, failed };
  })();

  const run = inFlight;
  run.finally(() => {
    if (inFlight === run) inFlight = null;
  });
  return run;
}
