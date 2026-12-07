import React from 'react';
import { Check, Play } from 'lucide-react';
import type { WrappedSlideId } from '../lib/wrappedAnalytics';

interface WrappedHubThumbProps {
  slideId: WrappedSlideId;
  title: string;
  subtitle: string;
  seen: boolean;
  onClick: () => void;
}

const TITLE_ACCENT: Record<WrappedSlideId, string> = {
  intro: '#ff9688',
  minutes: '#d9f99d',
  quiz: '#a5b4fc',
  categories: '#93c5fd',
  reading: '#67e8f9',
  'top-media': '#ff9688',
  'pack-rip': '#a5b4fc',
  atmosphere: '#d9f99d',
  twin: '#bef264',
  'time-machine': '#a5b4fc',
  summary: '#fda4af',
};

const renderMotif = (slideId: WrappedSlideId): React.ReactNode => {
  switch (slideId) {
    case 'atmosphere':
      // Full 360° glowing thermal O-ring matching "Lokasi Mendengarkan"
      return (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, #151518 41%, #2c6d42 46%, #ff4438 52%, #22d3ee 59%, #6d28d9 66%, #151518 76%)',
          }}
        />
      );

    case 'pack-rip':
      // Holographic metallic card peeking cleanly up from bottom edge ("Kartu Artis")
      return (
        <>
          <div
            className="absolute inset-0 pointer-events-none opacity-80"
            style={{
              background:
                'radial-gradient(circle at 65% 22%, rgba(99,102,241,0.32), transparent 58%)',
            }}
          />
          <div className="absolute -bottom-5 left-5 right-5 h-16 rounded-t-xl pw-holo-foil border-t-2 border-x border-white/75 shadow-2xl pointer-events-none flex items-center justify-between px-3 pt-1">
            <span className="text-[9px] font-black tracking-widest text-zinc-900">
              PHILIA #1–5
            </span>
            <span className="text-[9px] font-mono font-black text-zinc-900">
              HOLO
            </span>
          </div>
        </>
      );

    case 'categories':
      // Glossy iridescent 3D prism/heart peeking from bottom edge ("Status Musik")
      return (
        <>
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 95%, rgba(56,189,248,0.28), transparent 60%)',
            }}
          />
          <svg
            viewBox="0 0 180 90"
            className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-36 h-20 pointer-events-none drop-shadow-xl"
          >
            <defs>
              <linearGradient id="pw-heart-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ff4c41" />
                <stop offset="45%" stopColor="#84cc16" />
                <stop offset="80%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#8b5cf6" />
              </linearGradient>
            </defs>
            <path
              d="M90 88 C45 64 20 42 20 24 C20 10 32 2 46 2 C63 2 78 13 90 27 C102 13 117 2 134 2 C148 2 160 10 160 24 C160 42 135 64 90 88 Z"
              fill="url(#pw-heart-grad)"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="2"
            />
          </svg>
        </>
      );

    case 'top-media':
      // Sharp thermal crescent waves hugging corners ("Lagu Teratas")
      return (
        <>
          <div
            className="absolute -top-10 -left-8 w-48 h-28 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 45% 45%, #f8fafc 8%, #22d3ee 28%, #84cc16 48%, #f97316 64%, #ff3d36 76%, transparent 86%)',
              transform: 'rotate(-14deg)',
            }}
          />
          <div
            className="absolute -bottom-10 -right-8 w-44 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 50% 50%, #ff4238 14%, #fb923c 38%, #84cc16 58%, #3b82f6 76%, transparent 86%)',
              transform: 'rotate(-16deg)',
            }}
          />
        </>
      );

    case 'time-machine':
      // Radiating neon hyperspace warp streaks ("Mesin Waktu")
      return (
        <svg
          viewBox="0 0 240 300"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <radialGradient id="pw-warp-bg" cx="50%" cy="50%" r="70%">
              <stop offset="0%" stopColor="#1e2257" stopOpacity="0.95" />
              <stop offset="70%" stopColor="#12142b" stopOpacity="0.98" />
              <stop offset="100%" stopColor="#0b0c18" stopOpacity="1" />
            </radialGradient>
            <linearGradient id="pw-streak" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#60a5fa" stopOpacity="0" />
              <stop offset="65%" stopColor="#67e8f9" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#e0f2fe" stopOpacity="1" />
            </linearGradient>
          </defs>
          <rect width="240" height="300" fill="url(#pw-warp-bg)" />
          <line x1="90" y1="90" x2="-20" y2="-20" stroke="url(#pw-streak)" strokeWidth="2.4" />
          <line x1="150" y1="88" x2="255" y2="-15" stroke="url(#pw-streak)" strokeWidth="2" />
          <line x1="80" y1="145" x2="-25" y2="145" stroke="url(#pw-streak)" strokeWidth="2.8" />
          <line x1="162" y1="152" x2="260" y2="155" stroke="url(#pw-streak)" strokeWidth="2.5" />
          <line x1="88" y1="205" x2="-20" y2="315" stroke="url(#pw-streak)" strokeWidth="2.2" />
          <line x1="154" y1="205" x2="255" y2="310" stroke="url(#pw-streak)" strokeWidth="3" />
          <line x1="120" y1="74" x2="120" y2="-15" stroke="url(#pw-streak)" strokeWidth="2" />
          <line x1="120" y1="226" x2="120" y2="315" stroke="url(#pw-streak)" strokeWidth="2" />
        </svg>
      );

    case 'reading':
      // Diagonal infrared ribbons + kanji watermark
      return (
        <>
          <div
            className="absolute -top-8 -right-8 w-44 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at center, #67e8f9 14%, #3b82f6 42%, #8b5cf6 68%, transparent 82%)',
              transform: 'rotate(24deg)',
            }}
          />
          <div
            className="absolute bottom-2 right-3 text-6xl font-black text-white/[0.06] select-none pointer-events-none font-japanese"
          >
            語
          </div>
          <div
            className="absolute -bottom-8 -left-6 w-40 h-20 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at center, #bef264 16%, #14b8a6 52%, transparent 82%)',
            }}
          />
        </>
      );

    case 'twin':
      // Overlapping cyan/emerald/coral plasma orbs at bottom
      return (
        <>
          <div
            className="absolute -bottom-10 left-1/4 -translate-x-1/2 w-36 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, #bef264 12%, #22d3ee 48%, #2563eb 74%, transparent 86%)',
            }}
          />
          <div
            className="absolute -bottom-10 left-2/3 -translate-x-1/2 w-36 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, #ff4238 14%, #fb923c 45%, #84cc16 70%, transparent 86%)',
            }}
          />
        </>
      );

    case 'minutes':
      // Organic lime-coral edge waves
      return (
        <>
          <div
            className="absolute -top-9 right-2 w-44 h-20 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse, #bef264 14%, #22c55e 40%, #ff4238 66%, transparent 82%)',
            }}
          />
          <div
            className="absolute -bottom-9 left-2 w-44 h-20 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse, #22d3ee 16%, #84cc16 48%, #f97316 72%, transparent 86%)',
            }}
          />
        </>
      );

    case 'quiz':
      // Deep violet/indigo concentric sonar waves
      return (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 108%, #6366f1 10%, #4f46e5 24%, #171722 36%, #818cf8 44%, #151518 62%)',
          }}
        />
      );

    case 'summary':
      // Sweeping sunrise coral-lime horizon arc
      return (
        <div
          className="absolute -bottom-10 left-1/2 -translate-x-1/2 w-60 h-28 rounded-full pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 50% 60%, #fde68a 8%, #ff4238 30%, #22d3ee 58%, #3b1d8a 76%, transparent 88%)',
          }}
        />
      );

    case 'intro':
    default:
      // Liquid thermal drip from top edge
      return (
        <>
          <div
            className="absolute -top-10 left-1/2 -translate-x-1/2 w-52 h-24 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse, #67e8f9 14%, #84cc16 38%, #f97316 62%, #ff3d36 76%, transparent 88%)',
            }}
          />
          <div
            className="absolute -bottom-8 -right-6 w-36 h-20 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse, #f43f5e 16%, #8b5cf6 56%, transparent 82%)',
            }}
          />
        </>
      );
  }
};

export const WrappedHubThumb: React.FC<WrappedHubThumbProps> = ({
  slideId,
  title,
  subtitle,
  seen,
  onClick,
}) => {
  const accentColor = TITLE_ACCENT[slideId];

  return (
    <button
      type="button"
      data-testid={`wrapped-hub-card-${slideId}`}
      onClick={onClick}
      className="group relative aspect-[3/4] min-h-[215px] rounded-[22px] bg-[#151518] border border-white/[0.08] hover:border-white/30 overflow-hidden p-4 flex flex-col justify-center items-center text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl cursor-pointer"
    >
      {/* Bespoke Graphic Thermal Motif */}
      {renderMotif(slideId)}

      {/* Subtle classic analog grain over card motif */}
      <div className="pw-film-grain" />

      {/* Center Vignette ensuring crisp high-contrast typography */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(18,18,22,0.52) 0%, rgba(18,18,22,0.12) 70%, transparent 100%)',
        }}
      />

      {/* Centered Display Title + Status (Spotify Wrapped 2026 Hub Style) */}
      <div className="relative z-10 flex flex-col items-center justify-center px-2 space-y-2">
        <span
          className="text-xl sm:text-2xl font-black tracking-tight leading-[1.12] drop-shadow"
          style={{ color: accentColor }}
        >
          {title}
        </span>

        {seen ? (
          <span
            className="inline-flex items-center gap-1 text-[11px] font-semibold opacity-90"
            style={{ color: accentColor }}
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            Story yang sudah dilihat
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 group-hover:text-white transition truncate max-w-full">
            <Play className="w-3 h-3 fill-current shrink-0 opacity-75" />
            <span className="truncate">{subtitle}</span>
          </span>
        )}
      </div>
    </button>
  );
};
