import React, { useEffect, useRef, useState } from 'react';
import { useMediaCover } from '../lib/mediaCovers';
import type { ImmersionCategory } from '../types';

interface MediaCoverProps {
  title: string;
  category: ImmersionCategory | string;
  coverImage?: string;
  source?: string;
  className?: string;
}

/** Deteksi aplikasi sumber sesi: Fushi / Yatsu / Anki. */
function detectAppIcon(title: string, source?: string): string | null {
  const hay = `${title} ${source ?? ''}`.toLowerCase();
  if (hay.includes('fushi')) return 'fushi';
  if (hay.includes('yatsu')) return 'yatsu';
  if (hay.includes('anki')) return 'anki';
  return null;
}

export const MediaCover: React.FC<MediaCoverProps> = ({
  title,
  category,
  coverImage,
  source,
  className = 'w-12 h-16 rounded-xl',
}) => {
  const appIcon = detectAppIcon(title, source);
  if (appIcon) {
    return (
      <div
        className={`relative overflow-hidden shrink-0 bg-white border border-slate-200 shadow-xs ${className}`}
      >
        <img
          src={`${import.meta.env.BASE_URL}app-icons/${appIcon}.png`}
          alt={appIcon}
          loading="lazy"
          className="w-full h-full object-contain p-1"
        />
      </div>
    );
  }

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(
    () => Boolean(coverImage) || typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    if (inView || !containerRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [inView]);

  const { coverUrl, fallbackUrl } = useMediaCover(
    title,
    category,
    inView,
    coverImage
  );

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden shrink-0 bg-slate-100 border border-slate-200 shadow-xs ${className}`}
    >
      <img
        src={coverUrl}
        alt={title}
        loading="lazy"
        onError={(e) => {
          if (e.currentTarget.src !== fallbackUrl) {
            e.currentTarget.src = fallbackUrl;
          }
        }}
        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
      />
      <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/[0.04] rounded-[inherit]" />
    </div>
  );
};
