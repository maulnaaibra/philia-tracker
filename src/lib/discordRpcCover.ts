import { isSupabaseConfigured, supabase } from './supabase';

export const RPC_COVERS_BUCKET = 'rpc-covers';
const CACHE_STORAGE_KEY = 'philia_rpc_cover_cache_v1';
const MAX_CACHE_ENTRIES = 100;
const MAX_DIMENSION = 512;
const MAX_BYTES = 150 * 1024;
const JPEG_QUALITIES = [0.84, 0.72, 0.6, 0.48];

const memoryCache = new Map<string, string>();
const inflightUploads = new Map<string, Promise<string | null>>();
let storageCacheLoaded = false;

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local')
  ) {
    return true;
  }
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
  }
  return false;
}

export function isValidPublicDiscordCoverUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256 || /\s/.test(trimmed)) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('blob:') || lower.startsWith('data:')) return null;
  if (!lower.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (isPrivateOrLocalHostname(parsed.hostname)) return null;
    return trimmed;
  } catch {
    return null;
  }
}

function loadPersistentCache(): void {
  if (storageCacheLoaded || typeof window === 'undefined') return;
  storageCacheLoaded = true;
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && isValidPublicDiscordCoverUrl(v)) {
        memoryCache.set(k, v);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function savePersistentCache(): void {
  if (typeof window === 'undefined') return;
  try {
    while (memoryCache.size > MAX_CACHE_ENTRIES) {
      const oldest = memoryCache.keys().next().value;
      if (!oldest) break;
      memoryCache.delete(oldest);
    }
    const obj: Record<string, string> = {};
    memoryCache.forEach((v, k) => {
      obj[k] = v;
    });
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // ignore quota errors
  }
}

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

async function computeCoverHash(bookKey: string, coverSrc: string): Promise<string> {
  const fingerprint = `${bookKey}:${coverSrc.length}:${coverSrc.slice(0, 128)}:${coverSrc.slice(-64)}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(fingerprint);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      const bytes = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < 8; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return hex;
    }
  } catch {
    // fall through to FNV-1a
  }
  return fnv1aHex(fingerprint);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load cover image'));
    img.src = src;
  });
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

async function compressCoverToJpeg(src: string): Promise<Blob | null> {
  const img = await loadImageElement(src);
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (!nw || !nh) return null;

  const scale = Math.min(1, MAX_DIMENSION / Math.max(nw, nh));
  const width = Math.max(1, Math.round(nw * scale));
  const height = Math.max(1, Math.round(nh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Fill dark backdrop so transparent PNGs convert cleanly to JPEG
  ctx.fillStyle = '#0b121c';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let lastBlob: Blob | null = null;
  for (const quality of JPEG_QUALITIES) {
    const blob = await canvasToJpegBlob(canvas, quality);
    if (!blob) continue;
    lastBlob = blob;
    if (blob.size <= MAX_BYTES) {
      return blob;
    }
  }
  return lastBlob && lastBlob.size <= 512 * 1024 ? lastBlob : null;
}

export interface ResolveDiscordRpcCoverParams {
  bookKey: string;
  remoteCoverUrl?: string | null;
  localCoverDataUrl?: string | null;
}

export async function resolveDiscordRpcCoverUrl({
  bookKey,
  remoteCoverUrl,
  localCoverDataUrl,
}: ResolveDiscordRpcCoverParams): Promise<string | null> {
  // 1) Already a valid public HTTPS URL
  const validRemote = isValidPublicDiscordCoverUrl(remoteCoverUrl);
  if (validRemote) return validRemote;

  const validLocalAsUrl = isValidPublicDiscordCoverUrl(localCoverDataUrl);
  if (validLocalAsUrl) return validLocalAsUrl;

  // 2) Local EPUB / IndexedDB cover (data:image/... or blob:)
  if (!localCoverDataUrl || typeof localCoverDataUrl !== 'string') return null;
  const trimmed = localCoverDataUrl.trim();
  const lower = trimmed.toLowerCase();
  if (!lower.startsWith('data:image/') && !lower.startsWith('blob:')) {
    return null;
  }

  if (!isSupabaseConfigured || typeof document === 'undefined') {
    return null;
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (!userId) return null;

    loadPersistentCache();
    const hash = await computeCoverHash(bookKey || 'book', trimmed);
    const cacheKey = `${userId}:${hash}`;

    const cached = memoryCache.get(cacheKey);
    if (cached && isValidPublicDiscordCoverUrl(cached)) {
      return cached;
    }

    const existingInflight = inflightUploads.get(cacheKey);
    if (existingInflight) {
      return existingInflight;
    }

    const task = (async (): Promise<string | null> => {
      try {
        const blob = await compressCoverToJpeg(trimmed);
        if (!blob || blob.size === 0) return null;

        const objectPath = `${userId}/${hash}.jpg`;
        const { error } = await supabase.storage
          .from(RPC_COVERS_BUCKET)
          .upload(objectPath, blob, {
            contentType: 'image/jpeg',
            upsert: true,
            cacheControl: '31536000',
          });
        if (error) {
          console.warn('[Discord RPC Cover] Upload failed:', error.message);
          return null;
        }

        const { data: pubData } = supabase.storage
          .from(RPC_COVERS_BUCKET)
          .getPublicUrl(objectPath);
        const publicUrl = isValidPublicDiscordCoverUrl(pubData?.publicUrl);
        if (!publicUrl) return null;

        memoryCache.set(cacheKey, publicUrl);
        savePersistentCache();
        return publicUrl;
      } catch (err) {
        console.warn('[Discord RPC Cover] Failed to prepare cover:', err);
        return null;
      } finally {
        inflightUploads.delete(cacheKey);
      }
    })();

    inflightUploads.set(cacheKey, task);
    return task;
  } catch {
    return null;
  }
}
