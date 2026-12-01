import React from 'react';

interface AppIconProps {
  processName?: string | null;
  title?: string | null;
  sizeClass?: string;
  roundedClass?: string;
}

interface IconInfo {
  img?: string;
  letter: string;
  bg: string;
  fg: string;
}

const SITE_FAVICONS: Array<[RegExp, string]> = [
  [/manatan/, 'manatan.com'],
  [/mangadex/, 'mangadex.org'],
  [/bettermelon/, 'bettermelon.ru'],
  [/anoboy/, 'anoboy.at'],
  [/epub\.moe/, 'epub.moe'],
  [/ttsu/, 'reader.ttsu.app'],
  [/animelon/, 'animelon.com'],
  [/crunchyroll/, 'crunchyroll.com'],
  [/bilibili/, 'bilibili.com'],
  [/syosetu|syosetsu/, 'syosetu.com'],
  [/kakuyomu/, 'kakuyomu.jp'],
  [/nhk/, 'nhk.or.jp'],
  [/abema/, 'abema.tv'],
  [/cinejoy/, 'cinejoy.id'],
];

function resolveIcon(processName?: string | null, title?: string | null): IconInfo {
  const hay = `${processName ?? ''} ${title ?? ''}`.toLowerCase();
  const icon = (file: string): IconInfo => ({
    img: `${import.meta.env.BASE_URL}app-icons/${file}`,
    letter: '',
    bg: '#ffffff',
    fg: '#0f172a',
  });

  if (hay.includes('fushi')) return icon('fushi.png');
  if (hay.includes('yatsu')) return icon('yatsu.png');
  if (hay.includes('anki')) return icon('anki.png');
  if (hay.includes('mpv')) return icon('mpv.svg');
  if (hay.includes('vlc') || hay.includes('potplayer'))
    return icon('vlc.svg');
  if (hay.includes('firefox')) return icon('firefox.svg');
  if (hay.includes('brave')) return icon('brave.svg');
  if (hay.includes('chrome')) return icon('chrome.svg');
  if (hay.includes('steam')) return icon('steam.svg');
  if (hay.includes('netflix')) return icon('netflix.svg');
  if (hay.includes('youtube')) return icon('youtube.svg');

  for (const [pattern, domain] of SITE_FAVICONS) {
    if (pattern.test(hay)) {
      return {
        img: `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
        letter: '',
        bg: '#ffffff',
        fg: '#0f172a',
      };
    }
  }

  if (hay.includes('edge')) {
    return { letter: 'E', bg: '#0ea5e9', fg: '#ffffff' };
  }

  const letters = (processName || title || '?')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase();
  return {
    letter: letters || '?',
    bg: '#e2e8f0',
    fg: '#334155',
  };
}

export const AppIcon: React.FC<AppIconProps> = ({
  processName,
  title,
  sizeClass = 'w-8 h-8',
  roundedClass = 'rounded-lg',
}) => {
  const info = resolveIcon(processName, title);

  if (info.img) {
    return (
      <span
        className={`${sizeClass} ${roundedClass} bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0`}
      >
        <img
          src={info.img}
          alt=""
          loading="lazy"
          className="w-[70%] h-[70%] object-contain"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} ${roundedClass} flex items-center justify-center text-[10px] font-extrabold shrink-0 border border-white/20`}
      style={{ backgroundColor: info.bg, color: info.fg }}
    >
      {info.letter}
    </span>
  );
};
