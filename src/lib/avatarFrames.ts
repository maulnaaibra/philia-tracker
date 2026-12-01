export interface AvatarFrameDecor {
  char: string;
  className: string;
}

export interface AvatarFrame {
  id: string;
  label: string;
  className: string;
  decor?: AvatarFrameDecor[];
}

/** Bingkai avatar gratis untuk semua member terdaftar. */
export const AVATAR_FRAMES: AvatarFrame[] = [
  { id: 'aurora', label: 'Aurora', className: 'frame-aurora' },
  { id: 'gold', label: 'Gold Legend', className: 'frame-gold' },
  {
    id: 'sakura',
    label: 'Sakura',
    className: 'frame-sakura',
    decor: [
      { char: '🌸', className: 'af-tl' },
      { char: '🌸', className: 'af-br' },
    ],
  },
  { id: 'neon', label: 'Neon Blue', className: 'frame-neon' },
  {
    id: 'blood',
    label: 'Blood Moon',
    className: 'frame-blood',
    decor: [
      { char: '🩸', className: 'af-tr' },
      { char: '🩸', className: 'af-bl' },
    ],
  },
  {
    id: 'angel',
    label: 'Angel',
    className: 'frame-angel',
    decor: [{ char: '😇', className: 'af-tr' }],
  },
  {
    id: 'demon',
    label: 'Demon',
    className: 'frame-demon',
    decor: [{ char: '😈', className: 'af-tr' }],
  },
  {
    id: 'cat',
    label: 'Cat Ears',
    className: 'frame-cat',
    decor: [{ char: '🐱', className: 'af-top' }],
  },
  {
    id: 'fire',
    label: 'Blazing',
    className: 'frame-fire',
    decor: [
      { char: '🔥', className: 'af-br' },
      { char: '🔥', className: 'af-bl' },
    ],
  },
  {
    id: 'ice',
    label: 'Frost',
    className: 'frame-ice',
    decor: [
      { char: '❄️', className: 'af-tr' },
      { char: '❄️', className: 'af-bl' },
    ],
  },
  {
    id: 'galaxy',
    label: 'Galaxy',
    className: 'frame-galaxy',
    decor: [
      { char: '✨', className: 'af-tr' },
      { char: '⭐', className: 'af-bl' },
    ],
  },
  { id: 'rainbow', label: 'Rainbow', className: 'frame-rainbow' },
  {
    id: 'hearts',
    label: 'Heartbloom',
    className: 'frame-hearts',
    decor: [
      { char: '💖', className: 'af-tr' },
      { char: '💕', className: 'af-bl' },
    ],
  },
  { id: 'emerald', label: 'Emerald', className: 'frame-emerald' },
  { id: 'shadow', label: 'Shadow', className: 'frame-shadow' },
  { id: 'crimson', label: 'Crimson', className: 'frame-crimson' },
  {
    id: 'angry',
    label: 'Angry',
    className: 'frame-angry',
    decor: [
      { char: '💢', className: 'af-tr af-lg' },
      { char: '❗', className: 'af-bl' },
    ],
  },
  {
    id: 'skull',
    label: "Lord of the Dead",
    className: 'frame-skull',
    decor: [{ char: '💀💀', className: 'af-bottom' }],
  },
  {
    id: 'horns',
    label: 'Horned',
    className: 'frame-horns',
    decor: [{ char: '👹', className: 'af-top' }],
  },
];

export const AVATAR_FRAME_IDS = new Set(AVATAR_FRAMES.map((f) => f.id));

export function getAvatarFrame(id?: string | null): AvatarFrame | null {
  if (!id) return null;
  return AVATAR_FRAMES.find((frame) => frame.id === id) ?? null;
}
