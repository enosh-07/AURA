/**
 * AURA Audio Event Adapter
 *
 * Provides a resilient, debounced event bridge between the AudioEngine
 * (both native HTML5 Audio and WebAssembly PCM decoder) and the QueueManager.
 *
 * Key Capabilities:
 * - Distinguishes natural completion from manual pause, user scrubbing/seeking, track replacement, and decoder errors.
 * - Suppresses duplicate completion events within a debounce time window.
 * - Prevents race conditions during transitions via transition state locks.
 * - Cleanly manages event listeners without duplicate registrations or memory leaks.
 */

import { audioEngine, AudioEngine } from './AudioEngine';
import { playbackLogger } from '../utils/playbackLogger';

export interface AudioTransitionListener {
  onTrackEnded: (natural: boolean) => void;
  onPlaybackError: (error: any) => void;
  onProgress?: (currentTime: number, duration: number) => void;
}

export class AudioEventAdapter {
  private static instance: AudioEventAdapter | null = null;
  private engine: AudioEngine;
  private listeners: Set<AudioTransitionListener> = new Set();

  private isBound = false;
  private isTransitionLocked = false;
  private lastEndedTimestamp = 0;
  private readonly DEBOUNCE_WINDOW_MS = 600;

  // Track position context to distinguish natural end vs manual interruptions
  private lastKnownPosition = 0;
  private lastKnownDuration = 0;
  private isUserSeeking = false;
  private isExplicitTrackChange = false;

  private boundEndedHandler: () => void;
  private boundErrorHandler: (e: any) => void;
  private boundTimeUpdateHandler: () => void;

  private constructor(engine: AudioEngine = audioEngine) {
    this.engine = engine;

    this.boundEndedHandler = () => this.handleNativeEnded();
    this.boundErrorHandler = (e: any) => this.handleNativeError(e);
    this.boundTimeUpdateHandler = () => this.handleNativeTimeUpdate();

    this.bindEvents();
  }

  public static getInstance(engine: AudioEngine = audioEngine): AudioEventAdapter {
    if (!AudioEventAdapter.instance) {
      AudioEventAdapter.instance = new AudioEventAdapter(engine);
    }
    return AudioEventAdapter.instance;
  }

  /**
   * Binds audio element listeners safely (idempotent)
   */
  public bindEvents(): void {
    if (this.isBound || !this.engine.audio) return;

    this.engine.audio.addEventListener('ended', this.boundEndedHandler);
    this.engine.audio.addEventListener('error', this.boundErrorHandler);
    this.engine.audio.addEventListener('timeupdate', this.boundTimeUpdateHandler);

    this.isBound = true;
  }

  /**
   * Unbinds all listeners cleanly
   */
  public unbindEvents(): void {
    if (!this.isBound || !this.engine.audio) return;

    this.engine.audio.removeEventListener('ended', this.boundEndedHandler);
    this.engine.audio.removeEventListener('error', this.boundErrorHandler);
    this.engine.audio.removeEventListener('timeupdate', this.boundTimeUpdateHandler);

    this.isBound = false;
  }

  public addListener(listener: AudioTransitionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Mark that an intentional track change has started, preventing false 'ended' triggers
   */
  public notifyTrackChangeStart(): void {
    this.isExplicitTrackChange = true;
    this.isTransitionLocked = true;
  }

  public notifyTrackChangeComplete(): void {
    this.isExplicitTrackChange = false;
    this.isTransitionLocked = false;
  }

  public notifySeekStart(): void {
    this.isUserSeeking = true;
  }

  public notifySeekEnd(): void {
    this.isUserSeeking = false;
  }

  public notifyProgress(cur: number, dur: number): void {
    if (cur > 0) this.lastKnownPosition = cur;
    if (dur > 0 && !Number.isNaN(dur)) this.lastKnownDuration = dur;

    this.listeners.forEach((listener) => {
      if (listener.onProgress) {
        try {
          listener.onProgress(cur, dur);
        } catch (_) {}
      }
    });
  }

  public notifyEnded(): void {
    this.handleNativeEnded();
  }

  public notifyError(e: any): void {
    this.handleNativeError(e);
  }

  /**
   * Validates whether an ended event represents authentic natural completion
   */
  public isNaturalCompletion(): boolean {
    if (this.isExplicitTrackChange) return false;
    if (this.isUserSeeking) return false;

    // Native ExoPlayer: STATE_ENDED is an authentic natural completion from the native engine
    if (this.engine.isUsingNativeExoPlayer()) {
      return true;
    }

    const audio = this.engine.audio;
    const cur = (audio && !Number.isNaN(audio.currentTime) && audio.currentTime > 0)
      ? audio.currentTime
      : this.lastKnownPosition;
    const dur = (audio && !Number.isNaN(audio.duration) && audio.duration > 0)
      ? audio.duration
      : this.lastKnownDuration;

    // If duration is unknown or zero, check audio.ended property
    if (!dur || Number.isNaN(dur) || dur <= 0) {
      return !!audio?.ended;
    }

    // Natural end should be within 2.5s of the track duration
    const isNearEnd = Math.abs(dur - cur) <= 2.5 || cur >= dur - 0.5;
    return isNearEnd || !!audio?.ended;
  }

  private handleNativeEnded(): void {
    const now = Date.now();

    // 1. Debounce rapid duplicate ended events
    if (now - this.lastEndedTimestamp < this.DEBOUNCE_WINDOW_MS) {
      playbackLogger.log('TRANSITION_CANCELLED', {
        reason: 'Debounced duplicate ended event',
        latencyMs: now - this.lastEndedTimestamp,
      }, 'debug');
      return;
    }

    // 2. Prevent re-entrancy if already transitioning
    if (this.isTransitionLocked) {
      playbackLogger.log('TRANSITION_CANCELLED', {
        reason: 'Transition lock active during ended event',
      }, 'debug');
      return;
    }

    // 3. Verify natural completion vs manual cut
    const natural = this.isNaturalCompletion();
    if (!natural) {
      playbackLogger.log('TRANSITION_CANCELLED', {
        reason: 'Non-natural ended event (scrub, track swap, or paused before end)',
        position: this.lastKnownPosition,
        duration: this.lastKnownDuration,
      }, 'debug');
      return;
    }

    this.lastEndedTimestamp = now;
    this.isTransitionLocked = true;

    // Notify listeners
    this.listeners.forEach((listener) => {
      try {
        listener.onTrackEnded(true);
      } catch (err) {
        console.error('[AudioEventAdapter] Error in listener onTrackEnded:', err);
      }
    });

    // Auto-release lock after window if not unlocked explicitly
    setTimeout(() => {
      this.isTransitionLocked = false;
    }, 1200);
  }

  private handleNativeError(e: any): void {
    if (this.isExplicitTrackChange) return;

    this.listeners.forEach((listener) => {
      try {
        listener.onPlaybackError(e);
      } catch (err) {
        console.error('[AudioEventAdapter] Error in listener onPlaybackError:', err);
      }
    });
  }

  private handleNativeTimeUpdate(): void {
    const audio = this.engine.audio;
    if (!audio) return;

    const cur = audio.currentTime;
    const dur = audio.duration;

    if (cur > 0) this.lastKnownPosition = cur;
    if (dur > 0 && !Number.isNaN(dur)) this.lastKnownDuration = dur;

    this.listeners.forEach((listener) => {
      if (listener.onProgress) {
        try {
          listener.onProgress(cur, dur);
        } catch (_) {}
      }
    });
  }
}

export const audioEventAdapter = AudioEventAdapter.getInstance();
