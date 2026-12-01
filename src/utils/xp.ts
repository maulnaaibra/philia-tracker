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

/** EXP satu sesi: menit (1) + kartu (3) + karakter/100. */
export function logXp(log: ImmersionLog): number {
  const minutes = Math.max(0, log.duration_minutes || 0);
  const cards = Math.max(0, log.cards_mined || 0);
  const chars = Math.max(0, log.characters_read || 0);
  return Math.max(1, Math.floor(minutes + cards * 3 + chars / 100));
}

/** Hitung level dari total EXP yang sudah diklaim. */
export function levelFromXp(xp: number): XpInfo {
  const safeXp = Math.max(0, Math.floor(xp));
  let level = 1;
  let remaining = safeXp;
  let need = 300;
  while (remaining >= need && level < 99) {
    remaining -= need;
    level += 1;
    need = 300 + (level - 1) * 120;
  }
  return {
    xp: safeXp,
    level,
    currentLevelXp: remaining,
    nextLevelXp: need,
    progressPct: Math.min(100, Math.round((remaining / need) * 100)),
    title: LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, level - 1)],
  };
}

/** (Kompatibilitas) hitung level dari semua log tanpa klaim. */
export function computeXp(logs: ImmersionLog[]): XpInfo {
  return levelFromXp(logs.reduce((sum, log) => sum + logXp(log), 0));
}
