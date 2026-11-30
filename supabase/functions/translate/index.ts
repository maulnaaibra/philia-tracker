// Supabase Edge Function: proksi DeepL untuk terjemahan UI (ID -> EN/JA).
// API key disimpan sebagai secret DEEPL_API_KEY (jangan pernah di web).

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_TEXTS = 20;
const MAX_CHARS = 4000;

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const key = Deno.env.get('DEEPL_API_KEY') ?? '';
  if (!key) return json({ error: 'no key' }, 500);

  let payload: { texts?: unknown; lang?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'bad json' }, 400);
  }

  const lang = typeof payload.lang === 'string' ? payload.lang : '';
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

  try {
    const res = await fetch('https://api-free.deepl.com/v2/translate', {
      method: 'POST',
      headers: {
        Authorization: `DeepL-Auth-Key ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: texts,
        target_lang: target,
        source_lang: 'ID',
        preserve_formatting: true,
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      return json({ error: `deepl ${res.status}`, detail: detail.slice(0, 300) }, 502);
    }

    const data = (await res.json()) as { translations?: Array<{ text?: string }> };
    const translations = (data.translations ?? []).map((t) => t.text ?? '');
    return json({ translations });
  } catch (err) {
    return json({ error: String(err).slice(0, 200) }, 500);
  }
});
