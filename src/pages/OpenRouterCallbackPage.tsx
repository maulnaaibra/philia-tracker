import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  clearOpenRouterPkceState,
  exchangeOpenRouterOAuthCode,
} from '../lib/openRouterOAuth';
import { loadAiTtsSettings, saveAiTtsSettings } from '../lib/audiobookEngine';

export const OpenRouterCallbackPage: React.FC = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<'exchanging' | 'done' | 'error'>('exchanging');
  const [errorMsg, setErrorMsg] = useState('');
  const [returnTarget, setReturnTarget] = useState('/settings');
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get('code')?.trim() || '';
    const err = params.get('error')?.trim() || '';

    if (err) {
      clearOpenRouterPkceState();
      setStatus('error');
      setErrorMsg(
        err === 'access_denied'
          ? 'Koneksi akun OpenRouter dibatalkan oleh pengguna.'
          : `Otorisasi OpenRouter gagal (${err}).`
      );
      return;
    }

    if (!code) {
      setStatus('error');
      setErrorMsg('Kode otorisasi OpenRouter tidak ditemukan di URL.');
      return;
    }

    void (async () => {
      try {
        const result = await exchangeOpenRouterOAuthCode(code);
        setReturnTarget(result.returnPath);

        const current = loadAiTtsSettings();
        const defaultModel = result.isFreeTier
          ? 'openrouter/free'
          : 'google/gemini-2.5-flash';
        const nextModel =
          current.openrouterModel &&
          current.openrouterModel !== 'openrouter/free' &&
          !result.isFreeTier
            ? current.openrouterModel
            : defaultModel;

        saveAiTtsSettings({
          ...current,
          aiTextProvider: 'openrouter',
          openrouterApiKey: result.key,
          openrouterModel: nextModel,
          openrouterAccountLabel: result.label,
          openrouterIsFreeTier: result.isFreeTier,
          openrouterConnectedAt: Date.now(),
        });

        setStatus('done');
        toast.success(
          'Akun OpenRouter berhasil terhubung! AI novel siap dipakai langsung di panel samping.'
        );
        window.setTimeout(() => {
          navigate(result.returnPath, { replace: true });
        }, 450);
      } catch (e: unknown) {
        setStatus('error');
        setErrorMsg(
          e instanceof Error
            ? e.message
            : 'Gagal menghubungkan akun OpenRouter.'
        );
      }
    })();
  }, [navigate]);

  return (
    <div className="min-h-dvh flex items-center justify-center app-bg-canvas px-4">
      <div
        data-testid="openrouter-oauth-callback-card"
        className="w-full max-w-md card-pro p-6 space-y-4 text-center"
      >
        <div className="w-12 h-12 rounded-2xl mx-auto bg-violet-500/15 border border-violet-400/30 flex items-center justify-center text-violet-500">
          {status === 'exchanging' ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : status === 'done' ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-500" />
          ) : (
            <AlertCircle className="w-6 h-6 text-rose-500" />
          )}
        </div>

        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-violet-500">
            <Sparkles className="w-3.5 h-3.5" />
            Koneksi Akun AI
          </div>
          <h1 className="text-base font-extrabold text-slate-900">
            {status === 'exchanging'
              ? 'Menghubungkan Akun OpenRouter…'
              : status === 'done'
                ? 'Akun OpenRouter Terhubung!'
                : 'Gagal Menghubungkan Akun'}
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            {status === 'exchanging'
              ? 'Menukar kode PKCE secara aman untuk mengaktifkan AI langsung di panel samping novel.'
              : status === 'done'
                ? 'Mengembalikanmu ke Philia Tracker…'
                : errorMsg}
          </p>
        </div>

        {status === 'error' && (
          <button
            type="button"
            onClick={() => navigate(returnTarget, { replace: true })}
            className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Pengaturan
          </button>
        )}
      </div>
    </div>
  );
};
