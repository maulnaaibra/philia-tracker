import type { CustomGoal, ImmersionLog, Profile } from '../types';
import { getLocalDateString } from '../utils/stats';
import { isSupabaseConfigured, supabase } from './supabase';

export const DEMO_MODE_KEY = 'immersiontrack_demo_mode';
const DEMO_LOGS_KEY = 'immersiontrack_demo_logs_v2';
const DEMO_PROFILE_KEY = 'immersiontrack_demo_profile_v2';
const GOALS_STORAGE_PREFIX = 'immersiontrack_goals_v1_';
const GOALS_UPDATED_AT_PREFIX = 'immersiontrack_goals_updated_at_v1_';
const GOALS_CHANGED_EVENT = 'immersiontrack:goals-changed';
const goalsPushTimers = new Map<string, number>();

export const DEMO_USER_ID = 'local-workspace-user';

function dateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return getLocalDateString(d);
}

function dateFuture(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return getLocalDateString(d);
}

export function createDefaultDemoProfile(): Profile {
  return {
    id: DEMO_USER_ID,
    full_name: 'Maulana',
    avatar_url: null,
    target_language: 'Japanese',
    daily_goal_minutes: 90,
    created_at: new Date().toISOString(),
  };
}

export function createDemoLogs(): ImmersionLog[] {
  const entries: Array<
    Omit<ImmersionLog, 'id' | 'user_id' | 'created_at' | 'logged_date'> & {
      daysAgo: number;
    }
  > = [
    { daysAgo: 0, title: 'Sousou no Frieren', category: 'anime', duration_minutes: 48, cards_mined: 7, notes: 'Episode 18-19 tanpa subtitle, dialog mulai terasa natural.' },
    { daysAgo: 0, title: 'Steins;Gate', category: 'visual_novel', duration_minutes: 35, cards_mined: 9, notes: 'Chapter 4, banyak istilah sci-fi tapi konteksnya kebaca.' },
    { daysAgo: 1, title: 'Yotsuba&! Vol. 4', category: 'manga', duration_minutes: 45, cards_mined: 6, notes: 'Selesai 2 chapter, baca lancar hampir tanpa kamus.' },
    { daysAgo: 1, title: 'Nihongo con Teppei Z', category: 'audio', duration_minutes: 40, cards_mined: 2, notes: 'Dengar sambil jalan pagi, fokus intonasi.' },
    { daysAgo: 2, title: 'Re:Zero kara Hajimeru Isekai Seikatsu Vol. 1', category: 'light_novel', duration_minutes: 65, cards_mined: 14, notes: 'Tembus 18 halaman hari ini.' },
    { daysAgo: 2, title: 'Anki Core 2k/6k Sentence Mining', category: 'study', duration_minutes: 25, cards_mined: 18, notes: 'Review harian + tambah kartu dari VN.' },
    { daysAgo: 3, title: 'Dungeon Meshi', category: 'anime', duration_minutes: 50, cards_mined: 5, notes: 'Episode 11-12 JP sub, kosakata memasak.' },
    { daysAgo: 3, title: 'Comprehensible Japanese', category: 'video', duration_minutes: 35, cards_mined: 4, notes: 'Video vlog kehidupan sehari-hari di Kyoto.' },
    { daysAgo: 4, title: 'Steins;Gate', category: 'visual_novel', duration_minutes: 75, cards_mined: 15, notes: 'Sesi membaca panjang sore hari.' },
    { daysAgo: 5, title: 'Nihongo con Teppei Z', category: 'audio', duration_minutes: 55, cards_mined: 3, notes: '3 episode berturut-turut.' },
    { daysAgo: 5, title: 'Konbini Ningen', category: 'book', duration_minutes: 45, cards_mined: 11, notes: 'Narasi orang pertama cukup mudah diikuti.' },
    { daysAgo: 6, title: 'Sousou no Frieren', category: 'anime', duration_minutes: 72, cards_mined: 8, notes: 'Maraton 3 episode.' },
    { daysAgo: 7, title: 'Yotsuba&! Vol. 4', category: 'manga', duration_minutes: 60, cards_mined: 9, notes: 'Membaca santai sebelum tidur.' },
    { daysAgo: 8, title: 'Comprehensible Japanese', category: 'video', duration_minutes: 45, cards_mined: 5, notes: 'Intermediate playlist.' },
    { daysAgo: 9, title: 'Re:Zero kara Hajimeru Isekai Seikatsu Vol. 1', category: 'light_novel', duration_minutes: 80, cards_mined: 16, notes: 'Adegan aksi mulai seru.' },
    { daysAgo: 10, title: 'Anki Core 2k/6k Sentence Mining', category: 'study', duration_minutes: 30, cards_mined: 20, notes: 'Retention rate 91%.' },
    { daysAgo: 10, title: 'Dungeon Meshi', category: 'anime', duration_minutes: 48, cards_mined: 6, notes: 'Episode 9-10.' },
    { daysAgo: 11, title: 'Kimi no Na wa', category: 'movie', duration_minutes: 106, cards_mined: 12, notes: 'Full movie dengan Japanese subtitle.' },
    { daysAgo: 13, title: 'Steins;Gate', category: 'visual_novel', duration_minutes: 90, cards_mined: 17, notes: 'Chapter 3 selesai.' },
    { daysAgo: 14, title: 'Nihongo con Teppei Z', category: 'audio', duration_minutes: 45, cards_mined: 2, notes: 'Shadowing ringan.' },
    { daysAgo: 15, title: 'Sousou no Frieren', category: 'anime', duration_minutes: 50, cards_mined: 7, notes: 'Episode 14-15.' },
    { daysAgo: 16, title: 'Konbini Ningen', category: 'book', duration_minutes: 55, cards_mined: 10, notes: 'Setengah buku terlewati.' },
    { daysAgo: 17, title: 'Yotsuba&! Vol. 4', category: 'manga', duration_minutes: 40, cards_mined: 4, notes: 'Kosa kata sehari-hari.' },
    { daysAgo: 19, title: 'Comprehensible Japanese', category: 'video', duration_minutes: 50, cards_mined: 6, notes: 'Topik kuliner Jepang.' },
    { daysAgo: 21, title: 'Steins;Gate', category: 'visual_novel', duration_minutes: 85, cards_mined: 14, notes: 'Texthooker + Philia lancar.' },
    { daysAgo: 23, title: 'Dungeon Meshi', category: 'anime', duration_minutes: 48, cards_mined: 5, notes: 'Episode 7-8.' },
    { daysAgo: 25, title: 'Nihongo con Teppei Z', category: 'audio', duration_minutes: 35, cards_mined: 0, notes: 'Passive listening di perjalanan.' },
    { daysAgo: 27, title: 'Re:Zero kara Hajimeru Isekai Seikatsu Vol. 1', category: 'light_novel', duration_minutes: 60, cards_mined: 12, notes: 'Bab 2.' },
    { daysAgo: 29, title: 'Anki Core 2k/6k Sentence Mining', category: 'study', duration_minutes: 25, cards_mined: 15, notes: 'Sapu bersih due cards.' },
    { daysAgo: 32, title: 'Sousou no Frieren', category: 'anime', duration_minutes: 48, cards_mined: 6, notes: 'Episode 10-11.' },
    { daysAgo: 35, title: 'Yotsuba&! Vol. 3', category: 'manga', duration_minutes: 55, cards_mined: 8, notes: 'Tamat volume 3!' },
    { daysAgo: 38, title: 'Comprehensible Japanese', category: 'video', duration_minutes: 40, cards_mined: 4, notes: 'Beginner-Intermediate bridge.' },
    { daysAgo: 41, title: 'Steins;Gate', category: 'visual_novel', duration_minutes: 70, cards_mined: 11, notes: 'Mulai rute awal.' },
    { daysAgo: 44, title: 'Nihongo con Teppei Z', category: 'audio', duration_minutes: 30, cards_mined: 1, notes: 'Podcast pagi.' },
    { daysAgo: 47, title: 'Sousou no Frieren', category: 'anime', duration_minutes: 48, cards_mined: 5, notes: 'Episode 6-7.' },
    { daysAgo: 51, title: 'Konbini Ningen', category: 'book', duration_minutes: 40, cards_mined: 9, notes: 'Bab pembuka.' },
    { daysAgo: 55, title: 'Dungeon Meshi', category: 'anime', duration_minutes: 48, cards_mined: 4, notes: 'Episode 3-4.' },
    { daysAgo: 60, title: 'Yotsuba&! Vol. 3', category: 'manga', duration_minutes: 45, cards_mined: 7, notes: 'Latihan membaca cepat.' },
    { daysAgo: 66, title: 'Anki Core 2k/6k Sentence Mining', category: 'study', duration_minutes: 20, cards_mined: 15, notes: 'Setup deck awal.' },
    { daysAgo: 72, title: 'Sousou no Frieren', category: 'anime', duration_minutes: 72, cards_mined: 8, notes: 'Mulai immersion tracker!' },
  ];

  return entries.map((item, idx) => {
    const logged_date = dateOffset(item.daysAgo);
    return {
      id: `log-${idx + 1}`,
      user_id: DEMO_USER_ID,
      title: item.title,
      category: item.category,
      duration_minutes: item.duration_minutes,
      cards_mined: item.cards_mined,
      notes: item.notes,
      logged_date,
      created_at: `${logged_date}T12:${String(59 - (idx % 50)).padStart(2, '0')}:00.000Z`,
    };
  });
}

export function createDefaultGoals(): CustomGoal[] {
  return [
    {
      id: 'goal-monthly-all',
      title: 'Target 30 Jam Bulan Ini',
      targetHours: 30,
      track: 'all',
      startDate: dateOffset(20),
      deadline: dateFuture(10),
    },
    {
      id: 'goal-listening-100',
      title: 'Listening Marathon 25 Jam',
      targetHours: 25,
      track: 'listening',
      startDate: dateOffset(45),
      deadline: dateFuture(25),
    },
    {
      id: 'goal-reading-20',
      title: 'Reading Challenge 20 Jam',
      targetHours: 20,
      track: 'reading',
      startDate: dateOffset(35),
      deadline: dateFuture(20),
    },
  ];
}

export function loadDemoProfile(): Profile {
  try {
    const raw = localStorage.getItem(DEMO_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Profile;
      if (parsed.full_name === 'Maulana (Demo)') {
        const cleaned = { ...parsed, full_name: 'Maulana' };
        saveDemoProfile(cleaned);
        return cleaned;
      }
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  const fresh = createDefaultDemoProfile();
  saveDemoProfile(fresh);
  return fresh;
}

export function saveDemoProfile(profile: Profile): void {
  try {
    localStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function loadDemoLogs(): ImmersionLog[] {
  try {
    const raw = localStorage.getItem(DEMO_LOGS_KEY);
    if (raw) {
      return JSON.parse(raw) as ImmersionLog[];
    }
  } catch {
    // ignore storage errors
  }
  const seed = createDemoLogs();
  saveDemoLogs(seed);
  return seed;
}

export function saveDemoLogs(logs: ImmersionLog[]): void {
  try {
    localStorage.setItem(DEMO_LOGS_KEY, JSON.stringify(logs));
  } catch {
    // ignore storage errors
  }
}

export function resetDemoLogs(): ImmersionLog[] {
  const seed = createDemoLogs();
  saveDemoLogs(seed);
  return seed;
}

export function clearDemoLogs(): ImmersionLog[] {
  saveDemoLogs([]);
  return [];
}

function parseValidGoals(rawList: unknown): CustomGoal[] {
  if (!Array.isArray(rawList)) return [];
  const out: CustomGoal[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const g = item as Partial<CustomGoal>;
    const id = typeof g.id === 'string' ? g.id.trim().slice(0, 80) : '';
    const title =
      typeof g.title === 'string' ? g.title.trim().slice(0, 120) : '';
    const targetHours = Number(g.targetHours);
    const track =
      g.track === 'all' ||
      g.track === 'listening' ||
      g.track === 'reading' ||
      g.track === 'study'
        ? g.track
        : 'all';
    const startDate =
      typeof g.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(g.startDate)
        ? g.startDate
        : '';
    const deadline =
      typeof g.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(g.deadline)
        ? g.deadline
        : '';
    if (
      !id ||
      !title ||
      !Number.isFinite(targetHours) ||
      targetHours <= 0 ||
      !startDate ||
      !deadline
    ) {
      continue;
    }
    out.push({
      id,
      title,
      targetHours: Math.round(targetHours * 10) / 10,
      track,
      startDate,
      deadline,
    });
  }
  return out.slice(0, 30);
}

function getLocalGoalsUpdatedAt(userId: string): number {
  try {
    const raw = localStorage.getItem(`${GOALS_UPDATED_AT_PREFIX}${userId}`);
    const num = Number(raw || '0');
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

function scheduleUserGoalsCloudPush(
  userId: string,
  goals: CustomGoal[],
  updatedAt: number
): void {
  if (
    !userId ||
    userId === DEMO_USER_ID ||
    userId === 'default' ||
    !isSupabaseConfigured ||
    typeof window === 'undefined'
  ) {
    return;
  }
  const existing = goalsPushTimers.get(userId);
  if (existing !== undefined) {
    window.clearTimeout(existing);
  }
  const timer = window.setTimeout(() => {
    goalsPushTimers.delete(userId);
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user?.id !== userId) return;
        await supabase.auth.updateUser({
          data: {
            user_goals_v1: {
              updatedAt,
              goals: goals.slice(0, 30),
            },
          },
        });
      } catch {
        // ignore cloud sync error for goals
      }
    })();
  }, 600);
  goalsPushTimers.set(userId, timer);
}

export function loadUserGoals(userId: string): CustomGoal[] {
  try {
    const raw = localStorage.getItem(`${GOALS_STORAGE_PREFIX}${userId}`);
    if (raw) {
      return JSON.parse(raw) as CustomGoal[];
    }
  } catch {
    // ignore storage errors
  }
  const defaults = createDefaultGoals();
  try {
    localStorage.setItem(
      `${GOALS_STORAGE_PREFIX}${userId}`,
      JSON.stringify(defaults)
    );
  } catch {
    // ignore storage errors
  }
  return defaults;
}

export function saveUserGoals(
  userId: string,
  goals: CustomGoal[],
  opts?: { fromCloud?: boolean; updatedAt?: number }
): void {
  const ts =
    typeof opts?.updatedAt === 'number' && Number.isFinite(opts.updatedAt)
      ? opts.updatedAt
      : Date.now();
  try {
    localStorage.setItem(
      `${GOALS_STORAGE_PREFIX}${userId}`,
      JSON.stringify(goals)
    );
    localStorage.setItem(`${GOALS_UPDATED_AT_PREFIX}${userId}`, String(ts));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(GOALS_CHANGED_EVENT, { detail: { userId } })
    );
  }
  if (!opts?.fromCloud) {
    scheduleUserGoalsCloudPush(userId, goals, ts);
  }
}

export function pullUserGoalsFromUserMeta(
  userId: string,
  authMeta?: Record<string, unknown> | null
): boolean {
  if (!userId || userId === DEMO_USER_ID || userId === 'default') return false;
  const raw = authMeta?.user_goals_v1;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const cloud = raw as { updatedAt?: unknown; goals?: unknown };
  const cloudUpdatedAt = Number(cloud.updatedAt);
  if (!Number.isFinite(cloudUpdatedAt) || cloudUpdatedAt <= 0) return false;
  if (!Array.isArray(cloud.goals)) return false;
  if (cloudUpdatedAt <= getLocalGoalsUpdatedAt(userId)) return false;

  const validGoals = parseValidGoals(cloud.goals);
  saveUserGoals(userId, validGoals, {
    fromCloud: true,
    updatedAt: cloudUpdatedAt,
  });
  return true;
}

export function subscribeUserGoalsChanges(
  userId: string,
  callback: (goals: CustomGoal[]) => void
): () => void {
  if (typeof window === 'undefined' || !userId) return () => {};
  const customHandler = (e: Event) => {
    const detail = (e as CustomEvent<{ userId?: string }>).detail;
    if (!detail?.userId || detail.userId === userId) {
      callback(loadUserGoals(userId));
    }
  };
  const storageHandler = (e: StorageEvent) => {
    if (!e.key || e.key === `${GOALS_STORAGE_PREFIX}${userId}`) {
      callback(loadUserGoals(userId));
    }
  };
  window.addEventListener(GOALS_CHANGED_EVENT, customHandler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(GOALS_CHANGED_EVENT, customHandler);
    window.removeEventListener('storage', storageHandler);
  };
}

export interface WorkspaceBackup {
  version: 1;
  exportedAt: string;
  profile: Profile | null;
  logs: ImmersionLog[];
  goals: CustomGoal[];
}

export function exportWorkspaceJson(
  logs: ImmersionLog[],
  profile: Profile | null,
  goals: CustomGoal[]
): string {
  const payload: WorkspaceBackup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    logs,
    goals,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseWorkspaceBackup(raw: string): WorkspaceBackup {
  const parsed = JSON.parse(raw) as Partial<WorkspaceBackup>;
  if (!Array.isArray(parsed.logs)) {
    throw new Error('Format file backup tidak valid (data logs tidak ditemukan).');
  }
  return {
    version: 1,
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    profile: parsed.profile ?? null,
    logs: parsed.logs,
    goals: Array.isArray(parsed.goals) ? parsed.goals : [],
  };
}
