import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  RefreshCw,
  Smartphone,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppIcon } from './AppIcon';
import { PhoneTrackerCard } from './PhoneTrackerCard';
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
            toast.success(`AnkiConnect v${check.version} terhubung!`, {
              id: 'anki-status',
            });
          }
        } catch {
          if (!silent) {
            toast.success(`AnkiConnect v${check.version} terhubung!`, {
              id: 'anki-status',
            });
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
    <div className="space-y-6">
      <div className="card-pro p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-600">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-semibold text-slate-900">
                  Ekstensi Browser (Philia v2.0)
                </h3>
                {extState?.ok ? (
                  (extState.version || '').startsWith('2.') ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      Terhubung • v{extState.version}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                      <RefreshCw className="w-3 h-3" />
                      Versi Lama ({extState.version || 'v1.x'}) — Update ZIP
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                    <WifiOff className="w-3 h-3" />
                    Belum Terpasang / Tidak Terdeteksi
                  </span>
                )}
                {(extState?.pendingCount ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                    {extState?.pendingCount} sesi siap disinkronkan
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Deteksi otomatis menonton video browser (termasuk pemutar anime{' '}
                <span className="font-mono">iframe</span>), hitung karakter &amp;
                kata manga/novel Jepang secara live (MangaDex, Mokuro, Syosetu,
                Kakuyomu, Ttsu), tracking sesi review Anki opsional, serta
                jembatan AnkiConnect langsung di browser.
              </p>
            </div>
          </div>

          <a
            href={`${import.meta.env.BASE_URL}downloads/Philia-Browser-Extension.zip`}
            download="Philia-Browser-Extension.zip"
            className="btn-crimson px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Ekstensi v2.0
          </a>
        </div>

        {extState?.ok && extState.liveSession && (
          <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <AppIcon
                processName={extState.liveSession.browser || 'browser'}
                title={extState.liveSession.site || extState.liveSession.title}
                sizeClass="w-8 h-8"
                roundedClass="rounded-lg"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-xs font-bold text-slate-900 truncate max-w-[260px]">
                    {extState.liveSession.title}
                  </span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white text-sky-700 border border-sky-200">
                    {extState.liveSession.mode === 'anki'
                      ? 'Review Anki'
                      : extState.liveSession.mode === 'reading'
                        ? 'Membaca'
                        : extState.liveSession.mode === 'listening'
                          ? 'Mendengarkan'
                          : 'Menonton'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 flex items-center gap-2 flex-wrap mt-0.5 tabular-nums">
                  <span>
                    Durasi:{' '}
                    {Math.floor((extState.liveSession.activeSeconds || 0) / 60)}:
                    {String((extState.liveSession.activeSeconds || 0) % 60).padStart(
                      2,
                      '0'
                    )}
                  </span>
                  {(extState.liveSession.chars ?? 0) > 0 && (
                    <span>
                      • {(extState.liveSession.chars ?? 0).toLocaleString('id-ID')} kar
                    </span>
                  )}
                  {(extState.liveSession.words ?? 0) > 0 && (
                    <span>
                      • ~{(extState.liveSession.words ?? 0).toLocaleString('id-ID')}{' '}
                      kata
                    </span>
                  )}
                  {(extState.liveSession.pages ?? 0) > 0 && (
                    <span>• {extState.liveSession.pages} hal</span>
                  )}
                </div>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-sky-700 inline-flex items-center gap-1">
              {extState.liveSession.mode === 'reading' ? (
                <BookOpen className="w-3.5 h-3.5" />
              ) : (
                <Activity className="w-3.5 h-3.5" />
              )}
              Sedang direkam live
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowExtensionGuide((v) => !v)}
          className="text-[11px] font-bold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 cursor-pointer"
        >
          {showExtensionGuide ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
          {showExtensionGuide ? 'Sembunyikan' : 'Cara pasang ekstensi (sekali saja)'}
        </button>

        {showExtensionGuide && (
          <div className="space-y-2.5">
            <a
              href={`${import.meta.env.BASE_URL}downloads/Philia-Browser-Extension.zip`}
              download="Philia-Browser-Extension.zip"
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Ekstensi v2.0
            </a>
            <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-600">
              <li>Ekstrak ZIP-nya di folder permanen.</li>
              <li>
                Buka <span className="font-mono">chrome://extensions</span>{' '}
                (atau <span className="font-mono">edge://extensions</span> /{' '}
                <span className="font-mono">brave://extensions</span>).
              </li>
              <li>
                Aktifkan <b>Developer mode</b> → <b>Load unpacked</b> → pilih
                folder hasil ekstrak (berisi{' '}
                <span className="font-mono">manifest.json</span>).
              </li>
              <li>
                Buka situs anime, YouTube, Netflix, MangaDex, Mokuro, atau
                Syosetu — badge hijau di pojok layar akan menghitung menit dan
                karakter/kata otomatis (termasuk pause otomatis saat idle dan
                jembatan AnkiConnect). Untuk aplikasi desktop native seperti
                MPV/VLC, catat sesi secara manual lewat tombol{' '}
                <b>+ Catat Sesi</b>.
              </li>
            </ol>
            <p className="text-[11px] text-slate-400">
              Data sesi disimpan lokal di ekstensi dan dikirim langsung ke tab
              Philia Tracker.
            </p>
          </div>
        )}
      </div>

      <PhoneTrackerCard />

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card-pro p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div
              className={`p-2.5 rounded-xl border ${
                ankiCheck?.connected
                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-semibold text-slate-900">
                  Integrasi AnkiConnect
                </h3>
                {ankiCheck?.connected && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3 h-3" />v{ankiCheck.version}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Tarik jumlah review & kartu baru yang ditambang hari ini
                langsung dari Anki PC.
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={ankiSettings.url}
              onChange={(e) => updateAnkiSetting({ url: e.target.value })}
              aria-label="URL AnkiConnect"
              className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-rose-500 focus:bg-white"
            />
            <button
              type="button"
              disabled={checkingAnki}
              onClick={() => void handleTestAnki(false)}
              className="btn-crimson px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${checkingAnki ? 'animate-spin' : ''}`}
              />
              Test Koneksi
            </button>
          </div>

          {ankiUrlIsPlainHttp && (
            <p className="text-[10px] text-amber-700 leading-relaxed">
              URL <span className="font-mono">http://</span> ke perangkat lain
              akan diblokir browser (mixed content). Pakai endpoint{' '}
              <span className="font-mono">https://</span> — misalnya Tailscale
              Serve (<span className="font-mono">tailscale serve</span>) di PC
              yang menjalankan Anki.
            </p>
          )}

          {ankiBrowserIsMobile && ankiUrlIsLoopback && (
            <p className="text-[10px] text-emerald-700 leading-relaxed">
              Mode HP: <span className="font-mono">127.0.0.1</span> dipakai untuk
              AnkiConnect yang berjalan di HP ini sendiri (mis. Kioku / AnkiDroid).
            </p>
          )}

          {ankiNeedsLocalNetworkPermission && (
            <div className="rounded-xl bg-white border border-slate-300 p-3 text-[11px] text-slate-800 space-y-2 shadow-sm">
              <div className="font-bold text-slate-900">
                Browser memblokir akses ke jaringan lokal
              </div>
              <p className="leading-relaxed text-slate-700">
                Chrome 141+ minta izin dulu sebelum web publik boleh menghubungi{' '}
                <span className="font-mono">127.0.0.1</span>. Anki-nya sendiri
                tidak bermasalah.
              </p>
              <ol className="list-decimal pl-4 space-y-1 text-slate-700">
                <li>
                  Klik ikon{' '}
                  <span className="font-mono font-bold">&#9432;</span> /{' '}
                  <span className="font-mono font-bold">&#128274;</span> di kiri
                  address bar (sebelah URL).
                </li>
                <li>
                  Pilih <b>Izinkan / Allow</b> pada &ldquo;jaringan lokal&rdquo;.
                </li>
                <li>
                  Klik <b>Test Koneksi</b> lagi.
                </li>
              </ol>
              <p className="text-[10px] leading-relaxed text-slate-600">
                Belum muncul? Buka{' '}
                <span className="font-mono">
                  chrome://settings/content/localNetworkAccess
                </span>{' '}
                &rarr; Add &rarr; masukkan{' '}
                <span className="font-mono">{location.origin}</span> &rarr; Allow.
              </p>
              <button
                type="button"
                disabled={checkingAnki}
                onClick={() => void handleTestAnki(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {checkingAnki ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                Coba Lagi
              </button>
            </div>
          )}

          {ankiCheck?.errorKind === 'wrong-host' && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900 space-y-2">
              <div className="font-bold">
                Alamat AnkiConnect tidak bisa dipakai di HP
              </div>
              <p className="leading-relaxed">
                <span className="font-mono">127.0.0.1</span> di HP berarti HP itu
                sendiri. Ganti URL di atas dengan alamat PC/server yang
                menjalankan Anki, dan pastikan pakai{' '}
                <span className="font-mono">https://</span>.
              </p>
              <p className="text-[10px] leading-relaxed">
                Contoh di PC: <span className="font-mono">tailscale serve --bg
                --https=8443 http://127.0.0.1:8765</span> lalu isi{' '}
                <span className="font-mono">
                  https://nama-pc.tailxxxx.ts.net:8443
                </span>
                . HP cukup terhubung ke Tailscale yang sama.
              </p>
            </div>
          )}

          {ankiShowGenericGuide && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900 space-y-2">
              <div className="font-bold">Belum terhubung ke Anki</div>
              <p className="leading-relaxed">
                Cukup 3 langkah, tanpa edit config manual. Izin web Philia
                dipasang otomatis oleh file setup.
              </p>
              <ol className="list-decimal pl-4 space-y-1">
                <li>
                  Pastikan <b>Anki terbuka</b> dan add-on <b>AnkiConnect</b>{' '}
                  (kode <span className="font-mono font-bold">2055492159</span>)
                  sudah terpasang.
                </li>
                <li>
                  Unduh file setup, lalu di Anki:{' '}
                  <b>Tools &rarr; Add-ons &rarr; Install from file…</b> pilih
                  file itu.
                </li>
                <li>
                  <b>Restart Anki</b>, lalu tekan <b>Test Koneksi</b> di atas.
                </li>
              </ol>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`${import.meta.env.BASE_URL}downloads/Philia-AnkiSetup.ankiaddon`}
                  download
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3 h-3" />
                  Unduh Setup Anki (.ankiaddon)
                </a>
                <button
                  type="button"
                  disabled={requestingAnkiPerm}
                  onClick={() => void handleRequestAnkiPermission()}
                  className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  {requestingAnkiPerm ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  Minta Izin (1 klik)
                </button>
                <a
                  href={`${import.meta.env.BASE_URL}downloads/Setup-AnkiConnect.bat`}
                  download
                  className="text-[10px] font-semibold text-amber-700 underline underline-offset-2 hover:text-amber-900"
                >
                  Alternatif Windows (.bat)
                </a>
              </div>
              <p className="text-[10px] text-amber-800/90 leading-relaxed">
                Catatan: kalau add-on lain memakai port <b>8765</b>, AnkiConnect
                tidak bisa jalan. Tutup aplikasi itu atau ganti port-nya.
              </p>
              {ankiCheck?.error && (
                <details className="text-[10px] text-amber-800">
                  <summary className="cursor-pointer font-semibold">
                    Detail error
                  </summary>
                  <div className="font-mono break-words mt-1">
                    {ankiCheck.error}
                  </div>
                </details>
              )}
            </div>
          )}

          {ankiCheck?.connected && (
            <div className="space-y-3.5 pt-1">
              {/* Deck Scope Controls */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Filter Deck Anki ({(ankiSettings.selectedDecks ?? []).length === 0 ? 'Semua Deck' : `${ankiSettings.selectedDecks.length} Terpilih`})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSelectJapaneseDecks}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 border border-rose-200 text-[11px] font-bold text-rose-700 hover:text-white transition cursor-pointer"
                    >
                      Pilih Deck Jepang
                    </button>
                    <button
                      type="button"
                      onClick={handleSelectAllDecks}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                        (ankiSettings.selectedDecks ?? []).length === 0
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semua
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {topLevelDecks.map((deck) => {
                    const selected = (ankiSettings.selectedDecks ?? []).includes(
                      deck
                    );
                    const todayInfo = ankiSummaryByDeck.get(deck);
                    return (
                      <button
                        key={deck}
                        type="button"
                        onClick={() => handleToggleDeckSelection(deck)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                          selected
                            ? 'bg-rose-600 border-rose-600 text-white shadow-2xs'
                            : todayInfo
                              ? 'bg-emerald-50/70 border-emerald-200 text-slate-800 hover:border-rose-300'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <span className="truncate max-w-44">{deck}</span>
                        {todayInfo && (
                          <span
                            className={`text-[10px] font-mono ${
                              selected ? 'text-white/90' : 'text-emerald-700'
                            }`}
                          >
                            ({todayInfo.reviews} • {todayInfo.minutes}m)
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Rollover Jam Hari Baru
                  </label>
                  <select
                    value={String(ankiSettings.rolloverHour)}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateAnkiSetting({
                        rolloverHour: v === 'auto' ? 'auto' : Number(v),
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-rose-500"
                  >
                    <option value="auto">
                      Auto (Terdeteksi{' '}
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

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Fallback Detik / Review
                  </label>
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
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ankiSettings.includeIntroducedCards}
                    onChange={(e) =>
                      updateAnkiSetting({
                        includeIntroducedCards: e.target.checked,
                      })
                    }
                    className="accent-sky-400 w-3.5 h-3.5 rounded"
                  />
                  <span>
                    Hitung kartu baru yang dipelajari hari ini (
                    <code className="font-mono text-[11px]">introduced:1</code>
                    ) + catatan dibuat (
                    <code className="font-mono text-[11px]">added:1</code>)
                  </span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ankiSettings.autoSync}
                    onChange={(e) =>
                      updateAnkiSetting({ autoSync: e.target.checked })
                    }
                    className="accent-sky-400 w-3.5 h-3.5 rounded"
                  />
                  <span>
                    Auto-Sync statistik Anki otomatis setiap 5 menit (anti-duplikat)
                  </span>
                </label>
              </div>

              {ankiStats && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-center">
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-slate-500">
                        Review
                      </div>
                      <div className="text-base font-extrabold font-mono text-slate-900">
                        {ankiStats.reviewsToday.toLocaleString('id-ID')}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {ankiStats.uniqueCardsReviewedToday} unik
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-slate-500">
                        Durasi
                      </div>
                      <div className="text-base font-extrabold font-mono text-emerald-600">
                        {ankiStats.actualMinutes}m
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {ankiStats.usedExactTimer ? 'Revlog Asli' : 'Estimasi'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-slate-500">
                        Ditambang
                      </div>
                      <div className="text-base font-extrabold font-mono text-rose-600">
                        +{ankiStats.notesAddedToday}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        added:1
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-slate-500">
                        Dipelajari
                      </div>
                      <div className="text-base font-extrabold font-mono text-sky-600">
                        +{ankiStats.cardsIntroducedToday}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        Log: +{ankiStats.newCardsToday}
                      </div>
                    </div>
                  </div>

                  {ankiStats.allDecksSummary.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <span>Aktivitas Deck Hari Ini</span>
                        <span className="font-mono">
                          Rollover {String(ankiStats.detectedRolloverHour).padStart(2, '0')}:00
                        </span>
                      </div>
                      <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                        {ankiStats.allDecksSummary.map((row) => {
                          const included =
                            (ankiSettings.selectedDecks ?? []).length === 0 ||
                            ankiSettings.selectedDecks.includes(row.deck);
                          return (
                            <div
                              key={row.deck}
                              className={`flex items-center justify-between text-[11px] font-mono ${
                                included
                                  ? 'text-slate-800 font-semibold'
                                  : 'text-slate-400 line-through'
                              }`}
                            >
                              <span className="truncate pr-2">{row.deck}</span>
                              <span className="shrink-0">
                                {row.reviews} rev • {row.minutes}m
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
                className="btn-crimson w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4" />
                {syncingAnki
                  ? 'Menyinkronkan...'
                  : 'Sinkronkan Statistik Anki Hari Ini'}
              </button>
            </div>
          )}

          <div className="border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setShowAnkiGuide(!showAnkiGuide)}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1.5 cursor-pointer"
            >
              Cara menghubungkan Anki (panduan lengkap)
              {showAnkiGuide ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showAnkiGuide && (
              <div className="mt-2.5 space-y-2.5">
                {(() => {
                  const guide = detectBrowserGuide();
                  return (
                    <>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-bold text-slate-700">
                          Browser terdeteksi: {guide.name}
                        </span>
                        {guide.settingsUrl && (
                          <span className="font-mono text-[10px] text-slate-500 break-all">
                            {guide.settingsUrl}
                          </span>
                        )}
                      </div>

                      <ol className="space-y-2 text-xs text-slate-600">
                        <li className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="font-bold text-slate-900">
                            1. Pasang AnkiConnect di Anki
                          </div>
                          <p className="mt-0.5 leading-relaxed">
                            Buka <b>Anki → Tools → Add-ons → Get Add-ons…</b>,
                            masukkan kode{' '}
                            <span className="font-mono font-bold">2055492159</span>,
                            lalu restart Anki. Pastikan Anki tetap terbuka saat
                            belajar.
                          </p>
                        </li>

                        <li className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="font-bold text-slate-900">
                            2. Izinkan web Philia di AnkiConnect
                          </div>
                          <p className="mt-0.5 leading-relaxed">
                            Unduh <b>Setup Anki (.ankiaddon)</b> di kartu ini,
                            lalu di Anki:{' '}
                            <b>Tools → Add-ons → Install from file…</b> pilih
                            file itu → restart Anki. Origin web ini terpasang
                            otomatis.
                          </p>
                          <details className="mt-1.5">
                            <summary className="cursor-pointer text-[11px] font-bold text-slate-500">
                              Manual (kalau mau)
                            </summary>
                            <p className="mt-1 text-[11px]">
                              <b>Tools → Add-ons → Anki-Connect → Config</b>,
                              tambahkan:
                            </p>
                            <pre className="mt-1 p-2 rounded-lg bg-white border border-slate-200 overflow-x-auto text-[10px] font-mono text-slate-700">{`"webCorsOriginList": [
  "http://localhost",
  "https://philiatracker.my.id"
]`}</pre>
                          </details>
                        </li>

                        <li className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="font-bold text-slate-900">
                            3. Izinkan akses jaringan lokal ({guide.name})
                          </div>
                          <p className="mt-0.5 leading-relaxed">
                            Chrome/Edge 141+ memblokir web publik memanggil{' '}
                            <span className="font-mono">127.0.0.1</span> sampai
                            kamu memberi izin. Ini wajib sekali per situs.
                          </p>
                          <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px]">
                            {guide.steps.map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                            <li>
                              Origin web ini:{' '}
                              <span className="font-mono">{location.origin}</span>
                            </li>
                          </ul>
                        </li>

                        <li className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                          <div className="font-bold text-emerald-900">
                            4. Tes koneksi
                          </div>
                          <p className="mt-0.5 leading-relaxed text-emerald-800">
                            Tekan <b>Test Koneksi</b> di atas. Kalau hijau,
                            statistik Anki (review & kartu hari ini) langsung
                            masuk ke profil dan leaderboard.
                          </p>
                        </li>
                      </ol>

                      <p className="text-[10px] text-slate-500 leading-relaxed">
                        Pakai <b>APK Android</b> atau <b>aplikasi desktop</b>?
                        Aturan izin jaringan lokal tidak berlaku — AnkiConnect
                        langsung bisa. Panduan ini untuk pengguna web browser.
                      </p>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        <div className="card-pro p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-semibold text-slate-900">
                  HP (Android / iOS) & Background Timer
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                  <Wifi className="w-3 h-3" />
                  Background-Safe
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Stopwatch di tab Overview memakai timestamp perangkat sehingga
                waktu tetap akurat walau HP dikunci atau tab ditutup.
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2 text-xs text-slate-600">
            <div className="font-semibold text-slate-900">
              Panduan tracking di HP
            </div>
            <ol className="list-decimal pl-4 space-y-1.5">
              <li>
                Buka <strong className="text-rose-700">philiatracker.my.id</strong>{' '}
                di browser HP, login dengan akun yang sama seperti di PC.
              </li>
              <li>
                Saat mulai membaca/menonton: buka tab <strong>Overview</strong>{' '}
                → tekan <strong>Mulai</strong> pada timer. Saat selesai tekan{' '}
                <strong>Selesai</strong>. Waktu tetap akurat walau layar
                dikunci atau pindah aplikasi.
              </li>
              <li>
                Lupa menyalakan timer? Catat belakangan lewat{' '}
                <strong>Catat Sesi</strong> (judul, menit, tanggal).
              </li>
              <li>
                Aplikasi di HP (AnkiDroid, manhwa, anime) <strong>tidak bisa</strong>{' '}
                dideteksi otomatis — itu batasan Android. Deteksi otomatis hanya
                di PC (Ekstensi Browser).
              </li>
              <li>
                Data dari HP dan PC masuk ke akun yang sama, jadi statistik &
                streak tetap menyatu.
              </li>
            </ol>
          </div>

          <a
            href="https://github.com/maulnaaibra/philia-tracker/releases/latest/download/PhiliaTracker-0.1.0.apk"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2.5 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            Unduh APK Android (opsional)
          </a>

          {installPrompt ? (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="btn-crimson w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Install sebagai Aplikasi (PWA)
            </button>
          ) : (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 leading-relaxed">
              <strong className="text-slate-900">Tips Install di HP:</strong> Di
              Chrome Android ketuk menu <strong>⋮ → Install app</strong>, atau
              di Safari iOS ketuk <strong>Share → Add to Home Screen</strong>{' '}
              agar Philia Tracker tampil full-screen seperti aplikasi native.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
