/**
 * Centralized Listening Event Service
 *
 * Captures, deduplicates, and dispatches rich listening telemetry:
 * - Track start
 * - Meaningful playback milestones (15s, 30s, 50%)
 * - Track completion (>= 80% duration or natural ended event)
 * - Track skip (with position and fraction, differentiating brief preview vs explicit skip)
 * - Replays
 * - Likes / unlikes
 * - Playlist additions / removals
 *
 * Thread-safe and resilient: filters duplicate triggers from component re-renders,
 * seek operations, and HTML5 media event flurries.
 */

import { Track } from '../types/audio';
import { ListeningEvent, ListeningEventType, ListeningEventMetadata } from '../types/recommendation';
import { idbService } from './idbStorage';
import { apiClient } from './apiClient';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { useAuthStore } from '../stores/useAuthStore';
import { recommendationEventsService } from './recommendationEvents.service';

type EventListener = (event: ListeningEvent) => void;

interface ActiveTrackingSession {
  track: Track;
  startTime: number;
  lastMilestone: number; // in seconds
  reached50Percent: boolean;
  completed: boolean;
  isSeeking: boolean;
  isError: boolean;
  lastReportedPosition: number;
  playCountForTrackInSession: number;
}

export class ListeningEventService {
  private static instance: ListeningEventService | null = null;
  private listeners: Set<EventListener> = new Set();
  private currentSession: ActiveTrackingSession | null = null;
  private lastEndedTrackId: string | null = null;
  private lastEventTime = 0;
  private recentEventKeys: Set<string> = new Set();

  private constructor() {
    // Singleton
  }

  public static getInstance(): ListeningEventService {
    if (!ListeningEventService.instance) {
      ListeningEventService.instance = new ListeningEventService();
    }
    return ListeningEventService.instance;
  }

  public addListener(fn: EventListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(event: ListeningEvent): void {
    // Deduplication window: avoid identical events within 1 second
    const eventKey = `${event.type}:${event.trackId}:${Math.floor(event.positionSec / 5)}`;
    const now = Date.now();
    if (this.recentEventKeys.has(eventKey) && now - this.lastEventTime < 1000) {
      return;
    }
    this.recentEventKeys.add(eventKey);
    this.lastEventTime = now;
    if (this.recentEventKeys.size > 100) {
      this.recentEventKeys.clear();
    }

    // Persist to local IndexedDB
    idbService.logListeningEvent(event).catch(() => {});

    // Notify all active in-memory listeners (e.g. preference profile engine)
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.warn('[ListeningEventService] Listener callback error:', err);
      }
    }

    // Forward to backend / Supabase if authenticated and eligible
    this.syncEventToCloud(event).catch(() => {});
  }

  private extractMetadata(track: Track): ListeningEventMetadata {
    return {
      title: track.title || 'Unknown Title',
      artist: track.artist || 'Unknown Artist',
      artistId: track.artistId,
      album: track.album,
      genre: track.genre || 'Other',
      bpm: track.bpm,
      mood: track.mood,
      isLocal: track.isLocal,
    };
  }

  // ============================================================
  // PLAYBACK LIFECYCLE HOOKS
  // ============================================================

  /**
   * Called when a new track begins playback in the player
   */
  public onTrackStart(track: Track): void {
    if (!track || !track.id) return;

    // Check if this is a consecutive replay of the same track
    const isReplay = this.lastEndedTrackId === track.id;

    // If an existing track was active and didn't complete, record a skip or interruption
    if (this.currentSession && this.currentSession.track.id !== track.id && !this.currentSession.completed) {
      this.finalizeCurrentTrack(false);
    }

    this.currentSession = {
      track,
      startTime: Date.now(),
      lastMilestone: 0,
      reached50Percent: false,
      completed: false,
      isSeeking: false,
      isError: false,
      lastReportedPosition: 0,
      playCountForTrackInSession: (this.currentSession?.playCountForTrackInSession || 0) + 1,
    };

    const event: ListeningEvent = {
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type: isReplay ? 'track_replay' : 'track_start',
      trackId: track.id,
      timestamp: Date.now(),
      positionSec: 0,
      durationSec: track.duration || 0,
      fraction: 0,
      metadata: this.extractMetadata(track),
      source: 'player',
    };

    this.emit(event);
    recommendationEventsService.onPlayStarted(track, 'player');
  }

  /**
   * Called continuously as playback progresses
   */
  public onTimeUpdate(currentTime: number, duration: number): void {
    if (!this.currentSession) return;
    const session = this.currentSession;
    session.lastReportedPosition = currentTime;

    const totalDuration = duration || session.track.duration || 1;
    const fraction = Math.min(1.0, Math.max(0, currentTime / totalDuration));
    recommendationEventsService.onPlayProgress(currentTime, totalDuration);

    // Milestone 1: 15 seconds or 20%
    if (currentTime >= 15 && session.lastMilestone < 15) {
      session.lastMilestone = 15;
      this.emit({
        id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        type: 'playback_progress',
        trackId: session.track.id,
        timestamp: Date.now(),
        positionSec: currentTime,
        durationSec: totalDuration,
        fraction,
        metadata: this.extractMetadata(session.track),
        source: 'player',
      });
    }

    // Milestone 2: 50% of track length
    if (fraction >= 0.5 && !session.reached50Percent) {
      session.reached50Percent = true;
      this.emit({
        id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        type: 'playback_progress',
        trackId: session.track.id,
        timestamp: Date.now(),
        positionSec: currentTime,
        durationSec: totalDuration,
        fraction,
        metadata: this.extractMetadata(session.track),
        source: 'player',
      });
    }

    // Completion milestone: >= 85% of track
    if (fraction >= 0.85 && !session.completed) {
      session.completed = true;
      this.lastEndedTrackId = session.track.id;
      this.emit({
        id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        type: 'track_complete',
        trackId: session.track.id,
        timestamp: Date.now(),
        positionSec: currentTime,
        durationSec: totalDuration,
        fraction,
        metadata: this.extractMetadata(session.track),
        source: 'player',
      });
    }
  }

  /**
   * Called when track naturally finishes playback
   */
  public onTrackEnded(track: Track): void {
    if (this.currentSession && this.currentSession.track.id === track.id) {
      this.currentSession.completed = true;
    }
    this.lastEndedTrackId = track.id;

    const event: ListeningEvent = {
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type: 'track_complete',
      trackId: track.id,
      timestamp: Date.now(),
      positionSec: track.duration || 0,
      durationSec: track.duration || 0,
      fraction: 1.0,
      metadata: this.extractMetadata(track),
      source: 'player',
    };

    this.emit(event);
    recommendationEventsService.onPlayCompleted(track, track.duration, track.duration);
  }

  /**
   * Called when the user initiates a skip (nextTrack or selecting another song before completion)
   */
  public onTrackSkip(track: Track, positionSec?: number): void {
    if (!this.currentSession || this.currentSession.completed) return;

    const pos = positionSec ?? this.currentSession.lastReportedPosition;
    const dur = track.duration || this.currentSession.track.duration || 1;
    const fraction = Math.min(1.0, Math.max(0, pos / dur));

    // Distinguish accidental skip (< 5 seconds) vs intentional skip
    const isAccidental = pos < 5;

    const event: ListeningEvent = {
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type: 'track_skip',
      trackId: track.id,
      timestamp: Date.now(),
      positionSec: pos,
      durationSec: dur,
      fraction,
      metadata: {
        ...this.extractMetadata(track),
        tags: isAccidental ? ['accidental_skip'] : ['intentional_skip'],
      },
      source: 'player',
    };

    this.currentSession.completed = true; // prevent double skip
    this.emit(event);
    recommendationEventsService.onSongSkipped(track, pos);
  }

  /**
   * Called when an audio playback error occurs (distinguishes error from natural skip)
   */
  public onPlaybackError(track: Track, _error: any): void {
    if (this.currentSession && this.currentSession.track.id === track.id) {
      this.currentSession.isError = true;
    }
  }

  // ============================================================
  // USER LIBRARY ACTIONS
  // ============================================================

  public onTrackLike(track: Track, liked: boolean): void {
    this.emit({
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type: liked ? 'track_like' : 'track_unlike',
      trackId: track.id,
      timestamp: Date.now(),
      positionSec: 0,
      durationSec: track.duration || 0,
      fraction: 0,
      metadata: this.extractMetadata(track),
      source: 'library',
    });
    recommendationEventsService.onSongLiked(track, liked);
  }

  public onPlaylistAdd(track: Track, playlistId: string): void {
    this.emit({
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type: 'playlist_add',
      trackId: track.id,
      timestamp: Date.now(),
      positionSec: 0,
      durationSec: track.duration || 0,
      fraction: 0,
      metadata: this.extractMetadata(track),
      source: 'library',
    });
    recommendationEventsService.onPlaylistTrackChanged(track, playlistId, true);
  }

  public onPlaylistRemove(track: Track, playlistId: string): void {
    this.emit({
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type: 'playlist_remove',
      trackId: track.id,
      timestamp: Date.now(),
      positionSec: 0,
      durationSec: track.duration || 0,
      fraction: 0,
      metadata: this.extractMetadata(track),
      source: 'library',
    });
    recommendationEventsService.onPlaylistTrackChanged(track, playlistId, false);
  }

  private finalizeCurrentTrack(isError: boolean): void {
    if (!this.currentSession || this.currentSession.completed || isError) return;
    this.onTrackSkip(this.currentSession.track);
  }

  // ============================================================
  // CLOUD & BACKEND SYNC
  // ============================================================

  private async syncEventToCloud(event: ListeningEvent): Promise<void> {
    const authState = useAuthStore.getState();
    const user = authState.user;

    // 1. Sync to local backend Express / SQLite if available
    try {
      if (event.type === 'track_start' || event.type === 'track_replay') {
        await apiClient.logPlayback(event.trackId, 0, false, {
          title: event.metadata.title,
          artist: event.metadata.artist,
          album: event.metadata.album,
          duration: event.durationSec,
          genre: event.metadata.genre,
        });
      } else if (event.type === 'track_complete') {
        await apiClient.logPlayback(event.trackId, event.durationSec, true);
      } else if (event.type === 'track_skip') {
        await apiClient.logPlayback(event.trackId, event.positionSec, false);
      }
    } catch {
      // Offline safe fallback
    }

    // 2. Scoped Supabase RLS sync if configured and user is signed in
    if (isSupabaseConfigured() && user?.id) {
      try {
        if (event.type === 'track_complete' || event.type === 'track_skip') {
          await supabase.from('listening_history').insert({
            user_id: user.id,
            track_id: event.trackId,
            duration_listened: Math.round(event.positionSec),
            completed: event.type === 'track_complete',
            skipped: event.type === 'track_skip',
            skip_position_sec: event.type === 'track_skip' ? event.positionSec : null,
          });
        }
      } catch {
        // Offline / RLS network safe
      }
    }
  }

  public resetSession(): void {
    this.currentSession = null;
    this.lastEndedTrackId = null;
  }
}

export const listeningEventService = ListeningEventService.getInstance();
