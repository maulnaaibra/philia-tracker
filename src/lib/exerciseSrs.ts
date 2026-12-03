import { DefaultScheduler } from 'ts-fsrs';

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

export type Rating = 1 | 2 | 3 | 4; // lagi, sulit, bagus, mudah

export type Scheduler = Awaited<ReturnType<typeof DefaultScheduler>>;
type FsrsCard = any; // bentuk kartu FSRS-7 (stability, stabilityFast, dueAt, ...)

interface LooseScheduler {
  newCard(input: { now: Date }): FsrsCard;
  review(input: { card: FsrsCard; grade: number; now: Date }): { card: FsrsCard };
  preview(input: { card: FsrsCard; now: Date }): Iterable<{
    grade: number;
    card: FsrsCard;
  }>;
}

function loose(scheduler: Scheduler): LooseScheduler {
  return scheduler as unknown as LooseScheduler;
}

/** Jadwal kartu (FSRS-7) yang disimpan di localStorage. */
export interface ReviewState {
  cardId: string;
  deck: string;
  due: string;
  card: string;
}

let schedulerPromise: Promise<Scheduler> | null = null;

/** FSRS-7 — mesin jadwal yang dipakai Fushi/Anki modern untuk jatuh tempo kartu. */
export function getScheduler(): Promise<Scheduler> {
  if (!schedulerPromise) {
    schedulerPromise = DefaultScheduler({
      version: 'FSRS-7',
      desiredRetention: 0.9,
      enableShortTerm: true,
      learningSteps: ['1m', '10m'],
      relearningSteps: ['10m'],
      enableFuzz: false,
      maximumInterval: 36500,
    });
  }
  return schedulerPromise;
}

function serializeCard(card: FsrsCard): string {
  return JSON.stringify(card, (_key, value) =>
    value instanceof Date ? { __date: value.toISOString() } : value
  );
}

function reviveCard(raw: string): FsrsCard {
  return JSON.parse(raw, (_key, value) =>
    value && typeof value === 'object' && typeof value.__date === 'string'
      ? new Date(value.__date)
      : value
  ) as FsrsCard;
}

const STORE_PREFIX = 'philia_exercise_v3:';
const LOG_PREFIX = 'philia_exercise_log_v1:';

function storageKey(userId: string): string {
  return `${STORE_PREFIX}${userId || 'guest'}`;
}

function logKey(userId: string): string {
  return `${LOG_PREFIX}${userId || 'guest'}`;
}

export interface ReviewEvent {
  cardId: string;
  deck: string;
  rating: Rating;
  at: string;
  /** state FSRS sebelum jawaban: 0 new, 1 learning, 2 review, 3 relearning */
  state: number;
  elapsedDays: number;
  elapsedSeconds: number;
  durationSeconds: number;
}

export function loadReviewLog(userId: string): ReviewEvent[] {
  try {
    const raw = localStorage.getItem(logKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReviewEvent[]) : [];
  } catch {
    return [];
  }
}

export function appendReviewLog(userId: string, event: ReviewEvent): void {
  try {
    const log = loadReviewLog(userId);
    log.push(event);
    localStorage.setItem(logKey(userId), JSON.stringify(log.slice(-5000)));
  } catch {
    // abaikan
  }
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
    // private mode / kuota penuh: abaikan
  }
}

function cardFor(
  scheduler: Scheduler,
  state: ReviewState | undefined,
  now: Date
): FsrsCard {
  const s = loose(scheduler);
  if (!state) return s.newCard({ now });
  try {
    return reviveCard(state.card);
  } catch {
    return s.newCard({ now });
  }
}

function dueIso(card: FsrsCard): string {
  const value = (card as { dueAt?: Date; due?: Date }).dueAt ??
    (card as { due?: Date }).due;
  return (value instanceof Date ? value : new Date()).toISOString();
}

/** Info ringkas kartu FSRS (untuk log & fitur RWKV). */
export function cardMeta(state: ReviewState | undefined): {
  state: number;
  lastReviewAt: Date | null;
  reps: number;
  stability: number;
  difficulty: number;
} {
  if (!state) {
    return {
      state: 0,
      lastReviewAt: null,
      reps: 0,
      stability: 0,
      difficulty: 0,
    };
  }
  try {
    const card = reviveCard(state.card);
    return {
      state: Number(card?.state ?? 0),
      lastReviewAt:
        card?.lastReviewAt instanceof Date ? card.lastReviewAt : null,
      reps: Number(card?.reps ?? 0),
      stability: Number(card?.stability ?? 0),
      difficulty: Number(card?.difficulty ?? 0),
    };
  } catch {
    return { state: 0, lastReviewAt: null, reps: 0, stability: 0, difficulty: 0 };
  }
}

/** Terapkan rating → state baru (FSRS-7). */
export function applyRating(
  scheduler: Scheduler,
  state: ReviewState | undefined,
  cardId: string,
  deck: string,
  rating: Rating,
  now = new Date()
): ReviewState {
  const card = cardFor(scheduler, state, now);
  const result = loose(scheduler).review({
    card,
    grade: rating,
    now,
  });
  return {
    cardId,
    deck,
    due: dueIso(result.card),
    card: serializeCard(result.card),
  };
}

function formatDuration(ms: number): string {
  const minute = 60_000;
  const day = 24 * 60 * minute;
  if (ms < minute) return '<1 mnt';
  if (ms < 60 * minute) return `${Math.round(ms / minute)} mnt`;
  if (ms < day) return `${Math.round(ms / (60 * minute))} jam`;
  const days = ms / day;
  if (days < 31) return `${Math.round(days)} hr`;
  if (days < 365) return `${Math.round(days / 30)} bln`;
  return `${(days / 365).toFixed(1)} thn`;
}

/** Label interval untuk tiap tombol rating (Again/Hard/Good/Easy). */
export function previewIntervals(
  scheduler: Scheduler,
  state: ReviewState | undefined,
  now = new Date()
): Record<Rating, string> {
  const labels = { 1: '—', 2: '—', 3: '—', 4: '—' } as Record<Rating, string>;
  try {
    const card = cardFor(scheduler, state, now);
    const preview = loose(scheduler).preview({ card, now });
    for (const item of preview) {
      const due = item.card?.dueAt;
      const ms = Math.max(
        0,
        (due instanceof Date ? due : new Date()).getTime() - now.getTime()
      );
      labels[item.grade as Rating] = formatDuration(ms);
    }
  } catch {
    // biarkan label default
  }
  return labels;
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
