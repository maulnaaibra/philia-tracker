import type { ImmersionLog } from '../types';

export const MAX_LEVEL = 100;

const DEVELOPER_IDS = new Set<string>([
  '5a18ac32-9f26-4391-952d-a7b6d9974f1e',
]);
const DEVELOPER_USERNAMES = new Set<string>(['ibracihuy', 'maul']);

export function isDeveloper(
  userId?: string | null,
  username?: string | null
): boolean {
  if (userId && DEVELOPER_IDS.has(userId.toLowerCase())) return true;
  if (username && DEVELOPER_USERNAMES.has(username.toLowerCase())) return true;
  return false;
}

export interface XpInfo {
  xp: number;
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
  title: string;
}

/** Role berdasarkan rentang level (maks Level 100). */
export function roleForLevel(level: number): string {
  if (level >= 100) return 'Legend';
  if (level >= 86) return 'Elite / Vanguard';
  if (level >= 66) return 'Veteran';
  if (level >= 46) return 'Contributor';
  if (level >= 26) return 'Regular';
  if (level >= 11) return 'Member';
  return 'Newcomer';
}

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
  while (remaining >= need && level < MAX_LEVEL) {
    remaining -= need;
    level += 1;
    need = 300 + (level - 1) * 120;
  }

  if (level >= MAX_LEVEL) {
    return {
      xp: safeXp,
      level: MAX_LEVEL,
      currentLevelXp: 0,
      nextLevelXp: 0,
      progressPct: 100,
      title: roleForLevel(MAX_LEVEL),
    };
  }

  return {
    xp: safeXp,
    level,
    currentLevelXp: remaining,
    nextLevelXp: need,
    progressPct: Math.min(100, Math.round((remaining / need) * 100)),
    title: roleForLevel(level),
  };
}

/** (Kompatibilitas) hitung level dari semua log tanpa klaim. */
export function computeXp(logs: ImmersionLog[]): XpInfo {
  return levelFromXp(logs.reduce((sum, log) => sum + logXp(log), 0));
}
