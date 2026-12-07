/**
 * AURA Context-Aware Queue Manager & Autoplay Continuation Engine
 *
 * Implements production-quality queue planning, playback context preservation,
 * smart recommendation-driven continuation, prefetching, and transition state machines.
 */

import { Track, RepeatMode, PlaybackContext, PlaybackContextType, PlayTrackOptions, RadioSeed } from '../types/audio';
import { apiClient } from './apiClient';
import { recommendationEngine } from './recommendationEngine';
import { preferenceProfileService } from './preferenceProfile.service';
import { playbackLogger } from '../utils/playbackLogger';
import { audioEventAdapter } from '../audio/AudioEventAdapter';
import { audioEngine } from '../audio/AudioEngine';
import { useSettingsStore } from '../stores/useSettingsStore';
import { trackIntelligenceService } from './trackIntelligence.service';
import { harmonicIntelligenceService } from './harmonicIntelligence.service';

export interface QueueSnapshot {
  currentTrack: Track | null;
  playbackContext: PlaybackContext | null;
  contextQueue: Track[];
  contextIndex: number;
  userQueue: Track[];
  recommendationQueue: Track[];
  effectiveQueue: Track[];
  effectiveIndex: number;
  autoplay: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
  playOnce: boolean;
  isTransitioning: boolean;
  isRadioActive: boolean;
  radioSeed: RadioSeed | null;
  isReplenishingRadio: boolean;
  radioExhausted: boolean;
}

export type QueueStateChangeListener = (snapshot: QueueSnapshot) => void;

export class QueueManagerService {
  private static instance: QueueManagerService | null = null;

  // Active Playback State
  private currentTrack: Track | null = null;
  private playbackContext: PlaybackContext | null = null;

  // Discrete Queue Tiers
  private contextQueue: Track[] = [];
  private contextIndex = 0;
  private userQueue: Track[] = [];
  private recommendationQueue: Track[] = [];

  // Radio Mode State
  private isRadioActive = false;
  private radioSeed: RadioSeed | null = null;
  private isReplenishingRadio = false;
  private radioExhausted = false;
  private radioSessionId: string | null = null;

  // Playback Policies
  private autoplay = true;
  private repeat: RepeatMode = 'off';
  private shuffle = false;
  private playOnce = false;

  // Deterministic Fisher-Yates Shuffle Order
  private shuffledIndices: number[] = [];
  private shufflePointer = 0;

  // Concurrency & Stale Response Protection
  private generationToken = 0;
  private isTransitioning = false;
  private transitionLockTimer: any = null;

  // Bounded Failure Recovery
  private currentTrackRetryCount = 0;
  private consecutiveFailureCount = 0;
  private readonly MAX_RETRIES_PER_TRACK = 2;
  private readonly MAX_CONSECUTIVE_SKIPS = 3;

  // Prefetch Cache for Next Candidate Stream Tokens
  private prefetchedTokens = new Map<string, { streamUrl: string; expiresAt: number }>();
  private isPrefetching = false;

  // External State Listeners
  private listeners: Set<QueueStateChangeListener> = new Set();

  // Execution delegate for actual audio playback
  private playTrackDelegate: ((track: Track, options?: PlayTrackOptions) => Promise<void> | void) | null = null;
  private pauseTrackDelegate: (() => void) | null = null;

  private constructor() {
    // Initialize autoplay from persisted settings
    try {
      const storedGeneral = useSettingsStore.getState().general as any;
      if (typeof storedGeneral?.autoplay === 'boolean') {
        this.autoplay = storedGeneral.autoplay;
      }
    } catch {}

    // Subscribe to unified audio event adapter
    audioEventAdapter.addListener({
      onTrackEnded: (natural) => {
        if (natural) {
          this.handleNaturalTrackCompletion();
        }
      },
      onPlaybackError: (err) => {
        this.handlePlaybackError(err);
      },
      onProgress: (currentTime, duration) => {
        this.handleProgressCheck(currentTime, duration);
      },
    });
  }


  /**
   * Generates a deterministic Fisher-Yates shuffled order of context queue.
   * Ensures the active track remains at index 0 and no immediate repeat occurs.
   */
  private generateShuffledOrder(): void {
    if (this.contextQueue.length <= 1) {
      this.shuffledIndices = this.contextQueue.map((_, i) => i);
      this.shufflePointer = 0;
      return;
    }

    const otherIndices = this.contextQueue
      .map((_, i) => i)
      .filter((i) => i !== this.contextIndex);

    // Fisher-Yates deterministic shuffle
    for (let i = otherIndices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = otherIndices[i];
      otherIndices[i] = otherIndices[j];
      otherIndices[j] = temp;
    }

    this.shuffledIndices = [this.contextIndex, ...otherIndices];
    this.shufflePointer = 0;
  }

  public static getInstance(): QueueManagerService {
    if (!QueueManagerService.instance) {
      QueueManagerService.instance = new QueueManagerService();
    }
    return QueueManagerService.instance;
  }

  /**
   * Registers callback to trigger actual AudioEngine playback
   */
  public registerPlaybackDelegates(
    playDelegate: (track: Track, options?: PlayTrackOptions) => Promise<void> | void,
    pauseDelegate: () => void
  ): void {
    this.playTrackDelegate = playDelegate;
    this.pauseTrackDelegate = pauseDelegate;
  }

  public subscribe(listener: QueueStateChangeListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => {
      try {
        fn(snap);
      } catch (e) {
        console.error('[QueueManager] Error in listener callback:', e);
      }
    });

    // Automatically sync full native ExoPlayer queue (and upcoming lookahead)
    try {
      if (snap.effectiveQueue.length > 1 && snap.currentTrack) {
        audioEngine.syncNativeQueue(snap.effectiveQueue, snap.currentTrack, snap.repeat);
      } else {
        const nextUpcoming = this.getNextUpcomingTrack();
        if (nextUpcoming) {
          audioEngine.setNextTrack(nextUpcoming);
        }
      }
    } catch (_) {}
  }

  // ─────────────────────────────────────────────────────────────
  // CONTEXT-AWARE TRACK INITIATION
  // ─────────────────────────────────────────────────────────────

  /**
   * Primary entry point for playing a track within an explicit or inferred context.
   */
  public async play(
    track: Track,
    sourceTracks?: Track[],
    options?: PlayTrackOptions
  ): Promise<void> {
    const requestToken = ++this.generationToken;
    this.currentTrackRetryCount = 0;
    this.consecutiveFailureCount = 0;

    // 1. Determine or preserve playback context
    let context = options?.context || this.inferContext(track, sourceTracks);
    this.playbackContext = context;

    // 2. Set up context queue preserving exact order
    if (sourceTracks && sourceTracks.length > 0) {
      this.contextQueue = [...sourceTracks];
      let foundIdx = this.contextQueue.findIndex((t) => t.id === track.id);
      if (foundIdx === -1) {
        foundIdx = this.contextQueue.findIndex((t) => trackIntelligenceService.areTracksEquivalent(t, track));
      }
      if (foundIdx !== -1) {
        this.contextIndex = foundIdx;
      } else {
        this.contextQueue.unshift(track);
        this.contextIndex = 0;
      }
    } else if (context.tracks && context.tracks.length > 0) {
      this.contextQueue = [...context.tracks];
      let foundIdx = this.contextQueue.findIndex((t) => t.id === track.id);
      if (foundIdx === -1) {
        foundIdx = this.contextQueue.findIndex((t) => trackIntelligenceService.areTracksEquivalent(t, track));
      }
      if (foundIdx !== -1) {
        this.contextIndex = foundIdx;
      } else {
        this.contextQueue.unshift(track);
        this.contextIndex = 0;
      }
    } else {
      // Single track mode
      this.contextQueue = [track];
      this.contextIndex = 0;
    }

    this.currentTrack = track;
    this.currentTrackRetryCount = 0;

    if (this.shuffle && (!options?.transitionReason || options.transitionReason === 'manual' && (!this.shuffledIndices.length || !sourceTracks))) {
      this.generateShuffledOrder();
    }

    playbackLogger.log('TRANSITION_START', {
      toTrackId: track.id,
      title: track.title,
      artist: track.artist,
      contextType: context.type,
      contextId: context.id,
      reason: options?.transitionReason || 'manual',
    });

    // 3. Clear stale recommendations when changing context to fresh track
    this.recommendationQueue = [];

    // Notify listeners so UI updates instantly
    this.notifyListeners();

    // 4. Delegate actual audio playback to AudioEngine via store delegate
    audioEventAdapter.notifyTrackChangeStart();
    if (this.playTrackDelegate) {
      try {
        await this.playTrackDelegate(track, options);
      } catch (err) {
        this.handlePlaybackError(err);
      } finally {
        audioEventAdapter.notifyTrackChangeComplete();
      }
    }

    playbackLogger.log('TRANSITION_SUCCESS', {
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      contextType: context.type,
    });

    // 5. If in single-track mode or at end of short queue, kick off smart continuation pre-generation
    if (context.type === 'single' || this.contextQueue.length <= 1) {
      this.generateSmartContinuation(track, requestToken).catch((err) => {
        console.warn('[QueueManager] Smart continuation background fetch warning:', err);
      });
    }
  }

  /**
   * Infer context if not explicitly provided
   */
  private inferContext(track: Track, sourceTracks?: Track[]): PlaybackContext {
    if (sourceTracks && sourceTracks.length > 1) {
      // Check if all tracks share the same album
      const firstAlbum = sourceTracks[0].album;
      const sameAlbum = firstAlbum && sourceTracks.every((t) => t.album === firstAlbum);
      if (sameAlbum) {
        return {
          type: 'album',
          id: track.albumId || `album_${track.album}`,
          name: track.album,
          tracks: sourceTracks,
        };
      }
      return {
        type: 'playlist',
        id: `playlist_custom_${Date.now()}`,
        name: 'Custom Playlist',
        tracks: sourceTracks,
      };
    }

    return {
      type: 'single',
      id: track.id,
      name: track.title,
      tracks: [track],
    };
  }

  // ─────────────────────────────────────────────────────────────
  // CENTRALIZED TRANSITION LOGIC (Next & Auto-Advance)
  // ─────────────────────────────────────────────────────────────

  /**
   * Centralized transition handler for both natural end-of-track and explicit Next button clicks.
   */
  public async advanceNextTrack(reason: 'natural' | 'manual' = 'manual'): Promise<void> {
    if (this.isTransitioning) {
      playbackLogger.log('TRANSITION_CANCELLED', {
        reason: 'Transition mutex locked',
        trackId: this.currentTrack?.id,
      }, 'debug');
      return;
    }

    this.acquireTransitionLock();

    try {
      const fromTrack = this.currentTrack;

      // In radio mode, mark track as played in session to prevent re-recommending it
      if (this.isRadioActive && fromTrack) {
        import('./radio.service').then(({ radioService }) => {
          radioService.markTrackPlayed(fromTrack.id);
        }).catch(() => {});
      }


      // 0. Check Play Once mode (natural track completion halts playback)
      if (this.playOnce && reason === 'natural') {
        playbackLogger.log('PLAY_ONCE_COMPLETED', {
          trackId: fromTrack?.id,
          title: fromTrack?.title,
          artist: fromTrack?.artist,
          reason: 'Play Once mode active: halted playback after completing single track',
        });
        this.playOnce = false;
        if (this.pauseTrackDelegate) {
          this.pauseTrackDelegate();
        }
        this.notifyListeners();
        return;
      }

      // 1. Check Repeat One mode (natural completion only repeats, manual Next skips)
      if (this.repeat === 'one' && reason === 'natural' && fromTrack) {
        playbackLogger.log('QUEUE_SELECTION', {
          selectedTrackId: fromTrack.id,
          queueType: 'repeat',
          reason: 'Repeat One active',
        });
        if (this.playTrackDelegate) {
          try {
            await this.playTrackDelegate(fromTrack, {
              transitionReason: 'natural_completion',
              context: this.playbackContext || undefined,
            });
          } catch (err) {
            this.handlePlaybackError(err);
          }
        }
        return;
      }

      // 2. Highest Priority: Explicit User Queue ("Play Next" & "Add to Queue")
      if (this.userQueue.length > 0) {
        const nextUserTrack = this.userQueue.shift()!;
        playbackLogger.log('QUEUE_SELECTION', {
          selectedTrackId: nextUserTrack.id,
          title: nextUserTrack.title,
          artist: nextUserTrack.artist,
          queueType: 'user',
          remainingCount: this.userQueue.length,
          reason: 'Explicit user-queued item popped',
        });

        this.currentTrack = nextUserTrack;
        this.notifyListeners();

        audioEventAdapter.notifyTrackChangeStart();
        if (this.playTrackDelegate) {
          try {
            await this.playTrackDelegate(nextUserTrack, {
              transitionReason: 'user_queue',
              context: {
                type: 'user_queue',
                name: 'Up Next',
                tracks: [nextUserTrack],
              },
            });
          } catch (err) {
            this.handlePlaybackError(err);
          } finally {
            audioEventAdapter.notifyTrackChangeComplete();
          }
        }
        return;
      }

      // 3. Second Priority: Context Queue (Album order or Playlist order)
      let nextIndex = this.contextIndex + 1;

      if (this.shuffle && this.contextQueue.length > 1) {
        if (this.shuffledIndices.length !== this.contextQueue.length) {
          this.generateShuffledOrder();
        }
        this.shufflePointer++;
        if (this.shufflePointer < this.shuffledIndices.length) {
          nextIndex = this.shuffledIndices[this.shufflePointer];
        } else {
          // Reached end of shuffled cycle
          if (this.repeat === 'all') {
            this.generateShuffledOrder();
            nextIndex = this.shuffledIndices[0];
          } else {
            nextIndex = this.contextQueue.length; // triggers queue ended
          }
        }
      }

      if (nextIndex < this.contextQueue.length) {
        // Context tracks remain!
        const nextContextTrack = this.contextQueue[nextIndex];
        this.contextIndex = nextIndex;
        this.currentTrack = nextContextTrack;

        playbackLogger.log('QUEUE_SELECTION', {
          selectedTrackId: nextContextTrack.id,
          title: nextContextTrack.title,
          artist: nextContextTrack.artist,
          queueType: 'context',
          contextType: this.playbackContext?.type,
          remainingCount: this.contextQueue.length - nextIndex - 1,
        });

        this.notifyListeners();

        audioEventAdapter.notifyTrackChangeStart();
        if (this.playTrackDelegate) {
          try {
            await this.playTrackDelegate(nextContextTrack, {
              transitionReason: reason === 'natural' ? 'natural_completion' : 'manual',
              context: this.playbackContext || undefined,
            });
          } catch (err) {
            this.handlePlaybackError(err);
          } finally {
            audioEventAdapter.notifyTrackChangeComplete();
          }
        }

        // Proactive replenishment in radio mode when upcoming context is running low
        if (this.isRadioActive) {
          const remainingUpcoming = this.contextQueue.length - nextIndex - 1;
          if (remainingUpcoming < 3 && !this.isReplenishingRadio && !this.radioExhausted) {
            import('./radio.service').then(({ radioService }) => {
              radioService.replenishCurrentSession().catch(() => {});
            }).catch(() => {});
          }
        }
        return;
      }

      // 4. Boundary Reached: Context Queue Has Ended
      // 4a. Radio Mode: Boundary Reached, Replenish Queue Automatically
      if (this.isRadioActive) {
        if (!this.radioExhausted) {
          try {
            const { radioService } = await import('./radio.service');
            await radioService.replenishCurrentSession();
            if (this.contextIndex + 1 < this.contextQueue.length) {
              this.contextIndex++;
              const nextRadioTrack = this.contextQueue[this.contextIndex];
              this.currentTrack = nextRadioTrack;
              this.notifyListeners();

              audioEventAdapter.notifyTrackChangeStart();
              if (this.playTrackDelegate) {
                try {
                  await this.playTrackDelegate(nextRadioTrack, {
                    transitionReason: reason === 'natural' ? 'natural_completion' : 'manual',
                    context: this.playbackContext || undefined,
                  });
                } catch (err) {
                  this.handlePlaybackError(err);
                } finally {
                  audioEventAdapter.notifyTrackChangeComplete();
                }
              }
              return;
            }
          } catch (err) {
            console.warn('[QueueManager] Error replenishing radio at queue boundary:', err);
          }
        }
      }
      // Check Repeat All (wrap multi-track queues cleanly, and wrap 1-track queues on natural completion unless Autoplay should advance manual skips)
      if (
        this.repeat === 'all' &&
        this.contextQueue.length > 0 &&
        !(this.contextQueue.length === 1 && reason === 'manual' && this.autoplay)
      ) {
        this.contextIndex = 0;
        const loopedTrack = this.contextQueue[0];
        this.currentTrack = loopedTrack;

        playbackLogger.log('QUEUE_SELECTION', {
          selectedTrackId: loopedTrack.id,
          queueType: 'repeat',
          reason: 'Repeat All wrapped queue to start',
        });

        this.notifyListeners();

        audioEventAdapter.notifyTrackChangeStart();
        if (this.playTrackDelegate) {
          try {
            await this.playTrackDelegate(loopedTrack, {
              transitionReason: reason === 'natural' ? 'natural_completion' : 'manual',
              context: this.playbackContext || undefined,
            });
          } catch (err) {
            this.handlePlaybackError(err);
          } finally {
            audioEventAdapter.notifyTrackChangeComplete();
          }
        }
        return;
      }

      // 5. Autoplay Continuation: If Autoplay is Enabled, Play from Recommendation Queue
      if (this.autoplay) {
        if (this.recommendationQueue.length === 0 && fromTrack) {
          // Bounded await for fresh recommendations: never block next-track progression indefinitely
          await Promise.race([
            this.generateSmartContinuation(fromTrack, ++this.generationToken),
            new Promise<void>((resolve) => setTimeout(resolve, 4000)),
          ]);
        }

        // Guaranteed fallback 1: If recommendationQueue is still empty, query similar tracks directly
        if (this.recommendationQueue.length === 0 && fromTrack) {
          try {
            const fallbackTracks = await apiClient.getSimilarTracks(fromTrack.id, 10, fromTrack);
            if (fallbackTracks && fallbackTracks.length > 0) {
              const existingIds = new Set([fromTrack.id, ...this.contextQueue.map((t) => t.id)]);
              const valid = fallbackTracks.filter((t) => t && t.id && !existingIds.has(t.id));
              if (valid.length > 0) {
                this.recommendationQueue.push(...valid);
              }
            }
          } catch (_) {}
        }

        // Guaranteed fallback 2: Discover mix or trending tracks
        if (this.recommendationQueue.length === 0 && fromTrack) {
          try {
            const discover = await apiClient.getDiscoverMix();
            if (discover && discover.length > 0) {
              const valid = discover.filter((t) => t && t.id && t.id !== fromTrack.id);
              if (valid.length > 0) {
                this.recommendationQueue.push(...valid);
              }
            }
          } catch (_) {}
        }

        if (this.recommendationQueue.length > 0) {
          const nextRecTrack = this.recommendationQueue.shift()!;
          this.currentTrack = nextRecTrack;

          // Switch context to Artist Radio / Autoplay Continuation
          this.playbackContext = {
            type: 'artist',
            name: `Artist Radio • ${fromTrack?.artist || nextRecTrack.artist}`,
            id: `radio_${nextRecTrack.artist}`,
          };

          playbackLogger.log('QUEUE_SELECTION', {
            selectedTrackId: nextRecTrack.id,
            title: nextRecTrack.title,
            artist: nextRecTrack.artist,
            queueType: 'recommendation',
            remainingCount: this.recommendationQueue.length,
            reason: 'Autoplay continuation from recommendations',
          });

          this.notifyListeners();

          audioEventAdapter.notifyTrackChangeStart();
          if (this.playTrackDelegate) {
            try {
              await this.playTrackDelegate(nextRecTrack, {
                transitionReason: reason === 'natural' ? 'natural_completion' : 'manual',
                context: this.playbackContext,
              });
            } catch (err) {
              this.handlePlaybackError(err);
            } finally {
              audioEventAdapter.notifyTrackChangeComplete();
            }
          }

          // Replenish recommendation queue in background if low
          if (this.recommendationQueue.length < 3) {
            this.generateSmartContinuation(nextRecTrack, ++this.generationToken).catch(() => {});
          }
          return;
        }
      }

      // 6. Autoplay Disabled or No Candidates Found: Clean Natural Stop
      playbackLogger.log('AUTOPLAY_STOP', {
        reason: this.autoplay ? 'No more recommendation candidates available' : 'Autoplay is disabled and queue ended',
        lastTrackId: fromTrack?.id,
      });

      if (this.pauseTrackDelegate) {
        this.pauseTrackDelegate();
      }
    } finally {
      this.releaseTransitionLock();
    }
  }

  /**
   * Previous track logic:
   * Returns to start if listened > 3s, otherwise moves backward in context or history
   */
  public async advancePrevTrack(currentTime = 0): Promise<void> {
    if (currentTime > 3 && this.currentTrack) {
      audioEventAdapter.notifySeekStart();
      if (this.playTrackDelegate) {
        await this.playTrackDelegate(this.currentTrack, {
          context: this.playbackContext || undefined,
          transitionReason: 'manual',
        });
      }
      audioEventAdapter.notifySeekEnd();
      return;
    }

    let prevIndex = this.contextIndex - 1;

    if (this.shuffle && this.shuffledIndices.length > 0 && this.shufflePointer > 0) {
      this.shufflePointer--;
      prevIndex = this.shuffledIndices[this.shufflePointer];
    }

    if (prevIndex >= 0 && prevIndex < this.contextQueue.length) {
      this.contextIndex = prevIndex;
      const prev = this.contextQueue[prevIndex];
      this.currentTrack = prev;
      this.notifyListeners();
      if (this.playTrackDelegate) {
        await this.playTrackDelegate(prev, {
          context: this.playbackContext || undefined,
        });
      }
    } else if (this.contextQueue.length > 0) {
      this.contextIndex = this.contextQueue.length - 1;
      const prev = this.contextQueue[this.contextIndex];
      this.currentTrack = prev;
      this.notifyListeners();
      if (this.playTrackDelegate) {
        await this.playTrackDelegate(prev, {
          context: this.playbackContext || undefined,
        });
      }
    }
  }

  // ─────────────────────────────────────────────────────────────
  // SMART RECOMMENDATION CONTINUATION & DEDUPLICATION
  // ─────────────────────────────────────────────────────────────

  /**
   * Generates smart, artist-first continuation tracks for standalone songs or queue boundaries.
   * Prioritizes eligible tracks from the current artist using real provider APIs.
   */
  public async generateSmartContinuation(seedTrack: Track, token: number): Promise<void> {
    const seedArtist = seedTrack.artist;
    if (!seedArtist) return;

    playbackLogger.log('RECOMMENDATION_GEN', {
      seedTrackId: seedTrack.id,
      seedArtist,
      source: 'catalog_search_and_library',
    });

    const candidates: Track[] = [];

    try {
      // 1. Fetch genuine tracks by the same artist from online catalog
      const primaryArtist = seedArtist.split(/[,&/]|feat\.|ft\./i)[0].trim();
      const onlineResults = await apiClient.searchOnline(primaryArtist, 20);
      candidates.push(...onlineResults);

      // 2. Also query by artist ID if available
      if (seedTrack.artistId) {
        const artistBundle = await apiClient.getOnlineArtist(seedTrack.artistId);
        if (artistBundle?.topTracks) {
          candidates.push(...artistBundle.topTracks);
        }
      }
    } catch (err) {
      console.warn('[QueueManager] Online catalog search failed for smart continuation:', err);
    }

    // 3. Fallback to similar tracks or discover mix if fewer than 3 candidates
    if (candidates.length < 3) {
      try {
        const similar = await apiClient.getSimilarTracks(seedTrack.id, 10);
        candidates.push(...similar);
      } catch (_) {}
    }

    if (candidates.length < 3) {
      try {
        const discover = await apiClient.getDiscoverMix();
        candidates.push(...discover);
      } catch (_) {}
    }

    // Check if token became stale while fetching
    if (this.generationToken !== token) {
      playbackLogger.log('TRANSITION_CANCELLED', {
        reason: 'Discarding stale recommendation generation response',
        seedArtist,
      }, 'debug');
      return;
    }

    // 4. Candidate Filtering & Deduplication
    const existingIds = new Set<string>([
      seedTrack.id,
      ...this.contextQueue.map((t) => t.id),
      ...this.userQueue.map((t) => t.id),
      ...this.recommendationQueue.map((t) => t.id),
    ]);

    const filterReasons: Record<string, number> = {
      alreadyInQueueOrPlaying: 0,
      invalidSource: 0,
      normalizedDuplicate: 0,
    };

    const uniqueKeys = new Set<string>();
    const filtered: Track[] = [];

    for (const c of candidates) {
      if (!c || !c.id) continue;

      if (existingIds.has(c.id)) {
        filterReasons.alreadyInQueueOrPlaying++;
        continue;
      }

      // Check stream availability
      const hasAudioUrl = !!c.audioUrl || !!c.streamUrl || !!c.fileBlob;
      if (!hasAudioUrl) {
        filterReasons.invalidSource++;
        continue;
      }

      const normKey = recommendationEngine.normalizeKey(c.title, c.artist);
      if (uniqueKeys.has(normKey)) {
        filterReasons.normalizedDuplicate++;
        continue;
      }

      uniqueKeys.add(normKey);
      filtered.push(c);
    }

    playbackLogger.log('CANDIDATE_FILTER', {
      rawCount: candidates.length,
      filteredCount: filtered.length,
      filterReasons,
    });

    // 5. Rank candidates with Preference Profile + Artist Priority
    const scored = filtered.map((c) => {
      const base = recommendationEngine.scoreCandidate(c, seedTrack);
      // Extra heavy weight for exact primary artist match (Requirement 3: Same Artist Priority)
      const isSameArtist =
        c.artist &&
        seedTrack.artist &&
        (c.artist.toLowerCase().includes(seedTrack.artist.toLowerCase()) ||
          seedTrack.artist.toLowerCase().includes(c.artist.toLowerCase()));

      const harmonicComp = harmonicIntelligenceService.evaluateCompatibility(
        harmonicIntelligenceService.getTrackHarmonicInfo(seedTrack),
        harmonicIntelligenceService.getTrackHarmonicInfo(c)
      );
      const harmonicBonus = Math.round((harmonicComp.score / 100) * 15);
      const finalScore = (isSameArtist ? base.score + 50 : base.score) + harmonicBonus;
      return { ...base, score: finalScore };
    });

    scored.sort((a, b) => b.score - a.score);

    const rankedTracks = scored.map((s) => s.track);

    // Append to recommendationQueue
    this.recommendationQueue = [...this.recommendationQueue, ...rankedTracks.slice(0, 15)];
    this.notifyListeners();

    // 6. Prefetch stream token for candidate #1
    if (this.recommendationQueue.length > 0) {
      this.prefetchCandidate(this.recommendationQueue[0]);
    }
  }

  // ─────────────────────────────────────────────────────────────
  // PREFETCHING & RESILIENCE
  // ─────────────────────────────────────────────────────────────

  /**
   * Monitor track progress to precompute next candidate before song finishes
   */
  private handleProgressCheck(currentTime: number, duration: number): void {
    if (!duration || duration <= 0) return;

    // Trigger prefetch when progress >= 75% or 25s remaining
    const percent = currentTime / duration;
    const remaining = duration - currentTime;

    if ((percent >= 0.75 || remaining <= 25) && !this.isPrefetching) {
      const nextCandidate = this.getNextUpcomingTrack();
      if (nextCandidate && !this.prefetchedTokens.has(nextCandidate.id)) {
        this.prefetchCandidate(nextCandidate);
      }
    }

    // Proactive radio replenishment when progress >= 70% and upcoming context < 3
    if (this.isRadioActive && percent >= 0.70) {
      const upcomingContext = this.contextQueue.length - this.contextIndex - 1;
      if (upcomingContext < 3 && !this.isReplenishingRadio && !this.radioExhausted) {
        import('./radio.service').then(({ radioService }) => {
          radioService.replenishCurrentSession().catch(() => {});
        }).catch(() => {});
      }
    }

    // Proactive Autoplay recommendation pre-generation when queue is near end
    if (this.autoplay && !this.isRadioActive && (percent >= 0.50 || remaining <= 45)) {
      const remainingContext = this.contextQueue.length - this.contextIndex - 1;
      if (remainingContext <= 0 && this.recommendationQueue.length < 3 && this.currentTrack) {
        this.generateSmartContinuation(this.currentTrack, this.generationToken).catch(() => {});
      }
    }
  }

  /**
   * Returns the immediate next upcoming track across all tiers.
   * Fully accounts for playOnce, repeat one, repeat all, and deterministic shuffle ordering.
   */
  public getNextUpcomingTrack(): Track | null {
    if (this.playOnce) return null;
    if (this.repeat === 'one' && this.currentTrack) return this.currentTrack;

    if (this.userQueue.length > 0) return this.userQueue[0];

    if (this.contextQueue.length > 0) {
      if (this.shuffle) {
        if (this.shuffledIndices.length === this.contextQueue.length) {
          const nextShufflePointer = this.shufflePointer + 1;
          if (nextShufflePointer < this.shuffledIndices.length) {
            return this.contextQueue[this.shuffledIndices[nextShufflePointer]];
          } else if (this.repeat === 'all') {
            return this.contextQueue[this.shuffledIndices[0]];
          }
        }
      } else {
        const nextIdx = this.contextIndex + 1;
        if (nextIdx < this.contextQueue.length) {
          return this.contextQueue[nextIdx];
        } else if (this.repeat === 'all') {
          return this.contextQueue[0];
        }
      }
    }

    if (this.recommendationQueue.length > 0) return this.recommendationQueue[0];
    return null;
  }

  /**
   * Advances internal queue pointers when native Media3 ExoPlayer has already
   * transitioned to the lookahead track. Does NOT call playTrackDelegate.
   */
  public advanceForNativeTransition(track: Track): void {
    const fromTrack = this.currentTrack;

    if (this.isRadioActive && fromTrack) {
      import('./radio.service').then(({ radioService }) => {
        radioService.markTrackPlayed(fromTrack.id);
      }).catch(() => {});
    }

    if (this.repeat === 'one' && fromTrack) {
      this.currentTrack = fromTrack;
      this.notifyListeners();
      return;
    }

    // 1. If upcoming was user queue
    if (this.userQueue.length > 0 && this.userQueue[0].id === track.id) {
      this.userQueue.shift();
      this.currentTrack = track;
      this.notifyListeners();
      return;
    }

    // 2. If upcoming was context queue
    if (this.contextQueue.length > 0) {
      if (this.shuffle && this.shuffledIndices.length === this.contextQueue.length) {
        this.shufflePointer++;
        if (this.shufflePointer < this.shuffledIndices.length) {
          this.contextIndex = this.shuffledIndices[this.shufflePointer];
        } else if (this.repeat === 'all') {
          this.generateShuffledOrder();
          this.contextIndex = this.shuffledIndices[0];
        }
      } else {
        const nextIdx = this.contextIndex + 1;
        if (nextIdx < this.contextQueue.length) {
          this.contextIndex = nextIdx;
        } else if (this.repeat === 'all') {
          this.contextIndex = 0;
        }
      }
      this.currentTrack = track;
      this.notifyListeners();

      // Radio replenishment check
      if (this.isRadioActive) {
        const remainingUpcoming = this.contextQueue.length - this.contextIndex - 1;
        if (remainingUpcoming < 3 && !this.isReplenishingRadio && !this.radioExhausted) {
          import('./radio.service').then(({ radioService }) => {
            radioService.replenishCurrentSession().catch(() => {});
          }).catch(() => {});
        }
      }
      return;
    }

    // 3. If upcoming was recommendation queue
    if (this.recommendationQueue.length > 0 && this.recommendationQueue[0].id === track.id) {
      this.recommendationQueue.shift();
      this.currentTrack = track;
      this.notifyListeners();
      return;
    }

    this.currentTrack = track;
    this.notifyListeners();
  }

  /**
   * Reconciles QueueManager state to match a track ID that ExoPlayer transitioned to natively
   * (e.g., while playing multiple tracks in the background or skipping via Bluetooth/Lock Screen).
   */
  public syncToTrackById(mediaId?: string, title?: string): Track | null {
    if (!mediaId && !title) return null;

    if (
      this.currentTrack &&
      ((mediaId && this.currentTrack.id === mediaId) ||
        (!mediaId && title && this.currentTrack.title === title))
    ) {
      return this.currentTrack;
    }

    const uIdx = this.userQueue.findIndex(
      (t) => (mediaId && t.id === mediaId) || (title && t.title === title)
    );
    if (uIdx !== -1) {
      const [found] = this.userQueue.splice(uIdx, 1);
      this.currentTrack = found;
      this.notifyListeners();
      return found;
    }

    const cIdx = this.contextQueue.findIndex(
      (t) => (mediaId && t.id === mediaId) || (title && t.title === title)
    );
    if (cIdx !== -1) {
      this.contextIndex = cIdx;
      const found = this.contextQueue[cIdx];
      this.currentTrack = found;
      if (this.shuffle && this.shuffledIndices.length === this.contextQueue.length) {
        const sPtr = this.shuffledIndices.indexOf(cIdx);
        if (sPtr !== -1) {
          this.shufflePointer = sPtr;
        }
      }
      this.notifyListeners();
      return found;
    }

    const rIdx = this.recommendationQueue.findIndex(
      (t) => (mediaId && t.id === mediaId) || (title && t.title === title)
    );
    if (rIdx !== -1) {
      const found = this.recommendationQueue[rIdx];
      this.recommendationQueue.splice(0, rIdx + 1);
      this.currentTrack = found;
      this.notifyListeners();
      return found;
    }

    return null;
  }

  private async prefetchCandidate(track: Track): Promise<void> {
    if (this.prefetchedTokens.has(track.id)) return;
    this.isPrefetching = true;

    try {
      const isOnline = !!(track.isOnline || track.id.startsWith('saavn_') || track.audioUrl?.includes('/online/'));
      if (!track.fileBlob && !track.audioUrl?.startsWith('blob:') && !isOnline) {
        const tokenRes = await apiClient.getStreamToken(track.id, 'HI_RES_LOSSLESS');
        if (tokenRes?.streamUrl) {
          this.prefetchedTokens.set(track.id, {
            streamUrl: tokenRes.streamUrl,
            expiresAt: tokenRes.expiresAt,
          });
        }
      }
    } catch (_) {
      // Non-blocking prefetch failure is acceptable
    } finally {
      this.isPrefetching = false;
    }
  }

  public getPrefetchedToken(trackId: string): string | undefined {
    const entry = this.prefetchedTokens.get(trackId);
    if (entry && entry.expiresAt > Date.now()) {
      return entry.streamUrl;
    }
    return undefined;
  }

  // ─────────────────────────────────────────────────────────────
  // ERROR RECOVERY & BOUNDED RETRIES
  // ─────────────────────────────────────────────────────────────

  private async handlePlaybackError(error: any): Promise<void> {
    const track = this.currentTrack;
    if (!track) return;

    playbackLogger.log('PLAYBACK_ERROR', {
      trackId: track.id,
      title: track.title,
      error: String(error?.message || error),
      retryAttempt: this.currentTrackRetryCount,
      maxRetries: this.MAX_RETRIES_PER_TRACK,
      consecutiveFailures: this.consecutiveFailureCount,
    }, 'warn');

    if (this.currentTrackRetryCount < this.MAX_RETRIES_PER_TRACK) {
      this.currentTrackRetryCount++;
      playbackLogger.log('BOUNDED_RETRY', {
        trackId: track.id,
        attempt: this.currentTrackRetryCount,
        maxRetries: this.MAX_RETRIES_PER_TRACK,
      });

      // Clear prefetched token in case it expired
      this.prefetchedTokens.delete(track.id);

      // Re-acquire signed stream token
      let freshUrl: string | undefined;
      try {
        const tokenRes = await apiClient.getStreamToken(track.id, 'HIGH');
        freshUrl = tokenRes?.streamUrl;
      } catch (_) {}

      if (this.playTrackDelegate) {
        try {
          await this.playTrackDelegate(track, {
            transitionReason: 'error_retry',
            context: this.playbackContext || undefined,
          });
        } catch (_) {}
      }
      return;
    }

    // Retries exhausted for this track, proceed to next eligible track
    this.consecutiveFailureCount++;

    if (this.consecutiveFailureCount >= this.MAX_CONSECUTIVE_SKIPS) {
      playbackLogger.log('PLAYBACK_ERROR', {
        trackId: track.id,
        reason: 'Max consecutive skips exceeded. Halting playback to prevent infinite loop.',
        consecutiveFailures: this.consecutiveFailureCount,
      }, 'error');

      this.consecutiveFailureCount = 0;
      this.currentTrackRetryCount = 0;
      if (this.pauseTrackDelegate) {
        this.pauseTrackDelegate();
      }
      return;
    }

    // Skip to next track asynchronously so any active transition lock is released
    this.currentTrackRetryCount = 0;
    setTimeout(() => {
      this.advanceNextTrack('natural').catch(console.error);
    }, 50);
  }

  private handleNaturalTrackCompletion(): void {
    if (this.currentTrack) {
      playbackLogger.log('TRACK_COMPLETED', {
        trackId: this.currentTrack.id,
        title: this.currentTrack.title,
        artist: this.currentTrack.artist,
        duration: this.currentTrack.duration,
      });
    }
    this.advanceNextTrack('natural').catch(console.error);
  }

  // ─────────────────────────────────────────────────────────────
  // TRANSITION MUTEX LOCK
  // ─────────────────────────────────────────────────────────────

  private acquireTransitionLock(): void {
    this.isTransitioning = true;
    if (this.transitionLockTimer) clearTimeout(this.transitionLockTimer);
    // Safety auto-unlock after 4 seconds
    this.transitionLockTimer = setTimeout(() => {
      this.isTransitioning = false;
    }, 4000);
  }

  private releaseTransitionLock(): void {
    if (this.transitionLockTimer) {
      clearTimeout(this.transitionLockTimer);
      this.transitionLockTimer = null;
    }
    this.isTransitioning = false;
  }

  // ─────────────────────────────────────────────────────────────
  // QUEUE MANIPULATION (User Additions, Reorder, Remove)
  // ─────────────────────────────────────────────────────────────

  public addToQueue(track: Track): void {
    this.userQueue.push(track);
    playbackLogger.log('QUEUE_USER_ADD', {
      trackId: track.id,
      title: track.title,
      userQueueCount: this.userQueue.length,
    });
    this.notifyListeners();
  }

  public playNext(track: Track): void {
    this.userQueue.unshift(track);
    playbackLogger.log('QUEUE_USER_PLAY_NEXT', {
      trackId: track.id,
      title: track.title,
      userQueueCount: this.userQueue.length,
    });
    this.notifyListeners();
  }

  public removeFromUserQueue(index: number): void {
    if (index >= 0 && index < this.userQueue.length) {
      this.userQueue.splice(index, 1);
      this.notifyListeners();
    }
  }

  public reorderContextQueue(fromRelativeIdx: number, toRelativeIdx: number): void {
    const actualFrom = this.contextIndex + 1 + fromRelativeIdx;
    const actualTo = this.contextIndex + 1 + toRelativeIdx;
    if (
      actualFrom > this.contextIndex &&
      actualFrom < this.contextQueue.length &&
      actualTo > this.contextIndex &&
      actualTo < this.contextQueue.length
    ) {
      const [removed] = this.contextQueue.splice(actualFrom, 1);
      this.contextQueue.splice(actualTo, 0, removed);
      if (this.shuffle) {
        this.generateShuffledOrder();
      }
      this.notifyListeners();
    }
  }

  public removeUpcomingContextTrack(relativeIdx: number): void {
    const actualIdx = this.contextIndex + 1 + relativeIdx;
    this.removeFromContextQueue(actualIdx);
  }

  public reorderUserQueue(startIndex: number, endIndex: number): void {
    if (
      startIndex >= 0 &&
      startIndex < this.userQueue.length &&
      endIndex >= 0 &&
      endIndex < this.userQueue.length
    ) {
      const [removed] = this.userQueue.splice(startIndex, 1);
      this.userQueue.splice(endIndex, 0, removed);
      this.notifyListeners();
    }
  }

  public clearUserQueue(): void {
    this.userQueue = [];
    playbackLogger.log('QUEUE_CLEARED', { type: 'userQueue' });
    this.notifyListeners();
  }

  public clearAllQueues(): void {
    this.userQueue = [];
    this.recommendationQueue = [];
    this.isRadioActive = false;
    this.radioSeed = null;
    this.radioSessionId = null;
    this.isReplenishingRadio = false;
    this.radioExhausted = false;
    if (this.currentTrack) {
      this.contextQueue = [this.currentTrack];
      this.contextIndex = 0;
    } else {
      this.contextQueue = [];
      this.contextIndex = 0;
    }
    playbackLogger.log('QUEUE_CLEARED', { type: 'all' });
    this.notifyListeners();
  }

  // ─────────────────────────────────────────────────────────────
  // SETTINGS & MODES
  // ─────────────────────────────────────────────────────────────


  public removeFromContextQueue(index: number): void {
    if (index >= 0 && index < this.contextQueue.length) {
      this.contextQueue.splice(index, 1);
      if (index < this.contextIndex) {
        this.contextIndex = Math.max(0, this.contextIndex - 1);
      }
      if (this.shuffle) {
        this.generateShuffledOrder();
      }
      this.notifyListeners();
    }
  }

  public setPlayOnce(enabled: boolean): void {
    this.playOnce = enabled;
    if (enabled && this.repeat !== 'off') {
      this.repeat = 'off';
    }
    this.notifyListeners();
  }

  public getPlayOnce(): boolean {
    return this.playOnce;
  }

  public setAutoplay(enabled: boolean): void {
    this.autoplay = enabled;
    try {
      useSettingsStore.getState().updateGeneral({ autoplay: enabled } as any);
    } catch {}
    this.notifyListeners();
  }

  public getAutoplay(): boolean {
    return this.autoplay;
  }

  public setRepeat(mode: RepeatMode): void {
    this.repeat = mode;
    if (mode !== 'off' && this.playOnce) {
      this.playOnce = false;
    }
    this.notifyListeners();
  }

  public getRepeat(): RepeatMode {
    return this.repeat;
  }

  public setShuffle(enabled: boolean): void {
    this.shuffle = enabled;
    if (enabled) {
      this.generateShuffledOrder();
    }
    this.notifyListeners();
  }

  public getShuffle(): boolean {
    return this.shuffle;
  }

  public setPlaybackContext(context: PlaybackContext | null): void {
    this.playbackContext = context;
    this.notifyListeners();
  }

  public getPlaybackContext(): PlaybackContext | null {
    return this.playbackContext;
  }

  /**
   * Expands the active context queue when deferred album/playlist metadata finishes loading
   * after playback already started from a partial/optimistic subset.
   */
  public updateContextTracksIfActive(contextId: string, fullTracks: Track[]): void {
    if (!contextId || !Array.isArray(fullTracks) || fullTracks.length <= 1) return;
    if (!this.playbackContext || this.playbackContext.id !== contextId || !this.currentTrack) return;
    if (this.contextQueue.length >= fullTracks.length) return;

    const matchIdx = fullTracks.findIndex(
      (t) => t.id === this.currentTrack!.id || trackIntelligenceService.areTracksEquivalent(t, this.currentTrack!)
    );
    if (matchIdx === -1) return;

    this.contextQueue = [...fullTracks];
    this.contextIndex = matchIdx;
    this.playbackContext = { ...this.playbackContext, tracks: fullTracks };
    if (this.shuffle) {
      this.generateShuffledOrder();
    }
    this.notifyListeners();
  }

  // ─────────────────────────────────────────────────────────────
  // INFINITE SONG RADIO QUEUE MANAGEMENT
  // ─────────────────────────────────────────────────────────────

  public async startRadio(
    seed: RadioSeed,
    startingTrack: Track,
    initialBatch: Track[],
    context: PlaybackContext,
    sessionId: string
  ): Promise<void> {
    this.isRadioActive = true;
    this.radioSeed = seed;
    this.radioSessionId = sessionId;
    this.radioExhausted = false;
    this.isReplenishingRadio = false;

    // In Radio mode, the context queue is the radio track stream
    this.contextQueue = [startingTrack, ...initialBatch];
    this.contextIndex = 0;
    this.currentTrack = startingTrack;
    this.playbackContext = context;
    this.recommendationQueue = [];

    // Reset shuffle in radio mode so recommendations play in ranked order
    this.shuffle = false;
    this.shuffledIndices = [];
    this.shufflePointer = 0;

    playbackLogger.log('RADIO_START', {
      sessionId,
      seedType: seed.type,
      seedId: seed.id,
      seedTitle: seed.title,
      seedArtist: seed.artist,
      initialBatchCount: initialBatch.length,
      userQueueCount: this.userQueue.length,
    });

    this.notifyListeners();

    if (this.playTrackDelegate) {
      await this.playTrackDelegate(startingTrack, {
        context,
        transitionReason: 'manual',
      });
    }
  }

  public replenishRadioQueue(newTracks: Track[], sessionId: string): void {
    if (!this.isRadioActive || this.radioSessionId !== sessionId) {
      return; // Discard stale session response
    }

    const existingIds = new Set(this.contextQueue.map((t) => t.id));
    const deduped = newTracks.filter((t) => !existingIds.has(t.id));

    if (deduped.length > 0) {
      this.contextQueue = [...this.contextQueue, ...deduped];
      this.isReplenishingRadio = false;

      playbackLogger.log('RADIO_REPLENISHED', {
        sessionId,
        addedCount: deduped.length,
        totalQueueCount: this.contextQueue.length,
      });

      this.notifyListeners();
    }
  }

  public setRadioReplenishing(isReplenishing: boolean): void {
    this.isReplenishingRadio = isReplenishing;
    this.notifyListeners();
  }

  public setRadioExhausted(isExhausted: boolean): void {
    this.radioExhausted = isExhausted;
    this.notifyListeners();
  }

  public stopRadio(): void {
    if (!this.isRadioActive) return;

    this.isRadioActive = false;
    this.radioSeed = null;
    this.radioSessionId = null;
    this.isReplenishingRadio = false;
    this.radioExhausted = false;

    if (this.playbackContext?.type === 'radio') {
      this.playbackContext = {
        type: 'single',
        id: this.currentTrack?.id || 'track',
        name: this.currentTrack?.title || 'Track',
        tracks: this.currentTrack ? [this.currentTrack] : [],
      };
    }

    playbackLogger.log('RADIO_STOP', {
      reason: 'User explicitly stopped radio session',
      currentTrackId: this.currentTrack?.id,
    });

    this.notifyListeners();
  }

  public isRadioActiveMode(): boolean {
    return this.isRadioActive;
  }

  public getRadioSeed(): RadioSeed | null {
    return this.radioSeed;
  }

  /**
   * Generates a consolidated snapshot of the effective queue for UI components
   */
  public getSnapshot(): QueueSnapshot {
    // Effective queue combines:
    // [Tracks before current in context, currentTrack, ...userQueue, tracks after current in context, ...recommendationQueue]
    const beforeCurrent = this.contextQueue.slice(0, this.contextIndex);
    const afterCurrent = this.contextQueue.slice(this.contextIndex + 1);

    const effectiveQueue: Track[] = [];
    effectiveQueue.push(...beforeCurrent);
    if (this.currentTrack) {
      effectiveQueue.push(this.currentTrack);
    }
    effectiveQueue.push(...this.userQueue);
    effectiveQueue.push(...afterCurrent);
    effectiveQueue.push(...this.recommendationQueue);

    const effectiveIndex = this.currentTrack
      ? effectiveQueue.findIndex((t) => t.id === this.currentTrack!.id)
      : 0;

    return {
      currentTrack: this.currentTrack,
      playbackContext: this.playbackContext,
      contextQueue: [...this.contextQueue],
      contextIndex: this.contextIndex,
      userQueue: [...this.userQueue],
      recommendationQueue: [...this.recommendationQueue],
      effectiveQueue,
      effectiveIndex: effectiveIndex !== -1 ? effectiveIndex : 0,
      autoplay: this.autoplay,
      repeat: this.repeat,
      shuffle: this.shuffle,
      playOnce: this.playOnce,
      isTransitioning: this.isTransitioning,
      isRadioActive: this.isRadioActive,
      radioSeed: this.radioSeed ? { ...this.radioSeed } : null,
      isReplenishingRadio: this.isReplenishingRadio,
      radioExhausted: this.radioExhausted,
    };
  }
}

export const queueManager = QueueManagerService.getInstance();
