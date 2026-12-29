import * as Sentry from '@sentry/react';

/**
 * Safely retrieves environment variables across Vite runtime, Node test runners, and SSR.
 */
function getEnv(key: string): string | undefined {
  try {
    const metaEnv = (import.meta as any)?.env;
    if (metaEnv && key in metaEnv) {
      return metaEnv[key];
    }
  } catch {}
  try {
    if (typeof process !== 'undefined' && process.env && key in process.env) {
      return process.env[key];
    }
  } catch {}
  return undefined;
}

function isDevMode(): boolean {
  try {
    const metaEnv = (import.meta as any)?.env;
    if (metaEnv) {
      return Boolean(metaEnv.DEV);
    }
  } catch {}
  try {
    if (typeof process !== 'undefined' && process.env) {
      return process.env.NODE_ENV !== 'production';
    }
  } catch {}
  return true;
}

function isProdMode(): boolean {
  try {
    const metaEnv = (import.meta as any)?.env;
    if (metaEnv) {
      return Boolean(metaEnv.PROD);
    }
  } catch {}
  try {
    if (typeof process !== 'undefined' && process.env) {
      return process.env.NODE_ENV === 'production';
    }
  } catch {}
  return false;
}

/**
 * Redacts sensitive local desktop file paths (e.g. Windows C:\Users\<Username>\..., macOS /Users/<Username>/...)
 */
export function sanitizeFilePath(text: string): string {
  if (!text || typeof text !== 'string') return text;
  return text
    .replace(/([A-Z]:\\Users\\)[^\\]+/gi, '$1[REDACTED_USER]')
    .replace(/(\/Users\/)[^/]+/gi, '$1[REDACTED_USER]')
    .replace(/(\/home\/)[^/]+/gi, '$1[REDACTED_USER]');
}

/**
 * Redacts authentication secrets, JWTs, query tokens, passwords, and raw audio data URIs
 */
export function sanitizeSensitiveStrings(text: string): string {
  if (!text || typeof text !== 'string') return text;
  return text
    // JWT tokens
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]')
    // Bearer / Basic tokens
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED_TOKEN]')
    // URL query tokens / secrets / keys
    .replace(/([?&](?:token|access_token|refresh_token|api_key|apikey|secret|password|auth)=)[^&#\s]*/gi, '$1[REDACTED]')
    // Audio blob URLs and data URIs
    .replace(/blob:http[^\s"']+/gi, '[REDACTED_BLOB_URL]')
    .replace(/data:audio\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+/gi, '[REDACTED_AUDIO_DATA_URI]');
}

/**
 * Initializes Sentry for the AURA music player frontend.
 * - Reads DSN from VITE_SENTRY_DSN; disables cleanly if unconfigured.
 * - Prioritizes error monitoring first.
 * - Session replay is strictly disabled (sample rate = 0, no replay integrations).
 * - Conservative performance tracing (5% prod, 20% dev).
 * - Comprehensive data sanitization: scrubs file paths, tokens, audio data, and PII.
 */
export function initSentry(): void {
  const dsn = getEnv('VITE_SENTRY_DSN');
  const isEnabled = Boolean(dsn && dsn.trim().length > 0);

  if (!isEnabled) {
    if (isDevMode()) {
      console.info('[Sentry] VITE_SENTRY_DSN not configured. Sentry error monitoring is inactive in local development.');
    }
    // Initialize with enabled: false so SDK methods are safe no-ops
    Sentry.init({
      enabled: false,
    });
    return;
  }

  const appVersion = getEnv('VITE_APP_VERSION');
  const envMode = getEnv('MODE') || (isProdMode() ? 'production' : 'development');

  Sentry.init({
    dsn,
    enabled: true,
    environment: envMode,
    release: appVersion ? `aura-player@${appVersion}` : undefined,

    // Tracing: conservative performance sampling
    tracesSampleRate: isProdMode() ? 0.05 : 0.2,

    // Session Replay: strictly disabled
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,

    integrations: [
      Sentry.browserTracingIntegration(),
    ],

    beforeSend(event) {
      // 1. Sanitize exception messages and stack frames
      if (event.exception?.values) {
        for (const ex of event.exception.values) {
          if (ex.value) {
            ex.value = sanitizeSensitiveStrings(sanitizeFilePath(ex.value));
          }
          if (ex.stacktrace?.frames) {
            for (const frame of ex.stacktrace.frames) {
              if (frame.filename) {
                frame.filename = sanitizeFilePath(frame.filename);
              }
              if (frame.abs_path) {
                frame.abs_path = sanitizeFilePath(frame.abs_path);
              }
            }
          }
        }
      }

      // 2. Sanitize request data & headers
      if (event.request) {
        if (event.request.url) {
          event.request.url = sanitizeSensitiveStrings(sanitizeFilePath(event.request.url));
        }
        if (event.request.headers) {
          delete event.request.headers['Authorization'];
          delete event.request.headers['authorization'];
          delete event.request.headers['Cookie'];
          delete event.request.headers['cookie'];
          delete event.request.headers['X-Api-Key'];
          delete event.request.headers['x-api-key'];
        }
        if (event.request.data && typeof event.request.data === 'string') {
          event.request.data = sanitizeSensitiveStrings(event.request.data);
        }
      }

      // 3. Sanitize breadcrumb messages and URLs
      if (event.breadcrumbs) {
        for (const b of event.breadcrumbs) {
          if (b.message) {
            b.message = sanitizeSensitiveStrings(sanitizeFilePath(b.message));
          }
          if (b.data?.url && typeof b.data.url === 'string') {
            b.data.url = sanitizeSensitiveStrings(sanitizeFilePath(b.data.url));
          }
        }
      }

      // 4. Sanitize extra data (prevent binary audio buffers or sensitive strings)
      if (event.extra) {
        for (const key of Object.keys(event.extra)) {
          const val = event.extra[key];
          if (
            val instanceof ArrayBuffer ||
            val instanceof Uint8Array ||
            val instanceof Float32Array ||
            (typeof val === 'string' && val.length > 50000)
          ) {
            event.extra[key] = '[BINARY_OR_LARGE_PAYLOAD_REDACTED]';
          } else if (typeof val === 'string') {
            event.extra[key] = sanitizeSensitiveStrings(sanitizeFilePath(val));
          }
        }
      }

      // 5. Sanitize user identity
      if (event.user) {
        delete event.user.ip_address;
        if (event.user.email) {
          event.user.email = event.user.email.replace(/(.{2})(.*)(@.*)/, '$1***$3');
        }
      }

      return event;
    },

    beforeBreadcrumb(breadcrumb) {
      // Sanitize URL in breadcrumbs
      if (breadcrumb.data?.url && typeof breadcrumb.data.url === 'string') {
        breadcrumb.data.url = sanitizeSensitiveStrings(sanitizeFilePath(breadcrumb.data.url));
      }
      // Sanitize messages
      if (breadcrumb.message) {
        breadcrumb.message = sanitizeSensitiveStrings(sanitizeFilePath(breadcrumb.message));
      }
      // Drop high-frequency tick logs
      if (breadcrumb.message?.includes('[AudioEngine:tick]')) {
        return null;
      }
      return breadcrumb;
    },
  });

  // Attach safe development-only verification hook to window in DEV mode
  if (isDevMode() && typeof window !== 'undefined') {
    (window as any).__AURA_TEST_SENTRY__ = testSentryConnection;
  }
}

/**
 * Safe development-only verification mechanism to test Sentry delivery.
 */
export function testSentryConnection(): { triggered: boolean; message: string; dsnConfigured: boolean } {
  const dsn = getEnv('VITE_SENTRY_DSN');
  if (!dsn || dsn.trim().length === 0) {
    const msg = '[Sentry] Test skipped: VITE_SENTRY_DSN is not configured. Sentry is inactive in this environment.';
    console.warn(msg);
    return { triggered: false, message: msg, dsnConfigured: false };
  }

  try {
    const eventId = Sentry.captureException(new Error('AURA Frontend — Sentry Diagnostic Test Event'), {
      tags: {
        diagnostic_test: 'true',
        component: 'aura_diagnostic_verifier',
      },
      extra: {
        timestamp: new Date().toISOString(),
        testNotice: 'This is a synthetic verification event triggered via development test mechanism.',
      },
    });

    const msg = `[Sentry] Test event dispatched successfully! Event ID: ${eventId}. Check your Sentry project issues dashboard.`;
    console.info(msg);
    return { triggered: true, message: msg, dsnConfigured: true };
  } catch (err: any) {
    const msg = `[Sentry] Failed to dispatch test event: ${err.message}`;
    console.error(msg);
    return { triggered: false, message: msg, dsnConfigured: true };
  }
}

// Re-export ErrorBoundary for UI component isolation
export const SentryErrorBoundary = Sentry.ErrorBoundary;
export { Sentry };
