import React from 'react';

interface PhiliaLogoProps {
  /** Ukuran, contoh: `w-8 h-8` (lebar & tinggi wajib diisi). */
  className?: string;
  alt?: string;
  /** Tampilkan bayangan lembut di sekitar logo. */
  withShadow?: boolean;
}

/** Logo Philia Tracker (gradien biru–cyan, kanji 愛問). */
export const PhiliaLogo: React.FC<PhiliaLogoProps> = ({
  className = 'w-8 h-8',
  alt = 'Philia Tracker',
  withShadow = true,
}) => (
  <img
    src={`${import.meta.env.BASE_URL}philia-logo.svg`}
    alt={alt}
    draggable={false}
    className={`${className} max-w-none shrink-0 rounded-xl object-cover ${
      withShadow ? 'shadow-sm shadow-sky-500/30' : ''
    }`}
  />
);
