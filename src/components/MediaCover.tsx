import React, { useEffect, useRef, useState } from 'react';
import { findLocalCatalogCover, useMediaCover } from '../lib/mediaCovers';
import {
  detectMediaLogo,
  looksLikeLiveTvTitle,
  resolveDynamicIptvLogo,
} from '../lib/mediaLogos';
import type { ImmersionCategory } from '../types';

interface MediaCoverProps {
  title: string;
  category: ImmersionCategory | string;
  coverImage?: string;
  source?: string;
  className?: string;
}

export const MediaCover: React.FC<MediaCoverProps> = ({
  title,
  category,
  coverImage,
  source,
  className = 'w-12 h-16 rounded-xl',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(
    () => Boolean(coverImage) || typeof IntersectionObserver === 'undefined'
  );
  const [dynamicTvState, setDynamicTvState] = useState<{
    title: string;
    url: string | null;
  }>({ title: '', url: null });
  const [logoAttempt, setLogoAttempt] = useState<{
    key: string;
    stage: 0 | 1 | 2;
  }>({ key: '', stage: 0 });

  // Respect known catalog media (e.g. "NHKにようこそ!" / anime covers) before app/TV logos
  const hasExplicitOrCatalogCover = Boolean(
    coverImage || findLocalCatalogCover(title)
  );
  const staticLogo = hasExplicitOrCatalogCover
    ? null
    : detectMediaLogo(title, source, category);

  const dynamicTvLogoUrl =
    dynamicTvState.title === title ? dynamicTvState.url : null;
  const activeLogo =
    staticLogo ??
    (dynamicTvLogoUrl
      ? {
          src: dynamicTvLogoUrl,
          label: title,
          kind: 'tv' as const,
          lightPlate: true,
        }
      : null);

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

  useEffect(() => {
    if (!inView || staticLogo || hasExplicitOrCatalogCover || !looksLikeLiveTvTitle(title)) {
      return;
    }
    let active = true;
    void resolveDynamicIptvLogo(title).then((url) => {
      if (active) {
        setDynamicTvState({ title, url });
      }
    });
    return () => {
      active = false;
    };
  }, [inView, staticLogo, hasExplicitOrCatalogCover, title]);

  const { coverUrl, fallbackUrl, hasRemoteCover } = useMediaCover(
    title,
    category,
    inView,
    coverImage,
    source
  );

  const logoKey = `${title}::${activeLogo?.src ?? ''}`;
  const currentStage = logoAttempt.key === logoKey ? logoAttempt.stage : 0;

  let effectiveLogoSrc: string | null = null;
  if (activeLogo) {
    if (currentStage === 0) {
      effectiveLogoSrc = activeLogo.src;
    } else if (currentStage === 1 && activeLogo.fallbackSrc) {
      effectiveLogoSrc = activeLogo.fallbackSrc;
    }
  }

  // Real artwork (catalog, embedded og:image/thumb, YouTube i.ytimg, Spotify oEmbed,
  // iTunes 600px music/podcast cover, AniList poster) ALWAYS wins over generic app logos!
  if (!hasRemoteCover && activeLogo && effectiveLogoSrc) {
    const fullBleed = /app-icons\/[^/]+\.png(\?|$)/i.test(effectiveLogoSrc);
    const surfaceClass = fullBleed
      ? 'bg-transparent'
      : activeLogo.lightPlate
        ? 'media-logo-light-plate border border-slate-200/90'
        : 'bg-[var(--bg-surface,#1e1f20)]/5 border border-slate-200/70';
    return (
      <div
        ref={containerRef}
        className={`relative overflow-hidden shrink-0 flex items-center justify-center shadow-xs ${surfaceClass} ${className}`}
      >
        <img
          src={effectiveLogoSrc}
          alt={activeLogo.label || title}
          loading="lazy"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => {
            setLogoAttempt((prev) => {
              const prevStage = prev.key === logoKey ? prev.stage : 0;
              if (prevStage === 0 && activeLogo.fallbackSrc) {
                return { key: logoKey, stage: 1 };
              }
              return { key: logoKey, stage: 2 };
            });
          }}
          className={
            fullBleed
              ? 'w-full h-full object-cover'
              : 'w-full h-full object-contain p-1'
          }
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden shrink-0 bg-slate-100 border border-slate-200 shadow-xs ${className}`}
    >
      <img
        src={coverUrl}
        alt={title}
        loading="lazy"
        draggable={false}
        referrerPolicy="no-referrer"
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
