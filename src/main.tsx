import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import {
  applyAppearanceToDocument,
  loadAppearanceSettings,
} from './lib/appearance';
import { I18nProvider } from './lib/i18n';
import toast from 'react-hot-toast';

applyAppearanceToDocument(loadAppearanceSettings());

// Cek versi terbaru: kalau deploy baru sudah ada, muat ulang otomatis
// supaya HP / tab lama tidak nyangkut di bundle lama.
if (typeof window !== 'undefined') {
  // Bersihkan sisa penyimpanan lokal fitur Rich Presence lama secara otomatis
  try {
    window.localStorage.removeItem('philia_discord_gateway_rpc_v1');
    window.localStorage.removeItem('philia_discord_rpc_v1');
  } catch {
    // ignore storage access errors
  }

  // Hapus sisa service worker lama agar tidak menahan cache HTML/JS versi lama
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        regs.forEach((r) => void r.unregister());
      })
      .catch(() => {});
  }

  const currentSrc =
    document
      .querySelector('script[type="module"][src*="/assets/index-"]')
      ?.getAttribute('src') ?? '';
  const currentFile = currentSrc.split('/').pop() ?? '';
  const RELOAD_TARGET_KEY = 'philia_autoreload_target_v1';
  const NOTICE_KEY = 'philia_update_notice_v1';

  // Bersihkan query ?_v=... jika bundle yang termuat sudah versi tersebut
  try {
    const cleanUrl = new URL(window.location.href);
    const curVer = cleanUrl.searchParams.get('_v');
    if (curVer && currentFile && curVer === currentFile.replace(/[^A-Za-z0-9_-]/g, '')) {
      cleanUrl.searchParams.delete('_v');
      window.history.replaceState(null, '', cleanUrl.toString());
    }
  } catch {
    // abaikan
  }

  const hasRunningLiveSession = () => {
    try {
      const raw = window.localStorage.getItem('philia_live_session_v1');
      if (!raw) return false;
      const parsed = JSON.parse(raw) as {
        title?: string;
        startedAt?: number;
        paused?: boolean;
      };
      return Boolean(
        parsed && parsed.title && typeof parsed.startedAt === 'number'
      );
    } catch {
      return false;
    }
  };

  const hasOpenReader = () => {
    try {
      return Boolean(document.querySelector('[data-novel-reader="true"]'));
    } catch {
      return false;
    }
  };

  const reloadWithCacheBust = (targetFile: string) => {
    try {
      window.dispatchEvent(new Event('philia:flush-reader-progress'));
    } catch {
      // abaikan
    }
    const go = () => {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('_v', targetFile.replace(/[^A-Za-z0-9_-]/g, ''));
        window.location.replace(url.toString());
      } catch {
        window.location.reload();
      }
    };
    if ('caches' in window && window.caches?.keys) {
      void window.caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
        .catch(() => {})
        .finally(go);
      return;
    }
    go();
  };

  const showUpdateToast = (targetFile: string) => {
    if (window.sessionStorage.getItem(NOTICE_KEY) === targetFile) return;
    window.sessionStorage.setItem(NOTICE_KEY, targetFile);
    toast.custom(
      (t) => (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '10px 14px',
            borderRadius: '9999px',
            background: '#1e1f20',
            border: '1px solid #333537',
            color: '#e3e3e3',
            fontSize: '12.5px',
            fontWeight: 500,
            boxShadow: '0 10px 30px rgba(0,0,0,0.42)',
            opacity: t.visible ? 1 : 0,
            transition: 'opacity .2s ease',
          }}
        >
          <span>Versi baru Philia tersedia.</span>
          <button
            type="button"
            onClick={() => {
              window.sessionStorage.removeItem(NOTICE_KEY);
              reloadWithCacheBust(targetFile);
            }}
            style={{
              padding: '5px 12px',
              borderRadius: '9999px',
              background: '#a8c7fa',
              color: '#062e6f',
              fontWeight: 500,
              fontSize: '12px',
              cursor: 'pointer',
              border: 'none',
            }}
          >
            Muat ulang
          </button>
        </div>
      ),
      { duration: 20000, position: 'bottom-center' }
    );
  };

  let pendingTarget: string | null = null;
  let checking = false;
  let observer: MutationObserver | null = null;
  let observerTimer: number | null = null;

  const applyPendingWhenIdle = () => {
    if (!pendingTarget) return;
    if (hasOpenReader() || hasRunningLiveSession()) return;
    const target = pendingTarget;
    pendingTarget = null;
    if (window.sessionStorage.getItem(RELOAD_TARGET_KEY) === target) {
      showUpdateToast(target);
      return;
    }
    window.sessionStorage.setItem(RELOAD_TARGET_KEY, target);
    reloadWithCacheBust(target);
  };

  const watchReaderClose = () => {
    if (observer || !document.body) return;
    observer = new MutationObserver(() => {
      if (observerTimer) window.clearTimeout(observerTimer);
      observerTimer = window.setTimeout(() => {
        if (!pendingTarget) {
          observer?.disconnect();
          observer = null;
          return;
        }
        applyPendingWhenIdle();
      }, 350);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  };

  const checkForNewVersion = async () => {
    if (checking || !currentFile) return;
    checking = true;
    try {
      const res = await fetch(
        `${import.meta.env.BASE_URL}index.html?t=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const html = await res.text();
      const match = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
      if (!match) return;
      const remoteFile = match[0].split('/').pop() ?? '';
      if (!remoteFile || currentFile.endsWith(remoteFile)) return;

      // Jangan potong sesi live atau bacaan yang sedang berjalan; terapkan
      // otomatis begitu reader ditutup / sesi selesai.
      if (hasRunningLiveSession()) {
        showUpdateToast(remoteFile);
        return;
      }
      if (hasOpenReader()) {
        pendingTarget = remoteFile;
        watchReaderClose();
        return;
      }
      if (window.sessionStorage.getItem(RELOAD_TARGET_KEY) === remoteFile) {
        showUpdateToast(remoteFile);
        return;
      }
      window.sessionStorage.setItem(RELOAD_TARGET_KEY, remoteFile);
      reloadWithCacheBust(remoteFile);
    } catch {
      // offline / gagal cek: abaikan
    } finally {
      checking = false;
    }
  };

  window.addEventListener('focus', () => void checkForNewVersion());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      applyPendingWhenIdle();
      void checkForNewVersion();
    }
  });
  window.setInterval(() => {
    applyPendingWhenIdle();
    void checkForNewVersion();
  }, 45_000);
  window.setTimeout(() => void checkForNewVersion(), 600);
}

// Guard against transient unhandled promise rejections (extensions / aborted auth checks)
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      typeof reason === 'string'
        ? reason
        : reason instanceof Error
          ? reason.message
          : '';
    if (
      /abort|network|fetch|extension|receiving end|message port|resizeobserver/i.test(
        msg
      )
    ) {
      event.preventDefault();
    }
    console.warn('[app] unhandledrejection:', reason);
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>
);
