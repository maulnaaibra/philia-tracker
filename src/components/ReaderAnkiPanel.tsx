import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Copy,
  Loader2,
  PlugZap,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { hasPhiliaExtension } from '../lib/localBridge';
import {
  ANKI_FIELD_TOKENS,
  AnkiConnectError,
  DEFAULT_ANKI_CONNECT_URL,
  autoMapAnkiFields,
  deckNames,
  getLastAnkiTransport,
  modelFieldNames,
  modelNames,
  testAnkiStoreMediaFile,
  version as getAnkiVersion,
  type AnkiConnectionTransport,
  type AnkiMiningConfig,
} from '../services/ankiConnect';

interface ReaderAnkiPanelProps {
  config: AnkiMiningConfig;
  onUpdateConfig: (next: AnkiMiningConfig) => void;
  themeStyle: {
    subtleBtn: string;
    mutedText: string;
    accentText: string;
  };
}

export const ReaderAnkiPanel: React.FC<ReaderAnkiPanelProps> = ({
  config,
  onUpdateConfig,
  themeStyle,
}) => {
  const [testing, setTesting] = useState(false);
  const [testingMedia, setTestingMedia] = useState(false);
  const [loadingFields, setLoadingFields] = useState(false);
  const [decks, setDecks] = useState<string[]>(() =>
    config.deckName ? [config.deckName] : []
  );
  const [models, setModels] = useState<string[]>(() =>
    config.modelName ? [config.modelName] : []
  );
  const [statusMsg, setStatusMsg] = useState<{
    kind: 'ok' | 'err';
    text: string;
    hint?: string;
    code?: string;
  } | null>(() =>
    config.lastConnectedVersion
      ? {
          kind: 'ok',
          text: `Terhubung sebelumnya · AnkiConnect v${config.lastConnectedVersion}`,
        }
      : null
  );
  const [extensionDetected, setExtensionDetected] = useState(false);
  const [transport, setTransport] = useState<AnkiConnectionTransport | null>(
    getLastAnkiTransport
  );
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    let alive = true;
    void hasPhiliaExtension().then((ok) => {
      if (alive) setExtensionDetected(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  const currentOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://philiatracker.my.id';
  const corsOrigins = Array.from(
    new Set([
      'http://localhost:5173',
      'https://philiatracker.my.id',
      currentOrigin,
    ])
  );
  const corsSnippet = JSON.stringify(
    {
      apiKey: config.apiKey.trim() || null,
      apiLogPath: null,
      ignoreOriginList: [],
      webBindAddress: '127.0.0.1',
      webBindPort: 8765,
      webCorsOriginList: corsOrigins,
    },
    null,
    2
  );

  const update = useCallback(
    (patch: Partial<AnkiMiningConfig>) => {
      onUpdateConfig({ ...config, ...patch });
    },
    [config, onUpdateConfig]
  );

  const handleTestConnection = useCallback(async () => {
    setTesting(true);
    setStatusMsg(null);
    const opts = {
      url: config.url.trim() || DEFAULT_ANKI_CONNECT_URL,
      apiKey: config.apiKey.trim() || undefined,
      timeoutMs: 7000,
    };

    try {
      const [ver, fetchedDecks, fetchedModels] = await Promise.all([
        getAnkiVersion(opts),
        deckNames(opts),
        modelNames(opts),
      ]);

      setDecks(fetchedDecks);
      setModels(fetchedModels);

      const nextDeck =
        config.deckName && fetchedDecks.includes(config.deckName)
          ? config.deckName
          : fetchedDecks[0] ?? '';
      const nextModel =
        config.modelName && fetchedModels.includes(config.modelName)
          ? config.modelName
          : fetchedModels[0] ?? '';

      let nextFields = config.cachedFields;
      let nextMappings = config.fieldMappings;

      if (nextModel) {
        try {
          nextFields = await modelFieldNames(nextModel, opts);
          const hasAnyMapping = nextFields.some((f) =>
            Boolean(config.fieldMappings[f])
          );
          if (!hasAnyMapping) {
            nextMappings = autoMapAnkiFields(nextFields);
          }
        } catch {
          // keep previous cachedFields if field fetch fails
        }
      }

      onUpdateConfig({
        ...config,
        enabled: true,
        deckName: nextDeck,
        modelName: nextModel,
        cachedFields: nextFields,
        fieldMappings: nextMappings,
        lastConnectedVersion: ver,
      });

      const nextTransport = getLastAnkiTransport();
      setTransport(nextTransport);
      setStatusMsg({
        kind: 'ok',
        text: `Terhubung via ${nextTransport === 'extension' ? 'Extension Bridge' : 'Direct'} · AnkiConnect v${ver} (${fetchedDecks.length} deck, ${fetchedModels.length} Note Type)`,
      });
      toast.success(`AnkiConnect v${ver} terhubung`);
    } catch (err) {
      const acErr = err instanceof AnkiConnectError ? err : null;
      setStatusMsg({
        kind: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal terhubung ke AnkiConnect.',
        hint: acErr?.hint,
        code: acErr?.code,
      });
    } finally {
      setTesting(false);
    }
  }, [config, onUpdateConfig]);

  const handleTestMedia = useCallback(async () => {
    setTestingMedia(true);
    try {
      const res = await testAnkiStoreMediaFile({
        url: config.url.trim() || DEFAULT_ANKI_CONNECT_URL,
        apiKey: config.apiKey.trim(),
      });
      if (res.ok && res.filename) {
        setTransport(res.transport ?? getLastAnkiTransport());
        const detail = res.verified
          ? `Audio MP3 terverifikasi (${res.bytes} B)`
          : `Audio MP3 tersimpan (${res.bytes} B)`;
        setStatusMsg({
          kind: 'ok',
          text: detail,
        });
        toast.success(detail);
      } else {
        setStatusMsg({
          kind: 'err',
          text: `Tes media gagal: ${res.error || 'Respons kosong'}`,
        });
        toast.error(`Tes media gagal`);
      }
    } finally {
      setTestingMedia(false);
    }
  }, [config.url, config.apiKey]);

  const handleModelChange = async (nextModel: string) => {
    if (!nextModel) {
      update({ modelName: '', cachedFields: [], fieldMappings: {} });
      return;
    }
    setLoadingFields(true);
    try {
      const fields = await modelFieldNames(nextModel, {
        url: config.url.trim() || DEFAULT_ANKI_CONNECT_URL,
        apiKey: config.apiKey.trim() || undefined,
        timeoutMs: 7000,
      });
      const autoMapped = autoMapAnkiFields(fields);
      onUpdateConfig({
        ...config,
        modelName: nextModel,
        cachedFields: fields,
        fieldMappings: autoMapped,
      });
      toast.success(`${fields.length} field dimuat & di-Auto-Map.`);
    } catch (err) {
      update({ modelName: nextModel });
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal mengambil daftar field Note Type.'
      );
    } finally {
      setLoadingFields(false);
    }
  };

  useEffect(() => {
    if (config.deckName && !decks.includes(config.deckName)) {
      setDecks((prev) => Array.from(new Set([config.deckName, ...prev])));
    }
  }, [config.deckName, decks]);

  useEffect(() => {
    if (config.modelName && !models.includes(config.modelName)) {
      setModels((prev) => Array.from(new Set([config.modelName, ...prev])));
    }
  }, [config.modelName, models]);

  const handleAutoMap = () => {
    if (config.cachedFields.length === 0) {
      toast.error('Klik "Tes Koneksi" dulu untuk memuat field Note Type.');
      return;
    }
    update({ fieldMappings: autoMapAnkiFields(config.cachedFields) });
    toast.success('Field di-auto-map');
  };

  const handleClearMappings = () => {
    const empty: Record<string, string> = {};
    for (const f of config.cachedFields) empty[f] = '';
    update({ fieldMappings: empty });
  };

  const setFieldValue = (field: string, value: string) => {
    update({
      fieldMappings: {
        ...config.fieldMappings,
        [field]: value,
      },
    });
  };

  const appendFieldToken = (field: string, token: string) => {
    const cur = config.fieldMappings[field] ?? '';
    if (!cur) {
      setFieldValue(field, token);
    } else if (cur.includes(token)) {
      return;
    } else {
      setFieldValue(field, `${cur} ${token}`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Enable toggle */}
      <div className="p-3 rounded-xl border border-current/12 bg-white/[0.03] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold">
            Integrasi AnkiConnect
          </div>
          <p className={`text-[11px] leading-snug ${themeStyle.mutedText}`}>
            Kirim kosakata &amp; media ke Anki
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          onClick={() => update({ enabled: !config.enabled })}
          className={`relative w-10 h-6 rounded-full border transition shrink-0 cursor-pointer ${
            config.enabled
              ? 'bg-white/25 border-white/30'
              : 'bg-current/12 border-current/15'
          }`}
        >
          <span
            className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
              config.enabled ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {/* Endpoint & Tes Koneksi (simple default view) */}
      <div className="space-y-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="reader-anki-url"
              className={`text-[11px] font-bold ${themeStyle.mutedText}`}
            >
              URL AnkiConnect
            </label>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border ${
                transport === 'extension' || extensionDetected
                  ? 'border-[var(--db-border,var(--border-subtle,#333537))] bg-emerald-500/12 text-[var(--db-accent,var(--accent,#a8c7fa))]'
                  : 'border-current/15 bg-black/20 text-slate-400'
              }`}
            >
              {transport === 'extension'
                ? 'Extension Bridge'
                : transport === 'direct'
                  ? 'Direct'
                  : extensionDetected
                    ? 'Extension Bridge Siap'
                    : 'Direct'}
            </span>
          </div>
          <input
            id="reader-anki-url"
            type="text"
            value={config.url}
            onChange={(e) => update({ url: e.target.value })}
            placeholder={DEFAULT_ANKI_CONNECT_URL}
            className="w-full rounded-xl border border-current/15 bg-black/15 px-3 py-2 text-xs font-mono focus:outline-none focus:border-white/35"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="flex-1 py-2 px-3 rounded-xl bg-zinc-100 hover:bg-white disabled:opacity-60 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PlugZap className="w-3.5 h-3.5" />
            )}
            <span>{testing ? 'Menghubungkan...' : 'Tes Koneksi'}</span>
          </button>
          <button
            type="button"
            disabled={testingMedia}
            onClick={() => void handleTestMedia()}
            title="Uji simpan 1 file PNG dummy (70 B) lewat storeMediaFile"
            className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition disabled:opacity-60 shrink-0 ${themeStyle.subtleBtn}`}
          >
            {testingMedia ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <span>Tes Media</span>
            )}
          </button>
        </div>

        {statusMsg && (
          <div
            className={`p-2.5 rounded-xl border text-[11px] leading-snug flex items-start gap-2 ${
              statusMsg.kind === 'ok'
                ? 'border-[var(--db-border,var(--border-subtle,#333537))] bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))]'
                : 'border-red-400/35 bg-red-500/10 text-red-300'
            }`}
          >
            {statusMsg.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <div className="font-bold">{statusMsg.text}</div>
              {statusMsg.hint && (
                <div className="opacity-85 text-[10.5px]">{statusMsg.hint}</div>
              )}
            </div>
          </div>
        )}

        {/* Show webCorsOriginList helper ONLY if extension bridge is missing AND test failed due to CORS/offline */}
        {!extensionDetected &&
          statusMsg?.kind === 'err' &&
          (statusMsg.code === 'CORS' || statusMsg.code === 'OFFLINE') && (
            <div className="p-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 space-y-2 text-[10.5px]">
              <p className="text-amber-200 leading-snug">
                Extension Bridge tidak terdeteksi. Pasang/reload ekstensi <strong>Philia</strong> agar tanpa setting CORS manual — atau tambahkan origin ini ke <code>webCorsOriginList</code> AnkiConnect:
              </p>
              <pre className="p-2 rounded-lg bg-black/40 border border-current/10 text-[10px] font-mono overflow-x-auto leading-relaxed">
                {corsSnippet}
              </pre>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(corsSnippet);
                  toast.success('Config AnkiConnect disalin');
                }}
                className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
              >
                <Copy className="w-3 h-3" />
                <span>Salin Config JSON</span>
              </button>
            </div>
          )}
      </div>

      {/* Deck & Note Type */}
      <div className="space-y-2.5 pt-2 border-t border-current/10">
        <label className="block space-y-1">
          <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
            Deck Tujuan
          </span>
          <select
            value={config.deckName}
            onChange={(e) => update({ deckName: e.target.value })}
            className="w-full rounded-xl border border-current/15 bg-black/25 px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
          >
            {decks.length === 0 ? (
              <option value="">-- Klik Tes Koneksi dulu --</option>
            ) : (
              decks.map((d) => (
                <option key={d} value={d} className="bg-slate-900 text-slate-100">
                  {d}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="block space-y-1">
          <span className={`flex items-center justify-between text-[11px] font-bold ${themeStyle.mutedText}`}>
            <span>Note Type</span>
            {loadingFields && <Loader2 className="w-3 h-3 animate-spin" />}
          </span>
          <select
            value={config.modelName}
            onChange={(e) => void handleModelChange(e.target.value)}
            className="w-full rounded-xl border border-current/15 bg-black/25 px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
          >
            {models.length === 0 ? (
              <option value="">-- Klik Tes Koneksi dulu --</option>
            ) : (
              models.map((m) => (
                <option key={m} value={m} className="bg-slate-900 text-slate-100">
                  {m}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="block space-y-1">
          <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
            Tags Default (pisah dengan koma)
          </span>
          <input
            type="text"
            value={config.tags}
            onChange={(e) => update({ tags: e.target.value })}
            placeholder="philia-reader, novel"
            className="w-full rounded-xl border border-current/15 bg-black/15 px-3 py-2 text-xs focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
          />
        </label>

        <div className="p-2.5 rounded-xl border border-current/12 bg-white/[0.03] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold leading-tight">
              Izinkan kartu duplikat (Allow Duplicates)
            </div>
            <p className={`text-[10px] leading-snug mt-0.5 ${themeStyle.mutedText}`}>
              Default OFF menampilkan penanda ! Ada jika kata sudah ada di deck tujuan (tetap bisa diklik untuk menambah kartu baru).
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.allowDuplicate}
            onClick={() => update({ allowDuplicate: !config.allowDuplicate })}
            className={`relative w-9 h-5 rounded-full border transition shrink-0 cursor-pointer ${
              config.allowDuplicate
                ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] border-[var(--db-border,var(--border-subtle,#333537))]'
                : 'bg-current/15 border-current/20'
            }`}
          >
            <span
              className={`block w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                config.allowDuplicate ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        {config.cachedFields.length > 0 && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <label className="block space-y-1">
              <span className={`block text-[10.5px] font-medium ${themeStyle.mutedText}`}>
                Field Audio Kata
              </span>
              <select
                value={
                  config.cachedFields.find((f) =>
                    (config.fieldMappings[f] ?? '').includes('{audio}')
                  ) ?? ''
                }
                onChange={(e) => {
                  const chosen = e.target.value;
                  const nextMap = { ...config.fieldMappings };
                  for (const f of config.cachedFields) {
                    if ((nextMap[f] ?? '').includes('{audio}')) {
                      nextMap[f] = nextMap[f].split('{audio}').join('').trim();
                    }
                  }
                  if (chosen) nextMap[chosen] = '{audio}';
                  update({ fieldMappings: nextMap });
                }}
                className="w-full rounded-lg border border-current/15 bg-black/25 px-2 py-1.5 text-[11px] font-medium focus:outline-none focus:border-white/35"
              >
                <option value="" className="bg-zinc-900 text-zinc-100">
                  Tidak diisi
                </option>
                {config.cachedFields.map((f) => (
                  <option key={f} value={f} className="bg-zinc-900 text-zinc-100">
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className={`block text-[10.5px] font-medium ${themeStyle.mutedText}`}>
                Field Audio Kalimat
              </span>
              <select
                value={
                  config.cachedFields.find((f) =>
                    (config.fieldMappings[f] ?? '').includes('{sentence-audio}')
                  ) ?? ''
                }
                onChange={(e) => {
                  const chosen = e.target.value;
                  const nextMap = { ...config.fieldMappings };
                  for (const f of config.cachedFields) {
                    if ((nextMap[f] ?? '').includes('{sentence-audio}')) {
                      nextMap[f] = nextMap[f].split('{sentence-audio}').join('').trim();
                    }
                  }
                  if (chosen) nextMap[chosen] = '{sentence-audio}';
                  update({ fieldMappings: nextMap });
                }}
                className="w-full rounded-lg border border-current/15 bg-black/25 px-2 py-1.5 text-[11px] font-medium focus:outline-none focus:border-white/35"
              >
                <option value="" className="bg-zinc-900 text-zinc-100">
                  Tidak diisi
                </option>
                {config.cachedFields.map((f) => (
                  <option key={f} value={f} className="bg-zinc-900 text-zinc-100">
                    {f}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {[
            {
              key: 'includeAudio' as const,
              label: 'Audio Kata',
              checked: config.includeAudio,
            },
            {
              key: 'includeSentenceAudio' as const,
              label: 'Audio Kalimat',
              checked: config.includeSentenceAudio ?? true,
            },
            {
              key: 'includePicture' as const,
              label: 'Gambar/GIF',
              checked: config.includePicture,
            },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => update({ [opt.key]: !opt.checked })}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                opt.checked
                  ? 'bg-white/[0.12] border-white/[0.2] text-white'
                  : themeStyle.subtleBtn
              }`}
            >
              {opt.checked ? '✓ ' : ''}
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Dynamic Field Mapping */}
      <div className="space-y-2.5 pt-2 border-t border-current/10">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold">
            Field Mapping
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAutoMap}
              className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
            >
              <span>Auto-Map</span>
            </button>
            <button
              type="button"
              onClick={handleClearMappings}
              title="Kosongkan semua mapping"
              className={`p-1 rounded-lg border cursor-pointer ${themeStyle.subtleBtn}`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {config.cachedFields.length === 0 ? (
          <div className={`p-3 rounded-xl border border-dashed border-current/20 text-[11px] text-center ${themeStyle.mutedText}`}>
            Klik <strong>Tes Koneksi</strong> dan pilih <strong>Note Type</strong> agar daftar field muncul otomatis.
          </div>
        ) : (
          <div className="space-y-2">
            {config.cachedFields.map((field) => {
              const val = config.fieldMappings[field] ?? '';
              return (
                <div
                  key={field}
                  className="p-2.5 rounded-xl border border-current/12 bg-black/15 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold truncate" title={field}>
                      {field}
                    </span>
                    <select
                      value=""
                      aria-label={`Pilih token untuk field ${field}`}
                      onChange={(e) => {
                        const tok = e.target.value;
                        if (tok) setFieldValue(field, tok);
                      }}
                      className="rounded-lg border border-current/15 bg-black/30 px-1.5 py-0.5 text-[10px] font-bold cursor-pointer"
                    >
                      <option value="" className="bg-slate-900">
                        + Pilih token...
                      </option>
                      {ANKI_FIELD_TOKENS.map((t) => (
                        <option
                          key={t.token}
                          value={t.token}
                          className="bg-slate-900 text-slate-100"
                        >
                          {t.token} — {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => setFieldValue(field, e.target.value)}
                    placeholder="(kosong)"
                    className="w-full rounded-lg border border-current/15 bg-black/20 px-2.5 py-1.5 text-[11px] font-mono focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
                  />
                </div>
              );
            })}

            {/* Quick reference chips */}
            <div className="pt-1 flex flex-wrap gap-1">
              {ANKI_FIELD_TOKENS.map((t) => (
                <button
                  key={t.token}
                  type="button"
                  title={`${t.label}: ${t.description} (klik untuk salin)`}
                  onClick={() => {
                    const target = config.cachedFields.find(
                      (f) => !config.fieldMappings[f]
                    );
                    if (target) {
                      appendFieldToken(target, t.token);
                      toast.success(`${t.token} → field "${target}"`);
                    } else {
                      void navigator.clipboard?.writeText(t.token);
                      toast.success(`Disalin: ${t.token}`);
                    }
                  }}
                  className={`px-1.5 py-0.5 rounded-md border border-current/15 bg-black/15 text-[9.5px] font-mono hover:border-[var(--db-border,var(--border-subtle,#333537))] cursor-pointer ${themeStyle.mutedText}`}
                >
                  {t.token}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Advanced Options Accordion (closed by default) */}
      <div className="pt-2 border-t border-current/10">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full flex items-center justify-between text-[11px] font-bold py-1 cursor-pointer opacity-80 hover:opacity-100"
        >
          <span>Opsi Lanjutan</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              showAdvanced ? 'rotate-180' : ''
            }`}
          />
        </button>
        {showAdvanced && (
          <div className="mt-2 p-2.5 rounded-xl border border-current/15 bg-black/20 space-y-3 text-[10.5px]">
            <label className="block space-y-1">
              <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
                API Key (Opsional)
              </span>
              <input
                type="password"
                value={config.apiKey}
                onChange={(e) => update({ apiKey: e.target.value })}
                placeholder="API Key (opsional)"
                autoComplete="off"
                className="w-full rounded-lg border border-current/15 bg-black/25 px-2.5 py-1.5 text-xs focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
              />
            </label>

            <div className="space-y-1.5">
              <span className={`block font-bold ${themeStyle.mutedText}`}>
                Referensi webCorsOriginList (hanya jika tanpa Extension Bridge)
              </span>
              <pre className="p-2 rounded-lg bg-black/40 border border-current/10 text-[10px] font-mono overflow-x-auto leading-relaxed">
                {corsSnippet}
              </pre>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(corsSnippet);
                  toast.success('Config AnkiConnect disalin');
                }}
                className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${themeStyle.subtleBtn}`}
              >
                <Copy className="w-3 h-3" />
                <span>Salin Config JSON</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
