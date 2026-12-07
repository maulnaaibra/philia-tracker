export interface ResolvedMediaLogo {
  src: string;
  fallbackSrc?: string;
  label: string;
  kind: 'tv' | 'app' | 'site';
  lightPlate: boolean;
}

const localAppIcon = (file: string): string =>
  `${import.meta.env.BASE_URL}app-icons/${file}`;

const localTvIcon = (file: string): string =>
  `${import.meta.env.BASE_URL}app-icons/tv/${file}`;

const googleFavicon = (domain: string): string =>
  `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;

const ddgFavicon = (domain: string): string =>
  `https://icons.duckduckgo.com/ip3/${domain}.ico`;

const TV_CHANNEL_RULES: Array<[RegExp, string, string]> = [
  [/nhk\s*world|nhkワールド/i, 'nhk-world.svg', 'NHK World-Japan'],
  [/nhk\s*(?:e\b|educational)|eテレ|e-tele/i, 'nhk-educational.png', 'NHK Educational TV'],
  [/\bnhk\b(?![^]*(?:ni\s*youkoso|にようこそ))(?:\s*general|\s*g\b|\s*総合|\s*news|\s*plus|プラス)?|jojg-?dtv|joak-?dtv/i, 'nhk-general.png', 'NHK'],
  [/shop\s*channel|shopch/i, 'shop-channel.png', 'Shop Channel'],
  [/nippon\s*tv|日テレ|日本テレビ|joax-?dtv/i, 'nippon-tv.png', 'Nippon TV'],
  [/cgntv/i, 'cgntv-japan.png', 'CGNTV Japan'],
  [/yts\s*yamagata|山形テレビ|joyi-?dtv|\byts\b/i, 'yts-yamagata.svg', 'YTS Yamagata TV'],
  [/tv-?u\s*yamagata|\btuy\b|テレビユー山形|jowi-?dtv/i, 'tv-u-yamagata.png', 'TV-U Yamagata'],
  [/sakuranbo|さくらんぼテレビ|jocy-?dtv/i, 'sakuranbo-tv.svg', 'Sakuranbo TV'],
  [/tv\s*tokyo|テレビ東京|テレ東|jotx-?dtv/i, 'tv-tokyo.png', 'TV Tokyo'],
  [/cartoon\s*network|カートゥーン/i, 'cartoon-network.png', 'Cartoon Network'],
  [/disney\s*channel|ディズニー・?チャンネル/i, 'disney-channel.svg', 'Disney Channel'],
  [/fuji\s*tv|フジテレビ|jocx-?dtv|bs\s*fuji/i, 'fuji-tv.png', 'Fuji TV'],
  [/tv\s*asahi|テレビ朝日|テレ朝|joex-?dtv|bs\s*asahi/i, 'tv-asahi.png', 'TV Asahi'],
  [/\btbs\b|bs-?tbs|tbs\s*(?:news|channel)/i, 'tbs-tv.png', 'TBS'],
  [/tokyo\s*mx|東京\s*mx/i, 'tokyo-mx.png', 'Tokyo MX'],
  [/\bbs\s*11\b|\bbs11\b/i, 'bs11.png', 'BS11'],
  [/\bqvc\b/i, 'qvc-japan.png', 'QVC Japan'],
  [/weather\s*news|ウェザーニュース/i, 'weathernews.png', 'Weathernews'],
  [/cnnj|\bcnn\b/i, 'cnnj.png', 'CNNj'],
  [/\bmtv\b/i, 'mtv-japan.png', 'MTV'],
  [/\bgstv\b/i, 'gstv.png', 'GSTV'],
  [/animax|アニマックス/i, 'animax.png', 'Animax'],
  [/\bat-?x\b/i, 'at-x.png', 'AT-X'],
  [/wowow/i, 'wowow.png', 'WOWOW'],
  [/kids\s*station|キッズステーション/i, 'kids-station.jpg', 'Kids Station'],
  [/abema|アベマ/i, 'abema.png', 'ABEMA'],
];

const LOCAL_APP_RULES: Array<[RegExp, string, string, boolean]> = [
  [/^\s*fushi(?:\s+(?:screen\s+ocr|ocr|reader|app))?\s*$|(?:\bfushi\.exe\b|process:\s*fushi)/i, 'fushi.png', 'Fushi', true],
  [/^\s*yatsu\b|yatsu\s*(?:reader|moe)|app\.yatsu/i, 'yatsu.png', 'Yatsu', true],
  [/google\s*gemini|\bgemini\b(?![^]*of\s+the\s+meteor)/i, 'gemini.svg', 'Google Gemini', false],
  [/snipping\s*tool|screen\s*sketch|スクリーンショット/i, 'snipping-tool.svg', 'Snipping Tool', false],
  [/クロック|alarm\s*&\s*clock|windows\s*clock|\bstopwatch\b|\bpomodoro\b|^\s*clock\s*$/i, 'clock.svg', 'Clock', false],
  [/spotify/i, 'spotify.svg', 'Spotify', false],
  [/youtube|youtu\.be/i, 'youtube.svg', 'YouTube', false],
  [/netflix/i, 'netflix.svg', 'Netflix', false],
  [/twitch/i, 'twitch.svg', 'Twitch', false],
  [/discord/i, 'discord.svg', 'Discord', false],
  [/\banki\b|ankiweb|ankiconnect|ankidroid/i, 'anki.png', 'Anki', true],
  [/\bmpv\b/i, 'mpv.svg', 'mpv', true],
  [/\bvlc\b|potplayer|mpc-hc|mpc-be/i, 'vlc.svg', 'VLC Media Player', false],
  [/\bsteam\b/i, 'steam.svg', 'Steam', true],
  [/firefox/i, 'firefox.svg', 'Firefox', false],
  [/\bbrave\b/i, 'brave.svg', 'Brave', false],
  [/chrome|chromium/i, 'chrome.svg', 'Chrome', false],
];

const SITE_FAVICON_RULES: Array<[RegExp, string, string]> = [
  [/chatgpt|openai/i, 'chatgpt.com', 'ChatGPT'],
  [/\bclaude\b|anthropic/i, 'claude.ai', 'Claude'],
  [/deepl/i, 'deepl.com', 'DeepL'],
  [/google\s*translate|translate\.google/i, 'translate.google.com', 'Google Translate'],
  [/wanikani/i, 'wanikani.com', 'WaniKani'],
  [/bunpro/i, 'bunpro.jp', 'Bunpro'],
  [/nihonez/i, 'nihonez.com', 'Nihonez'],
  [/ten-jlpt/i, 'ten-jlpt-site.vercel.app', 'Ten JLPT Practice'],
  [/dethitiengnhat/i, 'dethitiengnhat.com', 'Dethitiengnhat'],
  [/jlptopencatalogue|jlpt\s*open\s*catalogue/i, 'jlptopencatalogue.com', 'JLPT Open Catalogue'],
  [/jpdb/i, 'jpdb.io', 'JPDB'],
  [/migaku/i, 'migaku.com', 'Migaku'],
  [/\bjisho\b/i, 'jisho.org', 'Jisho'],
  [/renshuu/i, 'renshuu.org', 'Renshuu'],
  [/satori\s*reader/i, 'satorireader.com', 'Satori Reader'],
  [/marumori/i, 'marumori.io', 'Marumori'],
  [/duolingo/i, 'duolingo.com', 'Duolingo'],
  [/busuu/i, 'busuu.com', 'Busuu'],
  [/tofugu/i, 'tofugu.com', 'Tofugu'],
  [/weblio/i, 'weblio.jp', 'Weblio'],
  [/kotobank/i, 'kotobank.jp', 'Kotobank'],
  [/mazii/i, 'mazii.net', 'Mazii'],
  [/takoboto/i, 'takoboto.jp', 'Takoboto'],
  [/immersion\s*kit|immersionkit/i, 'immersionkit.com', 'Immersion Kit'],
  [/quizlet/i, 'quizlet.com', 'Quizlet'],
  [/memrise/i, 'memrise.com', 'Memrise'],
  [/\bnotion\b/i, 'notion.so', 'Notion'],
  [/obsidian/i, 'obsidian.md', 'Obsidian'],
  [/manatan/i, 'manatan.com', 'Manatan'],
  [/mangadex/i, 'mangadex.org', 'MangaDex'],
  [/mangaplus|shonen\s*jump|少年ジャンプ/i, 'mangaplus.shueisha.co.jp', 'MANGA Plus'],
  [/comic-?walker|カドコミ/i, 'comic-walker.com', 'ComicWalker'],
  [/rawkuma/i, 'rawkuma.com', 'Rawkuma'],
  [/\bcomick\b/i, 'comick.io', 'ComicK'],
  [/syosetu|syosetsu|小説家になろう/i, 'syosetu.com', 'Syosetu'],
  [/kakuyomu|カクヨム/i, 'kakuyomu.jp', 'Kakuyomu'],
  [/aozora|青空文庫/i, 'aozora.gr.jp', 'Aozora Bunko'],
  [/bookwalker/i, 'bookwalker.jp', 'BookWalker'],
  [/\bkindle\b/i, 'read.amazon.co.jp', 'Kindle'],
  [/epub\.moe/i, 'epub.moe', 'epub.moe'],
  [/\bttsu\b/i, 'reader.ttsu.app', 'Ttsu Reader'],
  [/asahi\s*shimbun|朝日新聞/i, 'asahi.com', 'Asahi Shimbun'],
  [/yahoo.*news|yahoo!ニュース/i, 'news.yahoo.co.jp', 'Yahoo News Japan'],
  [/wikipedia|ウィキペディア/i, 'ja.wikipedia.org', 'Wikipedia'],
  [/bettermelon/i, 'bettermelon.ru', 'Bettermelon'],
  [/anoboy/i, 'anoboy.at', 'Anoboy'],
  [/animelon/i, 'animelon.com', 'Animelon'],
  [/crunchyroll/i, 'crunchyroll.com', 'Crunchyroll'],
  [/bilibili/i, 'bilibili.com', 'Bilibili'],
  [/niconico|ニコニコ/i, 'nicovideo.jp', 'Niconico'],
  [/\btver\b/i, 'tver.jp', 'TVer'],
  [/cinejoy/i, 'cinejoy.id', 'Cinejoy'],
  [/mydramalist/i, 'mydramalist.com', 'MyDramaList'],
  [/prime\s*video|amazon\s*prime/i, 'primevideo.com', 'Prime Video'],
  [/disney\+|disney\s*plus/i, 'disneyplus.com', 'Disney+'],
  [/\bhulu\b/i, 'hulu.jp', 'Hulu'],
  [/\bu-next\b/i, 'video.unext.jp', 'U-NEXT'],
  [/holodex/i, 'holodex.net', 'Holodex'],
  [/asbplayer/i, 'asbplayer.github.io', 'asbplayer'],
  [/hianime/i, 'hianime.to', 'HiAnime'],
  [/miruro/i, 'miruro.tv', 'Miruro'],
  [/soundcloud/i, 'soundcloud.com', 'SoundCloud'],
  [/audible/i, 'audible.co.jp', 'Audible'],
  [/radiko/i, 'radiko.jp', 'radiko'],
  [/\bvoicy\b/i, 'voicy.jp', 'Voicy'],
  [/apple\s*music/i, 'music.apple.com', 'Apple Music'],
  [/apple\s*podcast/i, 'podcasts.apple.com', 'Apple Podcasts'],
  [/\bvimeo\b/i, 'vimeo.com', 'Vimeo'],
  [/\btiktok\b/i, 'tiktok.com', 'TikTok'],
  [/\bvndb\b/i, 'vndb.org', 'VNDB'],
  [/reddit/i, 'reddit.com', 'Reddit'],
  [/github/i, 'github.com', 'GitHub'],
];

/**
 * Resolves an official channel, app, tool, or website logo for a session title/source.
 * Checks Japanese TV stations and specific study tools (Gemini, Clock, Snipping Tool, etc.)
 * BEFORE applying the generic study -> Anki fallback.
 */
export function detectMediaLogo(
  title: string,
  source?: string | null,
  category?: string | null
): ResolvedMediaLogo | null {
  const hay = `${title} ${source ?? ''}`.toLowerCase().trim();
  if (!hay) return null;

  for (const [pattern, file, label] of TV_CHANNEL_RULES) {
    if (pattern.test(hay)) {
      return {
        src: localTvIcon(file),
        label,
        kind: 'tv',
        lightPlate: true,
      };
    }
  }

  if (/philia|astrajlpt|astra\.philiaspace/i.test(hay)) {
    return {
      src: `${import.meta.env.BASE_URL}philia-logo.svg`,
      label: 'Philia',
      kind: 'site',
      lightPlate: false,
    };
  }

  for (const [pattern, file, label, lightPlate] of LOCAL_APP_RULES) {
    if (pattern.test(hay)) {
      return {
        src: localAppIcon(file),
        label,
        kind: 'app',
        lightPlate,
      };
    }
  }

  for (const [pattern, domain, label] of SITE_FAVICON_RULES) {
    if (pattern.test(hay)) {
      return {
        src: googleFavicon(domain),
        fallbackSrc: ddgFavicon(domain),
        label,
        kind: 'site',
        lightPlate: true,
      };
    }
  }

  if (category === 'study') {
    return {
      src: localAppIcon('anki.png'),
      label: 'Anki',
      kind: 'app',
      lightPlate: true,
    };
  }

  return null;
}

const LIVE_TV_CUES_RE =
  /\((?:1080|720|576|480|360|2160)[pi]\)|\[(?:not\s*24\/7|geo-?blocked)\]|jo[a-z]{2}-?dtv|\b(?:dtv|iptv|television|broadcast(?:ing)?|bs\d+|tv)\b|テレビ局?|放送|チャンネル/i;
const EPISODIC_OR_OST_RE =
  /\b(?:episode|ep\.?\s*\d+|season\s*\d+|tv\s*size|ost|soundtrack|theme)\b/i;

export function looksLikeLiveTvTitle(title: string): boolean {
  const clean = (title || '').trim();
  if (!clean) return false;
  if (EPISODIC_OR_OST_RE.test(clean)) return false;
  return LIVE_TV_CUES_RE.test(clean);
}

const IPTV_CACHE_KEY = 'immersiontrack_iptv_logos_v1';
let iptvMapPromise: Promise<Map<string, string>> | null = null;
const memoryLogoMap = new Map<string, string | null>();

function normalizeChannelName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\bjo[a-z]{2}-?dtv\b/g, ' ')
    .replace(/\b(?:1080p|1080i|720p|480p|hd|sd|4k)\b/g, ' ')
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9faf]+/g, ' ')
    .trim();
}

async function loadIptvChannelLogoMap(): Promise<Map<string, string>> {
  try {
    const cachedRaw = localStorage.getItem(IPTV_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as {
        ts?: number;
        entries?: Array<[string, string]>;
      };
      if (
        parsed.ts &&
        Date.now() - parsed.ts < 7 * 24 * 60 * 60 * 1000 &&
        Array.isArray(parsed.entries)
      ) {
        return new Map(parsed.entries);
      }
    }
  } catch {
    // ignore cache error
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const [chRes, logoRes] = await Promise.all([
      fetch('https://iptv-org.github.io/api/channels.json', { signal: ctrl.signal }),
      fetch('https://iptv-org.github.io/api/logos.json', { signal: ctrl.signal }),
    ]);
    clearTimeout(timer);
    if (!chRes.ok || !logoRes.ok) return new Map();

    const channels = (await chRes.json()) as Array<{
      id: string;
      name: string;
      alt_names?: string[];
      country?: string;
    }>;
    const logos = (await logoRes.json()) as Array<{
      channel: string;
      feed?: string | null;
      url?: string;
    }>;

    const bestLogoByChannelId = new Map<string, string>();
    for (const l of logos) {
      if (!l.channel || !l.url || !l.url.startsWith('https://')) continue;
      const isImgur = l.url.includes('i.imgur.com');
      const prev = bestLogoByChannelId.get(l.channel);
      if (!prev) {
        bestLogoByChannelId.set(l.channel, l.url);
      } else if (prev.includes('i.imgur.com') && !isImgur) {
        bestLogoByChannelId.set(l.channel, l.url);
      }
    }

    const byName = new Map<string, string>();
    for (const ch of channels) {
      const logoUrl = bestLogoByChannelId.get(ch.id);
      if (!logoUrl) continue;
      // Prioritize Japanese & major international stations to keep cache compact
      if (ch.country !== 'JP' && !ch.id.endsWith('.jp')) continue;
      const names = [ch.name, ...(ch.alt_names ?? [])];
      for (const n of names) {
        const key = normalizeChannelName(n);
        if (key && !byName.has(key)) {
          byName.set(key, logoUrl);
        }
      }
    }

    try {
      localStorage.setItem(
        IPTV_CACHE_KEY,
        JSON.stringify({ ts: Date.now(), entries: [...byName.entries()] })
      );
    } catch {
      // ignore storage quota errors
    }

    return byName;
  } catch {
    return new Map();
  }
}

export async function resolveDynamicIptvLogo(title: string): Promise<string | null> {
  if (!looksLikeLiveTvTitle(title)) return null;
  const query = normalizeChannelName(title);
  if (query.length < 2) return null;
  if (memoryLogoMap.has(query)) return memoryLogoMap.get(query) ?? null;

  if (!iptvMapPromise) {
    iptvMapPromise = loadIptvChannelLogoMap();
  }
  const map = await iptvMapPromise;
  const exact = map.get(query);
  if (exact) {
    memoryLogoMap.set(query, exact);
    return exact;
  }

  for (const [k, url] of map.entries()) {
    if (k.length >= 3 && (query.includes(k) || k.includes(query))) {
      memoryLogoMap.set(query, url);
      return url;
    }
  }

  memoryLogoMap.set(query, null);
  return null;
}
