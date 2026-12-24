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

/**
 * Full-bleed gradient focal positions per slide so every card feels distinct
 * without using small box-clipped oval divs or hardcoded mismatched colors.
 */
const SLIDE_COMPOSITION: Record<
  WrappedSlideId,
  { posA: string; posB: string; posC: string; angle: number }
> = {
  intro: { posA: '50% 10%', posB: '85% 92%', posC: '12% 72%', angle: 155 },
  minutes: { posA: '15% 18%', posB: '86% 80%', posC: '55% 45%', angle: 140 },
  quiz: { posA: '50% 96%', posB: '18% 20%', posC: '84% 28%', angle: 175 },
  categories: { posA: '50% 88%', posB: '16% 18%', posC: '85% 24%', angle: 165 },
  reading: { posA: '82% 16%', posB: '18% 86%', posC: '48% 50%', angle: 135 },
  'top-media': { posA: '20% 24%', posB: '82% 78%', posC: '78% 18%', angle: 148 },
  'pack-rip': { posA: '50% 22%', posB: '22% 88%', posC: '82% 82%', angle: 160 },
  atmosphere: { posA: '50% 50%', posB: '15% 15%', posC: '85% 88%', angle: 130 },
  twin: { posA: '28% 82%', posB: '74% 82%', posC: '50% 16%', angle: 170 },
  'time-machine': { posA: '50% 50%', posB: '12% 86%', posC: '88% 14%', angle: 145 },
  summary: { posA: '50% 14%', posB: '50% 92%', posC: '82% 52%', angle: 180 },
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

/**
 * Subtle, crisp full-bleed vector linework motifs tinted purely with
 * currentColor/white opacity so they harmonize with ANY visualStyle preset.
 */
const renderSubtleMotif = (
  slideId: WrappedSlideId,
  accent: string
): React.ReactNode => {
  switch (slideId) {
    case 'atmosphere':
      return (
        <svg
          viewBox="0 0 240 320"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
          aria-hidden="true"
        >
          <circle
            cx="120"
            cy="160"
            r="84"
            fill="none"
            stroke={accent}
            strokeOpacity="0.35"
            strokeWidth="1.2"
          />
          <circle
            cx="120"
            cy="160"
            r="112"
            fill="none"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1"
            strokeDasharray="4 8"
          />
        </svg>
      );

    case 'time-machine':
      return (
        <svg
          viewBox="0 0 240 320"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-40"
          aria-hidden="true"
        >
          <line x1="88" y1="110" x2="0" y2="22" stroke={accent} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="152" y1="110" x2="240" y2="22" stroke={accent} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="88" y1="210" x2="0" y2="298" stroke={accent} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="152" y1="210" x2="240" y2="298" stroke={accent} strokeOpacity="0.45" strokeWidth="1.2" />
          <circle cx="120" cy="160" r="64" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
        </svg>
      );

    case 'pack-rip':
      return (
        <div
          aria-hidden="true"
          className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[72%] h-12 rounded-xl border border-white/25 bg-white/[0.08] pointer-events-none flex items-center justify-between px-3"
        >
          <span className="text-[9px] font-bold tracking-widest text-white/85">
            PHILIA #1–5
          </span>
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: accent }}
          />
        </div>
      );

    case 'categories':
      return (
        <svg
          viewBox="0 0 180 90"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 w-24 h-12 pointer-events-none opacity-35"
          aria-hidden="true"
        >
          <path
            d="M90 82 C48 58 24 40 24 23 C24 11 35 3 49 3 C64 3 78 13 90 27 C102 13 116 3 131 3 C145 3 156 11 156 23 C156 40 132 58 90 82 Z"
            fill={accent}
            fillOpacity="0.35"
            stroke="rgba(255,255,255,0.38)"
            strokeWidth="1.5"
          />
        </svg>
      );

    case 'reading':
      return (
        <div
          aria-hidden="true"
          className="absolute bottom-3 right-4 text-6xl font-black text-white/[0.07] select-none pointer-events-none font-japanese leading-none"
        >
          語
        </div>
      );

    case 'quiz':
      return (
        <svg
          viewBox="0 0 240 320"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-40"
          aria-hidden="true"
        >
          <circle
            cx="120"
            cy="320"
            r="140"
            fill="none"
            stroke={accent}
            strokeOpacity="0.38"
            strokeWidth="1.4"
          />
          <circle
            cx="120"
            cy="320"
            r="190"
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1"
          />
        </svg>
      );

    case 'twin':
      return (
        <svg
          viewBox="0 0 240 320"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-40"
          aria-hidden="true"
        >
          <circle cx="96" cy="248" r="46" fill="none" stroke={accent} strokeOpacity="0.4" strokeWidth="1.2" />
          <circle cx="144" cy="248" r="46" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
        </svg>
      );

    case 'summary':
      return (
        <div
          aria-hidden="true"
          className="absolute inset-x-6 bottom-5 h-px pointer-events-none"
          style={{
            background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
            opacity: 0.55,
          }}
        />
      );

    default:
      return (
        <svg
          viewBox="0 0 240 320"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-30"
          aria-hidden="true"
        >
          <circle
            cx="120"
            cy="160"
            r="96"
            fill="none"
            stroke={accent}
            strokeOpacity="0.28"
            strokeWidth="1"
          />
        </svg>
      );
  }
};

export const WrappedHubThumb: React.FC<WrappedHubThumbProps> = React.memo(
  ({ slideId, visualStyle = 'ocean', title, subtitle, seen, onClick }) => {
    const styleMeta =
      WRAPPED_VISUAL_STYLES[visualStyle] || WRAPPED_VISUAL_STYLES.ocean;
    const comp = SLIDE_COMPOSITION[slideId] || SLIDE_COMPOSITION.intro;
    const driftAlt = slideId.length % 2 === 1;

    return (
      <button
        type="button"
        data-testid={`wrapped-hub-card-${slideId}`}
        onClick={onClick}
        style={{
          backgroundColor: styleMeta.bg,
          backgroundImage: `linear-gradient(${comp.angle}deg, ${styleMeta.glowA} 0%, ${styleMeta.bg} 48%, ${styleMeta.glowB} 100%)`,
        }}
        className="group relative isolate [contain:layout_style_paint] aspect-[3/4] min-h-[215px] rounded-[22px] border border-white/[0.14] hover:border-white/32 overflow-hidden p-5 flex flex-col justify-center items-center text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl cursor-pointer"
      >
        {/* Full-bleed smooth aurora wash purely from selected Wrapped preset */}
        <div
          aria-hidden="true"
          className={`absolute -inset-8 pointer-events-none ${
            driftAlt ? 'pw-ambient-drift-alt' : 'pw-ambient-drift'
          }`}
          style={{
            backgroundImage: [
              `radial-gradient(circle at ${comp.posA}, ${styleMeta.glowA} 0%, transparent 65%)`,
              `radial-gradient(circle at ${comp.posB}, ${styleMeta.glowB} 0%, transparent 64%)`,
              `radial-gradient(circle at ${comp.posC}, ${styleMeta.glowC} 0%, transparent 62%)`,
            ].join(', '),
            animationDelay: SLIDE_DRIFT_DELAY[slideId],
          }}
        />

        {/* Crisp non-clipping vector accent */}
        {renderSubtleMotif(slideId, styleMeta.accent)}

        {/* Optional Fluted Glass Vertical Optical Ribs */}
        {styleMeta.fluted && <div className="pw-fluted-glass" />}

        {/* Soft film grain */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 4,
            pointerEvents: 'none',
            opacity: 0.28,
            mixBlendMode: 'soft-light',
            backgroundImage: `url("${GRAIN_DATA_URL}")`,
            backgroundSize: '140px 140px',
            backgroundRepeat: 'repeat',
          }}
        />

        {/* Gentle center readability vignette */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            zIndex: 5,
            background:
              'radial-gradient(circle at 50% 50%, rgba(5,9,18,0.34) 0%, rgba(5,9,18,0.08) 70%, transparent 100%)',
          }}
        />

        {/* Subtle seen checkmark corner indicator */}
        {seen && (
          <span
            title="Sudah dilihat"
            style={{ color: styleMeta.accent }}
            className="absolute top-3 right-3 z-10 w-6 h-6 rounded-full bg-white/[0.12] border border-white/20 flex items-center justify-center"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.6]" />
          </span>
        )}

        {/* Centered editorial title */}
        <div className="relative z-10 flex flex-col items-center justify-center px-1.5 space-y-2">
          <span
            className="text-xl sm:text-[22px] font-black tracking-tight leading-[1.16] drop-shadow-sm"
            style={{ color: styleMeta.accent }}
          >
            {title}
          </span>

          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/75 group-hover:text-white transition line-clamp-2 max-w-[180px]">
            {!seen && (
              <Play className="w-3 h-3 fill-current shrink-0 opacity-85" />
            )}
            <span>{seen ? 'Putar ulang' : subtitle}</span>
          </span>
        </div>
      </button>
    );
  }
);
