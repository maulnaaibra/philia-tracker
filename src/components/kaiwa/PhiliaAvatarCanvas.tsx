import React, { useEffect, useState } from 'react';
import type { KaiwaMood } from '../../lib/kaiwaClient';

export type KaiwaVisualState = 'idle' | 'listening' | 'thinking' | 'speaking';

interface PhiliaAvatarCanvasProps {
  mood: KaiwaMood;
  state: KaiwaVisualState;
  energy: number; // 0..1 speaking mouth energy
}

export const PhiliaAvatarCanvas: React.FC<PhiliaAvatarCanvasProps> = ({
  mood,
  state,
  energy,
}) => {
  const [blink, setBlink] = useState(false);
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Natural autonomous blinking every 3.2–5.4s
  useEffect(() => {
    if (reducedMotion) return;
    let closeTimer = 0;
    let nextTimer = 0;
    const schedule = () => {
      const wait = 3200 + Math.random() * 2200;
      nextTimer = window.setTimeout(() => {
        setBlink(true);
        closeTimer = window.setTimeout(() => {
          setBlink(false);
          schedule();
        }, 130);
      }, wait);
    };
    schedule();
    return () => {
      window.clearTimeout(nextTimer);
      window.clearTimeout(closeTimer);
    };
  }, [reducedMotion]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setGaze({
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    });
  };

  const handlePointerLeave = () => {
    setGaze({ x: 0, y: 0 });
  };

  const mouthOpen =
    state === 'speaking' ? Math.max(0.12, Math.min(1, energy)) : 0;
  const eyeScaleY = blink ? 0.08 : mood === 'excited' ? 1.06 : 1;
  const isSmilingEyes = mood === 'happy' && !blink && state !== 'thinking';
  const pupilX = gaze.x * 3.5 + (state === 'thinking' ? 2.5 : 0);
  const pupilY = gaze.y * 2.5 + (state === 'thinking' ? -2.2 : 0);
  const headShiftY =
    state === 'speaking'
      ? -mouthOpen * 2.5
      : state === 'listening'
        ? -2
        : 0;

  const browOffsetY =
    mood === 'excited' || mood === 'curious'
      ? -3
      : mood === 'thinking'
        ? -1.5
        : mood === 'shy'
          ? 1.5
          : 0;
  const blushOpacity =
    mood === 'shy' ? 0.85 : mood === 'excited' ? 0.65 : mood === 'happy' ? 0.52 : 0.35;

  const badgeSymbol =
    state === 'thinking'
      ? '•••'
      : mood === 'excited'
        ? '✨'
        : mood === 'curious'
          ? '?'
          : mood === 'shy'
            ? '///'
            : null;

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        backgroundColor: 'var(--bg-elevated, #282a2c)',
        border: '1px solid var(--border-subtle, #333537)',
      }}
      className="relative w-full max-w-[300px] aspect-square mx-auto flex items-center justify-center select-none overflow-hidden rounded-3xl"
    >
      {/* State-reactive ambient pulse rings */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute w-56 h-56 rounded-full border transition-[transform,opacity] duration-500 ${
          state === 'listening'
            ? 'scale-105 opacity-100 animate-ping'
            : state === 'speaking'
              ? 'opacity-90'
              : 'opacity-40'
        }`}
        style={
          state === 'speaking'
            ? { transform: `scale(${1 + mouthOpen * 0.14})` }
            : state === 'listening'
              ? { animationDuration: '2.2s' }
              : undefined
        }
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute w-48 h-48 rounded-full transition-opacity duration-300 ${
          state === 'listening'
            ? 'bg-sky-400/15 opacity-100'
            : state === 'speaking'
              ? 'bg-sky-400/20 opacity-100'
              : 'bg-sky-500/8 opacity-80'
        }`}
      />

      {/* Interactive Philia Character SVG */}
      <svg
        viewBox="0 0 240 240"
        className="relative z-10 w-[88%] h-[88%] will-change-transform transition-transform duration-150 ease-out"
        style={{
          transform: `translate3d(${(gaze.x * 4).toFixed(1)}px, ${(gaze.y * 3 + headShiftY).toFixed(1)}px, 0) rotate(${(gaze.x * 1.6).toFixed(2)}deg)`,
        }}
        role="img"
        aria-label={`Avatar Philia (${mood}, ${state})`}
      >
        {/* Back hair (beige-blonde bob #DEC09E) */}
        <path
          d="M62 112 C56 156, 52 192, 66 206 C82 216, 158 216, 174 206 C188 192, 184 156, 178 112 C176 62, 154 38, 120 38 C86 38, 64 62, 62 112 Z"
          fill="#C9A882"
        />

        {/* Navy capelet shoulders with sky-blue mint trim */}
        <path
          d="M52 240 C56 202, 76 178, 120 178 C164 178, 184 202, 188 240 Z"
          fill="#1b2b44"
        />
        <path
          d="M68 202 Q120 218 172 202 L166 194 Q120 208 74 194 Z"
          fill="#38bdf8"
          opacity="0.85"
        />

        {/* Collar & yellow bow */}
        <path d="M98 182 L120 202 L142 182 L134 174 L106 174 Z" fill="#f8fafc" />
        <path d="M120 192 L106 186 L104 200 Z" fill="#fbbf24" />
        <path d="M120 192 L134 186 L136 200 Z" fill="#fbbf24" />
        <circle cx="120" cy="192" r="4" fill="#f59e0b" />

        {/* Neck */}
        <rect x="108" y="158" width="24" height="24" rx="10" fill="#FFE7D9" />

        {/* Face (bright porcelain peach #FFF1E8) */}
        <path
          d="M72 110 C72 68, 92 50, 120 50 C148 50, 168 68, 168 110 C168 148, 146 170, 120 170 C94 170, 72 148, 72 110 Z"
          fill="#FFF1E8"
        />

        {/* Soft blush cheeks */}
        <ellipse
          cx="88"
          cy="134"
          rx="11"
          ry="6"
          fill="#F6A6B2"
          opacity={blushOpacity}
          className="transition-opacity duration-300"
        />
        <ellipse
          cx="152"
          cy="134"
          rx="11"
          ry="6"
          fill="#F6A6B2"
          opacity={blushOpacity}
          className="transition-opacity duration-300"
        />

        {/* Eyebrows */}
        <path
          d={
            mood === 'curious'
              ? `M84 ${95 + browOffsetY} Q96 ${88 + browOffsetY} 107 ${94 + browOffsetY}`
              : mood === 'shy'
                ? `M84 ${98 + browOffsetY} Q95 ${94 + browOffsetY} 107 ${91 + browOffsetY}`
                : `M84 ${96 + browOffsetY} Q95 ${91 + browOffsetY} 107 ${95 + browOffsetY}`
          }
          stroke="#9E7C5A"
          strokeWidth="2.8"
          strokeLinecap="round"
          fill="none"
          className="transition-all duration-200"
        />
        <path
          d={
            mood === 'curious'
              ? `M133 ${94 + browOffsetY} Q144 ${90 + browOffsetY} 156 ${97 + browOffsetY}`
              : mood === 'shy'
                ? `M133 ${91 + browOffsetY} Q145 ${94 + browOffsetY} 156 ${98 + browOffsetY}`
                : `M133 ${95 + browOffsetY} Q145 ${91 + browOffsetY} 156 ${96 + browOffsetY}`
          }
          stroke="#9E7C5A"
          strokeWidth="2.8"
          strokeLinecap="round"
          fill="none"
          className="transition-all duration-200"
        />

        {/* Eyes */}
        {isSmilingEyes ? (
          <g stroke="#4A3222" strokeWidth="3.5" strokeLinecap="round" fill="none">
            <path d="M84 119 Q95 108 106 119" />
            <path d="M134 119 Q145 108 156 119" />
          </g>
        ) : (
          <g>
            {/* Left Eye */}
            <g transform={`translate(95 118) scale(1 ${eyeScaleY})`}>
              <ellipse cx="0" cy="0" rx="11.5" ry="13.5" fill="#ffffff" />
              <g transform={`translate(${pupilX.toFixed(1)} ${pupilY.toFixed(1)})`}>
                <ellipse cx="0" cy="0.5" rx="8.5" ry="10.5" fill="#6D4122" />
                <ellipse cx="0" cy="3" rx="6.5" ry="6" fill="#C98A3F" />
                <circle cx="0" cy="0.5" r="3.6" fill="#2A170C" />
                <circle cx="-3" cy="-4.2" r="2.8" fill="#ffffff" />
                <circle cx="3.2" cy="4.2" r="1.4" fill="#fff7ed" />
              </g>
              <path
                d="M-12 -5 Q0 -15 12 -5"
                stroke="#3A2518"
                strokeWidth="3.6"
                strokeLinecap="round"
                fill="none"
              />
            </g>
            {/* Right Eye */}
            <g transform={`translate(145 118) scale(1 ${eyeScaleY})`}>
              <ellipse cx="0" cy="0" rx="11.5" ry="13.5" fill="#ffffff" />
              <g transform={`translate(${pupilX.toFixed(1)} ${pupilY.toFixed(1)})`}>
                <ellipse cx="0" cy="0.5" rx="8.5" ry="10.5" fill="#6D4122" />
                <ellipse cx="0" cy="3" rx="6.5" ry="6" fill="#C98A3F" />
                <circle cx="0" cy="0.5" r="3.6" fill="#2A170C" />
                <circle cx="-3" cy="-4.2" r="2.8" fill="#ffffff" />
                <circle cx="3.2" cy="4.2" r="1.4" fill="#fff7ed" />
              </g>
              <path
                d="M-12 -5 Q0 -15 12 -5"
                stroke="#3A2518"
                strokeWidth="3.6"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          </g>
        )}

        {/* Half-rim delicate glasses */}
        <g stroke="#38bdf8" strokeWidth="1.6" fill="none" opacity="0.72">
          <path d="M80 120 Q95 135 110 120" />
          <path d="M130 120 Q145 135 160 120" />
          <line x1="110" y1="118" x2="130" y2="118" />
        </g>

        {/* Mouth (smooth lip-sync when speaking) */}
        {state === 'speaking' ? (
          <g transform="translate(120 148)">
            <ellipse
              cx="0"
              cy="0"
              rx={5.5 + mouthOpen * 3.5}
              ry={2.2 + mouthOpen * 7.2}
              fill="#B2565B"
            />
            <ellipse
              cx="0"
              cy={1.2 + mouthOpen * 3.5}
              rx={3.5 + mouthOpen * 2.2}
              ry={Math.max(1, mouthOpen * 2.8)}
              fill="#F29DA3"
            />
          </g>
        ) : mood === 'curious' ? (
          <circle cx="120" cy="148" r="3.5" fill="none" stroke="#8C4F4A" strokeWidth="2.4" />
        ) : mood === 'excited' ? (
          <path
            d="M111 145 Q120 157 129 145 Z"
            fill="#C76369"
            stroke="#8C4F4A"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d={
              mood === 'thinking'
                ? 'M115 148 Q120 146 125 148'
                : 'M112 146 Q120 153 128 146'
            }
            stroke="#8C4F4A"
            strokeWidth="2.5"
            strokeLinecap="round"
            fill="none"
          />
        )}

        {/* Front bangs (#DEC09E) */}
        <path
          d="M62 110 C60 58, 86 36, 120 36 C154 36, 180 58, 178 110 C172 90, 162 78, 152 74 C150 86, 144 95, 138 98 C136 82, 130 70, 122 68 C118 82, 112 94, 105 98 C102 82, 98 72, 90 70 C84 86, 76 96, 68 100 Z"
          fill="#DEC09E"
        />

        {/* White beret hat */}
        <ellipse
          cx="120"
          cy="45"
          rx="54"
          ry="17"
          transform="rotate(-7 120 45)"
          fill="#F1F5F9"
          stroke="#CBD5E1"
          strokeWidth="1.5"
        />
        <ellipse
          cx="120"
          cy="51"
          rx="42"
          ry="7"
          transform="rotate(-7 120 51)"
          fill="#E2E8F0"
        />
      </svg>

      {/* Mood / Thinking micro badge */}
      {badgeSymbol && (
        <span
          aria-hidden="true"
          style={{
            backgroundColor: 'var(--bg-surface, #1e1f20)',
            borderColor: 'var(--border-subtle, #333537)',
            color: 'var(--text-primary, #e3e3e3)',
          }}
          className="absolute top-4 right-5 z-20 px-2.5 py-1 rounded-full border text-xs font-semibold shadow-sm"
        >
          {badgeSymbol}
        </span>
      )}
    </div>
  );
};
