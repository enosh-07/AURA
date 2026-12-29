/**
 * AURA Mobile — Production Lightweight Diagnostics & Error Protection Logger
 *
 * Captures unhandled runtime exceptions and promise rejections without leaking
 * secrets, authentication tokens, private keys, or streaming URLs.
 * Stores recent errors in a bounded in-memory ring buffer to assist troubleshooting.
 */

export interface SanitizedErrorLog {
  timestamp: number;
  type: 'error' | 'unhandledrejection' | 'react_boundary';
  message: string;
  source?: string;
  componentStack?: string;
}

const MAX_LOGS = 30;
const errorLogBuffer: SanitizedErrorLog[] = [];
const recentErrorSignatures = new Set<string>();

/**
 * Strips URL query parameters, auth tokens, JWTs, and private stream paths
 */
export function sanitizeErrorMessage(rawMessage: string): string {
  if (!rawMessage) return 'Unknown error';

  let sanitized = String(rawMessage);

  // 1. Strip query strings from URLs: https://domain.com/path?token=xxx -> https://domain.com/path
  sanitized = sanitized.replace(/https?:\/\/[^\s"'<>?#]+(?:\?[^\s"'<>]*)?/gi, (match) => {
    try {
      const parsed = new URL(match);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return match.split('?')[0];
    }
  });

  // 2. Redact Bearer tokens, JWT tokens, and API keys
  sanitized = sanitized.replace(/bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]');
  sanitized = sanitized.replace(/ey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]+)?/g, '[TOKEN_REDACTED]');
  sanitized = sanitized.replace(/key=[A-Za-z0-9_%-]+/gi, 'key=[REDACTED]');
  sanitized = sanitized.replace(/auth=[A-Za-z0-9_%-]+/gi, 'auth=[REDACTED]');
  sanitized = sanitized.replace(/tier=[A-Za-z0-9_%-]+/gi, 'tier=[REDACTED]');

  return sanitized.slice(0, 300);
}

export function logPlaybackError(
  type: 'error' | 'unhandledrejection' | 'react_boundary',
  error: any,
  componentStack?: string
): void {
  const rawMsg = error?.message || (typeof error === 'string' ? error : JSON.stringify(error) || 'Unknown error');
  const sanitized = sanitizeErrorMessage(rawMsg);
  const signature = `${type}:${sanitized.slice(0, 80)}`;

  // Deduplicate errors occurring within rapid intervals
  if (recentErrorSignatures.has(signature)) return;
  recentErrorSignatures.add(signature);
  setTimeout(() => recentErrorSignatures.delete(signature), 3000);

  const entry: SanitizedErrorLog = {
    timestamp: Date.now(),
    type,
    message: sanitized,
    source: error?.stack ? sanitizeErrorMessage(error.stack.split('\n')[1] || '') : undefined,
    componentStack: componentStack ? sanitizeErrorMessage(componentStack.slice(0, 200)) : undefined,
  };

  errorLogBuffer.push(entry);
  if (errorLogBuffer.length > MAX_LOGS) {
    errorLogBuffer.shift();
  }

  console.warn(`[AURA Diagnostics] ${type}:`, entry.message);
}

export function getDiagnosticsErrorLogs(): SanitizedErrorLog[] {
  return [...errorLogBuffer];
}

export const errorLogger = {
  sanitize: sanitizeErrorMessage,
  log: (error: any, component?: string, type: 'error' | 'unhandledrejection' | 'react_boundary' = 'error') => {
    logPlaybackError(type, error, component);
  },
  getLogs: getDiagnosticsErrorLogs,
};

export function initGlobalErrorLogging(): void {
  if (typeof window === 'undefined') return;

  window.addEventListener('error', (event) => {
    logPlaybackError('error', event.error || event.message);
  });

  window.addEventListener('unhandledrejection', (event) => {
    logPlaybackError('unhandledrejection', event.reason);
  });
}
