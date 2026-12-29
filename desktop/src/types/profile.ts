/**
 * AURA User Profile & Music Identity Domain Models
 * ==================================================
 * Typed definitions for persistent authenticated user profiles,
 * acoustic taste profiling, privacy configurations, and analytics telemetry.
 */

export interface ProfilePrivacySettings {
  showListeningActivity: boolean;
  showTopArtists: boolean;
  showTopTracks: boolean;
  showLikedSongs: boolean;
  showPlaylists: boolean;
}

export interface UserProfileData {
  id: string;
  email: string;
  name: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  bannerUrl?: string;
  bio?: string;
  favoriteGenres: string[];
  favoriteArtists: string[];
  isPrivate: boolean;
  privacySettings: ProfilePrivacySettings;
  createdAt: string;
  updatedAt: string;
}

export interface TopGenreStat {
  genre: string;
  count: number;
  percentage: number;
}

export interface TopArtistStat {
  artist: string;
  playCount: number;
  durationSeconds: number;
  avatarUrl?: string;
}

export interface TopTrackStat {
  trackId: string;
  title: string;
  artist: string;
  playCount: number;
  artworkUrl?: string;
  completionRate: number; // 0.0 – 1.0
}

export interface ListeningClockDistribution {
  morning: number;   // 05:00 - 11:59 (percentage)
  afternoon: number; // 12:00 - 16:59 (percentage)
  evening: number;   // 17:00 - 21:59 (percentage)
  night: number;     // 22:00 - 04:59 (percentage)
  peakPeriod: 'Morning' | 'Afternoon' | 'Evening' | 'Night Owl';
}

export interface MusicIdentityData {
  userId: string;
  totalListeningSeconds: number;
  totalCompletedTracks: number;
  totalSkippedTracks: number;
  topGenres: TopGenreStat[];
  topArtists: TopArtistStat[];
  topTracks: TopTrackStat[];
  listeningClock: ListeningClockDistribution;
  soundPersonality: string;
  soundPersonalityDescription: string;
  soundPersonalityTraits: string[];
  discoveryRatio: number; // 0.0 (Pure Repeater) to 1.0 (Pure Explorer)
  weeklySummary?: {
    minutes: number;
    topGenre: string;
    tracksDiscovered: number;
  };
  monthlySummary?: {
    minutes: number;
    topGenre: string;
    topArtist: string;
  };
  lastCalculatedAt: string;
}

export interface ProfileStats {
  totalListeningHours: number;
  likedSongsCount: number;
  playlistsCount: number;
  streakDays: number;
  favoriteGenre: string;
}

export interface ProfileExportData {
  profile: UserProfileData;
  musicIdentity: MusicIdentityData;
  likedTrackIds: string[];
  playlists: Array<{
    id: string;
    title: string;
    description?: string;
    trackCount: number;
    createdAt: string;
  }>;
  recentListeningCount: number;
  exportedAt: string;
}
