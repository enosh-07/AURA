/**
 * AURA Recommendation Engine — Core Type Definitions
 *
 * Defines the complete data contract for:
 * - 16 structured listening & interaction event types
 * - 3-tier User Taste Profile (Long-Term, Short-Term, Session Intent)
 * - Track Features & Canonical Identity
 * - Recommendation Candidates, Hybrid Scoring, & Impressions
 * - Feedback & Machine-Readable Explanation Reason Codes
 * - Evaluation & Diversity Metrics
 */

import { Track } from './audio';

// ============================================================
// 1. STRUCTURED LISTENING EVENTS (16 TYPES)
// ============================================================

export type RecommendationEventType =
  | 'PLAY_STARTED'
  | 'PLAY_PROGRESS'
  | 'PLAY_COMPLETED'
  | 'SONG_SKIPPED'
  | 'SONG_REPLAYED'
  | 'SONG_LIKED'
  | 'SONG_UNLIKED'
  | 'ADDED_TO_PLAYLIST'
  | 'REMOVED_FROM_PLAYLIST'
  | 'SEARCHED_TRACK'
  | 'SEARCHED_ARTIST'
  | 'ALBUM_PLAYED'
  | 'ARTIST_PLAYED'
  | 'RECOMMENDATION_SHOWN'
  | 'RECOMMENDATION_SELECTED'
  | 'RECOMMENDATION_DISMISSED';

export type RecommendationSurface =
  | 'home_made_for_you'
  | 'home_discover_weekly'
  | 'home_daily_mix'
  | 'home_release_radar'
  | 'home_mood_mix'
  | 'song_radio'
  | 'search_suggestions'
  | 'player_recommendations'
  | 'library_quick_picks';

export interface StructuredListeningEvent {
  event_id: string; // Idempotent UUID
  user_id: string; // Authenticated user ID or 'guest-local-user'
  track_id?: string;
  canonical_track_id?: string;
  event_type: RecommendationEventType;
  timestamp_utc: string; // ISO 8601 UTC
  playback_session_id: string;
  playback_position_ms?: number;
  track_duration_ms?: number;
  completion_percentage?: number; // 0.0 - 100.0
  source_surface: RecommendationSurface | 'player' | 'search' | 'library' | 'album' | 'artist' | 'playlist';
  recommendation_id?: string;
  provider_id?: string; // 'local' | 'jiosaavn' | 'itunes' | 'r2'
  metadata_version: number;
  metadata?: {
    title?: string;
    artist?: string;
    artistId?: string;
    album?: string;
    albumId?: string;
    genre?: string;
    language?: string;
    query?: string;
    playlistId?: string;
    bpm?: number;
    mood?: string;
    isIntentionalSkip?: boolean;
    reason?: string;
  };
}

// ============================================================
// 2. CANONICAL TRACK IDENTITY & FEATURES
// ============================================================

export interface CanonicalTrackFeatures {
  canonical_track_id: string;
  title: string;
  normalized_title: string;
  artists: string[];
  primary_artist: string;
  album?: string;
  genres: string[];
  languages: string[];
  duration_ms: number;
  release_date?: string; // YYYY-MM-DD
  tempo?: number; // BPM (null if unverified)
  energy?: number; // 0.0 - 1.0 (null if unverified)
  danceability?: number; // 0.0 - 1.0 (null if unverified)
  valence?: number; // 0.0 - 1.0 (musical positivity, null if unverified)
  acousticness?: number; // 0.0 - 1.0 (null if unverified)
  instrumentalness?: number; // 0.0 - 1.0 (null if unverified)
  loudness?: number; // dB (LUFS, null if unverified)
  feature_source: 'verified_metadata' | 'audio_dsp_profile' | 'provider_catalog' | 'unknown';
  confidence: {
    tempo: number; // 0.0 - 1.0
    genres: number;
    mood: number;
    overall: number;
  };
  provider_ids: Record<string, string>; // e.g. { jiosaavn: 'saavn_123', itunes: 'itunes_456' }
  updated_at: string;
}

// ============================================================
// 3. USER TASTE PROFILE (3 TIERS)
// ============================================================

export interface AffinityItem {
  key: string; // Artist name, Genre, Language, etc.
  raw_score: number;
  decayed_score: number; // Recency-weighted
  play_count: number;
  complete_count: number;
  skip_count: number;
  last_interacted_utc: string;
  confidence: number; // 0.0 - 1.0 based on sample size
}

export interface TasteProfileLayer {
  half_life_days: number;
  genres: Record<string, AffinityItem>;
  artists: Record<string, AffinityItem>;
  languages: Record<string, AffinityItem>;
  moods: Record<string, AffinityItem>;
  tempo_preference?: {
    preferred_min: number;
    preferred_max: number;
    avg_tempo: number;
    confidence: number;
  };
  total_events: number;
  total_play_time_ms: number;
  updated_at: string;
}

export interface SessionIntent {
  session_id: string;
  current_track?: Track;
  recent_tracks: Track[];
  current_artist?: string;
  current_genre?: string;
  current_language?: string;
  current_context_type: 'single' | 'album' | 'playlist' | 'radio';
  session_start_utc: string;
  last_interaction_utc: string;
}

export interface UserTasteProfile {
  user_id: string;
  long_term: TasteProfileLayer; // Half-life: 30 days
  short_term: TasteProfileLayer; // Half-life: 7 days
  session_intent: SessionIntent; // Current listening session
  exploration_preference: number; // 0.0 (strictly familiar) to 1.0 (highly adventurous)
  profile_version: number;
  updated_at: string;
}

// ============================================================
// 4. RECOMMENDATION CANDIDATE & HYBRID SCORING
// ============================================================

export type RecommendationReasonCode =
  | 'SIMILAR_TO_FAVOURITE_TRACK'
  | 'RELATED_TO_FAVOURITE_ARTIST'
  | 'MATCHES_LISTENING_PATTERN'
  | 'DISCOVERED_BY_SIMILAR_LISTENERS'
  | 'NEW_RELEASE_FROM_FAVOURITE_ARTIST'
  | 'MATCHES_CURRENT_SESSION'
  | 'MATCHES_PREFERRED_GENRE'
  | 'TRENDING_IN_FAVOURITE_LANGUAGE'
  | 'POPULAR_DISCOVERY_CANDIDATE';

export interface RecommendationExplanation {
  primary_reason: RecommendationReasonCode;
  display_text: string; // e.g. "Because you listen to Anirudh"
  evidence_entity?: string; // e.g. "Anirudh" or "Ala Bolelo"
  confidence: number; // 0.0 - 1.0
}

export interface HybridScoreBreakdown {
  content_similarity: number; // 0.0 - 1.0
  collaborative_score: number; // 0.0 - 1.0
  artist_affinity: number; // 0.0 - 1.0
  genre_affinity: number; // 0.0 - 1.0
  session_relevance: number; // 0.0 - 1.0
  discovery_score: number; // 0.0 - 1.0
  freshness_score: number; // 0.0 - 1.0
  active_weights: {
    content: number;
    collaborative: number;
    artist: number;
    genre: number;
    session: number;
    discovery: number;
    freshness: number;
  };
}

export interface ScoredRecommendationCandidate {
  track: Track;
  canonical_track_id: string;
  final_score: number; // 0.0 - 1.0
  score_breakdown: HybridScoreBreakdown;
  explanation: RecommendationExplanation;
  recommendation_id: string; // Unique for impression tracking
  is_discovery: boolean;
  suppression_penalty: number;
}

// ============================================================
// 5. RECOMMENDATION SURFACES & EXPERIENCES
// ============================================================

export interface RecommendationExperienceSection {
  id: string;
  surface: RecommendationSurface;
  title: string;
  subtitle: string;
  explanation_summary?: string;
  tracks: Track[];
  candidate_metadata: ScoredRecommendationCandidate[];
  generated_at_utc: string;
  expires_at_utc: string;
  ranking_version: string;
}

export interface RecommendationFeedbackPayload {
  feedback_id: string;
  user_id: string;
  recommendation_id: string;
  canonical_track_id: string;
  feedback_type: 'PLAYED' | 'SKIPPED' | 'LIKED' | 'DISLIKED' | 'SAVED' | 'DISMISSED';
  surface: RecommendationSurface;
  timestamp_utc: string;
}

// ============================================================
// 6. EVALUATION & DIVERSITY METRICS
// ============================================================

export interface RecommendationMetrics {
  total_impressions: number;
  total_selections: number;
  click_through_rate: number; // CTR (0.0 - 1.0)
  play_through_rate: number; // Plays >= 30s
  completion_rate: number; // Plays >= 80%
  skip_rate: number; // Skips < 10s
  like_rate: number;
  save_rate: number;
  dismiss_rate: number;
  unique_artists_recommended: number;
  artist_entropy: number; // Shannon entropy for diversity
  unique_genres_recommended: number;
  catalogue_coverage: number; // Percent of known catalog exposed
  baseline_ctr_lift: number; // Comparison vs simple popularity baseline
}
