import { supabase } from './supabase';

const ENABLED_STORAGE_KEY = 'philia_discord_notify_enabled_v1';

export interface DiscordNotifyResult {
  ok: boolean;
  httpStatus?: number;
  code?: string;
  error?: string;
  hint?: string;
  discordStatus?: number;
  discordStatusText?: string;
  discordBody?: string;
  messageId?: string;
}

export interface DiscordSessionPayload {
  title: string;
  category: string;
  duration_minutes: number;
  cards_mined?: number | null;
  characters_read?: number | null;
  notes?: string | null;
  logged_date?: string | null;
}

export function loadDiscordNotifyEnabled(): boolean {
  try {
    const raw = localStorage.getItem(ENABLED_STORAGE_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function saveDiscordNotifyEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

async function parseErrorResponse(
  error: unknown
): Promise<DiscordNotifyResult> {
  const errObj = error as {
    message?: string;
    context?: Response;
  };
  const res = errObj?.context;
  if (res && typeof res.text === 'function') {
    const httpStatus = res.status;
    let text = '';
    try {
      text = await res.clone().text();
    } catch {
      try {
        text = await res.text();
      } catch {
        text = '';
      }
    }
    if (text) {
      try {
        const parsed = JSON.parse(text) as Partial<DiscordNotifyResult>;
        return {
          ok: false,
          httpStatus,
          code: parsed.code || `HTTP_${httpStatus}`,
          error: parsed.error || `Gagal mengirim ke Discord (HTTP ${httpStatus}).`,
          hint: parsed.hint,
          discordStatus: parsed.discordStatus,
          discordStatusText: parsed.discordStatusText,
          discordBody: parsed.discordBody,
        };
      } catch {
        return {
          ok: false,
          httpStatus,
          code: `HTTP_${httpStatus}`,
          error: text.slice(0, 300) || `Gagal mengirim ke Discord (HTTP ${httpStatus}).`,
        };
      }
    }
    return {
      ok: false,
      httpStatus,
      code: `HTTP_${httpStatus}`,
      error: errObj.message || `Gagal mengirim ke Discord (HTTP ${httpStatus}).`,
    };
  }
  return {
    ok: false,
    code: 'NETWORK_ERROR',
    error: errObj?.message || 'Tidak dapat terhubung ke fungsi discord-notify.',
  };
}

async function invokeDiscordNotify(
  body: Record<string, unknown>
): Promise<DiscordNotifyResult> {
  try {
    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (sessionErr || !token) {
      const result: DiscordNotifyResult = {
        ok: false,
        code: 'UNAUTHENTICATED',
        error: 'Silakan login terlebih dahulu untuk mengirim notifikasi Discord.',
      };
      console.error('[Philia Discord] Gagal kirim ke Discord:', result);
      return result;
    }

    const { data, error } = await supabase.functions.invoke('discord-notify', {
      body,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (error) {
      const parsed = await parseErrorResponse(error);
      console.error('[Philia Discord] Gagal kirim ke Discord:', parsed);
      return parsed;
    }

    const resData = (data ?? {}) as Partial<DiscordNotifyResult>;
    if (!resData.ok) {
      const fail: DiscordNotifyResult = {
        ok: false,
        code: resData.code || 'UNKNOWN_ERROR',
        error: resData.error || 'Discord mengembalikan respons gagal.',
        hint: resData.hint,
        discordStatus: resData.discordStatus,
        discordStatusText: resData.discordStatusText,
        discordBody: resData.discordBody,
      };
      console.error('[Philia Discord] Gagal kirim ke Discord:', fail);
      return fail;
    }

    const okResult: DiscordNotifyResult = {
      ok: true,
      discordStatus: resData.discordStatus,
      messageId: resData.messageId,
    };
    console.info('[Philia Discord] Terkirim ke Discord:', okResult);
    return okResult;
  } catch (err) {
    const result: DiscordNotifyResult = {
      ok: false,
      code: 'CLIENT_ERROR',
      error: err instanceof Error ? err.message : String(err),
    };
    console.error('[Philia Discord] Gagal kirim ke Discord:', result);
    return result;
  }
}

export async function notifyDiscordSession(
  payload: DiscordSessionPayload
): Promise<DiscordNotifyResult> {
  if (!loadDiscordNotifyEnabled()) {
    return { ok: false, code: 'DISABLED' };
  }
  return invokeDiscordNotify({
    action: 'session',
    title: payload.title,
    category: payload.category,
    duration_minutes: payload.duration_minutes,
    cards_mined: payload.cards_mined ?? 0,
    characters_read: payload.characters_read ?? null,
    notes: payload.notes ?? '',
    logged_date: payload.logged_date ?? null,
  });
}

export async function testDiscordWebhook(): Promise<DiscordNotifyResult> {
  return invokeDiscordNotify({ action: 'test' });
}
