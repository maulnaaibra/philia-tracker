// Supabase Edge Function: detect hardcoded subtitle bounding box using Vision AI.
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
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function fetchYoutubeFrameDataUrl(videoId: string, idx: number): Promise<string | null> {
  try {
    const res = await fetch(`https://i.ytimg.com/vi/${videoId}/hq${idx}.jpg`);
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength < 1000 || buf.byteLength > 2_000_000) return null;
    return `data:image/jpeg;base64,${bytesToBase64(buf)}`;
  } catch {
    return null;
  }
}

function clampWithMargin(raw: {
  found?: boolean;
  topPct?: number;
  leftPct?: number;
  widthPct?: number;
  heightPct?: number;
}) {
  if (!raw.found) {
    return { ok: true, found: false, topPct: 0, leftPct: 0, widthPct: 0, heightPct: 0, engine: 'ai-vision' };
  }
  const margin = 3;
  const t = Math.max(0, Math.min(96, (Number(raw.topPct) || 74) - margin));
  const l = Math.max(0, Math.min(94, (Number(raw.leftPct) || 0) - margin));
  const r = Math.min(100, Math.max(l + 6, (Number(raw.leftPct) || 0) + (Number(raw.widthPct) || 100) + margin));
  const b = Math.min(100, Math.max(t + 4, (Number(raw.topPct) || 74) + (Number(raw.heightPct) || 22) + margin));
  return {
    ok: true,
    found: true,
    topPct: Math.round(t * 10) / 10,
    leftPct: Math.round((r - l >= 55 ? 0 : l) * 10) / 10,
    widthPct: Math.round((r - l >= 55 ? 100 : r - l) * 10) / 10,
    heightPct: Math.round((b - t) * 10) / 10,
    engine: 'ai-vision',
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return json(req, { ok: false, error: 'Method not allowed' }, 405);
  }

  const groqKey = (Deno.env.get('GROQ_API_KEY') ?? '').trim();
  const upstreamUrl = (
    Deno.env.get('VISION_AI_UPSTREAM_URL') ??
    (groqKey
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : (Deno.env.get('READER_AI_UPSTREAM_URL') ?? '').trim())
  ).trim();
  const apiKey = groqKey || (Deno.env.get('VISION_AI_API_KEY') ?? Deno.env.get('READER_AI_UPSTREAM_KEY') ?? '').trim();
  const model = (
    Deno.env.get('VISION_AI_MODEL') ??
    (groqKey ? 'meta-llama/llama-4-scout-17b-16e-instruct' : 'gpt-4o-mini')
  ).trim();

  if (!upstreamUrl || !apiKey) {
    return json(req, { ok: false, error: 'Vision AI belum dikonfigurasi' }, 503);
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      videoId?: string;
      frames?: string[];
    };
    const videoId = String(body.videoId || '').trim();
    const incomingFrames = Array.isArray(body.frames)
      ? body.frames.filter((f) => typeof f === 'string' && f.startsWith('data:image/')).slice(0, 3)
      : [];

    const frames: string[] = [...incomingFrames];
    if (frames.length === 0 && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      const fetched = await Promise.all([1, 2, 3].map((i) => fetchYoutubeFrameDataUrl(videoId, i)));
      for (const f of fetched) {
        if (f) frames.push(f);
      }
    }
    if (frames.length === 0) {
      return json(req, { ok: false, error: 'Tidak ada frame untuk dianalisis' }, 400);
    }

    const content: Array<Record<string, unknown>> = [
      {
        type: 'text',
        text: 'Inspect these video frames. Locate any burned-in/hardcoded speech subtitles (captions) and return ONLY strict JSON: {"found":boolean,"topPct":number,"leftPct":number,"widthPct":number,"heightPct":number}. Coordinates are percentages 0-100 of the full image. Ignore channel logos, watermarks, or background objects. If there are no speech subtitles, return {"found":false,"topPct":0,"leftPct":0,"widthPct":0,"heightPct":0}.',
      },
      ...frames.slice(0, 3).map((url) => ({
        type: 'image_url',
        image_url: { url },
      })),
    ];

    const res = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content }],
        temperature: 0,
        max_tokens: 180,
      }),
    });

    if (!res.ok) {
      return json(req, { ok: false, error: `Vision HTTP ${res.status}` }, 502);
    }
    const aiData = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = String(aiData.choices?.[0]?.message?.content || '');
    const match = text.match(/\{[\s\S]*?\}/);
    if (!match) {
      return json(req, { ok: false, error: 'Respons AI tidak valid' }, 502);
    }
    const parsed = JSON.parse(match[0]) as {
      found?: boolean;
      topPct?: number;
      leftPct?: number;
      widthPct?: number;
      heightPct?: number;
    };
    return json(req, clampWithMargin(parsed), 200);
  } catch (err) {
    return json(
      req,
      { ok: false, error: String((err as Error)?.message || err).slice(0, 200) },
      502
    );
  }
});
