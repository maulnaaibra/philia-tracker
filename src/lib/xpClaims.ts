import { supabase } from './supabase';
import { logXp } from '../utils/xp';
import type { ImmersionLog } from '../types';

export interface XpClaimRow {
  log_id: string;
  xp: number;
}

export async function fetchXpClaims(
  userId: string
): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from('log_exp_claims')
    .select('log_id, xp')
    .eq('user_id', userId);
  if (error || !Array.isArray(data)) return {};
  const map: Record<string, number> = {};
  for (const row of data as XpClaimRow[]) {
    map[row.log_id] = Number(row.xp) || 0;
  }
  return map;
}

/** Klaim EXP untuk daftar log. Mengembalikan total EXP yang baru diklaim. */
export async function claimXpForLogs(
  userId: string,
  logs: ImmersionLog[]
): Promise<number> {
  const rows = logs.map((log) => ({
    user_id: userId,
    log_id: log.id,
    xp: logXp(log),
  }));
  if (!rows.length) return 0;
  const total = rows.reduce((sum, row) => sum + row.xp, 0);
  const { error } = await supabase
    .from('log_exp_claims')
    .upsert(rows, { onConflict: 'user_id,log_id', ignoreDuplicates: true });
  if (error) throw error;
  return total;
}
