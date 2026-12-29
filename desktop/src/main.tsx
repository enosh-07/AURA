import { initSentry, SentryErrorBoundary } from './services/sentry';

// Initialize Sentry as early as practical in the frontend entry point
initSentry();

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <SentryErrorBoundary
      fallback={({ error }) => (
        <div className="flex flex-col items-center justify-center min-h-screen bg-[#0a0908] text-[#f4eee8] p-6 text-center">
          <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mb-4">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-xl font-bold mb-2">Something went wrong</h1>
          <p className="text-sm text-zinc-400 max-w-md mb-4">
            An unexpected error occurred in AURA. If Sentry monitoring is configured, a diagnostic report has been logged.
          </p>
          <pre className="text-xs font-mono text-zinc-500 bg-[#121110] p-3 rounded max-w-lg overflow-x-auto mb-6">
            {error instanceof Error ? error.message : String(error)}
          </pre>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-[#00f2fe]/20 hover:bg-[#00f2fe]/30 text-[#00f2fe] border border-[#00f2fe]/40 text-xs font-semibold transition-all"
          >
            Reload Player
          </button>
        </div>
      )}
    >
      <App />
    </SentryErrorBoundary>
  </React.StrictMode>
);
