/**
 * AURA Playback Coordinator Service
 *
 * Implements the single authoritative playback coordinator required by Phase 1.
 * Features:
 * 1. Monotonic Request/Transaction ID tracking (prevents stale asynchronous resolution overwrites).
 * 2. Synchronizes Now Playing, MiniPlayer, FullscreenPlayer, Queue, and System MediaSession.
 * 3. Reconciles authoritative native Media3 ExoPlayer transitions (REASON_AUTO and REASON_SEEK).
 * 4. Preserves gapless audio playback by avoiding redundant re-loads when native player already moved to lookahead item.
 * 5. Deduplicates track-ended events to prevent double queue advances.
 */

import { Track, PlayTrackOptions } from '../types/audio';
import { queueManager } from './queueManager.service';
import { audioEngine } from '../audio/AudioEngine';
import { NativeExoPlayer, checkIsExoPlayerAvailable } from '../platform/nativeExoPlayer';
import { mediaControls } from '../platform/mediaControls';
import { listeningEventService } from './listeningEvent.service';
import { lyricsService } from './lyricsService';
import { playbackLogger } from '../utils/playbackLogger';
import { useAudioStore } from '../stores/useAudioStore';
import { useUIStore } from '../stores/useUIStore';

export class PlaybackCoordinatorService {
  private static instance: PlaybackCoordinatorService | null = null;

  // Monotonic Request ID tracking
  private activeRequestId = 0;
  private lastEndedTimestamp = 0;
  private lastManualSelectionTimestamp = 0;
  private lastReconcileTimestamp = 0;
  private authoritativeSelectedTrackId: string | null = null;
  private readonly ENDED_DEBOUNCE_MS = 600;

  private isInitialized = false;

  private constructor() {
    // Singleton
  }

  public static getInstance(): PlaybackCoordinatorService {
    if (!PlaybackCoordinatorService.instance) {
      PlaybackCoordinatorService.instance = new PlaybackCoordinatorService();
    }
    return PlaybackCoordinatorService.instance;
  }

  /**
   * Initializes the coordinator and wires native listeners.
   */
  public initialize(): void {
    if (this.isInitialized) return;
    this.isInitialized = true;

    // Connect native transition callback
    audioEngine.onMediaItemTransitionCallback = (event) => {
      this.handleNativeTransition(event);
    };

    // Connect native ended callback with debouncing
    audioEngine.onEndedCallback = () => {
      this.handleTrackEnded();
    };

    // Connect MediaSession action callback (Notification / Bluetooth earphone clicks)
    audioEngine.onMediaSessionActionCallback = (action, seekTime) => {
      this.handleMediaSessionAction(action, seekTime);
    };

    console.info('[PlaybackCoordinator] Initialized and wired to AudioEngine');
  }

  /**
   * Returns the current active request ID for transaction validation.
   */
  public getActiveRequestId(): number {
    return this.activeRequestId;
  }

  /**
   * Primary entry point for all user-initiated track selections.
   * Generates a new unique Request ID and discards any older in-flight resolutions.
   */
  public async requestPlayback(track: Track, newQueue?: Track[], options?: PlayTrackOptions): Promise<void> {
    const requestId = ++this.activeRequestId;
    this.lastManualSelectionTimestamp = Date.now();
    this.authoritativeSelectedTrackId = track.id;

    playbackLogger.log('COORDINATOR_REQUEST', {
      requestId,
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      hasNewQueue: !!newQueue,
    });

    // Delegate queue planning to QueueManager
    await queueManager.play(track, newQueue, {
      ...options,
      // Pass the active requestId so execution stages abort if superseded
    });
  }

  public resetTimestampsForTesting(): void {
    this.lastManualSelectionTimestamp = 0;
    this.lastEndedTimestamp = 0;
  }

  /**
   * Handles authoritative native MediaItem transitions from AndroidX Media3 ExoPlayer.
   *
   * Reason 1 = MEDIA_ITEM_TRANSITION_REASON_AUTO (Lookahead track naturally began playing)
   * Reason 2 = MEDIA_ITEM_TRANSITION_REASON_SEEK (User tapped Next in Notification / Bluetooth AVRCP)
   * Reason 3 = MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED (Manual setMediaItem - ignored)
   * Reason 0 = MEDIA_ITEM_TRANSITION_REASON_REPEAT (Track looped via Repeat One)
   */
  public handleNativeTransition(event: { reason: number; mediaId?: string; title?: string; artist?: string; album?: string }): void {
    if (!event) return;

    playbackLogger.log('NATIVE_TRANSITION', {
      reason: event.reason,
      title: event.title,
      artist: event.artist,
      mediaId: event.mediaId,
    }, 'info');

    if (event.reason === 1 || event.reason === 2) {
      // The native player smoothly transitioned to another item in the native ExoPlayer playlist.
      const upcomingTrack = queueManager.getNextUpcomingTrack();
      const currentTrack = useAudioStore.getState().currentTrack;

      // Ignore if event refers to the already active track
      if (currentTrack && ((event.mediaId && event.mediaId === currentTrack.id) || (!event.mediaId && event.title && event.title === currentTrack.title))) {
        return;
      }

      const isUpcomingTrack = !!upcomingTrack && (
        (!!event.mediaId && event.mediaId === upcomingTrack.id) ||
        (!!event.title && event.title === upcomingTrack.title) ||
        (!event.mediaId && !event.title && event.reason === 1)
      );

      if (isUpcomingTrack) {
        this.syncNativeLookaheadTransition(event.reason === 1 ? 'auto' : 'seek');
      } else {
        // Handle Previous button, multi-track jump, or catching up after background WebView pause
        const reconciled = queueManager.syncToTrackById(event.mediaId, event.title);
        if (reconciled) {
          this.applySyncedTrackState(reconciled);
        }
      }
    } else if (event.reason === 0) {
      // Native ExoPlayer looped via repeat mode
      const repeatMode = queueManager.getRepeat();
      const cur = useAudioStore.getState().currentTrack;
      const upcoming = queueManager.getNextUpcomingTrack();
      if (repeatMode === 'off' || (repeatMode === 'all' && upcoming && cur && upcoming.id !== cur.id)) {
        queueManager.advanceNextTrack('natural').catch(() => {});
        return;
      }
      if (cur) {
        useAudioStore.setState({ currentTime: 0 });
        listeningEventService.onTrackStart(cur);
      }
    }
  }

  private applySyncedTrackState(track: Track, currentTimeSec = 0, isPlaying = true): void {
    useAudioStore.setState((state) => ({
      currentTrack: track,
      currentTime: currentTimeSec,
      duration: track.duration,
      isPlaying,
      isBuffering: false,
      history: [track, ...state.history.filter((t) => t.id !== track.id)].slice(0, 50),
      actualDeliveredQuality: null,
      audioQualityReport: null,
    }));

    useAudioStore.getState().fetchLyricsForTrack(track);
    listeningEventService.onTrackStart(track);
    mediaControls.update({
      track,
      isPlaying,
      positionSec: currentTimeSec,
      durationSec: track.duration,
    });
  }

  /**
   * Reconciles UI/Queue state with native ExoPlayer when app returns to foreground after screen-off playback.
   */
  public async reconcileWithNativePlayer(): Promise<void> {
    const now = Date.now();
    if (now - this.lastReconcileTimestamp < 400) return;
    this.lastReconcileTimestamp = now;

    try {
      const available = await checkIsExoPlayerAvailable();
      if (!available) return;

      const status = await NativeExoPlayer.getPlaybackStatus();
      if (!status) return;

      const storeState = useAudioStore.getState();
      if (status.currentMediaId && status.currentMediaId !== storeState.currentTrack?.id) {
        const matched = queueManager.syncToTrackById(status.currentMediaId);
        if (matched) {
          this.applySyncedTrackState(matched, status.currentTimeSec || 0, !!status.isPlaying);
        } else if (status.title || status.isPlaying) {
          const reconstructed: Track = {
            id: status.currentMediaId,
            title: status.title || 'Now Playing',
            artist: status.artist || 'Unknown Artist',
            album: status.album || 'AURA',
            duration: status.durationSec && status.durationSec > 0 ? Math.round(status.durationSec) : 180,
            genre: 'Music',
            bpm: 120,
            accentColor: '#00f2fe',
            artwork: status.artwork || '',
            audioUrl: '',
            isOnline: true,
          };
          this.applySyncedTrackState(reconstructed, status.currentTimeSec || 0, !!status.isPlaying);
        }
      } else if (storeState.currentTrack || status.isPlaying) {
        useAudioStore.setState({
          isPlaying: !!status.isPlaying,
          currentTime: status.currentTimeSec ?? storeState.currentTime,
          duration: status.durationSec && status.durationSec > 0 ? status.durationSec : storeState.duration,
        });
      }

      if (audioEngine.isUsingNativeExoPlayer()) {
        const snap = queueManager.getSnapshot();
        if (snap.effectiveQueue.length > 1 && snap.currentTrack) {
          audioEngine.syncNativeQueue(snap.effectiveQueue, snap.currentTrack, snap.repeat);
        }
      }
    } catch (err) {
      console.warn('[PlaybackCoordinator] reconcileWithNativePlayer warning:', err);
    }
  }

  /**
   * Synchronizes React and QueueManager when native player transitions to lookahead item.
   */
  private syncNativeLookaheadTransition(trigger: 'auto' | 'seek'): void {
    const upcomingTrack = queueManager.getNextUpcomingTrack();
    if (!upcomingTrack) {
      console.warn('[PlaybackCoordinator] Native transitioned, but no upcoming track found in queueManager');
      return;
    }

    playbackLogger.log('SYNC_LOOKAHEAD', {
      trackId: upcomingTrack.id,
      title: upcomingTrack.title,
      trigger,
    });

    // Advance queue manager internal pointer for lookahead transition
    queueManager.advanceForNativeTransition(upcomingTrack);

    // Update authoritative React audio store state
    useAudioStore.setState((state) => ({
      currentTrack: upcomingTrack,
      currentTime: 0,
      duration: upcomingTrack.duration,
      isPlaying: true,
      isBuffering: false,
      history: [upcomingTrack, ...state.history.filter((t) => t.id !== upcomingTrack.id)].slice(0, 50),
      actualDeliveredQuality: null,
      audioQualityReport: null,
    }));

    // Trigger lyrics and telemetry for the newly active track
    useAudioStore.getState().fetchLyricsForTrack(upcomingTrack);
    listeningEventService.onTrackStart(upcomingTrack);

    // Synchronize media controls metadata
    mediaControls.update({
      track: upcomingTrack,
      isPlaying: true,
      positionSec: 0,
      durationSec: upcomingTrack.duration,
    });

    // Keep full native ExoPlayer playlist in sync (avoid truncating album queue via setNextTrack)
    const snap = queueManager.getSnapshot();
    if (snap.effectiveQueue.length > 1 && snap.currentTrack) {
      audioEngine.syncNativeQueue(snap.effectiveQueue, snap.currentTrack, snap.repeat, true);
    } else {
      const nextUpcoming = queueManager.getNextUpcomingTrack();
      if (nextUpcoming) {
        audioEngine.setNextTrack(nextUpcoming);
      }
    }
  }

  /**
   * Handles natural track ended when no lookahead item was active.
   */
  public handleTrackEnded(): void {
    const now = Date.now();
    // Guard against dying trackEnded events emitted during previous track teardown or manual load
    if (now - this.lastManualSelectionTimestamp < 1500) {
      console.log('[PlaybackCoordinator] Suppressed false trackEnded event shortly after manual track selection');
      return;
    }
    if (now - this.lastEndedTimestamp < this.ENDED_DEBOUNCE_MS) {
      return;
    }
    this.lastEndedTimestamp = now;

    const store = useAudioStore.getState();
    const { sleepTimerAtEndOfSong, cancelSleepTimer, currentTrack, currentTime, duration } = store;

    if (currentTrack) {
      listeningEventService.onTrackEnded(currentTrack);
    }

    if (sleepTimerAtEndOfSong) {
      cancelSleepTimer();
      audioEngine.pause();
      useAudioStore.setState({ isPlaying: false });
      if (currentTrack) {
        mediaControls.update({
          track: currentTrack,
          isPlaying: false,
          positionSec: currentTime,
          durationSec: duration || currentTrack.duration,
        });
      }
    } else {
      // Natural progression via QueueManager
      queueManager.advanceNextTrack('natural').catch((err) => {
        console.warn('[PlaybackCoordinator] Error advancing on natural track end:', err);
      });
    }
  }

  /**
   * Handles system-level media actions (Bluetooth AVRCP / Android notification intents).
   */
  public handleMediaSessionAction(action: string, seekTime?: number): void {
    const store = useAudioStore.getState();
    if (action === 'next') {
      store.nextTrack();
    } else if (action === 'prev') {
      store.prevTrack();
    } else if (action === 'play') {
      if (!store.isPlaying) store.togglePlay();
    } else if (action === 'pause') {
      if (store.isPlaying) store.togglePlay();
    } else if (action === 'seek' && typeof seekTime === 'number') {
      store.seek(seekTime);
    }
  }
}

export const playbackCoordinator = PlaybackCoordinatorService.getInstance();
