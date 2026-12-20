import React, { useEffect, useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import {
  loadJejakPrefs,
  PHILIA_JEJAK_PREFS_UPDATED_EVENT,
  saveJejakPrefs,
  type JejakImmersionPrefs,
} from '../lib/jejakPrefs';

const TOGGLE_ITEMS: Array<{
  key: keyof Pick<
    JejakImmersionPrefs,
    'showNovel' | 'showAnime' | 'showManga' | 'showOther' | 'showFeed' | 'onlyCompleted'
  >;
  label: string;
  desc: string;
}> = [
  {
    key: 'showNovel',
    label: 'Novel & Buku',
    desc: 'Buku dari Philia Reader / Library dan log baca novel.',
  },
  {
    key: 'showAnime',
    label: 'Anime',
    desc: 'Anime yang sudah ditonton atau dicatat di riwayat.',
  },
  {
    key: 'showManga',
    label: 'Manga',
    desc: 'Manga yang sudah dibaca atau dicatat di riwayat.',
  },
  {
    key: 'showOther',
    label: 'Media Lainnya (VN, Audio, Video, Study)',
    desc: 'Secara default dimatikan agar log aplikasi seperti Spotify/Chrome tidak bikin penuh profil.',
  },
  {
    key: 'showFeed',
    label: 'Feed Post',
    desc: 'Screenshot sesi yang kamu upload di tab Feed.',
  },
  {
    key: 'onlyCompleted',
    label: 'Hanya Tampilkan yang Sudah Tamat / Selesai',
    desc: 'Sembunyikan media yang masih berjalan di bagian Jejak Immersion profil.',
  },
];

export const JejakSettingsSection: React.FC = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const [prefs, setPrefs] = useState<JejakImmersionPrefs>(() =>
    loadJejakPrefs(userId)
  );

  useEffect(() => {
    setPrefs(loadJejakPrefs(userId));
    const sync = () => setPrefs(loadJejakPrefs(userId));
    window.addEventListener(PHILIA_JEJAK_PREFS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PHILIA_JEJAK_PREFS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  const update = (patch: Partial<JejakImmersionPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveJejakPrefs(next, userId);
    toast.success('Pengaturan Jejak Immersion disimpan.');
  };

  return (
    <div
      data-testid="settings-jejak-section"
      className="card-pro p-6 space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-500 shrink-0">
          <LayoutGrid className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-slate-900">
            Tampilan Jejak Immersion (Profil)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Pilih kategori media mana saja yang mau ditampilkan di bagian{' '}
            <b>Jejak Immersion</b> pada halaman profilmu supaya tetap rapi.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {TOGGLE_ITEMS.map((item) => {
          const checked = prefs[item.key];
          return (
            <button
              key={item.key}
              type="button"
              role="switch"
              aria-checked={checked}
              data-testid={`settings-jejak-toggle-${item.key}`}
              onClick={() => update({ [item.key]: !checked })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-rose-300 flex items-center justify-between gap-3 text-left transition cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">
                  {item.label}
                </div>
                <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                  {item.desc}
                </div>
              </div>
              <span
                className={`w-10 h-5.5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                  checked ? 'bg-rose-600 justify-end' : 'bg-slate-300 justify-start'
                }`}
              >
                <span className="w-4.5 h-4.5 rounded-full bg-white shadow-sm block" />
              </span>
            </button>
          );
        })}
      </div>

      <div className="px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="text-xs font-bold text-slate-900">
            Maksimal Judul per Kategori
          </div>
          <div className="text-[11px] text-slate-500">
            Supaya tiap rak di profil tetap ringkas dan tidak memanjang ke bawah.
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {(
            [
              { value: 5, label: '5' },
              { value: 10, label: '10' },
              { value: 0, label: 'Semua' },
            ] as const
          ).map((opt) => {
            const active = prefs.maxItemsPerGroup === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                data-testid={`settings-jejak-limit-${opt.value}`}
                onClick={() => update({ maxItemsPerGroup: opt.value })}
                className={`px-3 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                  active
                    ? 'bg-rose-600 border-rose-500 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-rose-300'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
