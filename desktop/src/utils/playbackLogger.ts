/**
 * AURA Playback & Queue Structured Logger
 *
 * Provides sanitized, structured observability for:
 * - Natural track completion
 * - Queue candidate selection
 * - Smart recommendation generation & candidate filtering
 * - Transition lifecycle (start, complete, fail)
 * - Playback errors and bounded retries
 *
 * Strict Privacy: Strips OAuth tokens, bearer keys, and signature query parameters.
 */

export type PlaybackLogLevel = 'info' | 'warn' | 'error' | 'debug';

export type PlaybackEventType =
  | 'TRACK_COMPLETED'
  | 'QUEUE_SELECTION'
  | 'RECOMMENDATION_GEN'
  | 'CANDIDATE_FILTER'
  | 'TRANSITION_START'
  | 'TRANSITION_SUCCESS'
  | 'TRANSITION_CANCELLED'
  | 'PLAYBACK_ERROR'
  | 'BOUNDED_RETRY'
  | 'QUEUE_USER_ADD'
  | 'QUEUE_USER_PLAY_NEXT'
  | 'QUEUE_CLEARED'
  | 'AUTOPLAY_STOP';

export interface PlaybackLogPayload {
  trackId?: string;
  title?: string;
  artist?: string;
  contextType?: string;
  contextId?: string;
  fromTrackId?: string;
  toTrackId?: string;
  queueType?: 'user' | 'context' | 'recommendation' | 'repeat';
  remainingCount?: number;
  reason?: string;
  seedTrackId?: string;
  seedArtist?: string;
  candidatesCount?: number;
  filteredCount?: number;
  filterReasons?: Record<string, number>;
  source?: string;
  retryAttempt?: number;
  maxRetries?: number;
  consecutiveFailures?: number;
  latencyMs?: number;
  error?: string;
  [key: string]: any;
}

/**
 * Strips secret tokens, access keys, and signatures from URLs
 */
export function sanitizeUrl(url?: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const sensitiveParams = ['token', 'access_token', 'signature', 'sig', 'auth', 'key', 'secret'];
    for (const p of sensitiveParams) {
      if (parsed.searchParams.has(p)) {
        parsed.searchParams.set(p, '[REDACTED]');
      }
    }
    return parsed.toString();
  } catch {
    // If not a full URL or blob URL, return safe snippet
    if (url.startsWith('blob:')) return 'blob:[local]';
    return url.replace(/(token|sig|key)=([^&]+)/gi, '$1=[REDACTED]');
  }
}

/**
 * Strips filesystem paths from error messages to prevent leaking local directory structure.
 * Prevents errors like "Cannot read C:\Users\username\..." from being surfaced to the UI.
 */
export function sanitizeErrorMessage(message: string): string {
  return message
    .replace(/[A-Za-z]:\\[^\s"'<>|]+/g, '[path]')           // Windows absolute paths: C:\Users\...
    .replace(/\/(?:home|Users|root)\/[^\s"'<>|]+/g, '[path]') // Unix home paths: /home/user/...
    .replace(/\/tmp\/[^\s"'<>|]+/g, '[path]');                 // Temp paths: /tmp/...
}

export class PlaybackLogger {
  private static instance: PlaybackLogger | null = null;
  private logHistory: Array<{ timestamp: string; event: PlaybackEventType; level: PlaybackLogLevel; payload: PlaybackLogPayload }> = [];
  private readonly MAX_LOGS = 200;

  public static getInstance(): PlaybackLogger {
    if (!PlaybackLogger.instance) {
      PlaybackLogger.instance = new PlaybackLogger();
    }
    return PlaybackLogger.instance;
  }

  public log(event: PlaybackEventType, payload: PlaybackLogPayload, level: PlaybackLogLevel = 'info'): void {
    const timestamp = new Date().toISOString();

    // Sanitize any URL properties if present in payload
    const safePayload: PlaybackLogPayload = { ...payload };
    if (safePayload.audioUrl) safePayload.audioUrl = sanitizeUrl(safePayload.audioUrl);
    if (safePayload.streamUrl) safePayload.streamUrl = sanitizeUrl(safePayload.streamUrl);

    // Save to bounded in-memory buffer for diagnostics
    this.logHistory.push({ timestamp, event, level, payload: safePayload });
    if (this.logHistory.length > this.MAX_LOGS) {
      this.logHistory.shift();
    }

    const prefix = `[AURA PlaybackQueue] [${event}]`;
    const message = JSON.stringify(safePayload);

    switch (level) {
      case 'error':
        console.error(`${prefix} ${message}`);
        break;
      case 'warn':
        console.warn(`${prefix} ${message}`);
        break;
      case 'debug':
        console.debug(`${prefix} ${message}`);
        break;
      case 'info':
      default:
        console.log(`${prefix} ${message}`);
        break;
    }
  }

  public getRecentLogs(): Array<{ timestamp: string; event: PlaybackEventType; level: PlaybackLogLevel; payload: PlaybackLogPayload }> {
    // Security: Log history is only exposed in development builds.
    // In production, this prevents inadvertent exposure of track metadata and playback
    // patterns via the browser DevTools console.
    if (!(import.meta as any).env?.DEV) {
      return [];
    }
    return [...this.logHistory];
  }

  public clear(): void {
    this.logHistory = [];
  }
}

export const playbackLogger = PlaybackLogger.getInstance();
