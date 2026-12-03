import { DefaultScheduler } from 'ts-fsrs';

export type Rating = 1 | 2; // 1 = Again, 2 = Good

export type Scheduler = Awaited<ReturnType<typeof DefaultScheduler>>;
type FsrsCard = any;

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

/** Grade FSRS: Again = 1, Good = 3. */
const GRADE: Record<Rating, number> = { 1: 1, 2: 3 };

let schedulerPromise: Promise<Scheduler> | null = null;
const retentionSchedulers = new Map<number, Promise<Scheduler>>();

/** FSRS-7 — mesin jadwal yang dipakai Fushi/Anki modern. */
export function getScheduler(retention = 0.9): Promise<Scheduler> {
  if (retention === 0.9) {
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
  const cached = retentionSchedulers.get(retention);
  if (cached) return cached;
  const promise = DefaultScheduler({
    version: 'FSRS-7',
    desiredRetention: retention,
    enableShortTerm: true,
    learningSteps: ['1m', '10m'],
    relearningSteps: ['10m'],
    enableFuzz: false,
    maximumInterval: 36500,
  });
  retentionSchedulers.set(retention, promise);
  return promise;
}

export interface ReviewState {
  cardId: string;
  deck: string;
  due: string;
  card: string;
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

const STORE_PREFIX = 'philia_exercise_v4:';
const LOG_PREFIX = 'philia_exercise_log_v2:';

function storageKey(userId: string): string {
  return `${STORE_PREFIX}${userId || 'guest'}`;
}

function logKey(userId: string): string {
  return `${LOG_PREFIX}${userId || 'guest'}`;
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
    // private mode / kuota penuh
  }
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
    localStorage.setItem(logKey(userId), JSON.stringify(log.slice(-10000)));
  } catch {
    // abaikan
  }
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
  const value =
    (card as { dueAt?: Date; due?: Date }).dueAt ??
    (card as { due?: Date }).due;
  return (value instanceof Date ? value : new Date()).toISOString();
}

export function cardMeta(state: ReviewState | undefined): {
  state: number;
  lastReviewAt: Date | null;
  reps: number;
  stability: number;
  difficulty: number;
} {
  if (!state) {
    return { state: 0, lastReviewAt: null, reps: 0, stability: 0, difficulty: 0 };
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
    grade: GRADE[rating] ?? 3,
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

/** Interval untuk tombol Again / Good. */
export function previewIntervals(
  scheduler: Scheduler,
  state: ReviewState | undefined,
  now = new Date()
): Record<Rating, string> {
  const labels: Record<Rating, string> = { 1: '—', 2: '—' };
  try {
    const card = cardFor(scheduler, state, now);
    const preview = loose(scheduler).preview({ card, now });
    for (const item of preview) {
      if (item.grade !== 1 && item.grade !== 3) continue;
      const key: Rating = item.grade === 1 ? 1 : 2;
      const due = item.card?.dueAt;
      const ms = Math.max(
        0,
        (due instanceof Date ? due : new Date()).getTime() - now.getTime()
      );
      labels[key] = formatDuration(ms);
    }
  } catch {
    // biarkan default
  }
  return labels;
}

/** Estimasi retensi sekarang (0..1) untuk badge. */
export function currentRetention(
  scheduler: Scheduler,
  state: ReviewState | undefined,
  now = new Date()
): number | null {
  if (!state) return null;
  try {
    const card = cardFor(scheduler, state, now);
    const meta = card as {
      lastReviewAt?: Date;
      stability?: number;
      stabilityFast?: number;
      difficulty?: number;
    };
    const model = scheduler as unknown as {
      model?: {
        forgettingCurve?: (memoryState: unknown, elapsedDays: number) => number;
      };
    };
    if (!meta.lastReviewAt || !model.model?.forgettingCurve) return null;
    const elapsedDays = Math.max(
      0,
      (now.getTime() - meta.lastReviewAt.getTime()) / 86_400_000
    );
    const value = model.model.forgettingCurve(meta, elapsedDays);
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}
