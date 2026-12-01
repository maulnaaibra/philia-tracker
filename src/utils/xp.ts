import type { ImmersionLog } from '../types';

export interface XpInfo {
  xp: number;
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
  title: string;
}

const LEVEL_TITLES = [
  'Pemula',
  'Pelajar',
  'Pembelajar Rutin',
  'Pengembara Bahasa',
  'Pembaca Aktif',
  'Penikmat Imersi',
  'Veteran Imersi',
  'Master Imersi',
  'Legenda Philia',
];

/** XP = menit (1) + kartu (3) + karakter/100. */
export function computeXp(logs: ImmersionLog[]): XpInfo {
  const totalMinutes = logs.reduce(
    (sum, log) => sum + (log.duration_minutes || 0),
    0
  );
  const totalCards = logs.reduce((sum, log) => sum + (log.cards_mined || 0), 0);
  const totalChars = logs.reduce(
    (sum, log) => sum + (log.characters_read || 0),
    0
  );
  const xp = Math.floor(totalMinutes + totalCards * 3 + totalChars / 100);

  // Level curve: butuh 300 * level XP untuk naik dari level n ke n+1.
  let level = 1;
  let remaining = xp;
  let need = 300;
  while (remaining >= need && level < 99) {
    remaining -= need;
    level += 1;
    need = 300 + (level - 1) * 120;
  }

  return {
    xp,
    level,
    currentLevelXp: remaining,
    nextLevelXp: need,
    progressPct: Math.min(100, Math.round((remaining / need) * 100)),
    title: LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, level - 1)],
  };
}
