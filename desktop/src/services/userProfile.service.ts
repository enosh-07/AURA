/**
 * AURA User Profile & Music Identity Service
 * ===========================================
 * Production service managing persistent user profiles, real-time
 * acoustic taste profiling, telemetry aggregation, avatar/banner management,
 * and privacy-safe data synchronization across desktop and mobile.
 */

import {
  UserProfileData,
  MusicIdentityData,
  ProfilePrivacySettings,
  ProfileStats,
  ProfileExportData,
  TopGenreStat,
  TopArtistStat,
  TopTrackStat,
  ListeningClockDistribution,
} from '../types/profile';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { idbService } from './idbStorage';
import { useAuthStore } from '../stores/useAuthStore';
import { useLibraryStore } from '../stores/useLibraryStore';
import { preferenceProfileService } from './preferenceProfile.service';

const PROFILE_CACHE_KEY_PREFIX = 'aura_cached_profile_';
const IDENTITY_CACHE_KEY_PREFIX = 'aura_cached_identity_';

export class UserProfileService {
  private static instance: UserProfileService | null = null;

  public static getInstance(): UserProfileService {
    if (!UserProfileService.instance) {
      UserProfileService.instance = new UserProfileService();
    }
    return UserProfileService.instance;
  }

  // ---------------------------------------------------------------------------
  // Profile Retrieval & Idempotent Initialization
  // ---------------------------------------------------------------------------

  public async getProfile(userId?: string): Promise<UserProfileData | null> {
    const authUser = useAuthStore.getState().user;
    const targetId = userId || authUser?.id;

    if (!targetId || targetId === 'guest') {
      return this.getGuestProfile();
    }

    // 1. Try Supabase if configured & online
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', targetId)
          .maybeSingle();

        if (error) {
          console.warn('[UserProfileService] Supabase profile fetch warning:', error.message);
        }

        if (data) {
          const profile = this.mapSupabaseRowToProfile(data);
          await this.cacheProfileLocally(targetId, profile);
          return profile;
        }

        // If authenticated user has no row yet (e.g. existing user backfill), initialize safely
        if (targetId === authUser?.id) {
          return await this.initializeProfile(authUser);
        }
      } catch (err) {
        console.warn('[UserProfileService] Supabase profile network fallback:', err);
      }
    }

    // 2. Local cache fallback (offline mode)
    const cached = await this.getCachedProfileLocally(targetId);
    if (cached) return cached;

    // 3. Fallback from active auth state
    if (authUser && authUser.id === targetId) {
      return this.createDefaultProfileFromAuth(authUser);
    }

    return null;
  }

  public async initializeProfile(authUser: any): Promise<UserProfileData> {
    const baseUsername = this.generateBaseUsername(authUser.email, authUser.name);
    const cleanUsername = `${baseUsername}_${authUser.id.slice(0, 4)}`;

    const newProfile: UserProfileData = {
      id: authUser.id,
      email: authUser.email || '',
      name: authUser.name || 'AURA Listener',
      displayName: authUser.name || 'AURA Listener',
      username: cleanUsername,
      avatarUrl: authUser.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200',
      bannerUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1200&q=80',
      bio: 'Audiophile exploring soundscapes and high-fidelity streams on AURA.',
      favoriteGenres: ['Lossless', 'Electronic', 'Ambient'],
      favoriteArtists: [],
      isPrivate: false,
      privacySettings: {
        showListeningActivity: true,
        showTopArtists: true,
        showTopTracks: true,
        showLikedSongs: true,
        showPlaylists: true,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (isSupabaseConfigured()) {
      try {
        await supabase.from('profiles').upsert({
          id: newProfile.id,
          email: newProfile.email,
          name: newProfile.name,
          display_name: newProfile.displayName,
          username: newProfile.username,
          avatar_url: newProfile.avatarUrl,
          banner_url: newProfile.bannerUrl,
          bio: newProfile.bio,
          favorite_genres: newProfile.favoriteGenres,
          favorite_artists: newProfile.favoriteArtists,
          is_private: newProfile.isPrivate,
          privacy_settings: newProfile.privacySettings,
        });
      } catch (err) {
        console.warn('[UserProfileService] Failed to upsert profile to Supabase:', err);
      }
    }

    await this.cacheProfileLocally(authUser.id, newProfile);
    return newProfile;
  }

  // ---------------------------------------------------------------------------
  // Profile Update & Persistence
  // ---------------------------------------------------------------------------

  public async updateProfile(
    userId: string,
    updates: Partial<UserProfileData>
  ): Promise<{ success: boolean; profile?: UserProfileData; error?: string }> {
    // 1. Validate fields
    if (updates.username !== undefined) {
      const val = this.validateUsername(updates.username);
      if (!val.valid) return { success: false, error: val.error };

      // Check uniqueness if username changed
      const current = await this.getProfile(userId);
      if (current && current.username !== updates.username.toLowerCase()) {
        const avail = await this.checkUsernameAvailability(updates.username, userId);
        if (!avail.available) {
          return { success: false, error: avail.reason || 'Username is already taken' };
        }
      }
    }

    if (updates.displayName !== undefined && (updates.displayName.trim().length === 0 || updates.displayName.length > 50)) {
      return { success: false, error: 'Display name must be between 1 and 50 characters' };
    }

    if (updates.bio !== undefined && updates.bio.length > 300) {
      return { success: false, error: 'Bio must not exceed 300 characters' };
    }

    const existing = (await this.getProfile(userId)) || this.createDefaultProfileFromAuth({ id: userId });

    const merged: UserProfileData = {
      ...existing,
      ...updates,
      username: updates.username ? updates.username.toLowerCase() : existing.username,
      updatedAt: new Date().toISOString(),
    };

    // 2. Persist to Supabase if configured
    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase
          .from('profiles')
          .update({
            display_name: merged.displayName,
            name: merged.displayName,
            username: merged.username,
            avatar_url: merged.avatarUrl,
            banner_url: merged.bannerUrl,
            bio: merged.bio,
            favorite_genres: merged.favoriteGenres,
            favorite_artists: merged.favoriteArtists,
            is_private: merged.isPrivate,
            privacy_settings: merged.privacySettings,
            updated_at: merged.updatedAt,
          })
          .eq('id', userId);

        if (error) throw error;
      } catch (err: any) {
        console.error('[UserProfileService] Supabase update error:', err);
        return { success: false, error: err.message || 'Failed to sync profile update to cloud' };
      }
    }

    // 3. Persist to local cache
    await this.cacheProfileLocally(userId, merged);

    // 4. Update useAuthStore user state
    const authStore = useAuthStore.getState();
    if (authStore.user && authStore.user.id === userId) {
      useAuthStore.setState({
        user: {
          ...authStore.user,
          name: merged.displayName,
          avatarUrl: merged.avatarUrl,
        },
      });
    }

    // 5. Inform recommendation taste profile of updated favorites
    try {
      preferenceProfileService.applyUserProfilePreferences(merged.favoriteGenres, merged.favoriteArtists);
    } catch {}

    return { success: true, profile: merged };
  }

  // ---------------------------------------------------------------------------
  // Username Validation & Availability
  // ---------------------------------------------------------------------------

  public validateUsername(username: string): { valid: boolean; error?: string } {
    const clean = username.trim().toLowerCase();
    if (clean.length < 3) return { valid: false, error: 'Username must be at least 3 characters' };
    if (clean.length > 30) return { valid: false, error: 'Username cannot exceed 30 characters' };
    if (!/^[a-z0-9_]+$/.test(clean)) {
      return { valid: false, error: 'Username can only contain letters, numbers, and underscores' };
    }
    const reserved = ['admin', 'aura', 'root', 'support', 'help', 'api', 'guest', 'official'];
    if (reserved.includes(clean)) {
      return { valid: false, error: 'This username is reserved' };
    }
    return { valid: true };
  }

  public async checkUsernameAvailability(
    username: string,
    currentUserId?: string
  ): Promise<{ available: boolean; reason?: string }> {
    const val = this.validateUsername(username);
    if (!val.valid) return { available: false, reason: val.error };

    if (!isSupabaseConfigured()) {
      return { available: true };
    }

    try {
      let query = supabase.from('profiles').select('id').ilike('username', username.trim().toLowerCase());
      if (currentUserId) {
        query = query.neq('id', currentUserId);
      }
      const { data, error } = await query.maybeSingle();
      if (error) return { available: true };
      if (data) {
        return { available: false, reason: 'Username is already taken by another listener' };
      }
      return { available: true };
    } catch {
      return { available: true };
    }
  }

  // ---------------------------------------------------------------------------
  // Music Identity Engine & Analytics Aggregation
  // ---------------------------------------------------------------------------

  public async getMusicIdentity(userId: string): Promise<MusicIdentityData> {
    // 1. Check local cache
    const cached = await this.getCachedIdentityLocally(userId);
    if (cached && Date.now() - new Date(cached.lastCalculatedAt).getTime() < 5 * 60 * 1000) {
      return cached;
    }

    // 2. Fetch and aggregate real listening telemetry
    const identity = await this.calculateMusicIdentity(userId);
    await this.cacheIdentityLocally(userId, identity);

    // 3. Sync to Supabase in background if authenticated
    if (isSupabaseConfigured()) {
      (async () => {
        try {
          await supabase
            .from('music_identities')
            .upsert({
              user_id: userId,
              total_listening_seconds: identity.totalListeningSeconds,
              total_completed_tracks: identity.totalCompletedTracks,
              total_skipped_tracks: identity.totalSkippedTracks,
              top_genres: identity.topGenres,
              top_artists: identity.topArtists,
              top_tracks: identity.topTracks,
              listening_clock: identity.listeningClock,
              sound_personality: identity.soundPersonality,
              sound_personality_traits: identity.soundPersonalityTraits,
              last_calculated_at: identity.lastCalculatedAt,
              updated_at: new Date().toISOString(),
            });
        } catch {}
      })();
    }

    return identity;
  }

  public async calculateMusicIdentity(userId: string): Promise<MusicIdentityData> {
    const allTracks = useLibraryStore.getState().allTracks;
    const trackMap = new Map<string, any>();
    allTracks.forEach((t) => trackMap.set(t.id, t));

    // Gather local telemetry events
    let rawEvents: any[] = [];
    try {
      rawEvents = await idbService.getListeningEvents(300);
    } catch {}

    // Track statistics maps
    const artistPlayMap = new Map<string, { count: number; seconds: number; avatarUrl?: string }>();
    const genrePlayMap = new Map<string, number>();
    const trackPlayMap = new Map<string, { count: number; completedCount: number; track: any }>();

    let totalListenedSec = 0;
    let completedCount = 0;
    let skippedCount = 0;

    const clockBuckets = { morning: 0, afternoon: 0, evening: 0, night: 0 };

    for (const evt of rawEvents) {
      const track = evt.metadata || trackMap.get(evt.trackId);
      const pos = evt.positionSec || 0;
      const duration = evt.durationSec || (track ? track.duration : 180);

      // Only count meaningful plays (listened >= 15s or completed)
      if (pos >= 15 || evt.type === 'track_complete') {
        const addSec = evt.type === 'track_complete' ? duration : pos;
        totalListenedSec += addSec;

        // Artist aggregation
        if (track?.artist) {
          const currentArt = artistPlayMap.get(track.artist) || {
            count: 0,
            seconds: 0,
            avatarUrl: track.artwork || track.artworkUrl,
          };
          currentArt.count++;
          currentArt.seconds += addSec;
          artistPlayMap.set(track.artist, currentArt);
        }

        // Genre aggregation
        if (track?.genre) {
          genrePlayMap.set(track.genre, (genrePlayMap.get(track.genre) || 0) + 1);
        }

        // Track aggregation
        if (evt.trackId) {
          const curTrack = trackPlayMap.get(evt.trackId) || {
            count: 0,
            completedCount: 0,
            track: track || { id: evt.trackId, title: 'Unknown', artist: 'Unknown' },
          };
          curTrack.count++;
          if (evt.type === 'track_complete') curTrack.completedCount++;
          trackPlayMap.set(evt.trackId, curTrack);
        }

        // Listening clock distribution
        const date = new Date(evt.timestamp || Date.now());
        const hour = date.getHours();
        if (hour >= 5 && hour < 12) clockBuckets.morning++;
        else if (hour >= 12 && hour < 17) clockBuckets.afternoon++;
        else if (hour >= 17 && hour < 22) clockBuckets.evening++;
        else clockBuckets.night++;
      }

      if (evt.type === 'track_complete') completedCount++;
      if (evt.type === 'track_skip' && pos > 5) skippedCount++;
    }

    // Top genres with percentages
    const totalGenreEvents = Array.from(genrePlayMap.values()).reduce((a, b) => a + b, 0) || 1;
    const topGenres: TopGenreStat[] = Array.from(genrePlayMap.entries())
      .map(([genre, count]) => ({
        genre,
        count,
        percentage: Math.round((count / totalGenreEvents) * 100),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Top artists
    const topArtists: TopArtistStat[] = Array.from(artistPlayMap.entries())
      .map(([artist, data]) => ({
        artist,
        playCount: data.count,
        durationSeconds: Math.round(data.seconds),
        avatarUrl: data.avatarUrl,
      }))
      .sort((a, b) => b.playCount - a.playCount)
      .slice(0, 5);

    // Top tracks
    const topTracks: TopTrackStat[] = Array.from(trackPlayMap.entries())
      .map(([trackId, data]) => ({
        trackId,
        title: data.track.title || 'Unknown Title',
        artist: data.track.artist || 'Unknown Artist',
        playCount: data.count,
        artworkUrl: data.track.artwork || data.track.artworkUrl,
        completionRate: data.count > 0 ? Math.min(1.0, data.completedCount / data.count) : 0,
      }))
      .sort((a, b) => b.playCount - a.playCount)
      .slice(0, 5);

    // Listening Clock Percentages
    const totalClockPlays =
      clockBuckets.morning + clockBuckets.afternoon + clockBuckets.evening + clockBuckets.night || 1;
    const clockDistribution: ListeningClockDistribution = {
      morning: Math.round((clockBuckets.morning / totalClockPlays) * 100),
      afternoon: Math.round((clockBuckets.afternoon / totalClockPlays) * 100),
      evening: Math.round((clockBuckets.evening / totalClockPlays) * 100),
      night: Math.round((clockBuckets.night / totalClockPlays) * 100),
      peakPeriod: 'Evening',
    };

    const maxPeriod = Math.max(
      clockBuckets.morning,
      clockBuckets.afternoon,
      clockBuckets.evening,
      clockBuckets.night
    );
    if (maxPeriod === clockBuckets.night) clockDistribution.peakPeriod = 'Night Owl';
    else if (maxPeriod === clockBuckets.morning) clockDistribution.peakPeriod = 'Morning';
    else if (maxPeriod === clockBuckets.afternoon) clockDistribution.peakPeriod = 'Afternoon';
    else clockDistribution.peakPeriod = 'Evening';

    // Discovery vs. Repeat ratio
    const uniqueTracksCount = trackPlayMap.size;
    const totalPlaySum = Array.from(trackPlayMap.values()).reduce((a, b) => a + b.count, 0) || 1;
    const discoveryRatio = Math.min(1.0, Math.max(0.1, uniqueTracksCount / totalPlaySum));

    // Infer Sound Personality from empirical patterns
    const personality = this.inferSoundPersonality(
      topGenres,
      clockDistribution,
      discoveryRatio,
      totalListenedSec
    );

    return {
      userId,
      totalListeningSeconds: totalListenedSec,
      totalCompletedTracks: completedCount,
      totalSkippedTracks: skippedCount,
      topGenres,
      topArtists,
      topTracks,
      listeningClock: clockDistribution,
      soundPersonality: personality.name,
      soundPersonalityDescription: personality.description,
      soundPersonalityTraits: personality.traits,
      discoveryRatio,
      weeklySummary: {
        minutes: Math.round(totalListenedSec / 60),
        topGenre: topGenres[0]?.genre || 'Eclectic',
        tracksDiscovered: uniqueTracksCount,
      },
      lastCalculatedAt: new Date().toISOString(),
    };
  }

  private inferSoundPersonality(
    genres: TopGenreStat[],
    clock: ListeningClockDistribution,
    discoveryRatio: number,
    totalSeconds: number
  ): { name: string; description: string; traits: string[] } {
    const topGenre = genres[0]?.genre?.toLowerCase() || '';

    if (topGenre.includes('lossless') || topGenre.includes('classical') || topGenre.includes('flac')) {
      return {
        name: 'Audiophile Purist',
        description: 'You demand uncompressed bit-perfect dynamics and pristine acoustic fidelity.',
        traits: ['Bit-Perfect Precision', 'Dynamic Range Seeker', 'Acoustic Clarity'],
      };
    }

    if (genres.length >= 4 && discoveryRatio >= 0.6) {
      return {
        name: 'Sonic Trailblazer',
        description: 'Boundaries do not exist for you. You explore new artists and genres daily.',
        traits: ['Acoustic Adventurer', 'Uncharted Frequencies', 'Genre Nomad'],
      };
    }

    if (clock.peakPeriod === 'Night Owl') {
      return {
        name: 'Midnight Dreamer',
        description: 'You find your deepest musical immersion when the world around you is asleep.',
        traits: ['Nocturnal Reverie', 'Deep Ambient Focus', 'Atmospheric Immersion'],
      };
    }

    if (discoveryRatio < 0.4 && totalSeconds > 3600) {
      return {
        name: 'Harmonic Devotee',
        description: 'You form intimate bonds with beloved albums, replaying cherished masterworks.',
        traits: ['Deep Catalog Loyalty', 'Emotional Resonance', 'Signature Rotation'],
      };
    }

    return {
      name: 'Acoustic Voyager',
      description: 'A refined listener with an open ear for melody, rich timbre, and expressive arrangements.',
      traits: ['Melodic Intuition', 'Balanced Exploration', 'High-Fidelity Explorer'],
    };
  }

  // ---------------------------------------------------------------------------
  // Profile Statistics
  // ---------------------------------------------------------------------------

  public async getProfileStats(userId: string): Promise<ProfileStats> {
    const libraryStore = useLibraryStore.getState();
    const identity = await this.getMusicIdentity(userId);

    const totalHours = Math.round((identity.totalListeningSeconds / 3600) * 10) / 10;
    const likedCount = libraryStore.likedTracks?.length || libraryStore.likedSongIds?.length || 0;
    const playlistCount = libraryStore.playlists?.length || 0;

    // Calculate active streak (days with logged events)
    let streak = 1;
    try {
      const history = await idbService.getListeningEvents(100);
      const uniqueDays = new Set<string>();
      history.forEach((e) => {
        const day = new Date(e.timestamp).toISOString().slice(0, 10);
        uniqueDays.add(day);
      });
      streak = Math.max(1, Math.min(14, uniqueDays.size));
    } catch {}

    return {
      totalListeningHours: totalHours,
      likedSongsCount: likedCount,
      playlistsCount: playlistCount,
      streakDays: streak,
      favoriteGenre: identity.topGenres[0]?.genre || 'Lossless Audio',
    };
  }

  // ---------------------------------------------------------------------------
  // Data Export & GDPR Compliance
  // ---------------------------------------------------------------------------

  public async exportUserData(userId: string): Promise<ProfileExportData> {
    const profile = (await this.getProfile(userId)) || this.createDefaultProfileFromAuth({ id: userId });
    const musicIdentity = await this.getMusicIdentity(userId);
    const libraryStore = useLibraryStore.getState();

    let listeningCount = 0;
    try {
      const events = await idbService.getListeningEvents(1000);
      listeningCount = events.length;
    } catch {}

    const exportPayload: ProfileExportData = {
      profile,
      musicIdentity,
      likedTrackIds: libraryStore.likedSongIds || (libraryStore.likedTracks || []).map((t) => t.id),
      playlists: (libraryStore.playlists || []).map((pl) => ({
        id: pl.id,
        title: pl.title,
        description: pl.description,
        trackCount: pl.trackIds?.length || 0,
        createdAt: pl.createdAt || new Date().toISOString(),
      })),
      recentListeningCount: listeningCount,
      exportedAt: new Date().toISOString(),
    };

    return exportPayload;
  }

  // ---------------------------------------------------------------------------
  // Reset Telemetry & Account Scrubber
  // ---------------------------------------------------------------------------

  public async resetListeningTelemetry(userId: string): Promise<void> {
    try {
      // Clear local IndexedDB events and preference profile
      await idbService.clearListeningHistory();
      await preferenceProfileService.resetProfile();

      // Reset Supabase records if online
      if (isSupabaseConfigured()) {
        await supabase.from('listening_history').delete().eq('user_id', userId);
        await supabase
          .from('music_identities')
          .update({
            total_listening_seconds: 0,
            total_completed_tracks: 0,
            total_skipped_tracks: 0,
            top_genres: [],
            top_artists: [],
            top_tracks: [],
            last_calculated_at: new Date().toISOString(),
          })
          .eq('user_id', userId);
      }

      await this.invalidateIdentityCache(userId);
    } catch (err) {
      console.warn('[UserProfileService] Reset telemetry error:', err);
    }
  }

  public async deleteAccount(userId: string): Promise<void> {
    if (isSupabaseConfigured()) {
      try {
        await supabase.from('listening_history').delete().eq('user_id', userId);
        await supabase.from('music_identities').delete().eq('user_id', userId);
        await supabase.from('user_liked_tracks').delete().eq('user_id', userId);
        await supabase.from('playlists').delete().eq('owner_id', userId);
        await supabase.from('user_preferences').delete().eq('user_id', userId);
        await supabase.from('profiles').delete().eq('id', userId);
      } catch (err) {
        console.error('[UserProfileService] Cloud account deletion error:', err);
      }
    }

    // Scrub local data
    await this.resetListeningTelemetry(userId);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`${PROFILE_CACHE_KEY_PREFIX}${userId}`);
      localStorage.removeItem(`${IDENTITY_CACHE_KEY_PREFIX}${userId}`);
    }

    useAuthStore.getState().logout();
  }

  // ---------------------------------------------------------------------------
  // Private Utilities & Cache
  // ---------------------------------------------------------------------------

  private generateBaseUsername(email?: string, name?: string): string {
    const raw = (name || email?.split('@')[0] || 'listener').toLowerCase();
    const clean = raw.replace(/[^a-z0-9_]/g, '');
    return clean.length >= 3 ? clean.slice(0, 15) : 'listener';
  }

  private mapSupabaseRowToProfile(row: any): UserProfileData {
    return {
      id: row.id,
      email: row.email || '',
      name: row.name || row.display_name || 'AURA Listener',
      displayName: row.display_name || row.name || 'AURA Listener',
      username: row.username || `listener_${row.id.slice(0, 4)}`,
      avatarUrl: row.avatar_url,
      bannerUrl: row.banner_url || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1200&q=80',
      bio: row.bio || '',
      favoriteGenres: Array.isArray(row.favorite_genres) ? row.favorite_genres : [],
      favoriteArtists: Array.isArray(row.favorite_artists) ? row.favorite_artists : [],
      isPrivate: Boolean(row.is_private),
      privacySettings: row.privacy_settings || {
        showListeningActivity: true,
        showTopArtists: true,
        showTopTracks: true,
        showLikedSongs: true,
        showPlaylists: true,
      },
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: row.updated_at || new Date().toISOString(),
    };
  }

  private createDefaultProfileFromAuth(authUser: any): UserProfileData {
    const baseUsername = this.generateBaseUsername(authUser.email, authUser.name);
    return {
      id: authUser.id || 'guest',
      email: authUser.email || '',
      name: authUser.name || 'AURA Listener',
      displayName: authUser.name || 'AURA Listener',
      username: `${baseUsername}_${(authUser.id || 'aura').slice(0, 4)}`,
      avatarUrl: authUser.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200',
      bannerUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1200&q=80',
      bio: 'Audiophile listener on AURA.',
      favoriteGenres: ['Lossless', 'Electronic', 'Ambient'],
      favoriteArtists: [],
      isPrivate: false,
      privacySettings: {
        showListeningActivity: true,
        showTopArtists: true,
        showTopTracks: true,
        showLikedSongs: true,
        showPlaylists: true,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  private getGuestProfile(): UserProfileData {
    return {
      id: 'guest',
      email: 'guest@aura.local',
      name: 'Guest Listener',
      displayName: 'Guest Listener',
      username: 'guest_listener',
      avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200',
      bannerUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1200&q=80',
      bio: 'Local session in guest mode. Sign in to synchronize your profile and listening identity.',
      favoriteGenres: ['Lossless', 'Spatial Audio'],
      favoriteArtists: [],
      isPrivate: false,
      privacySettings: {
        showListeningActivity: true,
        showTopArtists: true,
        showTopTracks: true,
        showLikedSongs: true,
        showPlaylists: true,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  private async cacheProfileLocally(userId: string, profile: UserProfileData): Promise<void> {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(`${PROFILE_CACHE_KEY_PREFIX}${userId}`, JSON.stringify(profile));
    } catch {}
  }

  private async getCachedProfileLocally(userId: string): Promise<UserProfileData | null> {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(`${PROFILE_CACHE_KEY_PREFIX}${userId}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private async cacheIdentityLocally(userId: string, identity: MusicIdentityData): Promise<void> {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(`${IDENTITY_CACHE_KEY_PREFIX}${userId}`, JSON.stringify(identity));
    } catch {}
  }

  private async getCachedIdentityLocally(userId: string): Promise<MusicIdentityData | null> {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(`${IDENTITY_CACHE_KEY_PREFIX}${userId}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private async invalidateIdentityCache(userId: string): Promise<void> {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(`${IDENTITY_CACHE_KEY_PREFIX}${userId}`);
    } catch {}
  }
}

export const userProfileService = UserProfileService.getInstance();
