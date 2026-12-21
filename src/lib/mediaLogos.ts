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
  [
    /^\s*fushi\b|(?:\bfushi\.exe\b|process:\s*fushi)/i,
    'fushi.png',
    'Fushi',
    true,
  ],
  [/^\s*yatsu\b|yatsu\s*(?:reader|moe)|app\.yatsu/i, 'yatsu.png', 'Yatsu', true],
  [/philia\s*reader|epub\s*reader/i, 'reader.svg', 'Philia Reader', false],
  [/mokuro/i, 'mokuro.svg', 'Mokuro', false],
  [/textractor|texthooker|lunatranslator/i, 'textractor.svg', 'Texthooker', false],
  [/mangadex/i, 'mangadex.svg', 'MangaDex', false],
  [/bettermelon/i, 'bettermelon.svg', 'Bettermelon', false],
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
  [/\bmsedge(?:\.exe)?\b|microsoft\s*edge|\(edge\)/i, 'edge.svg', 'Microsoft Edge', false],
  [/\bopera(?:\.exe)?\b/i, 'opera.svg', 'Opera', false],
  [/firefox/i, 'firefox.svg', 'Firefox', false],
  [/\bbrave\b/i, 'brave.svg', 'Brave', false],
  [/chrome|chromium/i, 'chrome.svg', 'Chrome', false],
  [/\bandroid\b|\bmobile\s*app\b|\bhp\s*\/\s*android\b/i, 'mobile.svg', 'HP / Android', false],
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
  [/samehadaku/i, 'samehadaku.fit', 'Samehadaku'],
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
 * Judul yang isinya cuma nama aplikasi (mis. "Fushi (Hoshi Reader / Immersion)")
 * dirapikan jadi label bersih supaya tidak muncul teks kepanjangan di kartu.
 */
const APP_DISPLAY_TITLE_FIXES: Array<[RegExp, string]> = [
  [/^\s*fushi\b[^\n]{0,60}$/i, 'Fushi'],
];

export function normalizeMediaDisplayTitle(raw?: string | null): string {
  const title = String(raw || '').trim();
  if (!title) return '';
  for (const [pattern, label] of APP_DISPLAY_TITLE_FIXES) {
    if (pattern.test(title)) return label;
  }
  return title;
}

const AUDIO_FILE_EXT_RE = /\.(?:mp3|flac|m4a|wav|opus|ogg|aac|wma|alac)(?:\s|$|\))/i;
const MUSIC_SOURCE_TAG_RE =
  /\[(?:app|site):(?:spotify|musicbee|foobar2000|aimp|apple_?music|soundcloud|youtube_?music)\]/i;
const MUSIC_URL_RE =
  /open\.spotify\.com|music\.youtube\.com|music\.apple\.com|soundcloud\.com/i;
const MUSIC_MARKER_RE =
  /\b(?:official\s*(?:music\s*)?video|music\s*video|lyric\s*video|lyrics?|mv|ost|original\s*soundtrack|full\s*ver\.?|audio\s*only|karaoke|instrumental|acoustic\s*ver\.?)\b|歌ってみた|弾いてみた|ミュージックビデオ|歌詞動画/i;
const EPISODE_OR_CHAPTER_RE =
  /(?:^|[\s([\-–—_])(?:episode|episodes|ep\.?|eps\.?|season|part|vol\.?|volume|chapter|ch\.?|bab|s\d{1,2}e\d{1,3})\s*\d+|第\s*\d+\s*[話章回集]|[-–—_]\s*\d{1,4}\s*$/i;
const KNOWN_JP_ARTIST_PREFIX_RE =
  /^(?:radwimps|back\s*number|yoasobi|yorushika|ヨルシカ|kenshi\s*yonezu|yonezu\s*kenshi|米津玄師|vaundy|ado|king\s*gnu|official\s*hige\s*dandism|official髭男dism|mrs\.?\s*green\s*apple|aimer|lisa|kessoku\s*band|結束バンド|eve|mili|gen\s*hoshino|hoshino\s*gen|星野源|fujii\s*kaze|藤井風|aimyon|あいみょん|hikaru\s*utada|utada\s*hikaru|宇多田ヒカル|bump\s*of\s*chicken|sekai\s*no\s*owari|one\s*ok\s*rock|kana-?boon|asian\s*kung-?fu\s*generation|creepy\s*nuts|tuki\.?|imase|ano|zutomayo|ずっと真夜中でいいのに。?|kanaria|deco\*?27|pinocchiop|wowaka|supercell|egoist|reol|milet|tatsuya\s*kitani|キタニタツヤ|ryokuoushoku\s*shakai|緑黄色社会|sumika|frederic|spyair|man\s*with\s*a\s*mission|flow|sakanaction|サカナクション|daoko|majiko|yama|hoshimachi\s*suisei|星街すいせい|ado|yuuri|優里|saucy\s*dog|macaroni\s*empitsu|マカロニえんぴつ|novelbright|my\s*hair\s*is\s*bad|wanima|my\s*first\s*story|she's|haru\s*nemuri|lamp|nujabes|joe\s*hisaishi|久石譲|sawano|hiroyuki\s*sawano|kajiura|yuki\s*kajiura|spitz|スピッツ|mr\.?\s*children|b'z|arisawa|ikimono-?gakari|いきものがかり|porno\s*graffitti|l'arc~?en~?ciel|zutomayo|yorushika|vaundy|tokoyami\s*towa|mori\s*calliope|suisei|kaf|花譜|rokudenashi|ロクデナシ|cö\s*shu\s*nie|amazarashi|ling\s*tosite\s*sigure|凛として時雨|unison\s*square\s*garden|frederic|sheena\s*ringo|椎名林檎|tokyo\s*jihen|東京事変)\s*[-–—/|｜「:]/i;

/**
 * Detects music/song entries even when historical logs from VLC/MPV/YouTube
 * accidentally tagged them as "anime" or "video".
 */
export function looksLikeMusicTrackTitle(
  title: string,
  source?: string | null
): boolean {
  const cleanTitle = String(title || '').trim();
  const src = String(source || '').trim();
  if (!cleanTitle) return false;
  if (AUDIO_FILE_EXT_RE.test(cleanTitle)) return true;
  if (MUSIC_SOURCE_TAG_RE.test(src) || MUSIC_URL_RE.test(src) || MUSIC_URL_RE.test(cleanTitle)) {
    return true;
  }
  if (KNOWN_JP_ARTIST_PREFIX_RE.test(cleanTitle)) return true;
  if (MUSIC_MARKER_RE.test(cleanTitle) && !EPISODE_OR_CHAPTER_RE.test(cleanTitle)) {
    return true;
  }
  return false;
}

/**
 * Resolves an official channel, app, tool, or website logo for a session title/source.
 * Checks Japanese TV stations and specific study tools (Gemini, Clock, Snipping Tool, etc.)
 * BEFORE applying the generic study -> Anki fallback.
 */
const TITLE_ONLY_APP_LOGOS = new Set([
  'Philia Reader',
  'mpv',
  'VLC Media Player',
  'Microsoft Edge',
  'Opera',
  'Firefox',
  'Brave',
  'Chrome',
]);

const SEARCH_ENGINE_TITLE_SUFFIX_RE =
  /\s*[-–—|]\s*(?:brave(?:\s+search)?|google(?:\s+search)?|bing|duckduckgo|yahoo(?:\s+japan)?|startpage|ecosia|yandex|search)\s*$/i;

export function detectMediaLogo(
  title: string,
  source?: string | null,
  category?: string | null
): ResolvedMediaLogo | null {
  const cleanTitleLower = String(title || '')
    .replace(SEARCH_ENGINE_TITLE_SUFFIX_RE, '')
    .toLowerCase()
    .trim();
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

  if (/philia|astrajlpt|astra\.philiaspace/i.test(cleanTitleLower)) {
    return {
      src: `${import.meta.env.BASE_URL}philia-logo.svg`,
      label: 'Philia',
      kind: 'site',
      lightPlate: false,
    };
  }

  for (const [pattern, file, label, lightPlate] of LOCAL_APP_RULES) {
    const matchTarget = TITLE_ONLY_APP_LOGOS.has(label) ? cleanTitleLower : hay;
    if (matchTarget && pattern.test(matchTarget)) {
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

  // Video bergaya episode/podcast tanpa sumber eksplisit hampir selalu dari
  // YouTube — tampilkan logonya, bukan kotak play generik.
  if (
    category === 'video' &&
    /(\bep\.?\s*\d+|\bepisode\s*\d+|\bpodcast\b|ラジオ|\bradio\b)/i.test(title)
  ) {
    return {
      src: localAppIcon('youtube.svg'),
      label: 'YouTube',
      kind: 'app',
      lightPlate: false,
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

const JAPANESE_CHAR_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const WORD_LIKE_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}0-9a-zA-Z]/u;

let jaWordSegmenter: Intl.Segmenter | null | undefined;
function getJaWordSegmenter(): Intl.Segmenter | null {
  if (jaWordSegmenter !== undefined) return jaWordSegmenter;
  try {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      jaWordSegmenter = new Intl.Segmenter('ja', { granularity: 'word' });
      return jaWordSegmenter;
    }
  } catch {
    // ignore unsupported runtime
  }
  jaWordSegmenter = null;
  return null;
}

/**
 * Hitung jumlah karakter Jepang (Kanji/Hiragana/Katakana), perkiraan kata
 * menggunakan Intl.Segmenter Bahasa Jepang, dan jumlah huruf unik.
 */
export function countJapaneseReadingStats(text: string): {
  chars: number;
  words: number;
  uniqueChars: number;
} {
  const source = String(text || '');
  const jpMatches = source.match(JAPANESE_CHAR_RE) ?? [];
  const chars = jpMatches.length;
  const uniqueChars = new Set(jpMatches).size;
  if (!source.trim()) {
    return { chars: 0, words: 0, uniqueChars: 0 };
  }

  const segmenter = getJaWordSegmenter();
  let words = 0;
  if (segmenter) {
    for (const seg of segmenter.segment(source)) {
      if (seg.isWordLike && WORD_LIKE_RE.test(seg.segment)) {
        words += 1;
      }
    }
  } else if (chars > 0) {
    words = Math.max(1, Math.round(chars / 2.6));
  }

  return { chars, words, uniqueChars };
}

export interface LogSourceBadge {
  id: string;
  label: string;
  src: string;
  fallbackSrc?: string;
  kind: 'browser' | 'app' | 'site' | 'tool';
  lightPlate: boolean;
}

const KNOWN_SOURCE_BADGE_MAP: Record<string, Omit<LogSourceBadge, 'src'>> = {
  chrome: { id: 'chrome', label: 'Chrome', kind: 'browser', lightPlate: false },
  brave: { id: 'brave', label: 'Brave', kind: 'browser', lightPlate: false },
  edge: { id: 'edge', label: 'Edge', kind: 'browser', lightPlate: false },
  firefox: { id: 'firefox', label: 'Firefox', kind: 'browser', lightPlate: false },
  opera: { id: 'opera', label: 'Opera', kind: 'browser', lightPlate: false },
  browser: { id: 'browser', label: 'Browser', kind: 'browser', lightPlate: false },
  mpv: { id: 'mpv', label: 'mpv', kind: 'app', lightPlate: true },
  vlc: { id: 'vlc', label: 'VLC', kind: 'app', lightPlate: false },
  fushi: { id: 'fushi', label: 'Fushi', kind: 'app', lightPlate: true },
  anki: { id: 'anki', label: 'Anki', kind: 'app', lightPlate: true },
  mokuro: { id: 'mokuro', label: 'Mokuro', kind: 'tool', lightPlate: false },
  mangadex: { id: 'mangadex', label: 'MangaDex', kind: 'site', lightPlate: false },
  youtube: { id: 'youtube', label: 'YouTube', kind: 'site', lightPlate: false },
  netflix: { id: 'netflix', label: 'Netflix', kind: 'site', lightPlate: false },
  bettermelon: { id: 'bettermelon', label: 'Bettermelon', kind: 'site', lightPlate: false },
  spotify: { id: 'spotify', label: 'Spotify', kind: 'app', lightPlate: false },
  texthooker: { id: 'texthooker', label: 'Texthooker', kind: 'tool', lightPlate: false },
  reader: { id: 'reader', label: 'Philia Reader', kind: 'tool', lightPlate: false },
  mobile: { id: 'mobile', label: 'HP / Android', kind: 'app', lightPlate: false },
  yatsu: { id: 'yatsu', label: 'Yatsu', kind: 'site', lightPlate: true },
  steam: { id: 'steam', label: 'Steam', kind: 'app', lightPlate: true },
  twitch: { id: 'twitch', label: 'Twitch', kind: 'site', lightPlate: false },
  discord: { id: 'discord', label: 'Discord', kind: 'app', lightPlate: false },
};

const KNOWN_SOURCE_ICON_FILE: Record<string, string> = {
  chrome: 'chrome.svg',
  brave: 'brave.svg',
  edge: 'edge.svg',
  firefox: 'firefox.svg',
  opera: 'opera.svg',
  browser: 'browser.svg',
  mpv: 'mpv.svg',
  vlc: 'vlc.svg',
  fushi: 'fushi.png',
  anki: 'anki.png',
  mokuro: 'mokuro.svg',
  mangadex: 'mangadex.svg',
  youtube: 'youtube.svg',
  netflix: 'netflix.svg',
  bettermelon: 'bettermelon.svg',
  spotify: 'spotify.svg',
  texthooker: 'textractor.svg',
  reader: 'reader.svg',
  mobile: 'mobile.svg',
  yatsu: 'yatsu.png',
  steam: 'steam.svg',
  twitch: 'twitch.svg',
  discord: 'discord.svg',
};

export function normalizeSourceBadgeId(raw?: string | null): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\.exe$/i, '');
  if (!clean) return '';
  if (clean.includes('brave')) return 'brave';
  if (clean.includes('msedge') || clean === 'edge' || clean.includes('microsoft edge')) {
    return 'edge';
  }
  if (clean.includes('firefox')) return 'firefox';
  if (clean.includes('opera')) return 'opera';
  if (clean.includes('chrome') || clean.includes('chromium') || clean.includes('vivaldi') || clean === 'arc') {
    return clean === 'browser' ? 'browser' : 'chrome';
  }
  if (clean === 'browser') return 'browser';
  if (clean.includes('mpv')) return 'mpv';
  if (clean.includes('vlc') || clean.includes('potplayer') || clean.includes('mpc-') || clean.includes('kmplayer')) {
    return 'vlc';
  }
  if (clean.includes('fushi')) return 'fushi';
  if (clean.includes('anki')) return 'anki';
  if (clean.includes('mokuro') || clean.includes('manatan')) return 'mokuro';
  if (clean.includes('mangadex')) return 'mangadex';
  if (clean.includes('youtube') || clean.includes('youtu.be')) return 'youtube';
  if (clean.includes('netflix')) return 'netflix';
  if (clean.includes('bettermelon')) return 'bettermelon';
  if (clean.includes('spotify')) return 'spotify';
  if (clean.includes('textractor') || clean.includes('texthooker') || clean.includes('lunatranslator')) {
    return 'texthooker';
  }
  if (clean.includes('philia reader') || clean === 'reader' || clean.includes('epub')) {
    return 'reader';
  }
  if (clean.includes('yatsu')) return 'yatsu';
  if (clean.includes('android') || clean.includes('mobile') || clean === 'hp') {
    return 'mobile';
  }
  if (clean.includes('steam')) return 'steam';
  if (clean.includes('twitch')) return 'twitch';
  if (clean.includes('discord')) return 'discord';
  return clean.replace(/[^a-z0-9_.-]/g, '').slice(0, 32);
}

export function resolveSourceBadgeById(raw?: string | null): LogSourceBadge | null {
  const norm = normalizeSourceBadgeId(raw);
  if (!norm) return null;
  const known = KNOWN_SOURCE_BADGE_MAP[norm];
  const file = KNOWN_SOURCE_ICON_FILE[norm];
  if (known && file) {
    return {
      ...known,
      src: localAppIcon(file),
    };
  }
  for (const [pattern, domain, label] of SITE_FAVICON_RULES) {
    if (pattern.test(norm)) {
      return {
        id: norm,
        label,
        src: googleFavicon(domain),
        fallbackSrc: ddgFavicon(domain),
        kind: 'site',
        lightPlate: true,
      };
    }
  }
  return null;
}

const SELECTABLE_SOURCE_IDS = [
  'chrome',
  'brave',
  'edge',
  'firefox',
  'mpv',
  'vlc',
  'fushi',
  'anki',
  'mokuro',
  'mangadex',
  'youtube',
  'netflix',
  'bettermelon',
  'spotify',
  'texthooker',
  'reader',
  'mobile',
] as const;

export const SOURCE_APP_OPTIONS: LogSourceBadge[] = SELECTABLE_SOURCE_IDS.map(
  (id) => resolveSourceBadgeById(id)!
);

export function detectCurrentBrowserBadgeId(): string {
  if (typeof navigator === 'undefined') return 'browser';
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|Mobile/i.test(ua)) return 'mobile';
  if (/Edg\//i.test(ua)) return 'edge';
  if (/OPR\//i.test(ua)) return 'opera';
  if (/Firefox\//i.test(ua)) return 'firefox';
  const navWithBrave = navigator as Navigator & { brave?: unknown };
  if (navWithBrave.brave || /Brave/i.test(ua)) return 'brave';
  if (/Chrome\//i.test(ua)) return 'chrome';
  return 'browser';
}

const LOG_APP_TAG_RE = /\[app:([^\]\n]{1,40})\]/i;
const LOG_SITE_TAG_RE = /\[site:([^\]\n]{1,40})\]/i;
const LOG_WORDS_TAG_RE = /\[words:(\d{1,8})\]/i;
const LOG_PAGES_TAG_RE = /\[pages:(\d{1,6})\]/i;
const LOG_CHARS_TAG_RE = /\[chars:(\d{1,9})\]/i;
const LOG_THUMB_TAG_RE = /\[thumb:(https?:\/\/[^\]\s\n]{6,600})\]/i;
const LOG_URL_TAG_RE = /\[url:(https?:\/\/[^\]\s\n]{6,600})\]/i;

export function extractThumbUrlFromNotes(raw?: string | null): string | null {
  const m = String(raw || '').match(LOG_THUMB_TAG_RE);
  return m ? m[1].trim() : null;
}

export function extractSourceUrlFromNotes(raw?: string | null): string | null {
  const m = String(raw || '').match(LOG_URL_TAG_RE);
  if (m) return m[1].trim();
  const bare = String(raw || '').match(
    /https?:\/\/(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be|open\.spotify\.com)\/[^\s\]]+/i
  );
  return bare ? bare[0].trim() : null;
}

export function extractCharsFromNotes(raw?: string | null): number {
  const m = String(raw || '').match(LOG_CHARS_TAG_RE);
  return m ? Math.max(0, Number(m[1]) || 0) : 0;
}

export function buildPhiliaReaderAutoNotes(totalChars: number): string {
  const safeChars = Math.max(0, Math.round(Number(totalChars) || 0));
  return safeChars > 0
    ? `Auto-tracked dari Philia Reader [app:reader] [chars:${safeChars}]`
    : 'Auto-tracked dari Philia Reader [app:reader]';
}

export function stripLogMetaTags(raw?: string | null): string {
  return String(raw || '')
    .replace(/\[app:[^\]\n]+\]/gi, '')
    .replace(/\[site:[^\]\n]+\]/gi, '')
    .replace(/\[words:\d+\]/gi, '')
    .replace(/\[pages:\d+\]/gi, '')
    .replace(/\[chars:\d+\]/gi, '')
    .replace(/\[thumb:[^\]\n]+\]/gi, '')
    .replace(/\[url:[^\]\n]+\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function composeLogNotesWithMeta(
  cleanNotes: string,
  meta: {
    appId?: string | null;
    siteId?: string | null;
    wordsRead?: number | null;
    pagesRead?: number | null;
    thumbUrl?: string | null;
    sourceUrl?: string | null;
  }
): string {
  const base = stripLogMetaTags(cleanNotes);
  const tags: string[] = [];
  const appNorm = normalizeSourceBadgeId(meta.appId);
  const siteNorm = normalizeSourceBadgeId(meta.siteId);
  if (appNorm) tags.push(`[app:${appNorm}]`);
  if (siteNorm && siteNorm !== appNorm) tags.push(`[site:${siteNorm}]`);
  if (typeof meta.wordsRead === 'number' && meta.wordsRead > 0) {
    tags.push(`[words:${Math.round(meta.wordsRead)}]`);
  }
  if (typeof meta.pagesRead === 'number' && meta.pagesRead > 0) {
    tags.push(`[pages:${Math.round(meta.pagesRead)}]`);
  }
  const safeThumb = (meta.thumbUrl || '').trim();
  if (/^https?:\/\//i.test(safeThumb) && safeThumb.length <= 580 && !safeThumb.includes(']')) {
    tags.push(`[thumb:${safeThumb}]`);
  }
  const safeUrl = (meta.sourceUrl || '').trim();
  if (/^https?:\/\//i.test(safeUrl) && safeUrl.length <= 580 && !safeUrl.includes(']')) {
    tags.push(`[url:${safeUrl}]`);
  }
  const suffix = tags.join(' ');
  const combined = base && suffix ? `${base} ${suffix}` : base || suffix;
  return combined.slice(0, 4800);
}

export interface ParsedLogSourceAndMeta {
  appId: string;
  siteId: string;
  appBadge: LogSourceBadge | null;
  siteBadge: LogSourceBadge | null;
  primaryBadge: LogSourceBadge | null;
  wordsRead: number;
  pagesRead: number;
  episodeOrChapter: string | null;
  cleanNotes: string;
}

const BOILERPLATE_AUTO_NOTE_RE =
  /^(?:Auto-tracked dari [^\n•]+(?:\([^)]*\))?(?:\s*•\s*(?:Episode|Chapter|Bab)\s*\d+)?|Live session \(timer otomatis\)|Texthooker(?:\s+Live)?|Auto-log ekstensi browser(?:\s*\([^)]*\))?)$/i;

export function parseLogSourceAndMeta(log: {
  title: string;
  notes?: string | null;
  category?: string | null;
  characters_read?: number | null;
}): ParsedLogSourceAndMeta {
  const notes = String(log.notes || '');
  const title = String(log.title || '');

  const appTagMatch = notes.match(LOG_APP_TAG_RE);
  const siteTagMatch = notes.match(LOG_SITE_TAG_RE);
  const wordsTagMatch = notes.match(LOG_WORDS_TAG_RE);
  const pagesTagMatch = notes.match(LOG_PAGES_TAG_RE);

  let appBadge = appTagMatch ? resolveSourceBadgeById(appTagMatch[1]) : null;
  let siteBadge = siteTagMatch ? resolveSourceBadgeById(siteTagMatch[1]) : null;

  // Infer source app/browser badge from legacy notes when tags are absent
  if (!appBadge) {
    const procMatch = notes.match(
      /\b(brave|chrome|chromium|msedge|microsoft\s*edge|firefox|opera|mpv|vlc|potplayer|mpc-hc|fushi|anki|spotify|textractor|lunatranslator|mokuro|steam|android|mobile)\b/i
    );
    if (procMatch) {
      appBadge = resolveSourceBadgeById(procMatch[1]);
    } else if (/ankiconnect/i.test(notes) || log.category === 'study') {
      appBadge = resolveSourceBadgeById('anki');
    } else if (/texthooker/i.test(notes)) {
      appBadge = resolveSourceBadgeById('texthooker');
    } else if (/philia\s*reader/i.test(notes)) {
      appBadge = resolveSourceBadgeById('reader');
    } else if (/live session/i.test(notes) || /ekstensi/i.test(notes)) {
      appBadge = resolveSourceBadgeById('browser');
    }
  }

  // Infer streaming/reading platform from title or notes
  if (!siteBadge) {
    const hay = `${title} ${notes}`;
    for (const [pattern, domain, label] of SITE_FAVICON_RULES) {
      if (pattern.test(hay)) {
        const localMatch = resolveSourceBadgeById(domain) || resolveSourceBadgeById(label);
        siteBadge =
          localMatch ?? {
            id: domain.split('.')[0].toLowerCase(),
            label,
            src: googleFavicon(domain),
            fallbackSrc: ddgFavicon(domain),
            kind: 'site',
            lightPlate: true,
          };
        break;
      }
    }
    if (!siteBadge) {
      const localAppSite = detectMediaLogo(title, notes, log.category);
      if (localAppSite && (localAppSite.kind === 'site' || localAppSite.kind === 'tv')) {
        siteBadge = {
          id: normalizeSourceBadgeId(localAppSite.label) || 'site',
          label: localAppSite.label,
          src: localAppSite.src,
          fallbackSrc: localAppSite.fallbackSrc,
          kind: 'site',
          lightPlate: localAppSite.lightPlate,
        };
      }
    }
  }

  // Avoid duplicate app vs site badge (including Philia Reader + Philia)
  if (
    appBadge &&
    siteBadge &&
    (appBadge.id === siteBadge.id ||
      (appBadge.id === 'reader' && /philia/i.test(siteBadge.label)))
  ) {
    siteBadge = null;
  }

  const stripped = stripLogMetaTags(notes);
  const unwrapped = stripped
    .replace(/^Auto-tracked dari PC \((Auto-tracked dari [^)]+(?:\([^)]*\))?)\)$/i, '$1')
    .trim();
  const cleanNotes = BOILERPLATE_AUTO_NOTE_RE.test(unwrapped) ? '' : unwrapped;

  const explicitWords = wordsTagMatch ? Number(wordsTagMatch[1]) || 0 : 0;
  const charsRead = Math.max(
    0,
    Number(log.characters_read) || extractCharsFromNotes(notes) || 0
  );
  const wordsRead =
    explicitWords > 0
      ? explicitWords
      : charsRead > 0
        ? Math.max(1, Math.round(charsRead / 2.7))
        : 0;
  const pagesRead = pagesTagMatch ? Number(pagesTagMatch[1]) || 0 : 0;

  const epTitleMatch = title.match(/\(((?:Episode|Chapter|Bab|Ep\.?|Ch\.?)\s*\d+)\)/i);
  const epNotesMatch = stripped.match(/•\s*((?:Episode|Chapter|Bab)\s*\d+)/i);
  const episodeOrChapter = epTitleMatch?.[1] ?? epNotesMatch?.[1] ?? null;

  return {
    appId: appBadge?.id ?? '',
    siteId: siteBadge?.id ?? '',
    appBadge,
    siteBadge,
    primaryBadge: appBadge ?? siteBadge,
    wordsRead,
    pagesRead,
    episodeOrChapter,
    cleanNotes,
  };
}
