import { NativeBackend } from '../platform/nativeBackend';
import { create } from 'zustand';
import { isTauri, isAndroid, PLATFORM } from '../platform/platform';

export type BackendStatus = 'starting' | 'ready' | 'unavailable' | 'error';

export type ErrorCategory =
  | 'CONNECTION_REFUSED'
  | 'TIMEOUT'
  | 'HTTP_ERROR'
  | 'AUTH_ERROR'
  | 'DATABASE_ERROR';

export interface BackendErrorLog {
  endpoint: string;
  category: ErrorCategory;
  message: string;
  statusCode?: number;
  timestamp: number;
}

export interface RequestMetric {
  id: string;
  method: string;
  endpoint: string;
  durationMs: number;
  status: number;
  error?: string;
  timestamp: number;
}

interface BackendDiagnosticsState {
  status: BackendStatus;
  platform: 'desktop' | 'android' | 'web';
  apiUrl: string;
  activePort: number;
  dbPath?: string;
  loopbackToken: string | null;
  lastSuccessfulHealthCheck: number | null;
  lastLatencyMs: number | null;
  lastError: BackendErrorLog | null;
  recentLogs: RequestMetric[];
  isChecking: boolean;
  retryCount: number;

  // Actions
  initialize: () => Promise<void>;
  checkHealth: () => Promise<boolean>;
  setApiUrl: (url: string) => void;
  recordSuccess: (method: string, endpoint: string, durationMs: number, status: number) => void;
  recordFailure: (
    method: string,
    endpoint: string,
    durationMs: number,
    status: number,
    error: any
  ) => void;
  retry: () => Promise<void>;
}

const getDefaultUrl = (): string => {
  if (typeof window !== 'undefined') {
    const custom = localStorage.getItem('aura_api_base_url');
    if (custom) return custom;
    const hostname = window.location.hostname;
    if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1' && !hostname.includes('tauri') && !hostname.includes('aura.app')) {
      return `http://${hostname}:4000/api/v1`;
    }
  }
  return (import.meta as any).env?.VITE_API_BASE_URL || 'http://127.0.0.1:4000/api/v1';
};

export const useBackendDiagnosticsStore = create<BackendDiagnosticsState>((set, get) => ({
  status: 'starting',
  platform: isTauri ? 'desktop' : isAndroid ? 'android' : 'web',
  apiUrl: getDefaultUrl(),
  activePort: 4000,
  dbPath: undefined,
  loopbackToken: null,
  lastSuccessfulHealthCheck: null,
  lastLatencyMs: null,
  lastError: null,
  recentLogs: [],
  isChecking: false,
  retryCount: 0,

  initialize: async () => {
    let resolvedUrl = get().apiUrl;
    let resolvedPort = 4000;
    let dbPath: string | undefined = undefined;
    let loopbackToken: string | null = get().loopbackToken;

    // 1. Desktop Discovery (Tauri)
    if (isTauri && typeof window !== 'undefined') {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const desktopStatus = await invoke<any>('get_desktop_backend_status');
        if (desktopStatus?.api_url) {
          resolvedUrl = desktopStatus.api_url;
          resolvedPort = desktopStatus.port || 4000;
          if (desktopStatus.error) {
            set({
              lastError: {
                endpoint: '/api/v1/health',
                category: 'CONNECTION_REFUSED',
                message: desktopStatus.error,
                timestamp: Date.now(),
              },
            });
          }
        }
      } catch (err) {
        console.warn('[Diagnostics] Tauri backend status invoke failed:', err);
      }
    }

    // 2. Android Discovery (Capacitor Native Plugin)
    if (isAndroid && typeof window !== 'undefined') {
      try {
        const info = await NativeBackend.getBackendInfo();
        if (info?.url) {
          resolvedUrl = info.url;
          resolvedPort = info.port || 4000;
          dbPath = info.dbPath;
        }
        if (info?.loopbackToken) {
          loopbackToken = info.loopbackToken;
        }
      } catch (err) {
        console.warn('[Diagnostics] Android AuraBackend plugin discovery failed:', err);
      }
    }

    set({ apiUrl: resolvedUrl, activePort: resolvedPort, dbPath, loopbackToken });
    await get().checkHealth();
  },

  checkHealth: async () => {
    set({ isChecking: true });
    const { apiUrl, loopbackToken } = get();
    const healthUrl = `${apiUrl.replace(/\/api\/v1\/?$/, '')}/api/v1/health`;
    const startTime = performance.now();

    try {
      const headers: Record<string, string> = {};
      if (loopbackToken && (healthUrl.includes('127.0.0.1') || healthUrl.includes('localhost'))) {
        headers['X-Aura-Loopback-Token'] = loopbackToken;
      }

      const res = await fetch(healthUrl, {
        headers,
        signal: AbortSignal.timeout(3000),
      });

      const durationMs = Math.round(performance.now() - startTime);

      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        if (json.status === 'ok') {
          set({
            status: 'ready',
            lastSuccessfulHealthCheck: Date.now(),
            lastLatencyMs: durationMs,
            isChecking: false,
          });
          get().recordSuccess('GET', '/api/v1/health', durationMs, res.status);
          return true;
        }
      }

      const errText = `Health check returned HTTP ${res.status}`;
      set({
        status: 'error',
        lastLatencyMs: durationMs,
        isChecking: false,
        lastError: {
          endpoint: '/api/v1/health',
          category: 'HTTP_ERROR',
          statusCode: res.status,
          message: errText,
          timestamp: Date.now(),
        },
      });
      get().recordFailure('GET', '/api/v1/health', durationMs, res.status, new Error(errText));
      return false;
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const isTimeout = err?.name === 'TimeoutError' || err?.message?.includes('timeout');
      const category: ErrorCategory = isTimeout ? 'TIMEOUT' : 'CONNECTION_REFUSED';
      const cleanMessage = isTimeout
        ? 'Connection timed out while waiting for local backend.'
        : 'Could not connect to local backend service on loopback.';

      set({
        status: 'unavailable',
        lastLatencyMs: durationMs,
        isChecking: false,
        lastError: {
          endpoint: '/api/v1/health',
          category,
          message: cleanMessage,
          timestamp: Date.now(),
        },
      });
      get().recordFailure('GET', '/api/v1/health', durationMs, 0, err);
      return false;
    }
  },

  setApiUrl: (url: string) => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aura_api_base_url', url);
    }
    set({ apiUrl: url });
    get().checkHealth();
  },

  recordSuccess: (method: string, endpoint: string, durationMs: number, status: number) => {
    set((state) => {
      const entry: RequestMetric = {
        id: Math.random().toString(36).substring(2, 9),
        method,
        endpoint,
        durationMs,
        status,
        timestamp: Date.now(),
      };
      return {
        recentLogs: [entry, ...state.recentLogs].slice(0, 25),
      };
    });
  },

  recordFailure: (
    method: string,
    endpoint: string,
    durationMs: number,
    status: number,
    error: any
  ) => {
    let category: ErrorCategory = 'HTTP_ERROR';
    const msg = error?.message || 'Unknown network error';

    if (error?.name === 'TimeoutError' || msg.includes('timeout')) {
      category = 'TIMEOUT';
    } else if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || status === 0) {
      category = 'CONNECTION_REFUSED';
    } else if (status === 401 || status === 403) {
      category = 'AUTH_ERROR';
    } else if (status >= 500 && (msg.toLowerCase().includes('database') || msg.toLowerCase().includes('prisma') || msg.toLowerCase().includes('sqlite'))) {
      category = 'DATABASE_ERROR';
    }

    set((state) => {
      const entry: RequestMetric = {
        id: Math.random().toString(36).substring(2, 9),
        method,
        endpoint,
        durationMs,
        status,
        error: msg,
        timestamp: Date.now(),
      };
      return {
        lastError: {
          endpoint,
          category,
          statusCode: status > 0 ? status : undefined,
          message: msg,
          timestamp: Date.now(),
        },
        recentLogs: [entry, ...state.recentLogs].slice(0, 25),
      };
    });
  },

  retry: async () => {
    set((s) => ({ retryCount: s.retryCount + 1, status: 'starting' }));
    await get().initialize();
  },
}));
