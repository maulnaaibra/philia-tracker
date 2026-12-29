export const YT_PLAYER_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

export const YT_API_LOAD_TIMEOUT_MS = 6000;

const YT_EMBED_ORIGIN = 'https://www.youtube.com';
const YT_READY_FALLBACK_MS = 10000;
let nextWidgetId = 1;

export interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  getPlayerState: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  getVideoData?: () => { video_id?: string; title?: string; author?: string };
  setPlaybackRate: (rate: number) => void;
  getIframe: () => HTMLIFrameElement;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  loadVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  destroy: () => void;
}

export interface YTPlayerEvent {
  target: YTPlayer;
}

export interface YTStateChangeEvent {
  target: YTPlayer;
  data: number;
}

export interface YTErrorEvent {
  target: YTPlayer;
  data: number;
}

export interface YTPlayerVars {
  autoplay?: 0 | 1;
  controls?: 0 | 1;
  fs?: 0 | 1;
  rel?: 0 | 1;
  modestbranding?: 0 | 1;
  playsinline?: 0 | 1;
  loop?: 0 | 1;
  playlist?: string;
  origin?: string;
  start?: number;
}

export interface YTPlayerOptions {
  height?: string | number;
  width?: string | number;
  videoId: string;
  playerVars?: YTPlayerVars;
  events?: {
    onReady?: (event: YTPlayerEvent) => void;
    onStateChange?: (event: YTStateChangeEvent) => void;
    onError?: (event: YTErrorEvent) => void;
  };
}

export interface YTNamespace {
  Player: new (element: HTMLElement | string, options: YTPlayerOptions) => YTPlayer;
}

export function formatYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'Error 2: ID video YouTube tidak valid';
    case 5:
      return 'Error 5: Video gagal diputar di HTML5 player';
    case 100:
      return 'Error 100: Video tidak ditemukan atau privat';
    case 101:
    case 150:
      return `Error ${code}: Embed dibatasi pemilik video`;
    case 900:
      return 'Embed YouTube gagal dimuat — cek koneksi atau buka lewat link YouTube';
    default:
      return `Error ${code}: Gagal memutar video YouTube`;
  }
}

export function isIosBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS reports MacIntel with touch points
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

function buildDirectEmbedUrl(
  videoId: string,
  playerVars: YTPlayerVars | undefined,
  startSeconds?: number,
  widgetId?: number
): string {
  const params = new URLSearchParams();
  params.set('enablejsapi', '1');
  if (typeof widgetId === 'number' && Number.isFinite(widgetId)) {
    params.set('widgetid', String(widgetId));
  }
  params.set('autoplay', String(playerVars?.autoplay ? 1 : 0));
  params.set('controls', String(playerVars?.controls === 0 ? 0 : 1));
  if (playerVars?.fs === 0) params.set('fs', '0');
  params.set('rel', '0');
  params.set('modestbranding', '1');
  params.set('playsinline', '1');
  if (playerVars?.loop) {
    params.set('loop', '1');
    // Selalu loop video yang sedang dimuat (bukan playlist lama dari
    // playerVars) supaya pergantian lagu tidak memutar ulang video sebelumnya.
    params.set('playlist', videoId);
  }
  if (playerVars?.origin) params.set('origin', playerVars.origin);
  const effectiveStart =
    typeof startSeconds === 'number' && Number.isFinite(startSeconds)
      ? startSeconds
      : typeof playerVars?.start === 'number' && Number.isFinite(playerVars.start)
        ? playerVars.start
        : undefined;
  if (effectiveStart !== undefined) {
    params.set('start', String(Math.max(0, Math.floor(effectiveStart))));
  }
  return `${YT_EMBED_ORIGIN}/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

/**
 * Player YouTube tanpa script eksternal `youtube.com/iframe_api` (yang diblokir
 * CSP `script-src 'self'` di produksi / ekstensi pemblokir). Kita pasang
 * <iframe> embed langsung lalu kendalikan via postMessage — cara yang sama
 * dengan fallback Watch & Learn.
 */
class DirectYouTubePlayer implements YTPlayer {
  private readonly iframe: HTMLIFrameElement;
  private readonly options: YTPlayerOptions;
  private readonly widgetId = nextWidgetId++;
  private destroyed = false;
  private ready = false;
  private state: number = YT_PLAYER_STATE.UNSTARTED;
  private currentTime = 0;
  private duration = 0;
  private playbackRate = 1;
  private volume = 100;
  private muted = false;
  private pingTimers: number[] = [];
  private readyFallbackTimer = 0;
  private currentVideoId: string;
  private videoData: { video_id?: string; title?: string; author?: string } = {};

  constructor(element: HTMLElement | string, options: YTPlayerOptions) {
    const mountEl =
      typeof element === 'string' ? document.getElementById(element) : element;
    if (!mountEl) {
      throw new Error('Elemen host YouTube player tidak ditemukan.');
    }
    this.options = options;
    this.currentVideoId = options.videoId;
    this.currentTime = Math.max(0, options.playerVars?.start ?? 0);

    const iframe = document.createElement('iframe');
    this.iframe = iframe;
    iframe.title = 'YouTube player';
    iframe.setAttribute(
      'allow',
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture'
    );
    if (options.playerVars?.fs === 0) {
      iframe.allowFullscreen = false;
      iframe.removeAttribute('allowfullscreen');
    } else {
      iframe.allowFullscreen = true;
    }
    iframe.style.border = '0';
    iframe.style.width = '100%';
    iframe.style.height = '100%';

    iframe.addEventListener('load', this.handleIframeLoad);
    window.addEventListener('message', this.handleWindowMessage);

    iframe.src = buildDirectEmbedUrl(
      options.videoId,
      options.playerVars,
      options.playerVars?.start,
      this.widgetId
    );
    mountEl.appendChild(iframe);

    this.readyFallbackTimer = window.setTimeout(() => {
      this.readyFallbackTimer = 0;
      if (this.destroyed || this.ready) return;
      this.options.events?.onError?.({
        target: this,
        data: 900,
      });
    }, YT_READY_FALLBACK_MS);
  }

  private postCommand(func: string, args: unknown[] = []): void {
    if (this.destroyed) return;
    try {
      this.iframe.contentWindow?.postMessage(
        JSON.stringify({
          event: 'command',
          func,
          args,
          id: this.widgetId,
          channel: 'widget',
        }),
        YT_EMBED_ORIGIN
      );
    } catch {
      // ignore cross-origin/teardown errors
    }
  }

  private sendListenPing(): void {
    if (this.destroyed) return;
    try {
      this.iframe.contentWindow?.postMessage(
        JSON.stringify({
          event: 'listening',
          id: this.widgetId,
          channel: 'widget',
        }),
        YT_EMBED_ORIGIN
      );
      this.iframe.contentWindow?.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'addEventListener',
          args: ['onStateChange'],
          id: this.widgetId,
          channel: 'widget',
        }),
        YT_EMBED_ORIGIN
      );
      this.iframe.contentWindow?.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'addEventListener',
          args: ['onError'],
          id: this.widgetId,
          channel: 'widget',
        }),
        YT_EMBED_ORIGIN
      );
    } catch {
      // ignore
    }
  }

  private clearPingTimers(): void {
    for (const timer of this.pingTimers) window.clearTimeout(timer);
    this.pingTimers = [];
  }

  private handleIframeLoad = (): void => {
    if (this.destroyed) return;
    this.clearPingTimers();
    this.sendListenPing();
    for (const delay of [200, 600, 1200, 2400, 4000]) {
      const timer = window.setTimeout(() => {
        if (!this.destroyed && !this.ready) this.sendListenPing();
      }, delay);
      this.pingTimers.push(timer);
    }
  };

  private markReady(): void {
    if (this.ready || this.destroyed) return;
    this.ready = true;
    this.clearPingTimers();
    if (this.readyFallbackTimer) {
      window.clearTimeout(this.readyFallbackTimer);
      this.readyFallbackTimer = 0;
    }
    this.options.events?.onReady?.({ target: this });
  }

  private handleWindowMessage = (event: MessageEvent): void => {
    if (this.destroyed) return;
    if (
      !event.origin.includes('youtube.com') &&
      !event.origin.includes('youtube-nocookie.com')
    ) {
      return;
    }
    // Abaikan pesan dari iframe lain (mis. Backsound Dashboard / embed lain).
    if (!event.source || event.source !== this.iframe.contentWindow) return;
    let data: Record<string, unknown> | null = null;
    try {
      const raw =
        typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      if (raw && typeof raw === 'object') data = raw as Record<string, unknown>;
    } catch {
      return;
    }
    if (!data) return;
    const eventName = typeof data.event === 'string' ? data.event : '';

    if (eventName === 'infoDelivery' || eventName === 'initialDelivery') {
      const info =
        data.info && typeof data.info === 'object'
          ? (data.info as Record<string, unknown>)
          : null;
      this.markReady();
      if (!info) return;
      const incomingVideoId =
        info.videoData &&
        typeof info.videoData === 'object' &&
        typeof (info.videoData as Record<string, unknown>).video_id === 'string'
          ? String((info.videoData as Record<string, unknown>).video_id)
          : '';
      const isMatchingVideo =
        !incomingVideoId || incomingVideoId === this.currentVideoId;
      if (isMatchingVideo && info.videoData && typeof info.videoData === 'object') {
        const vd = info.videoData as Record<string, unknown>;
        const nextVd: { video_id?: string; title?: string; author?: string } = {
          ...this.videoData,
        };
        if (typeof vd.video_id === 'string' && vd.video_id.trim()) {
          nextVd.video_id = vd.video_id.trim();
        }
        if (typeof vd.title === 'string' && vd.title.trim()) {
          nextVd.title = vd.title.trim();
        }
        if (typeof vd.author === 'string' && vd.author.trim()) {
          nextVd.author = vd.author.trim();
        }
        this.videoData = nextVd;
      }
      const incomingState =
        typeof info.playerState === 'number' ? info.playerState : this.state;
      if (
        isMatchingVideo &&
        typeof info.currentTime === 'number' &&
        Number.isFinite(info.currentTime) &&
        info.currentTime >= 0 &&
        (incomingState === YT_PLAYER_STATE.PLAYING ||
          incomingState === YT_PLAYER_STATE.PAUSED ||
          incomingState === YT_PLAYER_STATE.ENDED)
      ) {
        this.currentTime = info.currentTime;
      }
      if (
        typeof info.duration === 'number' &&
        Number.isFinite(info.duration) &&
        info.duration > 0
      ) {
        this.duration = info.duration;
      }
      if (
        typeof info.playbackRate === 'number' &&
        Number.isFinite(info.playbackRate) &&
        info.playbackRate > 0
      ) {
        this.playbackRate = info.playbackRate;
      }
      if (typeof info.volume === 'number' && Number.isFinite(info.volume)) {
        this.volume = Math.round(info.volume);
      }
      if (typeof info.muted === 'boolean') this.muted = info.muted;
      if (
        typeof info.playerState === 'number' &&
        info.playerState !== this.state
      ) {
        this.state = info.playerState;
        this.options.events?.onStateChange?.({ target: this, data: this.state });
      }
      return;
    }

    if (eventName === 'onReady') {
      this.markReady();
      return;
    }

    if (eventName === 'onStateChange') {
      const info = data.info;
      let nextState: number | null = null;
      if (typeof info === 'number') nextState = info;
      else if (info && typeof info === 'object') {
        const ps = (info as Record<string, unknown>).playerState;
        if (typeof ps === 'number') nextState = ps;
      }
      if (nextState !== null && nextState !== this.state) {
        this.state = nextState;
        this.options.events?.onStateChange?.({ target: this, data: this.state });
      }
      return;
    }

    if (eventName === 'onError') {
      const info = data.info;
      let code = 0;
      if (typeof info === 'number') code = info;
      else if (info && typeof info === 'object') {
        const rec = info as Record<string, unknown>;
        const n = Number(rec.data ?? rec.code ?? rec.playerError ?? NaN);
        if (Number.isFinite(n)) code = n;
      }
      if (Number.isFinite(code) && code > 0) {
        this.options.events?.onError?.({ target: this, data: code });
      }
    }
  };

  private reloadVideo(
    videoId: string,
    startSeconds: number | undefined,
    autoplay: boolean
  ): void {
    if (this.destroyed || !videoId) return;
    this.currentVideoId = videoId;
    this.videoData = { video_id: videoId };
    this.ready = false;
    this.state = YT_PLAYER_STATE.UNSTARTED;
    this.currentTime = Math.max(0, startSeconds ?? 0);
    this.duration = 0;
    this.clearPingTimers();
    if (this.readyFallbackTimer) {
      window.clearTimeout(this.readyFallbackTimer);
    }
    this.readyFallbackTimer = window.setTimeout(() => {
      this.readyFallbackTimer = 0;
      if (this.destroyed || this.ready) return;
      this.options.events?.onError?.({ target: this, data: 900 });
    }, YT_READY_FALLBACK_MS);
    this.iframe.src = buildDirectEmbedUrl(
      videoId,
      { ...this.options.playerVars, autoplay: autoplay ? 1 : 0 },
      startSeconds ?? this.options.playerVars?.start,
      this.widgetId
    );
  }

  playVideo(): void {
    this.postCommand('playVideo');
  }

  pauseVideo(): void {
    this.postCommand('pauseVideo');
  }

  stopVideo(): void {
    this.postCommand('stopVideo');
  }

  mute(): void {
    this.muted = true;
    this.postCommand('mute');
  }

  unMute(): void {
    this.muted = false;
    this.postCommand('unMute');
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVolume(volume: number): void {
    const clamped = Math.min(100, Math.max(0, Math.round(volume)));
    this.volume = clamped;
    this.postCommand('setVolume', [clamped]);
  }

  getVolume(): number {
    return this.volume;
  }

  getPlayerState(): number {
    return this.state;
  }

  getCurrentTime(): number {
    return this.currentTime;
  }

  getDuration(): number {
    return this.duration;
  }

  getVideoData(): { video_id?: string; title?: string; author?: string } {
    return { ...this.videoData };
  }

  setPlaybackRate(rate: number): void {
    const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
    this.playbackRate = safeRate;
    void this.playbackRate;
    this.postCommand('setPlaybackRate', [safeRate]);
  }

  getIframe(): HTMLIFrameElement {
    return this.iframe;
  }

  seekTo(seconds: number, allowSeekAhead = true): void {
    this.currentTime = Math.max(0, seconds);
    this.postCommand('seekTo', [seconds, allowSeekAhead]);
  }

  loadVideoById(options: { videoId: string; startSeconds?: number }): void {
    const nextId = options.videoId || this.currentVideoId;
    if (nextId === this.currentVideoId && this.ready) {
      if (typeof options.startSeconds === 'number') {
        this.seekTo(options.startSeconds, true);
      }
      this.playVideo();
      return;
    }
    this.reloadVideo(nextId, options.startSeconds, true);
  }

  cueVideoById(options: { videoId: string; startSeconds?: number }): void {
    this.reloadVideo(
      options.videoId || this.currentVideoId,
      options.startSeconds,
      false
    );
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearPingTimers();
    if (this.readyFallbackTimer) {
      window.clearTimeout(this.readyFallbackTimer);
      this.readyFallbackTimer = 0;
    }
    window.removeEventListener('message', this.handleWindowMessage);
    this.iframe.removeEventListener('load', this.handleIframeLoad);
    try {
      this.iframe.src = 'about:blank';
      this.iframe.remove();
    } catch {
      // ignore
    }
  }
}

const DIRECT_YOUTUBE_API: YTNamespace = {
  Player: DirectYouTubePlayer,
};

/**
 * Mengembalikan API player YouTube lokal (embed langsung via iframe + postMessage).
 * Tidak lagi memuat script eksternal youtube.com/iframe_api, sehingga tidak
 * terblokir CSP `script-src 'self'` maupun ekstensi pemblokir script.
 */
export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(
      new Error('YouTube player memerlukan lingkungan browser.')
    );
  }
  return Promise.resolve(DIRECT_YOUTUBE_API);
}
