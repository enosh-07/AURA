const fs = require('fs');

const content = `import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary] Uncaught error caught by boundary:', error, errorInfo);
  }

  private handleReload = () => {
    if (this.props.onReset) {
      this.props.onReset();
    }
    this.setState({ hasError: false, error: null });
  };

  private handleHardRefresh = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full min-h-[280px] flex flex-col items-center justify-center p-6 text-center bg-[#07070a]/90 backdrop-blur-xl border border-white/10 rounded-3xl m-auto select-none animate-in fade-in duration-300">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 shadow-lg shadow-amber-500/10">
            <AlertTriangle className="w-7 h-7" />
          </div>

          <h2 className="text-lg font-bold text-white tracking-tight">
            {this.props.fallbackTitle || 'Component Encountered an Issue'}
          </h2>

          <p className="text-xs text-slate-400 mt-1 max-w-sm">
            {this.state.error?.message || 'A visual render error was safely prevented from crashing your experience.'}
          </p>

          <div className="flex items-center gap-3 mt-5">
            <button
              onClick={this.handleReload}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold active:scale-95 transition-all border border-white/10"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>

            <button
              onClick={this.handleHardRefresh}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--aura-accent,#00e5ff)] to-cyan-600 text-black text-xs font-bold active:scale-95 transition-all shadow-md"
            >
              <Home className="w-3.5 h-3.5 fill-current" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
`;

fs.writeFileSync('C:/Users/benos/Desktop/AURA-Mobile/src/components/common/ErrorBoundary.tsx', content, 'utf8');
console.log('Created ErrorBoundary.tsx');
