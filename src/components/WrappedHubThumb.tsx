import React from 'react';
import { Check, Play } from 'lucide-react';
import {
  WRAPPED_VISUAL_STYLES,
  type WrappedSlideId,
  type WrappedVisualStyle,
} from '../lib/wrappedAnalytics';

interface WrappedHubThumbProps {
  slideId: WrappedSlideId;
  visualStyle?: WrappedVisualStyle;
  title: string;
  subtitle: string;
  seen: boolean;
  onClick: () => void;
}

const TITLE_ACCENT: Record<WrappedSlideId, string> = {
  intro: '#f1f5f9',
  minutes: '#d8e3d8',
  quiz: '#cbd5e1',
  categories: '#e5d4df',
  reading: '#cfe4ea',
  'top-media': '#f3d9d4',
  'pack-rip': '#e2e8f0',
  atmosphere: '#dbe6de',
  twin: '#d0e2df',
  'time-machine': '#cbd5f5',
  summary: '#ead8cc',
};

const renderMotif = (slideId: WrappedSlideId): React.ReactNode => {
  switch (slideId) {
    case 'atmosphere':
      // Soft smoked-indigo & slate misty O-ring (calm matte chiaroscuro)
      return (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, #0b0c10 42%, rgba(58,72,96,0.42) 52%, rgba(92,108,136,0.28) 58%, #0b0c10 72%)',
          }}
        />
      );

    case 'pack-rip':
      // Brushed dark titanium & silver foil collector card peeking cleanly from bottom edge
      return (
        <>
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 55% 25%, rgba(71,85,105,0.28), transparent 64%)',
            }}
          />
          <div
            className="absolute -bottom-5 left-5 right-5 h-16 rounded-t-xl border-t border-x border-white/30 shadow-2xl pointer-events-none flex items-center justify-between px-3 pt-1"
            style={{
              background:
                'linear-gradient(125deg, #27272a 0%, #52525b 42%, #d4d4d8 64%, #3f3f46 100%)',
            }}
          >
            <span className="text-[9px] font-black tracking-widest text-white">
              PHILIA #1–5
            </span>
            <span className="text-[9px] font-mono font-bold text-zinc-200">
              TITANIUM
            </span>
          </div>
        </>
      );

    case 'categories':
      // Smoked plum-rose glass heart emblem peeking from bottom edge
      return (
        <>
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 95%, rgba(88,52,74,0.34), transparent 62%)',
            }}
          />
          <svg
            viewBox="0 0 180 90"
            className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-36 h-20 pointer-events-none opacity-85"
          >
            <defs>
              <linearGradient
                id="pw-muted-heart-grad"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#4c2c3d" />
                <stop offset="50%" stopColor="#7a4c62" />
                <stop offset="100%" stopColor="#465573" />
              </linearGradient>
            </defs>
            <path
              d="M90 88 C45 64 20 42 20 24 C20 10 32 2 46 2 C63 2 78 13 90 27 C102 13 117 2 134 2 C148 2 160 10 160 24 C160 42 135 64 90 88 Z"
              fill="url(#pw-muted-heart-grad)"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1.5"
            />
          </svg>
        </>
      );

    case 'top-media':
      // Soft smoked-crimson & charcoal velvet chiaroscuro arcs at corners
      return (
        <>
          <div
            className="absolute -top-10 -left-8 w-48 h-28 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 45% 45%, rgba(168,108,104,0.42) 0%, rgba(92,52,58,0.28) 52%, transparent 82%)',
              transform: 'rotate(-14deg)',
            }}
          />
          <div
            className="absolute -bottom-10 -right-8 w-44 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 50% 50%, rgba(92,108,136,0.34) 0%, rgba(44,54,78,0.22) 55%, transparent 84%)',
              transform: 'rotate(-16deg)',
            }}
          />
        </>
      );

    case 'time-machine':
      // Quiet midnight cosmos + delicate muted silver-slate radial streaks
      return (
        <svg
          viewBox="0 0 240 300"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <radialGradient id="pw-warp-calm" cx="50%" cy="50%" r="72%">
              <stop offset="0%" stopColor="#14182a" stopOpacity="0.95" />
              <stop offset="72%" stopColor="#0d0f18" stopOpacity="0.98" />
              <stop offset="100%" stopColor="#090a0e" stopOpacity="1" />
            </radialGradient>
            <linearGradient id="pw-streak-calm" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#64748b" stopOpacity="0" />
              <stop offset="70%" stopColor="#94a3b8" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#cbd5e1" stopOpacity="0.7" />
            </linearGradient>
          </defs>
          <rect width="240" height="300" fill="url(#pw-warp-calm)" />
          <line x1="90" y1="90" x2="-20" y2="-20" stroke="url(#pw-streak-calm)" strokeWidth="1.5" />
          <line x1="150" y1="88" x2="255" y2="-15" stroke="url(#pw-streak-calm)" strokeWidth="1.4" />
          <line x1="80" y1="145" x2="-25" y2="145" stroke="url(#pw-streak-calm)" strokeWidth="1.6" />
          <line x1="162" y1="152" x2="260" y2="155" stroke="url(#pw-streak-calm)" strokeWidth="1.5" />
          <line x1="88" y1="205" x2="-20" y2="315" stroke="url(#pw-streak-calm)" strokeWidth="1.4" />
          <line x1="154" y1="205" x2="255" y2="310" stroke="url(#pw-streak-calm)" strokeWidth="1.8" />
        </svg>
      );

    case 'reading':
      // Calm smoked slate-cyan corner mist + subtle kanji 語 watermark
      return (
        <>
          <div
            className="absolute -top-8 -right-8 w-44 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(84,126,144,0.34), transparent 76%)',
              transform: 'rotate(22deg)',
            }}
          />
          <div className="absolute bottom-2 right-3 text-6xl font-black text-white/[0.045] select-none pointer-events-none font-japanese">
            語
          </div>
          <div
            className="absolute -bottom-8 -left-6 w-40 h-20 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(64,104,108,0.28), transparent 78%)',
            }}
          />
        </>
      );

    case 'twin':
      // Deep fjord slate-teal Horizon twin orbs
      return (
        <>
          <div
            className="absolute -bottom-10 left-1/4 -translate-x-1/2 w-36 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(68,120,124,0.42), rgba(28,54,64,0.24) 64%, transparent 86%)',
            }}
          />
          <div
            className="absolute -bottom-10 left-2/3 -translate-x-1/2 w-36 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(110,96,136,0.38), rgba(46,42,68,0.22) 64%, transparent 86%)',
            }}
          />
        </>
      );

    case 'minutes':
      // Muted sage-slate mist clouds
      return (
        <>
          <div
            className="absolute -top-9 right-2 w-44 h-20 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse, rgba(96,120,104,0.34), transparent 78%)',
            }}
          />
          <div
            className="absolute -bottom-9 left-2 w-44 h-20 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse, rgba(72,96,112,0.32), transparent 80%)',
            }}
          />
        </>
      );

    case 'quiz':
      // Smoked violet-slate concentric arc
      return (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 108%, rgba(92,98,148,0.42) 10%, rgba(56,60,96,0.3) 26%, #0b0c10 42%, rgba(74,80,122,0.2) 48%, #0b0c10 66%)',
          }}
        />
      );

    case 'summary':
      // Smoked espresso & warm bronze subtle bottom arc
      return (
        <div
          className="absolute -bottom-10 left-1/2 -translate-x-1/2 w-60 h-28 rounded-full pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 50% 60%, rgba(164,126,92,0.36) 0%, rgba(96,72,56,0.22) 55%, transparent 86%)',
          }}
        />
      );

    case 'intro':
    default:
      // Quiet graphite mist top & bottom
      return (
        <>
          <div
            className="absolute -top-10 left-1/2 -translate-x-1/2 w-52 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse, rgba(116,134,158,0.34), rgba(44,54,72,0.18) 60%, transparent 85%)',
            }}
          />
          <div
            className="absolute -bottom-8 -right-6 w-36 h-20 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse, rgba(108,82,98,0.26), transparent 78%)',
            }}
          />
        </>
      );
  }
};

const SLIDE_DRIFT_DELAY: Record<WrappedSlideId, string> = {
  intro: '0s',
  minutes: '-2.1s',
  quiz: '-4.4s',
  categories: '-1.3s',
  reading: '-5.6s',
  'top-media': '-3.2s',
  'pack-rip': '-6.5s',
  atmosphere: '-1.8s',
  twin: '-4.9s',
  'time-machine': '-2.7s',
  summary: '-7.1s',
};

export const WrappedHubThumb: React.FC<WrappedHubThumbProps> = ({
  slideId,
  visualStyle = 'velvet',
  title,
  subtitle,
  seen,
  onClick,
}) => {
  const styleMeta =
    WRAPPED_VISUAL_STYLES[visualStyle] || WRAPPED_VISUAL_STYLES.velvet;
  const accentColor =
    visualStyle === 'noir'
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
      style={{ backgroundColor: styleMeta.bg }}
      className="group relative aspect-[3/4] min-h-[215px] rounded-[22px] border border-white/[0.1] hover:border-white/28 overflow-hidden p-4 flex flex-col justify-center items-center text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl cursor-pointer"
    >
      {/* Selected Color Preset Animated Ambient Chiaroscuro Layer */}
      <div
        className={`absolute -inset-6 pointer-events-none ${
          driftAlt ? 'pw-ambient-drift-alt' : 'pw-ambient-drift'
        }`}
        style={{
          background: `radial-gradient(circle at 22% 18%, ${styleMeta.glowA} 0%, transparent 60%), radial-gradient(circle at 82% 84%, ${styleMeta.glowB} 0%, transparent 62%)`,
          animationDelay: SLIDE_DRIFT_DELAY[slideId],
        }}
      />

      {/* Muted Dark Chiaroscuro Motif */}
      {renderMotif(slideId)}

      {/* Optional Fluted Glass Vertical Optical Ribs */}
      {styleMeta.fluted && <div className="pw-fluted-glass" />}

      {/* Steady Fine Denoise / Stipple Film Grain */}
      <div className="pw-denoise-grain" />

      {/* Center Vignette ensuring crisp calm typography */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(10,11,14,0.45) 0%, rgba(10,11,14,0.08) 72%, transparent 100%)',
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
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400">
            <Check className="w-3.5 h-3.5 shrink-0 text-zinc-300" />
            Story yang sudah dilihat
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 group-hover:text-zinc-200 transition truncate max-w-full">
            <Play className="w-3 h-3 fill-current shrink-0 opacity-75" />
            <span className="truncate">{subtitle}</span>
          </span>
        )}
      </div>
    </button>
  );
};
