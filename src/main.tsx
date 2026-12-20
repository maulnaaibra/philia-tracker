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
// supaya HP tidak nyangkut di bundle lama.
if (typeof window !== 'undefined') {
  const currentSrc =
    document
      .querySelector('script[type="module"][src*="/assets/index-"]')
      ?.getAttribute('src') ?? '';
  const currentFile = currentSrc.split('/').pop() ?? '';
  const RELOAD_GUARD_KEY = 'philia_last_autoreload_v1';
  const RELOAD_GUARD_MS = 30 * 60_000;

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
      if (document.querySelector('[data-novel-reader="true"]')) return true;
      return Boolean(window.localStorage.getItem('philia_reader_open_v1'));
    } catch {
      return false;
    }
  };

  let reloading = false;
  const checkForNewVersion = async () => {
    if (reloading) return;
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}index.html`, {
        cache: 'no-store',
      });
      const html = await res.text();
      const match = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
      if (!match || !currentFile) return;
      if (currentFile.endsWith(match[0].split('/').pop() ?? '')) return;

      const lastReload = Number(
        window.localStorage.getItem(RELOAD_GUARD_KEY) || 0
      );
      // Jangan reload berulang tiap balik ke tab, jangan potong sesi live,
      // dan jangan reload paksa saat reader sedang terbuka agar posisi baca tersimpan aman.
      if (
        Date.now() - lastReload < RELOAD_GUARD_MS ||
        hasRunningLiveSession() ||
        hasOpenReader()
      ) {
        const noticeKey = 'philia_update_notice_v1';
        if (window.sessionStorage.getItem(noticeKey) !== match[0]) {
          window.sessionStorage.setItem(noticeKey, match[0]);
          toast.custom(
            (t) => (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 14px',
                  borderRadius: '12px',
                  background: '#0f172a',
                  color: '#fff',
                  fontSize: '12px',
                  fontWeight: 700,
                  boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
                  opacity: t.visible ? 1 : 0,
                  transition: 'opacity .2s ease',
                }}
              >
                <span>Versi baru Philia tersedia.</span>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      window.dispatchEvent(
                        new Event('philia:flush-reader-progress')
                      );
                    } catch {
                      // abaikan
                    }
                    window.location.reload();
                  }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '8px',
                    background: '#e11d48',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  Muat ulang
                </button>
              </div>
            ),
            { duration: 20000, position: 'bottom-center' }
          );
        }
        return;
      }

      reloading = true;
      window.localStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
      window.location.reload();
    } catch {
      // offline / gagal cek: abaikan
    }
  };
  window.addEventListener('focus', () => void checkForNewVersion());
  window.setInterval(() => void checkForNewVersion(), 15 * 60_000);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>
);
