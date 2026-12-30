import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { applyTheme, getPrefs } from './lib/prefs';

// Applique le thème mémorisé avant le premier rendu (évite tout flash).
applyTheme(getPrefs().theme);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// PWA : service worker relatif, uniquement en build de production.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err: unknown) => {
      console.warn('[ai-radar-hub] Service worker non enregistré', err);
    });
  });
}
