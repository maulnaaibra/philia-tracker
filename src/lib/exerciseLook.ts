export interface ExerciseLook {
  bgUrl: string;
  bgOpacity: number;
  fontFamily: string;
  fontSize: number;
  accent: string;
  blur: number;
  cardOpacity: number;
  cardBlur: number;
}

export const DEFAULT_LOOK: ExerciseLook = {
  bgUrl: '',
  bgOpacity: 0.35,
  fontFamily: 'inherit',
  fontSize: 16,
  accent: '#ec4899',
  blur: 0,
  cardOpacity: 0.82,
  cardBlur: 0,
};

export const LOOK_KEY = 'philia_exercise_look_v1';

export const FONT_OPTIONS: Array<{ id: string; label: string; stack: string }> = [
  { id: 'inherit', label: 'Default Philia', stack: 'inherit' },
  {
    id: 'inter',
    label: 'Inter / Sans',
    stack: "Inter, 'Segoe UI', system-ui, sans-serif",
  },
  {
    id: 'noto-serif-jp',
    label: 'Noto Serif JP',
    stack: "'Noto Serif JP', 'Yu Mincho', serif",
  },
  {
    id: 'noto-sans-jp',
    label: 'Noto Sans JP',
    stack: "'Noto Sans JP', 'Yu Gothic', sans-serif",
  },
  {
    id: 'mono',
    label: 'Mono (terminal)',
    stack: "ui-monospace, 'Cascadia Code', 'SF Mono', monospace",
  },
  {
    id: 'rounded',
    label: 'Rounded',
    stack: "'Nunito', 'Quicksand', 'Segoe UI', sans-serif",
  },
];

export function loadLook(): ExerciseLook {
  try {
    const raw = localStorage.getItem(LOOK_KEY);
    if (!raw) return { ...DEFAULT_LOOK };
    const parsed = JSON.parse(raw) as Partial<ExerciseLook>;
    return { ...DEFAULT_LOOK, ...parsed };
  } catch {
    return { ...DEFAULT_LOOK };
  }
}

export function saveLook(look: ExerciseLook): boolean {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look));
    return true;
  } catch {
    return false;
  }
}

/** Kompres foto background jadi data URL kecil (biar muat di localStorage). */
export async function compressBackground(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak didukung');
  ctx.drawImage(bitmap, 0, 0, width, height);
  let quality = 0.82;
  let dataUrl = canvas.toDataURL('image/webp', quality);
  // target < 1.2 MB supaya aman di localStorage
  while (dataUrl.length > 1_600_000 && quality > 0.45) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL('image/webp', quality);
  }
  return dataUrl;
}
