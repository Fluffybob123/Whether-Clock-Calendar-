import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/fraunces';
import './styles/tokens.css';
import './styles/base.css';
import { App } from './app/App';
import { applyTheme, loadPreferences, PreferencesProvider } from './lib/preferences';
import { initInstallPrompt, registerServiceWorker } from './lib/pwa';
import './styles/dark.css';

// Apply the saved theme before the first render so the page opens in the right colors.
applyTheme(loadPreferences().theme);
initInstallPrompt();
registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PreferencesProvider>
      <App />
    </PreferencesProvider>
  </StrictMode>,
);
