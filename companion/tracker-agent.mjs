import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Data agent bisa dialihkan (mis. ke AppData) supaya tetap bisa menulis
// saat aplikasi dipasang di folder read-only.
const DATA_DIR = process.env.TRACKER_DATA_DIR
  ? path.resolve(process.env.TRACKER_DATA_DIR)
  : path.join(__dirname, 'data');
const RULES_FILE = path.join(DATA_DIR, 'rules.json');
const PENDING_FILE = path.join(DATA_DIR, 'pending-sessions.json');
const GROQ_LOCAL_FILE = path.join(__dirname, 'data', 'groq.local');

function resolveLocalGroqApiKey() {
  if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim()) {
    return process.env.GROQ_API_KEY.trim();
  }
  try {
    if (fs.existsSync(GROQ_LOCAL_FILE)) {
      const content = fs.readFileSync(GROQ_LOCAL_FILE, 'utf8');
      const m = content.match(/^GROQ_API_KEY\s*=\s*(.+)$/m);
      if (m?.[1]?.trim()) return m[1].trim();
    }
  } catch {
    // ignore
  }
  return '';
}

const PORT = Number(process.env.TRACKER_PORT || 41937);
const HOST = '127.0.0.1';
const DEVICE_NAME = os.hostname();
const STARTED_AT = Date.now();

const DEFAULT_RULES = [
  {
    id: 'rule-fushi',
    name: 'Fushi',
    enabled: true,
    matchType: 'process',
    pattern: '^fushi$',
    category: 'light_novel',
  },
  {
    id: 'rule-mpv-vlc',
    name: 'Video Player (MPV / VLC / PotPlayer / MPC)',
    enabled: true,
    matchType: 'process',
    pattern: '^(mpv|vlc|potplayer|potplayer64|potplayermini64|mpc-hc|mpc-hc64|mpc-be|mpc-be64|kmplayer|gom)$',
    category: 'anime',
  },
  {
    id: 'rule-anime-sites',
    name: 'Streaming Anime (Bettermelon / Animelon / Netflix / Crunchyroll / Muse)',
    enabled: true,
    matchType: 'title',
    pattern: 'bettermelon|anoboy|animelon|crunchyroll|netflix|muse indonesia|ani-one|bilibili.*anime|hianime|aniwatch|9anime|gogoanime|miruro|animepahe|nyaa|asbplayer|anime',
    category: 'anime',
  },
  {
    id: 'rule-ln',
    name: 'Light Novel & Web Novel (Yatsu Reader / Epub.moe / Ttsu / Syosetsu / Kakuyomu)',
    enabled: true,
    matchType: 'title',
    pattern: 'yatsu\\.moe|app\\.yatsu|yatsu|epub\\.moe|reader\\.epub|ttsu|📘|syosetu|syosetsu|小説家になろう|カクヨム|kakuyomu|青空文庫|aozora|bookwalker|honto|kindle|calibre|koodo|thorium|foliate|hoshi reader|light novel|web novel',
    category: 'light_novel',
  },
  {
    id: 'rule-drama-tv',
    name: 'Drama & TV Jepang (Cinejoy / MyDramaList / TVer / Abema / NHK)',
    enabled: true,
    matchType: 'title',
    pattern: 'cinejoy|mydramalist|tver|abema|nhkプラス|nhk world|jdrama|dorama|paravi|u-next',
    category: 'video',
  },
  {
    id: 'rule-youtube-video',
    name: 'Video Online (YouTube / Niconico / Bilibili / Twitch / VTuber)',
    enabled: true,
    matchType: 'title',
    pattern: 'youtube|niconico|ニコニコ|bilibili|twitch|holodex|hololive|nijisanji|実況',
    category: 'video',
  },
  {
    id: 'rule-anki',
    name: 'Anki Flashcards & Mining',
    enabled: true,
    matchType: 'process',
    pattern: '^anki$',
    category: 'study',
  },
  {
    id: 'rule-study-sites',
    name: 'SRS & Kamus Jepang (JPDB / WaniKani / Bunpro / Jisho / Renshuu)',
    enabled: true,
    matchType: 'title',
    pattern: 'jpdb\\.io|jpdb|wanikani|bunpro|renshuu|jisho\\.org|jisho|weblio|kotobank|goo辞書|takoboto|marumori|satori reader|nhk news web easy|やさしいことばニュース',
    category: 'study',
  },
  {
    id: 'rule-manga',
    name: 'Manga Reader (MangaDex / Rawkuma / Mokuro / Comick / Mihon)',
    enabled: true,
    matchType: 'title',
    pattern: 'mangadex|manatan|rawkuma|mokuro|comick|mangaplus|shonenjump|shonenjumpplus|comic-walker|カドコミ|tonarinoyj|少年ジャンプ|cmoa|tmw archive|comic\\.pixiv|readmanga|senmanga|klmanga|manga|マンガ|漫画|tachiyomi|mihon|suwayomi|houdoku|yomikiru',
    category: 'manga',
  },
  {
    id: 'rule-vn-process',
    name: 'Aplikasi Texthooker & Emulator Game Jepang',
    enabled: true,
    matchType: 'process',
    pattern: '^(textractor|lunatranslator|agent|chiitranslite|vnr|yuzu|ryujinx|ppssppwindows64|ppsspp|pcsx2|pcsx2-qt|rpcs3|citra-qt|dolphin|retroarch)$',
    category: 'visual_novel',
  },
  {
    id: 'rule-vn',
    name: 'Visual Novel & Game (VNDB / Textractor / LunaTranslator / Steam VN)',
    enabled: true,
    matchType: 'title',
    pattern: 'textractor|lunatranslator|texthooker|visual novel|vndb|vnreader|steins;gate|clannad|fate/stay|tsukihime|umineko|higurashi|subahibi|white album|muramasa|baldr sky|aokana|yuzusoft|kirikiri|siglus|renpy|backloggd',
    category: 'visual_novel',
  },
  {
    id: 'rule-book',
    name: 'Pembaca Buku PDF / EPUB (SumatraPDF / Calibre / Kindle)',
    enabled: true,
    matchType: 'process',
    pattern: '^(sumatrapdf|ebook-viewer|calibre|kindle|thorium|koodo-reader)$',
    category: 'book',
  },
  {
    id: 'rule-audio-process',
    name: 'Aplikasi Audio & Podcast (Spotify / Foobar2000 / MusicBee)',
    enabled: true,
    matchType: 'process',
    pattern: '^(spotify|foobar2000|musicbee|aimp)$',
    category: 'audio',
  },
  {
    id: 'rule-audio',
    name: 'Podcast & Audio Jepang (Spotify / Teppei / Sakura Tips / Audible)',
    enabled: true,
    matchType: 'title',
    pattern: 'podcast|teppei|sakura tips|yuyuの日本語|audible|radiko|spotify|soundcloud',
    category: 'audio',
  },
  {
    id: 'rule-jp-script',
    name: 'Jendela Berjudul Bahasa Jepang (Kanji / Hiragana / Katakana)',
    enabled: false,
    matchType: 'title',
    pattern: '[\\u3040-\\u309F\\u30A0-\\u30FF\\u4E00-\\u9FAF]{2,}',
    category: 'study',
  },
];

const DEFAULT_CONFIG = {
  idleThresholdSeconds: 1800,
  minSessionMinutes: 1,
  inactivityCommitSeconds: 180,
  trackBackgroundWindows: true,
  browserExtensionVerification: true,
  disabledProcesses: [],
  rules: DEFAULT_RULES,
};

fs.mkdirSync(DATA_DIR, { recursive: true });

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch {
    // ignore corrupt cache
  }
  return fallback;
}

function writeJsonSafe(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

function upgradeAndMergeConfig(loaded) {
  if (!loaded || !Array.isArray(loaded.rules)) {
    return structuredClone(DEFAULT_CONFIG);
  }

  const byId = new Map();
  for (const r of loaded.rules) {
    if (r && r.id) byId.set(r.id, r);
  }
  // Ensure all default rules exist and upgrade outdated default patterns
  const mergedRules = [];
  const seenIds = new Set();
  for (const defRule of DEFAULT_RULES) {
    const existing = byId.get(defRule.id);
    if (existing) {
      mergedRules.push({
        ...defRule,
        enabled: typeof existing.enabled === 'boolean' ? existing.enabled : true,
      });
    } else {
      mergedRules.push(structuredClone(defRule));
    }
    seenIds.add(defRule.id);
  }
  // Preserve custom user-added rules (but never keep accidental dashboard self-tracking rules)
  for (const r of loaded.rules) {
    if (
      r &&
      r.id &&
      !seenIds.has(r.id) &&
      !isTrackerDashboardWindow(r.name) &&
      !isTrackerDashboardWindow(r.pattern)
    ) {
      mergedRules.push(r);
    }
  }

  // Upgrade old 180s idle threshold that prematurely paused video watching
  const rawIdle = Number(loaded.idleThresholdSeconds || 1800);
  const idleThresholdSeconds = rawIdle <= 180 ? 1800 : Math.max(60, rawIdle);

  return {
    idleThresholdSeconds,
    minSessionMinutes: Math.max(1, Number(loaded.minSessionMinutes || 1)),
    inactivityCommitSeconds: Math.max(120, Number(loaded.inactivityCommitSeconds || 180)),
    trackBackgroundWindows:
      typeof loaded.trackBackgroundWindows === 'boolean'
        ? loaded.trackBackgroundWindows
        : true,
    browserExtensionVerification:
      typeof loaded.browserExtensionVerification === 'boolean'
        ? loaded.browserExtensionVerification
        : true,
    disabledProcesses: Array.isArray(loaded.disabledProcesses)
      ? loaded.disabledProcesses.map((p) => String(p).toLowerCase())
      : [],
    rules: mergedRules,
  };
}

let config = upgradeAndMergeConfig(readJsonSafe(RULES_FILE, null));
writeJsonSafe(RULES_FILE, config);

const CLOUD_FILE = path.join(DATA_DIR, 'cloud.json');
let cloudConfig = readJsonSafe(CLOUD_FILE, null);

function cloudEnabled() {
  return Boolean(cloudConfig && cloudConfig.url && cloudConfig.token);
}

async function pushSessionsToCloud(sessions) {
  if (!cloudEnabled() || !Array.isArray(sessions) || sessions.length === 0) {
    return false;
  }
  try {
    const base = String(cloudConfig.url).replace(/\/$/, '');
    const res = await fetch(`${base}/rest/v1/rpc/tracker_ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: String(cloudConfig.anonKey || ''),
        Authorization: `Bearer ${cloudConfig.anonKey || ''}`,
      },
      body: JSON.stringify({
        p_token: String(cloudConfig.token),
        p_sessions: sessions,
      }),
    });
    if (!res.ok) {
      console.log('[Cloud] push failed', res.status);
      return false;
    }
    const json = await res.json();
    return Boolean(json && json.ok);
  } catch (error) {
    console.log('[Cloud] push error', error && error.message);
    return false;
  }
}

let pendingSessions = readJsonSafe(PENDING_FILE, []);
if (!Array.isArray(pendingSessions)) {
  pendingSessions = [];
}
const inFlightClaims = new Map(); // claimId -> { sessions, expiresAt }
const CLAIM_TTL_MS = 30000;

function reclaimExpiredClaims(forceAll = false) {
  const now = Date.now();
  let changed = false;
  for (const [claimId, entry] of inFlightClaims.entries()) {
    if (forceAll || entry.expiresAt <= now) {
      inFlightClaims.delete(claimId);
      if (Array.isArray(entry.sessions) && entry.sessions.length > 0) {
        const existingIds = new Set(pendingSessions.map((p) => p.id));
        for (const s of entry.sessions) {
          if (!existingIds.has(s.id)) {
            pendingSessions.push(s);
            existingIds.add(s.id);
          }
        }
        changed = true;
      }
    }
  }
  if (changed) {
    writeJsonSafe(PENDING_FILE, pendingSessions);
  }
}

const PASSIVE_MEDIA_CATEGORIES = new Set(['anime', 'video', 'movie', 'audio']);

let trackingEnabled = true;
let lastWindow = {
  process: '',
  title: '',
  foregroundProcess: '',
  foregroundTitle: '',
  idleSeconds: 0,
  matchedRule: null,
  trackingSource: 'none',
  timestamp: new Date().toISOString(),
};
let openWindows = [];
let activeSession = null;

// Resume: kalau media yang sama muncul lagi dalam 30 menit, timer tidak
// mulai dari nol (dulu bikin kelihatan "berhenti lalu refresh").
const SESSION_RESUME_WINDOW_MS = 30 * 60 * 1000;
let sessionCarry = null;

function sessionBaseTitle(title) {
  return String(title || "")
    .replace(/\s*\((?:episode|eps?\.?|chapter|ch\.?|bab)\s*\d+\)\s*$/i, "")
    .replace(/\s*[(\[]?(?:episode|eps?\.?|chapter|bab)\s*\d+[)\]]?\s*$/i, "")
    .trim()
    .toLowerCase();
}

function sessionIdentity(session) {
  if (!session) return "";
  return `${String(session.category || "").toLowerCase()}|${sessionBaseTitle(session.title)}`;
}

function resumeCarryFor(session) {
  if (!sessionCarry) return null;
  if (Date.now() - sessionCarry.endedAt > SESSION_RESUME_WINDOW_MS) return null;
  return sessionCarry.key === sessionIdentity(session) ? sessionCarry : null;
}

let pinnedTarget = null; // { process, title, category, ruleName }
let catalogHint = null; // { title, category, url, expiresAt }
let lastFocusedImmersionKey = null; // "process::category"
let awaySeconds = 0;
let lastSampleTime = Date.now();

const GENERIC_SUBWINDOW_TITLES = new Set([
  'add',
  'browse',
  'preview',
  'edit current',
  'statistics',
  'preferences',
  'new tab',
  'tab baru',
  'untitled',
  'fushi',
  'yatsu',
  'yatsu reader',
  'library | yatsu reader',
  'settings | yatsu reader',
  'epub.moe',
  'ttsu reader',
  'ttsu',
  'hoshi reader',
  'anki',
  'chrome',
  'google chrome',
  'brave',
  'brave browser',
  'microsoft edge',
  'edge',
  'mozilla firefox',
  'firefox',
  'opera',
  'vivaldi',
  'safari',
  'spotify',
  'spotify - web player',
  'bettermelon',
  'mangadex',
  'anilist',
  'netflix',
  'crunchyroll',
  'youtube',
  'youtube music',
  'vlc',
  'vlc media player',
  'media information',
  'current media information',
  'codec details',
  'stream and media info',
  'open media',
  'open file',
  'open disc',
  'open network',
  'playlist',
  'audio device',
  'effects and filters',
  'adjustments and effects',
  'network stream',
  'convert and save',
  'messages',
  'home',
  'library',
  'settings',
  'dashboard',
  'sign in',
  'login',
  'account',
  'accounts',
  'アカウントにサインイン',
  'ログイン',
  'サインイン',
  'ホーム',
  '設定',
  '新しいタブ',
]);

const NOISY_GENERIC_TITLE_RE =
  /^(?:spotify\s*[-–—:]\s*web player.*|(?:library|settings|home|discover|search|explore|account|login|sign\s*in)\s*[|｜\-–—]\s*(?:yatsu|epub\.moe|bettermelon|mangadex|spotify|youtube|netflix|crunchyroll|anilist|google|chrome|brave).*|sign\s*in\b.*|アカウントにサインイン.*|google\s*chrome\b.*|brave\s*browser\b.*|microsoft\s*edge\b.*|mozilla\s*firefox\b.*|sesi\s*immersion\b.*|(?:current\s*)?media\s*information\b.*|codec\s*details\b.*|stream\s*and\s*media\s*info.*|open\s*(?:file|disc|network|media)\b.*)$/i;

const TRACKER_AUDIO_EXT_RE = /\.(?:mp3|flac|m4a|wav|opus|ogg|aac|wma|alac)(?:\s|$|\))/i;
const TRACKER_MUSIC_ARTIST_RE =
  /^(?:radwimps|back\s*number|yoasobi|yorushika|ヨルシカ|kenshi\s*yonezu|yonezu\s*kenshi|米津玄師|vaundy|ado|king\s*gnu|official\s*hige\s*dandism|official髭男dism|mrs\.?\s*green\s*apple|aimer|lisa|kessoku\s*band|結束バンド|eve|mili|gen\s*hoshino|hoshino\s*gen|星野源|fujii\s*kaze|藤井風|aimyon|あいみょん|hikaru\s*utada|utada\s*hikaru|宇多田ヒカル|bump\s*of\s*chicken|sekai\s*no\s*owari|one\s*ok\s*rock|kana-?boon|asian\s*kung-?fu\s*generation|creepy\s*nuts|tuki\.?|imase|ano|zutomayo|ずっと真夜中でいいのに。?|kanaria|deco\*?27|reol|milet|tatsuya\s*kitani|キタニタツヤ|ryokuoushoku\s*shakai|緑黄色社会|sumika|frederic|spyair|sakanaction|サカナクション|yuuri|優里)\s*[-–—/|｜「:]/i;

function resolveMediaCategory(baseCategory, rawTitle, extTab) {
  if (extTab && extTab.category === 'audio') return 'audio';
  const titleStr = String(rawTitle || '').trim();
  if (
    baseCategory === 'anime' ||
    baseCategory === 'video' ||
    baseCategory === 'lainnya'
  ) {
    if (
      TRACKER_AUDIO_EXT_RE.test(titleStr) ||
      TRACKER_MUSIC_ARTIST_RE.test(titleStr) ||
      /music\.youtube\.com|open\.spotify\.com/i.test(String(extTab?.url || ''))
    ) {
      return 'audio';
    }
  }
  return baseCategory;
}

function extractSafeYouTubeThumb(rawUrl) {
  const txt = String(rawUrl || '').trim();
  if (!txt) return '';
  try {
    const parsed = new URL(txt);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let id = '';
    if (host === 'youtu.be') {
      id = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host.endsWith('youtube.com')) {
      id = parsed.searchParams.get('v') || '';
      if (!id) {
        const segs = parsed.pathname.split('/').filter(Boolean);
        if ((segs[0] === 'shorts' || segs[0] === 'live' || segs[0] === 'embed') && segs[1]) {
          id = segs[1];
        }
      }
    }
    if (/^[a-zA-Z0-9_-]{11}$/.test(id)) {
      return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    }
  } catch {
    return '';
  }
  return '';
}

function getLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isTrackerDashboardWindow(title) {
  const t = String(title || '').toLowerCase();
  return (
    t.includes('immersiontrack') ||
    t.includes('nihongotracker') ||
    t.includes('philia tracker') ||
    t.includes('philiatracker') ||
    t.includes('pelacak progres immersion')
  );
}

function cleanDisplayTitle(rawTitle, processName, fallbackName) {
  const cleaned = String(rawTitle || '')
    .replace(
      /\s+[-—|]\s+(Google Chrome|Microsoft​? Edge|Mozilla Firefox|Brave|Opera|Vivaldi|Arc|VLC media player|mpv|YouTube|Netflix|Crunchyroll|Bettermelon|MangaDex)$/i,
      ''
    )
    .replace(
      /\s+[-—|]\s+(Google Chrome|Microsoft​? Edge|Mozilla Firefox|Brave|Opera)$/i,
      ''
    )
    .replace(/^\(\d+\)\s+/, '')
    .trim();

  if (!cleaned) {
    return fallbackName || processName || 'Sesi Immersion';
  }
  if (cleaned.toLowerCase() === 'fushi') {
    return 'Fushi';
  }
  if (/^user \d+ - anki$/i.test(cleaned)) {
    return 'Anki SRS & Mining';
  }
  return cleaned;
}

function isGenericTitle(title) {
  const clean = String(title || '').trim();
  const lower = clean.toLowerCase();
  if (!lower || lower.length <= 3) return true;
  if (GENERIC_SUBWINDOW_TITLES.has(lower)) return true;
  if (NOISY_GENERIC_TITLE_RE.test(clean)) return true;
  if (/^browse\s*\(/i.test(lower)) return true;
  return false;
}

function isProcessDisabled(processName) {
  if (!processName) return false;
  const list = Array.isArray(config.disabledProcesses)
    ? config.disabledProcesses
    : [];
  return list.includes(String(processName).toLowerCase());
}

const UTILITY_WINDOW_RE =
  /(overlay|オーバーレイ|snipingtool|sniping tool|picture-in-picture|mini player|always on top)/i;

function matchWindowRule(processName, windowTitle) {
  if (!processName && !windowTitle) return null;
  if (isTrackerDashboardWindow(windowTitle)) return null;
  if (isProcessDisabled(processName)) return null;

  for (const rule of config.rules) {
    if (!rule.enabled || !rule.pattern) continue;
    try {
      const regex = new RegExp(rule.pattern, 'i');
      const target = rule.matchType === 'process' ? processName : windowTitle;
      if (regex.test(target || '')) {
        return rule;
      }
    } catch {
      // skip invalid user regex
    }
  }
  return null;
}

function ensureMpvIpcConfig() {
  try {
    if (process.platform !== 'win32') return { ok: false };
    const dir = path.join(process.env.APPDATA || '', 'mpv');
    if (!process.env.APPDATA) return { ok: false };
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'mpv.conf');
    const line = 'input-ipc-server=\\\\.\\pipe\\mpv-philia';
    let content = '';
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch {
      content = '';
    }
    if (/input-ipc-server\s*=/.test(content)) {
      const updated = content.replace(/^.*input-ipc-server.*$/gm, line);
      if (updated !== content) fs.writeFileSync(file, updated, 'utf8');
      return { ok: true, path: file, changed: updated !== content };
    }
    const next =
      (content.trimEnd() ? content.trimEnd() + '\n' : '') +
      '# Philia Tracker (otomatis)\n' +
      line +
      '\n';
    fs.writeFileSync(file, next, 'utf8');
    return { ok: true, path: file, changed: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function extractChapterNumber(text) {
  const raw = String(text || '');
  if (!raw) return null;
  const patterns = [
    /第\s*(\d{1,4})\s*[章回]/,
    /(\d{1,4})\s*[章回]/,
    /(?:chapter|chap\.?|ch\.?|bab)\s*(\d{1,4})(?:[^\d]|$)/i,
  ];
  for (const re of patterns) {
    const m = raw.match(re);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0 && n <= 5000) return n;
  }
  return null;
}

function extractEpisodeNumber(text) {
  const raw = String(text || '');
  if (!raw) return null;
  const patterns = [
    /(?:^|[^\d])S\d{1,2}E(\d{1,3})(?:[^\d]|$)/i,
    /(?:^|[^\d])ep(?:isode)?[\s._-]*(\d{1,4})(?:[^\d]|$)/i,
    /(?:^|[^\d])e(\d{1,3})(?:[^\d]|$)/i,
    /第\s*(\d{1,4})\s*[話话集]/,
    /(\d{1,4})\s*[話话集]/,
    /[-–—_]\s*(\d{1,4})(?=\s*(?:v\d|fhd|hd|\[|\(|\.mkv|\.mp4|$))/i,
    /\[(\d{1,4})\]/,
  ];
  for (const re of patterns) {
    const m = raw.match(re);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0 && n <= 2000) return n;
  }
  return null;
}

function stripEpisodeSuffix(text) {
  return String(text || '')
    .replace(/\s*\((?:episode|eps?\.?)\s*\d+\)\s*$/i, '')
    .trim();
}

function normalizeAppTagId(rawProc, rawBrowser) {
  const s = String(rawBrowser || rawProc || '')
    .trim()
    .toLowerCase()
    .replace(/\.exe$/i, '');
  if (!s) return '';
  if (s.includes('brave')) return 'brave';
  if (s.includes('msedge') || s === 'edge') return 'edge';
  if (s.includes('firefox')) return 'firefox';
  if (s.includes('opera')) return 'opera';
  if (s.includes('chrome')) return 'chrome';
  if (s.includes('mpv')) return 'mpv';
  if (s.includes('vlc') || s.includes('potplayer') || s.includes('mpc')) return 'vlc';
  if (s.includes('fushi')) return 'fushi';
  if (s.includes('anki')) return 'anki';
  if (s.includes('spotify')) return 'spotify';
  if (s.includes('textractor') || s.includes('lunatranslator')) return 'texthooker';
  if (s.includes('mokuro') || s.includes('manatan')) return 'mokuro';
  return s.replace(/[^a-z0-9_-]/g, '').slice(0, 32);
}

function enqueuePendingMinutes(sessionObj, durationMinutes) {
  const safeMinutes = Math.min(60, Math.max(0, Math.round(Number(durationMinutes || 0))));
  if (!sessionObj || safeMinutes <= 0) return null;
  const now = new Date();
  const todayStr = getLocalDateString(now);

  const isReadingMedia = ['manga', 'light_novel', 'book'].includes(
    sessionObj.category
  );
  const unitNo = isReadingMedia
    ? sessionObj.chapter || extractChapterNumber(sessionObj.title)
    : sessionObj.episode || extractEpisodeNumber(sessionObj.title);
  const unitLabel = isReadingMedia ? 'Chapter' : 'Episode';
  const cleanTitle = stripEpisodeSuffix(sessionObj.title)
    .replace(/\s*\(chapter\s*\d+\)\s*$/i, '')
    .replace(/\.(mp4|mkv|webm|avi|mov|m4v|flv|ts|wmv|mp3|flac|m4a|wav|opus|ogg|aac|wma|alac)$/i, '')
    .trim();
  if (isGenericTitle(cleanTitle)) {
    console.log(`[Skip] Judul generik/app tidak dicatat: "${cleanTitle}"`);
    return null;
  }
  const displayTitle = unitNo
    ? `${cleanTitle} (${unitLabel} ${unitNo})`
    : sessionObj.title;

  const appTag = normalizeAppTagId(sessionObj.process, sessionObj.browser);
  const siteTag = sessionObj.site
    ? String(sessionObj.site).trim().toLowerCase().slice(0, 32)
    : '';
  const wordsCount = Math.max(0, Math.round(Number(sessionObj.wordsRead || 0)));
  const pagesCount = Math.max(0, Math.round(Number(sessionObj.pagesRead || 0)));
  const charsCount = Math.max(0, Math.round(Number(sessionObj.charactersRead || 0)));
  const metaParts = [];
  if (appTag) metaParts.push(`[app:${appTag}]`);
  if (siteTag && siteTag !== appTag) metaParts.push(`[site:${siteTag}]`);
  if (wordsCount > 0) metaParts.push(`[words:${wordsCount}]`);
  if (pagesCount > 0) metaParts.push(`[pages:${pagesCount}]`);
  const safeUrl = String(sessionObj.url || '').trim();
  const safeThumb =
    extractSafeYouTubeThumb(safeUrl) || String(sessionObj.thumbnailUrl || '').trim();
  if (/^https?:\/\//i.test(safeThumb) && safeThumb.length <= 580 && !safeThumb.includes(']')) {
    metaParts.push(`[thumb:${safeThumb}]`);
  }
  if (/^https?:\/\//i.test(safeUrl) && safeUrl.length <= 580 && !safeUrl.includes(']')) {
    metaParts.push(`[url:${safeUrl}]`);
  }
  const metaSuffix = metaParts.length > 0 ? ` ${metaParts.join(' ')}` : '';

  const committed = {
    id: `pc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: displayTitle,
    episode: unitNo || null,
    unit: unitLabel,
    category: sessionObj.category,
    duration_minutes: safeMinutes,
    cards_mined: 0,
    characters_read: charsCount,
    notes: `Auto-tracked dari ${DEVICE_NAME} (${sessionObj.process || 'Windows'})${
      unitNo ? ` • ${unitLabel} ${unitNo}` : ''
    }${metaSuffix}`,
    logged_date: todayStr,
    created_at: now.toISOString(),
    source_device: DEVICE_NAME,
  };

  const mergeLocalPending = (item) => {
    const existingIdx = pendingSessions.findIndex(
      (p) =>
        p.logged_date === item.logged_date &&
        p.category === item.category &&
        p.title === item.title
    );
    if (existingIdx >= 0) {
      pendingSessions[existingIdx].duration_minutes += item.duration_minutes;
      pendingSessions[existingIdx].characters_read = Math.max(
        pendingSessions[existingIdx].characters_read || 0,
        item.characters_read || 0
      );
      pendingSessions[existingIdx].notes = item.notes;
      pendingSessions[existingIdx].created_at = now.toISOString();
    } else {
      pendingSessions.push(item);
    }
    writeJsonSafe(PENDING_FILE, pendingSessions);
  };

  const sourceKey = `${todayStr}|${committed.category}|${committed.title}`;

  if (cloudEnabled()) {
    void pushSessionsToCloud([{ ...committed, source_key: sourceKey }]).then(
      (ok) => {
        if (ok) return;
        // Fallback: simpan lokal hanya bila push cloud gagal
        mergeLocalPending(committed);
      }
    );
    console.log(
      `[Cloud] +${safeMinutes}m | ${committed.category} | ${committed.title}`
    );
    return committed;
  }

  mergeLocalPending(committed);
  console.log(
    `[Checkpoint] +${safeMinutes}m | ${committed.category} | ${committed.title}`
  );
  return committed;
}

function commitActiveSession(force = false) {
  if (!activeSession) return null;

  const uncommitted = Number(
    activeSession.uncommittedSeconds ?? activeSession.activeSeconds ?? 0
  );
  const alreadyCheckpointed = Number(activeSession.checkpointedMinutes ?? 0);

  let extraMinutes = 0;
  if (force) {
    if (alreadyCheckpointed === 0 && uncommitted >= 1) {
      extraMinutes = Math.max(1, Math.round(uncommitted / 60));
    } else if (uncommitted >= 15) {
      extraMinutes = Math.max(1, Math.round(uncommitted / 60));
    }
  } else {
    if (alreadyCheckpointed === 0 && uncommitted >= 15) {
      extraMinutes = Math.max(1, Math.round(uncommitted / 60));
    } else if (uncommitted >= 30) {
      extraMinutes = Math.max(1, Math.round(uncommitted / 60));
    }
  }

  let committed = null;
  if (extraMinutes > 0) {
    committed = enqueuePendingMinutes(activeSession, extraMinutes);
  }

  if (activeSession) {
    const parsedStart = Date.parse(activeSession.startedAt || "");
    const activeMs = Number.isFinite(parsedStart)
      ? Math.max(0, Date.now() - parsedStart)
      : Math.max(0, Number(activeSession.activeSeconds || 0) * 1000);
    sessionCarry = {
      key: sessionIdentity(activeSession),
      activeMs,
      endedAt: Date.now(),
    };
  }

  activeSession = null;
  awaySeconds = 0;
  return committed;
}

function isBrowserProcess(proc) {
  return /chrome|firefox|brave|edge|opera|vivaldi|arc|chromium/i.test(
    String(proc || '')
  );
}

function selectTargetWindow(fgProc, fgTitle, rawOpenWindows) {
  const isOwnDashboard = /philia tracker/i.test(fgTitle);
  // Annotate all open windows with rule match info
  const annotated = [];
  for (const w of rawOpenWindows) {
    const proc = String(w.process || '');
    const title = String(w.title || '');
    const procDisabled = isProcessDisabled(proc);
    // Jendela utilitas/overlay (mis. SnipingTool) bukan media & bukan sesi review.
    const isUtilityWindow = UTILITY_WINDOW_RE.test(title);
    const rule = isUtilityWindow ? null : matchWindowRule(proc, title);
    annotated.push({
      hwnd: Number(w.hwnd || 0),
      pid: Number(w.pid || 0),
      process: proc,
      title,
      isForeground: Boolean(w.isForeground),
      isMinimized: Boolean(w.isMinimized),
      processDisabled: procDisabled,
      appEnabled: !procDisabled && Boolean(rule),
      matchedRule: rule ? rule.name : null,
      matchedCategory: rule ? rule.category : null,
      _rule: rule,
    });
  }

  // 1. Check if a manual pinned target matches any open window
  if (pinnedTarget) {
    const matchPinned = annotated.find(
      (w) =>
        (pinnedTarget.hwnd && w.hwnd === pinnedTarget.hwnd) ||
        (pinnedTarget.process &&
          w.process.toLowerCase() === pinnedTarget.process.toLowerCase())
    );
    if (matchPinned) {
      // Browser hanya dihitung saat jendelanya benar-benar aktif & bukan tab dashboard Philia.
      if (isBrowserProcess(matchPinned.process)) {
        if (!matchPinned.isForeground) return null;
        if (/philia tracker/i.test(matchPinned.title)) return null;
      }
      return {
        targetProc: matchPinned.process,
        targetTitle:
          pinnedTarget.customTitle || matchPinned.title || pinnedTarget.title,
        rule: {
          id: 'rule-pinned-manual',
          name: pinnedTarget.ruleName || 'Dikunci Manual dari Dashboard',
          category:
            pinnedTarget.category || matchPinned.matchedCategory || 'study',
        },
        source: 'pinned',
        annotated,
      };
    }
    // If pinned from catalog hint and still valid
    if (pinnedTarget.fromCatalog) {
      // Jangan hitung kalau user tidak sedang menonton (jendela browser tidak fokus
      // atau yang terbuka justru halaman katalog Philia sendiri).
      if (isBrowserProcess(pinnedTarget.process || fgProc)) {
        const fragment = String(pinnedTarget.title || '')
          .slice(0, 14)
          .toLowerCase();
        if (isOwnDashboard) return null;
        if (!fragment || !fgTitle.toLowerCase().includes(fragment)) {
          return null;
        }
      }
      return {
        targetProc: pinnedTarget.process || fgProc || 'browser',
        targetTitle: pinnedTarget.title,
        rule: {
          id: 'rule-catalog-launch',
          name: 'Katalog Media (Direct Track)',
          category: pinnedTarget.category || 'anime',
        },
        source: 'catalog',
        annotated,
      };
    }
  }

  // 2. Check if the foreground window itself matches an immersion rule
  if (!isOwnDashboard && fgTitle.trim().toLowerCase() !== 'fushi lookup') {
    const fgRule = matchWindowRule(fgProc, fgTitle);
    if (fgRule) {
      lastFocusedImmersionKey = `${fgProc.toLowerCase()}::${fgRule.category}`;
      return {
        targetProc: fgProc,
        targetTitle: fgTitle,
        rule: fgRule,
        source: 'foreground',
        annotated,
      };
    }
  }

  // 3. Background window detection (strictly ignore minimized windows; non-passive study/reading apps only continue if viewing dashboard)
  if (config.trackBackgroundWindows !== false) {
    const viewingDashboard = isTrackerDashboardWindow(fgTitle);
    const nonMinimized = annotated.filter(
      (w) =>
        w._rule !== null &&
        !w.isMinimized &&
        w.title.trim().toLowerCase() !== 'fushi lookup'
    );

    // If user is simply checking the ImmersionTrack dashboard, preserve their most recently focused active app
    if (viewingDashboard && lastFocusedImmersionKey) {
      const recentMatch = nonMinimized.find(
        (w) =>
          `${w.process.toLowerCase()}::${w._rule.category}` ===
          lastFocusedImmersionKey
      );
      if (recentMatch) {
        return {
          targetProc: recentMatch.process,
          targetTitle: recentMatch.title,
          rule: recentMatch._rule,
          source: 'background',
          annotated,
        };
      }
    }

    // Outside the dashboard, only allow genuine passive media (anime/video/movie/audio) in background
    // Never ghost-track Anki, SRS, novel/manga readers, or VN windows while user works in unrelated apps
    const passiveBackground = nonMinimized.filter((w) =>
      PASSIVE_MEDIA_CATEGORIES.has(w._rule.category)
    );
    if (passiveBackground.length > 0) {
      let chosen = null;
      if (lastFocusedImmersionKey) {
        chosen = passiveBackground.find(
          (w) =>
            `${w.process.toLowerCase()}::${w._rule.category}` ===
            lastFocusedImmersionKey
        );
      }
      if (!chosen) {
        chosen = passiveBackground.find((w) =>
          /^(mpv|vlc|potplayer|potplayer64|potplayermini64|mpc-hc|mpc-hc64|mpc-be|mpc-be64|spotify|foobar2000|musicbee)$/i.test(
            w.process
          )
        );
      }
      if (!chosen) {
        chosen = passiveBackground[0];
      }

      return {
        targetProc: chosen.process,
        targetTitle: chosen.title,
        rule: chosen._rule,
        source: 'background',
        annotated,
      };
    }
  }

  return {
    targetProc: fgProc,
    targetTitle: fgTitle,
    rule: null,
    source: 'none',
    annotated,
  };
}


// ==== Verifikasi pemutar media (lebih pintar dari judul jendela) ====
let mpvStatus = { available: false, playing: false, title: '' };
const recentWindows = [];
function rememberWindow(proc, title, matched) {
  recentWindows.push({
    at: new Date().toISOString(),
    proc: String(proc || ''),
    title: String(title || '').slice(0, 160),
    matched,
  });
  if (recentWindows.length > 25) recentWindows.shift();
}

let ankiStatus = { available: false, active: false };
let ankiLive = {
  day: new Date().toDateString(),
  reviewsToday: 0,
  activeSeconds: 0,
  lastAnswerAt: null,
  lastCardId: null,
  updatedAt: null,
};
const browserTabs = new Map(); // tabKey -> latest extension payload
let browserMediaState = {
  playing: false,
  active: false,
  mode: 'idle',
  title: '',
  url: '',
  thumbnailUrl: '',
  site: '',
  browser: '',
  category: '',
  chars: 0,
  words: 0,
  pages: 0,
  ts: 0,
};

function pickFreshBrowserTab(fgTitle = '') {
  const now = Date.now();
  const freshTabs = [];
  for (const [k, item] of browserTabs.entries()) {
    if (!item || now - (item.ts || 0) > 45000) {
      browserTabs.delete(k);
    } else {
      freshTabs.push(item);
    }
  }
  if (freshTabs.length === 0) return null;
  const fgLower = String(fgTitle || '').toLowerCase();
  freshTabs.sort((a, b) => {
    if (Boolean(a.playing) !== Boolean(b.playing)) return a.playing ? -1 : 1;
    const aFrag = String(a.title || '').toLowerCase().slice(0, 12);
    const bFrag = String(b.title || '').toLowerCase().slice(0, 12);
    const aMatch = Boolean(aFrag && fgLower.includes(aFrag));
    const bMatch = Boolean(bFrag && fgLower.includes(bFrag));
    if (aMatch !== bMatch) return aMatch ? -1 : 1;
    if (Boolean(a.active) !== Boolean(b.active)) return a.active ? -1 : 1;
    return (b.ts || 0) - (a.ts || 0);
  });
  return freshTabs[0];
}

function queryMpv(command) {
  return new Promise((resolve) => {
    const pipe = process.env.MPV_IPC_PATH || '\\\\.\\pipe\\mpv-philia';
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(value);
    };
    let socket;
    try {
      socket = net.connect(pipe);
    } catch {
      resolve(null);
      return;
    }
    let buffer = '';
    socket.setTimeout(1200, () => done(null));
    socket.on('connect', () => {
      socket.write(JSON.stringify({ command }) + '\n');
    });
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const line = buffer.split('\n')[0];
      if (!line) return;
      try {
        const parsed = JSON.parse(line);
        done(parsed.error === 'success' ? parsed.data : null);
      } catch {
        // wait for more data
      }
    });
    socket.on('error', () => done(null));
  });
}

async function refreshMpvStatus() {
  const pause = await queryMpv(['get_property', 'pause']);
  if (pause === null) {
    mpvStatus = { available: false, playing: false, title: '' };
    return;
  }
  const title =
    (await queryMpv(['get_property', 'media-title'])) ||
    (await queryMpv(['get_property', 'path']));
  mpvStatus = {
    available: true,
    playing: pause === false,
    title: typeof title === 'string' ? title : '',
  };
}

function queryAnki(action) {
  return new Promise((resolve) => {
    const body = JSON.stringify({ action, version: 6 });
    const req = http.request(
      {
        host: '127.0.0.1',
        port: 8765,
        path: '/',
        method: 'POST',
        timeout: 1500,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            resolve(parsed.error ? null : parsed.result);
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
    req.write(body);
    req.end();
  });
}

async function refreshAnkiStatus() {
  const version = await queryAnki('version');
  if (version === null) {
    ankiStatus = { available: false, active: false };
    return;
  }
  const card = await queryAnki('guiCurrentCard');
  ankiStatus = { available: true, active: Boolean(card) };

  const today = new Date().toDateString();
  if (ankiLive.day !== today) {
    ankiLive = {
      day: today,
      reviewsToday: 0,
      activeSeconds: 0,
      lastAnswerAt: null,
      lastCardId: null,
      updatedAt: null,
    };
  }

  // Hitungan review langsung dari AnkiConnect (real-time per jawaban).
  const reviewed = await queryAnki('getNumCardsReviewedToday');
  if (typeof reviewed === 'number' && Number.isFinite(reviewed)) {
    ankiLive.reviewsToday = Math.max(ankiLive.reviewsToday, reviewed);
  }

  const cardId = card && card.cardId != null ? String(card.cardId) : null;
  if (cardId && cardId !== ankiLive.lastCardId) {
    // Kartu baru tampil = jawaban sebelumnya sudah tercatat.
    if (ankiLive.lastCardId) {
      ankiLive.lastAnswerAt = new Date().toISOString();
    }
    if (typeof reviewed === 'number' && reviewed > 0) {
      ankiLive.reviewsToday = Math.max(ankiLive.reviewsToday, reviewed);
    }
    ankiLive.lastCardId = cardId;
  }
  if (card) {
    ankiLive.activeSeconds += 5;
  }
  ankiLive.updatedAt = new Date().toISOString();
}

setInterval(() => {
  void refreshMpvStatus();
}, 5000);
setInterval(() => {
  void refreshAnkiStatus();
}, 5000);
void refreshMpvStatus();
void refreshAnkiStatus();
const mpvIpcSetup = ensureMpvIpcConfig();
console.log('[Setup] mpv IPC:', JSON.stringify(mpvIpcSetup));

function handleWindowSample(sample) {
  const now = Date.now();
  const deltaSec = Math.min(
    5,
    Math.max(1, Math.round((now - lastSampleTime) / 1000))
  );
  lastSampleTime = now;

  const fgProc = String(sample.process || '');
  const fgTitle = String(sample.title || '');
  const idle = Number(sample.idleSeconds || 0);
  const rawOpen = Array.isArray(sample.openWindows) ? sample.openWindows : [];

  let { targetProc, targetTitle, rule, source, annotated } = trackingEnabled
    ? selectTargetWindow(fgProc, fgTitle, rawOpen)
    : {
        targetProc: fgProc,
        targetTitle: fgTitle,
        rule: null,
        source: 'none',
        annotated: rawOpen.map((w) => ({
          hwnd: Number(w.hwnd || 0),
          pid: Number(w.pid || 0),
          process: String(w.process || ''),
          title: String(w.title || ''),
          isForeground: Boolean(w.isForeground),
          matchedRule: null,
          matchedCategory: null,
        })),
      };

  rememberWindow(targetProc || fgProc, targetTitle || fgTitle, Boolean(rule));

  // Verifikasi nyata: MPV harus sedang playing, Anki harus punya kartu aktif.
  const procKey = String(targetProc || '').toLowerCase();
  if (procKey.includes('mpv') && mpvStatus.available) {
    if (!mpvStatus.playing) {
      rule = null;
      source = 'none';
    } else if (mpvStatus.title) {
      targetTitle = mpvStatus.title.replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]{2,5}$/i, '');
    }
  }
  if (procKey.includes('anki') && ankiStatus.available && !ankiStatus.active) {
    rule = null;
    source = 'none';
  }

  // Ekstensi browser Philia: verifikasi pintar untuk video & bacaan manga/novel.
  let extTab = null;
  if (isBrowserProcess(targetProc)) {
    const candidate = pickFreshBrowserTab(fgTitle);
    const fresh = candidate && Date.now() - candidate.ts < 35000;
    if (fresh) {
      extTab = candidate;
    }

    if (config.browserExtensionVerification !== false) {
      if (!fresh || !extTab) {
        rule = null;
        source = 'none';
      } else {
        const stateTitle = String(extTab.title || '').toLowerCase();
        const fgTitleLower = fgTitle.toLowerCase();
        const frag = stateTitle.slice(0, 12);
        const matches =
          Boolean(frag) &&
          (fgTitleLower.includes(frag) ||
            stateTitle.includes(fgTitleLower.slice(0, 12)));
        const isVideoCategory =
          ['anime', 'video', 'movie'].includes(rule?.category) &&
          extTab.mode !== 'reading';

        if (isVideoCategory) {
          if (!extTab.playing || (source !== 'background' && matches === false && frag)) {
            rule = null;
            source = 'none';
          }
        } else {
          // Manga / Light Novel / Study: hanya butuh tab aktif membaca atau manual
          if (!extTab.active && !extTab.playing) {
            rule = null;
            source = 'none';
          }
        }

        if (rule && extTab.title) {
          targetTitle = extTab.title;
        }
      }
    } else if (extTab && extTab.title) {
      targetTitle = extTab.title;
    }
  }

  openWindows = annotated.map(({ _rule, ...rest }) => ({
    ...rest,
    isTracked:
      Boolean(rule) &&
      rest.process === targetProc &&
      rest.title === targetTitle,
  }));

  lastWindow = {
    process: targetProc || fgProc,
    title: targetTitle || fgTitle,
    foregroundProcess: fgProc,
    foregroundTitle: fgTitle,
    idleSeconds: idle,
    matchedRule: rule ? rule.name : null,
    trackingSource: source,
    timestamp: new Date(now).toISOString(),
  };

  const idleLimit = Number(config.idleThresholdSeconds || 1800);
  // Strict idle limits for active study/reading vs passive media viewing
  let effectiveIdleLimit = idleLimit;
  const browserTarget = isBrowserProcess(targetProc || '');
  if (source === 'pinned' || source === 'catalog') {
    // Sesi dari katalog di browser = menonton aktif; kalau tidak ada input
    // sebentar saja, hentikan supaya tidak menghitung saat ditinggal.
    effectiveIdleLimit = browserTarget
      ? Math.min(idleLimit, 120)
      : Math.max(idleLimit, 5400);
  } else if (browserTarget) {
    // Browser hanya dianggap menonton kalau jendelanya fokus & user aktif.
    effectiveIdleLimit = Math.min(idleLimit, 180);
  } else if (rule?.category === 'study') {
    effectiveIdleLimit = Math.min(idleLimit, 180);
  } else if (
    rule?.category &&
    ['manga', 'light_novel', 'book', 'visual_novel'].includes(rule.category)
  ) {
    effectiveIdleLimit = Math.min(idleLimit, 300);
  }
  const isIdle = idle >= effectiveIdleLimit;

  // Lagi buka dashboard Philia: media pasif yang benar-benar baru terdeteksi
  // (mis. Spotify/MPV masih jalan) tetap dihitung, biar tidak "berhenti".
  if (
    !rule &&
    activeSession &&
    trackingEnabled &&
    !isIdle &&
    isTrackerDashboardWindow(fgTitle) &&
    PASSIVE_MEDIA_CATEGORIES.has(activeSession.category) &&
    Date.now() - Number(activeSession.lastRealMatchAt || 0) < 3 * 60 * 1000
  ) {
    rule = {
      id: activeSession.ruleId,
      name: activeSession.ruleName,
      category: activeSession.category,
    };
    targetProc = activeSession.process;
    targetTitle = activeSession.title;
    source = 'background';
  }

  if (!trackingEnabled || isIdle || !rule) {
    // If user is simply checking the ImmersionTrack dashboard tab, don't kill the active session!
    if (
      activeSession &&
      trackingEnabled &&
      !isIdle &&
      isTrackerDashboardWindow(fgTitle)
    ) {
      return;
    }

    if (activeSession) {
      awaySeconds += deltaSec;
      // Kalau aplikasi/jendela yang direkam sudah ditutup, hentikan cepat.
      const procStillOpen = rawOpen.some(
        (w) =>
          String(w.process || '').toLowerCase() ===
          String(activeSession.process || '').toLowerCase()
      );
      const commitAfterSeconds = procStillOpen
        ? Math.max(Number(config.inactivityCommitSeconds || 180), 900)
        : 15;
      if (awaySeconds >= commitAfterSeconds) {
        commitActiveSession(false);
        pinnedTarget = null;
      }
    }
    return;
  }

  awaySeconds = 0;

  if (activeSession) {
    if (!isTrackerDashboardWindow(fgTitle)) {
      activeSession.lastRealMatchAt = now;
    } else if (source !== 'background') {
      activeSession.lastRealMatchAt = now;
    }
  }

  const graceMs =
    Math.max(120, Number(config.inactivityCommitSeconds || 180)) * 1000;

  // Sesi yang sempat di-pause (pindah tab/aplikasi sebentar) baru ditutup
  // setelah melewati masa tenggang, supaya timer tidak mulai dari 0.
  if (activeSession?.pausedAt && now - activeSession.pausedAt > graceMs) {
    commitActiveSession(false);
  }

  // Apply catalog hint title if it matches the active category and hasn't expired
  let displayTitle = cleanDisplayTitle(targetTitle, targetProc, rule.name);
  if (
    catalogHint &&
    catalogHint.expiresAt > now &&
    (catalogHint.category === rule.category || source === 'catalog')
  ) {
    displayTitle = catalogHint.title;
  }

  const effectiveRuleCategory = resolveMediaCategory(
    rule.category,
    targetTitle,
    extTab
  );

  // Continue existing session if same category & same process/rule (prevents session loss on sub-window/chapter changes)
  if (
    activeSession &&
    activeSession.category === effectiveRuleCategory &&
    (activeSession.title === displayTitle ||
      activeSession.process.toLowerCase() === targetProc.toLowerCase() ||
      activeSession.ruleId === rule.id)
  ) {
    activeSession.activeSeconds += deltaSec;
    activeSession.uncommittedSeconds =
      (activeSession.uncommittedSeconds ?? 0) + deltaSec;
    activeSession.lastSeenAt = new Date(now).toISOString();
    delete activeSession.pausedAt;
    activeSession.trackingSource = source;
    if (extTab) {
      activeSession.charactersRead = Math.max(
        activeSession.charactersRead || 0,
        Number(extTab.chars || 0)
      );
      activeSession.wordsRead = Math.max(
        activeSession.wordsRead || 0,
        Number(extTab.words || 0)
      );
      activeSession.pagesRead = Math.max(
        activeSession.pagesRead || 0,
        Number(extTab.pages || 0)
      );
      if (extTab.site) activeSession.site = extTab.site;
      if (extTab.browser) activeSession.browser = extTab.browser;
      if (extTab.url) activeSession.url = extTab.url;
      if (extTab.thumbnailUrl) activeSession.thumbnailUrl = extTab.thumbnailUrl;
    }
    if (!isGenericTitle(displayTitle) && isGenericTitle(activeSession.title)) {
      activeSession.title = displayTitle;
    } else if (
      !isGenericTitle(displayTitle) &&
      activeSession.process.toLowerCase() !== 'anki'
    ) {
      activeSession.title = displayTitle;
    }

    // Checkpoint tiap 60 detik (log disimpan per menit).
    if (activeSession.uncommittedSeconds >= 60) {
      const minsToCheckpoint = Math.floor(
        activeSession.uncommittedSeconds / 60
      );
      if (minsToCheckpoint < 1) return;
      activeSession.uncommittedSeconds =
        activeSession.uncommittedSeconds % 60;
      activeSession.checkpointedMinutes =
        (activeSession.checkpointedMinutes ?? 0) + minsToCheckpoint;
      enqueuePendingMinutes(activeSession, minsToCheckpoint);
    }
    return;
  }

  if (activeSession) {
    const lastSeenMs =
      Date.parse(activeSession.lastSeenAt || activeSession.startedAt) || now;
    if (now - lastSeenMs <= graceMs) {
      // Masih dalam masa tenggang: tahan sesi lama (timer tidak reset),
      // jangan mulai sesi baru dulu.
      activeSession.pausedAt = now;
      return;
    }
    commitActiveSession(false);
  }

  if (isGenericTitle(displayTitle)) {
    return;
  }

  const freshSession = {
    title: displayTitle,
    episode: extractEpisodeNumber(displayTitle),
    chapter: extractChapterNumber(displayTitle),
    category: effectiveRuleCategory,
    process: targetProc,
    browser: extTab?.browser || undefined,
    site: extTab?.site || undefined,
    url: extTab?.url || undefined,
    thumbnailUrl: extTab?.thumbnailUrl || undefined,
    charactersRead: extTab ? Number(extTab.chars || 0) : 0,
    wordsRead: extTab ? Number(extTab.words || 0) : 0,
    pagesRead: extTab ? Number(extTab.pages || 0) : 0,
    ruleId: rule.id,
    ruleName: rule.name,
    trackingSource: source,
    startedAt: new Date(now).toISOString(),
    lastSeenAt: new Date(now).toISOString(),
    activeSeconds: deltaSec,
    uncommittedSeconds: deltaSec,
    checkpointedMinutes: 0,
    lastRealMatchAt: now,
  };
  const carry = resumeCarryFor(freshSession);
  if (carry) {
    freshSession.startedAt = new Date(now - carry.activeMs).toISOString();
  }
  activeSession = freshSession;
  if (carry) {
    console.log(
      `[Resume] ${freshSession.category} | ${freshSession.title} (lanjut ${Math.round(carry.activeMs / 60000)}m)`
    );
  }
}

function startWindowsWatcher() {
  if (process.platform !== 'win32') {
    console.warn('Watcher Win32 hanya berjalan di Windows.');
    return null;
  }

  const psScript = `
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$code = @"
using System;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class WinInfo {
  public long hwnd;
  public uint pid;
  public string process;
  public string title;
  public bool isForeground;
  public bool isMinimized;
}

public class SnapInfo {
  public string process;
  public string title;
  public uint idleSeconds;
  public List<WinInfo> openWindows;
}

public static class Win32Tracker {
  [DllImport("user32.dll")]
  private static extern IntPtr OpenInputDesktop(uint dwFlags, bool fInherit, uint dwDesiredAccess);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern IntPtr OpenDesktop(string lpszDesktop, uint dwFlags, bool fInherit, uint dwDesiredAccess);

  [DllImport("user32.dll")]
  private static extern bool SetThreadDesktop(IntPtr hDesktop);

  [DllImport("user32.dll")]
  private static extern bool CloseDesktop(IntPtr hDesktop);

  [DllImport("user32.dll")]
  private static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);

  [DllImport("user32.dll")]
  private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

  [DllImport("user32.dll")]
  private static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool IsIconic(IntPtr hWnd);

  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern bool EnumDesktopWindows(IntPtr hDesktop, EnumWindowsProc lpfn, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential)]
  private struct LASTINPUTINFO {
    public uint cbSize;
    public uint dwTime;
  }

  [DllImport("user32.dll")]
  private static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);

  private static string SafeGetProcessName(uint pid) {
    if (pid == 0) return "";
    try {
      return Process.GetProcessById((int)pid).ProcessName;
    } catch {
      return "";
    }
  }

  public static SnapInfo GetSnapshot() {
    SnapInfo snapshot = null;
    Thread worker = new Thread(() => {
      IntPtr desk = OpenInputDesktop(0, false, 0x01FF);
      if (desk == IntPtr.Zero) {
        desk = OpenDesktop("Default", 0, false, 0x01FF);
      }
      if (desk != IntPtr.Zero) {
        SetThreadDesktop(desk);
      }

      IntPtr fg = GetForegroundWindow();
      StringBuilder fgSb = new StringBuilder(512);
      if (fg != IntPtr.Zero) {
        GetWindowText(fg, fgSb, fgSb.Capacity);
      }

      uint fgPid = 0;
      if (fg != IntPtr.Zero) {
        GetWindowThreadProcessId(fg, out fgPid);
      }
      string fgProc = SafeGetProcessName(fgPid);
      string fgTitle = fgSb.ToString().Trim();

      var openList = new List<WinInfo>();
      EnumDesktopWindows(desk, (hWnd, lParam) => {
        if (!IsWindowVisible(hWnd)) return true;
        StringBuilder sb = new StringBuilder(512);
        int len = GetWindowText(hWnd, sb, sb.Capacity);
        if (len <= 0) return true;
        string wTitle = sb.ToString().Trim();
        if (string.IsNullOrEmpty(wTitle)) return true;
        if (
          wTitle == "Program Manager" ||
          wTitle == "Windows Input Experience" ||
          wTitle == "Default IME" ||
          wTitle == "MSCTFIME UI" ||
          wTitle == "NVIDIA GeForce Overlay" ||
          wTitle == "Fushi Floating Ball" ||
          wTitle == "Nahimic" ||
          wTitle.StartsWith("data:text/html")
        ) {
          return true;
        }

        uint wPid = 0;
        GetWindowThreadProcessId(hWnd, out wPid);
        string wProc = SafeGetProcessName(wPid);
        if (string.IsNullOrEmpty(wProc)) return true;

        var info = new WinInfo();
        info.hwnd = hWnd.ToInt64();
        info.pid = wPid;
        info.process = wProc;
        info.title = wTitle;
        info.isForeground = (hWnd == fg);
        info.isMinimized = IsIconic(hWnd);
        openList.Add(info);
        return true;
      }, IntPtr.Zero);

      if (fg == IntPtr.Zero && openList.Count > 0) {
        fgProc = openList[0].process;
        fgTitle = openList[0].title;
      }

      LASTINPUTINFO lii = new LASTINPUTINFO();
      lii.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
      uint idleSec = 0;
      if (GetLastInputInfo(ref lii)) {
        uint elapsedMs = unchecked((uint)Environment.TickCount - lii.dwTime);
        idleSec = elapsedMs / 1000;
      }

      if (desk != IntPtr.Zero) {
        CloseDesktop(desk);
      }

      var s = new SnapInfo();
      s.process = fgProc;
      s.title = fgTitle;
      s.idleSeconds = idleSec;
      s.openWindows = openList;
      snapshot = s;
    });
    worker.Start();
    worker.Join(1500);
    return snapshot;
  }
}
"@
Add-Type -TypeDefinition $code -Language CSharp
while ($true) {
  try {
    $snap = [Win32Tracker]::GetSnapshot()
    if ($null -ne $snap) {
      [Console]::WriteLine(($snap | ConvertTo-Json -Compress -Depth 4))
    }
  } catch {}
  Start-Sleep -Seconds 2
}
`;

  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
  const child = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-EncodedCommand',
      encoded,
    ],
    { windowsHide: true }
  );

  let buffer = '';
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      try {
        handleWindowSample(JSON.parse(trimmed));
      } catch {
        // ignore partial line
      }
    }
  });

  child.stderr.on('data', (err) => {
    const msg = err.toString('utf8').trim();
    if (!msg || msg.startsWith('#< CLIXML') || msg.startsWith('<Objs ')) return;
    console.error('[Watcher Error]', msg);
  });

  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[Watcher Exited] code=${code}, restarting in 3s...`);
      setTimeout(() => {
        watcher = startWindowsWatcher();
      }, 3000);
    }
  });

  return child;
}

const ALLOWED_ORIGINS = new Set([
  'https://philiatracker.my.id',
  'https://www.philiatracker.my.id',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5180',
  'http://127.0.0.1:5180',
  'http://localhost:4173',
  'null', // aplikasi desktop (file://)
]);

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // curl / aplikasi native tanpa Origin
  return ALLOWED_ORIGINS.has(String(origin));
}

function getCorsHeaders(req) {
  const origin = req?.headers?.origin || '*';
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Access-Control-Allow-Origin': origin,    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      req?.headers?.['access-control-request-headers'] ||
      'Content-Type, X-Anki-Url',
    'Access-Control-Allow-Private-Network': 'true',
  };
}

function sendJson(req, res, statusCode, data) {
  res.writeHead(statusCode, getCorsHeaders(req));
  res.end(JSON.stringify(data));
}

function readRequestBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString('utf8');
      if (body.length > 1024 * 1024) {
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', () => resolve(''));
  });
}

function resolveAnkiUrl(headerVal) {
  const fallback = 'http://127.0.0.1:8765';
  if (!headerVal) return fallback;
  try {
    const parsed = new URL(String(headerVal));
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return parsed.toString();
    }
  } catch {
    // fallback
  }
  return fallback;
}

function proxyToAnki(req, targetUrl, bodyStr, res) {
  const parsed = new URL(targetUrl);
  let finished = false;

  const reply = (statusCode, data) => {
    if (finished || res.writableEnded) return;
    finished = true;
    sendJson(req, res, statusCode, data);
  };

  const proxyReq = http.request(
    {
      hostname: parsed.hostname,
      port: Number(parsed.port || 8765),
      path: parsed.pathname || '/',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr, 'utf8'),
      },
      timeout: 12000,
    },
    (proxyRes) => {
      let data = '';
      proxyRes.on('data', (chunk) => {
        data += chunk.toString('utf8');
      });
      proxyRes.on('end', () => {
        if (finished || res.writableEnded) return;
        finished = true;
        res.writeHead(proxyRes.statusCode || 200, getCorsHeaders(req));
        res.end(data);
      });
      proxyRes.on('error', () => {
        reply(502, {
          result: null,
          error: 'Anki / AnkiConnect tidak merespons di port tersebut',
        });
      });
    }
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy();
    reply(504, {
      result: null,
      error: 'Koneksi ke AnkiConnect timeout',
    });
  });

  proxyReq.on('error', () => {
    reply(502, {
      result: null,
      error: 'Anki / AnkiConnect tidak merespons di port tersebut',
    });
  });

  proxyReq.write(bodyStr);
  proxyReq.end();
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('[Request Error]', err);
    try {
      if (!res.writableEnded) {
        sendJson(req, res, 500, { ok: false, error: 'Internal error' });
      }
    } catch {
      // abaikan
    }
  });
});

async function handleRequest(req, res) {
  if (!isAllowedOrigin(req)) {
    sendJson(req, res, 403, { ok: false, error: 'Origin tidak diizinkan' });
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, getCorsHeaders(req));
    res.end();
    return;
  }

  const reqPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && reqPath === '/health') {
    reclaimExpiredClaims();
    sendJson(req, res, 200, {
      ok: true,
      version: '2.3.7',
      deviceName: DEVICE_NAME,
      platform: process.platform,
      trackingEnabled,
      uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
      pendingCount: pendingSessions.length,
    });
    return;
  }

  if (req.method === 'GET' && reqPath === '/debug-windows') {
    sendJson(req, res, 200, {
      ok: true,
      active: activeSession
        ? {
            title: activeSession.title,
            category: activeSession.category,
            episode: activeSession.episode ?? null,
            chapter: activeSession.chapter ?? null,
            seconds: activeSession.activeSeconds,
          }
        : null,
      windows: recentWindows,
    });
    return;
  }

  if (req.method === 'GET' && reqPath === '/anki-live') {
    sendJson(req, res, 200, {
      ok: true,
      available: ankiStatus.available,
      active: ankiStatus.active,
      reviewsToday: ankiLive.reviewsToday,
      activeMinutes: Math.round(ankiLive.activeSeconds / 60),
      lastAnswerAt: ankiLive.lastAnswerAt,
      serverTime: new Date().toISOString(),
      updatedAt: ankiLive.updatedAt,
    });
    return;
  }

  if (req.method === 'POST' && reqPath === '/cloud-config') {
    const raw = await readRequestBody(req);
    let parsed = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = {};
    }
    if (parsed && parsed.url && parsed.token) {
      cloudConfig = {
        url: String(parsed.url),
        anonKey: String(parsed.anonKey || ''),
        token: String(parsed.token),
      };
      writeJsonSafe(CLOUD_FILE, cloudConfig);
      // Kirim antrean lokal yang belum terkirim.
      if (pendingSessions.length > 0) {
        const queued = pendingSessions.map((item) => ({
          ...item,
          source_key: `${item.logged_date}|${item.category}|${item.title}`,
        }));
        void pushSessionsToCloud(queued).then((ok) => {
          if (!ok) return;
          pendingSessions = [];
          writeJsonSafe(PENDING_FILE, pendingSessions);
          console.log('[Cloud] flushed local pending');
        });
      }
      sendJson(req, res, 200, { ok: true, cloudConfigured: true });
    } else {
      cloudConfig = null;
      writeJsonSafe(CLOUD_FILE, null);
      sendJson(req, res, 200, { ok: true, cloudConfigured: false });
    }
    return;
  }

  if (req.method === 'GET' && reqPath === '/status') {
    reclaimExpiredClaims();
    sendJson(req, res, 200, {
      ok: true,
      version: '2.3.7',
      deviceName: DEVICE_NAME,
      trackingEnabled,
      uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
      config,
      lastWindow,
      openWindows,
      pinnedTarget,
      activeSession,
      pendingCount: pendingSessions.length,
      pending: pendingSessions,
      cloudConfigured: cloudEnabled(),
      extensionConnected:
        browserTabs.size > 0 ||
        (Boolean(browserMediaState.ts) &&
          Date.now() - browserMediaState.ts < 35000),
      browserActiveTab: browserMediaState,
      browserMedia: browserMediaState,
    });
    return;
  }

  if (req.method === 'POST' && reqPath === '/toggle') {
    const raw = await readRequestBody(req);
    let parsed = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = {};
    }
    trackingEnabled =
      typeof parsed.enabled === 'boolean' ? parsed.enabled : !trackingEnabled;
    if (!trackingEnabled && activeSession) {
      commitActiveSession(false);
    }
    sendJson(req, res, 200, { ok: true, trackingEnabled });
    return;
  }

  if (req.method === 'POST' && reqPath === '/pin-window') {
    const raw = await readRequestBody(req);
    try {
      const parsed = JSON.parse(raw || '{}');
      if (parsed.clear) {
        pinnedTarget = null;
        catalogHint = null;
        sendJson(req, res, 200, { ok: true, pinnedTarget: null });
        return;
      }

      const proc = String(parsed.process || '').trim();
      const rawTitle = String(parsed.title || proc || 'Sesi Immersion').trim();
      const cat = String(parsed.category || 'study').trim();
      const display = cleanDisplayTitle(rawTitle, proc, rawTitle);

      pinnedTarget = {
        hwnd: Number(parsed.hwnd || 0) || undefined,
        process: proc,
        title: rawTitle,
        customTitle: parsed.customTitle ? String(parsed.customTitle).trim() : display,
        category: cat,
        ruleName: `Pinned: ${proc || display}`,
        fromCatalog: Boolean(parsed.fromCatalog),
      };

      // Switch or start active session immediately so user sees instant recording
      if (
        activeSession &&
        (activeSession.category !== cat || activeSession.title !== display)
      ) {
        commitActiveSession(false);
      }

      trackingEnabled = true;
      if (!activeSession) {
        const nowIso = new Date().toISOString();
        activeSession = {
          title: pinnedTarget.customTitle || display,
          category: cat,
          process: proc || 'Windows',
          ruleId: 'rule-pinned-manual',
          ruleName: pinnedTarget.ruleName,
          trackingSource: parsed.fromCatalog ? 'catalog' : 'pinned',
          startedAt: nowIso,
          lastSeenAt: nowIso,
          activeSeconds: 1,
          uncommittedSeconds: 1,
          checkpointedMinutes: 0,
        };
        const manualCarry = resumeCarryFor(activeSession);
        if (manualCarry) {
          activeSession.startedAt = new Date(
            Date.now() - manualCarry.activeMs
          ).toISOString();
        }
      }

      sendJson(req, res, 200, {
        ok: true,
        pinnedTarget,
        activeSession,
      });
    } catch {
      sendJson(req, res, 400, { ok: false, error: 'Payload tidak valid' });
    }
    return;
  }

  if (req.method === 'POST' && reqPath === '/hint') {
    const raw = await readRequestBody(req);
    try {
      const parsed = JSON.parse(raw || '{}');
      const title = String(parsed.title || '').trim();
      const category = String(parsed.category || 'anime').trim();
      if (!title) {
        sendJson(req, res, 400, { ok: false, error: 'Judul diperlukan' });
        return;
      }

      catalogHint = {
        title,
        category,
        url: String(parsed.url || ''),
        expiresAt: Date.now() + 2 * 3600 * 1000,
      };

      pinnedTarget = {
        process: '',
        title,
        customTitle: title,
        category,
        ruleName: 'Katalog Media (Direct Track)',
        fromCatalog: true,
      };

      if (
        activeSession &&
        (activeSession.title !== title || activeSession.category !== category)
      ) {
        commitActiveSession(false);
      }

      trackingEnabled = true;
      if (!activeSession) {
        const nowIso = new Date().toISOString();
        activeSession = {
          title,
          category,
          process: 'Browser (Katalog)',
          ruleId: 'rule-catalog-launch',
          ruleName: 'Katalog Media (Direct Track)',
          trackingSource: 'catalog',
          startedAt: nowIso,
          lastSeenAt: nowIso,
          activeSeconds: 1,
          uncommittedSeconds: 1,
          checkpointedMinutes: 0,
        };
        const manualCarry = resumeCarryFor(activeSession);
        if (manualCarry) {
          activeSession.startedAt = new Date(
            Date.now() - manualCarry.activeMs
          ).toISOString();
        }
      }

      sendJson(req, res, 200, {
        ok: true,
        catalogHint,
        activeSession,
      });
    } catch {
      sendJson(req, res, 400, { ok: false, error: 'Payload tidak valid' });
    }
    return;
  }

  if (req.method === 'POST' && reqPath === '/flush') {
    const committed = commitActiveSession(true);
    pinnedTarget = null;
    catalogHint = null;
    sendJson(req, res, 200, {
      ok: true,
      committed,
      pending: pendingSessions,
    });
    return;
  }

  if (req.method === 'GET' && reqPath === '/pending') {
    reclaimExpiredClaims();
    sendJson(req, res, 200, { ok: true, pending: pendingSessions });
    return;
  }

  if (req.method === 'POST' && reqPath === '/claim') {
    reclaimExpiredClaims();
    if (pendingSessions.length === 0) {
      sendJson(req, res, 200, { ok: true, claimId: null, sessions: [] });
      return;
    }
    const sessions = pendingSessions.slice();
    pendingSessions = [];
    writeJsonSafe(PENDING_FILE, pendingSessions);
    const claimId = `claim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    inFlightClaims.set(claimId, {
      sessions,
      expiresAt: Date.now() + CLAIM_TTL_MS,
    });
    sendJson(req, res, 200, { ok: true, claimId, sessions });
    return;
  }

  if (req.method === 'POST' && reqPath === '/ack') {
    const raw = await readRequestBody(req);
    let ids = [];
    let claimId = null;
    try {
      const parsed = JSON.parse(raw || '{}');
      if (Array.isArray(parsed.ids)) ids = parsed.ids;
      if (typeof parsed.claimId === 'string' && parsed.claimId) {
        claimId = parsed.claimId;
      }
    } catch {
      ids = [];
    }
    const ackSet = new Set(ids);

    if (claimId && inFlightClaims.has(claimId)) {
      const claim = inFlightClaims.get(claimId);
      inFlightClaims.delete(claimId);
      const unacked = (claim?.sessions ?? []).filter((s) => !ackSet.has(s.id));
      if (unacked.length > 0) {
        const existingIds = new Set(pendingSessions.map((p) => p.id));
        for (const s of unacked) {
          if (!existingIds.has(s.id)) {
            pendingSessions.push(s);
          }
        }
      }
    }

    pendingSessions = pendingSessions.filter((s) => !ackSet.has(s.id));
    writeJsonSafe(PENDING_FILE, pendingSessions);
    sendJson(req, res, 200, { ok: true, remaining: pendingSessions.length });
    return;
  }

  if (req.method === 'POST' && reqPath === '/release') {
    const raw = await readRequestBody(req);
    let claimId = null;
    try {
      const parsed = JSON.parse(raw || '{}');
      if (typeof parsed.claimId === 'string') claimId = parsed.claimId;
    } catch {
      claimId = null;
    }
    let restored = 0;
    if (claimId && inFlightClaims.has(claimId)) {
      const claim = inFlightClaims.get(claimId);
      inFlightClaims.delete(claimId);
      const existingIds = new Set(pendingSessions.map((p) => p.id));
      for (const s of claim?.sessions ?? []) {
        if (!existingIds.has(s.id)) {
          pendingSessions.push(s);
          existingIds.add(s.id);
          restored++;
        }
      }
      writeJsonSafe(PENDING_FILE, pendingSessions);
    }
    sendJson(req, res, 200, { ok: true, restored });
    return;
  }

  if (req.method === 'GET' && reqPath === '/rules') {
    sendJson(req, res, 200, { ok: true, config });
    return;
  }

  if (req.method === 'POST' && reqPath === '/toggle-app') {
    const raw = await readRequestBody(req);
    try {
      const parsed = JSON.parse(raw || '{}');
      const proc = String(parsed.process || '').trim();
      const procLower = proc.toLowerCase();
      const title = String(parsed.title || '').trim();
      const category = String(parsed.category || 'study').trim();
      const enabled = Boolean(parsed.enabled);

      if (!proc) {
        sendJson(req, res, 400, { ok: false, error: 'Process diperlukan' });
        return;
      }

      const disabledSet = new Set(
        (config.disabledProcesses || []).map((p) => String(p).toLowerCase())
      );

      if (!enabled) {
        disabledSet.add(procLower);
        config.disabledProcesses = Array.from(disabledSet);

        // If pinnedTarget or activeSession was tracking this process, stop it
        if (
          pinnedTarget &&
          pinnedTarget.process &&
          pinnedTarget.process.toLowerCase() === procLower
        ) {
          pinnedTarget = null;
        }
        if (
          activeSession &&
          activeSession.process &&
          activeSession.process.toLowerCase() === procLower
        ) {
          commitActiveSession(false);
        }
      } else {
        disabledSet.delete(procLower);
        config.disabledProcesses = Array.from(disabledSet);

        // Ensure at least one rule matches this window/process
        const existingMatch = matchWindowRule(proc, title);
        if (!existingMatch) {
          // Check if there is a disabled rule that would match it
          let reEnabledAny = false;
          for (const rule of config.rules) {
            if (!rule.pattern) continue;
            try {
              const regex = new RegExp(rule.pattern, 'i');
              const target = rule.matchType === 'process' ? proc : title;
              if (regex.test(target || '')) {
                rule.enabled = true;
                reEnabledAny = true;
              }
            } catch {
              // ignore
            }
          }

          if (!reEnabledAny) {
            const isBrowser =
              /^(chrome|msedge|brave|firefox|opera|vivaldi)$/i.test(proc);
            const cleanT = cleanDisplayTitle(title, proc, proc);
            const pattern = isBrowser
              ? cleanT.slice(0, 28).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
              : `^${proc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
            config.rules.unshift({
              id: `rule-app-${procLower}-${Date.now()}`,
              name: isBrowser ? `Web: ${cleanT.slice(0, 30)}` : `Aplikasi: ${proc}`,
              enabled: true,
              matchType: isBrowser ? 'title' : 'process',
              pattern,
              category,
            });
          }
        }
      }

      writeJsonSafe(RULES_FILE, config);
      sendJson(req, res, 200, { ok: true, config });
    } catch {
      sendJson(req, res, 400, { ok: false, error: 'Payload tidak valid' });
    }
    return;
  }

  if (req.method === 'POST' && reqPath === '/bulk-rules') {
    const raw = await readRequestBody(req);
    try {
      const parsed = JSON.parse(raw || '{}');
      const enabled = Boolean(parsed.enabled);
      config.rules = config.rules.map((r) => ({ ...r, enabled }));
      if (!enabled) {
        pinnedTarget = null;
        catalogHint = null;
        if (activeSession) {
          commitActiveSession(false);
        }
      } else {
        config.disabledProcesses = [];
      }
      writeJsonSafe(RULES_FILE, config);
      sendJson(req, res, 200, { ok: true, config });
    } catch {
      sendJson(req, res, 400, { ok: false, error: 'Payload tidak valid' });
    }
    return;
  }

  if (req.method === 'POST' && reqPath === '/rules') {
    const raw = await readRequestBody(req);
    try {
      const incoming = JSON.parse(raw || '{}');
      config = {
        idleThresholdSeconds: Math.max(
          60,
          Number(incoming.idleThresholdSeconds ?? config.idleThresholdSeconds)
        ),
        minSessionMinutes: Math.max(
          1,
          Number(incoming.minSessionMinutes ?? config.minSessionMinutes)
        ),
        inactivityCommitSeconds: Math.max(
          15,
          Number(
            incoming.inactivityCommitSeconds ?? config.inactivityCommitSeconds
          )
        ),
        trackBackgroundWindows:
          typeof incoming.trackBackgroundWindows === 'boolean'
            ? incoming.trackBackgroundWindows
            : (config.trackBackgroundWindows ?? true),
        browserExtensionVerification:
          typeof incoming.browserExtensionVerification === 'boolean'
            ? incoming.browserExtensionVerification
            : (config.browserExtensionVerification ?? true),
        disabledProcesses: Array.isArray(incoming.disabledProcesses)
          ? incoming.disabledProcesses.map((p) => String(p).toLowerCase())
          : (config.disabledProcesses ?? []),
        rules: Array.isArray(incoming.rules) ? incoming.rules : config.rules,
      };
      writeJsonSafe(RULES_FILE, config);
      sendJson(req, res, 200, { ok: true, config });
    } catch {
      sendJson(req, res, 400, { ok: false, error: 'Format JSON tidak valid' });
    }
    return;
  }

  if (req.method === 'POST' && reqPath === '/media-state') {
    const raw = await readRequestBody(req);
    try {
      const payload = JSON.parse(raw || '{}');
      const tabKey = String(payload.tabId ?? payload.url ?? 'default').slice(0, 120);
      const entry = {
        tabId: payload.tabId ?? null,
        playing: Boolean(payload.playing),
        active: Boolean(payload.active ?? payload.playing),
        mode: String(payload.mode || (payload.playing ? 'video' : 'idle')),
        title: String(payload.title || '').slice(0, 300),
        url: String(payload.url || '').slice(0, 500),
        thumbnailUrl: String(payload.thumbnailUrl || '').slice(0, 580),
        site: String(payload.site || '').slice(0, 64),
        browser: String(payload.browser || '').slice(0, 32),
        category: String(payload.category || '').slice(0, 32),
        chars: Math.max(0, Math.round(Number(payload.chars || 0))),
        words: Math.max(0, Math.round(Number(payload.words || 0))),
        pages: Math.max(0, Math.round(Number(payload.pages || 0))),
        ts: Date.now(),
      };
      if (entry.playing || entry.active || entry.title) {
        browserTabs.set(tabKey, entry);
      } else {
        browserTabs.delete(tabKey);
      }
      browserMediaState =
        pickFreshBrowserTab() ?? {
          playing: false,
          active: false,
          mode: 'idle',
          title: '',
          url: '',
          thumbnailUrl: '',
          site: '',
          browser: '',
          category: '',
          chars: 0,
          words: 0,
          pages: 0,
          ts: Date.now(),
        };
    } catch {
      // ignore invalid payload
    }
    sendJson(req, res, 200, { ok: true, received: true });
    return;
  }

  if (req.method === 'POST' && reqPath === '/anki') {
    const raw = await readRequestBody(req);
    const targetUrl = resolveAnkiUrl(req.headers['x-anki-url']);
    proxyToAnki(req, targetUrl, raw || '{}', res);
    return;
  }

  // Proxy VOICEVOX (browser tidak boleh akses langsung karena CORS/LNA).
  if (req.method === 'POST' && reqPath === '/voicevox-tts') {
    const raw = await readRequestBody(req);
    try {
      const payload = JSON.parse(raw || '{}');
      const base = String(payload.baseUrl || 'http://127.0.0.1:50021').replace(
        /\/+$/,
        ''
      );
      if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(base)) {
        sendJson(req, res, 400, { ok: false, error: 'baseUrl tidak diizinkan' });
        return;
      }
      const text = String(payload.text || '').slice(0, 3000);
      if (!text.trim()) {
        sendJson(req, res, 400, { ok: false, error: 'Teks kosong' });
        return;
      }
      const speaker = Math.max(0, Math.round(Number(payload.speaker) || 0));
      const speedScale = Math.min(
        2,
        Math.max(0.5, Number(payload.speedScale) || 1)
      );

      const queryRes = await fetch(
        `${base}/audio_query?text=${encodeURIComponent(text)}&speaker=${speaker}`,
        { method: 'POST' }
      );
      if (!queryRes.ok) {
        sendJson(req, res, 502, {
          ok: false,
          error: `audio_query HTTP ${queryRes.status}`,
        });
        return;
      }
      const query = await queryRes.json();
      query.speedScale = speedScale;
      const synthRes = await fetch(`${base}/synthesis?speaker=${speaker}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(query),
      });
      if (!synthRes.ok) {
        sendJson(req, res, 502, {
          ok: false,
          error: `synthesis HTTP ${synthRes.status}`,
        });
        return;
      }
      const audio = Buffer.from(await synthRes.arrayBuffer());
      sendJson(req, res, 200, { ok: true, audioBase64: audio.toString('base64') });
    } catch (err) {
      sendJson(req, res, 502, {
        ok: false,
        error: String((err && err.message) || err),
      });
    }
    return;
  }

  if (req.method === 'GET' && reqPath === '/voicevox-speakers') {
    try {
      const parsedUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
      const base = (parsedUrl.searchParams.get('baseUrl') ||
        'http://127.0.0.1:50021').replace(/\/+$/, '');
      if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(base)) {
        sendJson(req, res, 400, { ok: false, error: 'baseUrl tidak diizinkan' });
        return;
      }
      const speakersRes = await fetch(`${base}/speakers`);
      if (!speakersRes.ok) {
        sendJson(req, res, 502, {
          ok: false,
          error: `speakers HTTP ${speakersRes.status}`,
        });
        return;
      }
      const speakers = await speakersRes.json();
      sendJson(req, res, 200, { ok: true, speakers });
    } catch (err) {
      sendJson(req, res, 502, {
        ok: false,
        error: String((err && err.message) || err),
      });
    }
    return;
  }

  // Cari video YouTube langsung tanpa cookies/API key (InnerTube search).
  if (req.method === 'GET' && reqPath === '/youtube-search') {
    try {
      const parsedUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
      const q = String(parsedUrl.searchParams.get('q') || '').trim().slice(0, 120);
      const langPref = String(parsedUrl.searchParams.get('lang') || 'ja')
        .trim()
        .toLowerCase();
      if (!q) {
        sendJson(req, res, 400, { ok: false, error: 'Kata kunci pencarian kosong.' });
        return;
      }
      const searchRes = await fetch('https://www.youtube.com/youtubei/v1/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20241120.00.00',
              hl: langPref === 'en' ? 'en' : 'ja',
              gl: langPref === 'en' ? 'US' : 'JP',
            },
          },
          query: q,
          params: 'EgIQAQ%3D%3D', // Filter: Video only
        }),
      });
      if (!searchRes.ok) {
        sendJson(req, res, 502, {
          ok: false,
          error: `Gagal mencari di YouTube (HTTP ${searchRes.status}).`,
        });
        return;
      }
      const json = await searchRes.json();
      const contents =
        json?.contents?.twoColumnSearchResultsRenderer?.primaryContents
          ?.sectionListRenderer?.contents || [];
      const items = [];
      for (const sec of contents) {
        for (const entry of sec?.itemSectionRenderer?.contents || []) {
          const v = entry?.videoRenderer;
          if (!v || !v.videoId || !/^[A-Za-z0-9_-]{11}$/.test(v.videoId)) {
            continue;
          }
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
            channel: String(
              v.ownerText?.runs?.map((r) => r.text).join('') || ''
            ),
            durationText: String(v.lengthText?.simpleText || ''),
            viewsText: String(
              v.shortViewCountText?.simpleText ||
                v.viewCountText?.simpleText ||
                ''
            ),
            thumbnailUrl: bestThumb,
          });
          if (items.length >= 16) break;
        }
        if (items.length >= 16) break;
      }
      sendJson(req, res, 200, { ok: true, query: q, items });
    } catch (err) {
      sendJson(req, res, 502, {
        ok: false,
        error: String((err && err.message) || err),
      });
    }
    return;
  }

  // Cek ketersediaan Groq API Key lokal tanpa pernah mengembalikan isi key
  if (req.method === 'GET' && reqPath === '/youtube-ai-status') {
    sendJson(req, res, 200, {
      ok: true,
      groqConfigured: Boolean(resolveLocalGroqApiKey()),
    });
    return;
  }

  // Fallback transkrip AI gratis via Groq Whisper (whisper-large-v3-turbo)
  // untuk video YouTube tanpa subtitle. Memerlukan yt-dlp lokal + Groq API Key.
  if (req.method === 'POST' && reqPath === '/youtube-ai-transcribe') {
    const raw = await readRequestBody(req);
    let tmpDir = '';
    try {
      const payload = JSON.parse(raw || '{}');
      const videoId = String(payload.videoId || '').trim();
      const langPref = String(payload.lang || 'ja')
        .trim()
        .slice(0, 2)
        .toLowerCase();
      const groqKey = String(
        payload.groqApiKey || resolveLocalGroqApiKey()
      ).trim();

      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        sendJson(req, res, 400, { ok: false, error: 'videoId tidak valid.' });
        return;
      }
      if (!groqKey) {
        sendJson(req, res, 400, {
          ok: false,
          error:
            'Groq API Key belum diisi. Ambil gratis di console.groq.com lalu masukkan di menu opsi (🎚).',
        });
        return;
      }

      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'philia-ai-sub-'));
      const outTemplate = path.join(tmpDir, 'audio.%(ext)s');
      const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;

      await new Promise((resolve, reject) => {
        const child = spawn(
          'yt-dlp',
          [
            '--no-playlist',
            '-f',
            'bestaudio[ext=m4a][filesize<24M]/bestaudio[ext=webm][filesize<24M]/worstaudio[ext=m4a]/worstaudio',
            '-o',
            outTemplate,
            ytUrl,
          ],
          { windowsHide: true }
        );
        let stderr = '';
        child.stderr.on('data', (d) => {
          stderr += String(d);
        });
        child.on('error', () => {
          reject(
            new Error(
              'yt-dlp belum terpasang atau tidak ada di PATH. Pasang dengan: winget install yt-dlp.yt-dlp'
            )
          );
        });
        child.on('close', (code) => {
          if (code === 0) resolve();
          else
            reject(
              new Error(
                `Gagal mengunduh audio YouTube (yt-dlp exit ${code}): ${stderr.slice(0, 220)}`
              )
            );
        });
      });

      const files = fs.readdirSync(tmpDir);
      if (files.length === 0) {
        throw new Error('File audio tidak ditemukan setelah unduhan.');
      }
      let audioPath = path.join(tmpDir, files[0]);
      let audioStat = fs.statSync(audioPath);

      const runFfmpeg = (args) =>
        new Promise((resolve, reject) => {
          const child = spawn('ffmpeg', args, { windowsHide: true });
          let stderr = '';
          child.stderr.on('data', (d) => {
            stderr += String(d);
          });
          child.on('error', () => {
            reject(
              new Error(
                'File audio >23 MB dan ffmpeg tidak ditemukan. Pasang dengan: winget install Gyan.FFmpeg'
              )
            );
          });
          child.on('close', (code) => {
            if (code === 0) resolve();
            else
              reject(
                new Error(
                  `ffmpeg gagal mengompres audio (exit ${code}): ${stderr.slice(-220)}`
                )
              );
          });
        });

      // Compress long videos (e.g. 60-min podcasts) to mono 16kHz 32kbps MP3 (~0.24 MB/min)
      // so they fit comfortably under Groq Whisper's 25 MB free-tier upload limit.
      const MAX_UPLOAD_BYTES = 23 * 1024 * 1024;
      if (audioStat.size > MAX_UPLOAD_BYTES) {
        const compressedPath = path.join(tmpDir, 'compressed.mp3');
        await runFfmpeg([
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
          compressedPath,
        ]);
        audioPath = compressedPath;
        audioStat = fs.statSync(audioPath);
      }

      // If still >23 MB (e.g. 2+ hour podcast), split into 20-minute chunks.
      let chunkPaths = [audioPath];
      if (audioStat.size > MAX_UPLOAD_BYTES) {
        const chunkPattern = path.join(tmpDir, 'chunk_%03d.mp3');
        await runFfmpeg([
          '-y',
          '-i',
          audioPath,
          '-f',
          'segment',
          '-segment_time',
          '1200',
          '-c',
          'copy',
          chunkPattern,
        ]);
        chunkPaths = fs
          .readdirSync(tmpDir)
          .filter((f) => /^chunk_\d+\.mp3$/.test(f))
          .sort()
          .map((f) => path.join(tmpDir, f));
        if (chunkPaths.length === 0) {
          throw new Error('Gagal memecah file audio panjang.');
        }
      }

      const cues = [];
      let offsetMs = 0;

      for (const chunkFile of chunkPaths) {
        const audioBuffer = fs.readFileSync(chunkFile);
        const ext = path.extname(chunkFile).toLowerCase();
        const mime =
          ext === '.webm'
            ? 'audio/webm'
            : ext === '.mp3'
              ? 'audio/mpeg'
              : ext === '.opus'
                ? 'audio/ogg'
                : 'audio/mp4';

        const form = new FormData();
        form.append(
          'file',
          new Blob([audioBuffer], { type: mime }),
          path.basename(chunkFile)
        );
        form.append('model', 'whisper-large-v3-turbo');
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
            headers: { Authorization: `Bearer ${groqKey}` },
            body: form,
          }
        );
        if (!groqRes.ok) {
          const errText = await groqRes.text();
          throw new Error(
            `Groq Whisper HTTP ${groqRes.status}: ${errText.slice(0, 220)}`
          );
        }
        const groqJson = await groqRes.json();
        const allWords = Array.isArray(groqJson.words) ? groqJson.words : [];
        const segments = Array.isArray(groqJson.segments)
          ? groqJson.segments
          : [];

        for (const seg of segments) {
          const segStartLocalMs = Math.max(
            0,
            Math.round(Number(seg.start || 0) * 1000)
          );
          const segEndLocalMs = Math.max(
            segStartLocalMs + 400,
            Math.round(Number(seg.end || 0) * 1000)
          );
          const text = String(seg.text || '').trim();
          if (!text) continue;
          const startMs = offsetMs + segStartLocalMs;
          const endMs = offsetMs + segEndLocalMs;
          const segWords = allWords
            .filter((w) => {
              const ws = Number(w.start || 0) * 1000;
              return ws >= segStartLocalMs - 150 && ws <= segEndLocalMs + 150;
            })
            .map((w) => {
              const wStart = Math.max(
                startMs,
                offsetMs + Math.round(Number(w.start || 0) * 1000)
              );
              const wEnd = Math.max(
                wStart + 80,
                offsetMs + Math.round(Number(w.end || 0) * 1000)
              );
              return {
                text: String(w.word || '').trim(),
                startMs: wStart,
                endMs: wEnd,
              };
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

        const chunkDurSec = Number(groqJson.duration || 0);
        if (chunkDurSec > 0) {
          offsetMs += Math.round(chunkDurSec * 1000);
        } else if (segments.length > 0) {
          offsetMs += Math.round(
            Number(segments[segments.length - 1].end || 0) * 1000
          );
        }
      }

      sendJson(req, res, 200, {
        ok: true,
        videoId,
        engine: 'groq-whisper',
        languageCode: langPref || 'ja',
        cues,
      });
    } catch (err) {
      sendJson(req, res, 502, {
        ok: false,
        error: String((err && err.message) || err),
      });
    } finally {
      if (tmpDir) {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    }
    return;
  }

  // Fetch transkrip/subtitle YouTube lewat InnerTube ANDROID client
  // (endpoint WEB watch-page sekarang memakai exp=xpe / PO token sehingga
  // timedtext mengembalikan body kosong 0 byte).
  if (req.method === 'GET' && reqPath === '/youtube-transcript') {
    const decodeXmlEntities = (s) =>
      String(s || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&#x([0-9a-fA-F]+);/g, (_, h) =>
          String.fromCodePoint(parseInt(h, 16))
        )
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

    const parseCaptionBody = (body) => {
      const cues = [];
      const trimmed = String(body || '').trim();
      if (!trimmed) return cues;

      // Sort & clamp overlapping cues (YouTube ASR captions overlap 2-4s!)
      const normalizeCues = (list) => {
        const sorted = list
          .filter((c) => c && c.text && c.text.trim())
          .sort((a, b) => a.startMs - b.startMs);
        const deduped = [];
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
              Math.max(400, nextStart - deduped[i].startMs)
            );
          }
        }
        return deduped;
      };

      // 1) JSON3 format (with real per-word tOffsetMs timestamps!)
      if (trimmed.startsWith('{')) {
        try {
          const json = JSON.parse(trimmed);
          for (const ev of json.events || []) {
            if (!Array.isArray(ev.segs)) continue;
            const baseStartMs = Math.max(0, Math.round(Number(ev.tStartMs || 0)));
            const baseDurMs = Math.max(
              500,
              Math.round(Number(ev.dDurationMs || 2500))
            );
            const rawParts = [];
            let fullText = '';
            for (const s of ev.segs) {
              const segText = String(s.utf8 || '').replace(/\n+/g, ' ');
              if (!segText) continue;
              const offsetMs = Math.max(0, Math.round(Number(s.tOffsetMs || 0)));
              const trimmedSeg = segText.trim();
              if (!trimmedSeg) {
                fullText += segText;
                continue;
              }
              const leadingWs = segText.length - segText.trimStart().length;
              const startChar = fullText.length + leadingWs;
              fullText += segText;
              rawParts.push({
                text: trimmedSeg,
                startChar,
                endChar: startChar + trimmedSeg.length,
                startMs: baseStartMs + offsetMs,
              });
            }
            const cleanedText = fullText.replace(/\s+/g, ' ').trim();
            if (!cleanedText) continue;
            const words =
              rawParts.length > 1
                ? rawParts.map((p, idx) => ({
                    text: p.text,
                    startMs: p.startMs,
                    endMs:
                      idx < rawParts.length - 1
                        ? Math.max(p.startMs + 80, rawParts[idx + 1].startMs)
                        : Math.max(p.startMs + 200, baseStartMs + baseDurMs),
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
          // continue to XML fallback
        }
      }

      // 2) Timedtext XML format="3" (<p t="ms" d="ms"><s t="offsetMs">word</s>...</p>)
      const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
      let pm;
      while ((pm = pRe.exec(trimmed)) !== null) {
        const attrs = pm[1];
        const tMatch = attrs.match(/\bt="(\d+)"/);
        if (!tMatch) continue;
        const dMatch = attrs.match(/\bd="(\d+)"/);
        const baseStartMs = Math.max(0, Number(tMatch[1]));
        const baseDurMs = Math.max(500, dMatch ? Number(dMatch[1]) : 2500);
        const inner = pm[2];

        const segs = [];
        const sRe = /<s\b([^>]*)>([\s\S]*?)<\/s>/g;
        let sm;
        while ((sm = sRe.exec(inner)) !== null) {
          const offsetMatch = sm[1].match(/\bt="(\d+)"/);
          const offsetMs = offsetMatch ? Number(offsetMatch[1]) : 0;
          const segText = decodeXmlEntities(sm[2]).replace(/\n+/g, ' ').trim();
          if (!segText) continue;
          segs.push({
            text: segText,
            startMs: baseStartMs + offsetMs,
          });
        }

        const rawInner = inner.replace(/<[^>]+>/g, '');
        const text = decodeXmlEntities(rawInner)
          .replace(/\n+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!text) continue;

        const words =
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

      // 3) Legacy Timedtext XML format="1" (<text start="sec" dur="sec">)
      const tRe =
        /<text\s+start="([^"]+)"(?:\s+dur="([^"]+)")?[^>]*>([\s\S]*?)<\/text>/g;
      let tm;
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
    };

    try {
      const parsedUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
      const rawVideo = String(
        parsedUrl.searchParams.get('videoId') ||
          parsedUrl.searchParams.get('url') ||
          ''
      ).trim();
      const langPref = String(parsedUrl.searchParams.get('lang') || 'ja')
        .trim()
        .toLowerCase();

      let videoId = '';
      if (/^[A-Za-z0-9_-]{11}$/.test(rawVideo)) {
        videoId = rawVideo;
      } else {
        const m = rawVideo.match(
          /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/i
        );
        if (m) videoId = m[1];
      }
      if (!videoId) {
        sendJson(req, res, 400, {
          ok: false,
          error: 'videoId atau URL YouTube tidak valid.',
        });
        return;
      }

      const webHeaders = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': `${langPref || 'ja'},en;q=0.8`,
      };
      const androidHeaders = {
        'Content-Type': 'application/json',
        'User-Agent':
          'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip',
      };

      // Ambil INNERTUBE_API_KEY dari halaman watch (plus metadata fallback)
      const watchRes = await fetch(
        `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=${encodeURIComponent(langPref || 'ja')}`,
        { headers: webHeaders }
      );
      if (!watchRes.ok) {
        sendJson(req, res, 502, {
          ok: false,
          error: `Gagal memuat halaman YouTube (HTTP ${watchRes.status}).`,
        });
        return;
      }
      const html = await watchRes.text();
      const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);

      let playerResponse = null;
      let captionHeaders = webHeaders;

      // Utamakan InnerTube ANDROID client (tanpa PO token / body tidak kosong)
      if (apiKeyMatch && apiKeyMatch[1]) {
        const innRes = await fetch(
          `https://www.youtube.com/youtubei/v1/player?key=${apiKeyMatch[1]}`,
          {
            method: 'POST',
            headers: androidHeaders,
            body: JSON.stringify({
              context: {
                client: {
                  clientName: 'ANDROID',
                  clientVersion: '20.10.38',
                  hl: langPref || 'ja',
                  gl: 'JP',
                },
              },
              videoId,
            }),
          }
        );
        if (innRes.ok) {
          const innJson = await innRes.json();
          const innTracks =
            innJson?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
          if (Array.isArray(innTracks) && innTracks.length > 0) {
            playerResponse = innJson;
            captionHeaders = { 'User-Agent': androidHeaders['User-Agent'] };
          }
        }
      }

      // Fallback: parse ytInitialPlayerResponse dari HTML watch-page
      if (!playerResponse) {
        const marker = 'ytInitialPlayerResponse = ';
        const idx = html.indexOf(marker);
        if (idx >= 0) {
          const jsonStart = html.indexOf('{', idx + marker.length);
          if (jsonStart >= 0) {
            let depth = 0;
            let inStr = false;
            let escaped = false;
            for (let i = jsonStart; i < html.length; i += 1) {
              const ch = html[i];
              if (inStr) {
                if (escaped) escaped = false;
                else if (ch === '\\') escaped = true;
                else if (ch === '"') inStr = false;
              } else if (ch === '"') {
                inStr = true;
              } else if (ch === '{') {
                depth += 1;
              } else if (ch === '}') {
                depth -= 1;
                if (depth === 0) {
                  playerResponse = JSON.parse(html.slice(jsonStart, i + 1));
                  break;
                }
              }
            }
          }
        }
      }

      if (!playerResponse) {
        sendJson(req, res, 404, {
          ok: false,
          error: 'Data video YouTube tidak ditemukan.',
        });
        return;
      }

      const videoDetails = playerResponse.videoDetails || {};
      const title = String(videoDetails.title || `YouTube ${videoId}`);
      const author = String(videoDetails.author || '');
      const durationSec = Math.max(0, Number(videoDetails.lengthSeconds || 0));
      const rawTracks =
        playerResponse.captions?.playerCaptionsTracklistRenderer
          ?.captionTracks || [];

      if (!Array.isArray(rawTracks) || rawTracks.length === 0) {
        sendJson(req, res, 404, {
          ok: false,
          error:
            'Video ini tidak memiliki subtitle/caption. Kamu bisa import file .srt/.vtt/.ass atau tempel transkrip manual.',
          title,
          author,
          durationSec,
        });
        return;
      }

      const pickTrack = (targetLang) => {
        const exactManual = rawTracks.find(
          (t) =>
            String(t.languageCode || '').toLowerCase() === targetLang &&
            t.kind !== 'asr'
        );
        if (exactManual) return exactManual;
        const prefixManual = rawTracks.find(
          (t) =>
            String(t.languageCode || '')
              .toLowerCase()
              .startsWith(targetLang) && t.kind !== 'asr'
        );
        if (prefixManual) return prefixManual;
        const exactAny = rawTracks.find((t) =>
          String(t.languageCode || '').toLowerCase().startsWith(targetLang)
        );
        if (exactAny) return exactAny;
        return null;
      };

      const chosen = pickTrack(langPref) || rawTracks[0];
      const baseUrl = String(chosen.baseUrl || '');

      // Coba raw timedtext terlebih dahulu (lebih reliabel di ANDROID),
      // lalu fallback json3 bila kosong.
      let cues = [];
      for (const tryUrl of [
        baseUrl,
        baseUrl.includes('fmt=')
          ? baseUrl.replace(/fmt=[^&]+/, 'fmt=json3')
          : `${baseUrl}&fmt=json3`,
      ]) {
        const capRes = await fetch(tryUrl, { headers: captionHeaders });
        if (!capRes.ok) continue;
        const body = await capRes.text();
        cues = parseCaptionBody(body);
        if (cues.length > 0) break;
      }

      if (cues.length === 0) {
        sendJson(req, res, 404, {
          ok: false,
          error:
            'Subtitle terdeteksi tetapi YouTube mengembalikan data kosong. Silakan import file .srt/.vtt/.ass manual.',
          title,
          author,
          durationSec,
        });
        return;
      }

      // Bonus: ambil subtitle Indonesia langsung dari track `id` atau `tlang=id`
      let idCues = [];
      try {
        const nativeIdTrack = pickTrack('id');
        const idUrl = nativeIdTrack
          ? String(nativeIdTrack.baseUrl || '')
          : `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}tlang=id`;
        if (idUrl && chosen.languageCode !== 'id') {
          const idRes = await fetch(idUrl, { headers: captionHeaders });
          if (idRes.ok) {
            idCues = parseCaptionBody(await idRes.text());
          }
        }
      } catch {
        // opsional, lanjut tanpa idCues jika gagal
      }

      // Gabungkan terjemahan Indonesia bila ada
      if (idCues.length > 0) {
        cues = cues.map((cue) => {
          const cueEnd = cue.startMs + cue.durationMs;
          const overlaps = idCues.filter((t) => {
            const tEnd = t.startMs + t.durationMs;
            return t.startMs < cueEnd && tEnd > cue.startMs;
          });
          if (overlaps.length > 0) {
            return {
              ...cue,
              translation: overlaps.map((o) => o.text).join(' '),
            };
          }
          return cue;
        });
      }

      const availableTracks = rawTracks.map((t) => ({
        languageCode: String(t.languageCode || ''),
        name: String(
          t.name?.simpleText ||
            t.name?.runs?.map((r) => r.text).join('') ||
            t.languageCode ||
            'Sub'
        ),
        isAuto: t.kind === 'asr',
      }));

      sendJson(req, res, 200, {
        ok: true,
        videoId,
        title,
        author,
        durationSec,
        languageCode: String(chosen.languageCode || ''),
        isAuto: chosen.kind === 'asr',
        hasIndonesianTranslation: idCues.length > 0,
        availableTracks,
        cues,
      });
    } catch (err) {
      sendJson(req, res, 502, {
        ok: false,
        error: String((err && err.message) || err),
      });
    }
    return;
  }

  sendJson(req, res, 404, { ok: false, error: 'Endpoint tidak ditemukan' });
}

let watcher = startWindowsWatcher();

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.log(
      `[ImmersionTrack] Companion Agent sudah berjalan di http://${HOST}:${PORT}`
    );
    process.exit(0);
  }
  console.error('[Server Error]', err);
});

server.listen(PORT, HOST, () => {
  console.log(`==============================================`);
  console.log(` ImmersionTrack Background Agent v2.1 aktif!`);
  console.log(` Device : ${DEVICE_NAME}`);
  console.log(` API    : http://${HOST}:${PORT}`);
  console.log(` Rules  : ${RULES_FILE}`);
  console.log(`==============================================`);
});

function shutdown() {
  reclaimExpiredClaims(true);
  commitActiveSession(false);
  if (watcher && !watcher.killed) {
    watcher.kill();
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Jangan biarkan satu request/error aneh mematikan agent.
process.on('uncaughtException', (err) => {
  console.error('[Uncaught]', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[UnhandledRejection]', err);
});
