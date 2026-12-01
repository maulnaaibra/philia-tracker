export interface AvatarFrame {
  id: string;
  label: string;
  className: string;
  emoji?: string;
}

/** Bingkai avatar gratis untuk semua member terdaftar. */
export const AVATAR_FRAMES: AvatarFrame[] = [
  { id: 'aurora', label: 'Aurora', className: 'frame-aurora' },
  { id: 'gold', label: 'Gold Legend', className: 'frame-gold' },
  { id: 'sakura', label: 'Sakura', className: 'frame-sakura', emoji: '🌸' },
  { id: 'neon', label: 'Neon Blue', className: 'frame-neon' },
  { id: 'blood', label: 'Blood Moon', className: 'frame-blood' },
  { id: 'angel', label: 'Angel', className: 'frame-angel', emoji: '😇' },
  { id: 'demon', label: 'Demon', className: 'frame-demon', emoji: '😈' },
  { id: 'cat', label: 'Cat Ears', className: 'frame-cat', emoji: '🐱' },
  { id: 'fire', label: 'Blazing', className: 'frame-fire', emoji: '🔥' },
  { id: 'ice', label: 'Frost', className: 'frame-ice', emoji: '❄️' },
  { id: 'galaxy', label: 'Galaxy', className: 'frame-galaxy', emoji: '✨' },
  { id: 'rainbow', label: 'Rainbow', className: 'frame-rainbow' },
  { id: 'hearts', label: 'Heartbloom', className: 'frame-hearts', emoji: '💖' },
  { id: 'emerald', label: 'Emerald', className: 'frame-emerald' },
  { id: 'shadow', label: 'Shadow', className: 'frame-shadow' },
  { id: 'crimson', label: 'Crimson', className: 'frame-crimson' },
];

export const AVATAR_FRAME_IDS = new Set(AVATAR_FRAMES.map((f) => f.id));

export function getAvatarFrame(id?: string | null): AvatarFrame | null {
  if (!id) return null;
  return AVATAR_FRAMES.find((frame) => frame.id === id) ?? null;
}
