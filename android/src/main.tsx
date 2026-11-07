import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { audioEngine } from './audio/AudioEngine';
import { useAudioStore } from './stores/useAudioStore';
import { themeService } from './services/themeService';
import { initGlobalErrorLogging } from './utils/errorLogger';

import { registerDeepLinkListeners } from './platform/deepLinks';

// Initialize production error protection
initGlobalErrorLogging();

// Initialize the live dynamic theme engine
themeService.init();

// Register platform deep links immediately at app boot (handles both cold starts and warm resumption)
registerDeepLinkListeners().catch((err) => console.warn('[App] Deep link listener registration failed:', err));

if (typeof window !== 'undefined') {
  (window as any).audioEngine = audioEngine;
  (window as any).useAudioStore = useAudioStore;
  (window as any).themeService = themeService;
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
