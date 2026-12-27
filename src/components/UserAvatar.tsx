import React, { useState } from 'react';
import { getAvatarFrame } from '../lib/avatarFrames';
import { FrameDecor } from './FrameDecor';
import { useProfilePreview } from '../lib/profilePreview';

interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  frame?: string | null;
  sizeClass?: string;
  textSizeClass?: string;
  ringClass?: string;
  roundedClass?: string;
  /** Kalau diisi, avatar bisa diklik untuk membuka preview profil. */
  profileHandle?: string | null;
}

/** Displays a user's profile picture with an optional decorative frame. */
export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  avatarUrl,
  frame,
  sizeClass = 'w-10 h-10',
  textSizeClass = 'text-xs',
  ringClass = 'border border-slate-200/90',
  roundedClass = 'rounded-full',
  profileHandle = null,
}) => {
  const preview = useProfilePreview();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanName = name.trim() || 'U';
  const initial = cleanName[0].toUpperCase();
  const normalizedUrl = avatarUrl?.trim() || null;
  const showImage = Boolean(normalizedUrl && failedSrc !== normalizedUrl);
  const frameInfo = getAvatarFrame(frame);
  const isVideo =
    Boolean(normalizedUrl) &&
    /\.(mp4|webm|ogv|ogg|m4v|mov)([?#].*)?$/i.test(normalizedUrl || '');

  const media =
    showImage && normalizedUrl ? (
      isVideo ? (
        <video
          src={normalizedUrl}
          autoPlay
          muted
          loop
          playsInline
          onError={() => setFailedSrc(normalizedUrl)}
          className={`relative z-[1] w-full h-full ${roundedClass} object-cover ${ringClass}`}
        />
      ) : (
        <img
          src={normalizedUrl}
          alt={cleanName}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(normalizedUrl)}
          className={`relative z-[1] w-full h-full ${roundedClass} object-cover ${ringClass}`}
        />
      )
    ) : (
      <span
        aria-label={cleanName}
        className={`relative z-[1] w-full h-full ${roundedClass} bg-gradient-to-br from-rose-500 to-rose-700 text-white flex items-center justify-center ${textSizeClass} font-extrabold ${ringClass}`}
      >
        {initial}
      </span>
    );

  const avatar = (
    <span
      className={`relative inline-flex items-center justify-center align-middle leading-none shrink-0 ${sizeClass} ${roundedClass}`}
    >
      {media}
      {frameInfo && (
        <span
          className={`avatar-frame-ring ${frameInfo.className} ${roundedClass}`}
          aria-hidden="true"
        />
      )}
      {frameInfo?.id && <FrameDecor frameId={frameInfo.id} />}
    </span>
  );

  if (profileHandle && preview) {
    return (
      <button
        type="button"
        title={`Lihat profil ${cleanName}`}
        onClick={(event) => {
          event.stopPropagation();
          event.preventDefault();
          preview.openProfile({
            handle: profileHandle,
            name: cleanName,
            avatarUrl: normalizedUrl,
            frame,
          });
        }}
        className="cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
      >
        {avatar}
      </button>
    );
  }

  return avatar;
};
