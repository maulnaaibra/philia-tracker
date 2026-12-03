export type JlptLevel = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';

export const JLPT_LEVELS: JlptLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];

export interface ExerciseCard {
  id: string;
  exam: string;
  level: JlptLevel;
  year: string;
  month: string;
  kind: string;
  label: string;
  section: string;
  bucket: 'mojigoi' | 'bunpou' | 'dokkai' | string;
  task: string;
  no: number;
  q: string;
  o: string[];
  k: number;
}

export interface ExerciseBank {
  version: number;
  level: JlptLevel;
  source: string;
  cards: ExerciseCard[];
}

export const SECTION_LABELS: Record<string, string> = {
  mojigoi: '文字・語彙',
  bunpou: '文法',
  dokkai: '読解',
  vocab: '文字・語彙',
  grammar: '文法',
  reading: '読解',
  misc: 'その他',
};

/** Subdeck gaya Anki. */
export const SECTION_NAMES: Record<string, string> = {
  mojigoi: 'Mojigoi',
  bunpou: 'Bunpou',
  dokkai: 'Dokkai',
  misc: 'Lainnya',
};

export const SECTION_ORDER = ['mojigoi', 'bunpou', 'dokkai', 'misc'];

const cache = new Map<JlptLevel, ExerciseBank>();
const inflight = new Map<JlptLevel, Promise<ExerciseBank>>();

export function loadLevelBank(level: JlptLevel): Promise<ExerciseBank> {
  const cached = cache.get(level);
  if (cached) return Promise.resolve(cached);
  const running = inflight.get(level);
  if (running) return running;

  const promise = fetch(
    `${import.meta.env.BASE_URL}data/jlpt-${level.toLowerCase()}.json`,
    { cache: 'force-cache' }
  )
    .then(async (res) => {
      if (!res.ok) throw new Error(`Bank ${level} gagal dimuat (${res.status})`);
      const json = (await res.json()) as ExerciseBank;
      cache.set(level, json);
      return json;
    })
    .finally(() => {
      inflight.delete(level);
    });

  inflight.set(level, promise);
  return promise;
}

export function examKey(card: ExerciseCard): string {
  return card.exam;
}

export interface DeckRow {
  key: string;
  label: string;
  level: JlptLevel;
  exam?: string;
  total: number;
  fresh: number;
  due: number;
  learned: number;
}

interface CardStat {
  due: number;
  fresh: number;
  learned: number;
}

export function statCards(
  cards: ExerciseCard[],
  states: Record<string, { due: string } | undefined>,
  now = Date.now()
): CardStat {
  let due = 0;
  let learned = 0;
  for (const card of cards) {
    const state = states[card.id];
    if (!state) continue;
    learned += 1;
    if (new Date(state.due).getTime() <= now) due += 1;
  }
  return { due, fresh: cards.length - learned, learned };
}

export function plainQuestion(q: string): string {
  return (q || '').replace(/\[\[\/?u\]\]/g, '');
}
