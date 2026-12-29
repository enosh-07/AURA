/**
 * Preference Profile Service
 *
 * Maintains a local-first, durable user taste profile that evolves smoothly
 * with recency decay, confidence-weighted skips, and multi-factor affinity scoring.
 */

import {
  PreferenceProfile,
  GenreAffinity,
  ArtistAffinity,
  TrackAffinity,
  AudioFeaturesProfile,
  ListeningEvent,
} from '../types/recommendation';
import { idbService } from './idbStorage';

const PROFILE_VERSION = 1;
const HALF_LIFE_DAYS = 14;
const HALF_LIFE_MS = HALF_LIFE_DAYS * 24 * 60 * 60 * 1000;

export class PreferenceProfileService {
  private static instance: PreferenceProfileService | null = null;
  private profile: PreferenceProfile;
  private isLoaded = false;
  private saveTimeout: any = null;

  private constructor() {
    this.profile = this.createEmptyProfile();
  }

  public static getInstance(): PreferenceProfileService {
    if (!PreferenceProfileService.instance) {
      PreferenceProfileService.instance = new PreferenceProfileService();
    }
    return PreferenceProfileService.instance;
  }

  private createEmptyProfile(): PreferenceProfile {
    return {
      genres: {},
      artists: {},
      tracks: {},
      audioFeatures: {
        avgBpm: null,
        avgEnergy: null,
        preferredMoods: {},
        sampleCount: 0,
      },
      totalListens: 0,
      totalCompleted: 0,
      totalSkipped: 0,
      totalMinutes: 0,
      lastUpdated: Date.now(),
      version: PROFILE_VERSION,
    };
  }

  public async initialize(force = false): Promise<PreferenceProfile> {
    if (this.isLoaded && !force) return this.profile;

    try {
      const persisted = await idbService.getPreferenceProfile<PreferenceProfile>();
      if (persisted && persisted.version === PROFILE_VERSION) {
        this.profile = persisted;
      } else {
        this.profile = this.createEmptyProfile();
      }
    } catch {
      this.profile = this.createEmptyProfile();
    }

    this.isLoaded = true;
    return this.profile;
  }

  public getProfile(): PreferenceProfile {
    return this.profile;
  }

  /**
   * Recency decay calculation: calculates time-attenuated weight using exponential half-life.
   */
  public getDecayedAffinity(baseAffinity: number, lastInteracted: number, now = Date.now()): number {
    const elapsedMs = Math.max(0, now - lastInteracted);
    const decayFactor = Math.pow(0.5, elapsedMs / HALF_LIFE_MS);
    return baseAffinity * decayFactor;
  }

  /**
   * Processes an incoming listening event and updates the profile in real-time.
   */
  public processEvent(event: ListeningEvent): PreferenceProfile {
    const now = event.timestamp || Date.now();
    const meta = event.metadata;
    const trackId = event.trackId;
    const artistName = meta.artist;
    const genre = meta.genre;

    // Track affinity record
    if (!this.profile.tracks[trackId]) {
      this.profile.tracks[trackId] = {
        trackId,
        title: meta.title,
        artist: artistName,
        genre,
        affinity: 0,
        lastInteracted: now,
        playCount: 0,
        completedCount: 0,
        skipCount: 0,
      };
    }
    const tRec = this.profile.tracks[trackId];

    // Artist affinity record
    if (artistName && !this.profile.artists[artistName]) {
      this.profile.artists[artistName] = {
        artistId: meta.artistId,
        artistName,
        affinity: 0,
        lastInteracted: now,
        playCount: 0,
        completedCount: 0,
        skipCount: 0,
      };
    }
    const aRec = artistName ? this.profile.artists[artistName] : null;

    // Genre affinity record
    if (genre && !this.profile.genres[genre]) {
      this.profile.genres[genre] = {
        genre,
        affinity: 0,
        lastInteracted: now,
        playCount: 0,
        completedCount: 0,
        skipCount: 0,
      };
    }
    const gRec = genre ? this.profile.genres[genre] : null;

    // Compute deltas based on event type
    let trackDelta = 0;
    let artistDelta = 0;
    let genreDelta = 0;

    switch (event.type) {
      case 'track_start':
        tRec.playCount++;
        if (aRec) aRec.playCount++;
        if (gRec) gRec.playCount++;
        this.profile.totalListens++;
        // Very subtle engagement bump
        trackDelta += 0.2;
        artistDelta += 0.1;
        genreDelta += 0.1;
        break;

      case 'playback_progress':
        // Progress milestone (e.g. passed 50%)
        trackDelta += 1.0;
        artistDelta += 0.8;
        genreDelta += 0.5;
        this.profile.totalMinutes += Math.round(event.positionSec / 60);
        break;

      case 'track_complete':
        tRec.completedCount++;
        if (aRec) aRec.completedCount++;
        if (gRec) gRec.completedCount++;
        this.profile.totalCompleted++;
        trackDelta += 2.5;
        artistDelta += 2.0;
        genreDelta += 1.5;
        this.profile.totalMinutes += Math.round(event.durationSec / 60);
        break;

      case 'track_replay':
        tRec.playCount++;
        if (aRec) aRec.playCount++;
        if (gRec) gRec.playCount++;
        this.profile.totalListens++;
        trackDelta += 3.0; // High signal for repeats
        artistDelta += 2.0;
        genreDelta += 1.0;
        break;

      case 'track_like':
        tRec.liked = true;
        trackDelta += 5.0; // Strongest affirmative signal
        artistDelta += 3.5;
        genreDelta += 2.5;
        break;

      case 'track_unlike':
        tRec.liked = false;
        trackDelta -= 3.0;
        artistDelta -= 1.5;
        genreDelta -= 1.0;
        break;

      case 'playlist_add':
        tRec.inPlaylist = true;
        trackDelta += 3.0;
        artistDelta += 1.5;
        genreDelta += 1.0;
        break;

      case 'playlist_remove':
        tRec.inPlaylist = false;
        trackDelta -= 1.0;
        break;

      case 'track_skip': {
        tRec.skipCount++;
        if (aRec) aRec.skipCount++;
        if (gRec) gRec.skipCount++;
        this.profile.totalSkipped++;

        // Confidence-aware skip weighting
        // Less than 5s is likely accidental or fast queue scanning -> minimal penalty
        if (event.positionSec < 5) {
          trackDelta -= 0.2;
          artistDelta -= 0.1;
          genreDelta -= 0.05;
        } else if (event.positionSec < 30) {
          // Intentional skip in early phase -> moderate dislike
          trackDelta -= 0.8;
          artistDelta -= 0.4;
          genreDelta -= 0.2;
        } else {
          // Late skip (>30s) -> listener enjoyed a portion, mild penalty
          trackDelta -= 0.3;
          artistDelta -= 0.1;
          genreDelta -= 0.05;
        }
        break;
      }
    }

    // Apply deltas with clamp bounds [-10, 50]
    tRec.affinity = Math.max(-10, Math.min(50, tRec.affinity + trackDelta));
    tRec.lastInteracted = now;

    if (aRec) {
      aRec.affinity = Math.max(-10, Math.min(50, aRec.affinity + artistDelta));
      aRec.lastInteracted = now;
    }

    if (gRec) {
      gRec.affinity = Math.max(-10, Math.min(50, gRec.affinity + genreDelta));
      gRec.lastInteracted = now;
    }

    // Update audio features if available on track
    if (meta.bpm && meta.bpm > 0) {
      const prevBpm = this.profile.audioFeatures.avgBpm || meta.bpm;
      const count = this.profile.audioFeatures.sampleCount;
      this.profile.audioFeatures.avgBpm = Math.round((prevBpm * count + meta.bpm) / (count + 1));
      this.profile.audioFeatures.sampleCount = count + 1;
    }

    if (meta.mood) {
      const moodCount = this.profile.audioFeatures.preferredMoods[meta.mood] || 0;
      this.profile.audioFeatures.preferredMoods[meta.mood] = moodCount + 1;
    }

    this.profile.lastUpdated = now;
    this.scheduleSave();
    return this.profile;
  }

  private scheduleSave(): void {
    if (this.saveTimeout) clearTimeout(this.saveTimeout);
    this.saveTimeout = setTimeout(() => {
      idbService.savePreferenceProfile(this.profile).catch(() => {});
    }, 500);
  }

  public async flushSave(): Promise<void> {
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
    }
    await idbService.savePreferenceProfile(this.profile);
  }

  /**
   * Resets the entire preference profile and clears listening history
   */
  public async resetProfile(): Promise<void> {
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
    }
    this.profile = this.createEmptyProfile();
    await idbService.clearPersonalizationData();
  }

  /**
   * Directly incorporates explicit favorite genres and artists from the user's profile
   * into taste weights to refine recommendation generation.
   */
  public applyUserProfilePreferences(favoriteGenres: string[], favoriteArtists: string[]): void {
    const now = Date.now();
    for (const genre of favoriteGenres) {
      if (!this.profile.genres[genre]) {
        this.profile.genres[genre] = {
          genre,
          affinity: 15.0,
          lastInteracted: now,
          playCount: 0,
          completedCount: 0,
          skipCount: 0,
        };
      } else {
        this.profile.genres[genre].affinity = Math.max(this.profile.genres[genre].affinity, 15.0);
        this.profile.genres[genre].lastInteracted = now;
      }
    }
    for (const artist of favoriteArtists) {
      if (!this.profile.artists[artist]) {
        this.profile.artists[artist] = {
          artistName: artist,
          affinity: 20.0,
          lastInteracted: now,
          playCount: 0,
          completedCount: 0,
          skipCount: 0,
        };
      } else {
        this.profile.artists[artist].affinity = Math.max(this.profile.artists[artist].affinity, 20.0);
        this.profile.artists[artist].lastInteracted = now;
      }
    }
    this.profile.lastUpdated = now;
    this.scheduleSave();
  }

  /**
   * Returns top user genres sorted by decayed affinity
   */
  public getTopGenres(limit = 5): Array<{ genre: string; score: number }> {
    const now = Date.now();
    return Object.values(this.profile.genres)
      .map((g) => ({
        genre: g.genre,
        score: this.getDecayedAffinity(g.affinity, g.lastInteracted, now),
      }))
      .filter((g) => g.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  /**
   * Returns top user artists sorted by decayed affinity
   */
  public getTopArtists(limit = 6): Array<{ artistName: string; score: number; playCount: number }> {
    const now = Date.now();
    return Object.values(this.profile.artists)
      .map((a) => ({
        artistName: a.artistName,
        score: this.getDecayedAffinity(a.affinity, a.lastInteracted, now),
        playCount: a.playCount,
      }))
      .filter((a) => a.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  /**
   * Checks whether the user has sufficient listening history for personalization
   */
  public hasSufficientHistory(): boolean {
    const hasLikes = Object.values(this.profile.tracks).some((t) => t.liked);
    return (
      hasLikes ||
      this.profile.totalCompleted >= 1 ||
      this.profile.totalListens >= 3 ||
      Object.keys(this.profile.tracks).length >= 2
    );
  }
}

export const preferenceProfileService = PreferenceProfileService.getInstance();
