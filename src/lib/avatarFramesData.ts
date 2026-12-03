import { supabase } from './supabase';
import { normalizeAvatarFrame } from './profileMeta';

/**
 * Ambil bingkai avatar untuk banyak user sekaligus (RPC get_avatar_frames).
 * Hasil: map userId -> frame id (atau null).
 */
export async function fetchAvatarFrames(
  userIds: string[]
): Promise<Record<string, string | null>> {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (ids.length === 0) return {};
  const { data, error } = await supabase.rpc('get_avatar_frames', {
    p_ids: ids,
  });
  if (error || !Array.isArray(data)) return {};
  const map: Record<string, string | null> = {};
  for (const row of data as Array<{ id: string; avatar_frame: string | null }>) {
    map[row.id] = normalizeAvatarFrame(row.avatar_frame);
  }
  return map;
}
