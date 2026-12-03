export interface ExerciseCard {
  id: string;
  u: string;
  l: string;
  b: 'mojigoi' | 'bunpou' | 'dokkai' | string;
  t: string;
  n: string;
  q: string;
  p: string;
  o: string[];
  k: number;
  x: string;
}

export interface ExerciseBank {
  version: number;
  source: string;
  cards: ExerciseCard[];
}

export type ExerciseDeck = 'all' | 'mojigoi' | 'bunpou' | 'dokkai';

export interface ReviewState {
  cardId: string;
  deck: string;
  due: string;
  intervalDays: number;
  ease: number;
  reps: number;
  lapses: number;
  lastRating: number | null;
}

export type Rating = 1 | 2 | 3 | 4; // lagi, sulit, bagus, mudah

const STORE_PREFIX = 'philia_exercise_v1:';

function storageKey(userId: string): string {
  return `${STORE_PREFIX}${userId || 'guest'}`;
}

export function loadReviewStates(userId: string): Record<string, ReviewState> {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ReviewState>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveReviewStates(
  userId: string,
  states: Record<string, ReviewState>
): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(states));
  } catch {
    // storage penuh / private mode: abaikan
  }
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Jadwal ala Anki: 4 tombol rating. */
export function scheduleReview(
  current: ReviewState | undefined,
  cardId: string,
  deck: string,
  rating: Rating,
  now = Date.now()
): ReviewState {
  const isNew = !current || current.reps === 0;
  let ease = current?.ease ?? 2.5;
  let intervalDays = current?.intervalDays ?? 0;
  let reps = current?.reps ?? 0;
  let lapses = current?.lapses ?? 0;
  let dueAt = now;

  if (isNew) {
    if (rating === 1) {
      intervalDays = 10 / (24 * 60);
      dueAt = now + 10 * MINUTE;
    } else if (rating === 2) {
      intervalDays = 6 / 24;
      dueAt = now + 6 * 60 * MINUTE;
    } else if (rating === 3) {
      intervalDays = 1;
      dueAt = now + DAY;
    } else {
      intervalDays = 4;
      dueAt = now + 4 * DAY;
    }
    reps = 1;
  } else {
    if (rating === 1) {
      lapses += 1;
      ease = Math.max(1.3, ease - 0.2);
      intervalDays = 10 / (24 * 60);
      dueAt = now + 10 * MINUTE;
    } else if (rating === 2) {
      ease = Math.max(1.3, ease - 0.15);
      intervalDays = Math.max(1, intervalDays * 1.2);
      dueAt = now + intervalDays * DAY;
    } else if (rating === 3) {
      intervalDays = Math.max(1, intervalDays * ease);
      dueAt = now + intervalDays * DAY;
    } else {
      ease = Math.min(3.2, ease + 0.15);
      intervalDays = Math.max(2, intervalDays * ease * 1.3);
      dueAt = now + intervalDays * DAY;
    }
    reps += 1;
  }

  return {
    cardId,
    deck,
    due: new Date(dueAt).toISOString(),
    intervalDays,
    ease,
    reps,
    lapses,
    lastRating: rating,
  };
}

export function describeNextInterval(
  current: ReviewState | undefined,
  cardId: string,
  deck: string,
  rating: Rating
): string {
  const next = scheduleReview(current, cardId, deck, rating);
  const ms = new Date(next.due).getTime() - Date.now();
  if (ms < 60 * MINUTE) return `${Math.max(1, Math.round(ms / MINUTE))} mnt`;
  if (ms < DAY) return `${Math.round(ms / (60 * MINUTE))} jam`;
  const days = Math.round(ms / DAY);
  if (days < 30) return `${days} hari`;
  if (days < 365) return `${Math.round(days / 30)} bln`;
  return `${(days / 365).toFixed(1)} thn`;
}

let bankCache: ExerciseBank | null = null;

export async function loadExerciseBank(): Promise<ExerciseBank> {
  if (bankCache) return bankCache;
  const res = await fetch(`${import.meta.env.BASE_URL}data/jlpt-n4.json`, {
    cache: 'force-cache',
  });
  if (!res.ok) throw new Error(`Gagal memuat bank soal (${res.status})`);
  const json = (await res.json()) as ExerciseBank;
  bankCache = json;
  return json;
}
