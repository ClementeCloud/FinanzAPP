import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { migrateLegacyLocalStorage } from './lib/storageMigration';

// Preserve any legacy `pulso_*` localStorage entries under `money_*` before React reads them
migrateLegacyLocalStorage();

// Conditionally polyfill <input type="checkbox" switch> when native support is missing
if (typeof HTMLInputElement !== 'undefined' && !('switch' in HTMLInputElement.prototype)) {
  void import('input-switch-polyfill');
}

// Register lightweight offline Service Worker for PWA installability
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
