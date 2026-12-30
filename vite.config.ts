import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

/**
 * Injecte canonical / og:url quand VITE_SITE_URL est défini
 * (ex. https://ai-radar-hub.example.workers.dev ou https://compte.github.io/ai-radar-hub).
 * Sans cette variable, les chemins restent relatifs (compatibles sous-dossier GitHub Pages).
 */
function siteUrlMeta(): Plugin {
  return {
    name: 'ai-radar-site-url-meta',
    transformIndexHtml(html) {
      const raw = (process.env.VITE_SITE_URL ?? '').trim();
      const site = /^https?:\/\/[^\s"']+$/i.test(raw) ? raw.replace(/\/+$/, '') : '';
      if (!site) return html.replace('<!--site-url-->', '');
      return html
        .replace('<!--site-url-->', `<link rel="canonical" href="${site}/" />\n    <meta property="og:url" content="${site}/" />`)
        .replace('content="./og.svg"', `content="${site}/og.svg"`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), siteUrlMeta()],
  resolve: {
    alias: {
      '@core': fileURLToPath(new URL('./packages/core/src', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  server: { port: 5173, strictPort: false },
});
