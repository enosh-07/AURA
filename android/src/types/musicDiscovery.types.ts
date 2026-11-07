/**
 * AURA Mobile — Music Discovery & Catalogue Ecosystem Type Definitions
 *
 * Defines complete data contracts for:
 * 1. Canonical Artists, Albums, and Tracks
 * 2. Deep Artist Discographies (Albums, Singles, EPs, Compilations, Soundtracks, Features)
 * 3. Global & Regional Trend Intelligence (Markets, Velocity, Time Windows)
 * 4. Artist Relationship Graph
 * 5. Expandable Multi-Section Recommendation Feed
 */

import { Track, Album, Artist } from './audio';

// ============================================================
// 1. CANONICAL CATALOGUE ENTITIES
// ============================================================

export interface CanonicalArtist {
  canonical_artist_id: string; // e.g. artist_anirudh_ravichander
  name: string;
  alternate_names: string[];
  avatar_url: string;
  genres: string[];
  languages: string[];
  monthly_listeners?: number;
  verified: boolean;
  provider_ids: Record<string, string>; // { jiosaavn: '456208', itunes: '4883492' }
  discography_summary: {
    album_count: number;
    single_count: number;
    ep_count: number;
    soundtrack_count: number;
    total_tracks: number;
    earliest_release_year?: number;
    latest_release_year?: number;
    is_complete: boolean;
    last_synced_utc: string;
  };
  related_artist_ids: string[];
  updated_at: string;
}

export interface CanonicalAlbum {
  canonical_album_id: string; // e.g. album_jailer_2023
  title: string;
  normalized_title: string;
  primary_artist: string;
  primary_artist_id: string;
  collaborating_artists: string[];
  release_date?: string; // YYYY-MM-DD
  year: number;
  album_type: 'album' | 'single' | 'ep' | 'soundtrack' | 'compilation' | 'remix' | 'live';
  artwork_url: string;
  track_count: number;
  disc_count: number;
  genres: string[];
  languages: string[];
  label?: string;
  provider_ids: Record<string, string>;
  tracks: Track[];
  updated_at: string;
}

// ============================================================
// 2. ARTIST DISCOGRAPHY ENGINE
// ============================================================

export type DiscographyCompletenessStatus =
  | 'COMPLETE_WITHIN_AVAILABLE_PROVIDERS'
  | 'PARTIALLY_AVAILABLE'
  | 'PROVIDER_LIMIT_REACHED'
  | 'SYNC_IN_PROGRESS'
  | 'SYNC_FAILED';

export type DiscographyReleaseType =
  | 'all'
  | 'album'
  | 'single'
  | 'ep'
  | 'soundtrack'
  | 'compilation'
  | 'featured'
  | 'remix'
  | 'live'
  | 'other';

export type DiscographySortOrder =
  | 'latest'
  | 'oldest'
  | 'popular'
  | 'alphabetical';

export interface ArtistDiscographyReport {
  artist_id: string;
  artist_name: string;
  biography?: string;
  top_tracks: Track[];
  all_tracks?: Track[];
  albums: Album[];
  singles: Album[];
  eps: Album[];
  soundtracks: Album[];
  compilations: Album[];
  remixes?: Album[];
  live_albums?: Album[];
  older_releases?: Album[];
  latest_releases?: Album[];
  featured_appearances: Track[];
  collaborations: {
    artist_name: string;
    artist_id: string;
    release_count: number;
    sample_releases: string[];
  }[];
  pagination: {
    current_page: number;
    total_pages_retrieved: number;
    total_releases_indexed: number;
    total_tracks_indexed?: number;
    has_more: boolean;
  };
  completeness: {
    status: DiscographyCompletenessStatus;
    is_fully_synced: boolean;
    confidence: number; // 0.0 - 1.0
    provider_coverage: string[];
    last_synced_utc: string;
    unfetched_pages_count?: number;
  };
}

// ============================================================
// 3. GLOBAL & REGIONAL TREND INTELLIGENCE
// ============================================================

export type TrendMarket =
  | 'worldwide'
  | 'india'
  | 'telugu'
  | 'hindi'
  | 'tamil'
  | 'malayalam'
  | 'kannada'
  | 'punjabi'
  | 'english';

export type TrendCategory =
  | 'trending_now'
  | 'fast_rising'
  | 'viral'
  | 'emerging'
  | 'all_time_popular';

export interface TrendTrackItem {
  track: Track;
  canonical_track_id: string;
  market: TrendMarket;
  category: TrendCategory;
  trend_score: number; // 0.0 - 1.0
  chart_rank?: number;
  previous_rank?: number;
  rank_delta?: number; // Positive = climbed, negative = dropped
  velocity_24h: number; // Rate of play growth (plays_24h / previous_baseline)
  growth_rate: number; // Percentage growth
  qualified_listeners_aura: number; // Genuine plays >= 30s in AURA
  source_evidence: 'verified_chart' | 'aura_observed_velocity' | 'regional_market_discovery';
  updated_at: string;
}

// ============================================================
// 4. ARTIST RELATIONSHIP GRAPH
// ============================================================

export type ArtistRelationType =
  | 'frequent_collaborator'
  | 'same_musical_movement'
  | 'shared_soundtrack'
  | 'co_listened_community'
  | 'stylistic_contemporary';

export interface ArtistRelationshipEdge {
  from_artist: string;
  to_artist: string;
  to_artist_id: string;
  to_artist_avatar: string;
  relation_type: ArtistRelationType;
  shared_releases: string[];
  affinity_weight: number; // 0.0 - 1.0
  evidence_summary: string;
}

// ============================================================
// 5. EXPANDABLE MULTI-SECTION RECOMMENDATION FEED
// ============================================================

export type FeedSectionGroup =
  | 'personalized'
  | 'discovery'
  | 'trends'
  | 'releases'
  | 'classics';

export interface RecommendationFeedSection {
  id: string;
  group: FeedSectionGroup;
  title: string;
  subtitle: string;
  badge?: string;
  tracks: Track[];
  total_candidates_available: number;
  has_more: boolean;
  page: number;
  page_size: number;
  ranking_strategy: string;
  refresh_interval_ms: number;
  last_refreshed_utc: string;
  see_all_view?: string;
  context_id?: string;
}
