import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  APPEARANCE_GLASS_PRESETS,
  BACKGROUND_PRESETS,
  compressImageToDataUrl,
  CUSTOM_THEME_PALETTES,
  DEFAULT_APPEARANCE,
  isHexColorDark,
  loadAppearanceSettings,
  normalizeHexColor,
  saveAppearanceSettings,
  subscribeAppearanceChanges,
  toggleDarkThemeMode,
  type AppearanceSettings,
  type BackgroundPresetId,
  type CustomThemePaletteMeta,
} from '../lib/appearance';
import '../styles/dashboard.css';

interface AppearanceControlsContentProps {
  compact?: boolean;
}

interface ColorSwatchFieldProps {
  label: string;
  value: string;
  fallbackHex: string;
  onChange: (nextHex: string) => void;
  onReset: () => void;
}

const ColorSwatchField: React.FC<ColorSwatchFieldProps> = ({
  label,
  value,
  fallbackHex,
  onChange,
  onReset,
}) => {
  const activeHex = value || fallbackHex;
  const [draft, setDraft] = useState(activeHex);

  useEffect(() => {
    setDraft(activeHex);
  }, [activeHex]);

  return (
    <div
      className="p-2.5 rounded-[6px] space-y-1.5 min-w-0"
      style={{
        backgroundColor: 'var(--db-surface-subtle)',
        border: '1px solid var(--db-border)',
      }}
    >
      <div className="flex items-center justify-between gap-1 text-[11px]">
        <span
          className="font-medium truncate"
          style={{ color: 'var(--db-ink-muted)' }}
        >
          {label}
        </span>
        {value ? (
          <button
            type="button"
            onClick={onReset}
            className="db-btn-text !p-0 !text-[10.5px] shrink-0"
          >
            Auto
          </button>
        ) : (
          <span className="db-faint !text-[10.5px] shrink-0">Auto</span>
        )}
      </div>
      <div className="flex items-center gap-2 min-w-0">
        <label
          className="jp-color-swatch relative w-6 h-6 rounded-[4px] overflow-hidden shrink-0 cursor-pointer"
          style={{
            backgroundColor: activeHex,
            border: '1px solid rgba(128, 128, 128, 0.35)',
          }}
          title={`Pilih ${label}`}
        >
          <input
            type="color"
            value={activeHex}
            onChange={(e) => onChange(e.target.value)}
            aria-label={`Pilih ${label}`}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </label>
        <input
          type="text"
          value={draft}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            const trimmed = raw.trim();
            if (/^#?[0-9a-fA-F]{6}$/.test(trimmed)) {
              const norm = normalizeHexColor(trimmed);
              if (norm) onChange(norm);
            }
          }}
          onBlur={() => {
            const norm = normalizeHexColor(draft);
            if (norm) {
              onChange(norm);
              setDraft(norm);
            } else {
              setDraft(activeHex);
            }
          }}
          aria-label={`Kode hex ${label}`}
          className="db-input w-full min-w-0 !h-7 !px-2 !text-xs font-mono uppercase tabular-nums"
        />
      </div>
    </div>
  );
};

function hexWithAlphaRgba(hex: string, alpha: number): string {
  const clean = normalizeHexColor(hex);
  if (!clean) return `rgba(24, 27, 33, ${alpha.toFixed(2)})`;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
}

export const AppearanceControlsContent: React.FC<
  AppearanceControlsContentProps
> = ({ compact = false }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [appearance, setAppearance] = useState<AppearanceSettings>(
    loadAppearanceSettings
  );
  const [urlDraft, setUrlDraft] = useState<string>(() => {
    const saved = loadAppearanceSettings().customImageUrl;
    return saved.startsWith('data:') ? '' : saved;
  });

  useEffect(() => {
    return subscribeAppearanceChanges((next) => {
      setAppearance(next);
    });
  }, []);

  const patchAppearance = (patch: Partial<AppearanceSettings>) => {
    setAppearance((prev) => {
      const next = { ...prev, ...patch };
      saveAppearanceSettings(next);
      return next;
    });
  };

  const handleSelectPreset = (preset: BackgroundPresetId) => {
    const isDarkPreset = preset === 'midnight-slate';
    patchAppearance({
      preset,
      darkMode: isDarkPreset,
      glassMode: true,
      customBgColor: '',
      customCardColor: '',
      customTextColor: '',
    });
  };

  const handleSelectColorPalette = (pal: CustomThemePaletteMeta) => {
    const preserveCustomImg =
      appearance.preset === 'custom' &&
      Boolean(appearance.customImageUrl.trim());
    patchAppearance({
      darkMode: pal.darkMode,
      glassMode: true,
      preset: preserveCustomImg
        ? 'custom'
        : pal.darkMode
          ? 'midnight-slate'
          : 'porcelain-clean',
      customAccentColor: pal.accentColor,
      customBgColor: pal.bgColor,
      customCardColor: pal.cardColor,
      customTextColor: pal.textColor,
    });
    toast.success(`Tema warna "${pal.name}" diterapkan.`);
  };

  const handleChangeCustomBgColor = (rawHex: string) => {
    const norm = normalizeHexColor(rawHex);
    if (!norm) {
      patchAppearance({ customBgColor: '' });
      return;
    }
    const nextDark = isHexColorDark(norm);
    const preserveCustomImg =
      appearance.preset === 'custom' &&
      Boolean(appearance.customImageUrl.trim());
    patchAppearance({
      customBgColor: norm,
      darkMode: nextDark,
      preset: preserveCustomImg
        ? 'custom'
        : nextDark
          ? 'midnight-slate'
          : 'porcelain-clean',
    });
  };

  const handleResetCustomColors = () => {
    patchAppearance({
      customAccentColor: '',
      customBgColor: '',
      customCardColor: '',
      customTextColor: '',
    });
    toast.success('Warna tema dikembalikan ke bawaan preset.');
  };

  const handleUploadWallpaper = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      patchAppearance({
        preset: 'custom',
        customImageUrl: dataUrl,
        glassMode: true,
      });
      setUrlDraft('');
      toast.success('Wallpaper kustom diterapkan.');
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memasang wallpaper.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleApplyUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = urlDraft.trim();
    if (!clean.startsWith('https://') && !clean.startsWith('http://')) {
      toast.error('Masukkan URL gambar yang valid (https://...).');
      return;
    }
    patchAppearance({
      preset: 'custom',
      customImageUrl: clean,
      glassMode: true,
    });
    toast.success('URL wallpaper diterapkan.');
  };

  const handleRemoveCustomWallpaper = () => {
    setUrlDraft('');
    patchAppearance({
      preset: appearance.darkMode ? 'midnight-slate' : 'porcelain-clean',
      customImageUrl: '',
    });
    toast.success('Wallpaper kustom dihapus.');
  };

  const handleResetDefault = () => {
    setUrlDraft('');
    setAppearance(DEFAULT_APPEARANCE);
    saveAppearanceSettings(DEFAULT_APPEARANCE);
    toast.success('Pengaturan tampilan dikembalikan ke default.');
  };

  const hasCustomWallpaper = Boolean(appearance.customImageUrl.trim());
  const isCustomActive = appearance.preset === 'custom' && hasCustomWallpaper;
  const activePresetMeta = BACKGROUND_PRESETS.find(
    (p) => p.id === appearance.preset
  );
  const hasAnyCustomColor = Boolean(
    appearance.customAccentColor ||
      appearance.customBgColor ||
      appearance.customCardColor ||
      appearance.customTextColor
  );

  const fallbackAccentHex = '#38bdf8';
  const fallbackBgHex = appearance.darkMode ? '#121418' : '#fafafa';
  const fallbackCardHex = appearance.darkMode ? '#181b21' : '#ffffff';
  const fallbackTextHex = appearance.darkMode ? '#f3f4f6' : '#09090b';

  const shortPresetLabel = (id: BackgroundPresetId) => {
    if (id === 'midnight-slate') return 'Gelap';
    if (id === 'porcelain-clean') return 'Terang';
    if (id === 'sakura-mist') return 'Sakura';
    if (id === 'sky-breeze') return 'Langit';
    return 'Krem';
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      {/* 1. Wallpaper kustom */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-xs font-semibold" style={{ color: 'var(--db-ink)' }}>
            Wallpaper kustom
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {hasCustomWallpaper && !isCustomActive && (
              <button
                type="button"
                onClick={() => patchAppearance({ preset: 'custom' })}
                className="db-btn-outline !h-7 !px-2.5"
              >
                Pakai wallpaper saya
              </button>
            )}
            {hasCustomWallpaper && (
              <button
                type="button"
                onClick={handleRemoveCustomWallpaper}
                title="Hapus wallpaper kustom"
                aria-label="Hapus wallpaper kustom"
                className="db-icon-btn !w-7 !h-7"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="db-btn-secondary !h-7 !px-2.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah gambar</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadWallpaper}
              className="hidden"
            />
          </div>
        </div>

        {/* Live preview strip */}
        <div
          className="relative h-14 rounded-[6px] overflow-hidden"
          style={{
            backgroundColor: appearance.customBgColor || fallbackBgHex,
            border: '1px solid var(--db-border)',
          }}
        >
          {hasCustomWallpaper ? (
            <div
              className="absolute -inset-4 bg-cover bg-center"
              style={{
                backgroundImage: `url("${appearance.customImageUrl.trim().replace(/"/g, '\\"')}")`,
                opacity: appearance.wallpaperOpacity / 100,
                filter: `blur(${appearance.wallpaperBlur}px)`,
              }}
            />
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background: appearance.customBgColor
                  ? appearance.customBgColor
                  : (activePresetMeta?.swatchStyle ??
                    'linear-gradient(145deg, #121418 0%, #181b21 60%, #21252e 100%)'),
              }}
            />
          )}
          <div className="relative z-10 h-full px-3 flex items-center justify-between gap-2">
            <div
              className="px-2 py-1 rounded-[4px] text-[11px] font-medium inline-flex items-center gap-1.5 min-w-0 truncate"
              style={{
                backgroundColor: hexWithAlphaRgba(
                  appearance.customCardColor || fallbackCardHex,
                  appearance.themeGlassOpacity / 100
                ),
                backdropFilter: `blur(${appearance.themeBlur}px)`,
                WebkitBackdropFilter: `blur(${appearance.themeBlur}px)`,
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: appearance.customTextColor || fallbackTextHex,
              }}
            >
              <span
                className="jp-color-swatch w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor:
                    appearance.customAccentColor || fallbackAccentHex,
                }}
              />
              <span className="truncate">
                {isCustomActive
                  ? 'Preview wallpaper'
                  : (activePresetMeta?.name ?? 'Tema kustom')}
              </span>
            </div>
            <span className="px-1.5 py-0.5 rounded-[4px] bg-black/55 text-white font-mono text-[10px] tabular-nums shrink-0">
              WP {appearance.wallpaperOpacity}% · {appearance.themeBlur}px
            </span>
          </div>
        </div>

        <form onSubmit={handleApplyUrl} className="flex gap-2">
          <input
            type="url"
            placeholder="Tempel URL gambar (https://...)"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            className="db-input flex-1 min-w-0"
          />
          <button
            type="submit"
            className="db-btn-outline !h-[34px] shrink-0"
          >
            Pakai
          </button>
        </form>
      </div>

      {/* 2. Tema warna web */}
      <div
        className="pt-4 space-y-3"
        style={{ borderTop: '1px solid var(--db-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--db-ink)' }}>
            Tema warna web
          </span>
          {hasAnyCustomColor && (
            <button
              type="button"
              onClick={handleResetCustomColors}
              className="db-btn-text"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset warna</span>
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <span className="db-faint block">Palet siap pakai</span>
          <div
            className={`grid gap-1.5 ${
              compact ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-3 sm:grid-cols-5'
            }`}
          >
            {CUSTOM_THEME_PALETTES.map((pal) => {
              const selected =
                appearance.customAccentColor === pal.accentColor &&
                appearance.customBgColor === pal.bgColor &&
                appearance.customCardColor === pal.cardColor;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => handleSelectColorPalette(pal)}
                  title={`${pal.name} (Aksen ${pal.accentColor}, Latar ${pal.bgColor})`}
                  className="px-2 py-1.5 rounded-[6px] text-left transition cursor-pointer flex items-center gap-2 min-w-0"
                  style={{
                    backgroundColor: selected
                      ? 'var(--db-surface-subtle)'
                      : 'transparent',
                    border: selected
                      ? '1px solid var(--db-accent)'
                      : '1px solid var(--db-border)',
                    color: 'var(--db-ink)',
                  }}
                >
                  <span
                    className="jp-color-swatch w-3.5 h-3.5 rounded-full shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${pal.bgColor} 45%, ${pal.accentColor} 55%)`,
                      border: '1px solid rgba(128, 128, 128, 0.35)',
                    }}
                  />
                  <span className="text-[11px] font-medium truncate">
                    {pal.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <ColorSwatchField
            label="Aksen & tombol"
            value={appearance.customAccentColor}
            fallbackHex={fallbackAccentHex}
            onChange={(hex) => patchAppearance({ customAccentColor: hex })}
            onReset={() => patchAppearance({ customAccentColor: '' })}
          />
          <ColorSwatchField
            label="Background web"
            value={appearance.customBgColor}
            fallbackHex={fallbackBgHex}
            onChange={handleChangeCustomBgColor}
            onReset={() => patchAppearance({ customBgColor: '' })}
          />
          <ColorSwatchField
            label="Kartu & navbar"
            value={appearance.customCardColor}
            fallbackHex={fallbackCardHex}
            onChange={(hex) => patchAppearance({ customCardColor: hex })}
            onReset={() => patchAppearance({ customCardColor: '' })}
          />
          <ColorSwatchField
            label="Warna teks"
            value={appearance.customTextColor}
            fallbackHex={fallbackTextHex}
            onChange={(hex) => patchAppearance({ customTextColor: hex })}
            onReset={() => patchAppearance({ customTextColor: '' })}
          />
        </div>
      </div>

      {/* 3. Blur & transparansi */}
      <div
        className="pt-4 space-y-3"
        style={{ borderTop: '1px solid var(--db-border)' }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-semibold" style={{ color: 'var(--db-ink)' }}>
            Blur &amp; transparansi
          </span>
          <button
            type="button"
            onClick={handleResetDefault}
            className="db-btn-text"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset default</span>
          </button>
        </div>

        <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
          <label className="block space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--db-ink-muted)' }}>Blur wallpaper</span>
              <span
                className="font-mono text-[11px] font-medium tabular-nums"
                style={{ color: 'var(--db-ink)' }}
              >
                {appearance.wallpaperBlur}px
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={28}
              step={1}
              value={appearance.wallpaperBlur}
              onChange={(e) =>
                patchAppearance({ wallpaperBlur: Number(e.target.value) })
              }
              aria-label="Blur Wallpaper"
              className="db-range w-full h-1.5 cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--db-ink-muted)' }}>Opacity wallpaper</span>
              <span
                className="font-mono text-[11px] font-medium tabular-nums"
                style={{ color: 'var(--db-ink)' }}
              >
                {appearance.wallpaperOpacity}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={appearance.wallpaperOpacity}
              onChange={(e) =>
                patchAppearance({ wallpaperOpacity: Number(e.target.value) })
              }
              aria-label="Opacity Wallpaper"
              className="db-range w-full h-1.5 cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--db-ink-muted)' }}>Blur kaca tema</span>
              <span
                className="font-mono text-[11px] font-medium tabular-nums"
                style={{ color: 'var(--db-ink)' }}
              >
                {appearance.themeBlur}px
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={36}
              step={1}
              value={appearance.themeBlur}
              onChange={(e) =>
                patchAppearance({ themeBlur: Number(e.target.value) })
              }
              aria-label="Blur Kaca Tema"
              className="db-range w-full h-1.5 cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--db-ink-muted)' }}>Opacity kartu tema</span>
              <span
                className="font-mono text-[11px] font-medium tabular-nums"
                style={{ color: 'var(--db-ink)' }}
              >
                {appearance.themeGlassOpacity}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={95}
              step={1}
              value={appearance.themeGlassOpacity}
              onChange={(e) =>
                patchAppearance({ themeGlassOpacity: Number(e.target.value) })
              }
              aria-label="Opacity Kartu Tema"
              className="db-range w-full h-1.5 cursor-pointer"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
          <div className="db-segmented" role="group" aria-label="Preset kaca">
            {APPEARANCE_GLASS_PRESETS.map((gp) => {
              const selected =
                appearance.wallpaperBlur === gp.wallpaperBlur &&
                appearance.wallpaperOpacity === gp.wallpaperOpacity &&
                appearance.themeBlur === gp.themeBlur &&
                appearance.themeGlassOpacity === gp.themeGlassOpacity;
              return (
                <button
                  key={gp.id}
                  type="button"
                  data-active={selected ? 'true' : undefined}
                  onClick={() =>
                    patchAppearance({
                      wallpaperBlur: gp.wallpaperBlur,
                      wallpaperOpacity: gp.wallpaperOpacity,
                      themeBlur: gp.themeBlur,
                      themeGlassOpacity: gp.themeGlassOpacity,
                    })
                  }
                  className="db-segmented-item"
                >
                  {gp.label}
                </button>
              );
            })}
          </div>
        </div>

        {appearance.preset !== 'custom' && (
          <p className="db-faint">
            Unggah gambar atau tempel URL di atas agar efek blur &amp; opacity
            wallpaper terlihat langsung di layar.
          </p>
        )}
      </div>

      {/* 4. Preset tema dasar (compact swatch strip) */}
      <div
        className="pt-4 space-y-2"
        style={{ borderTop: '1px solid var(--db-border)' }}
      >
        <span className="text-xs font-semibold block" style={{ color: 'var(--db-ink)' }}>
          Preset tema dasar
        </span>
        <div
          className={`grid gap-1.5 ${
            compact ? 'grid-cols-5' : 'grid-cols-2 sm:grid-cols-5'
          }`}
        >
          {BACKGROUND_PRESETS.map((preset) => {
            const active = appearance.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                title={preset.description}
                className="px-2 py-2 rounded-[6px] text-left transition cursor-pointer flex items-center gap-2 min-w-0"
                style={{
                  backgroundColor: active
                    ? 'var(--db-surface-subtle)'
                    : 'transparent',
                  border: active
                    ? '1px solid var(--db-accent)'
                    : '1px solid var(--db-border)',
                  color: 'var(--db-ink)',
                }}
              >
                <span
                  className="w-4 h-4 rounded-[4px] shrink-0"
                  style={{
                    background: preset.swatchStyle,
                    border: '1px solid rgba(128, 128, 128, 0.35)',
                  }}
                />
                <span className="text-[11px] font-medium truncate flex-1">
                  {shortPresetLabel(preset.id)}
                </span>
                {active && !compact && (
                  <Check
                    className="w-3 h-3 shrink-0"
                    style={{ color: 'var(--db-accent)' }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface WallpaperCustomizerDialogProps {
  open: boolean;
  onClose: () => void;
}

export const WallpaperCustomizerDialog: React.FC<
  WallpaperCustomizerDialogProps
> = ({ open, onClose }) => {
  const [appearance, setAppearance] = useState<AppearanceSettings>(
    loadAppearanceSettings
  );

  useEffect(() => {
    return subscribeAppearanceChanges(setAppearance);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[110]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-label="Pengaturan Tema Warna dan Wallpaper"
        data-app-surface="dashboard-portal"
        className="fixed top-[calc(3.75rem+env(safe-area-inset-top))] right-3 sm:right-6 z-[120] w-[min(25rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-5rem)] overflow-y-auto p-4 db-popover-panel animate-scale-in space-y-4"
      >
        <div
          className="flex items-center justify-between gap-2 pb-3"
          style={{ borderBottom: '1px solid var(--db-border)' }}
        >
          <div className="min-w-0">
            <h3
              className="text-sm font-semibold truncate"
              style={{ color: 'var(--db-ink)' }}
            >
              Tema warna &amp; wallpaper
            </h3>
            <p className="db-muted">
              Atur palet, warna bebas, atau wallpaper secara langsung.
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleDarkThemeMode()}
              title={
                appearance.darkMode
                  ? 'Ganti ke Mode Terang'
                  : 'Ganti ke Mode Gelap'
              }
              className="db-btn-outline !h-7 !px-2"
            >
              {appearance.darkMode ? (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span>Gelap</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span>Terang</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel wallpaper"
              className="db-icon-btn !w-7 !h-7"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <AppearanceControlsContent compact />
      </div>
    </>,
    document.body
  );
};

export const WallpaperNavbarButton: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        title="Atur Tema Warna, Wallpaper, Blur & Transparansi"
        className="db-btn-outline"
      >
        <Palette className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Tema &amp; BG</span>
      </button>

      <WallpaperCustomizerDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
};
