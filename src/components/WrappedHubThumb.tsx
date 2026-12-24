import React from 'react';
import { Check, Play } from 'lucide-react';
import {
  WRAPPED_VISUAL_STYLES,
  type WrappedSlideId,
  type WrappedVisualStyle,
} from '../lib/wrappedAnalytics';

const GRAIN_DATA_URL =
  "data:image/svg+xml,%3Csvg viewBox='0 0 140 140' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='dn'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23dn)' opacity='0.85'/%3E%3C/svg%3E";

interface WrappedHubThumbProps {
  slideId: WrappedSlideId;
  visualStyle?: WrappedVisualStyle;
  title: string;
  subtitle: string;
  seen: boolean;
  onClick: () => void;
}

const TITLE_ACCENT: Record<WrappedSlideId, string> = {
  intro: '#e0f2fe',
  minutes: '#bbf7d0',
  quiz: '#c7d2fe',
  categories: '#bae6fd',
  reading: '#a5f3fc',
  'top-media': '#fed7aa',
  'pack-rip': '#e2e8f0',
  atmosphere: '#99f6e4',
  twin: '#bfdbfe',
  'time-machine': '#ddd6fe',
  summary: '#fde68a',
};

const renderMotif = (slideId: WrappedSlideId): React.ReactNode => {
  switch (slideId) {
    case 'atmosphere':
      // Spotify-style multi-color soothing perimeter halo ring spinning slowly around calm matte center
      return (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <div
            className="w-56 h-56 rounded-full pw-motif-spin opacity-80"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(56,189,248,0.68), rgba(94,234,212,0.64), rgba(129,140,248,0.62), rgba(242,181,159,0.52), rgba(56,189,248,0.68))',
              filter: 'blur(14px)',
            }}
          />
          <div
            className="absolute w-36 h-36 rounded-full shadow-[0_0_24px_rgba(6,12,24,0.45)]"
            style={{
              backgroundColor: 'rgba(var(--app-card-rgb, 15 23 42), 0.9)',
            }}
          />
        </div>
      );

    case 'pack-rip':
      // Multi-color cyan-periwinkle aura + brushed ice-titanium collector card peeking from bottom
      return (
        <>
          <div
            className="absolute -inset-4 pointer-events-none pw-motif-pulse"
            style={{
              background:
                'radial-gradient(circle at 52% 24%, rgba(56,189,248,0.34), rgba(129,140,248,0.16) 45%, transparent 72%)',
            }}
          />
          <div
            className="absolute -bottom-5 left-5 right-5 h-16 rounded-t-xl border-t border-x border-white/40 shadow-2xl pointer-events-none flex items-center justify-between px-3 pt-1"
            style={{
              background:
                'linear-gradient(125deg, #1e293b 0%, #38bdf8 34%, #e0f2fe 56%, #818cf8 78%, #1e293b 100%)',
            }}
          >
            <span className="text-[9px] font-black tracking-widest text-slate-950">
              PHILIA #1–5
            </span>
            <span className="text-[9px] font-mono font-bold text-slate-900">
              AURORA
            </span>
          </div>
        </>
      );

    case 'categories':
      // Soothing multi-color pastel aurora glass heart breathing along bottom edge
      return (
        <>
          <div
            className="absolute -inset-4 pointer-events-none pw-motif-pulse"
            style={{
              background:
                'radial-gradient(circle at 50% 92%, rgba(94,234,212,0.32), rgba(129,140,248,0.22) 48%, transparent 72%)',
            }}
          />
          <svg
            viewBox="0 0 180 90"
            className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-36 h-20 pointer-events-none opacity-95 pw-motif-pulse"
          >
            <defs>
              <linearGradient
                id="pw-aurora-heart-grad"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="42%" stopColor="#5eead4" />
                <stop offset="76%" stopColor="#818cf8" />
                <stop offset="100%" stopColor="#f2b59f" />
              </linearGradient>
            </defs>
            <path
              d="M90 88 C45 64 20 42 20 24 C20 10 32 2 46 2 C63 2 78 13 90 27 C102 13 117 2 134 2 C148 2 160 10 160 24 C160 42 135 64 90 88 Z"
              fill="url(#pw-aurora-heart-grad)"
              stroke="rgba(255,255,255,0.35)"
              strokeWidth="1.5"
            />
          </svg>
        </>
      );

    case 'top-media':
      // Flowing multi-color top & bottom aurora waves (Coral-Peach + Cyan + Mint)
      return (
        <>
          <div
            className="absolute -top-10 -left-8 w-52 h-32 rounded-full pointer-events-none pw-motif-float"
            style={{
              background:
                'radial-gradient(ellipse at 45% 45%, rgba(242,181,159,0.52) 0%, rgba(56,189,248,0.38) 54%, transparent 82%)',
              transform: 'rotate(-14deg)',
            }}
          />
          <div
            className="absolute -bottom-10 -right-8 w-48 h-28 rounded-full pointer-events-none pw-ambient-drift-alt"
            style={{
              background:
                'radial-gradient(ellipse at 50% 50%, rgba(94,234,212,0.46) 0%, rgba(129,140,248,0.32) 55%, transparent 84%)',
              transform: 'rotate(-16deg)',
            }}
          />
        </>
      );

    case 'time-machine':
      // Deep midnight ocean warp + multi-color cyan/mint/lavender starlight streaks
      return (
        <svg
          viewBox="0 0 240 300"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none pw-motif-pulse"
        >
          <defs>
            <radialGradient id="pw-warp-ocean" cx="50%" cy="50%" r="72%">
              <stop offset="0%" stopColor="#0f2342" stopOpacity="0.88" />
              <stop offset="68%" stopColor="#091324" stopOpacity="0.96" />
              <stop offset="100%" stopColor="#060c18" stopOpacity="1" />
            </radialGradient>
            <linearGradient id="pw-streak-cyan" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
              <stop offset="65%" stopColor="#5eead4" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#c4b5fd" stopOpacity="0.85" />
            </linearGradient>
          </defs>
          <rect width="240" height="300" fill="url(#pw-warp-ocean)" />
          <line x1="90" y1="90" x2="-20" y2="-20" stroke="url(#pw-streak-cyan)" strokeWidth="1.8" />
          <line x1="150" y1="88" x2="255" y2="-15" stroke="url(#pw-streak-cyan)" strokeWidth="1.6" />
          <line x1="80" y1="145" x2="-25" y2="145" stroke="url(#pw-streak-cyan)" strokeWidth="1.8" />
          <line x1="162" y1="152" x2="260" y2="155" stroke="url(#pw-streak-cyan)" strokeWidth="1.6" />
          <line x1="88" y1="205" x2="-20" y2="315" stroke="url(#pw-streak-cyan)" strokeWidth="1.6" />
          <line x1="154" y1="205" x2="255" y2="310" stroke="url(#pw-streak-cyan)" strokeWidth="2" />
        </svg>
      );

    case 'reading':
      // Calm Seafoam Mint + Ice Cyan sweep with subtle kanji 語 watermark
      return (
        <>
          <div
            className="absolute -top-8 -right-8 w-48 h-28 rounded-full pointer-events-none pw-motif-float"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(56,189,248,0.46), rgba(94,234,212,0.3) 55%, transparent 78%)',
              transform: 'rotate(22deg)',
            }}
          />
          <div className="absolute bottom-2 right-3 text-6xl font-black text-sky-200/[0.06] select-none pointer-events-none font-japanese">
            語
          </div>
          <div
            className="absolute -bottom-8 -left-6 w-44 h-24 rounded-full pointer-events-none pw-ambient-drift-alt"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(129,140,248,0.36), rgba(242,181,159,0.22) 60%, transparent 80%)',
            }}
          />
        </>
      );

    case 'twin':
      // Converging Ice Cyan + Periwinkle Horizon orbs
      return (
        <>
          <div
            className="absolute -bottom-10 left-1/4 -translate-x-1/2 w-40 h-28 rounded-full pointer-events-none pw-motif-float"
            style={{
              background:
                'radial-gradient(circle, rgba(56,189,248,0.52), rgba(94,234,212,0.3) 64%, transparent 86%)',
            }}
          />
          <div
            className="absolute -bottom-10 left-2/3 -translate-x-1/2 w-40 h-28 rounded-full pointer-events-none pw-ambient-drift-alt"
            style={{
              background:
                'radial-gradient(circle, rgba(167,139,250,0.46), rgba(242,181,159,0.24) 64%, transparent 86%)',
            }}
          />
        </>
      );

    case 'minutes':
      // Drifting Mint + Ocean Sky clouds at top & bottom borders
      return (
        <>
          <div
            className="absolute -top-9 right-2 w-48 h-24 rounded-full pointer-events-none pw-motif-float"
            style={{
              background:
                'radial-gradient(ellipse, rgba(94,234,212,0.46), rgba(56,189,248,0.28) 55%, transparent 78%)',
            }}
          />
          <div
            className="absolute -bottom-9 left-2 w-48 h-24 rounded-full pointer-events-none pw-ambient-drift-alt"
            style={{
              background:
                'radial-gradient(ellipse, rgba(129,140,248,0.42), rgba(56,189,248,0.24) 58%, transparent 80%)',
            }}
          />
        </>
      );

    case 'quiz':
      // Breathing Periwinkle + Ice Cyan concentric horizon arc
      return (
        <div
          className="absolute -inset-4 pointer-events-none pw-motif-pulse"
          style={{
            background:
              'radial-gradient(circle at 50% 105%, rgba(129,140,248,0.52) 10%, rgba(56,189,248,0.38) 28%, rgba(6,12,24,0.85) 44%, rgba(94,234,212,0.28) 52%, transparent 70%)',
          }}
        />
      );

    case 'summary':
      // Pastel Peach + Teal + Cyan multi-color aurora horizon
      return (
        <div
          className="absolute -bottom-10 left-1/2 -translate-x-1/2 w-64 h-32 rounded-full pointer-events-none pw-motif-float"
          style={{
            background:
              'radial-gradient(ellipse at 50% 60%, rgba(242,181,159,0.48) 0%, rgba(56,189,248,0.36) 52%, transparent 86%)',
          }}
        />
      );

    case 'intro':
    default:
      // Smooth Ocean Cyan + Periwinkle top & bottom aurora sweeps
      return (
        <>
          <div
            className="absolute -top-10 left-1/2 -translate-x-1/2 w-56 h-28 rounded-full pointer-events-none pw-motif-float"
            style={{
              background:
                'radial-gradient(ellipse, rgba(56,189,248,0.48), rgba(94,234,212,0.28) 58%, transparent 85%)',
            }}
          />
          <div
            className="absolute -bottom-8 -right-6 w-40 h-24 rounded-full pointer-events-none pw-ambient-drift-alt"
            style={{
              background:
                'radial-gradient(ellipse, rgba(167,139,250,0.38), rgba(242,181,159,0.24) 58%, transparent 78%)',
            }}
          />
        </>
      );
  }
};

const SLIDE_DRIFT_DELAY: Record<WrappedSlideId, string> = {
  intro: '0s',
  minutes: '-1.5s',
  quiz: '-3.1s',
  categories: '-0.9s',
  reading: '-4.2s',
  'top-media': '-2.3s',
  'pack-rip': '-4.8s',
  atmosphere: '-1.2s',
  twin: '-3.6s',
  'time-machine': '-1.9s',
  summary: '-5.1s',
};

export const WrappedHubThumb: React.FC<WrappedHubThumbProps> = React.memo(({
  slideId,
  visualStyle = 'ocean',
  title,
  subtitle,
  seen,
  onClick,
}) => {
  const styleMeta =
    WRAPPED_VISUAL_STYLES[visualStyle] || WRAPPED_VISUAL_STYLES.ocean;
  const accentColor =
    visualStyle === 'silver'
      ? '#e2e8f0'
      : slideId === 'intro' || slideId === 'summary'
        ? styleMeta.accent
        : TITLE_ACCENT[slideId];
  const driftAlt = slideId.length % 2 === 1;

  return (
    <button
      type="button"
      data-testid={`wrapped-hub-card-${slideId}`}
      onClick={onClick}
      style={{
        backgroundColor: 'rgb(var(--app-card-rgb, 15 23 42))',
      }}
      className="group relative isolate [contain:layout_style_paint] aspect-[3/4] min-h-[215px] rounded-[22px] border border-white/[0.12] hover:border-[var(--app-accent-border,rgba(255,255,255,0.32))] overflow-hidden p-4 flex flex-col justify-center items-center text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl cursor-pointer"
    >
      {/* Dynamic Theme-Matched Aurora Wash */}
      <div
        className={`absolute -inset-6 pointer-events-none ${
          driftAlt ? 'pw-ambient-drift-alt' : 'pw-ambient-drift'
        }`}
        style={{
          background: `radial-gradient(circle at 20% 18%, rgba(var(--app-accent-rgb, 56 189 248), 0.36) 0%, transparent 58%), radial-gradient(circle at 82% 84%, ${styleMeta.glowB} 0%, transparent 60%), radial-gradient(circle at 75% 20%, rgba(var(--app-accent-rgb, 129 140 248), 0.24) 0%, transparent 56%)`,
          animationDelay: SLIDE_DRIFT_DELAY[slideId],
        }}
      />

      {/* Soothing Spotify-Style Animated Motif */}
      {renderMotif(slideId)}

      {/* Optional Fluted Glass Vertical Optical Ribs */}
      {styleMeta.fluted && <div className="pw-fluted-glass" />}

      {/* Refined Soft Film Grain */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 6,
          pointerEvents: 'none',
          opacity: 0.42,
          mixBlendMode: 'soft-light',
          backgroundImage: `url("${GRAIN_DATA_URL}")`,
          backgroundSize: '150px 150px',
          backgroundRepeat: 'repeat',
        }}
      />

      {/* Center Matte Readability Shield */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(7,12,24,0.46) 0%, rgba(7,12,24,0.12) 72%, transparent 100%)',
        }}
      />

      {/* Centered Editorial Display Title + Status */}
      <div className="relative z-10 flex flex-col items-center justify-center px-2 space-y-2">
        <span
          className="text-xl sm:text-2xl font-black tracking-tight leading-[1.14] drop-shadow"
          style={{ color: accentColor }}
        >
          {title}
        </span>

        {seen ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300">
            <Check className="w-3.5 h-3.5 shrink-0 text-sky-300" />
            Story yang sudah dilihat
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 group-hover:text-white transition truncate max-w-full">
            <Play className="w-3 h-3 fill-current shrink-0 opacity-80" />
            <span className="truncate">{subtitle}</span>
          </span>
        )}
      </div>
    </button>
  );
});
