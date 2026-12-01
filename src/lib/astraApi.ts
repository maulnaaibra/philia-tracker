export type AstraBoard = 'jlpt' | 'week' | 'cards';

export type AstraApiLevel = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';

export interface AstraJlptScore {
  correct: number;
  total: number;
  percent: number;
  time_ms: number;
  finished_at: number;
}

export interface AstraWeekScore {
  answers: number;
  paper: number;
  exam: number;
  practice: number;
}

export interface AstraCardsScore {
  known: number;
  kotoba: number;
  bunpou: number;
}

export interface AstraApiRow {
  rank: number;
  name: string;
  avatar: string | null;
  score: AstraJlptScore | AstraWeekScore | AstraCardsScore;
  display: { value: string; detail: string };
}

export interface AstraApiResponse {
  board: AstraBoard;
  level: AstraApiLevel | null;
  week_start: string | null;
  lang: 'id' | 'en';
  title: string;
  note: string;
  url: string;
  generated_at: number;
  total: number;
  rows: AstraApiRow[];
}

const BASE = 'https://astra.philiaspace.my.id';

interface CacheEntry {
  at: number;
  data: AstraApiResponse;
}

const cache = new Map<string, CacheEntry>();

export interface AstraApiOptions {
  board?: AstraBoard;
  level?: AstraApiLevel | '';
  limit?: number;
  lang?: 'id' | 'en';
}

export async function fetchAstraLeaderboard(
  opts: AstraApiOptions = {}
): Promise<AstraApiResponse> {
  const params = new URLSearchParams();
  if (opts.board) params.set('board', opts.board);
  if (opts.level) params.set('level', opts.level);
  if (opts.limit) params.set('limit', String(opts.limit));
  if (opts.lang) params.set('lang', opts.lang);
  const key = params.toString();

  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) {
    return hit.data;
  }

  const res = await fetch(`${BASE}/api/public/leaderboard?${key}`, {
    method: 'GET',
  });

  if (res.status === 429) {
    if (hit) return hit.data;
    const wait = Number(res.headers.get('Retry-After') ?? '60');
    throw new Error(`Batas permintaan astraJLPT tercapai, coba lagi ${wait} detik.`);
  }
  if (!res.ok) {
    let message = `astraJLPT ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      // ignore non-JSON
    }
    throw new Error(message);
  }

  const data = (await res.json()) as AstraApiResponse;
  cache.set(key, { at: Date.now(), data });
  return data;
}
