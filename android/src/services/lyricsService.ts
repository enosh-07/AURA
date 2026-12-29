/**
 * AURA Lyrics Service & Accurate LRC Time-Sync Engine
 * ===================================================
 * Matches lyrics by title and artist, parses timestamped LRC lyrics,
 * synchronizes with playback position, distinguishes plain lyrics from
 * timed lyrics, and provides automatic fallback to LRCLIB when desktop backend is offline.
 *
 * Includes structured diagnostic logging, robust multi-tier fallback,
 * soundtrack/collaborator title sanitization, and manual retry support.
 */

import { Track, LyricsLine, LyricsState } from '../types/audio';
import { apiClient } from './apiClient';

export interface LrcLibResponse {
  id?: number;
  name?: string;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string;
  syncedLyrics?: string;
}

// In-memory cache for parsed lyrics results
const lyricsCache = new Map<string, LyricsState>();

/**
 * Diagnostic logger specifically structured for lyrics pipeline auditing.
 * Never logs API keys, access tokens, or full copyrighted lyrics text.
 */
export function logLyricsDiagnostic(event: string, details: Record<string, any>): void {
  const payload = {
    timestamp: new Date().toISOString(),
    event,
    ...details,
  };
  console.log(`[AURA LyricsPipeline]`, JSON.stringify(payload));
}

/**
 * Cleans track titles for higher matching accuracy:
 * Strips "(Official Audio)", "(Lyric Video)", "[Remastered 2024]", "(feat. ...)",
 * movie markers like '(From "Movie")', soundtracks, and unnecessary quotes.
 */
export function sanitizeSearchTitle(title: string): string {
  if (!title) return '';
  return title
    .replace(/\s*[\(\[](From\s+.*?|feat\..*?|ft\..*?|Official.*?|Lyric.*?|Audio.*?|Video.*?|Visualizer.*?|Remaster(ed)?.*?|Deluxe.*?|Bonus.*?|Soundtrack.*?)[\)\]]/gi, '')
    .replace(/[—–-]\s*(From|Remix|Official|Soundtrack|Original Motion Picture).*/gi, '')
    .replace(/&quot;/g, '')
    .replace(/['"]/g, '')
    .replace(/[^\w\s\u0B80-\u0BFF\u0900-\u097F\u0C00-\u0C7F\u0A80-\u0AFF\u4E00-\u9FFF\u3040-\u30FF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts the primary artist name to dramatically improve LRCLIB lookup rates
 * where multi-artist tracks fail exact `/api/get` lookups.
 */
export function getPrimaryArtist(artist: string): string {
  if (!artist) return '';
  return artist
    .split(/[,/;&]|feat\.|ft\./i)[0]
    .replace(/[^\w\s\u0B80-\u0BFF\u0900-\u097F\u0C00-\u0C7F\u0A80-\u0AFF\u4E00-\u9FFF\u3040-\u30FF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses raw LRC timestamp format into sorted array of LyricsLine
 * Example: "[01:23.45] Hello world" -> { time: 83.45, text: "Hello world" }
 */
export function parseLrcLyrics(lrcContent: string): { lines: LyricsLine[]; isInstrumental: boolean } {
  if (!lrcContent || typeof lrcContent !== 'string') {
    return { lines: [], isInstrumental: false };
  }

  const lines: LyricsLine[] = [];
  const rawLines = lrcContent.split(/\r?\n/);
  const timeRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  let isInstrumental = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Detect metadata or instrumental tags
    if (trimmed.match(/\[(ti|ar|al|by|offset|length):/i)) {
      continue;
    }
    if (trimmed.toLowerCase().includes('instrumental')) {
      isInstrumental = true;
    }

    // Reset regex state
    timeRegex.lastIndex = 0;
    const matches: { time: number; matchStr: string }[] = [];
    let match: RegExpExecArray | null;

    while ((match = timeRegex.exec(trimmed)) !== null) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const millisFraction = match[3] ? parseFloat(`0.${match[3]}`) : 0;
      const totalSec = minutes * 60 + seconds + millisFraction;
      matches.push({ time: totalSec, matchStr: match[0] });
    }

    if (matches.length > 0) {
      // Extract text content after all timestamp tags
      const text = trimmed.replace(timeRegex, '').trim();
      for (const m of matches) {
        lines.push({
          time: Math.round(m.time * 100) / 100,
          text: text || '♪',
        });
      }
    }
  }

  lines.sort((a, b) => a.time - b.time);
  return { lines, isInstrumental };
}

export class LyricsService {
  private static instance: LyricsService | null = null;
  private readonly LRCLIB_URL = 'https://lrclib.net';

  public static getInstance(): LyricsService {
    if (!LyricsService.instance) {
      LyricsService.instance = new LyricsService();
    }
    return LyricsService.instance;
  }

  /**
   * Resets the in-memory cache for a track or all tracks (used on Retry)
   */
  public clearCache(trackId?: string): void {
    if (trackId) {
      for (const key of Array.from(lyricsCache.keys())) {
        if (key.startsWith(trackId)) {
          lyricsCache.delete(key);
        }
      }
    } else {
      lyricsCache.clear();
    }
  }

  /**
   * Network fetch helper with exponential backoff for 503 / temporary server load
   */
  private async fetchWithRetry(url: string, retries = 2, delayMs = 300): Promise<Response | null> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const response = await fetch(url, {
          headers: {
            'User-Agent': 'AURA-Mobile-Audio/2.0 (https://aura.app)',
          },
          signal: AbortSignal.timeout(6000),
        });

        if (response.status === 503 && attempt < retries) {
          logLyricsDiagnostic('HTTP_503_RETRY', {
            url: url.replace(/([?&])(key|token|auth)=[^&]+/gi, '$1$2=REDACTED'),
            attempt: attempt + 1,
            nextDelayMs: delayMs * (attempt + 1),
          });
          await new Promise((r) => setTimeout(r, delayMs * (attempt + 1)));
          continue;
        }

        return response;
      } catch (err: any) {
        if (attempt >= retries) throw err;
        await new Promise((r) => setTimeout(r, delayMs * (attempt + 1)));
      }
    }
    return null;
  }

  /**
   * Primary entry point: Resolves lyrics for track with caching and multi-tier fallback.
   */
  public async getLyricsForTrack(
    track: Track,
    options?: { forceRefresh?: boolean }
  ): Promise<LyricsState> {
    if (!track || !track.title) {
      logLyricsDiagnostic('INVALID_METADATA', { trackId: track?.id || 'unknown' });
      return {
        trackId: track?.id || null,
        status: 'error',
        source: 'none',
        hasSync: false,
        isInstrumental: false,
        lines: [],
        error: 'Invalid track metadata: title is required',
      };
    }

    const cleanTitle = sanitizeSearchTitle(track.title);
    const primaryArtist = getPrimaryArtist(track.artist || '');
    const cacheKey = `${track.id}__${cleanTitle.toLowerCase()}__${primaryArtist.toLowerCase()}`;

    if (options?.forceRefresh) {
      lyricsCache.delete(cacheKey);
      this.clearCache(track.id);
    } else if (lyricsCache.has(cacheKey)) {
      const cached = lyricsCache.get(cacheKey)!;
      logLyricsDiagnostic('CACHE_HIT', {
        trackId: track.id,
        status: cached.status,
        source: cached.source,
        lineCount: cached.lines.length,
      });
      return cached;
    }

    logLyricsDiagnostic('REQUEST_INITIATED', {
      trackId: track.id,
      rawTitle: track.title,
      rawArtist: track.artist,
      cleanTitle,
      primaryArtist,
      duration: track.duration,
    });

    // =========================================================================
    // STAGE 1: Embedded Audio File / Track Object Lyrics
    // =========================================================================
    if (track.lyrics && Array.isArray(track.lyrics) && track.lyrics.length > 0) {
      logLyricsDiagnostic('PROVIDER_SELECTED', {
        provider: 'embedded_sync',
        trackId: track.id,
        lineCount: track.lyrics.length,
      });
      const state: LyricsState = {
        trackId: track.id,
        status: 'loaded',
        source: 'embedded',
        hasSync: true,
        isInstrumental: false,
        lines: track.lyrics,
        plainLyrics: track.plainLyrics,
      };
      lyricsCache.set(cacheKey, state);
      logLyricsDiagnostic('STATE_UPDATED', { trackId: track.id, status: state.status, source: state.source });
      return state;
    }

    // =========================================================================
    // STAGE 2: Local Backend / Embedded SQLite Server
    // =========================================================================
    try {
      logLyricsDiagnostic('PROVIDER_SELECTED', { provider: 'backend_api', trackId: track.id });
      const backendRes = await apiClient.getLyrics(track.id, {
        title: cleanTitle,
        artist: primaryArtist,
        album: track.album,
        duration: track.duration,
      });

      if (backendRes) {
        logLyricsDiagnostic('HTTP_RESPONSE', {
          provider: 'backend_api',
          hasSync: !!backendRes.hasSync,
          isInstrumental: !!backendRes.isInstrumental,
          lineCount: Array.isArray(backendRes.lines) ? backendRes.lines.length : 0,
        });

        if (backendRes.isInstrumental) {
          const state: LyricsState = {
            trackId: track.id,
            status: 'instrumental',
            source: 'database',
            hasSync: false,
            isInstrumental: true,
            lines: [],
          };
          lyricsCache.set(cacheKey, state);
          logLyricsDiagnostic('STATE_UPDATED', { trackId: track.id, status: state.status, source: state.source });
          return state;
        }

        if (Array.isArray(backendRes.lines) && backendRes.lines.length > 0) {
          const state: LyricsState = {
            trackId: track.id,
            status: 'loaded',
            source: 'database',
            hasSync: true,
            isInstrumental: false,
            lines: backendRes.lines,
            plainLyrics: backendRes.plainLyrics,
          };
          lyricsCache.set(cacheKey, state);
          logLyricsDiagnostic('STATE_UPDATED', { trackId: track.id, status: state.status, source: state.source });
          return state;
        }

        if (backendRes.syncedLyrics) {
          const parsed = parseLrcLyrics(backendRes.syncedLyrics);
          if (parsed.lines.length > 0) {
            const state: LyricsState = {
              trackId: track.id,
              status: 'loaded',
              source: 'database',
              hasSync: true,
              isInstrumental: parsed.isInstrumental,
              lines: parsed.lines,
              plainLyrics: backendRes.plainLyrics,
            };
            lyricsCache.set(cacheKey, state);
            logLyricsDiagnostic('STATE_UPDATED', { trackId: track.id, status: state.status, source: state.source });
            return state;
          }
        }

        if (backendRes.plainLyrics && backendRes.plainLyrics.trim()) {
          const state: LyricsState = {
            trackId: track.id,
            status: 'loaded',
            source: 'database',
            hasSync: false,
            isInstrumental: false,
            lines: [],
            plainLyrics: backendRes.plainLyrics,
          };
          lyricsCache.set(cacheKey, state);
          logLyricsDiagnostic('STATE_UPDATED', { trackId: track.id, status: state.status, source: state.source });
          return state;
        }
      }
    } catch (err: any) {
      logLyricsDiagnostic('BACKEND_FETCH_ERROR', { trackId: track.id, message: err?.message });
    }

    // =========================================================================
    // STAGE 3: LRCLIB Direct Public API — Strict /api/get
    // =========================================================================
    if (cleanTitle) {
      try {
        logLyricsDiagnostic('PROVIDER_SELECTED', { provider: 'lrclib_get', trackId: track.id });
        const getParams = new URLSearchParams({
          track_name: cleanTitle,
          artist_name: primaryArtist,
        });

        const getUrl = `${this.LRCLIB_URL}/api/get?${getParams.toString()}`;
        logLyricsDiagnostic('HTTP_REQUEST', {
          url: getUrl.replace(/([?&])(key|token|auth)=[^&]+/gi, '$1$2=REDACTED'),
          provider: 'lrclib_get',
        });

        const res = await this.fetchWithRetry(getUrl);
        if (res && res.ok) {
          const data: LrcLibResponse = await res.json();
          logLyricsDiagnostic('HTTP_RESPONSE', {
            provider: 'lrclib_get',
            status: res.status,
            contentType: res.headers.get('content-type') || 'unknown',
            responseStructure: {
              hasId: !!data.id,
              hasSyncedLyrics: !!data.syncedLyrics,
              hasPlainLyrics: !!data.plainLyrics,
              isInstrumental: !!data.instrumental,
            },
          });

          if (data.instrumental) {
            const state: LyricsState = {
              trackId: track.id,
              status: 'instrumental',
              source: 'lrclib',
              hasSync: false,
              isInstrumental: true,
              lines: [],
            };
            lyricsCache.set(cacheKey, state);
            logLyricsDiagnostic('STATE_UPDATED', { trackId: track.id, status: state.status, source: state.source });
            return state;
          }

          if (data.syncedLyrics) {
            const parsed = parseLrcLyrics(data.syncedLyrics);
            if (parsed.lines.length > 0) {
              const state: LyricsState = {
                trackId: track.id,
                status: 'loaded',
                source: 'lrclib',
                hasSync: true,
                isInstrumental: parsed.isInstrumental,
                lines: parsed.lines,
                plainLyrics: data.plainLyrics,
              };
              lyricsCache.set(cacheKey, state);
              logLyricsDiagnostic('STATE_UPDATED', {
                trackId: track.id,
                status: state.status,
                source: state.source,
                lineCount: parsed.lines.length,
              });
              return state;
            }
          }

          if (data.plainLyrics) {
            const state: LyricsState = {
              trackId: track.id,
              status: 'loaded',
              source: 'lrclib',
              hasSync: false,
              isInstrumental: false,
              lines: [],
              plainLyrics: data.plainLyrics,
            };
            lyricsCache.set(cacheKey, state);
            logLyricsDiagnostic('STATE_UPDATED', { trackId: track.id, status: state.status, source: state.source });
            return state;
          }
        } else {
          logLyricsDiagnostic('HTTP_RESPONSE', {
            provider: 'lrclib_get',
            status: res ? res.status : 0,
            note: 'Strict GET returned non-200, transitioning to /api/search fallback',
          });
        }
      } catch (err: any) {
        logLyricsDiagnostic('LRCLIB_GET_ERROR', { trackId: track.id, error: err?.message });
      }

      // =========================================================================
      // STAGE 4: LRCLIB Robust Fallback — /api/search with Fuzzy Scoring
      // =========================================================================
      try {
        logLyricsDiagnostic('PROVIDER_SELECTED', { provider: 'lrclib_search', trackId: track.id });
        const searchQueries = [
          `${cleanTitle} ${primaryArtist}`.trim(),
          cleanTitle,
        ].filter(Boolean);

        for (const query of searchQueries) {
          const searchUrl = `${this.LRCLIB_URL}/api/search?q=${encodeURIComponent(query)}`;
          logLyricsDiagnostic('HTTP_REQUEST', {
            url: searchUrl.replace(/([?&])(key|token|auth)=[^&]+/gi, '$1$2=REDACTED'),
            provider: 'lrclib_search',
          });

          const searchRes = await this.fetchWithRetry(searchUrl);
          if (!searchRes || !searchRes.ok) continue;

          const results = (await searchRes.json()) as LrcLibResponse[];
          logLyricsDiagnostic('HTTP_RESPONSE', {
            provider: 'lrclib_search',
            status: searchRes.status,
            resultsCount: Array.isArray(results) ? results.length : 0,
          });

          if (!Array.isArray(results) || results.length === 0) continue;

          // Rank candidates by duration proximity, artist match, and sync quality
          let bestCandidate: LrcLibResponse | null = null;
          let bestScore = -1;

          for (const item of results) {
            let score = 0;
            if (item.syncedLyrics) score += 50;
            if (item.plainLyrics) score += 15;
            if (item.instrumental) score += 25;

            // Proximity to track duration
            if (track.duration && item.duration) {
              const diff = Math.abs(track.duration - item.duration);
              if (diff <= 3) score += 30;
              else if (diff <= 8) score += 15;
            }

            // Primary artist similarity
            if (
              primaryArtist &&
              item.artistName &&
              item.artistName.toLowerCase().includes(primaryArtist.toLowerCase())
            ) {
              score += 25;
            }

            if (score > bestScore) {
              bestScore = score;
              bestCandidate = item;
            }
          }

          if (bestCandidate && bestScore >= 40) {
            if (bestCandidate.instrumental) {
              const state: LyricsState = {
                trackId: track.id,
                status: 'instrumental',
                source: 'lrclib',
                hasSync: false,
                isInstrumental: true,
                lines: [],
              };
              lyricsCache.set(cacheKey, state);
              logLyricsDiagnostic('STATE_UPDATED', {
                trackId: track.id,
                status: state.status,
                source: state.source,
                matchedScore: bestScore,
              });
              return state;
            }

            if (bestCandidate.syncedLyrics) {
              const parsed = parseLrcLyrics(bestCandidate.syncedLyrics);
              if (parsed.lines.length > 0) {
                const state: LyricsState = {
                  trackId: track.id,
                  status: 'loaded',
                  source: 'lrclib',
                  hasSync: true,
                  isInstrumental: parsed.isInstrumental,
                  lines: parsed.lines,
                  plainLyrics: bestCandidate.plainLyrics,
                };
                lyricsCache.set(cacheKey, state);
                logLyricsDiagnostic('STATE_UPDATED', {
                  trackId: track.id,
                  status: state.status,
                  source: state.source,
                  lineCount: parsed.lines.length,
                  matchedScore: bestScore,
                });
                return state;
              }
            }

            if (bestCandidate.plainLyrics) {
              const state: LyricsState = {
                trackId: track.id,
                status: 'loaded',
                source: 'lrclib',
                hasSync: false,
                isInstrumental: false,
                lines: [],
                plainLyrics: bestCandidate.plainLyrics,
              };
              lyricsCache.set(cacheKey, state);
              logLyricsDiagnostic('STATE_UPDATED', {
                trackId: track.id,
                status: state.status,
                source: state.source,
                matchedScore: bestScore,
              });
              return state;
            }
          }
        }
      } catch (err: any) {
        logLyricsDiagnostic('LRCLIB_SEARCH_ERROR', { trackId: track.id, error: err?.message });
      }
    }

    // =========================================================================
    // STAGE 5: Plain Lyrics on Track Object or Verified Not-Found
    // =========================================================================
    if (track.plainLyrics && track.plainLyrics.trim()) {
      const state: LyricsState = {
        trackId: track.id,
        status: 'loaded',
        source: 'embedded',
        hasSync: false,
        isInstrumental: false,
        lines: [],
        plainLyrics: track.plainLyrics,
      };
      lyricsCache.set(cacheKey, state);
      logLyricsDiagnostic('STATE_UPDATED', { trackId: track.id, status: state.status, source: state.source });
      return state;
    }

    const notFoundState: LyricsState = {
      trackId: track.id,
      status: 'not_found',
      source: 'none',
      hasSync: false,
      isInstrumental: false,
      lines: [],
      plainLyrics: undefined,
    };
    lyricsCache.set(cacheKey, notFoundState);
    logLyricsDiagnostic('STATE_UPDATED', { trackId: track.id, status: 'not_found', source: 'none' });
    return notFoundState;
  }
}

export const lyricsService = LyricsService.getInstance();