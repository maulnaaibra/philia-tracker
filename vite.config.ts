import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * CSP hanya disuntikkan saat build produksi (GitHub Pages tidak mengirim header
 * keamanan). Di dev server meta ini tidak dipasang supaya HMR/preamble React
 * tetap jalan.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  'img-src \'self\' data: blob: https:',
  "media-src 'self' blob: https:",
  'connect-src \'self\' https: wss: http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*',
  'frame-src https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com',
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join('; ');

function securityHeadersPlugin() {
  return {
    name: 'philia-security-meta',
    apply: 'build' as const,
    transformIndexHtml(html: string) {
      return html.replace(
        '</head>',
        `  <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />\n  </head>`
      );
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), tailwindcss(), securityHeadersPlugin()],
  define: {
    __PHILIA_BUILD__: JSON.stringify(new Date().toISOString()),
  },
  build: {
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom)[\\/]/ },
            { name: 'vendor-supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            { name: 'vendor-recharts', test: /node_modules[\\/](recharts|d3-|victory-vendor)[\\/]/ },
            { name: 'vendor-lucide', test: /node_modules[\\/]lucide-react[\\/]/ },
            { name: 'vendor-jszip', test: /node_modules[\\/]jszip[\\/]/ },
          ],
        },
      },
    },
  },
});
