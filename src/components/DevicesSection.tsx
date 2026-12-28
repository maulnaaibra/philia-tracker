import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  RefreshCw,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppIcon } from './AppIcon';
import { PhoneTrackerCard } from './PhoneTrackerCard';
import { DiscordPresenceControls } from './DiscordPresenceControls';
import { AnkiAddonCard } from './AnkiAddonCard';
import {
  getExtensionLiveState,
  type ExtensionLiveState,
} from '../lib/localBridge';
import {
  checkAnkiConnection,
  detectJapaneseDecks,
  fetchAnkiTodayStats,
  getTopLevelDeck,
  isLoopbackAnkiUrl,
  isMobileBrowser,
  loadAnkiSettings,
  requestAnkiOriginPermission,
  saveAnkiSettings,
  type AnkiConnectionCheck,
  type AnkiSettings,
  type AnkiTodayStats,
} from '../lib/ankiConnect';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface DevicesSectionProps {
  onSyncAnkiToday: (payload: {
    deckLabel: string;
    durationMinutes: number;
    cardsMined: number;
    reviewsToday: number;
    notesAdded?: number;
    cardsIntroduced?: number;
    usedExactTimer?: boolean;
    silent?: boolean;
  }) => Promise<void>;
}

function detectBrowserGuide(): {
  name: string;
  settingsUrl: string | null;
  steps: string[];
} {
  if (typeof navigator === 'undefined') {
    return { name: 'Browser', settingsUrl: null, steps: [] };
  }
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) {
    return {
      name: 'Microsoft Edge',
      settingsUrl: 'edge://settings/content/localNetworkAccess',
      steps: [
        'Klik ikon kunci/info di kiri address bar.',
        'Pilih "Local network access" lalu Allow.',
        'Kalau tidak muncul: buka edge://settings/content/localNetworkAccess, Add, tempel origin web ini, Allow.',
      ],
    };
  }
  if (/OPR\//.test(ua)) {
    return {
      name: 'Opera',
      settingsUrl: 'opera://settings/content/localNetworkAccess',
      steps: [
        'Klik ikon kunci di kiri address bar.',
        'Izinkan "Local network access".',
      ],
    };
  }
  if (/Chrome\//.test(ua)) {
    return {
      name: 'Chrome',
      settingsUrl: 'chrome://settings/content/localNetworkAccess',
      steps: [
        'Klik ikon info/kunci di kiri address bar.',
        'Pilih "Local network access" lalu Allow.',
        'Belum muncul? Buka chrome://settings/content/localNetworkAccess → Add → tempel origin web ini → Allow.',
      ],
    };
  }
  if (/Firefox\//.test(ua)) {
    return {
      name: 'Firefox',
      settingsUrl: null,
      steps: [
        'Firefox biasanya tidak memblokir 127.0.0.1 dari web HTTPS.',
        'Kalau tetap gagal, coba Chrome/Edge atau aplikasi Philia (APK/desktop).',
      ],
    };
  }
  if (/Safari\//.test(ua)) {
    return {
      name: 'Safari',
      settingsUrl: null,
      steps: [
        'Safari biasanya mengizinkan 127.0.0.1 dari web HTTPS.',
        'Kalau gagal, coba Chrome atau aplikasi Philia (APK/desktop).',
      ],
    };
  }
  return {
    name: 'Browser ini',
    settingsUrl: null,
    steps: [
      'Cari pengaturan "Local network access" / "akses jaringan lokal" di browser.',
      'Izinkan untuk origin web ini, lalu Test Koneksi lagi.',
    ],
  };
}

export const DevicesSection: React.FC<DevicesSectionProps> = ({
  onSyncAnkiToday,
}) => {
  const [ankiSettings, setAnkiSettings] =
    useState<AnkiSettings>(loadAnkiSettings);
  const [ankiCheck, setAnkiCheck] = useState<AnkiConnectionCheck | null>(null);
  const [ankiStats, setAnkiStats] = useState<AnkiTodayStats | null>(null);
  const [checkingAnki, setCheckingAnki] = useState(false);
  const [syncingAnki, setSyncingAnki] = useState(false);
  const [requestingAnkiPerm, setRequestingAnkiPerm] = useState(false);
  const [showAnkiGuide, setShowAnkiGuide] = useState(false);
  const [showExtensionGuide, setShowExtensionGuide] = useState(false);
  const [extState, setExtState] = useState<ExtensionLiveState | null>(null);

  useEffect(() => {
    let alive = true;
    const pollExt = async () => {
      try {
        const res = await getExtensionLiveState();
        if (alive) setExtState(res);
      } catch {
        // bridge unavailable
      }
    };
    void pollExt();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') void pollExt();
    }, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () =>
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const updateAnkiSetting = useCallback((patch: Partial<AnkiSettings>) => {
    setAnkiSettings((prev) => {
      const next = { ...prev, ...patch };
      saveAnkiSettings(next);
      return next;
    });
  }, []);

  const topLevelDecks = useMemo(() => {
    const raw = ankiCheck?.decks ?? [];
    return Array.from(new Set(raw.map(getTopLevelDeck)));
  }, [ankiCheck?.decks]);

  const ankiSummaryByDeck = useMemo(() => {
    const map = new Map<string, { reviews: number; minutes: number }>();
    for (const item of ankiStats?.allDecksSummary ?? []) {
      map.set(item.deck, { reviews: item.reviews, minutes: item.minutes });
    }
    return map;
  }, [ankiStats?.allDecksSummary]);

  const handleTestAnki = useCallback(
    async (silent = false) => {
      setCheckingAnki(true);
      const check = await checkAnkiConnection(ankiSettings.url);
      setAnkiCheck(check);

      if (check.connected) {
        try {
          const stats = await fetchAnkiTodayStats(
            ankiSettings.url,
            ankiSettings,
            ankiSettings.secondsPerReview
          );
          setAnkiStats(stats);
          if (!silent) {
            toast.success(
              check.viaExtension
                ? `Terhubung ke Anki via Ekstensi Philia (v${check.version})!`
                : `AnkiConnect v${check.version} terhubung!`,
              { id: 'anki-status' }
            );
          }
        } catch {
          if (!silent) {
            toast.success(
              check.viaExtension
                ? `Terhubung ke Anki via Ekstensi Philia (v${check.version})!`
                : `AnkiConnect v${check.version} terhubung!`,
              { id: 'anki-status' }
            );
          }
        }
      } else {
        setAnkiStats(null);
        if (!silent) {
          toast.error(
            check.errorKind === 'permission'
              ? 'Chrome memblokir akses jaringan lokal — klik Izinkan di address bar, lalu Test Koneksi lagi.'
              : 'AnkiConnect belum terhubung — lihat panduan di kartu AnkiConnect.',
            { id: 'anki-status' }
          );
        }
      }
      setCheckingAnki(false);
    },
    [ankiSettings]
  );

  const handleRequestAnkiPermission = useCallback(async () => {
    setRequestingAnkiPerm(true);
    const res = await requestAnkiOriginPermission(ankiSettings.url);
    if (res.ok) {
      toast.success('Izin Anki diberikan. Menguji ulang koneksi…');
      await handleTestAnki(false);
    } else {
      toast.error(
        `Izin otomatis gagal (${res.message ?? 'tidak didukung'}). Ikuti panduan config manual di bawah.`
      );
    }
    setRequestingAnkiPerm(false);
  }, [ankiSettings.url, handleTestAnki]);

  // Auto-probe Anki once on mount
  const initialAnkiProbeRef = useRef<string | null>(null);
  useEffect(() => {
    const probeKey = ankiSettings.url;
    if (initialAnkiProbeRef.current === probeKey) return;
    if (ankiCheck?.connected) {
      initialAnkiProbeRef.current = probeKey;
      return;
    }
    initialAnkiProbeRef.current = probeKey;
    void handleTestAnki(true);
  }, [ankiSettings.url, ankiCheck?.connected, handleTestAnki]);

  // Live refresh Anki stats whenever deck filter / introduced-cards / rollover setting changes
  useEffect(() => {
    if (!ankiCheck?.connected) return;
    let active = true;
    void fetchAnkiTodayStats(
      ankiSettings.url,
      ankiSettings,
      ankiSettings.secondsPerReview
    )
      .then((stats) => {
        if (active) setAnkiStats(stats);
      })
      .catch(() => {
        // ignore transient refresh failure
      });
    return () => {
      active = false;
    };
  }, [ankiCheck?.connected, ankiSettings]);

  const handleToggleDeckSelection = (deckName: string) => {
    const current = ankiSettings.selectedDecks ?? [];
    const exists = current.includes(deckName);
    const nextDecks = exists
      ? current.filter((d) => d !== deckName)
      : [...current, deckName];
    updateAnkiSetting({
      selectedDecks: nextDecks,
      selectedDeck: nextDecks.length === 1 ? nextDecks[0] : 'all',
    });
  };

  const handleSelectJapaneseDecks = () => {
    const jpDecks = detectJapaneseDecks(ankiCheck?.decks ?? []);
    if (jpDecks.length === 0) {
      toast('Tidak menemukan deck khusus Jepang; menggunakan Semua Deck.');
      updateAnkiSetting({ selectedDecks: [], selectedDeck: 'all' });
      return;
    }
    updateAnkiSetting({
      selectedDecks: jpDecks,
      selectedDeck: jpDecks.length === 1 ? jpDecks[0] : 'all',
    });
    toast.success(`${jpDecks.length} deck bahasa Jepang dipilih!`);
  };

  const handleSelectAllDecks = () => {
    updateAnkiSetting({ selectedDecks: [], selectedDeck: 'all' });
  };

  const ankiUrlIsLoopback = isLoopbackAnkiUrl(ankiSettings.url);
  const ankiBrowserIsMobile = isMobileBrowser();
  const ankiUrlIsPlainHttp =
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    /^http:\/\//i.test(ankiSettings.url.trim()) &&
    !ankiUrlIsLoopback;
  const ankiNeedsLocalNetworkPermission = ankiCheck?.errorKind === 'permission';
  const ankiShowGenericGuide =
    Boolean(ankiCheck) &&
    !ankiCheck?.connected &&
    ankiCheck?.errorKind !== 'permission' &&
    ankiCheck?.errorKind !== 'wrong-host';

  const handleSyncAnki = async () => {
    setSyncingAnki(true);
    try {
      const stats = await fetchAnkiTodayStats(
        ankiSettings.url,
        ankiSettings,
        ankiSettings.secondsPerReview
      );
      setAnkiStats(stats);
      if (stats.reviewsToday === 0 && stats.newCardsToday === 0) {
        toast('Belum ada review atau kartu baru Anki di deck terpilih hari ini.');
        setSyncingAnki(false);
        return;
      }
      await onSyncAnkiToday({
        deckLabel: stats.selectedDeckLabel,
        durationMinutes: Math.max(1, stats.actualMinutes),
        cardsMined: stats.newCardsToday,
        reviewsToday: stats.reviewsToday,
        notesAdded: stats.notesAddedToday,
        cardsIntroduced: stats.cardsIntroducedToday,
        usedExactTimer: stats.usedExactTimer,
      });
    } catch {
      toast.error('Gagal mengambil statistik Anki hari ini');
    } finally {
      setSyncingAnki(false);
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      toast.success('Philia Tracker diinstall ke perangkatmu!');
      setInstallPrompt(null);
    }
  };

  return (
    <div className="db-page">
      <div>
        <h2 className="db-page-title">Perangkat &amp; Integrasi</h2>
        <p className="db-muted mt-1">
          Ekstensi browser, sinkronisasi AnkiConnect, dan pelacakan di perangkat mobile.
        </p>
      </div>

      {/* Section 1: Ekstensi Browser */}
      <section className="db-section space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--db-ink-muted)' }} />
              <h3 className="db-section-title">Ekstensi Browser (Philia v2.5)</h3>
              <span className="inline-flex items-center gap-1.5 db-muted">
                <span
                  className="db-status-dot"
                  data-tone={
                    extState?.ok
                      ? (extState.version || '').startsWith('2.')
                        ? undefined
                        : 'warn'
                      : undefined
                  }
                  style={
                    !extState?.ok
                      ? { backgroundColor: 'var(--db-ink-faint)' }
                      : undefined
                  }
                />
                <span>
                  {extState?.ok
                    ? (extState.version || '').startsWith('2.')
                      ? `Terhubung · v${extState.version}`
                      : `Versi lama (${extState.version || 'v1.x'})`
                    : 'Belum terdeteksi'}
                </span>
              </span>
              {(extState?.pendingCount ?? 0) > 0 && (
                <span className="db-muted">
                  · {extState?.pendingCount} sesi menunggu sinkron
                </span>
              )}
            </div>
            <p className="db-muted leading-relaxed">
              Deteksi otomatis menonton video browser (termasuk iframe), hitung
              karakter &amp; kata manga/novel Jepang (MangaDex, Mokuro, Syosetu,
              Kakuyomu, Ttsu), tracking sesi Anki opsional, serta jembatan
              AnkiConnect tanpa konfigurasi CORS manual.
            </p>
          </div>

          <a
            href={`${import.meta.env.BASE_URL}downloads/Philia-Browser-Extension.zip`}
            download="Philia-Browser-Extension.zip"
            className="db-btn-secondary shrink-0"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
            Unduh ekstensi v2.5
          </a>
        </div>

        {extState?.ok && extState.liveSession && (
          <div
            className="p-3 rounded-[6px] flex items-center justify-between gap-3 flex-wrap"
            style={{
              backgroundColor: 'var(--db-surface-subtle)',
              border: '1px solid var(--db-border)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AppIcon
                processName={extState.liveSession.browser || 'browser'}
                title={extState.liveSession.site || extState.liveSession.title}
                sizeClass="w-8 h-8"
                roundedClass="rounded-[6px]"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  <span className="db-status-dot" />
                  <span className="font-semibold truncate max-w-[260px]" style={{ color: 'var(--db-ink)' }}>
                    {extState.liveSession.title}
                  </span>
                  <span className="db-muted">
                    · {extState.liveSession.mode === 'anki'
                      ? 'Review Anki'
                      : extState.liveSession.mode === 'reading'
                        ? 'Membaca'
                        : extState.liveSession.mode === 'listening'
                          ? 'Mendengarkan'
                          : 'Menonton'}
                  </span>
                </div>
                <div className="db-muted tabular-nums mt-0.5">
                  Durasi {Math.floor((extState.liveSession.activeSeconds || 0) / 60)}:
                  {String((extState.liveSession.activeSeconds || 0) % 60).padStart(2, '0')}
                  {(extState.liveSession.chars ?? 0) > 0 &&
                    ` · ${(extState.liveSession.chars ?? 0).toLocaleString('id-ID')} kar`}
                  {(extState.liveSession.words ?? 0) > 0 &&
                    ` · ~${(extState.liveSession.words ?? 0).toLocaleString('id-ID')} kata`}
                  {(extState.liveSession.pages ?? 0) > 0 &&
                    ` · ${extState.liveSession.pages} hal`}
                </div>
              </div>
            </div>
            <span className="db-muted inline-flex items-center gap-1">
              <Activity className="w-3.5 h-3.5" strokeWidth={1.5} />
              Sedang direkam live
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowExtensionGuide((v) => !v)}
          className="db-btn-text"
        >
          {showExtensionGuide ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
          {showExtensionGuide ? 'Sembunyikan panduan' : 'Cara pasang ekstensi'}
        </button>

        {showExtensionGuide && (
          <div className="db-panel space-y-2.5 text-xs">
            <ol className="list-decimal pl-4 space-y-1.5 db-muted leading-relaxed">
              <li>Ekstrak ZIP ekstensi di folder permanen.</li>
              <li>
                Buka <code className="text-[11px]">chrome://extensions</code>{' '}
                (atau Edge/Brave extensions).
              </li>
              <li>
                Aktifkan <strong style={{ color: 'var(--db-ink)' }}>Developer mode</strong> →{' '}
                <strong style={{ color: 'var(--db-ink)' }}>Load unpacked</strong> → pilih folder hasil ekstrak.
              </li>
              <li>
                Buka situs anime, YouTube, Netflix, MangaDex, Mokuro, atau Syosetu — durasi dan karakter dihitung otomatis beserta jembatan AnkiConnect.
              </li>
            </ol>
          </div>
        )}
      </section>

      <section className="db-section">
        <DiscordPresenceControls />
      </section>

      <PhoneTrackerCard />

      {/* Section 2: Integrasi AnkiConnect & HP */}
      <div className="grid lg:grid-cols-2 gap-8">
        <section className="db-section space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <BookOpen className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--db-ink-muted)' }} />
              <h3 className="db-section-title">Integrasi AnkiConnect</h3>
              {ankiCheck?.connected && (
                <span className="inline-flex items-center gap-1.5 db-muted tabular-nums">
                  <span className="db-status-dot" />
                  <span>
                    {ankiCheck.viaExtension
                      ? `Terhubung ke Anki via Ekstensi Philia · v${ankiCheck.version}`
                      : `Terhubung · v${ankiCheck.version}`}
                  </span>
                </span>
              )}
            </div>
            <p className="db-muted">
              Tarik jumlah review &amp; kartu baru hari ini langsung dari Anki PC.
            </p>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={ankiSettings.url}
              onChange={(e) => updateAnkiSetting({ url: e.target.value })}
              aria-label="URL AnkiConnect"
              className="db-input flex-1 min-w-0"
            />
            <button
              type="button"
              disabled={checkingAnki}
              onClick={() => void handleTestAnki(false)}
              className="db-btn-secondary shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${checkingAnki ? 'animate-spin' : ''}`}
                strokeWidth={1.5}
              />
              Test koneksi
            </button>
          </div>

          {ankiUrlIsPlainHttp && (
            <p className="db-muted leading-relaxed">
              URL http:// ke perangkat lain akan diblokir browser (mixed content). Gunakan endpoint https:// (mis. Tailscale Serve).
            </p>
          )}

          {ankiBrowserIsMobile && ankiUrlIsLoopback && (
            <p className="db-muted leading-relaxed">
              Mode HP: 127.0.0.1 dipakai untuk AnkiConnect di HP ini sendiri (mis. Kioku / AnkiDroid).
            </p>
          )}

          {ankiNeedsLocalNetworkPermission && (
            <div className="db-panel space-y-2 text-xs">
              <div className="font-semibold" style={{ color: 'var(--db-ink)' }}>
                Browser memblokir akses ke jaringan lokal
              </div>
              <p className="db-muted leading-relaxed">
                Chrome 141+ meminta izin sebelum web publik menghubungi 127.0.0.1.
              </p>
              <ol className="list-decimal pl-4 space-y-1 db-muted">
                <li>Klik ikon info/kunci di kiri address bar.</li>
                <li>Pilih Izinkan / Allow pada &ldquo;Jaringan lokal&rdquo;.</li>
                <li>Klik Test koneksi lagi.</li>
              </ol>
              <button
                type="button"
                disabled={checkingAnki}
                onClick={() => void handleTestAnki(false)}
                className="db-btn-secondary"
              >
                {checkingAnki ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Coba lagi
              </button>
            </div>
          )}

          {ankiCheck?.errorKind === 'wrong-host' && (
            <div className="db-panel space-y-1.5 text-xs">
              <div className="font-semibold" style={{ color: 'var(--db-ink)' }}>
                Alamat AnkiConnect tidak bisa dipakai di HP
              </div>
              <p className="db-muted leading-relaxed">
                127.0.0.1 di HP merujuk ke perangkat HP sendiri. Ganti URL dengan alamat HTTPS PC/server yang menjalankan Anki.
              </p>
            </div>
          )}

          {ankiShowGenericGuide && (
            <div className="db-panel space-y-2.5 text-xs">
              <div className="font-semibold" style={{ color: 'var(--db-ink)' }}>
                Belum terhubung ke Anki
              </div>
              {extState?.ok || ankiCheck?.extensionDetected ? (
                <ol className="list-decimal pl-4 space-y-1 db-muted">
                  <li>
                    Ekstensi Philia sudah aktif — kamu <strong style={{ color: 'var(--db-ink)' }}>tidak perlu</strong> memasang file <code className="font-mono">.ankiaddon</code> atau mengedit <code className="font-mono">webCorsOriginList</code>.
                  </li>
                  <li>Pastikan Anki Desktop terbuka dan add-on AnkiConnect (kode 2055492159) terpasang.</li>
                  <li>Tekan Test koneksi.</li>
                </ol>
              ) : (
                <ol className="list-decimal pl-4 space-y-1 db-muted">
                  <li>Pastikan Anki terbuka dan add-on AnkiConnect (kode 2055492159) terpasang.</li>
                  <li>
                    Rekomendasi: pasang <strong style={{ color: 'var(--db-ink)' }}>Ekstensi Philia v2.5</strong> di kartu atas agar langsung terhubung tanpa edit Anki atau setup <code className="font-mono">.ankiaddon</code>.
                  </li>
                  <li>Tekan Test koneksi.</li>
                </ol>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <a
                  href={`${import.meta.env.BASE_URL}downloads/Philia-AnkiSetup.ankiaddon`}
                  download
                  className="db-btn-secondary"
                >
                  <Download className="w-3.5 h-3.5" />
                  Alternatif tanpa ekstensi (.ankiaddon)
                </a>
                <button
                  type="button"
                  disabled={requestingAnkiPerm}
                  onClick={() => void handleRequestAnkiPermission()}
                  className="db-btn-secondary"
                >
                  {requestingAnkiPerm ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Minta izin (1 klik)
                </button>
                <a
                  href={`${import.meta.env.BASE_URL}downloads/Setup-AnkiConnect.bat`}
                  download
                  className="db-btn-text"
                >
                  Alternatif Windows (.bat)
                </a>
              </div>
              {ankiCheck?.error && (
                <details className="db-faint">
                  <summary className="cursor-pointer">Detail error</summary>
                  <div className="break-words mt-1">{ankiCheck.error}</div>
                </details>
              )}
            </div>
          )}

          {ankiCheck?.connected && (
            <div className="space-y-5 pt-2">
              {/* Scrollable checklist table for Filter deck Anki (zero green pills) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="db-label">
                    Filter deck Anki (
                    {(ankiSettings.selectedDecks ?? []).length === 0
                      ? 'Semua deck'
                      : `${ankiSettings.selectedDecks.length} terpilih`}
                    )
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleSelectJapaneseDecks}
                      className="db-btn-text"
                    >
                      Pilih deck Jepang
                    </button>
                    <button
                      type="button"
                      onClick={handleSelectAllDecks}
                      className="db-btn-text"
                      style={{
                        color:
                          (ankiSettings.selectedDecks ?? []).length === 0
                            ? 'var(--db-ink)'
                            : undefined,
                      }}
                    >
                      Semua
                    </button>
                  </div>
                </div>

                <div className="db-ledger-list max-h-48 overflow-y-auto pr-1">
                  {topLevelDecks.map((deck) => {
                    const selected = (ankiSettings.selectedDecks ?? []).includes(deck);
                    const todayInfo = ankiSummaryByDeck.get(deck);
                    return (
                      <div key={deck} className="db-ledger-item">
                        <label className="db-ledger-row cursor-pointer py-2 !mx-0 !px-1">
                          <span className="inline-flex items-center gap-2.5 min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => handleToggleDeckSelection(deck)}
                              className="w-3.5 h-3.5 shrink-0 db-range"
                            />
                            <span
                              className="text-xs truncate"
                              style={{
                                color: selected ? 'var(--db-ink)' : 'var(--db-ink-muted)',
                                fontWeight: selected ? 600 : 400,
                              }}
                            >
                              {deck}
                            </span>
                          </span>
                          <span className="db-faint tabular-nums shrink-0">
                            {todayInfo
                              ? `${todayInfo.reviews} rev · ${todayInfo.minutes}m`
                              : '—'}
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="db-label block">Rollover jam hari baru</label>
                  <select
                    value={String(ankiSettings.rolloverHour)}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateAnkiSetting({
                        rolloverHour: v === 'auto' ? 'auto' : Number(v),
                      });
                    }}
                    className="db-select w-full"
                  >
                    <option value="auto">
                      Auto (
                      {ankiStats
                        ? `${String(ankiStats.detectedRolloverHour).padStart(2, '0')}:00`
                        : 'Anki'}
                      )
                    </option>
                    {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                      <option key={h} value={String(h)}>
                        {String(h).padStart(2, '0')}:00 WIB
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="db-label block">Fallback detik / review</label>
                  <input
                    type="number"
                    min={3}
                    max={60}
                    value={ankiSettings.secondsPerReview}
                    onChange={(e) =>
                      updateAnkiSetting({
                        secondsPerReview: Number(e.target.value),
                      })
                    }
                    className="db-input w-full tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <label className="inline-flex items-start gap-2 cursor-pointer db-muted">
                  <input
                    type="checkbox"
                    checked={ankiSettings.includeIntroducedCards}
                    onChange={(e) =>
                      updateAnkiSetting({
                        includeIntroducedCards: e.target.checked,
                      })
                    }
                    className="w-3.5 h-3.5 mt-0.5 shrink-0 db-range"
                  />
                  <span>
                    Hitung kartu baru yang dipelajari hari ini (introduced:1) + catatan dibuat (added:1)
                  </span>
                </label>
                <label className="inline-flex items-start gap-2 cursor-pointer db-muted">
                  <input
                    type="checkbox"
                    checked={ankiSettings.autoSync}
                    onChange={(e) =>
                      updateAnkiSetting({ autoSync: e.target.checked })
                    }
                    className="w-3.5 h-3.5 mt-0.5 shrink-0 db-range"
                  />
                  <span>
                    Auto-sync statistik Anki setiap 5 menit (anti-duplikat)
                  </span>
                </label>
              </div>

              {ankiStats && (
                <div className="space-y-3">
                  <div className="db-stat-strip db-stat-strip-cols-4">
                    <div className="db-stat-cell space-y-0.5">
                      <div className="db-label">Review</div>
                      <div className="db-metric-md">
                        {ankiStats.reviewsToday.toLocaleString('id-ID')}
                      </div>
                      <div className="db-faint tabular-nums">
                        {ankiStats.uniqueCardsReviewedToday} unik
                      </div>
                    </div>
                    <div className="db-stat-cell space-y-0.5">
                      <div className="db-label">Durasi</div>
                      <div className="db-metric-md">
                        {ankiStats.actualMinutes}m
                      </div>
                      <div className="db-faint">
                        {ankiStats.usedExactTimer ? 'Revlog asli' : 'Estimasi'}
                      </div>
                    </div>
                    <div className="db-stat-cell space-y-0.5">
                      <div className="db-label">Ditambang</div>
                      <div className="db-metric-md">
                        +{ankiStats.notesAddedToday}
                      </div>
                      <div className="db-faint">added:1</div>
                    </div>
                    <div className="db-stat-cell space-y-0.5">
                      <div className="db-label">Dipelajari</div>
                      <div className="db-metric-md">
                        +{ankiStats.cardsIntroducedToday}
                      </div>
                      <div className="db-faint tabular-nums">
                        Log: +{ankiStats.newCardsToday}
                      </div>
                    </div>
                  </div>

                  {ankiStats.allDecksSummary.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between db-label tabular-nums">
                        <span>Aktivitas deck hari ini</span>
                        <span>
                          Rollover {String(ankiStats.detectedRolloverHour).padStart(2, '0')}:00
                        </span>
                      </div>
                      <div className="db-ledger-list max-h-28 overflow-y-auto pr-1">
                        {ankiStats.allDecksSummary.map((row) => {
                          const included =
                            (ankiSettings.selectedDecks ?? []).length === 0 ||
                            ankiSettings.selectedDecks.includes(row.deck);
                          return (
                            <div
                              key={row.deck}
                              className="db-ledger-item py-1.5 flex items-center justify-between text-xs tabular-nums"
                              style={{
                                color: included ? 'var(--db-ink)' : 'var(--db-ink-faint)',
                                textDecoration: included ? 'none' : 'line-through',
                              }}
                            >
                              <span className="truncate pr-2">{row.deck}</span>
                              <span className="shrink-0 db-muted">
                                {row.reviews} rev · {row.minutes}m
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={syncingAnki}
                onClick={handleSyncAnki}
                className="db-btn-secondary w-full"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncingAnki ? 'animate-spin' : ''}`}
                  strokeWidth={1.5}
                />
                {syncingAnki
                  ? 'Menyinkronkan...'
                  : 'Sinkronkan statistik Anki hari ini'}
              </button>
            </div>
          )}

          <div
            className="pt-3"
            style={{ borderTop: '1px solid var(--db-border)' }}
          >
            <button
              type="button"
              onClick={() => setShowAnkiGuide(!showAnkiGuide)}
              className="db-btn-text"
            >
              Cara menghubungkan Anki (panduan lengkap)
              {showAnkiGuide ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showAnkiGuide && (
              <div className="mt-3 space-y-2.5 text-xs">
                {(() => {
                  const guide = detectBrowserGuide();
                  return (
                    <>
                      <div className="db-muted">
                        Browser terdeteksi:{' '}
                        <strong style={{ color: 'var(--db-ink)' }}>
                          {guide.name}
                        </strong>
                        {guide.settingsUrl && (
                          <span className="ml-2 break-all">{guide.settingsUrl}</span>
                        )}
                      </div>

                      <ol className="list-decimal pl-4 space-y-2 db-muted leading-relaxed">
                        <li>
                          <strong style={{ color: 'var(--db-ink)' }}>
                            Pasang AnkiConnect di Anki
                          </strong>{' '}
                          (kode 2055492159) lalu restart Anki.
                        </li>
                        <li>
                          <strong style={{ color: 'var(--db-ink)' }}>
                            Hubungkan tanpa konfigurasi CORS
                          </strong>{' '}
                          dengan memasang Ekstensi Philia v2.5 (langsung terhubung ke{' '}
                          <code className="font-mono">127.0.0.1:8765</code>). Alternatif jika
                          tanpa ekstensi: pasang file <code className="font-mono">.ankiaddon</code>{' '}
                          lalu restart Anki.
                        </li>
                        <li>
                          <strong style={{ color: 'var(--db-ink)' }}>
                            Izinkan jaringan lokal ({guide.name})
                          </strong>{' '}
                          sekali untuk origin <code>{location.origin}</code>.
                        </li>
                        <li>
                          <strong style={{ color: 'var(--db-ink)' }}>
                            Tes koneksi
                          </strong>{' '}
                          — jika terhubung, statistik Anki masuk ke profil dan leaderboard.
                        </li>
                      </ol>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </section>

        <section className="db-section">
          <AnkiAddonCard compact />
        </section>

        <section className="db-section space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Smartphone className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--db-ink-muted)' }} />
              <h3 className="db-section-title">HP (Android / iOS) &amp; Background Timer</h3>
              <span className="inline-flex items-center gap-1.5 db-muted">
                <span className="db-status-dot" />
                <span>Background-Safe</span>
              </span>
            </div>
            <p className="db-muted leading-relaxed">
              Stopwatch di tab Overview memakai timestamp perangkat sehingga
              waktu tetap akurat walau HP dikunci atau tab ditutup.
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <div className="db-label">Panduan tracking di HP</div>
            <ol className="list-decimal pl-4 space-y-1.5 db-muted leading-relaxed">
              <li>
                Buka <strong style={{ color: 'var(--db-ink)' }}>philiatracker.my.id</strong> di browser HP dan login dengan akun yang sama.
              </li>
              <li>
                Di tab <strong style={{ color: 'var(--db-ink)' }}>Overview</strong>, tekan Mulai timer saat belajar dan Selesai saat sudah beres.
              </li>
              <li>
                Lupa menyalakan timer? Catat manual lewat tombol Catat Sesi di header.
              </li>
              <li>
                Deteksi otomatis aplikasi native HP tidak didukung oleh Android — otomatis hanya tersedia lewat ekstensi browser PC.
              </li>
              <li>
                Semua data HP dan PC tersinkron ke akun yang sama.
              </li>
            </ol>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <a
              href="https://github.com/maulnaaibra/philia-tracker/releases/latest/download/PhiliaTracker-0.1.0.apk"
              target="_blank"
              rel="noopener noreferrer"
              className="db-btn-secondary flex-1"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
              Unduh APK Android (opsional)
            </a>

            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="db-btn-secondary flex-1"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                Install sebagai PWA
              </button>
            )}
          </div>

          {!installPrompt && (
            <p className="db-faint leading-relaxed">
              Tips install: di Chrome Android ketuk ⋮ → Install app, atau di Safari iOS ketuk Share → Add to Home Screen.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
