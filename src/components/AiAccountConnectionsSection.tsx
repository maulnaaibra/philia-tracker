import React, { useEffect, useState } from 'react';
import {
  Check,
  KeyRound,
  Link2,
  Sparkles,
  Unlink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  isLocalOpenAiEndpoint,
  loadAiTtsSettings,
  PHILIA_AI_SETTINGS_UPDATED_EVENT,
  resolveActiveAiTextProvider,
  saveAiTtsSettings,
  type AiTextProvider,
  type AiTtsSettings,
} from '../lib/audiobookEngine';
import {
  OPENROUTER_MODEL_OPTIONS,
  startOpenRouterOAuth,
} from '../lib/openRouterOAuth';

export const AiAccountConnectionsSection: React.FC = () => {
  const [settings, setSettings] = useState<AiTtsSettings>(() =>
    loadAiTtsSettings()
  );
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    const sync = () => setSettings(loadAiTtsSettings());
    window.addEventListener(PHILIA_AI_SETTINGS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PHILIA_AI_SETTINGS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const openrouterConnected = Boolean(settings.openrouterApiKey.trim());
  const geminiReady = Boolean(settings.geminiApiKey.trim());
  const openAiReady = Boolean(
    settings.openaiApiKey.trim() ||
      isLocalOpenAiEndpoint(settings.openaiBaseUrl)
  );
  const activeProvider = resolveActiveAiTextProvider(settings);

  const handleConnectOpenRouter = async () => {
    setConnecting(true);
    try {
      await startOpenRouterOAuth('/settings');
    } catch (err) {
      setConnecting(false);
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal memulai koneksi OpenRouter.'
      );
    }
  };

  const handleDisconnectOpenRouter = () => {
    const latest = loadAiTtsSettings();
    const fallbackProvider: AiTextProvider = latest.geminiApiKey.trim()
      ? 'gemini'
      : latest.openaiApiKey.trim() ||
          isLocalOpenAiEndpoint(latest.openaiBaseUrl)
        ? 'openai'
        : 'gemini';
    const next: AiTtsSettings = {
      ...latest,
      aiTextProvider:
        latest.aiTextProvider === 'openrouter'
          ? fallbackProvider
          : latest.aiTextProvider,
      openrouterApiKey: '',
      openrouterAccountLabel: '',
      openrouterConnectedAt: null,
    };
    saveAiTtsSettings(next);
    setSettings(loadAiTtsSettings());
    toast.success('Akun OpenRouter dilepas.');
  };

  const handleSelectOpenRouterModel = (modelId: string) => {
    const latest = loadAiTtsSettings();
    saveAiTtsSettings({
      ...latest,
      openrouterModel: modelId,
    });
    setSettings(loadAiTtsSettings());
    toast.success('Model OpenRouter diperbarui.');
  };

  const handleActivateProvider = (provider: AiTextProvider) => {
    const latest = loadAiTtsSettings();
    saveAiTtsSettings({
      ...latest,
      aiTextProvider: provider,
    });
    setSettings(loadAiTtsSettings());
    toast.success(
      provider === 'openrouter'
        ? 'AI Novel sekarang memakai Akun OpenRouter.'
        : provider === 'gemini'
          ? 'AI Novel sekarang memakai Google Gemini API Key.'
          : 'AI Novel sekarang memakai OpenAI / Groq / Lokal.'
    );
  };

  return (
    <div
      data-testid="settings-ai-connections-card"
      className="card-pro p-6 space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-violet-500/15 border border-violet-400/30 text-violet-500 shrink-0">
          <Sparkles className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-slate-900">
            Akun AI Novel (Tanpa Copy-Paste API Key)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Hubungkan akun OpenRouter sekali klik agar AI (Gemini, Claude, GPT,
            DeepSeek, &amp; model gratis) langsung jalan di dalam panel samping
            novel tanpa pindah tab. Mode API Key manual tetap tersedia kapan
            saja.
          </p>
        </div>
      </div>

      {/* 1-CLICK ACCOUNT CONNECTION ROW */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-extrabold text-slate-900">
                OpenRouter
              </span>
              {openrouterConnected ? (
                <span
                  data-testid="settings-openrouter-connected-badge"
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1"
                >
                  <Check className="w-2.5 h-2.5" />
                  Terhubung via Akun
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/15 text-violet-400 border border-violet-400/35">
                  OAuth 1-Klik · Gratis &amp; Pro
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {openrouterConnected
                ? `${settings.openrouterAccountLabel || 'Akun OpenRouter'} · Model: ${settings.openrouterModel}`
                : 'Akses Claude, Gemini, GPT & model gratis langsung di popup novel'}
            </div>
          </div>

          {openrouterConnected ? (
            <button
              type="button"
              data-testid="settings-openrouter-disconnect"
              onClick={handleDisconnectOpenRouter}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-600 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Unlink className="w-3 h-3" />
              Lepas
            </button>
          ) : (
            <button
              type="button"
              data-testid="settings-openrouter-connect"
              disabled={connecting}
              onClick={() => void handleConnectOpenRouter()}
              className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
              {connecting ? 'Membuka…' : 'Hubungkan'}
            </button>
          )}
        </div>

        {/* MODEL PICKER WHEN OPENROUTER CONNECTED */}
        {openrouterConnected && (
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <label
              htmlFor="settings-openrouter-model"
              className="text-[11px] font-bold text-slate-700 block"
            >
              Model OpenRouter untuk Tanya AI Novel
            </label>
            <select
              id="settings-openrouter-model"
              data-testid="settings-openrouter-model-select"
              value={settings.openrouterModel}
              onChange={(e) => handleSelectOpenRouterModel(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-violet-400"
            >
              {OPENROUTER_MODEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
              {!OPENROUTER_MODEL_OPTIONS.some(
                (o) => o.id === settings.openrouterModel
              ) && (
                <option value={settings.openrouterModel}>
                  {settings.openrouterModel}
                </option>
              )}
            </select>
          </div>
        )}

        {/* MANUAL API KEY STATUS + QUICK SWITCHER */}
        <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
              <KeyRound className="w-3.5 h-3.5 text-slate-500" />
              <span>Sumber AI Aktif di Pembaca Novel</span>
            </div>
            <span className="text-[10.5px] font-semibold text-slate-500">
              {activeProvider === 'openrouter'
                ? 'Akun OpenRouter'
                : activeProvider === 'gemini'
                  ? 'Gemini API Key'
                  : activeProvider === 'openai'
                    ? 'OpenAI / Groq / Lokal'
                    : 'Belum diatur'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={!openrouterConnected}
              onClick={() => handleActivateProvider('openrouter')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                activeProvider === 'openrouter'
                  ? 'bg-violet-600 border-violet-600 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-violet-300'
              }`}
            >
              Akun OpenRouter {openrouterConnected ? '• Siap' : ''}
            </button>
            <button
              type="button"
              disabled={!geminiReady}
              onClick={() => handleActivateProvider('gemini')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                activeProvider === 'gemini'
                  ? 'bg-violet-600 border-violet-600 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-violet-300'
              }`}
            >
              Gemini Key {geminiReady ? '• Siap' : '(Belum diisi)'}
            </button>
            <button
              type="button"
              disabled={!openAiReady}
              onClick={() => handleActivateProvider('openai')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                activeProvider === 'openai'
                  ? 'bg-violet-600 border-violet-600 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-violet-300'
              }`}
            >
              OpenAI / Groq / Lokal {openAiReady ? '• Siap' : '(Belum diisi)'}
            </button>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 leading-relaxed">
        Catatan: Langganan chat web seperti Google AI Pro atau Claude Pro tidak
        membuka OAuth API untuk web pihak ketiga, jadi jalur akun resmi di
        dalam panel novel memakai <strong>OpenRouter OAuth</strong> atau{' '}
        <strong>API Key manual</strong> (bisa diatur kapan saja lewat tombol{' '}
        <strong>Akun / Key</strong> di panel Tanya AI).
      </p>
    </div>
  );
};
