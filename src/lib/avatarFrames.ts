export interface AvatarFrame {
  id: string;
  label: string;
  className: string;
}

/** Bingkai avatar gratis untuk semua member terdaftar. */
export const AVATAR_FRAMES: AvatarFrame[] = [
  { id: 'aurora', label: 'Aurora', className: 'frame-aurora' },
  { id: 'gold', label: 'Gold Legend', className: 'frame-gold' },
  { id: 'sakura', label: 'Sakura', className: 'frame-sakura' },
  { id: 'neon', label: 'Neon Blue', className: 'frame-neon' },
  { id: 'blood', label: 'Blood Moon', className: 'frame-blood' },
  { id: 'angel', label: 'Angel', className: 'frame-angel' },
  { id: 'demon', label: 'Demon', className: 'frame-demon' },
  { id: 'cat', label: 'Cat Ears', className: 'frame-cat' },
  { id: 'fire', label: 'Blazing', className: 'frame-fire' },
  { id: 'ice', label: 'Frost', className: 'frame-ice' },
  { id: 'galaxy', label: 'Galaxy', className: 'frame-galaxy' },
  { id: 'rainbow', label: 'Rainbow', className: 'frame-rainbow' },
  { id: 'hearts', label: 'Heartbloom', className: 'frame-hearts' },
  { id: 'emerald', label: 'Emerald', className: 'frame-emerald' },
  { id: 'shadow', label: 'Shadow', className: 'frame-shadow' },
  { id: 'crimson', label: 'Crimson', className: 'frame-crimson' },
  { id: 'angry', label: 'Angry', className: 'frame-angry' },
  { id: 'skull', label: 'Lord of the Dead', className: 'frame-skull' },
  { id: 'horns', label: 'Horned', className: 'frame-horns' },
];

export const AVATAR_FRAME_IDS = new Set(AVATAR_FRAMES.map((f) => f.id));

export function getAvatarFrame(id?: string | null): AvatarFrame | null {
  if (!id) return null;
  return AVATAR_FRAMES.find((frame) => frame.id === id) ?? null;
}
