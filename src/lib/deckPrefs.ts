export interface DeckSettings {
  desiredRetention: number;
  newPerDay: number;
  maxReviewsPerDay: number;
  learningSteps: string;
}

export const DEFAULT_DECK_SETTINGS: DeckSettings = {
  desiredRetention: 0.9,
  newPerDay: 20,
  maxReviewsPerDay: 200,
  learningSteps: '1m,10m',
};

export interface Subdeck {
  id: string;
  level: string;
  name: string;
  section: string;
}

interface DeckPrefs {
  names: Record<string, string>;
  order: Record<string, string[]>;
  hidden: string[];
  descriptions: Record<string, string>;
  settings: Record<string, DeckSettings>;
  subdecks: Subdeck[];
}

const KEY = 'philia_exercise_deck_prefs_v1';

const empty: DeckPrefs = {
  names: {},
  order: {},
  hidden: [],
  descriptions: {},
  settings: {},
  subdecks: [],
};

export function loadDeckPrefs(): DeckPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...empty };
    const parsed = JSON.parse(raw) as Partial<DeckPrefs>;
    return {
      names: parsed.names ?? {},
      order: parsed.order ?? {},
      hidden: parsed.hidden ?? [],
      descriptions: parsed.descriptions ?? {},
      settings: parsed.settings ?? {},
      subdecks: parsed.subdecks ?? [],
    };
  } catch {
    return { ...empty };
  }
}

export function saveDeckPrefs(prefs: DeckPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // abaikan
  }
}

export type { DeckPrefs };
