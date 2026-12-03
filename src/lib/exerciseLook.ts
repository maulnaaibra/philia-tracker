export interface ExerciseLook {
  bgUrl: string;
  bgOpacity: number;
  fontFamily: string;
  fontSize: number;
  accent: string;
  blur: number;
}

export const DEFAULT_LOOK: ExerciseLook = {
  bgUrl: '',
  bgOpacity: 0.35,
  fontFamily: 'inherit',
  fontSize: 16,
  accent: '#ec4899',
  blur: 0,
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

export function saveLook(look: ExerciseLook): void {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    // abaikan
  }
}
