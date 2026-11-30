// Supabase Edge Function: proksi DeepL + cache bersama (translation_cache).
// API key & service role hanya ada di sisi server (env), tidak pernah di web.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_TEXTS = 20;
const MAX_CHARS = 50000;

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const DEEPL_KEY = Deno.env.get('DEEPL_API_KEY') ?? '';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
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
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  let payload: { texts?: unknown; lang?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'bad json' }, 400);
  }

  const lang = typeof payload.lang === 'string' ? payload.lang.slice(0, 8) : '';
  const target = targetCode(lang);
  if (!target) return json({ error: 'bad lang' }, 400);

  const raw = Array.isArray(payload.texts) ? payload.texts : [];
  const texts = raw
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .slice(0, MAX_TEXTS)
    .map((t) => t.slice(0, 1000));

  if (!texts.length) return json({ translations: [] });
  if (texts.reduce((n, t) => n + t.length, 0) > MAX_CHARS) {
    return json({ error: 'too long' }, 413);
  }

  const unique = Array.from(new Set(texts));
  const cached = await readCache(lang, unique);

  const missing = unique.filter((t) => !cached.has(t));
  if (missing.length) {
    if (!DEEPL_KEY) return json({ error: 'no key' }, 500);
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
          { error: `deepl ${res.status}`, detail: detail.slice(0, 300) },
          502
        );
      }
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
      return json({ error: String(err).slice(0, 200) }, 500);
    }
  }

  const translations = texts.map((t) => cached.get(t) ?? t);
  return json({ translations, cache: { total: unique.length, hit: unique.length - missing.length } });
});
