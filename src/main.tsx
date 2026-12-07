import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import {
  applyAppearanceToDocument,
  loadAppearanceSettings,
} from './lib/appearance';
import { I18nProvider } from './lib/i18n';

applyAppearanceToDocument(loadAppearanceSettings());

// Cek versi terbaru: kalau deploy baru sudah ada, muat ulang otomatis
// supaya HP tidak nyangkut di bundle lama.
if (typeof window !== 'undefined') {
  const currentSrc =
    document
      .querySelector('script[type="module"][src*="/assets/index-"]')
      ?.getAttribute('src') ?? '';
  const currentFile = currentSrc.split('/').pop() ?? '';
  const checkForNewVersion = async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}index.html`, {
        cache: 'no-store',
      });
      const html = await res.text();
      const match = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
      if (!match || !currentFile) return;
      if (!currentFile.endsWith(match[0].split('/').pop() ?? '')) {
        window.location.reload();
      }
    } catch {
      // offline / gagal cek: abaikan
    }
  };
  window.addEventListener('focus', () => void checkForNewVersion());
  window.setInterval(() => void checkForNewVersion(), 5 * 60_000);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>
);
