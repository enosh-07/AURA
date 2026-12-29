/**
 * AURA Infinite Song Radio Service
 *
 * Implements infinite, autonomous radio queue continuation based on a seed
 * track, artist, album, or current listening context.
 *
 * Features:
 * - Session-isolated replenishment (race condition & stale response safe)
 * - Deterministic, multi-signal ranking with artist diversity enforcement
 * - Concurrency mutex lock preventing duplicate in-flight requests
 * - Bounded upcoming queue management (replaces unbounded fetching)
 * - Graceful provider fallback without interrupting active playback
 * - Non-repetition guarantee (played tracks do not cycle back into the same session)
 */

import { Track, RadioSeed, PlaybackContext } from '../types/audio';
import { apiClient } from './apiClient';
import { recommendationEngine } from './recommendationEngine';
import { queueManager } from './queueManager.service';
import { useLibraryStore } from '../stores/useLibraryStore';
import { useAudioStore } from '../stores/useAudioStore';

export interface RadioSessionState {
  sessionId: string;
  seed: RadioSeed;
  startedAt: number;
  isReplenishing: boolean;
  isExhausted: boolean;
  consecutiveFailures: number;
}

export class RadioService {
  private static instance: RadioService | null = null;

  // Session State
  private currentSession: RadioSessionState | null = null;
  private playedTrackIds = new Set<string>();
  private queuedTrackIds = new Set<string>();

  // Configuration Constants
  public readonly UPCOMING_THRESHOLD = 3; // Trigger replenishment when < 3 upcoming tracks
  public readonly BATCH_SIZE = 5;         // Number of tracks to add per replenishment
  public readonly MAX_UPCOMING = 10;      // Maximum upcoming context tracks to maintain
  public readonly MAX_CONSECUTIVE_FAILURES = 3;
  private readonly REQUEST_TIMEOUT_MS = 6000;

  public static getInstance(): RadioService {
    if (!RadioService.instance) {
      RadioService.instance = new RadioService();
    }
    return RadioService.instance;
  }

  /**
   * Whether an infinite radio session is currently active
   */
  public isRadioActive(): boolean {
    return this.currentSession !== null;
  }

  /**
   * Current active radio seed or null
   */
  public getCurrentSeed(): RadioSeed | null {
    return this.currentSession ? { ...this.currentSession.seed } : null;
  }

  /**
   * Current radio session ID or null
   */
  public getSessionId(): string | null {
    return this.currentSession?.sessionId ?? null;
  }

  /**
   * Whether a replenishment fetch is currently in-flight
   */
  public isReplenishing(): boolean {
    return this.currentSession?.isReplenishing ?? false;
  }

  /**
   * Whether radio candidates have been exhausted across all providers
   */
  public isExhausted(): boolean {
    return this.currentSession?.isExhausted ?? false;
  }

  /**
   * Records a track as played within the active radio session to prevent repetition
   */
  public markTrackPlayed(trackId: string): void {
    if (!trackId) return;
    this.playedTrackIds.add(trackId);
    this.queuedTrackIds.delete(trackId);
  }

  /**
   * Starts an Infinite Song Radio session from a given seed
   */
  public async startRadio(seed: RadioSeed, explicitInitialTrack?: Track): Promise<void> {
    if (!seed || !seed.id) {
      throw new Error('[RadioService] Invalid radio seed provided');
    }

    // 1. Establish isolated session token
    const sessionId = `radio_session_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.currentSession = {
      sessionId,
      seed,
      startedAt: Date.now(),
      isReplenishing: true,
      isExhausted: false,
      consecutiveFailures: 0,
    };

    this.playedTrackIds.clear();
    this.queuedTrackIds.clear();

    try {
      // 2. Resolve Starting Track
      let startingTrack: Track | null = explicitInitialTrack || null;

      if (!startingTrack) {
        startingTrack = await this.resolveInitialSeedTrack(seed);
      }

      if (!startingTrack) {
        throw new Error(`[RadioService] Could not resolve starting track for seed: ${seed.id}`);
      }

      this.markTrackPlayed(startingTrack.id);

      // 3. Resolve Initial Batch of Related Tracks
      const initialBatch = await this.fetchAndRankCandidates(seed, startingTrack, sessionId);

      // Ensure session wasn't cancelled or replaced during async fetch
      if (this.currentSession?.sessionId !== sessionId) {
        return;
      }

      // Track queued candidates
      for (const t of initialBatch) {
        this.queuedTrackIds.add(t.id);
      }

      // 4. Construct Radio Playback Context
      const contextName =
        seed.type === 'artist'
          ? `Artist Radio • ${seed.artist || seed.title || 'Artist'}`
          : seed.type === 'album'
          ? `Album Radio • ${seed.album || seed.title || 'Album'}`
          : `Radio • ${seed.title || seed.artist || 'Infinite Mix'}`;

      const radioContext: PlaybackContext = {
        type: 'radio',
        id: `radio_${seed.id}`,
        name: contextName,
        radioSeed: seed,
        radioSessionId: sessionId,
      };

      // 5. Delegate to QueueManager to initiate radio queue & playback
      await queueManager.startRadio(seed, startingTrack, initialBatch, radioContext, sessionId);
    } catch (err) {
      console.warn('[RadioService] startRadio error:', err);
      // If we already have a starting track, still allow it to play as single track fallback
      if (explicitInitialTrack) {
        await queueManager.play(explicitInitialTrack, [explicitInitialTrack], {
          context: {
            type: 'radio',
            id: `radio_${seed.id}`,
            name: `Radio • ${seed.title || explicitInitialTrack.title}`,
            radioSeed: seed,
            radioSessionId: sessionId,
          },
        });
      }
    } finally {
      if (this.currentSession?.sessionId === sessionId) {
        this.currentSession.isReplenishing = false;
      }
    }
  }

  /**
   * Stops the active infinite radio session and returns to normal queue progression
   */
  public stopRadio(): void {
    if (!this.currentSession) return;
    this.currentSession = null;
    this.playedTrackIds.clear();
    this.queuedTrackIds.clear();
    queueManager.stopRadio();
  }

  /**
   * Replenishes the queue with fresh recommendations if the upcoming count is low
   */
  public async replenishCurrentSession(): Promise<boolean> {
    const session = this.currentSession;
    if (!session || session.isReplenishing || session.isExhausted) {
      return false;
    }

    // Check if the current context has ended or is close to running out
    const snapshot = queueManager.getSnapshot();
    const upcomingContextCount = Math.max(0, snapshot.contextQueue.length - snapshot.contextIndex - 1);

    if (upcomingContextCount >= this.UPCOMING_THRESHOLD) {
      return false; // Queue is healthy; do not make unnecessary network requests
    }

    session.isReplenishing = true;
    queueManager.setRadioReplenishing(true);

    try {
      const currentTrack = snapshot.currentTrack || null;
      const candidates = await this.fetchAndRankCandidates(session.seed, currentTrack, session.sessionId);

      if (this.currentSession?.sessionId !== session.sessionId) {
        return false; // Stale session response; discard
      }

      if (candidates.length === 0) {
        session.consecutiveFailures++;
        if (session.consecutiveFailures >= this.MAX_CONSECUTIVE_FAILURES) {
          session.isExhausted = true;
          queueManager.setRadioExhausted(true);
        }
        return false;
      }

      session.consecutiveFailures = 0;

      // Add to tracked queue IDs
      for (const t of candidates) {
        this.queuedTrackIds.add(t.id);
      }

      // Replenish in QueueManager
      queueManager.replenishRadioQueue(candidates, session.sessionId);
      return true;
    } catch (err) {
      console.warn('[RadioService] Replenishment fetch failed:', err);
      if (this.currentSession?.sessionId === session.sessionId) {
        session.consecutiveFailures++;
        if (session.consecutiveFailures >= this.MAX_CONSECUTIVE_FAILURES) {
          session.isExhausted = true;
          queueManager.setRadioExhausted(true);
        }
      }
      return false;
    } finally {
      if (this.currentSession?.sessionId === session.sessionId) {
        session.isReplenishing = false;
        queueManager.setRadioReplenishing(false);
      }
    }
  }

  /**
   * Resolves the first track when radio is started without an explicit initial track
   */
  private async resolveInitialSeedTrack(seed: RadioSeed): Promise<Track | null> {
    try {
      if (seed.type === 'current') {
        return useAudioStore.getState().currentTrack || null;
      }

      if (seed.type === 'artist') {
        const artistQuery = seed.artist || seed.title;
        if (seed.artistId) {
          const artistData = await apiClient.getOnlineArtist(seed.artistId);
          if (artistData?.topTracks && artistData.topTracks.length > 0) {
            return artistData.topTracks[0];
          }
        }
        if (artistQuery) {
          const results = await apiClient.searchOnline(artistQuery, 5);
          if (results.length > 0) return results[0];
        }
      }

      if (seed.type === 'album') {
        if (seed.albumId || seed.id) {
          const albumId = seed.albumId || seed.id;
          const albumData = await apiClient.getOnlineAlbum(albumId);
          if (albumData?.tracks && albumData.tracks.length > 0) {
            return albumData.tracks[0];
          }
        }
      }

      // Search fallback
      const query = seed.title || seed.artist;
      if (query) {
        const res = await apiClient.searchOnline(query, 5);
        if (res.length > 0) return res[0];
      }
    } catch (err) {
      console.warn('[RadioService] Error resolving initial seed track:', err);
    }
    return null;
  }

  /**
   * Main Candidate Discovery, Filtering & Deterministic Ranking Pipeline
   */
  public async fetchAndRankCandidates(
    seed: RadioSeed,
    anchorTrack: Track | null,
    sessionId: string
  ): Promise<Track[]> {
    const rawCandidates: Track[] = [];

    // 1. Multi-path Discovery through Existing Provider APIs
    try {
      if (seed.type === 'track' || seed.type === 'current') {
        const seedTrackId = anchorTrack?.id || seed.id;
        const similar = await apiClient.getSimilarTracks(seedTrackId, 15, anchorTrack);
        if (similar && similar.length > 0) {
          rawCandidates.push(...similar);
        }

        // Broaden search with primary artist if candidates are sparse
        const primaryArtist = (anchorTrack?.artist || seed.artist || '')
          .split(/[,&/]|feat\.|ft\./i)[0]
          .trim();

        if (rawCandidates.length < 10 && primaryArtist) {
          const artistTracks = await apiClient.searchOnline(primaryArtist, 15);
          rawCandidates.push(...artistTracks);
        }
      } else if (seed.type === 'artist') {
        const artistName = seed.artist || seed.title || '';
        if (seed.artistId) {
          const artistData = await apiClient.getOnlineArtist(seed.artistId);
          if (artistData?.topTracks) {
            rawCandidates.push(...artistData.topTracks);
          }
        }
        if (artistName) {
          const searchTracks = await apiClient.searchOnline(artistName, 20);
          rawCandidates.push(...searchTracks);
        }
      } else if (seed.type === 'album') {
        const albumId = seed.albumId || seed.id;
        const albumData = await apiClient.getOnlineAlbum(albumId);
        if (albumData?.tracks) {
          rawCandidates.push(...albumData.tracks);
        }
        const artist = seed.artist || albumData?.artist;
        if (artist) {
          const related = await apiClient.searchOnline(artist, 15);
          rawCandidates.push(...related);
        }
      }
    } catch (err) {
      console.warn('[RadioService] Provider query warning:', err);
    }

    // 2. Local Library Fallback (Offline & Cache Resilience)
    if (rawCandidates.length < this.BATCH_SIZE) {
      try {
        const { allTracks } = useLibraryStore.getState();
        const genreTarget = (anchorTrack?.genre || seed.genre || '').toLowerCase();
        const artistTarget = (anchorTrack?.artist || seed.artist || '').toLowerCase();

        const localMatches = allTracks.filter((t) => {
          if (!t || !t.id) return false;
          const matchArtist = artistTarget && t.artist?.toLowerCase().includes(artistTarget);
          const matchGenre = genreTarget && t.genre?.toLowerCase().includes(genreTarget);
          return matchArtist || matchGenre;
        });

        rawCandidates.push(...localMatches);
      } catch {}
    }

    // Verify session validity
    if (this.currentSession?.sessionId !== sessionId) {
      return [];
    }

    // 3. Normalization, Validation & Strict Deduplication
    const existingSnapshot = queueManager.getSnapshot();
    const existingIds = new Set<string>([
      seed.id,
      ...(anchorTrack ? [anchorTrack.id] : []),
      ...Array.from(this.playedTrackIds),
      ...Array.from(this.queuedTrackIds),
      ...existingSnapshot.contextQueue.map((t) => t.id),
      ...existingSnapshot.userQueue.map((t) => t.id),
    ]);

    const uniqueNormalizedKeys = new Set<string>();
    const validCandidates: Track[] = [];

    for (const c of rawCandidates) {
      if (!c || !c.id || !c.title) continue;

      // Filter out test sample fixtures
      if (c.id.startsWith('track-sample-')) continue;

      // Filter out already played or queued tracks
      if (existingIds.has(c.id)) continue;

      // Filter out tracks without usable playback source
      const hasAudioSource =
        !!c.audioUrl ||
        !!c.streamUrl ||
        !!c.fileBlob ||
        c.isLocal ||
        c.id.startsWith('saavn_') ||
        c.id.startsWith('itunes_') ||
        c.id.startsWith('online_');

      if (!hasAudioSource) continue;

      // Normalize title + artist key for deduplication across slight title variations
      const normKey = recommendationEngine.normalizeKey(c.title, c.artist);
      if (uniqueNormalizedKeys.has(normKey)) continue;

      existingIds.add(c.id);
      uniqueNormalizedKeys.add(normKey);
      validCandidates.push(c);
    }

    if (validCandidates.length === 0) {
      return [];
    }

    // 4. Deterministic Scoring & Multi-Signal Ranking
    const likedChecker = useLibraryStore.getState();
    const scored = validCandidates.map((candidate) => {
      const base = recommendationEngine.scoreCandidate(candidate, anchorTrack);
      let score = base.score;

      // Artist affinity
      const candArtist = (candidate.artist || '').toLowerCase();
      const seedArtist = (seed.artist || anchorTrack?.artist || '').toLowerCase();

      if (seed.type === 'artist') {
        if (candArtist && seedArtist && (candArtist.includes(seedArtist) || seedArtist.includes(candArtist))) {
          score += 40; // High relevance for Artist Radio
        }
      } else {
        // Track / Album radio: subtle balance between same artist and related discoveries
        if (candArtist && seedArtist && candArtist === seedArtist) {
          score += 15;
        }
      }

      // Explicit user like bonus
      if (likedChecker.isLiked(candidate.id)) {
        score += 20;
      }

      return { track: candidate, score };
    });

    // Sort deterministically: score descending, then alphabetical title + id as tie-breaker
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const titleCompare = (a.track.title || '').localeCompare(b.track.title || '');
      if (titleCompare !== 0) return titleCompare;
      return a.track.id.localeCompare(b.track.id);
    });

    // 5. Diversity Enforcement (Avoid Artist Monoculture)
    const selected: Track[] = [];
    const artistCounts: Record<string, number> = {};
    const maxTracksPerArtist = seed.type === 'artist' ? 3 : 2;

    for (const item of scored) {
      if (selected.length >= this.BATCH_SIZE) break;

      const artistKey = (item.track.artist || '').toLowerCase();
      const count = artistCounts[artistKey] || 0;

      if (count < maxTracksPerArtist) {
        selected.push(item.track);
        artistCounts[artistKey] = count + 1;
      }
    }

    // If diversity filter was too strict and left fewer than BATCH_SIZE, fill remaining slots
    if (selected.length < this.BATCH_SIZE) {
      for (const item of scored) {
        if (selected.length >= this.BATCH_SIZE) break;
        if (!selected.some((s) => s.id === item.track.id)) {
          selected.push(item.track);
        }
      }
    }

    return selected;
  }
}

export const radioService = RadioService.getInstance();
