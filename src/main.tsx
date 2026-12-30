import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/outfit';
import { App } from './App';
import { I18nProvider } from './lib/i18n';
import './styles.css';

if ('serviceWorker' in navigator) {
  // Needed for reminders only. The app works without it.
  navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
);
