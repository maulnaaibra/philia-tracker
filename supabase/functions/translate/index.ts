// Supabase Edge Function: proksi DeepL + cache bersama (translation_cache).
// API key & service role hanya ada di sisi server (env), tidak pernah di web.

const ALLOWED_ORIGINS = new Set([
  'https://philiatracker.my.id',
  'https://www.philiatracker.my.id',
]);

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
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

const MAX_TEXTS = 20;
const MAX_CHARS = 12000;
const RATE_LIMIT_PER_MIN = Math.max(
  1,
  Number(Deno.env.get('TRANSLATE_RATE_PER_MIN') ?? 30) || 30
);
const DAILY_MISS_CHAR_LIMIT = Math.max(
  500,
  Number(Deno.env.get('TRANSLATE_DAILY_CHARS') ?? 60000) || 60000
);

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const DEEPL_KEY = Deno.env.get('DEEPL_API_KEY') ?? '';

// Kuota & rate limit per user (atau fallback per IP jika belum login) tanpa migrasi SQL.
const minuteBuckets = new Map<string, number[]>();
const dailyCharUsage = new Map<string, number>();

function dayKey(): string {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function pruneOldEntries(now: number, today: string): void {
  if (minuteBuckets.size > 500) {
    for (const [k, arr] of minuteBuckets.entries()) {
      const kept = arr.filter((t) => now - t < 60_000);
      if (kept.length === 0) minuteBuckets.delete(k);
      else minuteBuckets.set(k, kept);
    }
  }
  if (dailyCharUsage.size > 1000) {
    for (const k of dailyCharUsage.keys()) {
      if (!k.startsWith(`${today}:`)) dailyCharUsage.delete(k);
    }
  }
}

function checkRateLimit(bucketKey: string): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const prev = (minuteBuckets.get(bucketKey) ?? []).filter((t) => now - t < 60_000);
  if (prev.length >= RATE_LIMIT_PER_MIN) {
    const retryAfter = Math.max(1, Math.ceil((60_000 - (now - prev[0])) / 1000));
    minuteBuckets.set(bucketKey, prev);
    return { ok: false, retryAfter };
  }
  prev.push(now);
  minuteBuckets.set(bucketKey, prev);
  return { ok: true, retryAfter: 0 };
}

async function resolveQuotaKey(req: Request): Promise<string> {
  const auth = req.headers.get('authorization') ?? '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  const token = m ? m[1].trim() : '';
  if (token && token !== ANON_KEY && SUPABASE_URL && (ANON_KEY || SERVICE_KEY)) {
    try {
      const me = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: ANON_KEY || SERVICE_KEY,
        },
      });
      if (me.ok) {
        const user = (await me.json()) as { id?: string };
        if (user?.id) return `u:${user.id}`;
      }
    } catch {
      // fallback ke IP
    }
  }
  const ip = (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for') ||
    'anon'
  )
    .split(',')[0]
    .trim()
    .slice(0, 64);
  return `ip:${ip || 'anon'}`;
}

function json(
  req: Request,
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(req),
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function targetCode(lang: string) {
  const l = (lang || '').toLowerCase();
  if (l.startsWith('ja')) return 'JA';
  if (l.startsWith('en')) return 'EN-US';
  return null;
}

async function callRpc(name: string, body: unknown) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`${name} ${res.status}: ${detail.slice(0, 160)}`);
  }
  return res;
}

/** Baca cache dari tabel; kalau gagal, anggap kosong (tidak fatal). */
async function readCache(lang: string, sources: string[]) {
  const map = new Map<string, string>();
  if (!SUPABASE_URL || !SERVICE_KEY || !sources.length) return map;

  try {
    const res = await callRpc('translation_cache_get', {
      p_lang: lang,
      p_sources: sources,
    });
    const rows = (await res.json()) as Array<{ source?: string; translated?: string }>;
    rows.forEach((r) => {
      if (r.source && r.translated) map.set(r.source, r.translated);
    });
  } catch {
    // abaikan
  }
  return map;
}

async function writeCache(
  lang: string,
  entries: Array<{ source: string; translated: string }>
) {
  if (!SUPABASE_URL || !SERVICE_KEY || !entries.length) return;
  try {
    await callRpc('translation_cache_put', {
      p_lang: lang,
      p_entries: entries,
    });
  } catch {
    // abaikan
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);

  const today = dayKey();
  pruneOldEntries(Date.now(), today);
  const quotaKey = await resolveQuotaKey(req);
  const rate = checkRateLimit(quotaKey);
  if (!rate.ok) {
    return json(
      req,
      { error: 'Terlalu banyak permintaan terjemahan. Coba lagi sebentar.' },
      429,
      { 'Retry-After': String(rate.retryAfter) }
    );
  }

  let payload: { texts?: unknown; lang?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json(req, { error: 'bad json' }, 400);
  }

  const lang = typeof payload.lang === 'string' ? payload.lang.slice(0, 8) : '';
  const target = targetCode(lang);
  if (!target) return json(req, { error: 'bad lang' }, 400);

  const raw = Array.isArray(payload.texts) ? payload.texts : [];
  const texts = raw
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .slice(0, MAX_TEXTS)
    .map((t) => t.slice(0, 1000));

  if (!texts.length) return json(req, { translations: [] });
  if (texts.reduce((n, t) => n + t.length, 0) > MAX_CHARS) {
    return json(req, { error: 'too long' }, 413);
  }

  const unique = Array.from(new Set(texts));
  const cached = await readCache(lang, unique);

  const missing = unique.filter((t) => !cached.has(t));
  if (missing.length) {
    const missingChars = missing.reduce((n, t) => n + t.length, 0);
    const usageKey = `${today}:${quotaKey}`;
    const usedToday = dailyCharUsage.get(usageKey) ?? 0;
    if (usedToday + missingChars > DAILY_MISS_CHAR_LIMIT) {
      return json(
        req,
        { error: 'Kuota terjemahan harian tercapai. Coba lagi besok WIB.' },
        429
      );
    }
    if (!DEEPL_KEY) return json(req, { error: 'no key' }, 500);
    try {
      const res = await fetch('https://api-free.deepl.com/v2/translate', {
        method: 'POST',
        headers: {
          Authorization: `DeepL-Auth-Key ${DEEPL_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: missing,
          target_lang: target,
          source_lang: 'ID',
          preserve_formatting: true,
        }),
      });
      if (!res.ok) {
        const detail = await res.text();
        return json(
          req,
          { error: `deepl ${res.status}`, detail: detail.slice(0, 300) },
          502
        );
      }
      dailyCharUsage.set(usageKey, usedToday + missingChars);
      const data = (await res.json()) as { translations?: Array<{ text?: string }> };
      const out = (data.translations ?? []).map((t) => (t.text ?? '').trim());
      const fresh: Array<{ source: string; translated: string }> = [];
      missing.forEach((src, i) => {
        const translated = out[i];
        if (translated && translated !== src) {
          cached.set(src, translated);
          fresh.push({ source: src, translated });
        }
      });
      await writeCache(lang, fresh);
    } catch (err) {
      return json(req, { error: String(err).slice(0, 200) }, 500);
    }
  }

  const translations = texts.map((t) => cached.get(t) ?? t);
  return json(req, { translations, cache: { total: unique.length, hit: unique.length - missing.length } });
});
