import React from 'react';

interface DecorProps {
  className: string;
  children: React.ReactNode;
}

const Decor: React.FC<DecorProps> = ({ className, children }) => (
  <span className={`af-decor ${className}`} aria-hidden="true">
    {children}
  </span>
);

const Heart: React.FC<{ className: string; color: string }> = ({
  className,
  color,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" fill={color}>
      <path d="M12 21s-7-4.35-9.33-8.36C.5 9.36 2.2 5.5 5.8 5.5c2 0 3.3 1.1 4.2 2.3.9-1.2 2.2-2.3 4.2-2.3 3.6 0 5.3 3.86 3.13 7.14C19 16.65 12 21 12 21z" />
    </svg>
  </Decor>
);

const Petal: React.FC<{ className: string; color: string }> = ({
  className,
  color,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" fill={color}>
      <path d="M12 2c3 4 6 6 10 7-4 2-7 5-10 9-3-4-6-7-10-9 4-1 7-3 10-7z" opacity="0.95" />
    </svg>
  </Decor>
);

const Droplet: React.FC<{ className: string; color: string }> = ({
  className,
  color,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" fill={color}>
      <path d="M12 2c4 5.5 7 9 7 12a7 7 0 1 1-14 0c0-3 3-6.5 7-12z" />
    </svg>
  </Decor>
);

const Sparkle: React.FC<{ className: string; color: string }> = ({
  className,
  color,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" fill={color}>
      <path d="M12 1.5l2.2 7.3L21.5 11l-7.3 2.2L12 20.5l-2.2-7.3L2.5 11l7.3-2.2z" />
    </svg>
  </Decor>
);

const Snowflake: React.FC<{ className: string; color: string }> = ({
  className,
  color,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" stroke={color} strokeWidth="1.8" strokeLinecap="round">
      <path d="M12 2v20M4 6l16 12M20 6L4 18" fill="none" />
      <path d="M12 6l-2 2m2-2l2 2M12 18l-2-2m2 2l2-2" fill="none" />
    </svg>
  </Decor>
);

const Flame: React.FC<{ className: string; color: string }> = ({
  className,
  color,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" fill={color}>
      <path d="M12 2c1.5 4 5 5.5 5 9a5 5 0 0 1-10 0c0-1.7.8-3.2 2-4.6.2 2 1.2 2.8 2 3.2-.4-2.6-.4-5.6 1-7.6z" />
    </svg>
  </Decor>
);

const Halo: React.FC<{ className: string; color: string }> = ({
  className,
  color,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 10" fill="none" stroke={color} strokeWidth="2.2">
      <ellipse cx="12" cy="5" rx="10" ry="4" />
    </svg>
  </Decor>
);

const Horn: React.FC<{ className: string; color: string; flip?: boolean }> = ({
  className,
  color,
  flip,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" fill={color} transform={flip ? 'scale(-1,1)' : undefined}>
      <path d="M4 21c1-7 4-12 10-16-1 5 0 8 4 10-5 1-7 3-8 6z" />
    </svg>
  </Decor>
);

const CatEar: React.FC<{ className: string; color: string; flip?: boolean }> = ({
  className,
  color,
  flip,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" fill={color} transform={flip ? 'scale(-1,1)' : undefined}>
      <path d="M3 21L5 3l11 10z" />
      <path d="M6.5 8.5L7.2 15l5-3.6z" fill="rgba(255,255,255,0.55)" />
    </svg>
  </Decor>
);

const AngerMark: React.FC<{ className: string; color: string }> = ({
  className,
  color,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round">
      <path d="M6 6c2 0 3 1 3 3s-1 3-3 3M18 18c-2 0-3-1-3-3s1-3 3-3" />
      <path d="M6 12c0 2 1 3 3 3M18 12c0-2-1-3-3-3" />
    </svg>
  </Decor>
);

const BubbleBang: React.FC<{ className: string }> = ({ className }) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="11" r="9" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.6" />
      <path d="M8 12l-3 4 4-1z" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.6" />
      <path d="M12 5.5v7" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="12" cy="16" r="1.3" fill="#0f172a" />
    </svg>
  </Decor>
);

const Skull: React.FC<{ className: string; color: string }> = ({
  className,
  color,
}) => (
  <Decor className={className}>
    <svg viewBox="0 0 24 24" fill={color}>
      <path d="M12 2a8 8 0 0 0-8 8c0 3 1.4 4.7 3 5.8V19a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-3.2c1.6-1.1 3-2.8 3-5.8a8 8 0 0 0-8-8z" />
      <circle cx="9" cy="10" r="2" fill="#0f172a" />
      <circle cx="15" cy="10" r="2" fill="#0f172a" />
      <path d="M11 16h2v3h-2z" fill="#0f172a" opacity="0.6" />
    </svg>
  </Decor>
);

export const FrameDecor: React.FC<{ frameId: string }> = ({ frameId }) => {
  switch (frameId) {
    case 'sakura':
      return (
        <>
          <Petal className="af-tl" color="#f9a8d4" />
          <Petal className="af-br" color="#f472b6" />
        </>
      );
    case 'blood':
      return (
        <>
          <Droplet className="af-tr" color="#b91c1c" />
          <Droplet className="af-bl" color="#7f1d1d" />
        </>
      );
    case 'angel':
      return <Halo className="af-top" color="#fde68a" />;
    case 'demon':
      return (
        <>
          <Horn className="af-tl" color="#dc2626" />
          <Horn className="af-tr" color="#dc2626" flip />
        </>
      );
    case 'horns':
      return (
        <>
          <Horn className="af-tl" color="#f87171" />
          <Horn className="af-tr" color="#f87171" flip />
        </>
      );
    case 'cat':
      return (
        <>
          <CatEar className="af-tl" color="#f9a8d4" />
          <CatEar className="af-tr" color="#f9a8d4" flip />
        </>
      );
    case 'fire':
      return (
        <>
          <Flame className="af-br" color="#f97316" />
          <Flame className="af-bl" color="#ef4444" />
        </>
      );
    case 'ice':
      return (
        <>
          <Snowflake className="af-tr" color="#38bdf8" />
          <Snowflake className="af-bl" color="#7dd3fc" />
        </>
      );
    case 'galaxy':
      return (
        <>
          <Sparkle className="af-tr" color="#c4b5fd" />
          <Sparkle className="af-bl" color="#f0abfc" />
        </>
      );
    case 'hearts':
      return (
        <>
          <Heart className="af-tr" color="#fb7185" />
          <Heart className="af-bl" color="#f472b6" />
        </>
      );
    case 'angry':
      return (
        <>
          <AngerMark className="af-tr af-lg" color="#ef4444" />
          <BubbleBang className="af-bl" />
        </>
      );
    case 'skull':
      return (
        <>
          <Skull className="af-bottom" color="#e5e7eb" />
        </>
      );
    case 'gold':
      return <Sparkle className="af-tr" color="#fde047" />;
    default:
      return null;
  }
};
