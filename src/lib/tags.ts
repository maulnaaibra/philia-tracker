import { supabase } from './supabase';

export interface UserTag {
  name: string;
  color: string;
}

const CACHE_KEY = 'philia_log_tags_v1';

export const TAG_COLORS = [
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#06b6d4',
  '#3b82f6',
  '#ef4444',
  '#64748b',
];

export function normalizeTagName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 24);
}

export function tagColorOf(name: string, palette: UserTag[]): string {
  const found = palette.find(
    (tag) => tag.name.toLowerCase() === name.toLowerCase()
  );
  if (found) return found.color;
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return TAG_COLORS[hash % TAG_COLORS.length];
}

export function loadTagPalette(): UserTag[] {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as UserTag[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (tag) =>
          tag && typeof tag.name === 'string' && typeof tag.color === 'string'
      )
      .map((tag) => ({ name: tag.name, color: tag.color }));
  } catch {
    return [];
  }
}

export function cacheTagPalette(tags: UserTag[]): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(tags));
  } catch {
    // ignore
  }
}

export async function fetchUserTags(userId?: string): Promise<UserTag[]> {
  const cached = loadTagPalette();
  if (!userId) return cached;
  try {
    const { data, error } = await supabase
      .from('user_tags')
      .select('name, color')
      .order('created_at', { ascending: true });
    if (error || !data) return cached;
    const remote = (data as UserTag[]).filter(
      (tag) => tag?.name && tag?.color
    );
    const merged = [...remote];
    for (const tag of cached) {
      if (!merged.some((r) => r.name.toLowerCase() === tag.name.toLowerCase())) {
        merged.push(tag);
      }
    }
    cacheTagPalette(merged);
    return merged;
  } catch {
    return cached;
  }
}

export async function createUserTag(
  userId: string | undefined,
  name: string,
  color: string
): Promise<UserTag> {
  const clean = normalizeTagName(name);
  const tag: UserTag = { name: clean, color };
  const palette = loadTagPalette();
  const existing = palette.find(
    (item) => item.name.toLowerCase() === clean.toLowerCase()
  );
  if (existing) return existing;

  cacheTagPalette([...palette, tag]);
  if (!userId) return tag;

  try {
    const { data, error } = await supabase
      .from('user_tags')
      .insert({ user_id: userId, name: clean, color })
      .select('name, color')
      .single();
    if (!error && data) {
      const saved = data as UserTag;
      const refreshed = loadTagPalette().map((item) =>
        item.name.toLowerCase() === saved.name.toLowerCase() ? saved : item
      );
      cacheTagPalette(refreshed);
      return saved;
    }
  } catch {
    // tag tetap tersimpan lokal kalau DB belum siap
  }
  return tag;
}

export function sanitizeLogTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const clean = normalizeTagName(item);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 6) break;
  }
  return out;
}
