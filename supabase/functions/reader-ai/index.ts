// Supabase Edge Function: relay "Tanya AI" Philia Tracker ke server AI OpenAI-compatible.
//
// - Default upstream: relay pribadi (9Router) di READER_AI_UPSTREAM_URL dengan model
//   DeepSeek V4.1 Flash. Key disimpan di secret server READER_AI_UPSTREAM_KEY
//   (fallback OPENCODE_GO_API_KEY).
// - User yang login Supabase mendapat kuota gratis harian (default 10.000 token,
//   20 request, cooldown 5 detik).
// - Kalau upstream-nya OpenCode resmi (opencode.ai), user bisa mengirim header
//   `x-opencode-user-key: oc_sk_...` untuk memakai API key OpenCode miliknya sendiri.

const ALLOWED_ORIGINS = new Set([
  'https://philiatracker.my.id',
  'https://www.philiatracker.my.id',
]);

const DEFAULT_UPSTREAM_URL = 'http://103.103.20.219:20128/v1/chat/completions';
const UPSTREAM_URL =
  (Deno.env.get('READER_AI_UPSTREAM_URL') ?? DEFAULT_UPSTREAM_URL).trim() ||
  DEFAULT_UPSTREAM_URL;
const UPSTREAM_IS_OPENCODE = UPSTREAM_URL.includes('opencode.ai');
const UPSTREAM_UA = 'philia-tracker-reader-ai/1.0';

function envNumber(name: string, fallback: number): number {
  const raw = Deno.env.get(name);
  if (raw === undefined || raw === null || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const UPSTREAM_API_KEY = (
  Deno.env.get('READER_AI_UPSTREAM_KEY') ??
  Deno.env.get('OPENCODE_GO_API_KEY') ??
  ''
).trim();
const FREE_MODEL =
  (Deno.env.get('READER_AI_FREE_MODEL') ?? 'deepseek-v4.1-flash').trim() ||
  'deepseek-v4.1-flash';
const DAILY_TOKEN_LIMIT = envNumber('READER_AI_DAILY_TOKENS', 10000);
const DAILY_REQUEST_LIMIT = envNumber('READER_AI_DAILY_REQUESTS', 20);
const COOLDOWN_SECONDS = envNumber('READER_AI_COOLDOWN_SECONDS', 5);
const FREE_MAX_OUTPUT_TOKENS = Math.max(
  128,
  envNumber('READER_AI_MAX_OUTPUT_TOKENS', 3000)
);
const OWN_MAX_OUTPUT_TOKENS = 4096;
const RESERVE_CHUNK_TOKENS = 128;
const OWNER_EMAILS = new Set(
  (Deno.env.get('READER_AI_OWNER_EMAILS') ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const allow = isAllowedOrigin(origin) ? origin : 'https://philiatracker.my.id';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers':
      'authorization, apikey, content-type, x-client-info, x-opencode-user-key',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function jsonResponse(
  req: Request,
  body: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function errorResponse(req: Request, status: number, message: string): Response {
  return jsonResponse(req, { error: { message } }, status);
}

interface AuthedUser {
  id: string;
  email: string;
}

async function verifyUser(req: Request): Promise<AuthedUser | null> {
  const auth = req.headers.get('authorization') || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  const token = m ? m[1].trim() : '';
  if (!token) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: ANON_KEY || SERVICE_ROLE_KEY,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string; email?: string };
    if (!data || typeof data.id !== 'string' || !data.id) return null;
    return {
      id: data.id,
      email: typeof data.email === 'string' ? data.email.toLowerCase() : '',
    };
  } catch {
    return null;
  }
}

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 200);
    throw new Error(`RPC ${name} HTTP ${res.status}: ${detail}`);
  }
  return (await res.json()) as T;
}

interface ReserveResult {
  ok: boolean;
  reason?: string;
  reserved_tokens?: number;
  used_tokens?: number;
  requests?: number;
  token_limit?: number;
  request_limit?: number;
  remaining_tokens?: number;
  retry_after?: number;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function sanitizeMessages(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 40) return null;
  const out: ChatMessage[] = [];
  let totalChars = 0;
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const rec = item as { role?: unknown; content?: unknown };
    if (
      rec.role !== 'system' &&
      rec.role !== 'user' &&
      rec.role !== 'assistant'
    ) {
      return null;
    }
    if (typeof rec.content !== 'string') return null;
    const content = rec.content.trim();
    if (!content) continue;
    totalChars += content.length;
    if (totalChars > 30000) return null;
    out.push({ role: rec.role, content: content.slice(0, 12000) });
  }
  if (out.length === 0) return null;
  if (!out.some((m) => m.role === 'user')) return null;
  return out;
}

function resolveReasoningEffort(model: string): string {
  const m = model.toLowerCase();
  if (m.includes('subq') || m.includes('savant')) return 'low';
  if (m.startsWith('step-')) return 'low';
  if (m.includes('deepseek')) return 'none';
  return '';
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function wibDayKey(): string {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

async function readUpstreamError(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    try {
      const j = JSON.parse(raw) as {
        error?: { message?: string; msg?: string } | string;
        message?: string;
      };
      if (typeof j.error === 'string') return j.error.slice(0, 200);
      if (j.error && typeof j.error === 'object') {
        const msg = j.error.message || j.error.msg;
        if (typeof msg === 'string' && msg.trim()) return msg.trim().slice(0, 200);
      }
      if (typeof j.message === 'string' && j.message.trim()) {
        return j.message.trim().slice(0, 200);
      }
    } catch {
      // bukan JSON
    }
    return raw.trim().slice(0, 200);
  } catch {
    return '';
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return errorResponse(req, 405, 'Method tidak didukung.');
  }

  try {
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      return errorResponse(req, 500, 'Konfigurasi server Supabase belum lengkap.');
    }

    const user = await verifyUser(req);
    if (!user) {
      return errorResponse(
        req,
        401,
        'Sesi login akun Philia tidak valid atau kedaluwarsa. Silakan login ulang lalu coba lagi.'
      );
    }

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return errorResponse(req, 400, 'Body request tidak valid.');
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return errorResponse(req, 400, 'Body request tidak valid.');
    }

    const messages = sanitizeMessages(body.messages);
    if (!messages) {
      return errorResponse(req, 400, 'Format pesan AI tidak valid atau terlalu panjang.');
    }

    const rawUserKey = UPSTREAM_IS_OPENCODE
      ? (req.headers.get('x-opencode-user-key') || '').trim()
      : '';
    if (
      rawUserKey &&
      (!rawUserKey.startsWith('oc_sk_') || rawUserKey.length > 240)
    ) {
      return errorResponse(
        req,
        400,
        'API key OpenCode sendiri harus diawali "oc_sk_..." dan valid.'
      );
    }
    const ownKey = rawUserKey;
    const useOwnKey = Boolean(ownKey);
    const serverKey = UPSTREAM_API_KEY;
    if (!useOwnKey && !serverKey) {
      return errorResponse(
        req,
        503,
        'Key server AI belum diset. Hubungi admin Philia Tracker.'
      );
    }

    const isOwner = Boolean(user.email && OWNER_EMAILS.has(user.email));
    const requestedStream = Boolean(body.stream);
    const requestedModel =
      typeof body.model === 'string' ? body.model.trim().slice(0, 80) : '';
    const requestedMaxRaw = Math.round(Number(body.max_tokens) || 0);
    const temperatureRaw = Number(body.temperature);
    const temperature = Number.isFinite(temperatureRaw)
      ? Math.min(1, Math.max(0, temperatureRaw))
      : 0.3;

    const model = useOwnKey ? requestedModel || 'step-5' : FREE_MODEL;
    const requestedMax = useOwnKey
      ? Math.min(
          OWN_MAX_OUTPUT_TOKENS,
          Math.max(64, requestedMaxRaw || 2048)
        )
      : Math.min(
          FREE_MAX_OUTPUT_TOKENS,
          Math.max(64, requestedMaxRaw || FREE_MAX_OUTPUT_TOKENS)
        );
    let maxTokens = requestedMax;

    let quota: { userId: string; day: string; reserved: number } | null = null;
    let quotaSettled = false;

    const settleQuota = async (actualTokens: number) => {
      if (!quota || quotaSettled) return;
      quotaSettled = true;
      try {
        await rpc('reader_ai_finalize', {
          p_user_id: quota.userId,
          p_day: quota.day,
          p_delta_tokens: Math.max(0, Math.round(actualTokens)) - quota.reserved,
        });
      } catch {
        // jangan gagalkan respons user hanya karena gagal update kuota
      }
    };

    const refundQuota = async () => {
      if (!quota || quotaSettled) return;
      quotaSettled = true;
      try {
        await rpc('reader_ai_finalize', {
          p_user_id: quota.userId,
          p_day: quota.day,
          p_delta_tokens: -quota.reserved,
        });
      } catch {
        // abaikan
      }
    };

    if (!useOwnKey && !isOwner) {
      const day = wibDayKey();
      const reserveAmount = Math.min(maxTokens, RESERVE_CHUNK_TOKENS);
      let reserve: ReserveResult;
      try {
        reserve = await rpc<ReserveResult>('reader_ai_reserve', {
          p_user_id: user.id,
          p_day: day,
          p_token_limit: DAILY_TOKEN_LIMIT,
          p_request_limit: DAILY_REQUEST_LIMIT,
          p_cooldown_seconds: COOLDOWN_SECONDS,
          p_reserve_tokens: reserveAmount,
        });
      } catch (err) {
        return errorResponse(
          req,
          500,
          `Gagal memeriksa kuota AI: ${String((err as Error)?.message || err).slice(0, 160)}`
        );
      }

      if (!reserve.ok) {
        if (reserve.reason === 'cooldown') {
          return errorResponse(
            req,
            429,
            `Sabar dulu ${reserve.retry_after ?? COOLDOWN_SECONDS} detik sebelum mengirim kalimat berikutnya.`
          );
        }
        if (reserve.reason === 'request_limit') {
          return errorResponse(
            req,
            429,
            `Batas ${reserve.request_limit ?? DAILY_REQUEST_LIMIT} request AI gratis hari ini sudah habis. Reset tengah malam WIB.`
          );
        }
        return errorResponse(
          req,
          429,
          `Kuota AI gratis hari ini sudah habis (${Number(
            reserve.used_tokens ?? 0
          ).toLocaleString('id-ID')} / ${Number(
            reserve.token_limit ?? DAILY_TOKEN_LIMIT
          ).toLocaleString('id-ID')} token). Reset tengah malam WIB.`
        );
      }

      const reserved = Math.max(1, Number(reserve.reserved_tokens) || reserveAmount);
      const remainingAfter = Math.max(0, Number(reserve.remaining_tokens) || 0);
      // Batasi output agar total pemakaian request ini tidak melewati sisa kuota.
      maxTokens = Math.min(maxTokens, reserved + remainingAfter);
      if (maxTokens < 64) {
        await rpc('reader_ai_finalize', {
          p_user_id: user.id,
          p_day: day,
          p_delta_tokens: -reserved,
        }).catch(() => {});
        return errorResponse(
          req,
          429,
          'Sisa kuota AI gratis hari ini tidak cukup untuk satu jawaban. Reset tengah malam WIB.'
        );
      }
      quota = { userId: user.id, day, reserved };
    }

    const reasoningEffort = resolveReasoningEffort(model);
    const upstreamPayload: Record<string, unknown> = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
      ...(requestedStream ? { stream: true } : {}),
    };

    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(UPSTREAM_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${useOwnKey ? ownKey : serverKey}`,
          'User-Agent': UPSTREAM_UA,
          'x-opencode-session': `philia-web-${user.id.slice(0, 8)}`,
        },
        body: JSON.stringify(upstreamPayload),
      });
    } catch (err) {
      await refundQuota();
      return errorResponse(
        req,
        502,
        `Gagal terhubung ke server AI: ${String(
          (err as Error)?.message || err
        ).slice(0, 160)}`
      );
    }

    if (!upstreamRes.ok) {
      const detail = await readUpstreamError(upstreamRes);
      await refundQuota();
      if (upstreamRes.status === 401 || upstreamRes.status === 403) {
        return errorResponse(
          req,
          upstreamRes.status,
          useOwnKey
            ? 'API key OpenCode Go milikmu ditolak atau sudah dicabut. Periksa lagi key oc_sk_... kamu.'
            : 'Key server AI ditolak atau dicabut. Hubungi admin Philia Tracker.'
        );
      }
      if (upstreamRes.status === 429) {
        return errorResponse(
          req,
          429,
          useOwnKey
            ? 'Kuota / rate limit OpenCode Go kamu sedang penuh. Coba lagi nanti.'
            : 'Kuota / rate limit server AI sedang penuh. Coba lagi nanti.'
        );
      }
      const status =
        upstreamRes.status >= 400 && upstreamRes.status < 500
          ? upstreamRes.status
          : 502;
      return errorResponse(
        req,
        status,
        detail
          ? `Server AI error (HTTP ${upstreamRes.status}): ${detail}`
          : `Server AI error (HTTP ${upstreamRes.status}).`
      );
    }

    const upstreamCtype = upstreamRes.headers.get('content-type') || '';
    const isJsonResponse =
      !requestedStream ||
      !upstreamRes.body ||
      upstreamCtype.toLowerCase().includes('application/json');

    if (isJsonResponse) {
      const text = await upstreamRes.text();
      let actualTokens = estimateTokens(JSON.stringify(messages) + text);
      try {
        const parsed = JSON.parse(text) as {
          usage?: { total_tokens?: number };
          choices?: Array<{ message?: { content?: string } }>;
        };
        if (parsed.usage && Number(parsed.usage.total_tokens) > 0) {
          actualTokens = Number(parsed.usage.total_tokens);
        } else if (parsed.choices?.[0]?.message?.content) {
          actualTokens = estimateTokens(
            JSON.stringify(messages) + parsed.choices[0].message.content
          );
        }
      } catch {
        // biarkan pakai estimasi
      }
      await settleQuota(actualTokens);
      return new Response(text, {
        status: 200,
        headers: {
          ...corsHeaders(req),
          'Content-Type':
            upstreamCtype || 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    const decoder = new TextDecoder();
    let sseBuffer = '';
    let usageTotal = 0;
    let contentChars = 0;
    const promptChars = JSON.stringify(messages).length;

    const transform = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        if (!quota || quotaSettled) return;
        try {
          sseBuffer += decoder.decode(chunk, { stream: true });
          let nl = sseBuffer.indexOf('\n');
          while (nl !== -1) {
            const line = sseBuffer.slice(0, nl).trim();
            sseBuffer = sseBuffer.slice(nl + 1);
            nl = sseBuffer.indexOf('\n');
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const j = JSON.parse(payload) as {
                usage?: { total_tokens?: number };
                choices?: Array<{
                  delta?: { content?: string; reasoning_content?: string };
                }>;
              };
              if (j.usage && Number(j.usage.total_tokens) > 0) {
                usageTotal = Number(j.usage.total_tokens);
              }
              const delta = j.choices?.[0]?.delta;
              if (delta?.content) contentChars += delta.content.length;
              if (delta?.reasoning_content) {
                contentChars += delta.reasoning_content.length;
              }
            } catch {
              // frame SSE belum utuh
            }
          }
        } catch {
          // abaikan error parsing, stream tetap diteruskan
        }
      },
      async flush() {
        if (!quota || quotaSettled) return;
        const actual =
          usageTotal > 0
            ? usageTotal
            : estimateTokens('x'.repeat(promptChars + contentChars));
        await settleQuota(actual);
      },
    });

    const outBody = upstreamRes.body.pipeThrough(transform);
    return new Response(outBody, {
      status: 200,
      headers: {
        ...corsHeaders(req),
        'Content-Type': upstreamCtype || 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (err) {
    return errorResponse(
      req,
      500,
      `Reader AI relay error: ${String((err as Error)?.message || err).slice(0, 200)}`
    );
  }
});
