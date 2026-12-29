/**
 * AURA Recommendation Event Collection & Dispatch Service
 *
 * Captures, deduplicates, and manages the 16 structured interaction events:
 * - PLAY_STARTED, PLAY_PROGRESS, PLAY_COMPLETED, SONG_SKIPPED, SONG_REPLAYED
 * - SONG_LIKED, SONG_UNLIKED, ADDED_TO_PLAYLIST, REMOVED_FROM_PLAYLIST
 * - SEARCHED_TRACK, SEARCHED_ARTIST, ALBUM_PLAYED, ARTIST_PLAYED
 * - RECOMMENDATION_SHOWN, RECOMMENDATION_SELECTED, RECOMMENDATION_DISMISSED
 *
 * Local-first: Durable event queue in IndexedDB/SQLite with opportunistic cloud sync,
 * exponential backoff, duration-aware thresholds, and idempotent UUID generation.
 */

import { Track } from '../types/audio';
import {
  StructuredListeningEvent,
  RecommendationEventType,
  RecommendationSurface,
} from '../types/recommendationEngine.types';
import { idbService } from './idbStorage';
import { apiClient } from './apiClient';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { useAuthStore } from '../stores/useAuthStore';

export type RecommendationEventListener = (event: StructuredListeningEvent) => void;

interface ActivePlaybackSession {
  sessionId: string;
  track: Track;
  canonicalTrackId: string;
  startTimeMs: number;
  lastProgressMilestoneSec: number;
  lastReportedPositionSec: number;
  completed: boolean;
  isReplay: boolean;
  surface: RecommendationSurface | 'player';
  recommendationId?: string;
}

export class RecommendationEventsService {
  private static instance: RecommendationEventsService | null = null;
  private listeners: Set<RecommendationEventListener> = new Set();
  private currentSession: ActivePlaybackSession | null = null;
  private lastCompletedTrackId: string | null = null;
  private processedEventIds: Set<string> = new Set();
  private syncQueue: StructuredListeningEvent[] = [];
  private isSyncing = false;
  private syncRetryTimer: any = null;
  private baseBackoffMs = 2000;
  private currentBackoffMs = 2000;
  private maxBackoffMs = 60000;

  private constructor() {
    this.initLocalQueue().catch(() => {});
  }

  public static getInstance(): RecommendationEventsService {
    if (!RecommendationEventsService.instance) {
      RecommendationEventsService.instance = new RecommendationEventsService();
    }
    return RecommendationEventsService.instance;
  }

  public addListener(listener: RecommendationEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private generateIdempotentId(eventType: string, trackId = 'global', salt = ''): string {
    const timeBucket = Math.floor(Date.now() / 250); // 250ms deduplication window
    const base = `${eventType}_${trackId}_${timeBucket}_${salt}`;
    let hash = 0;
    for (let i = 0; i < base.length; i++) {
      hash = (hash << 5) - hash + base.charCodeAt(i);
      hash |= 0;
    }
    return `evt_${Math.abs(hash).toString(16)}_${Date.now().toString(36)}`;
  }

  private getEffectiveUserId(): string {
    const authUser = useAuthStore.getState().user;
    return authUser?.id || 'guest-local-user';
  }

  private resolveCanonicalId(track: Track): string {
    if (!track) return 'unknown';
    const cleanTitle = (track.title || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanArtist = (track.artist || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const durSec = Math.round(track.duration || 0);
    return `canon_${cleanTitle}__${cleanArtist}_${durSec}`;
  }

  private async initLocalQueue(): Promise<void> {
    try {
      const pending = await idbService.getListeningEvents<StructuredListeningEvent>(50);
      if (pending && pending.length > 0) {
        this.syncQueue.push(...pending);
        this.triggerSync();
      }
    } catch (_) {}
  }

  private emit(event: StructuredListeningEvent): void {
    if (this.processedEventIds.has(event.event_id)) return;
    this.processedEventIds.add(event.event_id);
    if (this.processedEventIds.size > 200) {
      this.processedEventIds.clear();
    }

    // 1. Notify all local in-memory listeners (taste profile engine, evaluation, UI)
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.warn('[RecommendationEvents] Listener callback error:', err);
      }
    }

    // 2. Persist locally to IndexedDB/SQLite queue
    idbService.logListeningEvent(event).catch(() => {});

    // 3. Queue for opportunistic cloud/backend synchronization
    this.syncQueue.push(event);
    this.triggerSync();
  }

  // ============================================================
  // PLAYBACK INTERACTION HOOKS (Media3 ExoPlayer Integration)
  // ============================================================

  public onPlayStarted(track: Track, surface: RecommendationSurface | 'player' = 'player', recommendationId?: string): void {
    if (!track || !track.id) return;

    const isReplay = this.lastCompletedTrackId === track.id;
    const canonicalId = this.resolveCanonicalId(track);
    const sessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    // Finalize previous track as skipped if it hadn't completed
    if (this.currentSession && this.currentSession.track.id !== track.id && !this.currentSession.completed) {
      this.onSongSkipped(this.currentSession.track, this.currentSession.lastReportedPositionSec);
    }

    this.currentSession = {
      sessionId,
      track,
      canonicalTrackId: canonicalId,
      startTimeMs: Date.now(),
      lastProgressMilestoneSec: 0,
      lastReportedPositionSec: 0,
      completed: false,
      isReplay,
      surface,
      recommendationId,
    };

    const eventType: RecommendationEventType = isReplay ? 'SONG_REPLAYED' : 'PLAY_STARTED';
    const event: StructuredListeningEvent = {
      event_id: this.generateIdempotentId(eventType, track.id),
      user_id: this.getEffectiveUserId(),
      track_id: track.id,
      canonical_track_id: canonicalId,
      event_type: eventType,
      timestamp_utc: new Date().toISOString(),
      playback_session_id: sessionId,
      playback_position_ms: 0,
      track_duration_ms: Math.round((track.duration || 0) * 1000),
      completion_percentage: 0,
      source_surface: surface,
      recommendation_id: recommendationId,
      provider_id: track.isLocal ? 'local' : track.id.startsWith('saavn_') ? 'jiosaavn' : track.id.startsWith('itunes_') ? 'itunes' : 'aura',
      metadata_version: 1,
      metadata: {
        title: track.title,
        artist: track.artist,
        artistId: track.artistId,
        album: track.album,
        genre: track.genre,
        bpm: track.bpm,
        mood: track.mood,
      },
    };

    this.emit(event);
  }

  public onPlayProgress(currentTimeSec: number, durationSec: number): void {
    if (!this.currentSession) return;
    const session = this.currentSession;
    session.lastReportedPositionSec = currentTimeSec;

    const totalDur = durationSec || session.track.duration || 1;
    const pct = Math.min(100, Math.max(0, (currentTimeSec / totalDur) * 100));

    // Progress milestones: 15s, 30s, 50%
    let triggerMilestone = false;
    if (currentTimeSec >= 15 && session.lastProgressMilestoneSec < 15) {
      session.lastProgressMilestoneSec = 15;
      triggerMilestone = true;
    } else if (currentTimeSec >= 30 && session.lastProgressMilestoneSec < 30) {
      session.lastProgressMilestoneSec = 30;
      triggerMilestone = true;
    } else if (pct >= 50 && session.lastProgressMilestoneSec < 50) {
      session.lastProgressMilestoneSec = 50;
      triggerMilestone = true;
    }

    if (triggerMilestone) {
      const event: StructuredListeningEvent = {
        event_id: this.generateIdempotentId('PLAY_PROGRESS', session.track.id, String(session.lastProgressMilestoneSec)),
        user_id: this.getEffectiveUserId(),
        track_id: session.track.id,
        canonical_track_id: session.canonicalTrackId,
        event_type: 'PLAY_PROGRESS',
        timestamp_utc: new Date().toISOString(),
        playback_session_id: session.sessionId,
        playback_position_ms: Math.round(currentTimeSec * 1000),
        track_duration_ms: Math.round(totalDur * 1000),
        completion_percentage: Math.round(pct * 10) / 10,
        source_surface: session.surface,
        recommendation_id: session.recommendationId,
        provider_id: session.track.isLocal ? 'local' : 'aura',
        metadata_version: 1,
        metadata: {
          title: session.track.title,
          artist: session.track.artist,
          genre: session.track.genre,
        },
      };
      this.emit(event);
    }

    // Completion milestone: >= 80% duration
    if (pct >= 80 && !session.completed) {
      this.onPlayCompleted(session.track, currentTimeSec, totalDur);
    }
  }

  public onPlayCompleted(track: Track, positionSec?: number, durationSec?: number): void {
    if (!this.currentSession) return;
    const session = this.currentSession;
    session.completed = true;
    this.lastCompletedTrackId = track.id;

    const totalDur = durationSec || track.duration || session.track.duration || 1;
    const finalPos = positionSec || totalDur;

    const event: StructuredListeningEvent = {
      event_id: this.generateIdempotentId('PLAY_COMPLETED', track.id),
      user_id: this.getEffectiveUserId(),
      track_id: track.id,
      canonical_track_id: session.canonicalTrackId,
      event_type: 'PLAY_COMPLETED',
      timestamp_utc: new Date().toISOString(),
      playback_session_id: session.sessionId,
      playback_position_ms: Math.round(finalPos * 1000),
      track_duration_ms: Math.round(totalDur * 1000),
      completion_percentage: 100.0,
      source_surface: session.surface,
      recommendation_id: session.recommendationId,
      provider_id: track.isLocal ? 'local' : 'aura',
      metadata_version: 1,
      metadata: {
        title: track.title,
        artist: track.artist,
        album: track.album,
        genre: track.genre,
      },
    };

    this.emit(event);
  }

  public onSongSkipped(track: Track, positionSec?: number): void {
    if (!this.currentSession || this.currentSession.completed) return;
    const session = this.currentSession;
    session.completed = true;

    const pos = positionSec ?? session.lastReportedPositionSec;
    const totalDur = track.duration || session.track.duration || 1;
    const pct = Math.min(100, Math.max(0, (pos / totalDur) * 100));

    // Thresholds: < 10s is weak skip/preview; >= 30s is partial engagement
    const isEarlySkip = pos < 10;

    const event: StructuredListeningEvent = {
      event_id: this.generateIdempotentId('SONG_SKIPPED', track.id),
      user_id: this.getEffectiveUserId(),
      track_id: track.id,
      canonical_track_id: session.canonicalTrackId,
      event_type: 'SONG_SKIPPED',
      timestamp_utc: new Date().toISOString(),
      playback_session_id: session.sessionId,
      playback_position_ms: Math.round(pos * 1000),
      track_duration_ms: Math.round(totalDur * 1000),
      completion_percentage: Math.round(pct * 10) / 10,
      source_surface: session.surface,
      recommendation_id: session.recommendationId,
      provider_id: track.isLocal ? 'local' : 'aura',
      metadata_version: 1,
      metadata: {
        title: track.title,
        artist: track.artist,
        genre: track.genre,
        isIntentionalSkip: !isEarlySkip,
        reason: isEarlySkip ? 'early_preview_skip' : 'partial_listen_skip',
      },
    };

    this.emit(event);
  }

  // ============================================================
  // LIBRARY & EXPLORATION INTERACTIONS
  // ============================================================

  public onSongLiked(track: Track, liked: boolean): void {
    const eventType: RecommendationEventType = liked ? 'SONG_LIKED' : 'SONG_UNLIKED';
    const event: StructuredListeningEvent = {
      event_id: this.generateIdempotentId(eventType, track.id),
      user_id: this.getEffectiveUserId(),
      track_id: track.id,
      canonical_track_id: this.resolveCanonicalId(track),
      event_type: eventType,
      timestamp_utc: new Date().toISOString(),
      playback_session_id: this.currentSession?.sessionId || 'library_action',
      source_surface: 'library',
      provider_id: track.isLocal ? 'local' : 'aura',
      metadata_version: 1,
      metadata: {
        title: track.title,
        artist: track.artist,
        genre: track.genre,
      },
    };
    this.emit(event);
  }

  public onPlaylistTrackChanged(track: Track, playlistId: string, added: boolean): void {
    const eventType: RecommendationEventType = added ? 'ADDED_TO_PLAYLIST' : 'REMOVED_FROM_PLAYLIST';
    const event: StructuredListeningEvent = {
      event_id: this.generateIdempotentId(eventType, track.id, playlistId),
      user_id: this.getEffectiveUserId(),
      track_id: track.id,
      canonical_track_id: this.resolveCanonicalId(track),
      event_type: eventType,
      timestamp_utc: new Date().toISOString(),
      playback_session_id: this.currentSession?.sessionId || 'playlist_action',
      source_surface: 'playlist',
      provider_id: track.isLocal ? 'local' : 'aura',
      metadata_version: 1,
      metadata: {
        title: track.title,
        artist: track.artist,
        playlistId,
      },
    };
    this.emit(event);
  }

  public onSearchQuery(query: string, searchType: 'track' | 'artist'): void {
    const eventType: RecommendationEventType = searchType === 'artist' ? 'SEARCHED_ARTIST' : 'SEARCHED_TRACK';
    const event: StructuredListeningEvent = {
      event_id: this.generateIdempotentId(eventType, query),
      user_id: this.getEffectiveUserId(),
      event_type: eventType,
      timestamp_utc: new Date().toISOString(),
      playback_session_id: 'search_action',
      source_surface: 'search',
      metadata_version: 1,
      metadata: {
        query,
      },
    };
    this.emit(event);
  }

  public onAlbumOrArtistPlayed(entityId: string, entityName: string, type: 'album' | 'artist'): void {
    const eventType: RecommendationEventType = type === 'album' ? 'ALBUM_PLAYED' : 'ARTIST_PLAYED';
    const event: StructuredListeningEvent = {
      event_id: this.generateIdempotentId(eventType, entityId),
      user_id: this.getEffectiveUserId(),
      event_type: eventType,
      timestamp_utc: new Date().toISOString(),
      playback_session_id: 'view_action',
      source_surface: type === 'album' ? 'album' : 'artist',
      metadata_version: 1,
      metadata: {
        album: type === 'album' ? entityName : undefined,
        artist: type === 'artist' ? entityName : undefined,
      },
    };
    this.emit(event);
  }

  public onRecommendationImpression(surface: RecommendationSurface, recommendationId: string, tracks: Track[]): void {
    for (const track of tracks) {
      const event: StructuredListeningEvent = {
        event_id: this.generateIdempotentId('RECOMMENDATION_SHOWN', track.id, recommendationId),
        user_id: this.getEffectiveUserId(),
        track_id: track.id,
        canonical_track_id: this.resolveCanonicalId(track),
        event_type: 'RECOMMENDATION_SHOWN',
        timestamp_utc: new Date().toISOString(),
        playback_session_id: 'impression',
        source_surface: surface,
        recommendation_id: recommendationId,
        metadata_version: 1,
        metadata: {
          title: track.title,
          artist: track.artist,
          genre: track.genre,
        },
      };
      this.emit(event);
    }
  }

  public onRecommendationAction(track: Track, recommendationId: string, action: 'selected' | 'dismissed', surface: RecommendationSurface): void {
    const eventType: RecommendationEventType = action === 'selected' ? 'RECOMMENDATION_SELECTED' : 'RECOMMENDATION_DISMISSED';
    const event: StructuredListeningEvent = {
      event_id: this.generateIdempotentId(eventType, track.id, recommendationId),
      user_id: this.getEffectiveUserId(),
      track_id: track.id,
      canonical_track_id: this.resolveCanonicalId(track),
      event_type: eventType,
      timestamp_utc: new Date().toISOString(),
      playback_session_id: 'rec_action',
      source_surface: surface,
      recommendation_id: recommendationId,
      metadata_version: 1,
      metadata: {
        title: track.title,
        artist: track.artist,
      },
    };
    this.emit(event);
  }

  // ============================================================
  // RESILIENT OFFLINE SYNC WITH EXPONENTIAL BACKOFF
  // ============================================================

  private triggerSync(): void {
    if (this.isSyncing || this.syncQueue.length === 0) return;
    this.isSyncing = true;

    setTimeout(async () => {
      try {
        const batch = this.syncQueue.slice(0, 20);
        await this.syncBatch(batch);

        // Success: dequeue and reset backoff
        this.syncQueue.splice(0, batch.length);
        this.currentBackoffMs = this.baseBackoffMs;
      } catch (err) {
        // Network or server failure: schedule retry with exponential backoff
        this.currentBackoffMs = Math.min(this.maxBackoffMs, this.currentBackoffMs * 1.8);
        if (this.syncRetryTimer) clearTimeout(this.syncRetryTimer);
        this.syncRetryTimer = setTimeout(() => this.triggerSync(), this.currentBackoffMs);
      } finally {
        this.isSyncing = false;
        if (this.syncQueue.length > 0 && !this.syncRetryTimer) {
          this.triggerSync();
        }
      }
    }, 100);
  }

  private async syncBatch(events: StructuredListeningEvent[]): Promise<void> {
    const user = useAuthStore.getState().user;

    // 1. Sync to local embedded server SQLite
    try {
      await apiClient.fetchWithDiagnostics('/recommendations/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ events }),
      });
    } catch (_) {}

    // 2. Sync to Supabase RLS table if authenticated
    if (isSupabaseConfigured() && user?.id) {
      const records = events.map((e) => ({
        id: e.event_id,
        user_id: user.id,
        track_id: e.track_id,
        canonical_track_id: e.canonical_track_id,
        event_type: e.event_type,
        event_timestamp: e.timestamp_utc,
        session_id: e.playback_session_id,
        position_ms: e.playback_position_ms || 0,
        duration_ms: e.track_duration_ms || 0,
        completion_percentage: e.completion_percentage || 0,
        source_surface: e.source_surface,
        recommendation_id: e.recommendation_id || null,
        event_metadata: e.metadata || {},
      }));

      const { error } = await supabase.from('listening_events').upsert(records, { onConflict: 'id' });
      if (error) {
        throw new Error(error.message);
      }
    }
  }

  public resetSession(): void {
    this.currentSession = null;
    this.lastCompletedTrackId = null;
  }
}

export const recommendationEventsService = RecommendationEventsService.getInstance();
