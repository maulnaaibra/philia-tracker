import React, { useState } from 'react';
import { detectMediaLogo } from '../lib/mediaLogos';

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
  const logo = detectMediaLogo(title || '', processName || '');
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
    const surfaceClass = logo.lightPlate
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
          className="w-[78%] h-[78%] object-contain"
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

  if (hay.includes('edge')) {
    return (
      <span
        className={`${sizeClass} ${roundedClass} flex items-center justify-center text-[10px] font-extrabold shrink-0 border border-white/20`}
        style={{ backgroundColor: '#0ea5e9', color: '#ffffff' }}
      >
        E
      </span>
    );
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
