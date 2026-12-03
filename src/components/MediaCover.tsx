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

/** Deteksi aplikasi/situs sumber sesi dan tampilkan logonya. */
function detectAppIconSrc(
  title: string,
  source?: string,
  category?: string
): string | null {
  const hay = `${title} ${source ?? ''}`.toLowerCase();
  const local = (file: string) =>
    `${import.meta.env.BASE_URL}app-icons/${file}`;
  const favicon = (domain: string) =>
    `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;

  if (hay.includes('fushi')) return local('fushi.png');
  if (hay.includes('yatsu')) return local('yatsu.png');
  if (hay.includes('anki')) return local('anki.png');
  if (hay.includes('wanikani')) return favicon('wanikani.com');
  if (hay.includes('bunpro')) return favicon('bunpro.jp');
  if (hay.includes('jpdb')) return favicon('jpdb.io');
  if (hay.includes('migaku')) return favicon('migaku.com');
  if (hay.includes('spotify')) return local('spotify.svg');
  if (hay.includes('youtube')) return local('youtube.svg');
  if (hay.includes('netflix')) return local('netflix.svg');
  if (hay.includes('mpv')) return local('mpv.svg');
  if (hay.includes('vlc') || hay.includes('potplayer')) return local('vlc.svg');
  if (hay.includes('steam')) return local('steam.svg');
  if (hay.includes('firefox')) return local('firefox.svg');
  if (hay.includes('brave')) return local('brave.svg');
  if (hay.includes('chrome')) return local('chrome.svg');
  if (hay.includes('manatan')) return favicon('manatan.com');
  if (hay.includes('mangadex')) return favicon('mangadex.org');
  if (hay.includes('bettermelon')) return favicon('bettermelon.ru');
  if (hay.includes('anoboy')) return favicon('anoboy.at');
  if (hay.includes('epub.moe')) return favicon('epub.moe');
  if (hay.includes('ttsu')) return favicon('reader.ttsu.app');
  // Sesi kategori "study" di Philia praktis selalu dari Anki
  // (judulnya bisa "Syncing...", "Adding...", nama deck, dll).
  if (category === 'study') return local('anki.png');
  return null;
}

export const MediaCover: React.FC<MediaCoverProps> = ({
  title,
  category,
  coverImage,
  source,
  className = 'w-12 h-16 rounded-xl',
}) => {
  const appIconSrc = detectAppIconSrc(title, source, category);
  if (appIconSrc) {
    return (
      <div
        className={`relative overflow-hidden shrink-0 bg-white border border-slate-200 shadow-xs ${className}`}
      >
        <img
          src={appIconSrc}
          alt={title}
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
