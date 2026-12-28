import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck, Smartphone, WifiOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { isAndroidNative, UsageTracker } from '../lib/usageTracker';

export const PhoneTrackerCard: React.FC = () => {
  const [granted, setGranted] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const status = await UsageTracker.getStatus();
      setGranted(status.granted);
      setEnabled(status.enabled);
    } catch {
      // plugin unavailable
    } finally {
      setChecked(true);
    }
  }, []);

  useEffect(() => {
    if (!isAndroidNative()) return;
    void refresh();
    const onResume = () => void refresh();
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [refresh]);

  if (!isAndroidNative()) return null;

  const handleGrant = async () => {
    await UsageTracker.openUsageSettings();
    toast('Aktifkan izin "Usage access" untuk Philia Tracker, lalu kembali.');
  };

  const handleToggle = async () => {
    setBusy(true);
    try {
      if (enabled) {
        await UsageTracker.stopTracking();
        setEnabled(false);
        toast.success('Tracking HP dimatikan.');
      } else {
        const { data } = await supabase.auth.getSession();
        const { data: userData } = await supabase.auth.getUser();
        const token = data.session?.access_token;
        if (!token) {
          toast.error('Sesi login tidak ditemukan. Login ulang.');
          return;
        }
        await UsageTracker.startTracking({
          token,
          supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? '',
          anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
          userId: userData.user?.id ?? '',
        });
        setEnabled(true);
        toast.success('Tracking HP aktif di background.');
      }
      await refresh();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengubah tracking HP.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card-pro p-5 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 rounded-xl bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] border border-[var(--db-border,var(--border-subtle,#333537))] text-[var(--db-accent,var(--accent,#a8c7fa))]">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">Tracking Otomatis HP</h3>
            <p className="text-xs text-slate-500">
              Deteksi aplikasi immersion yang dibuka di HP (Android) — AnkiDroid,
              YouTube, Netflix, Mihon, Moon+ Reader, VLC, Spotify, dll.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy || !granted}
          onClick={() => void handleToggle()}
          className={`relative w-11 h-6 rounded-full transition shrink-0 cursor-pointer disabled:opacity-40 ${
            enabled ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))]' : 'bg-slate-300'
          }`}
        >
          <span
            className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
              enabled ? 'left-[22px]' : 'left-0.5'
            }`}
          />
        </button>
      </div>

      {!checked ? (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Memeriksa izin…
        </div>
      ) : !granted ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[11px] text-amber-700">
            <WifiOff className="w-3.5 h-3.5" />
            Izin akses penggunaan belum aktif.
          </div>
          <button
            type="button"
            onClick={() => void handleGrant()}
            className="btn-crimson px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Buka Pengaturan Izin
          </button>
        </div>
      ) : (
        <p className="text-[11px] text-slate-500">
          Izin aktif. Nyalakan switch untuk mulai mencatat otomatis. Sesi
          dikirim ke akunmu (butuh koneksi internet).
        </p>
      )}
    </div>
  );
};
