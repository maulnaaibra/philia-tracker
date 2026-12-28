// Supabase Edge Function: proxy YouTube search & transcript (with per-word timestamps)
// Uses SUPADATA_API_KEY secret (if configured) for reliable cloud transcripts,
// with InnerTube ANDROID fallback + shared Supabase cache support.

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
      'authorization, x-client-info, apikey, content-type, x-philia-cache-secret',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const SUPADATA_API_KEY = Deno.env.get('SUPADATA_API_KEY') ?? '';
const CACHE_WRITE_SECRET = (
  Deno.env.get('YOUTUBE_CACHE_WRITE_SECRET') ?? ''
).trim();

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function sanitizeCachedCues(raw: RawCue[]): RawCue[] {
  const out: RawCue[] = [];
  for (const c of raw.slice(0, 5000)) {
    if (!c || typeof c !== 'object') continue;
    const text = String(c.text || '').trim().slice(0, 500);
    if (!text) continue;
    const startMs = Math.max(0, Math.round(Number(c.startMs || 0)));
    const durationMs = Math.min(60_000, Math.max(200, Math.round(Number(c.durationMs || 2000))));
    if (!Number.isFinite(startMs) || !Number.isFinite(durationMs)) continue;
    const words = Array.isArray(c.words)
      ? c.words
          .slice(0, 200)
          .map((w) => ({
            text: String(w?.text || '').replace(/^(?:>>|»)\s*/g, '').trim().slice(0, 80),
            startMs: Math.max(startMs, Math.round(Number(w?.startMs || startMs))),
            endMs: Math.max(startMs, Math.round(Number(w?.endMs || startMs + 100))),
          }))
          .filter((w) => w.text.length > 0 && w.endMs >= w.startMs)
      : undefined;
    const validWords =
      words && words.length > 1 && new Set(words.map((w) => w.startMs)).size > 1
        ? words
        : undefined;
    out.push({
      startMs,
      durationMs,
      text,
      ...(validWords ? { words: validWords } : {}),
    });
  }
  return normalizeCues(out);
}

interface WordTiming {
  text: string;
  startMs: number;
  endMs: number;
}

interface RawCue {
  startMs: number;
  durationMs: number;
  text: string;
  translation?: string;
  words?: WordTiming[];
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(req),
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function decodeXmlEntities(s: string): string {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) =>
      String.fromCodePoint(parseInt(h, 16))
    )
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

function normalizeCues(list: RawCue[]): RawCue[] {
  const sorted = list
    .filter((c) => c && c.text && c.text.trim())
    .sort((a, b) => a.startMs - b.startMs);
  const deduped: RawCue[] = [];
  for (const c of sorted) {
    const prev = deduped[deduped.length - 1];
    if (
      prev &&
      prev.text === c.text &&
      Math.abs(c.startMs - prev.startMs) < 1500
    ) {
      continue;
    }
    deduped.push({ ...c });
  }
  for (let i = 0; i < deduped.length - 1; i += 1) {
    const nextStart = deduped[i + 1].startMs;
    if (nextStart > deduped[i].startMs) {
      deduped[i].durationMs = Math.min(
        deduped[i].durationMs,
        Math.max(200, nextStart - deduped[i].startMs)
      );
      if (Array.isArray(deduped[i].words)) {
        const filtered = deduped[i].words!
          .filter((w) => w.startMs < nextStart)
          .map((w) => ({ ...w, endMs: Math.min(nextStart, Math.max(w.startMs + 40, w.endMs)) }));
        if (filtered.length > 1 && new Set(filtered.map((w) => w.startMs)).size > 1) {
          deduped[i].words = filtered;
        } else {
          delete deduped[i].words;
        }
      }
    }
  }
  return deduped;
}

function parseCaptionBody(body: string): RawCue[] {
  const cues: RawCue[] = [];
  const trimmed = String(body || '').trim();
  if (!trimmed) return cues;

  if (trimmed.startsWith('{')) {
    try {
      const data = JSON.parse(trimmed) as {
        events?: Array<{
          tStartMs?: number;
          dDurationMs?: number;
          segs?: Array<{ utf8?: string; tOffsetMs?: number }>;
        }>;
      };
      for (const ev of data.events || []) {
        if (!Array.isArray(ev.segs)) continue;
        const baseStartMs = Math.max(0, Math.round(Number(ev.tStartMs || 0)));
        const baseDurMs = Math.max(
          500,
          Math.round(Number(ev.dDurationMs || 2500))
        );
        const rawParts: Array<{ text: string; startMs: number; hasOffset: boolean }> = [];
        let fullText = '';
        for (const s of ev.segs) {
          const segText = String(s.utf8 || '').replace(/\n+/g, ' ');
          if (!segText) continue;
          const hasOffset = s.tOffsetMs !== undefined && s.tOffsetMs !== null;
          const offsetMs = hasOffset ? Math.max(0, Math.round(Number(s.tOffsetMs))) : 0;
          const trimmedSeg = segText.trim();
          fullText += segText;
          if (!trimmedSeg) continue;
          rawParts.push({
            text: trimmedSeg.replace(/^(?:>>|»)\s*/g, '').trim(),
            startMs: baseStartMs + offsetMs,
            hasOffset: hasOffset || rawParts.length === 0,
          });
        }
        const cleanedText = fullText.replace(/\s+/g, ' ').trim();
        if (!cleanedText) continue;
        const cueEndMs = baseStartMs + baseDurMs;
        for (let ri = 1; ri < rawParts.length; ri += 1) {
          if (!rawParts[ri].hasOffset) {
            const prevS = rawParts[ri - 1].startMs;
            let nxt = ri + 1;
            while (nxt < rawParts.length && !rawParts[nxt].hasOffset) nxt += 1;
            const nxtS = nxt < rawParts.length ? rawParts[nxt].startMs : cueEndMs;
            const step = Math.max(40, (Math.max(prevS + 40, nxtS) - prevS) / (nxt - ri + 1));
            rawParts[ri].startMs = Math.min(cueEndMs - 40, Math.round(prevS + step));
            rawParts[ri].hasOffset = true;
          }
        }
        const validParts = rawParts.filter((p) => p.text.length > 0);
        const words: WordTiming[] | undefined =
          validParts.length > 1 && new Set(validParts.map((p) => p.startMs)).size > 1
            ? validParts.map((p, idx) => ({
                text: p.text,
                startMs: p.startMs,
                endMs:
                  idx < validParts.length - 1
                    ? Math.max(p.startMs + 40, validParts[idx + 1].startMs)
                    : Math.min(p.startMs + 2200, Math.max(p.startMs + 120, cueEndMs)),
              }))
            : undefined;
        cues.push({
          startMs: baseStartMs,
          durationMs: baseDurMs,
          text: cleanedText,
          ...(words ? { words } : {}),
        });
      }
      if (cues.length > 0) return normalizeCues(cues);
    } catch {
      // continue
    }
  }

  const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(trimmed)) !== null) {
    const attrs = pm[1];
    const tMatch = attrs.match(/\bt="(\d+)"/);
    if (!tMatch) continue;
    const dMatch = attrs.match(/\bd="(\d+)"/);
    const baseStartMs = Math.max(0, Number(tMatch[1]));
    const baseDurMs = Math.max(500, dMatch ? Number(dMatch[1]) : 2500);
    const inner = pm[2];

    const segs: Array<{ text: string; startMs: number }> = [];
    const sRe = /<s\b([^>]*)>([\s\S]*?)<\/s>/g;
    let sm: RegExpExecArray | null;
    while ((sm = sRe.exec(inner)) !== null) {
      const offsetMatch = sm[1].match(/\bt="(\d+)"/);
      const offsetMs = offsetMatch ? Number(offsetMatch[1]) : 0;
      const segText = decodeXmlEntities(sm[2]).replace(/\n+/g, ' ').trim();
      if (!segText) continue;
      segs.push({ text: segText, startMs: baseStartMs + offsetMs });
    }

    const rawInner = inner.replace(/<[^>]+>/g, '');
    const text = decodeXmlEntities(rawInner)
      .replace(/\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;

    const words: WordTiming[] | undefined =
      segs.length > 1
        ? segs.map((seg, idx) => ({
            text: seg.text,
            startMs: seg.startMs,
            endMs:
              idx < segs.length - 1
                ? Math.max(seg.startMs + 80, segs[idx + 1].startMs)
                : Math.max(seg.startMs + 200, baseStartMs + baseDurMs),
          }))
        : undefined;

    cues.push({
      startMs: baseStartMs,
      durationMs: baseDurMs,
      text,
      ...(words ? { words } : {}),
    });
  }
  if (cues.length > 0) return normalizeCues(cues);

  const tRe =
    /<text\s+start="([^"]+)"(?:\s+dur="([^"]+)")?[^>]*>([\s\S]*?)<\/text>/g;
  let tm: RegExpExecArray | null;
  while ((tm = tRe.exec(trimmed)) !== null) {
    const text = decodeXmlEntities(tm[3].replace(/<[^>]+>/g, ''))
      .replace(/\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    cues.push({
      startMs: Math.max(0, Math.round(Number(tm[1]) * 1000)),
      durationMs: Math.max(500, Math.round((Number(tm[2]) || 2.5) * 1000)),
      text,
    });
  }
  return normalizeCues(cues);
}

function extractVideoId(raw: string): string {
  const clean = String(raw || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(clean)) return clean;
  const m = clean.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/i
  );
  return m ? m[1] : '';
}

async function readSharedCache(videoId: string, lang: string) {
  if (!SUPABASE_URL || !SERVICE_KEY) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/youtube_transcript_cache?video_id=eq.${encodeURIComponent(videoId)}&language_code=eq.${encodeURIComponent(lang)}&limit=1`,
      {
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`,
        },
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      video_id: string;
      title: string;
      author: string;
      duration_sec: number;
      language_code: string;
      is_auto: boolean;
      cues: RawCue[];
    }>;
    if (!rows[0] || !Array.isArray(rows[0].cues) || rows[0].cues.length === 0) {
      return null;
    }
    return rows[0];
  } catch {
    return null;
  }
}

async function writeSharedCache(payload: {
  videoId: string;
  title: string;
  author: string;
  durationSec: number;
  languageCode: string;
  isAuto: boolean;
  cues: RawCue[];
}) {
  if (!SUPABASE_URL || !SERVICE_KEY || !payload.cues.length) return;
  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/youtube_transcript_cache?on_conflict=video_id,language_code`,
      {
        method: 'POST',
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          video_id: payload.videoId,
          title: payload.title,
          author: payload.author,
          duration_sec: payload.durationSec,
          language_code: payload.languageCode,
          is_auto: payload.isAuto,
          cues: payload.cues,
          updated_at: new Date().toISOString(),
        }),
      }
    );
  } catch {
    // non-fatal
  }
}

async function fetchViaSupadata(videoId: string, langPref: string) {
  if (!SUPADATA_API_KEY) return null;
  const url = `https://api.supadata.ai/v1/youtube/transcript?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${videoId}`
  )}&lang=${encodeURIComponent(langPref)}&text=false`;
  const res = await fetch(url, {
    headers: { 'x-api-key': SUPADATA_API_KEY },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    lang?: string;
    content?: Array<{ text?: string; offset?: number; duration?: number }>;
  };
  if (!Array.isArray(data.content) || data.content.length === 0) return null;
  const cues = normalizeCues(
    data.content.map((c) => ({
      startMs: Math.max(0, Math.round(Number(c.offset || 0))),
      durationMs: Math.max(500, Math.round(Number(c.duration || 2500))),
      text: String(c.text || '').trim(),
    }))
  );
  if (cues.length === 0) return null;
  return {
    languageCode: String(data.lang || langPref),
    cues,
  };
}

async function fetchOembedMeta(videoId: string) {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&format=json`
    );
    if (!res.ok) return { title: `YouTube ${videoId}`, author: '' };
    const j = (await res.json()) as { title?: string; author_name?: string };
    return {
      title: String(j.title || `YouTube ${videoId}`),
      author: String(j.author_name || ''),
    };
  } catch {
    return { title: `YouTube ${videoId}`, author: '' };
  }
}

async function handleSearch(
  req: Request,
  q: string,
  langPref: string,
  continuation = '',
  sort = 'relevance'
) {
  const cleanQ = q.trim().slice(0, 120);
  const cleanCont = continuation.trim().slice(0, 1024);
  if (!cleanQ && !cleanCont) {
    return json(req, { ok: false, error: 'Kata kunci pencarian kosong.' }, 400);
  }
  const reqBody: Record<string, unknown> = {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: '2.20241120.00.00',
        hl: langPref === 'en' ? 'en' : 'ja',
        gl: langPref === 'en' ? 'US' : 'JP',
      },
    },
  };
  if (cleanCont) {
    reqBody.continuation = cleanCont;
  } else {
    reqBody.query = cleanQ;
    reqBody.params =
      sort === 'latest'
        ? 'CAI%3D'
        : sort === 'popular'
          ? 'CAM%3D'
          : 'EgIQAQ%3D%3D';
  }
  const searchRes = await fetch('https://www.youtube.com/youtubei/v1/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    },
    body: JSON.stringify(reqBody),
  });
  if (!searchRes.ok) {
    return json(
      req,
      { ok: false, error: `Gagal mencari di YouTube (HTTP ${searchRes.status}).` },
      502
    );
  }
  type VideoRenderer = {
    videoId?: string;
    title?: { simpleText?: string; runs?: Array<{ text?: string }> };
    ownerText?: { runs?: Array<{ text?: string }> };
    lengthText?: { simpleText?: string };
    shortViewCountText?: { simpleText?: string };
    viewCountText?: { simpleText?: string };
    publishedTimeText?: { simpleText?: string };
    thumbnail?: { thumbnails?: Array<{ url?: string }> };
  };
  type SectionEntry = {
    itemSectionRenderer?: {
      contents?: Array<{
        videoRenderer?: VideoRenderer;
      }>;
    };
    continuationItemRenderer?: {
      continuationEndpoint?: {
        continuationCommand?: { token?: string };
      };
    };
  };
  const data = (await searchRes.json()) as {
    contents?: {
      twoColumnSearchResultsRenderer?: {
        primaryContents?: {
          sectionListRenderer?: {
            contents?: SectionEntry[];
          };
        };
      };
    };
    onResponseReceivedCommands?: Array<{
      appendContinuationItemsAction?: {
        continuationItems?: SectionEntry[];
      };
    }>;
  };
  const sections: SectionEntry[] = [
    ...(data?.contents?.twoColumnSearchResultsRenderer?.primaryContents
      ?.sectionListRenderer?.contents || []),
    ...(data?.onResponseReceivedCommands?.[0]?.appendContinuationItemsAction
      ?.continuationItems || []),
  ];
  const items: Array<{
    videoId: string;
    title: string;
    channel: string;
    durationText: string;
    viewsText: string;
    publishedText: string;
    thumbnailUrl: string;
  }> = [];
  const seen = new Set<string>();
  let nextContinuation = '';

  for (const sec of sections) {
    const token =
      sec?.continuationItemRenderer?.continuationEndpoint?.continuationCommand
        ?.token;
    if (token && !nextContinuation) {
      nextContinuation = token;
    }
    for (const entry of sec?.itemSectionRenderer?.contents || []) {
      const v = entry?.videoRenderer;
      if (!v || !v.videoId || !/^[A-Za-z0-9_-]{11}$/.test(v.videoId)) continue;
      if (seen.has(v.videoId)) continue;
      seen.add(v.videoId);
      const thumbs = v.thumbnail?.thumbnails || [];
      const bestThumb =
        thumbs[thumbs.length - 1]?.url ||
        `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
      items.push({
        videoId: v.videoId,
        title: String(
          v.title?.runs?.map((r) => r.text).join('') ||
            v.title?.simpleText ||
            v.videoId
        ),
        channel: String(v.ownerText?.runs?.map((r) => r.text).join('') || ''),
        durationText: String(v.lengthText?.simpleText || ''),
        viewsText: String(
          v.shortViewCountText?.simpleText || v.viewCountText?.simpleText || ''
        ),
        publishedText: String(v.publishedTimeText?.simpleText || ''),
        thumbnailUrl: bestThumb,
      });
      if (items.length >= 40) break;
    }
    if (items.length >= 40) break;
  }

  return json(req, {
    ok: true,
    query: cleanQ,
    items,
    continuation: nextContinuation || null,
  });
}

async function handleTranscript(
  req: Request,
  rawVideo: string,
  langPref: string
) {
  const videoId = extractVideoId(rawVideo);
  if (!videoId) {
    return json(req, { ok: false, error: 'videoId atau URL YouTube tidak valid.' }, 400);
  }

  // 1) Shared Supabase cache (instant load on iPhone / Android / Linux / any browser!)
  const cached = await readSharedCache(videoId, langPref);
  if (cached) {
    return json(req, {
      ok: true,
      source: 'cache',
      videoId: cached.video_id,
      title: cached.title,
      author: cached.author,
      durationSec: cached.duration_sec,
      languageCode: cached.language_code,
      isAuto: cached.is_auto,
      availableTracks: [],
      cues: cached.cues,
    });
  }

  // 2) Optional Supadata cloud API (if SUPADATA_API_KEY secret is set in Supabase)
  const meta = await fetchOembedMeta(videoId);
  const supa = await fetchViaSupadata(videoId, langPref);
  if (supa) {
    await writeSharedCache({
      videoId,
      title: meta.title,
      author: meta.author,
      durationSec: 0,
      languageCode: langPref,
      isAuto: false,
      cues: supa.cues,
    });
    return json(req, {
      ok: true,
      source: 'cloud',
      videoId,
      title: meta.title,
      author: meta.author,
      durationSec: 0,
      languageCode: supa.languageCode,
      isAuto: false,
      availableTracks: [],
      cues: supa.cues,
    });
  }

  // 3) Fallback: direct timedtext probe (if unblocked in current edge region)
  const androidUa =
    'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip';
  try {
    const innRes = await fetch('https://www.youtube.com/youtubei/v1/player', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': androidUa,
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'ANDROID',
            clientVersion: '20.10.38',
            hl: langPref || 'ja',
            gl: langPref === 'en' ? 'US' : 'JP',
          },
        },
        videoId,
      }),
    });
    if (innRes.ok) {
      const innJson = (await innRes.json()) as {
        videoDetails?: { title?: string; author?: string; lengthSeconds?: string };
        captions?: {
          playerCaptionsTracklistRenderer?: {
            captionTracks?: Array<{
              baseUrl?: string;
              languageCode?: string;
              kind?: string;
            }>;
          };
        };
      };
      const tracks =
        innJson?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
      const chosen =
        tracks.find((t) =>
          String(t.languageCode || '').toLowerCase().startsWith(langPref)
        ) || tracks[0];
      if (chosen?.baseUrl) {
        const capRes = await fetch(chosen.baseUrl, {
          headers: { 'User-Agent': androidUa },
        });
        if (capRes.ok) {
          const cues = parseCaptionBody(await capRes.text());
          if (cues.length > 0) {
            const title = String(innJson.videoDetails?.title || meta.title);
            const author = String(innJson.videoDetails?.author || meta.author);
            const durationSec = Math.max(
              0,
              Number(innJson.videoDetails?.lengthSeconds || 0)
            );
            await writeSharedCache({
              videoId,
              title,
              author,
              durationSec,
              languageCode: langPref,
              isAuto: chosen.kind === 'asr',
              cues,
            });
            return json(req, {
              ok: true,
              source: 'innertube',
              videoId,
              title,
              author,
              durationSec,
              languageCode: String(chosen.languageCode || langPref),
              isAuto: chosen.kind === 'asr',
              availableTracks: [],
              cues,
            });
          }
        }
      }
    }
  } catch {
    // continue
  }

  return json(
    req,
    {
      ok: false,
      code: 'CLOUD_UNAVAILABLE',
      title: meta.title,
      author: meta.author,
      error:
        'Transkrip video ini belum tersedia di cache cloud. Buka sekali di perangkat utama atau unggah file .srt/.vtt.',
    },
    404
  );
}

async function listCachedVideos(req: Request, langPref: string) {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return json(req, { ok: false, error: 'Database belum terhubung.' }, 500);
  }
  const base = `${SUPABASE_URL}/rest/v1/youtube_transcript_cache?language_code=eq.${encodeURIComponent(
    langPref
  )}&select=video_id,title,author,duration_sec,is_auto,updated_at&order=updated_at.desc`;
  const headers = {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
  };
  type CachedRow = {
    video_id: string;
    title: string;
    author: string;
    duration_sec: number;
    is_auto: boolean;
  };
  const rows: CachedRow[] = [];
  const PAGE_SIZE = 1000;
  const MAX_PAGES = 10;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const offset = page * PAGE_SIZE;
    const res = await fetch(`${base}&limit=${PAGE_SIZE}&offset=${offset}`, {
      headers,
    });
    if (!res.ok) {
      if (page === 0) {
        return json(req, { ok: false, error: `Cache HTTP ${res.status}` }, 502);
      }
      break;
    }
    const batch = (await res.json()) as CachedRow[];
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  const formatDur = (sec: number) => {
    const s = Math.max(0, Math.round(sec || 0));
    if (!s) return '';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${m}:${String(rem).padStart(2, '0')}`;
  };
  const items = rows
    .filter((r) => /^[A-Za-z0-9_-]{11}$/.test(r.video_id))
    .map((r) => ({
      videoId: r.video_id,
      title: String(r.title || r.video_id),
      channel: String(r.author || ''),
      durationText: formatDur(r.duration_sec),
      viewsText: r.is_auto ? 'Sync Akurat' : 'Siap Instan',
      thumbnailUrl: `https://i.ytimg.com/vi/${r.video_id}/hqdefault.jpg`,
    }));
  return json(req, { ok: true, lang: langPref, total: items.length, items });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  try {
    let action = 'transcript';
    let videoId = '';
    let query = '';
    let continuation = '';
    let sort = 'relevance';
    let lang = 'ja';
    let cuesToCache: RawCue[] = [];
    let metaTitle = '';
    let metaAuthor = '';
    let metaDurationSec = 0;
    let metaIsAuto = false;

    if (req.method === 'GET') {
      const u = new URL(req.url);
      action = (u.searchParams.get('action') || 'transcript').toLowerCase();
      videoId = u.searchParams.get('videoId') || u.searchParams.get('url') || '';
      query = u.searchParams.get('q') || '';
      continuation = u.searchParams.get('continuation') || '';
      sort = (u.searchParams.get('sort') || 'relevance').toLowerCase();
      lang = (u.searchParams.get('lang') || 'ja').toLowerCase().slice(0, 2);
    } else if (req.method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as {
        action?: string;
        videoId?: string;
        url?: string;
        query?: string;
        q?: string;
        continuation?: string;
        sort?: string;
        lang?: string;
        cues?: RawCue[];
        title?: string;
        author?: string;
        durationSec?: number;
        isAuto?: boolean;
      };
      action = String(body.action || 'transcript').toLowerCase();
      videoId = String(body.videoId || body.url || '');
      query = String(body.query || body.q || '');
      continuation = String(body.continuation || '');
      sort = String(body.sort || 'relevance').toLowerCase();
      lang = String(body.lang || 'ja').toLowerCase().slice(0, 2);
      if (Array.isArray(body.cues)) cuesToCache = body.cues;
      metaTitle = String(body.title || '');
      metaAuthor = String(body.author || '');
      metaDurationSec = Math.max(0, Math.round(Number(body.durationSec || 0)));
      metaIsAuto = Boolean(body.isAuto);
    } else {
      return json(req, { ok: false, error: 'Method not allowed' }, 405);
    }

    if (action === 'search') {
      return await handleSearch(req, query, lang, continuation, sort);
    }
    if (action === 'list_cached') {
      return await listCachedVideos(req, lang);
    }
    if (action === 'cache_save') {
      // Fail-closed: hanya Home Server / worker ber-secret yang boleh menulis cache global.
      const providedSecret = (req.headers.get('x-philia-cache-secret') || '').trim();
      if (!CACHE_WRITE_SECRET || !constantTimeEqual(providedSecret, CACHE_WRITE_SECRET)) {
        return json(
          req,
          { ok: false, error: 'Forbidden: cache_save memerlukan secret worker.' },
          403
        );
      }
      const cleanId = extractVideoId(videoId);
      const cleanLang = lang === 'en' ? 'en' : lang === 'ja' ? 'ja' : '';
      const cleanCues = sanitizeCachedCues(cuesToCache);
      if (!cleanId || !cleanLang || cleanCues.length === 0) {
        return json(req, { ok: false, error: 'Invalid cache payload' }, 400);
      }
      await writeSharedCache({
        videoId: cleanId,
        title: (metaTitle || `YouTube ${cleanId}`).slice(0, 200),
        author: metaAuthor.slice(0, 120),
        durationSec: Math.min(86_400, metaDurationSec),
        languageCode: cleanLang,
        isAuto: metaIsAuto,
        cues: cleanCues,
      });
      return json(req, { ok: true });
    }
    return await handleTranscript(req, videoId, lang);
  } catch (err) {
    return json(
      req,
      { ok: false, error: String((err as Error)?.message || err).slice(0, 250) },
      502
    );
  }
});
