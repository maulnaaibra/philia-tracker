import { bridgeFetch } from './localBridge';
import { supabase } from './supabase';

export interface CloudTrackerSession {
  id: string;
  title: string;
  category: string;
  episode: number | null;
  chapter: number | null;
  unit: string | null;
  duration_minutes: number;
  cards_mined: number;
  notes: string | null;
  logged_date: string;
  status: string;
  updated_at: string;
}

export interface TrackerCloudConfig {
  url: string;
  anonKey: string;
  token: string;
}

const PAIRED_KEY = 'philia_tracker_cloud_v1';

export function readPairedConfig(): TrackerCloudConfig | null {
  try {
    const raw = window.localStorage.getItem(PAIRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TrackerCloudConfig;
    return parsed?.token ? parsed : null;
  } catch {
    return null;
  }
}

export function savePairedConfig(config: TrackerCloudConfig) {
  try {
    window.localStorage.setItem(PAIRED_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

/**
 * Ambil (atau buat) token perangkat untuk user yang sedang login.
 * Token dipakai agent PC untuk menulis sesi langsung ke Supabase.
 */
export async function ensureTrackerDevice(
  deviceName: string
): Promise<{ token: string; deviceId: string } | null> {
  // Token asli tidak lagi disimpan plaintext di DB (hanya SHA-256 hash).
  // Gunakan ulang token tersimpan lokal bila perangkat sudah pernah dipasangkan.
  const paired = readPairedConfig();
  if (paired?.token) {
    const { data: existing } = await supabase
      .from('tracker_devices')
      .select('id')
      .eq('name', deviceName)
      .order('created_at', { ascending: false })
      .limit(1);
    const existingId = existing?.[0]?.id ? String(existing[0].id) : '';
    if (existingId) {
      return { token: paired.token, deviceId: existingId };
    }
  }

  const { data, error } = await supabase.rpc('tracker_pair', {
    p_name: deviceName,
  });
  if (error) return null;
  const payload = data as { ok?: boolean; token?: string; device_id?: string };
  if (!payload?.token || !payload?.device_id) return null;
  return { token: payload.token, deviceId: payload.device_id };
}

export async function pushCloudConfigToAgent(
  agentUrl: string,
  config: TrackerCloudConfig
): Promise<boolean> {
  const endpoint = `${agentUrl.replace(/\/$/, '')}/cloud-config`;
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  };
  try {
    const res = await fetch(endpoint, init);
    if (res.ok) return true;
  } catch {
    // fallback through Chrome extension bridge below
  }
  const bridged = await bridgeFetch(endpoint, init, 6000);
  return Boolean(bridged && bridged.ok && (!bridged.status || bridged.status < 400));
}

export async function fetchCloudPendingSessions(): Promise<
  CloudTrackerSession[]
> {
  const { data, error } = await supabase
    .from('tracker_sessions')
    .select(
      'id, title, category, episode, chapter, unit, duration_minutes, cards_mined, notes, logged_date, status, updated_at'
    )
    .eq('status', 'pending')
    .order('updated_at', { ascending: true })
    .limit(30);
  if (error || !data) return [];
  return data as CloudTrackerSession[];
}

export async function markCloudSessionImported(
  id: string,
  logId: string | null
) {
  await supabase
    .from('tracker_sessions')
    .update({ status: 'imported', log_id: logId })
    .eq('id', id);
}

export async function markCloudSessionDismissed(id: string) {
  await supabase
    .from('tracker_sessions')
    .update({ status: 'dismissed' })
    .eq('id', id);
}
