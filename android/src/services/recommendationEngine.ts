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
import { resolveTrackLanguage, SUPPORTED_LANGUAGES, SupportedLanguage } from '../utils/languageHelper';
import { classifyTrackMood, TrackMood } from '../utils/moodHelper';

export class RecommendationEngine {
  private static instance: RecommendationEngine | null = null;
  private profileService: PreferenceProfileService;
  private cache: { key: string; timestamp: number; sections: PersonalizedSection[] } | null = null;
  private readonly CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes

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
   * Explicitly invalidates the recommendation cache (e.g. after like/unlike/skip/reset)
   */
  public invalidateCache(): void {
    this.cache = null;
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

    // 2b. Language Affinity
    let languageAffinity = 0;
    const trackLang = resolveTrackLanguage(candidate);
    if (trackLang !== 'unknown' && profile.languages && profile.languages[trackLang]) {
      const l = profile.languages[trackLang];
      languageAffinity = this.profileService.getDecayedAffinity(l.affinity, l.lastInteracted, now);
    }

    // 3. Track History Affinity & Explicit Likes
    let trackAffinity = 0;
    let recencyPenalty = 0;
    let explicitLikeBonus = 0;
    let skipPenalty = 0;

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

      // Explicit favorite signal
      if (t.liked) {
        explicitLikeBonus = 18;
      }

      // Measured skip dampening:
      // Reduces relevance for tracks repeatedly skipped, without treating every single skip as an absolute dislike.
      // Net skips subtracts completions so tracks user occasionally skips aren't permanently buried.
      if (t.skipCount > 0) {
        const netSkips = Math.max(0, t.skipCount - t.completedCount);
        skipPenalty = Math.min(18, netSkips * 3.5);
      }
    }

    if (candidate.isFavorite && explicitLikeBonus === 0) {
      explicitLikeBonus = 18;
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
      // Album match
      if (candidate.album && seedTrack.album && candidate.album.toLowerCase() === seedTrack.album.toLowerCase()) {
        audioFeatureMatch += 15;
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
    // If the track is unheard but belongs to a user's favored genre or artist, give a discovery bump
    let noveltyBonus = 0;
    const isUnheard = !profile.tracks[candidate.id] || profile.tracks[candidate.id].playCount === 0;
    if (isUnheard && (genreAffinity > 1.0 || artistAffinity > 1.0 || languageAffinity > 1.0)) {
      noveltyBonus = 12;
    }

    // Total composite score
    const totalScore =
      artistAffinity * 2.0 +
      genreAffinity * 1.5 +
      languageAffinity * 1.5 +
      trackAffinity * 1.8 +
      audioFeatureMatch +
      explicitLikeBonus +
      noveltyBonus -
      recencyPenalty -
      skipPenalty;

    return {
      track: candidate,
      score: totalScore,
      breakdown: {
        artistAffinity,
        genreAffinity,
        languageAffinity,
        trackAffinity,
        audioFeatureMatch,
        explicitLikeBonus,
        noveltyBonus,
        recencyPenalty,
        skipPenalty,
      },
    };
  }

  /**
   * Applies diversity constraints:
   * - Max N tracks per artist
   * - Max X% from any single genre
   * - Anti-consecutive artist constraint (avoids repeating same artist sequentially)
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

      // Anti-consecutive artist filter: reduce immediate adjacent repetition of same artist
      const lastArtist = result.length > 0 ? result[result.length - 1].artist : null;
      const isConsecutiveArtist =
        lastArtist && artist !== 'Unknown' && lastArtist.toLowerCase() === artist.toLowerCase();

      if (aCount < maxPerArtist && gCount < maxPerGenre && !isConsecutiveArtist) {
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
   * Generates dynamic, multi-language, mood-based, and personalized Home sections.
   * Enforces cross-section deduplication so songs are not repeated across different rows.
   */
  public generatePersonalizedSections(
    pool: Track[],
    currentPlayingTrack: Track | null = null,
    recentHistory: Track[] = [],
    forceRefresh = false
  ): PersonalizedSection[] {
    const profile = this.profileService.getProfile();
    const cleanPool = this.deduplicateTracks(pool);
    const currentId = currentPlayingTrack?.id || '';

    // Cache key based on pool length, current track ID, and profile update timestamp
    const cacheKey = `${cleanPool.length}_${currentId}_${profile.lastUpdated}`;
    const now = Date.now();
    if (
      !forceRefresh &&
      this.cache &&
      this.cache.key === cacheKey &&
      now - this.cache.timestamp < this.CACHE_TTL_MS
    ) {
      return this.cache.sections;
    }

    const hasHistory = this.profileService.hasSufficientHistory();
    const eligiblePool = cleanPool.filter((t) => t.id !== currentId);

    const sections: PersonalizedSection[] = [];
    // Track IDs already displayed on Home to avoid row-to-row duplicates
    const usedTrackIds = new Set<string>();

    // ─────────────────────────────────────────────────────────────
    // 1. RECENTLY PLAYED SECTION (Chronological real history)
    // ─────────────────────────────────────────────────────────────
    const validRecents = this.deduplicateTracks(recentHistory).filter((t) => t.id !== currentId);
    if (validRecents.length > 0) {
      sections.push({
        id: 'sec_recently_played',
        type: 'recently_played',
        title: 'Recently Played',
        subtitle: 'Pick up right where you left off',
        tracks: validRecents.slice(0, 15),
        confidence: 1.0,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // 2. MADE FOR YOU (Personalized blended ranking based on taste profile)
    // ─────────────────────────────────────────────────────────────
    if (hasHistory) {
      const scoredPool = eligiblePool.map((t) => this.scoreCandidate(t, null));
      scoredPool.sort((a, b) => b.score - a.score);

      const madeForYouTracks = this.diversify(scoredPool, {
        limit: 10,
        maxPerArtist: 2,
        maxGenreProportion: 0.4,
      });

      if (madeForYouTracks.length > 0) {
        madeForYouTracks.forEach((t) => usedTrackIds.add(t.id));
        sections.push({
          id: 'sec_made_for_you',
          type: 'made_for_you',
          title: 'Made for You',
          subtitle: 'Curated based on your listening habits, favorite artists & languages',
          tracks: madeForYouTracks,
          confidence: 0.95,
        });
      }
    } else {
      // Starter Made for You from catalog for new users
      const starterTracks = eligiblePool.slice(0, 10);
      starterTracks.forEach((t) => usedTrackIds.add(t.id));
      sections.push({
        id: 'sec_made_for_you',
        type: 'made_for_you',
        title: 'Made for You',
        subtitle: 'Popular audiophile recordings and global streams to start your journey',
        tracks: starterTracks,
        confidence: 0.6,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // 3. ACROSS LANGUAGES (Intelligently mixed cross-language discovery)
    // ─────────────────────────────────────────────────────────────
    const acrossLangSec = this.generateAcrossLanguagesSection(eligiblePool, usedTrackIds);
    if (acrossLangSec) {
      sections.push(acrossLangSec);
    }

    // ─────────────────────────────────────────────────────────────
    // 4. MOOD MIX (Romantic, Energetic, Chill, Emotional, Focus)
    // ─────────────────────────────────────────────────────────────
    const moodMixSec = this.generateMoodMixSection(eligiblePool, usedTrackIds);
    if (moodMixSec) {
      sections.push(moodMixSec);
    }

    // ─────────────────────────────────────────────────────────────
    // 5. DISCOVER ARTISTS (Related artists & composers with strict diversity)
    // ─────────────────────────────────────────────────────────────
    const discoverArtistsSec = this.generateDiscoverArtistsSection(eligiblePool, usedTrackIds);
    if (discoverArtistsSec) {
      sections.push(discoverArtistsSec);
    }

    // ─────────────────────────────────────────────────────────────
    // 6. TRENDING MUSIC (Real catalog popularity & new releases)
    // ─────────────────────────────────────────────────────────────
    const trendingSec = this.generateTrendingSection(eligiblePool, usedTrackIds);
    if (trendingSec) {
      sections.push(trendingSec);
    }

    this.cache = {
      key: cacheKey,
      timestamp: Date.now(),
      sections,
    };

    return sections;
  }

  /**
   * Generates the "Across Languages" section.
   * Blends Telugu, Tamil, Hindi, Malayalam, Kannada, Punjabi, and English.
   * When user history strongly favors a dominant language (>=60%), allocates
   * ~50-60% of the row to that language while keeping 40-50% for cross-language discovery.
   */
  public generateAcrossLanguagesSection(
    pool: Track[],
    usedTrackIds: Set<string>
  ): PersonalizedSection | null {
    const candidates = pool.filter((t) => !usedTrackIds.has(t.id));
    if (candidates.length === 0) return null;

    const langBuckets: Record<string, Track[]> = {
      Telugu: [],
      Tamil: [],
      Hindi: [],
      Malayalam: [],
      Kannada: [],
      Punjabi: [],
      English: [],
      unknown: [],
    };

    for (const t of candidates) {
      const l = resolveTrackLanguage(t);
      if (langBuckets[l]) {
        langBuckets[l].push(t);
      } else {
        langBuckets.unknown.push(t);
      }
    }

    const { dominantLanguage } = this.profileService.getLanguageDominance();
    const topLangs = this.profileService.getTopLanguages(4).map((x) => x.language);
    const selected: Track[] = [];
    const usedArtists = new Set<string>();

    const tryAddTrack = (track: Track): boolean => {
      if (!track || selected.some((s) => s.id === track.id)) return false;
      const artist = (track.artist || '').toLowerCase();
      if (artist && usedArtists.has(artist)) return false;
      selected.push(track);
      if (artist) usedArtists.add(artist);
      usedTrackIds.add(track.id);
      return true;
    };

    // If user's history strongly favors one language (e.g. >= 60% Telugu)
    if (dominantLanguage && langBuckets[dominantLanguage]?.length > 0) {
      const domPool = langBuckets[dominantLanguage];
      let addedDom = 0;
      for (const t of domPool) {
        if (addedDom >= 6) break;
        if (tryAddTrack(t)) addedDom++;
      }

      const otherLangs = SUPPORTED_LANGUAGES.filter(
        (l) => l !== dominantLanguage && l !== 'unknown'
      );
      let round = 0;
      while (selected.length < 12 && round < 4) {
        let addedThisRound = 0;
        for (const l of otherLangs) {
          if (selected.length >= 12) break;
          const bucket = langBuckets[l] || [];
          if (bucket.length > round) {
            if (tryAddTrack(bucket[round])) addedThisRound++;
          }
        }
        if (addedThisRound === 0) break;
        round++;
      }
    } else {
      // Balanced / multilingual preferences or onboarding
      const priorityOrder =
        topLangs.length > 0
          ? [
              ...topLangs,
              ...SUPPORTED_LANGUAGES.filter((l) => !topLangs.includes(l) && l !== 'unknown'),
            ]
          : ['Telugu', 'Tamil', 'Hindi', 'Malayalam', 'Kannada', 'English', 'Punjabi'];

      let round = 0;
      while (selected.length < 12 && round < 3) {
        let addedInRound = 0;
        for (const l of priorityOrder) {
          if (selected.length >= 12) break;
          const bucket = langBuckets[l] || [];
          if (bucket.length > round) {
            if (tryAddTrack(bucket[round])) addedInRound++;
          }
        }
        if (addedInRound === 0) break;
        round++;
      }
    }

    // If still below minimum, fill from remaining candidate pool
    if (selected.length < 3) {
      for (const t of candidates) {
        if (selected.length >= 10) break;
        tryAddTrack(t);
      }
    }

    if (selected.length === 0) return null;

    return {
      id: 'sec_across_languages',
      type: 'across_languages',
      title: 'Across Languages',
      subtitle: dominantLanguage
        ? `Top ${dominantLanguage} hits blended with multilingual discoveries`
        : 'Telugu, Tamil, Hindi, Malayalam, Kannada & English highlights',
      tracks: selected,
      confidence: 0.9,
    };
  }

  /**
   * Generates the "Mood Mix" section.
   * Groups candidates into romantic, energetic, chill, emotional, and focus.
   */
  public generateMoodMixSection(
    pool: Track[],
    usedTrackIds: Set<string>
  ): PersonalizedSection | null {
    const candidates = pool.filter((t) => !usedTrackIds.has(t.id));
    if (candidates.length === 0) return null;

    const moodBuckets: Record<TrackMood, Track[]> = {
      romantic: [],
      energetic: [],
      chill: [],
      emotional: [],
      focus: [],
    };

    for (const t of candidates) {
      const m = classifyTrackMood(t);
      if (m && moodBuckets[m]) {
        moodBuckets[m].push(t);
      }
    }

    const totalMoodTracks = Object.values(moodBuckets).reduce((sum, b) => sum + b.length, 0);
    if (totalMoodTracks < 3) return null;

    const selected: Track[] = [];
    const usedArtists = new Set<string>();

    const tryAddTrack = (track: Track): boolean => {
      if (!track || selected.some((s) => s.id === track.id)) return false;
      const artist = (track.artist || '').toLowerCase();
      if (artist && usedArtists.has(artist)) return false;
      selected.push(track);
      if (artist) usedArtists.add(artist);
      usedTrackIds.add(track.id);
      return true;
    };

    const moods: TrackMood[] = ['romantic', 'energetic', 'chill', 'emotional', 'focus'];
    let round = 0;
    while (selected.length < 10 && round < 3) {
      let addedThisRound = 0;
      for (const m of moods) {
        if (selected.length >= 10) break;
        const bucket = moodBuckets[m];
        if (bucket.length > round) {
          if (tryAddTrack(bucket[round])) addedThisRound++;
        }
      }
      if (addedThisRound === 0) break;
      round++;
    }

    if (selected.length < 3) return null;

    return {
      id: 'sec_mood_mix',
      type: 'mood_mix',
      title: 'Mood Mix',
      subtitle: 'Dynamic selections tuned for romance, energy, focus & chill',
      tracks: selected,
      confidence: 0.85,
    };
  }

  /**
   * Generates the "Discover Artists" section.
   * Focuses on unheard or related artists in user's preferred genres/languages.
   */
  public generateDiscoverArtistsSection(
    pool: Track[],
    usedTrackIds: Set<string>
  ): PersonalizedSection | null {
    const candidates = pool.filter((t) => !usedTrackIds.has(t.id));
    if (candidates.length === 0) return null;

    const profile = this.profileService.getProfile();
    const knownArtists = new Set(Object.keys(profile.artists || {}).map((a) => a.toLowerCase()));
    const topGenres = new Set(
      this.profileService.getTopGenres(4).map((g) => g.genre.toLowerCase())
    );

    const scored = candidates.map((t) => {
      const art = (t.artist || '').toLowerCase();
      const gen = (t.genre || '').toLowerCase();
      let score = 0;
      if (!knownArtists.has(art)) score += 20;
      if (topGenres.has(gen)) score += 15;
      if (t.artwork) score += 5;
      return { track: t, score };
    });
    scored.sort((a, b) => b.score - a.score);

    const selected: Track[] = [];
    const usedArtists = new Set<string>();

    for (const item of scored) {
      if (selected.length >= 10) break;
      const t = item.track;
      const artist = (t.artist || '').toLowerCase();
      if (!usedArtists.has(artist)) {
        selected.push(t);
        usedArtists.add(artist);
        usedTrackIds.add(t.id);
      }
    }

    if (selected.length < 3) return null;

    return {
      id: 'sec_discover_artists',
      type: 'discover_artists',
      title: 'Discover Artists',
      subtitle: 'Distinct voices and related composers curated for variety',
      tracks: selected,
      confidence: 0.88,
    };
  }

  /**
   * Generates the "Trending Music" section.
   * Uses genuine popularity metrics from the provider catalog without repeats.
   */
  public generateTrendingSection(
    pool: Track[],
    usedTrackIds: Set<string>
  ): PersonalizedSection | null {
    const candidates = pool.filter((t) => !usedTrackIds.has(t.id));
    if (candidates.length === 0) return null;

    const sorted = [...candidates].sort((a, b) => (b.playCount || 0) - (a.playCount || 0));

    const selected: Track[] = [];

    for (const t of sorted) {
      if (selected.length >= 10) break;
      const artist = (t.artist || '').toLowerCase();
      const count = selected.filter((s) => (s.artist || '').toLowerCase() === artist).length;
      if (count < 2) {
        selected.push(t);
        usedTrackIds.add(t.id);
      }
    }

    if (selected.length === 0) return null;

    return {
      id: 'sec_trending',
      type: 'trending',
      title: 'Trending Music',
      subtitle: 'Popular global chart-toppers and recent catalog releases',
      tracks: selected,
      confidence: 0.85,
    };
  }

  /**
   * Generates 4 personalized Daily Mixes with cross-mix deduplication:
   * Daily Mix 1: High Energy & Uptempo
   * Daily Mix 2: Chill, Acoustic & Focus
   * Daily Mix 3: Melodic & Romantic
   * Daily Mix 4: Multilingual & Catalog Discovery
   * Provides deterministic fallback to candidate pool when history is empty.
   */
  public generateDailyMixes(pool: Track[]): DailyMix[] {
    const cleanPool = this.deduplicateTracks(pool);
    if (cleanPool.length === 0) return [];

    const usedAcrossMixes = new Set<string>();

    const tryAddTracks = (candidates: Track[], limit = 6): Track[] => {
      const added: Track[] = [];
      for (const t of candidates) {
        if (added.length >= limit) break;
        if (!usedAcrossMixes.has(t.id)) {
          added.push(t);
          usedAcrossMixes.add(t.id);
        }
      }
      return added;
    };

    // Category 1: Energy (High BPM or energetic mood)
    const energyCandidates = cleanPool.filter(
      (t) => classifyTrackMood(t) === 'energetic' || (t.bpm && t.bpm >= 120)
    );
    const energyTracks = tryAddTracks(energyCandidates, 6);

    // Category 2: Chill / Focus (chill or focus mood)
    const chillCandidates = cleanPool.filter(
      (t) => classifyTrackMood(t) === 'chill' || classifyTrackMood(t) === 'focus'
    );
    const chillTracks = tryAddTracks(chillCandidates, 6);

    // Category 3: Romantic / Melodic
    const romanticCandidates = cleanPool.filter(
      (t) => classifyTrackMood(t) === 'romantic' || classifyTrackMood(t) === 'emotional'
    );
    const romanticTracks = tryAddTracks(romanticCandidates, 6);

    // Category 4: Multilingual & Discovery
    const discoveryCandidates = cleanPool.filter(
      (t) => resolveTrackLanguage(t) !== 'unknown'
    );
    const discoveryTracks = tryAddTracks(discoveryCandidates, 6);

    // Fill any mix that has 0 tracks from remaining unallocated tracks in cleanPool
    const fillMixIfEmpty = (mixTracks: Track[]): Track[] => {
      if (mixTracks.length > 0) return mixTracks;
      for (const t of cleanPool) {
        if (!usedAcrossMixes.has(t.id)) {
          mixTracks.push(t);
          usedAcrossMixes.add(t.id);
          if (mixTracks.length >= 4) break;
        }
      }
      return mixTracks;
    };

    const finalEnergy = fillMixIfEmpty(energyTracks);
    const finalChill = fillMixIfEmpty(chillTracks);
    const finalRomantic = fillMixIfEmpty(romanticTracks);
    const finalDiscovery = fillMixIfEmpty(discoveryTracks);

    const mixes: DailyMix[] = [
      {
        id: 'mix_energy',
        title: 'Daily Mix 1',
        subtitle: 'High Energy & Fast BPM',
        accentColor: '#f97316',
        category: 'energy',
        tracks: finalEnergy,
      },
      {
        id: 'mix_chill',
        title: 'Daily Mix 2',
        subtitle: 'Chill, Ambient & Relax',
        accentColor: '#10b981',
        category: 'chill',
        tracks: finalChill,
      },
      {
        id: 'mix_romantic',
        title: 'Daily Mix 3',
        subtitle: 'Romance & Melodies',
        accentColor: '#f43f5e',
        category: 'romantic',
        tracks: finalRomantic,
      },
      {
        id: 'mix_discovery',
        title: 'Daily Mix 4',
        subtitle: 'Cross-Language Hits',
        accentColor: '#00e5ff',
        category: 'discovery',
        tracks: finalDiscovery,
      },
    ];

    return mixes.filter((m) => m.tracks.length > 0);
  }
}

export interface DailyMix {
  id: string;
  title: string;
  subtitle: string;
  accentColor: string;
  category: 'energy' | 'chill' | 'romantic' | 'discovery';
  tracks: Track[];
}

export const recommendationEngine = RecommendationEngine.getInstance();
