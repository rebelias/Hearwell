import { createRoot } from 'react-dom/client';
import App from './App';
// Fonts are bundled and served from hearwell.life itself, so a visit makes
// no request to Google or any other third party.
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import '@fontsource/instrument-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './index.css';
import './i18n/config'; // Initialize i18n

// Register service worker for PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then(() => {
        // Service worker registered successfully
      })
      .catch(() => {
        // Service worker registration failed
      });
  });
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(<App />);
  // The prerendered English markup is gone now; show the app
  requestAnimationFrame(() =>
    document.documentElement.classList.remove('prerender-hide')
  );
}
