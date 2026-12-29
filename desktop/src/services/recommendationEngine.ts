/**
 * Hybrid Recommendation Engine
 *
 * Implements a multi-factor recommendation pipeline:
 * 1. Candidate Generation (local tracks, online catalog, seed tracks)
 * 2. Feature Extraction (genre, artist, bpm, mood, play history)
 * 3. Personalized Scoring (decayed affinity, content similarity, novelty bonus, repetition penalty)
 * 4. Diversity Enforcement (artist caps, genre anti-monoculture)
 * 5. Deterministic Section Assembly
 */

import { Track } from '../types/audio';
import {
  PersonalizedSection,
  RecommendationSectionType,
  RecommendedArtist,
  ScoredTrack,
  CandidateGenerationOptions,
} from '../types/recommendation';
import { preferenceProfileService, PreferenceProfileService } from './preferenceProfile.service';

export class RecommendationEngine {
  private static instance: RecommendationEngine | null = null;
  private profileService: PreferenceProfileService;

  public constructor(profileService = preferenceProfileService) {
    this.profileService = profileService;
  }

  public static getInstance(): RecommendationEngine {
    if (!RecommendationEngine.instance) {
      RecommendationEngine.instance = new RecommendationEngine();
    }
    return RecommendationEngine.instance;
  }

  /**
   * Normalizes strings for deduplication
   */
  public normalizeKey(title?: string, artist?: string): string {
    const t = (title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const a = (artist || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return `${t}__${a}`;
  }

  /**
   * Deduplicates tracks by normalized title + artist and ID
   */
  public deduplicateTracks(tracks: Track[]): Track[] {
    const seen = new Set<string>();
    return tracks.filter((t) => {
      if (!t || !t.id) return false;
      const key = this.normalizeKey(t.title, t.artist);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Scores a single candidate track against the user's preference profile and optional seed
   */
  public scoreCandidate(
    candidate: Track,
    seedTrack: Track | null = null,
    now = Date.now()
  ): ScoredTrack {
    const profile = this.profileService.getProfile();
    const artistName = candidate.artist || '';
    const genre = candidate.genre || '';

    // 1. Artist Affinity
    let artistAffinity = 0;
    if (artistName && profile.artists[artistName]) {
      const a = profile.artists[artistName];
      artistAffinity = this.profileService.getDecayedAffinity(a.affinity, a.lastInteracted, now);
    }

    // 2. Genre Affinity
    let genreAffinity = 0;
    if (genre && profile.genres[genre]) {
      const g = profile.genres[genre];
      genreAffinity = this.profileService.getDecayedAffinity(g.affinity, g.lastInteracted, now);
    }

    // 3. Track History Affinity
    let trackAffinity = 0;
    let recencyPenalty = 0;
    if (profile.tracks[candidate.id]) {
      const t = profile.tracks[candidate.id];
      trackAffinity = this.profileService.getDecayedAffinity(t.affinity, t.lastInteracted, now);

      // Repetition cooldown: played within last 2 hours
      const hoursSince = (now - t.lastInteracted) / (1000 * 60 * 60);
      if (hoursSince < 2) {
        recencyPenalty = 15;
      } else if (hoursSince < 24 && t.completedCount > 0) {
        recencyPenalty = 8;
      }
    }

    // 4. Content-Based Feature Similarity (against seed track or preferred audio features)
    let audioFeatureMatch = 0;
    if (seedTrack) {
      if (candidate.genre && seedTrack.genre && candidate.genre.toLowerCase() === seedTrack.genre.toLowerCase()) {
        audioFeatureMatch += 25;
      }
      if (candidate.artist && seedTrack.artist && candidate.artist.toLowerCase() === seedTrack.artist.toLowerCase()) {
        audioFeatureMatch += 35;
      }
      // BPM proximity check if available
      if (candidate.bpm && seedTrack.bpm) {
        const bpmDiff = Math.abs(candidate.bpm - seedTrack.bpm);
        audioFeatureMatch += Math.max(0, 15 - bpmDiff);
      }
      // Mood match
      if (candidate.mood && seedTrack.mood && candidate.mood.toLowerCase() === seedTrack.mood.toLowerCase()) {
        audioFeatureMatch += 15;
      }
    } else {
      // General profile audio features match
      if (candidate.bpm && profile.audioFeatures.avgBpm) {
        const diff = Math.abs(candidate.bpm - profile.audioFeatures.avgBpm);
        audioFeatureMatch += Math.max(0, 10 - diff);
      }
      if (candidate.mood && profile.audioFeatures.preferredMoods[candidate.mood]) {
        audioFeatureMatch += Math.min(15, profile.audioFeatures.preferredMoods[candidate.mood] * 3);
      }
    }

    // 5. Exploration & Novelty Bonus
    // If the track is unheard but belongs to a user's favored genre, give a discovery bump
    let noveltyBonus = 0;
    const isUnheard = !profile.tracks[candidate.id] || profile.tracks[candidate.id].playCount === 0;
    if (isUnheard && genreAffinity > 1.0) {
      noveltyBonus = 12;
    }

    // Total composite score
    const totalScore =
      artistAffinity * 2.0 +
      genreAffinity * 1.5 +
      trackAffinity * 1.8 +
      audioFeatureMatch +
      noveltyBonus -
      recencyPenalty;

    return {
      track: candidate,
      score: totalScore,
      breakdown: {
        artistAffinity,
        genreAffinity,
        trackAffinity,
        audioFeatureMatch,
        noveltyBonus,
        recencyPenalty,
      },
    };
  }

  /**
   * Applies diversity constraints:
   * - Max N tracks per artist
   * - Max X% from any single genre
   */
  public diversify(
    scoredTracks: ScoredTrack[],
    options: CandidateGenerationOptions = {}
  ): Track[] {
    const limit = options.limit || 10;
    const maxPerArtist = options.maxPerArtist || 2;
    const maxGenreProportion = options.maxGenreProportion || 0.4;
    const maxPerGenre = Math.max(2, Math.ceil(limit * maxGenreProportion));

    const result: Track[] = [];
    const artistCounts: Record<string, number> = {};
    const genreCounts: Record<string, number> = {};
    const deferred: Track[] = [];

    for (const item of scoredTracks) {
      if (result.length >= limit) break;
      const t = item.track;
      const artist = t.artist || 'Unknown';
      const genre = t.genre || 'Other';

      const aCount = artistCounts[artist] || 0;
      const gCount = genreCounts[genre] || 0;

      if (aCount < maxPerArtist && gCount < maxPerGenre) {
        result.push(t);
        artistCounts[artist] = aCount + 1;
        genreCounts[genre] = gCount + 1;
      } else {
        deferred.push(t);
      }
    }

    // Fill any remaining slots up to limit if diversity was too strict
    if (result.length < limit) {
      for (const t of deferred) {
        if (result.length >= limit) break;
        if (!result.includes(t)) {
          result.push(t);
        }
      }
    }

    return result;
  }

  /**
   * Main recommendation generation function:
   * Takes available candidate pool and builds all personalized sections.
   */
  public generatePersonalizedSections(
    pool: Track[],
    currentPlayingTrack: Track | null = null,
    recentHistory: Track[] = []
  ): PersonalizedSection[] {
    const profile = this.profileService.getProfile();
    const hasHistory = this.profileService.hasSufficientHistory();
    const cleanPool = this.deduplicateTracks(pool);

    const currentId = currentPlayingTrack?.id;
    const eligiblePool = cleanPool.filter((t) => t.id !== currentId);

    const sections: PersonalizedSection[] = [];

    // ─────────────────────────────────────────────────────────────
    // 1. RECENTLY PLAYED SECTION (Chronological real history, separate)
    // ─────────────────────────────────────────────────────────────
    const validRecents = this.deduplicateTracks(recentHistory).filter((t) => t.id !== currentId);
    if (validRecents.length > 0) {
      sections.push({
        id: 'sec_recently_played',
        type: 'recently_played',
        title: 'Recently Played',
        subtitle: 'Pick up right where you left off',
        tracks: validRecents.slice(0, 10),
        confidence: 1.0,
      });
    }

    // If new user with no history, return authentic onboarding sections
    if (!hasHistory) {
      sections.push({
        id: 'sec_starter_trending',
        type: 'made_for_you',
        title: 'Trending on AURA',
        subtitle: 'Popular audiophile recordings and global streams to start your journey',
        tracks: eligiblePool.slice(0, 10),
        confidence: 0.5,
      });

      sections.push({
        id: 'sec_starter_explore',
        type: 'continue_exploring',
        title: 'Discover Fresh Sounds',
        subtitle: 'Listen to tracks to generate your personalized Daily Mixes',
        tracks: eligiblePool.slice(10, 20),
        confidence: 0.5,
      });

      return sections;
    }

    // ─────────────────────────────────────────────────────────────
    // 2. MADE FOR YOU (Personalized blended ranking)
    // ─────────────────────────────────────────────────────────────
    const scoredPool = eligiblePool.map((t) => this.scoreCandidate(t, null));
    scoredPool.sort((a, b) => b.score - a.score);

    const madeForYouTracks = this.diversify(scoredPool, {
      limit: 10,
      maxPerArtist: 2,
      maxGenreProportion: 0.4,
    });

    if (madeForYouTracks.length > 0) {
      sections.push({
        id: 'sec_made_for_you',
        type: 'made_for_you',
        title: 'Made for You',
        subtitle: 'Curated based on your favorite artists, genres, and listening habits',
        tracks: madeForYouTracks,
        confidence: 0.95,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // 3. BECAUSE YOU LISTENED TO... (Content-based seed recommendation)
    // ─────────────────────────────────────────────────────────────
    // Find top seed track: highest completed or liked track
    let seedTrack: Track | null = null;
    const completedTracks = Object.values(profile.tracks)
      .filter((t) => t.completedCount > 0 || t.liked)
      .sort((a, b) => b.affinity - a.affinity);

    if (completedTracks.length > 0) {
      const topSeedId = completedTracks[0].trackId;
      seedTrack = cleanPool.find((t) => t.id === topSeedId) || null;
    }

    if (!seedTrack && validRecents.length > 0) {
      seedTrack = validRecents[0];
    }

    if (seedTrack) {
      const seedScored = eligiblePool
        .filter((t) => t.id !== seedTrack?.id)
        .map((t) => this.scoreCandidate(t, seedTrack));
      seedScored.sort((a, b) => b.score - a.score);

      const similarTracks = this.diversify(seedScored, {
        limit: 8,
        maxPerArtist: 2,
        maxGenreProportion: 0.5,
      });

      if (similarTracks.length > 0) {
        sections.push({
          id: 'sec_similar_seed',
          type: 'similar_seed',
          title: `Similar to "${seedTrack.title}"`,
          subtitle: `Because you enjoyed ${seedTrack.artist} (${seedTrack.genre || 'Soundtrack'})`,
          tracks: similarTracks,
          seedTrack,
          confidence: 0.9,
          reason: `Acoustic and genre match to "${seedTrack.title}"`,
        });
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 4. YOUR FREQUENT ARTISTS
    // ─────────────────────────────────────────────────────────────
    const topArtists = this.profileService.getTopArtists(5);
    if (topArtists.length > 0) {
      const artistCards: RecommendedArtist[] = topArtists.map((a) => {
        const artistTracks = cleanPool.filter((t) => t.artist?.toLowerCase() === a.artistName.toLowerCase());
        const sample = artistTracks[0];
        return {
          name: a.artistName,
          playCount: a.playCount,
          affinityScore: Math.round(a.score),
          avatar: sample?.artwork || sample?.artworkUrl,
          genre: sample?.genre,
          topTracks: artistTracks.slice(0, 3),
        };
      });

      sections.push({
        id: 'sec_frequent_artists',
        type: 'frequent_artists',
        title: 'Your Frequent Artists',
        subtitle: 'Creators you keep coming back to',
        tracks: [],
        artists: artistCards,
        confidence: 0.95,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // 5. DISCOVER ARTISTS (Exploration & Unheard Artists)
    // ─────────────────────────────────────────────────────────────
    const topGenres = this.profileService.getTopGenres(3);
    const topGenreNames = new Set(topGenres.map((g) => g.genre.toLowerCase()));

    // Filter artists with 0 plays in profile whose tracks belong to user's favorite genres
    const knownArtistNames = new Set(Object.keys(profile.artists).map((a) => a.toLowerCase()));
    const discoveryCandidates = eligiblePool.filter((t) => {
      const isKnown = knownArtistNames.has((t.artist || '').toLowerCase());
      const isFavGenre = topGenreNames.has((t.genre || '').toLowerCase());
      return !isKnown && isFavGenre;
    });

    if (discoveryCandidates.length >= 4) {
      const discoveryScored = discoveryCandidates.map((t) => this.scoreCandidate(t, null));
      discoveryScored.sort((a, b) => b.score - a.score);
      const discoverTracks = this.diversify(discoveryScored, {
        limit: 8,
        maxPerArtist: 1,
      });

      if (discoverTracks.length > 0) {
        sections.push({
          id: 'sec_discover_artists',
          type: 'discover_artists',
          title: 'Discover New Artists',
          subtitle: 'Fresh voices in your favorite genres you haven’t heard yet',
          tracks: discoverTracks,
          confidence: 0.85,
        });
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 6. CONTINUE EXPLORING (Secondary & Branching Genres)
    // ─────────────────────────────────────────────────────────────
    const secondaryScored = eligiblePool
      .filter((t) => !madeForYouTracks.some((m) => m.id === t.id))
      .map((t) => this.scoreCandidate(t, null));
    secondaryScored.sort((a, b) => b.score - a.score);

    const exploreTracks = this.diversify(secondaryScored.reverse().slice(0, 20), {
      limit: 8,
      maxPerArtist: 2,
      maxGenreProportion: 0.5,
    });

    if (exploreTracks.length > 0) {
      sections.push({
        id: 'sec_continue_exploring',
        type: 'continue_exploring',
        title: 'Continue Exploring',
        subtitle: 'Branch out into adjacent rhythms and textures',
        tracks: exploreTracks,
        confidence: 0.8,
      });
    }

    return sections;
  }
}

export const recommendationEngine = RecommendationEngine.getInstance();
