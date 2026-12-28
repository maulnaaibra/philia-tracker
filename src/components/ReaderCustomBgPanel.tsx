import React, { useEffect, useState } from 'react';
import { BookOpen, Palette, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  NOVEL_BACKGROUND_PRESETS,
  isHexColorDark,
  type NovelBackgroundPreset,
  type ReaderNovelTexture,
  type ReaderPreferences,
} from '../lib/epubReaderStore';

interface ThemeStyleLite {
  subtleBtn: string;
  mutedText: string;
  accentText: string;
}

interface ReaderCustomBgPanelProps {
  prefs: ReaderPreferences;
  updatePrefs: (patch: Partial<ReaderPreferences>) => void;
  themeStyle: ThemeStyleLite;
  resolvedBgFallback: string;
  resolvedTextFallback: string;
}

const HEX_SHORT_OR_FULL_RE = /^#?[0-9a-fA-F]{6}$/;

const TEXTURE_OPTIONS: Array<{
  id: ReaderNovelTexture;
  label: string;
  desc: string;
}> = [
  { id: 'none', label: 'Polos', desc: 'Warna datar murni' },
  { id: 'washi', label: 'Washi', desc: 'Serat kertas halus' },
  { id: 'bunkobon', label: 'Buku LN', desc: 'Lipatan halaman novel' },
  { id: 'warm-grain', label: 'Matte', desc: 'Butiran kertas e-ink' },
];

export const ReaderCustomBgPanel: React.FC<ReaderCustomBgPanelProps> = ({
  prefs,
  updatePrefs,
  themeStyle,
  resolvedBgFallback,
  resolvedTextFallback,
}) => {
  const [bgDraft, setBgDraft] = useState(prefs.customBgColor);
  const [textDraft, setTextDraft] = useState(prefs.customTextColor);

  useEffect(() => {
    setBgDraft(prefs.customBgColor);
  }, [prefs.customBgColor]);

  useEffect(() => {
    setTextDraft(prefs.customTextColor);
  }, [prefs.customTextColor]);

  const effectiveBgHex = prefs.customBgColor || resolvedBgFallback;
  const effectiveTextHex =
    prefs.customTextColor ||
    (prefs.customBgColor
      ? isHexColorDark(prefs.customBgColor)
        ? '#e6e8ea'
        : '#261f16'
      : resolvedTextFallback);

  const commitHex = (
    raw: string,
    onApply: (normalized: string) => void,
    setDraft: React.Dispatch<React.SetStateAction<string>>
  ) => {
    const clean = raw.trim();
    if (!clean) {
      onApply('');
      return;
    }
    if (HEX_SHORT_OR_FULL_RE.test(clean)) {
      const normalized = clean.startsWith('#')
        ? clean.toLowerCase()
        : `#${clean.toLowerCase()}`;
      onApply(normalized);
      setDraft(normalized);
    }
  };

  const handleApplyBgColor = (hex: string) => {
    updatePrefs({
      customBgColor: hex,
      ...(prefs.bgMode === 'app' ? { bgMode: 'none' } : {}),
    });
  };

  const handleApplyPreset = (preset: NovelBackgroundPreset) => {
    updatePrefs({
      bgMode: 'none',
      customBgColor: preset.bg,
      customTextColor: preset.text,
      novelTexture: preset.texture,
    });
    toast.success(`Background "${preset.label}" diterapkan`);
  };

  const hasCustomOverrides = Boolean(
    prefs.customBgColor ||
      prefs.customTextColor ||
      prefs.novelTexture !== 'none'
  );

  return (
    <div className="space-y-3 rounded-xl border border-current/15 p-2.5 bg-black/15">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11px] font-extrabold inline-flex items-center gap-1.5 ${themeStyle.accentText}`}>
          <Palette className="w-3.5 h-3.5 shrink-0" />
          <span>Warna Sendiri &amp; Kertas Novel</span>
        </span>
        {hasCustomOverrides && (
          <button
            type="button"
            onClick={() => {
              updatePrefs({
                customBgColor: '',
                customTextColor: '',
                novelTexture: 'none',
              });
              toast.success('Warna kustom direset ke tema baca bawaan.');
            }}
            className="text-[10px] font-bold opacity-80 hover:opacity-100 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Custom Background Color Picker */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold leading-tight">
              Warna Background Sendiri
            </div>
            <div className={`text-[10px] leading-tight ${themeStyle.mutedText}`}>
              {prefs.bgMode !== 'none'
                ? 'Jadi warna dasar / panel baca'
                : 'Pilih bebas sesuka hati'}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <label
              title="Pilih warna background baca"
              className="relative w-7 h-7 rounded-lg overflow-hidden border border-white/25 cursor-pointer shrink-0 shadow-xs"
              style={{ backgroundColor: effectiveBgHex }}
            >
              <input
                type="color"
                value={effectiveBgHex}
                onChange={(e) => {
                  const next = e.target.value.toLowerCase();
                  setBgDraft(next);
                  handleApplyBgColor(next);
                }}
                className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
              />
            </label>
            <input
              type="text"
              value={bgDraft}
              placeholder="Ikut Tema"
              maxLength={7}
              onChange={(e) => {
                setBgDraft(e.target.value);
                if (/^#[0-9a-fA-F]{6}$/.test(e.target.value.trim())) {
                  handleApplyBgColor(e.target.value.trim().toLowerCase());
                }
              }}
              onBlur={() => commitHex(bgDraft, handleApplyBgColor, setBgDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitHex(bgDraft, handleApplyBgColor, setBgDraft);
                }
              }}
              className="w-[4.7rem] px-1.5 py-1 rounded-lg bg-black/25 border border-current/15 text-[10px] font-mono focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
            />
            <button
              type="button"
              onClick={() => updatePrefs({ customBgColor: '' })}
              title="Kembali ikut warna tema baca"
              className={`px-1.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${themeStyle.subtleBtn}`}
            >
              Tema
            </button>
          </div>
        </div>

        {/* Custom Text Color Picker */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-current/10">
          <div className="min-w-0">
            <div className="text-[11px] font-bold leading-tight">
              Warna Teks Novel
            </div>
            <div className={`text-[10px] leading-tight ${themeStyle.mutedText}`}>
              Auto = kontras otomatis agar nyaman
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <label
              title="Pilih warna huruf novel"
              className="relative w-7 h-7 rounded-lg overflow-hidden border border-white/25 cursor-pointer shrink-0 shadow-xs"
              style={{ backgroundColor: effectiveTextHex }}
            >
              <input
                type="color"
                value={effectiveTextHex}
                onChange={(e) => {
                  const next = e.target.value.toLowerCase();
                  setTextDraft(next);
                  updatePrefs({ customTextColor: next });
                }}
                className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
              />
            </label>
            <input
              type="text"
              value={textDraft}
              placeholder="Auto"
              maxLength={7}
              onChange={(e) => {
                setTextDraft(e.target.value);
                if (/^#[0-9a-fA-F]{6}$/.test(e.target.value.trim())) {
                  updatePrefs({
                    customTextColor: e.target.value.trim().toLowerCase(),
                  });
                }
              }}
              onBlur={() =>
                commitHex(
                  textDraft,
                  (val) => updatePrefs({ customTextColor: val }),
                  setTextDraft
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitHex(
                    textDraft,
                    (val) => updatePrefs({ customTextColor: val }),
                    setTextDraft
                  );
                }
              }}
              className="w-[4.7rem] px-1.5 py-1 rounded-lg bg-black/25 border border-current/15 text-[10px] font-mono focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
            />
            <button
              type="button"
              onClick={() => updatePrefs({ customTextColor: '' })}
              title="Otomatis menyesuaikan terang/gelap background"
              className={`px-1.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${themeStyle.subtleBtn}`}
            >
              Auto
            </button>
          </div>
        </div>
      </div>

      {/* Novel Paper Texture Selector */}
      <div className="space-y-1.5 pt-1 border-t border-current/10">
        <span className={`text-[11px] font-bold flex items-center gap-1 ${themeStyle.mutedText}`}>
          <BookOpen className="w-3 h-3 shrink-0" />
          <span>Tekstur Background Novel</span>
        </span>
        <div className="grid grid-cols-4 gap-1">
          {TEXTURE_OPTIONS.map((tex) => {
            const active = prefs.novelTexture === tex.id;
            return (
              <button
                key={tex.id}
                type="button"
                onClick={() => updatePrefs({ novelTexture: tex.id })}
                title={tex.desc}
                className={`py-1.5 px-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                  active
                    ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))]'
                    : themeStyle.subtleBtn
                }`}
              >
                {tex.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Authentic Japanese Novel Paper Presets */}
      <div className="space-y-1.5 pt-1 border-t border-current/10">
        <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
          Preset Background Kertas Novel
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {NOVEL_BACKGROUND_PRESETS.map((preset) => {
            const active =
              prefs.bgMode === 'none' &&
              prefs.customBgColor === preset.bg &&
              prefs.novelTexture === preset.texture;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                title={preset.desc}
                className={`p-1.5 rounded-xl border text-left flex items-center gap-2 transition cursor-pointer ${
                  active
                    ? 'border-[var(--db-border,var(--border-subtle,#333537))] ring-1 ring-[var(--db-accent,var(--accent,#a8c7fa))]/40 bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))]'
                    : themeStyle.subtleBtn
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg border border-black/20 flex items-center justify-center text-[10px] font-serif font-bold shrink-0 shadow-xs jp-reader-paper-overlay ${
                    preset.texture === 'washi'
                      ? 'jp-novel-paper-washi'
                      : preset.texture === 'bunkobon'
                        ? 'jp-novel-paper-bunkobon'
                        : preset.texture === 'warm-grain'
                          ? 'jp-novel-paper-warm-grain'
                          : ''
                  }`}
                  data-paper-tone={preset.dark ? 'dark' : 'light'}
                  style={{ backgroundColor: preset.bg, color: preset.text }}
                >
                  文
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold leading-tight truncate">
                    {preset.label}
                  </div>
                  <div className={`text-[9px] leading-tight truncate ${themeStyle.mutedText}`}>
                    {preset.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
