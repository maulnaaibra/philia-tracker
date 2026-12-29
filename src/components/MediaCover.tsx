import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Film, GraduationCap, Headphones, Tv } from 'lucide-react';
import {
  findLocalCatalogCover,
  isAnkiMedia,
  useMediaCover,
} from '../lib/mediaCovers';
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

function renderNeutralIcon(title: string, category: ImmersionCategory | string) {
  const iconClass = 'w-1/3 h-1/3 max-w-6 max-h-6 min-w-4 min-h-4 opacity-70';
  if (isAnkiMedia(title, category)) {
    return <GraduationCap className={iconClass} strokeWidth={1.6} />;
  }
  if (looksLikeLiveTvTitle(title)) {
    return <Tv className={iconClass} strokeWidth={1.6} />;
  }
  if (category === 'audio' || category === 'listening') {
    return <Headphones className={iconClass} strokeWidth={1.6} />;
  }
  if (
    category === 'manga' ||
    category === 'light_novel' ||
    category === 'book' ||
    category === 'reading'
  ) {
    return <BookOpen className={iconClass} strokeWidth={1.6} />;
  }
  return <Film className={iconClass} strokeWidth={1.6} />;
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
  const [imgErrorState, setImgErrorState] = useState<{
    src: string;
    stage: 'mq' | 'failed';
  } | null>(null);

  // Respect known catalog media (e.g. "NHKにようこそ!" / anime covers) before app/TV logos
  const hasExplicitOrCatalogCover = Boolean(
    coverImage || findLocalCatalogCover(title)
  );
  const detectedLogo = hasExplicitOrCatalogCover
    ? null
    : detectMediaLogo(title, source, category);
  // Never replace a missing media cover with a giant red YouTube logo.
  const staticLogo =
    detectedLogo && detectedLogo.label === 'YouTube' ? null : detectedLogo;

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

  const { coverUrl, hasRemoteCover } = useMediaCover(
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
        ? 'media-logo-light-plate border border-[var(--border-subtle,#333537)]'
        : 'bg-[var(--bg-elevated,#282a2c)] border border-[var(--border-subtle,#333537)]';
    return (
      <div
        ref={containerRef}
        className={`relative overflow-hidden shrink-0 flex items-center justify-center ${surfaceClass} ${className}`}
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

  const errStage =
    imgErrorState && imgErrorState.src === coverUrl ? imgErrorState.stage : null;
  const effectiveCoverSrc =
    errStage === 'mq' && coverUrl.includes('/hqdefault.jpg')
      ? coverUrl.replace('/hqdefault.jpg', '/mqdefault.jpg')
      : coverUrl;
  const showNeutralPlaceholder =
    !hasRemoteCover || errStage === 'failed' || !effectiveCoverSrc;

  if (showNeutralPlaceholder) {
    return (
      <div
        ref={containerRef}
        aria-label={title}
        className={`relative overflow-hidden shrink-0 flex items-center justify-center bg-[var(--bg-elevated,#282a2c)] border border-[var(--border-subtle,#333537)] text-[var(--text-muted,#9aa0a6)] ${className}`}
      >
        {renderNeutralIcon(title, category)}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden shrink-0 bg-[var(--bg-elevated,#282a2c)] border border-[var(--border-subtle,#333537)] ${className}`}
    >
      <img
        src={effectiveCoverSrc}
        alt={title}
        loading="lazy"
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => {
          setImgErrorState((prev) => {
            const isHq = coverUrl.includes('/hqdefault.jpg');
            if (isHq && !(prev && prev.src === coverUrl && prev.stage === 'mq')) {
              return { src: coverUrl, stage: 'mq' };
            }
            return { src: coverUrl, stage: 'failed' };
          });
        }}
        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
      />
    </div>
  );
};
