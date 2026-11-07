/**
 * AURA User Taste Profile Engine
 *
 * Implements a 3-tier user preference architecture:
 * 1. Long-Term Taste (Half-life: 30 days) — persistent musical affinities over months
 * 2. Short-Term Taste (Half-life: 7 days) — recent trends, exploration, and recency shifts
 * 3. Session Intent (Ephemeral) — active queue context, recent sequence, current mood/genre
 *
 * Mathematically grounded in exponential recency decay:
 *   decayed_score = raw_score * pow(0.5, elapsedDays / halfLifeDays)
 * Confidence-weighted updates ensure a single accidental skip never destroys
 * an established preference, while repeated listens continuously reinforce affinities.
 */

import {
  UserTasteProfile,
  TasteProfileLayer,
  SessionIntent,
  AffinityItem,
  StructuredListeningEvent,
} from '../types/recommendationEngine.types';
import { Track } from '../types/audio';
import { recommendationEventsService } from './recommendationEvents.service';
import { trackIntelligenceService } from './trackIntelligence.service';
import { idbService } from './idbStorage';
import { apiClient } from './apiClient';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { useAuthStore } from '../stores/useAuthStore';

const CURRENT_PROFILE_VERSION = 2;
const LONG_TERM_HALF_LIFE_DAYS = 30;
const SHORT_TERM_HALF_LIFE_DAYS = 7;
const MAX_SESSION_RECENT_TRACKS = 12;

export class UserTasteProfileService {
  private static instance: UserTasteProfileService | null = null;
  private profile: UserTasteProfile;
  private isLoaded = false;
  private saveDebounceTimer: any = null;
  private unsubscribeEvents: (() => void) | null = null;

  private constructor() {
    this.profile = this.createEmptyProfile('guest-local-user');
    this.unsubscribeEvents = recommendationEventsService.addListener((event) => {
      this.processListeningEvent(event);
    });
  }

  public static getInstance(): UserTasteProfileService {
    if (!UserTasteProfileService.instance) {
      UserTasteProfileService.instance = new UserTasteProfileService();
    }
    return UserTasteProfileService.instance;
  }

  private createEmptyLayer(halfLifeDays: number): TasteProfileLayer {
    return {
      half_life_days: halfLifeDays,
      genres: {},
      artists: {},
      languages: {},
      moods: {},
      total_events: 0,
      total_play_time_ms: 0,
      updated_at: new Date().toISOString(),
    };
  }

  private createEmptySessionIntent(sessionId = `session_${Date.now()}`): SessionIntent {
    return {
      session_id: sessionId,
      recent_tracks: [],
      current_context_type: 'single',
      session_start_utc: new Date().toISOString(),
      last_interaction_utc: new Date().toISOString(),
    };
  }

  private createEmptyProfile(userId: string): UserTasteProfile {
    return {
      user_id: userId,
      long_term: this.createEmptyLayer(LONG_TERM_HALF_LIFE_DAYS),
      short_term: this.createEmptyLayer(SHORT_TERM_HALF_LIFE_DAYS),
      session_intent: this.createEmptySessionIntent(),
      exploration_preference: 0.35, // Balanced familiarity (0.65) vs discovery (0.35)
      profile_version: CURRENT_PROFILE_VERSION,
      updated_at: new Date().toISOString(),
    };
  }

  public async initialize(): Promise<UserTasteProfile> {
    if (this.isLoaded) return this.profile;

    const authUser = useAuthStore.getState().user;
    const effectiveUserId = authUser?.id || 'guest-local-user';

    try {
      const persisted = await idbService.getPreferenceProfile<UserTasteProfile>();
      if (persisted && persisted.profile_version === CURRENT_PROFILE_VERSION && persisted.user_id === effectiveUserId) {
        this.profile = persisted;
      } else {
        this.profile = this.createEmptyProfile(effectiveUserId);
      }
    } catch (_) {
      this.profile = this.createEmptyProfile(effectiveUserId);
    }

    // Recalculate decayed scores upon initialization
    this.recalculateAllDecays();

    // Subscribe to listening events
    if (!this.unsubscribeEvents) {
      this.unsubscribeEvents = recommendationEventsService.addListener((event) => {
        this.processListeningEvent(event);
      });
    }

    this.isLoaded = true;
    return this.profile;
  }

  public getProfile(): UserTasteProfile {
    return this.profile;
  }

  public getSessionIntent(): SessionIntent {
    return this.profile.session_intent;
  }

  /**
   * Exponential recency decay calculation:
   *   R = pow(0.5, elapsedDays / halfLifeDays)
   */
  public calculateDecayedScore(rawScore: number, lastInteractedUtc: string, halfLifeDays: number, now = Date.now()): number {
    const lastTime = new Date(lastInteractedUtc).getTime() || now;
    const elapsedMs = Math.max(0, now - lastTime);
    const elapsedDays = elapsedMs / (1000 * 60 * 60 * 24);
    const decayFactor = Math.pow(0.5, elapsedDays / halfLifeDays);
    return Math.max(0, rawScore * decayFactor);
  }

  /**
   * Recalculates decay for all items across both short-term and long-term layers.
   */
  public recalculateAllDecays(now = Date.now()): void {
    const updateLayer = (layer: TasteProfileLayer) => {
      const updateDict = (dict: Record<string, AffinityItem>) => {
        for (const key of Object.keys(dict)) {
          const item = dict[key];
          item.decayed_score = this.calculateDecayedScore(item.raw_score, item.last_interacted_utc, layer.half_life_days, now);
        }
      };
      updateDict(layer.genres);
      updateDict(layer.artists);
      updateDict(layer.languages);
      updateDict(layer.moods);
    };

    updateLayer(this.profile.long_term);
    updateLayer(this.profile.short_term);
  }

  /**
   * Updates an affinity record within a profile layer.
   * Cautious negative handling: Skips attenuate raw score but cannot drop below 0.
   */
  private updateAffinityItem(
    dict: Record<string, AffinityItem>,
    key: string,
    deltaScore: number,
    isComplete: boolean,
    isSkip: boolean,
    halfLifeDays: number,
    nowIso: string
  ): void {
    if (!key || key.trim() === '') return;
    const normalizedKey = key.trim().toLowerCase();

    const existing = dict[normalizedKey] || {
      key: key.trim(),
      raw_score: 0,
      decayed_score: 0,
      play_count: 0,
      complete_count: 0,
      skip_count: 0,
      last_interacted_utc: nowIso,
      confidence: 0,
    };

    // Apply decayed baseline before adding new delta
    const currentDecayed = this.calculateDecayedScore(existing.raw_score, existing.last_interacted_utc, halfLifeDays);
    const newRaw = Math.max(0, currentDecayed + deltaScore);

    const playCount = existing.play_count + (deltaScore > 0 ? 1 : 0);
    const completeCount = existing.complete_count + (isComplete ? 1 : 0);
    const skipCount = existing.skip_count + (isSkip ? 1 : 0);

    // Confidence grows logarithmically with sample size (asymptotic to 1.0)
    const totalInteractions = playCount + skipCount;
    const confidence = Math.min(1.0, Math.log10(totalInteractions + 1) / Math.log10(20));

    dict[normalizedKey] = {
      key: existing.key,
      raw_score: Math.round(newRaw * 1000) / 1000,
      decayed_score: Math.round(newRaw * 1000) / 1000,
      play_count: playCount,
      complete_count: completeCount,
      skip_count: skipCount,
      last_interacted_utc: nowIso,
      confidence: Math.round(confidence * 100) / 100,
    };
  }

  /**
   * Processes structured incoming listening events and applies differential
   * weighting to short-term, long-term, and session intent layers.
   */
  public processListeningEvent(event: StructuredListeningEvent): void {
    const nowIso = event.timestamp_utc || new Date().toISOString();
    const meta = event.metadata || {};
    const artist = meta.artist;
    const genre = meta.genre;
    const language = meta.language;
    const mood = meta.mood;

    let deltaScore = 0;
    let isComplete = false;
    let isSkip = false;

    switch (event.event_type) {
      case 'PLAY_STARTED':
        deltaScore = 0.15;
        break;
      case 'PLAY_PROGRESS':
        // 30s milestone indicates meaningful engagement
        if (event.playback_position_ms && event.playback_position_ms >= 30000) {
          deltaScore = 0.35;
        }
        break;
      case 'PLAY_COMPLETED':
        deltaScore = 1.0;
        isComplete = true;
        break;
      case 'SONG_REPLAYED':
        deltaScore = 1.3;
        isComplete = true;
        break;
      case 'SONG_LIKED':
        deltaScore = 1.5;
        break;
      case 'SONG_UNLIKED':
        deltaScore = -0.7;
        break;
      case 'ADDED_TO_PLAYLIST':
        deltaScore = 1.4;
        break;
      case 'REMOVED_FROM_PLAYLIST':
        deltaScore = -0.4;
        break;
      case 'SEARCHED_TRACK':
        deltaScore = 0.5;
        break;
      case 'SEARCHED_ARTIST':
        deltaScore = 0.75;
        break;
      case 'ALBUM_PLAYED':
      case 'ARTIST_PLAYED':
        deltaScore = 0.9;
        break;
      case 'SONG_SKIPPED':
        isSkip = true;
        // Threshold check: <10s is weak skip/preview (-0.2); 10-30s is partial listen (-0.08)
        if (event.playback_position_ms && event.playback_position_ms < 10000) {
          deltaScore = -0.25;
        } else {
          deltaScore = -0.08;
        }
        break;
      case 'RECOMMENDATION_SELECTED':
        deltaScore = 0.8;
        break;
      case 'RECOMMENDATION_DISMISSED':
        deltaScore = -0.4;
        break;
      case 'RECOMMENDATION_SHOWN':
      default:
        // Impressions alone do not alter core taste profile
        return;
    }

    const artistTokens = artist
      ? trackIntelligenceService.extractArtists(artist).all
      : [];

    // 1. Update Short-Term Layer (fast decay: 7 days)
    for (const art of artistTokens) {
      this.updateAffinityItem(this.profile.short_term.artists, art, deltaScore * 1.2, isComplete, isSkip, SHORT_TERM_HALF_LIFE_DAYS, nowIso);
    }
    if (genre) {
      this.updateAffinityItem(this.profile.short_term.genres, genre, deltaScore * 1.2, isComplete, isSkip, SHORT_TERM_HALF_LIFE_DAYS, nowIso);
    }
    if (language) {
      this.updateAffinityItem(this.profile.short_term.languages, language, deltaScore * 1.0, isComplete, isSkip, SHORT_TERM_HALF_LIFE_DAYS, nowIso);
    }
    if (mood) {
      this.updateAffinityItem(this.profile.short_term.moods, mood, deltaScore * 1.1, isComplete, isSkip, SHORT_TERM_HALF_LIFE_DAYS, nowIso);
    }
    this.profile.short_term.total_events += 1;
    this.profile.short_term.updated_at = nowIso;

    // 2. Update Long-Term Layer (slow decay: 30 days)
    // Only meaningful interactions update long-term (skips attenuate less in long-term)
    const longTermDelta = isSkip ? deltaScore * 0.4 : deltaScore;
    for (const art of artistTokens) {
      this.updateAffinityItem(this.profile.long_term.artists, art, longTermDelta, isComplete, isSkip, LONG_TERM_HALF_LIFE_DAYS, nowIso);
    }
    if (genre) {
      this.updateAffinityItem(this.profile.long_term.genres, genre, longTermDelta, isComplete, isSkip, LONG_TERM_HALF_LIFE_DAYS, nowIso);
    }
    if (language) {
      this.updateAffinityItem(this.profile.long_term.languages, language, longTermDelta, isComplete, isSkip, LONG_TERM_HALF_LIFE_DAYS, nowIso);
    }
    if (mood) {
      this.updateAffinityItem(this.profile.long_term.moods, mood, longTermDelta, isComplete, isSkip, LONG_TERM_HALF_LIFE_DAYS, nowIso);
    }
    this.profile.long_term.total_events += 1;
    this.profile.long_term.updated_at = nowIso;

    // 3. Update Session Intent (Immediate active context)
    this.updateSessionIntent(event, nowIso);

    this.profile.updated_at = nowIso;
    this.scheduleDebouncedSave();
  }

  private updateSessionIntent(event: StructuredListeningEvent, nowIso: string): void {
    const intent = this.profile.session_intent;
    intent.last_interaction_utc = nowIso;

    if (event.event_type === 'PLAY_STARTED' || event.event_type === 'SONG_REPLAYED') {
      const meta = event.metadata || {};
      if (meta.artist) intent.current_artist = meta.artist;
      if (meta.genre) intent.current_genre = meta.genre;
      if (meta.language) intent.current_language = meta.language;

      const trackObj: Track = {
        id: event.track_id || 'unknown',
        title: meta.title || 'Unknown Title',
        artist: meta.artist || 'Unknown Artist',
        album: meta.album || '',
        genre: meta.genre || 'Unknown',
        artwork: '',
        audioUrl: '',
        duration: event.track_duration_ms ? event.track_duration_ms / 1000 : 0,
      };

      intent.current_track = trackObj;

      // Maintain recent track buffer (FIFO up to 12)
      intent.recent_tracks = [trackObj, ...intent.recent_tracks.filter((t) => t.id !== trackObj.id)].slice(
        0,
        MAX_SESSION_RECENT_TRACKS
      );

      // Context mapping
      if (event.source_surface === 'song_radio') {
        intent.current_context_type = 'radio';
      } else if (event.source_surface === 'album') {
        intent.current_context_type = 'album';
      } else if (event.source_surface === 'playlist') {
        intent.current_context_type = 'playlist';
      } else {
        intent.current_context_type = 'single';
      }
    }
  }

  /**
   * Retrieves normalized affinity score [0.0 - 1.0] for a given artist.
   */
  public getArtistAffinity(artist: string): { longTerm: number; shortTerm: number; overall: number } {
    if (!artist) return { longTerm: 0, shortTerm: 0, overall: 0 };
    const key = artist.trim().toLowerCase();

    const lt = this.profile.long_term.artists[key];
    const st = this.profile.short_term.artists[key];

    const ltScore = lt ? this.calculateDecayedScore(lt.raw_score, lt.last_interacted_utc, LONG_TERM_HALF_LIFE_DAYS) : 0;
    const stScore = st ? this.calculateDecayedScore(st.raw_score, st.last_interacted_utc, SHORT_TERM_HALF_LIFE_DAYS) : 0;

    // Normalization with sigmoid-like compression
    const normLt = Math.min(1.0, ltScore / (ltScore + 5));
    const normSt = Math.min(1.0, stScore / (stScore + 3));

    // Weighted combination: 60% long-term foundation + 40% short-term recency
    const overall = normLt * 0.6 + normSt * 0.4;
    return {
      longTerm: Math.round(normLt * 1000) / 1000,
      shortTerm: Math.round(normSt * 1000) / 1000,
      overall: Math.round(overall * 1000) / 1000,
    };
  }

  /**
   * Retrieves normalized affinity score [0.0 - 1.0] for a given genre.
   */
  public getGenreAffinity(genre: string): { longTerm: number; shortTerm: number; overall: number } {
    if (!genre) return { longTerm: 0, shortTerm: 0, overall: 0 };
    const key = genre.trim().toLowerCase();

    const lt = this.profile.long_term.genres[key];
    const st = this.profile.short_term.genres[key];

    const ltScore = lt ? this.calculateDecayedScore(lt.raw_score, lt.last_interacted_utc, LONG_TERM_HALF_LIFE_DAYS) : 0;
    const stScore = st ? this.calculateDecayedScore(st.raw_score, st.last_interacted_utc, SHORT_TERM_HALF_LIFE_DAYS) : 0;

    const normLt = Math.min(1.0, ltScore / (ltScore + 4));
    const normSt = Math.min(1.0, stScore / (stScore + 2.5));

    const overall = normLt * 0.55 + normSt * 0.45;
    return {
      longTerm: Math.round(normLt * 1000) / 1000,
      shortTerm: Math.round(normSt * 1000) / 1000,
      overall: Math.round(overall * 1000) / 1000,
    };
  }

  /**
   * Debounced persistence to avoid disk thrashing during rapid listening events.
   */
  private scheduleDebouncedSave(): void {
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
    }
    this.saveDebounceTimer = setTimeout(() => {
      this.persistProfile().catch((err) => console.warn('[UserTasteProfile] Persist error:', err));
    }, 1500);
  }

  public async persistProfile(): Promise<void> {
    // 1. Local IndexedDB
    try {
      await idbService.savePreferenceProfile(this.profile);
    } catch (_) {}

    // 2. Cloud Supabase if authenticated
    const authUser = useAuthStore.getState().user;
    if (isSupabaseConfigured() && authUser?.id) {
      try {
        await supabase.from('user_taste_profiles').upsert(
          {
            user_id: authUser.id,
            genre_preferences: this.profile.long_term.genres,
            artist_affinities: this.profile.long_term.artists,
            language_preferences: this.profile.long_term.languages,
            mood_preferences: this.profile.long_term.moods,
            short_term_profile: this.profile.short_term,
            long_term_profile: this.profile.long_term,
            exploration_preference: this.profile.exploration_preference,
            profile_version: this.profile.profile_version,
            updated_at: this.profile.updated_at,
          },
          { onConflict: 'user_id' }
        );
      } catch (_) {}
    }
  }

  public resetProfile(): void {
    const authUser = useAuthStore.getState().user;
    this.profile = this.createEmptyProfile(authUser?.id || 'guest-local-user');
    this.persistProfile().catch(() => {});
  }
}

export const userTasteProfileService = UserTasteProfileService.getInstance();
