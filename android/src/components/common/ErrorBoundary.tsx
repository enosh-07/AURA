import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { logPlaybackError, sanitizeErrorMessage } from '../../utils/errorLogger';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
  isOverlay?: boolean;
  isInline?: boolean;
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
    logPlaybackError('react_boundary', error, errorInfo.componentStack || undefined);
  }

  private handleReset = () => {
    if (this.props.onReset) {
      try {
        this.props.onReset();
      } catch (e) {
        console.warn('[ErrorBoundary] Error during onReset:', e);
      }
    }
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      const sanitizedMsg = sanitizeErrorMessage(this.state.error?.message || 'A visual component encountered an issue.');

      if (this.props.isInline) {
        return (
          <div className="w-full p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3 text-left my-2 animate-in fade-in duration-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {this.props.fallbackTitle || 'Section Unavailable'}
                </p>
                <p className="text-[11px] text-slate-400 truncate">{sanitizedMsg}</p>
              </div>
            </div>
            <button
              onClick={this.handleReset}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white text-[11px] font-medium shrink-0 active:scale-95 transition-all"
            >
              Retry
            </button>
          </div>
        );
      }

      const containerClass = this.props.isOverlay
        ? 'fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center bg-[#07070a]/95 backdrop-blur-2xl select-none animate-in fade-in duration-300'
        : 'w-full h-full min-h-[320px] flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#07070a] select-none animate-in fade-in duration-300';

      return (
        <div className={containerClass}>
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 shadow-lg shadow-amber-500/10">
            <AlertTriangle className="w-7 h-7" />
          </div>

          <h2 className="text-lg font-bold text-white tracking-tight">
            {this.props.fallbackTitle || 'Component Recovered Safely'}
          </h2>

          <p className="text-xs text-slate-400 mt-1 max-w-sm">
            {sanitizedMsg}
          </p>

          <div className="flex items-center gap-3 mt-5">
            <button
              onClick={this.handleReset}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold active:scale-95 transition-all border border-white/10 shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Restore View</span>
            </button>

            {this.props.onReset && (
              <button
                onClick={this.handleReset}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 text-xs font-medium active:scale-95 transition-all"
              >
                <X className="w-3.5 h-3.5" />
                <span>Dismiss</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
