import { useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { isDashboardAudioRoute } from '../config/audio';
import { useAudio } from '../context/audioContextStore';

const EQ_DELAYS = [0, 180, 340] as const;

export function FloatingAudioControl() {
  const location = useLocation();
  const {
    activeTrack,
    status,
    errorMessage,
    errorCode,
    isPlaying,
    volume,
    isMuted,
    isIos,
    isCustomTrack,
    isExpanded,
    setExpanded,
    preloadApi,
    togglePlay,
    retry,
    setCustomTrack,
    clearCustomTrack,
    setVolume,
    toggleMute,
    registerPlayerHost,
  } = useAudio();

  const [customLink, setCustomLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const onDashboardRoute = isDashboardAudioRoute(location.pathname);
  const effectiveVolume = isMuted ? 0 : volume;
  const eqRunning = isPlaying && !isMuted && effectiveVolume > 0;
  const displayLabel = activeTrack.label;
  const displayUrl = activeTrack.url;
  const isEmbedRestricted = errorCode === 101 || errorCode === 150;

  const statusText =
    status === 'playing'
      ? 'Memutar'
      : status === 'loading'
        ? 'Memuat...'
        : status === 'blocked'
          ? 'Klik Play'
          : status === 'error'
            ? errorCode !== null
              ? `Error ${errorCode}`
              : 'Terblokir'
            : 'Dijeda';

  const handleToggleExpand = () => {
    preloadApi();
    setExpanded((prev) => !prev);
  };

  const handleTogglePlay = () => {
    if (status === 'error') {
      setExpanded(true);
      if (!isEmbedRestricted) retry();
      return;
    }
    togglePlay();
  };

  const handleSubmitCustomLink = (e: FormEvent) => {
    e.preventDefault();
    const result = setCustomTrack(customLink);
    if (!result.ok) {
      setLinkError(result.error ?? 'Link YouTube tidak valid');
      return;
    }
    setLinkError(null);
    setCustomLink('');
  };

  const handleClearCustomLink = () => {
    clearCustomTrack();
    setLinkError(null);
    setCustomLink('');
  };

  return (
    <div
      data-floating-audio-control="true"
      onPointerEnter={preloadApi}
      onFocus={preloadApi}
      className={`fixed right-4 sm:right-5 z-30 flex flex-col items-end pointer-events-none ${
        onDashboardRoute
          ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-5'
          : 'bottom-4 sm:bottom-5'
      }`}
    >
      {/* Keep single YouTube iframe mounted offscreen when collapsed (never display: none) */}
      <div
        aria-hidden={!isExpanded}
        className={`mb-2 w-[272px] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#0b1623]/95 border border-sky-400/25 shadow-[inset_0_1px_0_rgba(125,211,252,0.12),0_16px_36px_rgba(2,10,20,0.65)] p-3 space-y-2.5 text-white transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${
          isExpanded
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 pointer-events-none fixed -left-[9999px] top-0'
        }`}
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {displayLabel}
            </div>
            <div
              className={`text-[10px] font-medium ${
                status === 'error' ? 'text-amber-300' : 'text-sky-300/80'
              }`}
            >
              {statusText}
            </div>
          </div>
          <a
            href={displayUrl}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={isExpanded ? undefined : -1}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#07111c] hover:bg-sky-500/15 border border-sky-400/20 text-[10px] font-semibold text-sky-300 shrink-0 transition-colors"
          >
            <span>YouTube</span>
            <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
          </a>
        </div>

        {/* Valid 16:9 YouTube IFrame host (keeps controls & attribution accessible) */}
        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#07111c] border border-sky-400/15">
          <div ref={registerPlayerHost} className="w-full h-full" />
          {status === 'idle' && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#07111c]/85 text-center px-3">
              <span className="text-[11px] font-semibold text-slate-200">
                {displayLabel}
              </span>
              <span className="text-[10px] text-slate-400">
                Klik Play untuk memutar via YouTube
              </span>
            </div>
          )}
          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#07111c]/95 text-center px-3 py-2">
              <AlertCircle
                className="w-4 h-4 text-amber-300 shrink-0"
                aria-hidden="true"
              />
              <p className="text-[10.5px] leading-snug font-medium text-slate-200">
                {errorMessage ?? 'Script YouTube API gagal dimuat'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={retry}
                  tabIndex={isExpanded ? undefined : -1}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-400/20 hover:bg-sky-400/30 border border-sky-400/40 text-[10px] font-semibold text-sky-200 cursor-pointer"
                >
                  <RefreshCw className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Coba Lagi</span>
                </button>
                <a
                  href={displayUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  tabIndex={isExpanded ? undefined : -1}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0b1623] hover:bg-white/[0.08] border border-sky-400/20 text-[10px] font-semibold text-slate-200"
                >
                  <span>Buka di YouTube</span>
                </a>
                {isEmbedRestricted && (
                  <p className="text-[9.5px] leading-snug text-amber-200/90">
                    Tempel link YouTube lain di kolom bawah.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Custom YouTube link fallback */}
        <form onSubmit={handleSubmitCustomLink} className="space-y-1">
          <div className="flex items-center gap-1.5">
            <Link2
              className="w-3 h-3 text-sky-300/80 shrink-0"
              aria-hidden="true"
            />
            <input
              type="text"
              inputMode="url"
              value={customLink}
              onChange={(e) => {
                setCustomLink(e.target.value);
                if (linkError) setLinkError(null);
              }}
              tabIndex={isExpanded ? undefined : -1}
              placeholder={
                isCustomTrack
                  ? 'Ganti link YouTube...'
                  : 'Tempel link YouTube di sini...'
              }
              aria-label="Link YouTube kustom"
              className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-[#07111c] border border-sky-400/20 text-[10px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
            />
            <button
              type="submit"
              tabIndex={isExpanded ? undefined : -1}
              className="h-7 px-2.5 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/35 text-[10px] font-semibold text-sky-200 shrink-0 cursor-pointer transition-colors"
            >
              Pakai
            </button>
          </div>
          {linkError && (
            <p className="text-[9.5px] leading-snug text-amber-300">
              {linkError}
            </p>
          )}
          {isCustomTrack && (
            <div className="flex items-center justify-between gap-2 text-[10px] text-sky-200/90 bg-sky-500/10 border border-sky-400/20 rounded-lg px-2 py-1">
              <span className="truncate">Mode link kustom aktif</span>
              <button
                type="button"
                onClick={handleClearCustomLink}
                tabIndex={isExpanded ? undefined : -1}
                className="font-semibold text-sky-300 hover:underline shrink-0 cursor-pointer"
              >
                Pakai Bawaan
              </button>
            </div>
          )}
        </form>

        {/* Smooth volume slider & mute control */}
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={toggleMute}
              tabIndex={isExpanded ? undefined : -1}
              aria-label={isMuted || volume === 0 ? 'Aktifkan suara' : 'Bisukan suara'}
              className="w-7 h-7 rounded-lg bg-[#07111c] hover:bg-sky-500/15 border border-sky-400/20 text-sky-300 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={effectiveVolume}
              tabIndex={isExpanded ? undefined : -1}
              aria-label="Volume backsound"
              onChange={(e) => setVolume(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, #38bdf8 0%, #38bdf8 ${effectiveVolume}%, rgba(255, 255, 255, 0.16) ${effectiveVolume}%, rgba(255, 255, 255, 0.16) 100%)`,
              }}
              className="landing-calc-slider flex-1 min-w-0 cursor-pointer"
            />

            <span className="w-8 text-right text-[11px] font-semibold tabular-nums text-sky-200 shrink-0">
              {effectiveVolume}%
            </span>
          </div>
          {isIos && (
            <p className="text-[10px] text-slate-400 leading-tight px-0.5">
              Di iOS, gunakan tombol volume fisik perangkat.
            </p>
          )}
        </div>
      </div>

      {/* Compact dark-glass floating pill */}
      <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-[#0b1623]/95 border border-sky-400/25 shadow-[inset_0_1px_0_rgba(125,211,252,0.12),0_12px_28px_rgba(2,10,20,0.55)] px-2 py-1.5 text-white">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-pressed={isPlaying}
          aria-label={
            status === 'error'
              ? 'Coba lagi backsound'
              : isPlaying
                ? 'Jeda backsound'
                : 'Putar backsound'
          }
          title={
            status === 'error'
              ? errorMessage ?? 'Coba lagi backsound'
              : isPlaying
                ? 'Jeda backsound'
                : 'Putar backsound'
          }
          className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 ${
            status === 'error'
              ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-300'
              : 'bg-sky-400/15 hover:bg-sky-400/25 border-sky-400/35 text-sky-300'
          }`}
        >
          {status === 'loading' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : status === 'error' ? (
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          ) : isPlaying ? (
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Play className="w-3.5 h-3.5 translate-x-[0.5px]" aria-hidden="true" />
          )}
        </button>

        {/* Mini 3-bar equalizer */}
        <span
          aria-hidden="true"
          className="inline-flex items-end gap-[2px] h-3.5 px-0.5 shrink-0"
        >
          {EQ_DELAYS.map((delay, idx) => (
            <span
              key={idx}
              style={{
                animationDelay: `${delay}ms`,
                animationPlayState: eqRunning ? 'running' : 'paused',
              }}
              className={`w-[2.5px] h-full rounded-full origin-bottom will-change-transform ${
                eqRunning
                  ? 'editorial-anim-eq-bar bg-sky-400'
                  : 'scale-y-[0.35] bg-slate-500/70'
              }`}
            />
          ))}
        </span>

        {/* Concise track / error / autoplay status label */}
        <button
          type="button"
          onClick={handleToggleExpand}
          className="text-left pr-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 rounded"
        >
          <span
            className={`hidden sm:inline text-[11px] font-semibold whitespace-nowrap ${
              status === 'error' ? 'text-amber-200' : 'text-slate-200'
            }`}
          >
            {status === 'blocked'
              ? 'Klik Play'
              : status === 'error'
                ? errorCode !== null
                  ? `Error ${errorCode}`
                  : 'Audio Terblokir'
                : displayLabel}
          </span>
          <span
            className={`inline sm:hidden text-[11px] font-semibold whitespace-nowrap ${
              status === 'error' ? 'text-amber-200' : 'text-slate-200'
            }`}
          >
            {status === 'blocked'
              ? 'Play'
              : status === 'error'
                ? errorCode !== null
                  ? `Err ${errorCode}`
                  : 'Error'
                : isCustomTrack
                  ? 'Kustom'
                  : activeTrack.shortLabel}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleMute}
          aria-pressed={isMuted || volume === 0}
          aria-label={isMuted || volume === 0 ? 'Aktifkan suara' : 'Bisukan suara'}
          title={isMuted || volume === 0 ? 'Aktifkan suara' : 'Bisukan suara'}
          className="w-7 h-7 rounded-full hover:bg-sky-500/15 text-slate-300 hover:text-sky-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          {isMuted || volume === 0 ? (
            <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={handleToggleExpand}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? 'Tutup kontrol volume' : 'Buka kontrol volume & player'}
          title={isExpanded ? 'Tutup kontrol volume' : 'Buka kontrol volume & player'}
          className="w-7 h-7 rounded-full hover:bg-sky-500/15 text-slate-300 hover:text-sky-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
