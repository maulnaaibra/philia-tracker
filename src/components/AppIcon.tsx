import React, { useState } from 'react';
import {
  detectMediaLogo,
  resolveSourceBadgeById,
} from '../lib/mediaLogos';

interface AppIconProps {
  processName?: string | null;
  title?: string | null;
  sizeClass?: string;
  roundedClass?: string;
}

export const AppIcon: React.FC<AppIconProps> = ({
  processName,
  title,
  sizeClass = 'w-8 h-8',
  roundedClass = 'rounded-lg',
}) => {
  const badge =
    resolveSourceBadgeById(processName) ??
    resolveSourceBadgeById(title);
  const mediaLogo = detectMediaLogo(title || '', processName || '');
  const logo = badge
    ? {
        src: badge.src,
        fallbackSrc: badge.fallbackSrc,
        label: badge.label,
        lightPlate: badge.lightPlate,
      }
    : mediaLogo;
  const hay = `${processName ?? ''} ${title ?? ''}`.toLowerCase();
  const logoKey = `${processName ?? ''}::${title ?? ''}::${logo?.src ?? ''}`;
  const [attempt, setAttempt] = useState<{ key: string; stage: 0 | 1 | 2 }>({
    key: '',
    stage: 0,
  });

  const stage = attempt.key === logoKey ? attempt.stage : 0;
  const imgSrc =
    logo && stage === 0
      ? logo.src
      : logo && stage === 1 && logo.fallbackSrc
        ? logo.fallbackSrc
        : null;

  if (logo && imgSrc) {
    const fullBleed = /app-icons\/[^/]+\.png(\?|$)/i.test(logo.src);
    const surfaceClass = fullBleed
      ? 'bg-transparent'
      : logo.lightPlate
        ? 'media-logo-light-plate border border-slate-200/90'
        : 'bg-slate-900/10 border border-slate-200/80';
    return (
      <span
        className={`${sizeClass} ${roundedClass} ${surfaceClass} flex items-center justify-center overflow-hidden shrink-0`}
      >
        <img
          src={imgSrc}
          alt={logo.label}
          loading="lazy"
          referrerPolicy="no-referrer"
          className={
            fullBleed
              ? 'w-full h-full object-cover'
              : 'w-[78%] h-[78%] object-contain'
          }
          onError={() => {
            setAttempt((prev) => {
              const prevStage = prev.key === logoKey ? prev.stage : 0;
              if (prevStage === 0 && logo.fallbackSrc) {
                return { key: logoKey, stage: 1 };
              }
              return { key: logoKey, stage: 2 };
            });
          }}
        />
      </span>
    );
  }

  if (/browser|edge|opera|vivaldi|arc|safari|web/i.test(hay)) {
    const fallbackBrowser = resolveSourceBadgeById(hay) ?? resolveSourceBadgeById('browser');
    if (fallbackBrowser) {
      return (
        <span
          className={`${sizeClass} ${roundedClass} bg-slate-900/10 border border-slate-200/80 flex items-center justify-center overflow-hidden shrink-0`}
        >
          <img
            src={fallbackBrowser.src}
            alt={fallbackBrowser.label}
            className="w-[78%] h-[78%] object-contain"
          />
        </span>
      );
    }
  }

  const letters = (processName || title || '?')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase();

  return (
    <span
      className={`${sizeClass} ${roundedClass} flex items-center justify-center text-[10px] font-extrabold shrink-0 border border-white/20`}
      style={{ backgroundColor: '#1e293b', color: '#e2e8f0' }}
    >
      {letters || '?'}
    </span>
  );
};
