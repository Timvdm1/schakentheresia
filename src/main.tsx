import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { loadThemeId } from './chess/storage';
import './index.css';

// Apply the saved palette before mounting, including when storage is disabled.
document.documentElement.dataset.theme = loadThemeId();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
