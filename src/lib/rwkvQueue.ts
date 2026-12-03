import type { ExerciseCard } from './exerciseDeck';
import type { ReviewEvent } from './exerciseSrs';

/**
 * Klien layanan RWKV scheduling lokal (companion/rwkv-service).
 * Service dijalankan di PC: `python server.py` (port 42510).
 */

export const RWKV_DEFAULT_URL = 'https://homeserver.tailabb513.ts.net/rwkv';
export const RWKV_LOCAL_URL = 'http://127.0.0.1:42510';
export const RWKV_ENABLED_KEY = 'philia_rwkv_enabled_v1';
export const RWKV_URL_KEY = 'philia_rwkv_url_v1';

export function loadRwkvSettings(): { enabled: boolean; url: string } {
  try {
    return {
      enabled: localStorage.getItem(RWKV_ENABLED_KEY) === '1',
      url: localStorage.getItem(RWKV_URL_KEY) || RWKV_DEFAULT_URL,
    };
  } catch {
    return { enabled: false, url: RWKV_DEFAULT_URL };
  }
}

export function saveRwkvSettings(enabled: boolean, url: string): void {
  try {
    localStorage.setItem(RWKV_ENABLED_KEY, enabled ? '1' : '0');
    localStorage.setItem(RWKV_URL_KEY, url.trim() || RWKV_DEFAULT_URL);
  } catch {
    // abaikan
  }
}

/** Hash stabil 32-bit (FNV-1a) → id numerik untuk model. */
export function stableId(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % 2147483647;
}

const DECK_IDS: Record<string, number> = {
  N5: 1,
  N4: 2,
  N3: 3,
  N2: 4,
  N1: 5,
};

function cardIds(card: ExerciseCard) {
  return {
    card_id: stableId(card.id),
    note_id: stableId(`${card.exam}|${card.no}|${card.q}`),
    deck_id: DECK_IDS[card.level] ?? 9,
    preset_id: 1,
  };
}

export interface RwkvRow {
  card_id: number;
  note_id: number;
  deck_id: number;
  preset_id: number;
  day_offset: number;
  elapsed_days: number;
  elapsed_seconds: number;
  duration: number;
  state: number;
  rating: number;
}

const DAY_MS = 86_400_000;

function dayOffset(first: number, at: number): number {
  return Math.max(0, Math.floor((at - first) / DAY_MS));
}

/** Ubah log review lokal → baris histori untuk replay model. */
export function buildHistoryRows(
  events: ReviewEvent[],
  cards: Map<string, ExerciseCard>
): RwkvRow[] {
  const sorted = [...events].sort(
    (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()
  );
  if (sorted.length === 0) return [];
  const first = new Date(sorted[0].at).getTime();
  const rows: RwkvRow[] = [];
  for (const event of sorted) {
    const card = cards.get(event.cardId);
    if (!card) continue;
    const at = new Date(event.at).getTime();
    rows.push({
      ...cardIds(card),
      day_offset: dayOffset(first, at),
      elapsed_days: Math.max(0, Math.round(event.elapsedDays)),
      elapsed_seconds: Math.max(0, Math.round(event.elapsedSeconds)),
      duration: Math.max(0.5, event.durationSeconds || 8),
      state: event.state,
      rating: event.rating,
    });
  }
  return rows;
}

/** Baris query untuk kartu yang akan ditampilkan sekarang. */
export function buildQueryRows(
  items: Array<{
    card: ExerciseCard;
    state: number;
    lastReviewAt: number | null;
  }>,
  firstReviewAt: number | null,
  now = Date.now()
): RwkvRow[] {
  const first = firstReviewAt ?? now;
  return items.map(({ card, state, lastReviewAt }) => {
    const elapsedMs = lastReviewAt ? Math.max(0, now - lastReviewAt) : 0;
    return {
      ...cardIds(card),
      day_offset: dayOffset(first, now),
      elapsed_days: Math.round(elapsedMs / DAY_MS),
      elapsed_seconds: Math.round(elapsedMs / 1000),
      duration: 0,
      state,
      rating: 0,
    };
  });
}

async function post<T>(
  baseUrl: string,
  path: string,
  body: unknown,
  timeoutMs = 15000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`RWKV ${res.status}: ${text.slice(0, 160)}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkRwkvHealth(
  baseUrl: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/health`, {
        signal: controller.signal,
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const json = (await res.json()) as { ok?: boolean; error?: string };
      return { ok: Boolean(json.ok), error: json.error };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'tidak bisa terhubung',
    };
  }
}

export async function syncRwkvHistory(
  baseUrl: string,
  userId: string,
  rows: RwkvRow[]
): Promise<void> {
  await post(baseUrl, '/sync', { userId, rows });
}

export async function queryRwkvScores(
  baseUrl: string,
  userId: string,
  rows: RwkvRow[]
): Promise<number[]> {
  const json = await post<{ scores: number[] }>(baseUrl, '/query', {
    userId,
    rows,
  });
  return Array.isArray(json.scores) ? json.scores : [];
}
