import { supabase } from './supabase';
import {
  getNovelIdentity,
  listAllStoredNovelBooksFull,
  saveStoredNovelBook,
  type StoredNovelBook,
} from './epubReaderStore';

/**
 * Sinkronisasi FILE novel (isi buku) ke Supabase Storage.
 *
 * Sebelumnya hanya progres baca yang masuk cloud, jadi kalau buka dari
 * browser/perangkat lain daftar novel kelihatan kosong. Sekarang buku
 * otomatis diunggah dan diunduh, tanpa tombol manual.
 */

const BUCKET = 'novel-library';
const MANIFEST_NAME = 'manifest.json';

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

function hashKey(key: string): string {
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
    book.coverDataUrl ? hashKey(book.coverDataUrl) : 'no-cover',
  ].join(':');
}

function manifestPath(userId: string): string {
  return `${userId}/${MANIFEST_NAME}`;
}

function bookPath(userId: string, file: string): string {
  return `${userId}/books/${file}`;
}

async function readManifest(userId: string): Promise<Manifest> {
  try {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .download(manifestPath(userId));
    if (error || !data) return { v: 1, books: [] };
    const text = await data.text();
    const parsed = JSON.parse(text) as Manifest;
    if (!parsed || !Array.isArray(parsed.books)) return { v: 1, books: [] };
    return { v: 1, books: parsed.books };
  } catch {
    return { v: 1, books: [] };
  }
}

async function writeManifest(userId: string, manifest: Manifest): Promise<void> {
  const blob = new Blob([JSON.stringify(manifest)], {
    type: 'application/json',
  });
  await supabase.storage
    .from(BUCKET)
    .upload(manifestPath(userId), blob, {
      upsert: true,
      contentType: 'application/json',
    });
}

async function uploadBook(userId: string, book: StoredNovelBook) {
  const file = `${hashKey(book.storageKey)}.json`;
  const payload = new Blob([JSON.stringify({ v: 1, book })], {
    type: 'application/json',
  });
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(bookPath(userId, file), payload, {
      upsert: true,
      contentType: 'application/json',
    });
  if (error) throw error;
  return file;
}

async function downloadBook(userId: string, file: string) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .download(bookPath(userId, file));
  if (error || !data) return null;
  try {
    const parsed = JSON.parse(await data.text()) as {
      v: number;
      book: StoredNovelBook;
    };
    return parsed?.book ?? null;
  } catch {
    return null;
  }
}

/** Hapus buku dari cloud supaya tidak muncul lagi saat sinkron berikutnya. */
export async function deleteNovelFromCloud(
  userId: string,
  storageKey: string
): Promise<void> {
  try {
    const manifest = await readManifest(userId);
    const entry = manifest.books.find((item) => item.key === storageKey);
    manifest.books = manifest.books.filter((item) => item.key !== storageKey);
    if (entry) {
      await supabase.storage.from(BUCKET).remove([bookPath(userId, entry.file)]);
    }
    await writeManifest(userId, manifest);
  } catch {
    // best-effort
  }
}

let inFlight: Promise<{ pulled: number; pushed: number }> | null = null;

/**
 * Tarik buku yang belum ada di perangkat ini, lalu unggah buku lokal
 * yang belum ada di cloud (atau isinya berubah).
 */
export function syncNovelsWithCloud(
  userId: string
): Promise<{ pulled: number; pushed: number }> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    let pulled = 0;
    let pushed = 0;
    try {
      const manifest = await readManifest(userId);
      const remoteByKey = new Map(
        manifest.books.map((entry) => [entry.key, entry])
      );
      const localBooks = await listAllStoredNovelBooksFull();
      const localByKey = new Map(
        localBooks.map((book) => [book.storageKey, book])
      );

      // 1. Unduh buku yang belum ada / lebih baru di cloud.
      const localIdentitySet = new Set(
        localBooks.map((book) => getNovelIdentity(book))
      );
      for (const entry of manifest.books) {
        const local = localByKey.get(entry.key);
        if (local && local.updatedAt >= entry.updatedAt) continue;
        const remote = await downloadBook(userId, entry.file);
        if (!remote) continue;
        // Buku yang sama tapi kunci berbeda (nama file beda normalisasi)
        // jangan diduplikasi.
        const identity = getNovelIdentity(remote);
        if (localIdentitySet.has(identity) && !local) continue;
        await saveStoredNovelBook(remote);
        localByKey.set(remote.storageKey, remote);
        localIdentitySet.add(identity);
        pulled += 1;
      }

      // 2. Unggah buku lokal yang belum ada di cloud / isinya berubah.
      let manifestDirty = false;
      for (const book of localBooks) {
        const sig = contentSignature(book);
        const remote = remoteByKey.get(book.storageKey);
        if (remote && remote.sig === sig && remote.updatedAt >= book.updatedAt) {
          continue;
        }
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
            await supabase.storage
              .from(BUCKET)
              .remove([bookPath(userId, entry.file)]);
          }
          manifest.books.push({
            key: book.storageKey,
            title: book.title,
            file,
            updatedAt: book.updatedAt,
            sig,
            identity,
            fileName: book.fileName,
          });
          manifestDirty = true;
          pushed += 1;
        } catch {
          // Lewati buku yang gagal (misal terlalu besar), jangan blokir lainnya.
        }
      }

      if (manifestDirty) {
        await writeManifest(userId, manifest);
      }
    } catch {
      // Diam saja: sinkronisasi file bersifat best-effort.
    }
    return { pulled, pushed };
  })();

  const run = inFlight;
  run.finally(() => {
    if (inFlight === run) inFlight = null;
  });
  return run;
}
