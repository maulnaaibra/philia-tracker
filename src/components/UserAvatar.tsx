import React, { useState } from 'react';

interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  sizeClass?: string;
  textSizeClass?: string;
  ringClass?: string;
  roundedClass?: string;
}

/** Displays a user's profile picture with no-referrer policy and an initial-letter fallback on missing or broken URLs. */
export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  avatarUrl,
  sizeClass = 'w-10 h-10',
  textSizeClass = 'text-xs',
  ringClass = 'border border-slate-200/90',
  roundedClass = 'rounded-full',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanName = name.trim() || 'U';
  const initial = cleanName[0].toUpperCase();
  const normalizedUrl = avatarUrl?.trim() || null;
  const showImage = Boolean(normalizedUrl && failedSrc !== normalizedUrl);
  const isVideo =
    Boolean(normalizedUrl) &&
    /\.(mp4|webm|ogv|ogg|m4v|mov)([?#].*)?$/i.test(normalizedUrl || '');

  if (showImage && normalizedUrl) {
    if (isVideo) {
      return (
        <video
          src={normalizedUrl}
          autoPlay
          muted
          loop
          playsInline
          onError={() => setFailedSrc(normalizedUrl)}
          className={`${sizeClass} ${roundedClass} object-cover shrink-0 ${ringClass}`}
        />
      );
    }
    return (
      <img
        src={normalizedUrl}
        alt={cleanName}
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(normalizedUrl)}
        className={`${sizeClass} ${roundedClass} object-cover shrink-0 ${ringClass}`}
      />
    );
  }

  return (
    <div
      aria-label={cleanName}
      className={`${sizeClass} ${roundedClass} bg-gradient-to-br from-rose-500 to-rose-700 text-white flex items-center justify-center ${textSizeClass} font-extrabold shrink-0 ${ringClass}`}
    >
      {initial}
    </div>
  );
};
