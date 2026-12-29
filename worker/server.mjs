// Philia Tracker — Home Server AI Word-Sync Worker (zero npm dependencies!)
// Runs yt-dlp + ffmpeg + Groq Whisper (whisper-large-v3-turbo) on your home server
// with residential IP, Supabase JWT auth, per-user daily quota, and auto-caching
// to public.youtube_transcript_cache via the `youtube-proxy` Edge Function.

import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const GROQ_API_KEY = (process.env.GROQ_API_KEY || '').trim();
const SUPABASE_URL = (
  process.env.SUPABASE_URL || 'https://zxdkyvxxtpnmitlcrhql.supabase.co'
).replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || '').trim();
const YOUTUBE_CACHE_WRITE_SECRET = (
  process.env.YOUTUBE_CACHE_WRITE_SECRET || ''
).trim();
const DAILY_LIMIT_PER_USER = Math.max(
  1,
  Number(process.env.DAILY_LIMIT_PER_USER || 3)
);
const MAX_VIDEO_SEC = Math.max(300, Number(process.env.MAX_VIDEO_SEC || 1800)); // 30 min default (matches Groq ASH)
const LOCAL_WHISPER_SCRIPT = path.join('/app', 'whisper_local.py');
const LOCAL_WHISPER_ENABLED =
  process.env.ENABLE_LOCAL_WHISPER !== 'false' && fs.existsSync(LOCAL_WHISPER_SCRIPT);
const LOCAL_WHISPER_MAX_SEC = Math.max(300, Number(process.env.LOCAL_WHISPER_MAX_SEC || 1200)); // 20 min CPU safety cap
const MAX_UPLOAD_BYTES = 23 * 1024 * 1024;
const NOVEL_STORAGE_ROOT = path.resolve(
  process.env.NOVEL_STORAGE_ROOT || '/data/novel-library'
);
const MAX_NOVEL_FILE_BYTES = 12 * 1024 * 1024;
const MAX_USER_STORAGE_BYTES = Math.max(
  10 * 1024 * 1024,
  Number(process.env.MAX_USER_STORAGE_BYTES || 500 * 1024 * 1024)
); // 500 MB per user by default

function getDirSizeBytes(dirPath) {
  let total = 0;
  try {
    if (!fs.existsSync(dirPath)) return 0;
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        total += getDirSizeBytes(full);
      } else if (entry.isFile()) {
        total += fs.statSync(full).size;
      }
    }
  } catch {
    // ignore unreadable entries
  }
  return total;
}

function safeNovelPath(userId, relPath) {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const cleanRel = String(relPath || '').replace(/^\/+/, '');
  if (!cleanRel || cleanRel.includes('..') || cleanRel.includes('\\')) return null;
  if (
    !/^(manifest\.json|books\/[A-Za-z0-9._-]+\.json|books\/parts\/[A-Za-z0-9._-]+\.json)$/.test(
      cleanRel
    )
  ) {
    return null;
  }
  const userRoot = path.join(NOVEL_STORAGE_ROOT, userId);
  const resolved = path.resolve(userRoot, cleanRel);
  if (!resolved.startsWith(userRoot + path.sep)) return null;
  return { userRoot, resolved, cleanRel };
}

const ALLOWED_ORIGINS = new Set(
  (
    process.env.ALLOWED_ORIGINS ||
    'https://philiatracker.my.id,https://www.philiatracker.my.id'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

function corsHeaders(req) {
  const origin = req.headers.origin || '';
  const allow = isAllowedOrigin(origin) ? origin : 'https://philiatracker.my.id';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-groq-user-key',
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function sendJson(req, res, status, body) {
  res.writeHead(status, {
    ...corsHeaders(req),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function readBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Body terlalu besar.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Verify Supabase JWT so only logged-in Philia Tracker users can trigger AI sync.
async function verifySupabaseUser(req) {
  const auth = req.headers.authorization || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  const token = m?.[1]?.trim() || '';
  if (!token) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.id ? { id: String(data.id), email: String(data.email || '') } : null;
  } catch {
    return null;
  }
}

// Lightweight in-memory daily quota & global concurrency lock (1 AI job at a time).
const userUsage = new Map(); // `${day}:${userId}` -> { count, lastMs }
let activeJob = false;

// Lightweight rate limit & negative cache for free yt-dlp caption fetches (0 Groq quota).
const captionRateMap = new Map(); // ip -> number[] timestamps
const noCaptionCache = new Map(); // `${videoId}:${lang}` -> expiresMs
let activeCaptionJobs = 0;

function checkCaptionRate(ip) {
  const now = Date.now();
  const prev = (captionRateMap.get(ip) || []).filter((t) => now - t < 60_000);
  if (prev.length >= 12) return false;
  prev.push(now);
  captionRateMap.set(ip, prev);
  if (captionRateMap.size > 500) {
    for (const [k, arr] of captionRateMap.entries()) {
      if (arr.every((t) => now - t >= 60_000)) captionRateMap.delete(k);
    }
  }
  return true;
}

function cleanAndBuildWords(segItems, baseStartMs, cueEndMs, cueText) {
  if (!Array.isArray(segItems) || segItems.length <= 1) return undefined;
  const cueHasJp = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/.test(cueText);

  // Interpolate missing mid-sentence tOffsetMs (YouTube json3 omits tOffsetMs on some words).
  const interpolated = segItems.map((s) => ({ ...s }));
  for (let i = 0; i < interpolated.length; i += 1) {
    if (i > 0 && !interpolated[i].hasOffset) {
      const prevStart = interpolated[i - 1].startMs;
      let nextIdx = i + 1;
      while (nextIdx < interpolated.length && !interpolated[nextIdx].hasOffset) nextIdx += 1;
      const nextStart = nextIdx < interpolated.length ? interpolated[nextIdx].startMs : cueEndMs;
      const step = Math.max(40, (Math.max(prevStart + 40, nextStart) - prevStart) / (nextIdx - i + 1));
      interpolated[i].startMs = Math.min(cueEndMs - 40, Math.round(prevStart + step));
      interpolated[i].hasOffset = true;
    }
  }

  const expanded = [];
  for (let idx = 0; idx < interpolated.length; idx += 1) {
    const w = interpolated[idx];
    const nextStart = idx + 1 < interpolated.length ? interpolated[idx + 1].startMs : cueEndMs;
    const wStart = Math.max(baseStartMs, Math.min(cueEndMs - 40, w.startMs));
    const wEnd = Math.max(wStart + 60, Math.min(cueEndMs, nextStart));
    const cleaned = String(w.text || '').replace(/^(?:>>|»)\s*/g, '').trim();
    if (!cleaned) continue;
    if (!cueHasJp && /\s+/.test(cleaned)) {
      const parts = cleaned.split(/\s+/).filter(Boolean);
      const weights = parts.map((p) => Math.max(1, p.replace(/[^A-Za-z0-9]/g, '').length));
      const totalW = weights.reduce((a, b) => a + b, 0);
      let curMs = wStart;
      for (let pi = 0; pi < parts.length; pi += 1) {
        const share = totalW > 0 ? ((wEnd - wStart) * weights[pi]) / totalW : (wEnd - wStart) / parts.length;
        const nextMs = pi === parts.length - 1 ? wEnd : Math.round(curMs + share);
        expanded.push({ text: parts[pi], startMs: Math.round(curMs), endMs: Math.max(Math.round(curMs) + 40, nextMs) });
        curMs = nextMs;
      }
    } else {
      expanded.push({ text: cleaned, startMs: wStart, endMs: wEnd });
    }
  }
  if (expanded.length <= 1) return undefined;
  const distinctStarts = new Set(expanded.map((w) => w.startMs));
  if (distinctStarts.size <= 1) return undefined;
  for (const w of expanded) {
    if (w.endMs - w.startMs > 2200) {
      const charLen = Math.max(1, w.text.length);
      const cap = cueHasJp ? Math.min(2200, Math.max(950, charLen * 280)) : Math.min(2000, Math.max(850, charLen * 170));
      w.endMs = Math.min(w.endMs, w.startMs + cap);
    }
  }
  return expanded;
}

function parseJson3ToCues(videoId, json3) {
  const events = Array.isArray(json3?.events) ? json3.events : [];
  const cues = [];
  const seen = new Set();

  for (const ev of events) {
    if (!ev || !Array.isArray(ev.segs) || ev.segs.length === 0) continue;
    const baseStartMs = Math.max(0, Math.round(Number(ev.tStartMs || 0)));
    const rawDurMs = Math.max(400, Math.round(Number(ev.dDurationMs || 2500)));
    const segItems = [];
    let fullText = '';

    for (const seg of ev.segs) {
      const piece = String(seg?.utf8 || '').replace(/\r?\n/g, ' ');
      if (!piece) continue;
      const hasOffset = seg?.tOffsetMs !== undefined && seg?.tOffsetMs !== null;
      const offsetMs = hasOffset ? Math.max(0, Math.round(Number(seg.tOffsetMs))) : 0;
      fullText += piece;
      const trimmedPiece = piece.trim();
      if (trimmedPiece) {
        segItems.push({
          text: trimmedPiece,
          startMs: baseStartMs + offsetMs,
          hasOffset: hasOffset || segItems.length === 0,
        });
      }
    }

    const text = fullText.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const dedupeKey = `${baseStartMs}:${text}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const cueEndMs = baseStartMs + rawDurMs;
    const words = cleanAndBuildWords(segItems, baseStartMs, cueEndMs, text);

    cues.push({
      id: `yt-${videoId}-${cues.length}-${baseStartMs}`,
      startMs: baseStartMs,
      durationMs: rawDurMs,
      text,
      ...(words ? { words } : {}),
    });
  }

  cues.sort((a, b) => a.startMs - b.startMs);
  for (let i = 0; i < cues.length - 1; i += 1) {
    const nextStart = cues[i + 1].startMs;
    if (nextStart > cues[i].startMs) {
      cues[i].durationMs = Math.min(cues[i].durationMs, Math.max(200, nextStart - cues[i].startMs));
      if (Array.isArray(cues[i].words)) {
        cues[i].words = cues[i].words
          .filter((w) => w.startMs < nextStart)
          .map((w) => ({ ...w, endMs: Math.min(nextStart, Math.max(w.startMs + 40, w.endMs)) }));
        if (cues[i].words.length <= 1) delete cues[i].words;
      }
    }
  }
  return cues;
}

function looksLikeMusicVideo(title, author, infoJson) {
  const cats = Array.isArray(infoJson?.categories) ? infoJson.categories : [];
  if (cats.some((c) => /music/i.test(String(c || '')))) return true;
  if (/vevo|-\s*topic$/i.test(String(author || '').trim())) return true;
  return /\b(official\s*(?:music\s*)?video|mv|lyric(?:s|\s+video)|music\s+video|audio)\b|【[^】]*(?:mv|公式|歌ってみた|歌詞|full)[^】]*】|\(\s*full\s*\)|歌詞|full\s*ver/i.test(
    String(title || '')
  );
}

function cleanMusicQuery(rawTitle) {
  return String(rawTitle || '')
    .replace(/^\s*(?:\(\d+\)|\[\d+\])\s*/, '')
    .replace(/\s*\((?:official\s*(?:music\s*)?video|mv|full(?:\s*ver\.?)?|audio|lyrics?(?:\s*video)?|hd|4k|feat\.?[^)]*)\)/gi, '')
    .replace(/\s*【[^】]*】/g, '')
    .replace(/\s*\[[^\]]*(?:mv|official|pv|full|lyric|4k|hd)[^\]]*\]/gi, '')
    .replace(/\s*[|｜].*$/, '')
    .replace(/\s*[-–—]\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function parseLrcToCues(videoId, lrcText, durationSec = 0) {
  const lines = String(lrcText || '').split(/\r?\n/);
  const rows = [];
  for (const line of lines) {
    const m = line.match(/^\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$/);
    if (!m) continue;
    const min = Number(m[1] || 0);
    const sec = Number(m[2] || 0);
    const fracRaw = m[3] || '0';
    const ms =
      fracRaw.length === 1
        ? Number(fracRaw) * 100
        : fracRaw.length === 2
          ? Number(fracRaw) * 10
          : Number(fracRaw.slice(0, 3));
    const startMs = Math.max(0, Math.round(min * 60_000 + sec * 1000 + ms));
    const text = String(m[4] || '').trim();
    if (!text) continue;
    rows.push({ startMs, text });
  }
  rows.sort((a, b) => a.startMs - b.startMs);
  return rows.map((row, idx) => {
    const nextStart =
      idx + 1 < rows.length
        ? rows[idx + 1].startMs
        : durationSec > 0
          ? Math.max(row.startMs + 3000, durationSec * 1000)
          : row.startMs + 4000;
    return {
      id: `lrc-${videoId}-${idx}-${row.startMs}`,
      startMs: row.startMs,
      durationMs: Math.max(600, Math.min(12_000, nextStart - row.startMs)),
      text: row.text,
    };
  });
}

async function fetchSyncedLyricsFromLrclib(videoId, title, author, durationSec, langPref) {
  if (durationSec > 600) return []; // Skip full-album compilations (>10 min)
  const q = cleanMusicQuery(title);
  if (q.length < 2) return [];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
      {
        headers: { 'User-Agent': 'PhiliaTracker/1.0 (https://philiatracker.my.id)' },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const items = await res.json();
    if (!Array.isArray(items) || items.length === 0) return [];

    const jaRe = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/;
    const synced = items.filter(
      (it) => typeof it?.syncedLyrics === 'string' && it.syncedLyrics.trim().length > 20
    );
    if (synced.length === 0) return [];

    // Prefer target language (JP script for ja) + duration within ±12s
    const scored = synced
      .map((it) => {
        const durDiff =
          durationSec > 0 && Number(it.duration) > 0
            ? Math.abs(Number(it.duration) - durationSec)
            : 0;
        const hasJa = jaRe.test(it.syncedLyrics);
        let score = 0;
        if (langPref === 'ja' && hasJa) score += 100;
        if (langPref === 'en' && !hasJa) score += 60;
        if (durDiff <= 5) score += 50;
        else if (durDiff <= 12) score += 30;
        else if (durationSec > 0 && durDiff > 25) score -= 80;
        return { it, score, durDiff };
      })
      .sort((a, b) => b.score - a.score || a.durDiff - b.durDiff);

    const best = scored[0];
    if (!best || best.score < 0) return [];
    return parseLrcToCues(videoId, best.it.syncedLyrics, durationSec);
  } catch {
    return [];
  }
}

async function fetchCaptionsViaYtDlp(videoId, langPref) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'philia-cap-'));
  try {
    const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
    // Match exact language, -orig, regional codes, AND 11-char manual YouTube
    // track IDs (e.g. en-eEY6OEpapPo, id-zBybV2B7RDk) while excluding 200+
    // auto-translated tracks like ja-zh-HK-2ePwJfpMbiA.
    const subLangs =
      langPref === 'en'
        ? '^en(-orig|-US|-GB|-[A-Za-z0-9_]{11})?$,^id(-[A-Za-z0-9_]{11})?$'
        : `^${langPref}(-orig|-JP|-[A-Za-z0-9_]{11})?$,^en(-orig|-US|-GB|-[A-Za-z0-9_]{11})?$,^id(-[A-Za-z0-9_]{11})?$`;

    await runCmd('yt-dlp', [
      '--no-playlist',
      '--no-warnings',
      '--ignore-errors',
      '--js-runtimes',
      'node',
      '--skip-download',
      '--write-subs',
      '--write-auto-subs',
      '--write-info-json',
      '--sub-format',
      'json3',
      '--sub-langs',
      subLangs,
      '--socket-timeout',
      '12',
      '-o',
      path.join(tmpDir, 'cap'),
      ytUrl,
    ]).catch(() => {});

    const files = fs.readdirSync(tmpDir);
    let title = `YouTube ${videoId}`;
    let author = '';
    let durationSec = 0;
    let infoJson = null;

    const infoFile = files.find((f) => f.endsWith('.info.json'));
    if (infoFile) {
      try {
        infoJson = JSON.parse(
          fs.readFileSync(path.join(tmpDir, infoFile), 'utf8')
        );
        if (infoJson?.title) title = String(infoJson.title).trim();
        if (infoJson?.uploader || infoJson?.channel) {
          author = String(infoJson.uploader || infoJson.channel).trim();
        }
        durationSec = Math.max(0, Math.round(Number(infoJson?.duration || 0)));
      } catch {
        // ignore info parse failure
      }
    }

    const json3Files = files.filter((f) => f.endsWith('.json3'));
    const pickForLang = (code) => {
      const exact = json3Files.find((f) => f === `cap.${code}.json3`);
      if (exact) return exact;
      const orig = json3Files.find((f) => f === `cap.${code}-orig.json3`);
      if (orig) return orig;
      return json3Files.find(
        (f) => f.startsWith(`cap.${code}-`) && f.endsWith('.json3')
      );
    };

    const mergeIndonesianFile = (baseCues) => {
      const idFile = pickForLang('id');
      if (!idFile || baseCues.length === 0) return baseCues;
      try {
        const idParsed = JSON.parse(
          fs.readFileSync(path.join(tmpDir, idFile), 'utf8')
        );
        const idCues = parseJson3ToCues(videoId, idParsed);
        if (idCues.length === 0) return baseCues;
        return baseCues.map((cue) => {
          const cueEnd = cue.startMs + cue.durationMs;
          const hits = idCues.filter((t) => {
            const tEnd = t.startMs + t.durationMs;
            return t.startMs < cueEnd && tEnd > cue.startMs;
          });
          if (hits.length === 0) return cue;
          return {
            ...cue,
            translation: hits.map((h) => h.text).join(' '),
          };
        });
      } catch {
        return baseCues;
      }
    };

    const candidateLangs =
      langPref === 'en' ? ['en', 'id'] : [langPref, 'en', 'id'];
    let pickedFile = null;
    let pickedLang = langPref;
    for (const code of candidateLangs) {
      const found = pickForLang(code);
      if (found) {
        pickedFile = found;
        pickedLang = code;
        break;
      }
    }
    if (!pickedFile && json3Files.length > 0) {
      pickedFile = json3Files[0];
    }

    // Music video shortcut: if YouTube has NO track in target langPref (e.g.
    // back number - 花束 only has en/id CC, or an MV has no CC at all), fetch
    // real synced lyrics from LRCLIB (0 Groq quota, millisecond LRC sync!).
    if (
      (!pickedFile || pickedLang !== langPref) &&
      looksLikeMusicVideo(title, author, infoJson)
    ) {
      const lrcCues = await fetchSyncedLyricsFromLrclib(
        videoId,
        title,
        author,
        durationSec,
        langPref
      );
      if (lrcCues.length > 0) {
        const merged = mergeIndonesianFile(lrcCues);
        return {
          ok: true,
          engine: 'lrclib-worker',
          videoId,
          title,
          author,
          durationSec,
          languageCode: langPref,
          isAuto: false,
          availableTracks: [],
          cues: merged,
        };
      }
    }

    if (!pickedFile) {
      return {
        ok: false,
        title,
        author,
        durationSec,
        cues: [],
        isAuto: false,
        languageCode: langPref,
      };
    }

    const parsed = JSON.parse(
      fs.readFileSync(path.join(tmpDir, pickedFile), 'utf8')
    );
    let cues = parseJson3ToCues(videoId, parsed);

    // Bonus: merge Indonesian human subtitles directly when available!
    if (pickedLang !== 'id') {
      cues = mergeIndonesianFile(cues);
    }

    const manualSubs = infoJson?.subtitles || {};
    const hasManual = Object.keys(manualSubs).some(
      (k) => k === pickedLang || k.startsWith(`${pickedLang}-`)
    );
    const isAuto = !hasManual;

    return {
      ok: cues.length > 0,
      videoId,
      title,
      author,
      durationSec,
      languageCode: pickedLang,
      isAuto,
      availableTracks: [],
      cues,
    };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup
    }
  }
}

function checkQuota(userId) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${day}:${userId}`;
  const now = Date.now();
  const entry = userUsage.get(key) || { count: 0, lastMs: 0 };
  if (now - entry.lastMs < 15_000) {
    return { ok: false, error: 'Tunggu 15 detik sebelum menyinkronkan video lain.' };
  }
  if (entry.count >= DAILY_LIMIT_PER_USER) {
    return {
      ok: false,
      error: `Batas harian sync AI kamu (${DAILY_LIMIT_PER_USER} video/hari) sudah tercapai.`,
    };
  }
  return { ok: true, key, entry };
}

function consumeQuota(key, entry) {
  userUsage.set(key, { count: entry.count + 1, lastMs: Date.now() });
}

function runCmd(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += String(d)));
    child.stderr.on('data', (d) => (stderr += String(d)));
    child.on('error', () => reject(new Error(`${cmd} tidak ditemukan di server.`)));
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exit ${code}: ${stderr.slice(-240)}`));
    });
  });
}

async function saveToSupabaseCache(payload) {
  if (!SUPABASE_ANON_KEY || !YOUTUBE_CACHE_WRITE_SECRET) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/youtube-proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'x-philia-cache-secret': YOUTUBE_CACHE_WRITE_SECRET,
      },
      body: JSON.stringify({
        action: 'cache_save',
        ...payload,
      }),
    });
    const data = await res.json().catch(() => ({}));
    return Boolean(res.ok && data?.ok);
  } catch {
    return false;
  }
}

async function runLocalWhisper(audioPath, langPref, videoId) {
  const { stdout } = await runCmd(
    'python3',
    [LOCAL_WHISPER_SCRIPT, audioPath, langPref],
    600_000
  );
  let parsed;
  try {
    parsed = JSON.parse(String(stdout || '').trim());
  } catch {
    throw new Error('Output Whisper lokal tidak valid.');
  }
  if (!parsed?.ok || !Array.isArray(parsed.segments)) {
    throw new Error(String(parsed?.error || 'Whisper lokal gagal memproses audio.'));
  }
  const cues = [];
  for (const seg of parsed.segments) {
    const startMs = Math.max(0, Math.round(Number(seg.start || 0) * 1000));
    const endMs = Math.max(startMs + 400, Math.round(Number(seg.end || 0) * 1000));
    const text = String(seg.text || '').trim();
    if (!text) continue;
    const words = Array.isArray(seg.words)
      ? seg.words
          .map((w) => {
            const ws = Math.max(startMs, Math.round(Number(w.start || 0) * 1000));
            const we = Math.max(ws + 40, Math.round(Number(w.end || 0) * 1000));
            return { text: String(w.word || '').trim(), startMs: ws, endMs: we };
          })
          .filter((w) => w.text.length > 0)
      : [];
    cues.push({
      id: `ai-${videoId}-${cues.length}-${startMs}`,
      startMs,
      durationMs: Math.max(400, endMs - startMs),
      text,
      ...(words.length > 1 ? { words } : {}),
    });
  }
  return { cues, durationSec: Math.round(Number(parsed.duration || 0)) };
}

async function transcribeVideo(
  videoId,
  langPref,
  { userGroqKey = '', allowSharedGroq = true, allowLocalFallback = LOCAL_WHISPER_ENABLED } = {}
) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'philia-worker-'));
  try {
    const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;

    // Check duration + title metadata via yt-dlp before downloading
    let title = `YouTube ${videoId}`;
    let author = '';
    let durationSec = 0;
    try {
      const meta = await runCmd('yt-dlp', [
        '--no-playlist',
        '--no-warnings',
        '--js-runtimes',
        'node',
        '--print',
        '%(title)s\n%(uploader)s\n%(duration)s',
        '--skip-download',
        ytUrl,
      ]);
      const lines = meta.stdout.trim().split(/\r?\n/);
      if (lines[0]) title = lines[0].trim();
      if (lines[1]) author = lines[1].trim();
      durationSec = Math.max(0, Math.round(Number(lines[2] || 0)));
    } catch {
      // continue; download step will surface real error if unavailable
    }
    if (durationSec > MAX_VIDEO_SEC) {
      throw new Error(
        `Durasi video terlalu panjang (${Math.round(durationSec / 60)} menit > batas ${Math.round(MAX_VIDEO_SEC / 60)} menit).`
      );
    }

    const outTemplate = path.join(tmpDir, 'audio.%(ext)s');
    const audioFormat =
      'bestaudio[ext=m4a][filesize<24M]/bestaudio[ext=webm][filesize<24M]/worstaudio[ext=m4a]/worstaudio';
    const attempts = [
      ['--no-playlist', '--no-warnings', '--js-runtimes', 'node', '-f', audioFormat, '-o', outTemplate, ytUrl],
      [
        '--no-playlist',
        '--no-warnings',
        '--js-runtimes',
        'node',
        '--extractor-args',
        'youtube:player_client=android_vr,web_safari',
        '-f',
        audioFormat,
        '-o',
        outTemplate,
        ytUrl,
      ],
      [
        '--no-playlist',
        '--no-warnings',
        '--js-runtimes',
        'node',
        '--extractor-args',
        'youtube:player_client=tv_embedded,mweb,android',
        '-f',
        'worstaudio/bestaudio',
        '-o',
        outTemplate,
        ytUrl,
      ],
    ];
    let dlErr = null;
    for (const args of attempts) {
      try {
        for (const f of fs.readdirSync(tmpDir)) {
          fs.rmSync(path.join(tmpDir, f), { force: true });
        }
        await runCmd('yt-dlp', args);
        const downloaded = fs
          .readdirSync(tmpDir)
          .filter((f) => !f.endsWith('.part') && !f.endsWith('.ytdl'));
        if (downloaded.length > 0) {
          dlErr = null;
          break;
        }
      } catch (err) {
        dlErr = err;
      }
    }
    if (dlErr) throw dlErr;

    const files = fs.readdirSync(tmpDir);
    if (!files.length) throw new Error('File audio tidak ditemukan.');
    let audioPath = path.join(tmpDir, files[0]);
    let audioStat = fs.statSync(audioPath);

    if (audioStat.size > MAX_UPLOAD_BYTES) {
      const compressed = path.join(tmpDir, 'compressed.mp3');
      await runCmd('ffmpeg', [
        '-y',
        '-i',
        audioPath,
        '-vn',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-b:a',
        '32k',
        compressed,
      ]);
      audioPath = compressed;
      audioStat = fs.statSync(audioPath);
    }

    let chunkPaths = [audioPath];
    if (audioStat.size > MAX_UPLOAD_BYTES) {
      await runCmd('ffmpeg', [
        '-y',
        '-i',
        audioPath,
        '-f',
        'segment',
        '-segment_time',
        '1200',
        '-c',
        'copy',
        path.join(tmpDir, 'chunk_%03d.mp3'),
      ]);
      chunkPaths = fs
        .readdirSync(tmpDir)
        .filter((f) => /^chunk_\d+\.mp3$/.test(f))
        .sort()
        .map((f) => path.join(tmpDir, f));
    }

    const activeGroqKey = userGroqKey || (allowSharedGroq ? GROQ_API_KEY : '');
    let usedEngine = userGroqKey ? 'groq-byok' : 'groq-whisper-worker';
    const cues = [];
    let offsetMs = 0;

    let needLocalWhisper = !activeGroqKey;
    if (activeGroqKey) {
      for (const chunkFile of chunkPaths) {
        const buf = fs.readFileSync(chunkFile);
        const ext = path.extname(chunkFile).toLowerCase();
        const mime =
          ext === '.webm'
            ? 'audio/webm'
            : ext === '.mp3'
              ? 'audio/mpeg'
              : ext === '.opus'
                ? 'audio/ogg'
                : 'audio/mp4';

        const whisperModels = ['whisper-large-v3-turbo', 'whisper-large-v3'];
        let groqJson = null;
        let lastRateMsg = '';
        for (const model of whisperModels) {
          const form = new FormData();
          form.append('file', new Blob([buf], { type: mime }), path.basename(chunkFile));
          form.append('model', model);
          form.append('response_format', 'verbose_json');
          form.append('timestamp_granularities[]', 'segment');
          form.append('timestamp_granularities[]', 'word');
          if (langPref === 'ja' || langPref === 'en') {
            form.append('language', langPref);
          }

          const groqRes = await fetch(
            'https://api.groq.com/openai/v1/audio/transcriptions',
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${activeGroqKey}` },
              body: form,
            }
          );
          if (groqRes.ok) {
            groqJson = await groqRes.json();
            break;
          }
          const detail = await groqRes.text();
          if (groqRes.status === 429) {
            lastRateMsg = detail;
            continue; // Try fallback model with its own separate free-tier quota
          }
          if (groqRes.status === 401 || groqRes.status === 403) {
            if (userGroqKey) {
              const err = new Error('API key Groq kamu ditolak/tidak valid. Periksa kembali key gsk_... kamu.');
              err.statusCode = 401;
              throw err;
            }
            if (allowLocalFallback) {
              needLocalWhisper = true;
              break;
            }
          }
          throw new Error(`Groq Whisper HTTP ${groqRes.status}: ${detail.slice(0, 180)}`);
        }
        if (needLocalWhisper) {
          cues.length = 0;
          break;
        }
        if (!groqJson) {
          if (allowLocalFallback && !userGroqKey) {
            needLocalWhisper = true;
            cues.length = 0;
            break;
          }
          const waitMatch = lastRateMsg.match(/try again in\s+([0-9hms.\s]+)/i);
          const waitHint = waitMatch
            ? ` Coba lagi dalam ${waitMatch[1].trim()}`
            : ' Coba lagi beberapa saat nanti';
          const err = new Error(
            `Kuota audio AI gratis per jam sedang penuh.${waitHint} atau tempel API key Groq sendiri.`
          );
          err.statusCode = 429;
          throw err;
        }
        const allWords = Array.isArray(groqJson.words) ? groqJson.words : [];
        const segments = Array.isArray(groqJson.segments) ? groqJson.segments : [];

        for (const seg of segments) {
          const sLocal = Math.max(0, Math.round(Number(seg.start || 0) * 1000));
          const eLocal = Math.max(sLocal + 400, Math.round(Number(seg.end || 0) * 1000));
          const text = String(seg.text || '').trim();
          if (!text) continue;
          const startMs = offsetMs + sLocal;
          const endMs = offsetMs + eLocal;
          const segWords = allWords
            .filter((w) => {
              const ws = Number(w.start || 0) * 1000;
              return ws >= sLocal - 150 && ws <= eLocal + 150;
            })
            .map((w) => {
              const wStart = Math.max(startMs, offsetMs + Math.round(Number(w.start || 0) * 1000));
              const wEnd = Math.max(wStart + 80, offsetMs + Math.round(Number(w.end || 0) * 1000));
              return { text: String(w.word || '').trim(), startMs: wStart, endMs: wEnd };
            })
            .filter((w) => w.text.length > 0);
          cues.push({
            id: `ai-${videoId}-${cues.length}-${startMs}`,
            startMs,
            durationMs: Math.max(400, endMs - startMs),
            text,
            ...(segWords.length > 0 ? { words: segWords } : {}),
          });
        }

        const durSec = Number(groqJson.duration || 0);
        offsetMs +=
          durSec > 0
            ? Math.round(durSec * 1000)
            : segments.length > 0
              ? Math.round(Number(segments[segments.length - 1].end || 0) * 1000)
              : 0;
      }
    }

    if (needLocalWhisper) {
      if (!allowLocalFallback) {
        const err = new Error('Kuota Groq habis dan Whisper lokal belum aktif.');
        err.statusCode = 429;
        throw err;
      }
      if (durationSec > LOCAL_WHISPER_MAX_SEC) {
        const err = new Error(
          `Video terlalu panjang untuk Whisper lokal (${Math.round(durationSec / 60)} mnt > batas ${Math.round(LOCAL_WHISPER_MAX_SEC / 60)} mnt). Tempel API key Groq gratis sendiri di Pengaturan.`
        );
        err.statusCode = 429;
        throw err;
      }
      const localRes = await runLocalWhisper(audioPath, langPref, videoId);
      cues.push(...localRes.cues);
      usedEngine = 'local-whisper';
    }

    return { videoId, title, author, durationSec, languageCode: langPref, engine: usedEngine, cues };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup
    }
  }
}

const server = http.createServer(async (req, res) => {
  const reqPath = (req.url || '/').split('?')[0];

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req));
    res.end();
    return;
  }

  if (req.method === 'GET' && reqPath === '/health') {
    sendJson(req, res, 200, {
      ok: true,
      groqConfigured: Boolean(GROQ_API_KEY),
      localWhisper: LOCAL_WHISPER_ENABLED,
      byokSupported: true,
      busy: activeJob,
      captionBusy: activeCaptionJobs,
      dailyLimitPerUser: DAILY_LIMIT_PER_USER,
      maxVideoSec: MAX_VIDEO_SEC,
      novelStorage: fs.existsSync(NOVEL_STORAGE_ROOT),
    });
    return;
  }

  // Free yt-dlp YouTube CC/auto-CC fetcher (0 Groq quota, auto-caches to Supabase)
  if (req.method === 'GET' && reqPath === '/youtube-transcript') {
    const u = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    const videoId = String(u.searchParams.get('videoId') || '').trim();
    const langPref = String(u.searchParams.get('lang') || 'ja')
      .slice(0, 2)
      .toLowerCase();
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      sendJson(req, res, 400, { ok: false, error: 'videoId tidak valid.' });
      return;
    }
    const negKey = `${videoId}:${langPref}`;
    const negExp = noCaptionCache.get(negKey) || 0;
    if (negExp > Date.now()) {
      sendJson(req, res, 404, {
        ok: false,
        error: 'Video ini belum punya subtitle/CC YouTube.',
      });
      return;
    }
    const clientIp = String(
      req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anon'
    )
      .split(',')[0]
      .trim();
    if (!checkCaptionRate(clientIp)) {
      sendJson(req, res, 429, {
        ok: false,
        error: 'Terlalu banyak permintaan subtitle. Tunggu sebentar.',
      });
      return;
    }
    if (activeCaptionJobs >= 3) {
      sendJson(req, res, 429, {
        ok: false,
        error: 'Server sedang mengambil subtitle video lain. Coba sebentar lagi.',
      });
      return;
    }
    activeCaptionJobs += 1;
    try {
      const cap = await fetchCaptionsViaYtDlp(videoId, langPref);
      if (!cap.ok || cap.cues.length === 0) {
        noCaptionCache.set(negKey, Date.now() + 10 * 60_000);
        sendJson(req, res, 404, {
          ok: false,
          error: 'Video ini belum punya subtitle/CC YouTube.',
        });
        return;
      }
      // Cache to Supabase under the ACTUAL track language (never poison `ja` with `en`!)
      void saveToSupabaseCache({
        videoId: cap.videoId,
        title: cap.title,
        author: cap.author,
        durationSec: cap.durationSec,
        lang: cap.languageCode || langPref,
        isAuto: cap.isAuto,
        cues: cap.cues,
      });
      sendJson(req, res, 200, {
        ok: true,
        engine: 'yt-dlp-worker',
        ...cap,
      });
    } catch (err) {
      sendJson(req, res, 502, {
        ok: false,
        error: String(err?.message || err).slice(0, 200),
      });
    } finally {
      activeCaptionJobs -= 1;
    }
    return;
  }

  // Self-hosted Novel Library Storage (strict Supabase JWT, scoped strictly to user.id folder)
  if (reqPath === '/novel-library/list' && req.method === 'GET') {
    const user = await verifySupabaseUser(req);
    if (!user) {
      sendJson(req, res, 401, { ok: false, error: 'Unauthorized' });
      return;
    }
    const u = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    const folder = u.searchParams.get('folder') || 'books';
    if (folder !== 'books' && folder !== 'books/parts') {
      sendJson(req, res, 400, { ok: false, error: 'Invalid folder' });
      return;
    }
    const targetDir = path.join(NOVEL_STORAGE_ROOT, user.id, folder);
    try {
      const entries = fs.existsSync(targetDir)
        ? fs
            .readdirSync(targetDir)
            .filter((n) => n.endsWith('.json'))
            .map((name) => {
              const st = fs.statSync(path.join(targetDir, name));
              return { name, updated_at: st.mtime.toISOString(), size: st.size };
            })
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        : [];
      sendJson(req, res, 200, { ok: true, items: entries });
    } catch (err) {
      sendJson(req, res, 500, { ok: false, error: String(err?.message || err) });
    }
    return;
  }

  if (reqPath.startsWith('/novel-library/file/')) {
    const user = await verifySupabaseUser(req);
    if (!user) {
      sendJson(req, res, 401, { ok: false, error: 'Unauthorized' });
      return;
    }
    const rel = decodeURIComponent(reqPath.slice('/novel-library/file/'.length));
    const safe = safeNovelPath(user.id, rel);
    if (!safe) {
      sendJson(req, res, 400, { ok: false, error: 'Invalid path' });
      return;
    }
    if (req.method === 'GET') {
      if (!fs.existsSync(safe.resolved)) {
        sendJson(req, res, 404, { ok: false, error: 'Not found' });
        return;
      }
      res.writeHead(200, {
        ...corsHeaders(req),
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(safe.resolved).pipe(res);
      return;
    }
    if (req.method === 'PUT') {
      try {
        const bodyStr = await readBody(req, MAX_NOVEL_FILE_BYTES);
        JSON.parse(bodyStr); // ensure valid JSON
        const incomingBytes = Buffer.byteLength(bodyStr, 'utf8');
        const prevBytes = fs.existsSync(safe.resolved)
          ? fs.statSync(safe.resolved).size
          : 0;
        const usedBytes = getDirSizeBytes(safe.userRoot);
        if (usedBytes - prevBytes + incomingBytes > MAX_USER_STORAGE_BYTES) {
          sendJson(req, res, 413, {
            ok: false,
            error: `Kuota penyimpanan novel penuh (batas ${Math.round(
              MAX_USER_STORAGE_BYTES / (1024 * 1024)
            )} MB per akun).`,
          });
          return;
        }
        fs.mkdirSync(path.dirname(safe.resolved), { recursive: true });
        fs.writeFileSync(safe.resolved, bodyStr, 'utf8');
        sendJson(req, res, 200, { ok: true, path: safe.cleanRel });
      } catch (err) {
        sendJson(req, res, 400, { ok: false, error: String(err?.message || err) });
      }
      return;
    }
    if (req.method === 'DELETE') {
      try {
        if (fs.existsSync(safe.resolved)) fs.unlinkSync(safe.resolved);
        sendJson(req, res, 200, { ok: true });
      } catch (err) {
        sendJson(req, res, 500, { ok: false, error: String(err?.message || err) });
      }
      return;
    }
  }

  if (req.method === 'POST' && reqPath === '/api/watch/detect-hardsub') {
    if (!GROQ_API_KEY) {
      sendJson(req, res, 503, { ok: false, error: 'GROQ_API_KEY belum diset.' });
      return;
    }
    let payload;
    try {
      payload = JSON.parse(await readBody(req, 4 * 1024 * 1024));
    } catch {
      sendJson(req, res, 400, { ok: false, error: 'JSON tidak valid.' });
      return;
    }
    const videoId = String(payload.videoId || '').trim();
    const frames = Array.isArray(payload.frames)
      ? payload.frames
          .filter((f) => typeof f === 'string' && f.startsWith('data:image/'))
          .slice(0, 3)
      : [];
    if (frames.length === 0 && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      for (const idx of [1, 2, 3]) {
        try {
          const fr = await fetch(`https://i.ytimg.com/vi/${videoId}/hq${idx}.jpg`);
          if (!fr.ok) continue;
          const ab = Buffer.from(await fr.arrayBuffer());
          if (ab.length >= 1000 && ab.length <= 2_000_000) {
            frames.push(`data:image/jpeg;base64,${ab.toString('base64')}`);
          }
        } catch {
          // skip failed frame
        }
      }
    }
    if (frames.length === 0) {
      sendJson(req, res, 400, { ok: false, error: 'Tidak ada frame untuk dianalisis.' });
      return;
    }
    try {
      const visionRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'meta-llama/llama-4-scout-17b-16e-instruct',
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: 'Inspect these video frames. Locate any burned-in/hardcoded speech subtitles (captions) and return ONLY strict JSON: {"found":boolean,"topPct":number,"leftPct":number,"widthPct":number,"heightPct":number}. Coordinates are percentages 0-100 of the full image. Ignore channel logos, watermarks, or background objects. If there are no speech subtitles, return {"found":false,"topPct":0,"leftPct":0,"widthPct":0,"heightPct":0}.',
                },
                ...frames.slice(0, 3).map((url) => ({
                  type: 'image_url',
                  image_url: { url },
                })),
              ],
            },
          ],
          temperature: 0,
          max_tokens: 180,
        }),
      });
      if (!visionRes.ok) {
        sendJson(req, res, 502, { ok: false, error: `Vision HTTP ${visionRes.status}` });
        return;
      }
      const data = await visionRes.json();
      const text = String(data?.choices?.[0]?.message?.content || '');
      const m = text.match(/\{[\s\S]*?\}/);
      if (!m) {
        sendJson(req, res, 502, { ok: false, error: 'Respons Vision tidak valid.' });
        return;
      }
      const parsed = JSON.parse(m[0]);
      if (!parsed.found) {
        sendJson(req, res, 200, {
          ok: true,
          found: false,
          topPct: 0,
          leftPct: 0,
          widthPct: 0,
          heightPct: 0,
          engine: 'ai-vision',
        });
        return;
      }
      const margin = 3;
      const t = Math.max(0, Math.min(96, (Number(parsed.topPct) || 74) - margin));
      const l = Math.max(0, Math.min(94, (Number(parsed.leftPct) || 0) - margin));
      const r = Math.min(
        100,
        Math.max(l + 6, (Number(parsed.leftPct) || 0) + (Number(parsed.widthPct) || 100) + margin)
      );
      const b = Math.min(
        100,
        Math.max(t + 4, (Number(parsed.topPct) || 74) + (Number(parsed.heightPct) || 22) + margin)
      );
      const fullW = r - l >= 55;
      sendJson(req, res, 200, {
        ok: true,
        found: true,
        topPct: Math.round(t * 10) / 10,
        leftPct: Math.round((fullW ? 0 : l) * 10) / 10,
        widthPct: Math.round((fullW ? 100 : r - l) * 10) / 10,
        heightPct: Math.round((b - t) * 10) / 10,
        engine: 'ai-vision',
      });
    } catch (err) {
      sendJson(req, res, 502, {
        ok: false,
        error: String(err?.message || err).slice(0, 200),
      });
    }
    return;
  }

  if (req.method === 'POST' && reqPath === '/youtube-ai-transcribe') {
    const rawUserKey = String(req.headers['x-groq-user-key'] || '').trim();
    const userGroqKey =
      rawUserKey.startsWith('gsk_') && rawUserKey.length >= 20 && rawUserKey.length <= 200
        ? rawUserKey
        : '';
    if (!userGroqKey && !GROQ_API_KEY && !LOCAL_WHISPER_ENABLED) {
      sendJson(req, res, 503, {
        ok: false,
        error: 'GROQ_API_KEY belum diset dan Whisper lokal belum aktif.',
      });
      return;
    }
    const user = await verifySupabaseUser(req);
    if (!user) {
      sendJson(req, res, 401, {
        ok: false,
        error: 'Login akun Philia Tracker dulu untuk menggunakan Sync AI.',
      });
      return;
    }
    const quota = checkQuota(user.id);
    const allowSharedGroq = !userGroqKey && Boolean(GROQ_API_KEY) && quota.ok;
    if (!userGroqKey && !allowSharedGroq && !LOCAL_WHISPER_ENABLED) {
      sendJson(req, res, 429, { ok: false, error: quota.error });
      return;
    }
    if (activeJob) {
      sendJson(req, res, 429, {
        ok: false,
        error: 'Server sedang menyinkronkan video lain. Coba lagi sebentar.',
      });
      return;
    }

    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch {
      sendJson(req, res, 400, { ok: false, error: 'JSON tidak valid.' });
      return;
    }

    const videoId = String(payload.videoId || '').trim();
    const langPref = String(payload.lang || 'ja').slice(0, 2).toLowerCase();
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      sendJson(req, res, 400, { ok: false, error: 'videoId tidak valid.' });
      return;
    }

    activeJob = true;
    try {
      const result = await transcribeVideo(videoId, langPref, {
        userGroqKey,
        allowSharedGroq,
        allowLocalFallback: LOCAL_WHISPER_ENABLED,
      });
      if (result.cues.length === 0) {
        throw new Error('AI tidak menghasilkan baris transkrip.');
      }
      if (result.engine === 'groq-whisper-worker') {
        consumeQuota(quota.key, quota.entry);
      }
      await saveToSupabaseCache({
        videoId: result.videoId,
        title: payload.title || result.title,
        author: payload.author || result.author,
        durationSec: Number(payload.durationSec || result.durationSec || 0),
        lang: langPref,
        isAuto: true,
        cues: result.cues,
      });
      sendJson(req, res, 200, {
        ok: true,
        ...result,
      });
    } catch (err) {
      const code = Number(err?.statusCode || 502);
      sendJson(req, res, code, {
        ok: false,
        error: String(err?.message || err).slice(0, 260),
      });
    } finally {
      activeJob = false;
    }
    return;
  }

  sendJson(req, res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(
    `[philia-ai-worker] listening on http://${HOST}:${PORT} | groq=${Boolean(GROQ_API_KEY)}`
  );
});
