// Supabase Edge Function: kirim notifikasi aktivitas & tes koneksi Philia Tracker
// ke channel Discord melalui DISCORD_WEBHOOK_URL (secret server, tidak pernah
// diekspos ke frontend browser).

const ALLOWED_ORIGINS = new Set([
  'https://philiatracker.my.id',
  'https://www.philiatracker.my.id',
]);

const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const DISCORD_WEBHOOK_URL = (Deno.env.get('DISCORD_WEBHOOK_URL') ?? '').trim();

const WEBHOOK_URL_RE =
  /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+/i;

const CATEGORY_LABELS: Record<string, string> = {
  anime: 'Anime',
  video: 'Video / YouTube',
  movie: 'Film / Drama',
  podcast: 'Podcast / Audio',
  listening: 'Listening',
  manga: 'Manga',
  light_novel: 'Light Novel',
  book: 'Buku / Artikel',
  visual_novel: 'Visual Novel',
  reading: 'Reading',
  game: 'Game',
  anki: 'Anki / SRS',
  speaking: 'Speaking / Kaiwa',
  study: 'Study',
  other: 'Immersion',
};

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
      'authorization, apikey, content-type, x-client-info',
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

function clamp(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, Math.max(1, max - 1))}…`;
}

function cleanNotes(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\[(?:chars|src|pages|words|app|reviews|notes_added|intro|exact|browser):[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe >= 60) {
    const h = Math.floor(safe / 60);
    const m = safe % 60;
    return m > 0 ? `${h} jam ${m} mnt` : `${h} jam`;
  }
  return `${safe} mnt`;
}

function isValidHttpsIconUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https:\/\/\S+$/i.test(url.trim());
}

function mapDiscordHttpError(status: number, retryAfter?: string | null): string {
  if (status === 401 || status === 403) {
    return 'Token webhook Discord ditolak atau izin channel tidak mencukupi.';
  }
  if (status === 404) {
    return 'Webhook URL atau channel Discord tidak ditemukan (mungkin sudah dihapus).';
  }
  if (status === 400) {
    return 'Format payload/embed ditolak Discord (HTTP 400).';
  }
  if (status === 429) {
    const waitHint = retryAfter ? ` Coba lagi setelah ${retryAfter} detik.` : ' Coba lagi beberapa detik lagi.';
    return `Terkena rate limit Discord (HTTP 429).${waitHint}`;
  }
  return `Discord mengembalikan HTTP ${status}.`;
}

interface AuthUser {
  id?: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

interface ProfileRow {
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
}

interface RequestPayload {
  action?: 'test' | 'session';
  title?: string;
  category?: string;
  duration_minutes?: number;
  cards_mined?: number | null;
  characters_read?: number | null;
  notes?: string | null;
  logged_date?: string | null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Hanya menerima POST.' }, 405);
  }
  if (!SUPABASE_URL || !ANON_KEY) {
    console.error('[discord-notify] Missing SUPABASE_URL or SUPABASE_ANON_KEY');
    return jsonResponse(
      req,
      { ok: false, code: 'MISSING_SUPABASE_ENV', error: 'Konfigurasi Supabase Edge Function tidak lengkap.' },
      500
    );
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return jsonResponse(req, { ok: false, code: 'UNAUTHORIZED', error: 'Header Authorization tidak ditemukan.' }, 401);
  }

  const meRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY, Authorization: authHeader },
  });
  if (!meRes.ok) {
    return jsonResponse(req, { ok: false, code: 'UNAUTHORIZED', error: 'Sesi login tidak valid.' }, 401);
  }
  const user = (await meRes.json()) as AuthUser;
  if (!user.id) {
    return jsonResponse(req, { ok: false, code: 'UNAUTHORIZED', error: 'User tidak teridentifikasi.' }, 401);
  }

  if (!DISCORD_WEBHOOK_URL) {
    console.error('[discord-notify] Missing DISCORD_WEBHOOK_URL secret');
    return jsonResponse(
      req,
      {
        ok: false,
        code: 'MISSING_WEBHOOK_URL',
        error: 'Secret DISCORD_WEBHOOK_URL belum diisi di Supabase Edge Function Secrets.',
        hint: 'Tambahkan secret DISCORD_WEBHOOK_URL di Supabase Dashboard → Edge Functions → Secrets.',
      },
      503
    );
  }

  if (!WEBHOOK_URL_RE.test(DISCORD_WEBHOOK_URL)) {
    console.error('[discord-notify] Invalid DISCORD_WEBHOOK_URL format');
    return jsonResponse(
      req,
      {
        ok: false,
        code: 'INVALID_WEBHOOK_URL',
        error: 'Format DISCORD_WEBHOOK_URL tidak valid.',
        hint: 'Pastikan URL diawali https://discord.com/api/webhooks/<id>/<token>.',
      },
      500
    );
  }

  let body: RequestPayload;
  try {
    body = (await req.json()) as RequestPayload;
  } catch {
    return jsonResponse(req, { ok: false, code: 'INVALID_JSON', error: 'Body request harus berupa JSON valid.' }, 400);
  }

  const action = body.action === 'test' ? 'test' : body.action === 'session' ? 'session' : null;
  if (!action) {
    return jsonResponse(req, { ok: false, code: 'INVALID_ACTION', error: 'Action harus "test" atau "session".' }, 400);
  }

  // Ambil profil user untuk nama/avatar author embed
  let profile: ProfileRow | null = null;
  if (SERVICE_ROLE_KEY) {
    try {
      const pRes = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=full_name,username,avatar_url`,
        {
          headers: {
            apikey: SERVICE_ROLE_KEY,
            Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          },
        }
      );
      if (pRes.ok) {
        const rows = (await pRes.json()) as ProfileRow[];
        profile = rows[0] ?? null;
      }
    } catch (err) {
      console.warn('[discord-notify] Failed to fetch profile:', err);
    }
  }

  const meta = user.user_metadata ?? {};
  const displayName = clamp(
    String(
      profile?.full_name ||
        profile?.username ||
        meta.full_name ||
        meta.name ||
        meta.preferred_username ||
        'Pelajar Philia'
    ),
    80
  );
  const authorName = profile?.username
    ? clamp(`${displayName} (@${profile.username})`, 120)
    : displayName;
  const authorIcon = isValidHttpsIconUrl(profile?.avatar_url)
    ? profile!.avatar_url!.trim()
    : undefined;

  const nowIso = new Date().toISOString();
  let discordPayload: Record<string, unknown>;

  if (action === 'test') {
    discordPayload = {
      username: 'Philia Tracker',
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: 'Tes Koneksi Philia Tracker → Discord Berhasil',
          description: `Pesan uji coba ini dikirim oleh **${authorName}** melalui Edge Function \`discord-notify\`.`,
          color: 0x38bdf8,
          author: authorIcon ? { name: authorName, icon_url: authorIcon } : { name: authorName },
          timestamp: nowIso,
          footer: { text: 'Philia Tracker • philiatracker.my.id' },
        },
      ],
    };
  } else {
    const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';
    const duration = Number(body.duration_minutes);
    if (!rawTitle || !Number.isFinite(duration) || duration <= 0) {
      return jsonResponse(
        req,
        { ok: false, code: 'INVALID_SESSION', error: 'Judul sesi dan durasi menit (> 0) wajib diisi.' },
        400
      );
    }

    const catKey = typeof body.category === 'string' ? body.category.toLowerCase() : 'other';
    const catLabel = CATEGORY_LABELS[catKey] ?? 'Immersion';
    const noteText = clamp(cleanNotes(body.notes), 400);

    const fields: Array<{ name: string; value: string; inline: boolean }> = [
      { name: 'Kategori', value: catLabel, inline: true },
      { name: 'Durasi', value: formatDuration(duration), inline: true },
    ];

    const cards = Math.max(0, Math.round(Number(body.cards_mined) || 0));
    if (cards > 0) {
      fields.push({ name: 'Kartu Anki', value: `+${cards.toLocaleString('id-ID')}`, inline: true });
    }

    const chars = Math.max(0, Math.round(Number(body.characters_read) || 0));
    if (chars > 0) {
      fields.push({ name: 'Karakter', value: chars.toLocaleString('id-ID'), inline: true });
    }

    if (typeof body.logged_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.logged_date)) {
      fields.push({ name: 'Tanggal', value: body.logged_date, inline: true });
    }

    const embed: Record<string, unknown> = {
      title: clamp(rawTitle, 240),
      color: 0x38bdf8,
      author: authorIcon ? { name: authorName, icon_url: authorIcon } : { name: authorName },
      fields,
      timestamp: nowIso,
      footer: { text: 'Philia Tracker • Catat Sesi' },
    };
    if (noteText) {
      embed.description = noteText;
    }

    discordPayload = {
      username: 'Philia Tracker',
      allowed_mentions: { parse: [] },
      embeds: [embed],
    };
  }

  const targetUrl = DISCORD_WEBHOOK_URL.includes('?')
    ? `${DISCORD_WEBHOOK_URL}&wait=true`
    : `${DISCORD_WEBHOOK_URL}?wait=true`;

  try {
    const discordRes = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(discordPayload),
    });

    const rawText = await discordRes.text();
    if (!discordRes.ok) {
      const retryAfter = discordRes.headers.get('retry-after');
      console.error('[discord-notify] Discord HTTP error', {
        action,
        status: discordRes.status,
        statusText: discordRes.statusText,
        body: rawText.slice(0, 500),
      });
      return jsonResponse(
        req,
        {
          ok: false,
          code: `DISCORD_HTTP_${discordRes.status}`,
          discordStatus: discordRes.status,
          discordStatusText: discordRes.statusText,
          discordBody: rawText.slice(0, 400),
          error: mapDiscordHttpError(discordRes.status, retryAfter),
        },
        discordRes.status === 429 ? 429 : 502
      );
    }

    let messageId: string | undefined;
    try {
      const parsed = JSON.parse(rawText) as { id?: string };
      if (parsed && typeof parsed.id === 'string') {
        messageId = parsed.id;
      }
    } catch {
      // 204 No Content or non-JSON response is still a success
    }

    console.log('[discord-notify] Sent', {
      action,
      status: discordRes.status,
      messageId,
    });

    return jsonResponse(req, {
      ok: true,
      discordStatus: discordRes.status,
      messageId,
    });
  } catch (err) {
    console.error('[discord-notify] Network error:', err);
    return jsonResponse(
      req,
      {
        ok: false,
        code: 'NETWORK_ERROR',
        error: `Gagal menghubungi Discord API: ${err instanceof Error ? err.message : String(err)}`,
      },
      502
    );
  }
});
