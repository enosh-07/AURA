import { Track } from './audio';

export type ListeningEventType =
  | 'track_start'
  | 'playback_progress'
  | 'track_complete'
  | 'track_skip'
  | 'track_replay'
  | 'track_like'
  | 'track_unlike'
  | 'playlist_add'
  | 'playlist_remove';

export interface ListeningEventMetadata {
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  genre?: string;
  bpm?: number;
  mood?: string;
  energy?: number;
  tags?: string[];
  isLocal?: boolean;
}

export interface ListeningEvent {
  id: string;
  type: ListeningEventType;
  trackId: string;
  timestamp: number;
  positionSec: number;
  durationSec: number;
  fraction: number; // 0.0 to 1.0
  metadata: ListeningEventMetadata;
  source: 'player' | 'library' | 'ui';
}

export interface GenreAffinity {
  genre: string;
  affinity: number; // Normalized -10 to +50
  lastInteracted: number;
  playCount: number;
  completedCount: number;
  skipCount: number;
}

export interface ArtistAffinity {
  artistId?: string;
  artistName: string;
  affinity: number; // Normalized -10 to +50
  lastInteracted: number;
  playCount: number;
  completedCount: number;
  skipCount: number;
}

export interface TrackAffinity {
  trackId: string;
  title: string;
  artist: string;
  genre?: string;
  affinity: number; // Normalized -10 to +50
  lastInteracted: number;
  playCount: number;
  completedCount: number;
  skipCount: number;
  liked?: boolean;
  inPlaylist?: boolean;
}

export interface LanguageAffinity {
  language: string;
  affinity: number; // Normalized -10 to +50
  lastInteracted: number;
  playCount: number;
  completedCount: number;
  skipCount: number;
}

export interface AudioFeaturesProfile {
  avgBpm: number | null;
  avgEnergy: number | null;
  preferredMoods: Record<string, number>;
  sampleCount: number;
}

export interface PreferenceProfile {
  genres: Record<string, GenreAffinity>;
  artists: Record<string, ArtistAffinity>;
  tracks: Record<string, TrackAffinity>;
  languages: Record<string, LanguageAffinity>;
  audioFeatures: AudioFeaturesProfile;
  totalListens: number;
  totalCompleted: number;
  totalSkipped: number;
  totalMinutes: number;
  lastUpdated: number;
  version: number;
}

export type RecommendationSectionType =
  | 'made_for_you'
  | 'similar_seed'
  | 'across_languages'
  | 'mood_mix'
  | 'discover_artists'
  | 'trending'
  | 'daily_mixes'
  | 'continue_exploring'
  | 'frequent_artists'
  | 'recently_played';

export interface RecommendedArtist {
  id?: string;
  name: string;
  avatar?: string;
  genre?: string;
  playCount?: number;
  affinityScore: number;
  topTracks?: Track[];
}

export interface PersonalizedSection {
  id: string;
  type: RecommendationSectionType;
  title: string;
  subtitle: string;
  tracks: Track[];
  artists?: RecommendedArtist[];
  seedTrack?: Track;
  confidence: number; // 0.0 to 1.0
  reason?: string;
}

export interface ScoredTrack {
  track: Track;
  score: number;
  breakdown: {
    artistAffinity: number;
    genreAffinity: number;
    languageAffinity?: number;
    trackAffinity: number;
    audioFeatureMatch: number;
    noveltyBonus: number;
    recencyPenalty: number;
    explicitLikeBonus?: number;
    skipPenalty?: number;
  };
}

export interface CandidateGenerationOptions {
  limit?: number;
  excludeTrackIds?: Set<string>;
  maxPerArtist?: number;
  maxGenreProportion?: number; // e.g. 0.4 = max 40% same genre
  explorationRatio?: number; // 0.0 to 1.0
}
