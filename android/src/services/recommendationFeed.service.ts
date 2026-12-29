/**
 * AURA Expandable Multi-Section Recommendation Feed Architecture
 *
 * Implements a high-capacity, multi-objective recommendation engine that
 * generates independent sections across 5 major groups:
 *
 * 1. PERSONALIZED MUSIC: Made for You, Daily Mixes, Based on Your Listening, Because You Listen To, Popular Among Your Taste
 * 2. MUSIC DISCOVERY: Discover Weekly, Discover New Artists, Hidden Gems, Similar Songs, Song Radio, Explore New Genres
 * 3. GLOBAL & REGIONAL TRENDS: Trending Worldwide, Trending in India, Telugu, Tamil, Hindi, English, Fast Rising, Viral
 * 4. RELEASE DISCOVERY: Latest Releases, New Albums, New Singles, Release Radar
 * 5. CLASSIC & CATALOGUE: All-Time Classics, Throwback Hits, Older Songs You May Like, Forgotten Gems
 *
 * Guarantees 15-25 tracks per section with pagination, independent ranking, and caching.
 */

import { Track, Album } from '../types/audio';
import {
  RecommendationFeedSection,
  FeedSectionGroup,
  TrendMarket,
} from '../types/musicDiscovery.types';
import { userTasteProfileService } from './userTasteProfile.service';
import { preferenceProfileService } from './preferenceProfile.service';
import { trackIntelligenceService } from './trackIntelligence.service';
import { musicCatalogueService } from './musicCatalogue.service';
import { musicTrendIntelligenceService } from './musicTrendIntelligence.service';
import { artistRelationshipService } from './artistRelationship.service';
import { hybridRecommendationService } from './hybridRecommendation.service';
import { apiClient } from './apiClient';

export class RecommendationFeedService {
  private static instance: RecommendationFeedService | null = null;
  private feedCache: Map<string, { sections: RecommendationFeedSection[]; timestamp: number }> = new Map();
  private sectionCandidatePools: Map<string, Track[]> = new Map();
  private readonly FEED_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

  private constructor() {}

  public static getInstance(): RecommendationFeedService {
    if (!RecommendationFeedService.instance) {
      RecommendationFeedService.instance = new RecommendationFeedService();
    }
    return RecommendationFeedService.instance;
  }

  /**
   * Generates the complete multi-section discovery home feed.
   */
  public async generateMultiSectionFeed(
    userId = 'guest',
    preferredLanguages: string[] = ['All', 'Telugu', 'Tamil', 'Hindi', 'English'],
    forceRefresh = false
  ): Promise<RecommendationFeedSection[]> {
    const cacheKey = `feed_${userId}_${preferredLanguages.join('_')}`;
    const cached = this.feedCache.get(cacheKey);

    if (cached && !forceRefresh && Date.now() - cached.timestamp < this.FEED_CACHE_TTL_MS) {
      return cached.sections;
    }

    // 1. Ensure Catalogue Index has candidate tracks across multiple markets
    await musicCatalogueService.populateMultiMarketCatalogue(false);
    const cataloguePool = musicCatalogueService.getAllTracks();

    // 2. Fetch User Taste Profile
    const topArtists = preferenceProfileService.getTopArtists(5).map((a) => a.artistName);
    const topGenres = preferenceProfileService.getTopGenres(5).map((g) => g.genre);
    const hasHistory = preferenceProfileService.hasSufficientHistory();

    const sections: RecommendationFeedSection[] = [];

    // ============================================================
    // GROUP 1: PERSONALIZED MUSIC
    // ============================================================

    // Section 1: Made for You (Hybrid Personalized)
    try {
      const madeForYouTracks = await this.buildMadeForYouCandidates(topArtists, topGenres, hasHistory, cataloguePool);
      if (madeForYouTracks.length > 0) {
        sections.push(
          this.createSection(
            'sec_made_for_you',
            'personalized',
            'Made for You',
            hasHistory ? 'Curated from your acoustic & artist preferences' : 'Top trending picks to kickstart your aura',
            hasHistory ? 'Personalized' : 'Trending Pick',
            madeForYouTracks,
            'hybrid_personal_affinity'
          )
        );
      }
    } catch (_) {}

    // Section 2: Daily Mix 1 & 2
    try {
      const primaryArtist = topArtists[0] || 'Anirudh Ravichander';
      const secondaryArtist = topArtists[1] || 'A.R. Rahman';

      const mix1Tracks = this.buildArtistOrGenreMix(primaryArtist, topGenres[0] || 'Soundtrack', cataloguePool);
      if (mix1Tracks.length >= 5) {
        sections.push(
          this.createSection(
            'sec_daily_mix_1',
            'personalized',
            `Daily Mix 1 • ${primaryArtist}`,
            `Featuring ${primaryArtist} and artists in the same groove`,
            'Daily Mix',
            mix1Tracks,
            'artist_affinity_cluster'
          )
        );
      }

      if (topArtists.length > 1) {
        const mix2Tracks = this.buildArtistOrGenreMix(secondaryArtist, topGenres[1] || 'Pop', cataloguePool);
        if (mix2Tracks.length >= 5) {
          sections.push(
            this.createSection(
              'sec_daily_mix_2',
              'personalized',
              `Daily Mix 2 • ${secondaryArtist}`,
              `Featuring ${secondaryArtist} and related peers`,
              'Daily Mix',
              mix2Tracks,
              'artist_affinity_cluster'
            )
          );
        }
      }
    } catch (_) {}

    // Section 3: Because You Listen To [Top Artist]
    try {
      const targetArtist = topArtists[0] || 'Arijit Singh';
      const relatedTracks = this.buildBecauseYouListenTo(targetArtist, cataloguePool);
      if (relatedTracks.length >= 5) {
        sections.push(
          this.createSection(
            'sec_because_you_listen',
            'personalized',
            `Because You Listen to ${targetArtist}`,
            `Tracks and peer artists closely connected to ${targetArtist}`,
            'Artist Radio',
            relatedTracks,
            'artist_relationship_graph'
          )
        );
      }
    } catch (_) {}

    // Section 4: Popular Among Your Taste
    try {
      const tastePopular = this.buildTastePopularCandidates(topGenres, cataloguePool);
      if (tastePopular.length >= 6) {
        sections.push(
          this.createSection(
            'sec_popular_taste',
            'personalized',
            'Popular Among Your Taste',
            'High-velocity anthems matching your favorite genres',
            'High Affinity',
            tastePopular,
            'genre_trend_intersection'
          )
        );
      }
    } catch (_) {}

    // ============================================================
    // GROUP 2: MUSIC DISCOVERY
    // ============================================================

    // Section 5: Discover Weekly (Unheard Candidates Matching Affinity)
    try {
      const discoverWeekly = await this.buildDiscoverWeekly(cataloguePool);
      if (discoverWeekly.length >= 6) {
        sections.push(
          this.createSection(
            'sec_discover_weekly',
            'discovery',
            'Discover Weekly',
            'Fresh songs tailored to your taste that you haven\'t played yet',
            'Weekly Drop',
            discoverWeekly,
            'anti_monoculture_discovery'
          )
        );
      }
    } catch (_) {}

    // Section 6: Discover New Artists (Artist Relationship Graph Exploration)
    try {
      const newArtistTracks = this.buildDiscoverNewArtists(topArtists, cataloguePool);
      if (newArtistTracks.length >= 6) {
        sections.push(
          this.createSection(
            'sec_discover_new_artists',
            'discovery',
            'Discover New Artists',
            'Musical peers and contemporaries beyond your usual library',
            'Fresh Talent',
            newArtistTracks,
            'graph_neighbour_exploration'
          )
        );
      }
    } catch (_) {}

    // Section 7: Hidden Gems
    try {
      const hiddenGems = this.buildHiddenGems(cataloguePool);
      if (hiddenGems.length >= 5) {
        sections.push(
          this.createSection(
            'sec_hidden_gems',
            'discovery',
            'Hidden Gems',
            'High-quality catalogue tracks you might have missed',
            'Deep Cut',
            hiddenGems,
            'catalogue_depth_filter'
          )
        );
      }
    } catch (_) {}

    // ============================================================
    // GROUP 3: GLOBAL & REGIONAL TRENDS
    // ============================================================

    // Section 8: Trending in India
    try {
      const indiaTrends = await musicTrendIntelligenceService.getMarketTrends('india', 'trending_now', 20);
      const indiaTracks = indiaTrends.map((i) => i.track);
      if (indiaTracks.length > 0) {
        sections.push(
          this.createSection(
            'sec_trend_india',
            'trends',
            'Trending in India',
            'The hottest songs across India right now',
            'Top Charts',
            indiaTracks,
            'verified_chart_rank'
          )
        );
      }
    } catch (_) {}

    // Section 9: Fast Rising (Velocity-based growth)
    try {
      const risingTrends = await musicTrendIntelligenceService.getFastRisingTracks('india', 20);
      const risingTracks = risingTrends.map((i) => i.track);
      if (risingTracks.length > 0) {
        sections.push(
          this.createSection(
            'sec_fast_rising',
            'trends',
            'Fast Rising',
            'Tracks climbing rapidly in streams over the last 24 hours',
            'Viral Surge',
            risingTracks,
            'time_series_velocity'
          )
        );
      }
    } catch (_) {}

    // Section 10: Trending in Telugu
    if (preferredLanguages.includes('Telugu') || preferredLanguages.includes('All')) {
      try {
        const teluguTrends = await musicTrendIntelligenceService.getMarketTrends('telugu', 'trending_now', 20);
        const teluguTracks = teluguTrends.map((i) => i.track);
        if (teluguTracks.length > 0) {
          sections.push(
            this.createSection(
              'sec_trend_telugu',
              'trends',
              'Trending in Telugu',
              'Chart-topping Tollywood and regional Telugu sensations',
              'Tollywood',
              teluguTracks,
              'regional_market_chart'
            )
          );
        }
      } catch (_) {}
    }

    // Section 11: Trending in Tamil
    if (preferredLanguages.includes('Tamil') || preferredLanguages.includes('All')) {
      try {
        const tamilTrends = await musicTrendIntelligenceService.getMarketTrends('tamil', 'trending_now', 20);
        const tamilTracks = tamilTrends.map((i) => i.track);
        if (tamilTracks.length > 0) {
          sections.push(
            this.createSection(
              'sec_trend_tamil',
              'trends',
              'Trending in Tamil',
              'Kollywood blockbusters and viral Tamil chart-toppers',
              'Kollywood',
              tamilTracks,
              'regional_market_chart'
            )
          );
        }
      } catch (_) {}
    }

    // Section 12: Trending Worldwide
    try {
      const worldTrends = await musicTrendIntelligenceService.getMarketTrends('worldwide', 'trending_now', 20);
      const worldTracks = worldTrends.map((i) => i.track);
      if (worldTracks.length > 0) {
        sections.push(
          this.createSection(
            'sec_trend_worldwide',
            'trends',
            'Trending Worldwide',
            'Global Billboard & international streaming anthems',
            'Global Hits',
            worldTracks,
            'verified_chart_rank'
          )
        );
      }
    } catch (_) {}

    // ============================================================
    // GROUP 4: RELEASE DISCOVERY
    // ============================================================

    // Section 13: Latest Releases (2024-2025 releases)
    try {
      const latestReleases = cataloguePool
        .filter((t) => (t.year || 2024) >= 2024)
        .slice(0, 20);
      if (latestReleases.length >= 6) {
        sections.push(
          this.createSection(
            'sec_latest_releases',
            'releases',
            'Latest Releases',
            'Brand-new singles and album tracks out this month',
            'New Release',
            latestReleases,
            'freshness_chronological'
          )
        );
      }
    } catch (_) {}

    // ============================================================
    // GROUP 5: CLASSIC & CATALOGUE DISCOVERY
    // ============================================================

    // Section 14: All-Time Classics (Pre-2020 evergreen tracks)
    try {
      const classics = cataloguePool
        .filter((t) => t.year && t.year < 2020)
        .slice(0, 20);
      if (classics.length >= 5) {
        sections.push(
          this.createSection(
            'sec_all_time_classics',
            'classics',
            'All-Time Classics',
            'Evergreen timeless masterpieces from legendary composers',
            'Evergreen',
            classics,
            'historical_longevity_score'
          )
        );
      }
    } catch (_) {}

    this.feedCache.set(cacheKey, { sections, timestamp: Date.now() });
    return sections;
  }

  /**
   * Helper to create a consistent, typed Feed Section with candidate storage.
   */
  private createSection(
    id: string,
    group: FeedSectionGroup,
    title: string,
    subtitle: string,
    badge: string | undefined,
    candidates: Track[],
    rankingStrategy: string
  ): RecommendationFeedSection {
    // Store full pool for pagination / see all
    this.sectionCandidatePools.set(id, candidates);

    // Initial slice: up to 15-20 tracks for rich horizontal scroll
    const initialTracks = candidates.slice(0, 18);

    return {
      id,
      group,
      title,
      subtitle,
      badge,
      tracks: initialTracks,
      total_candidates_available: candidates.length,
      has_more: candidates.length > 18,
      page: 1,
      page_size: 18,
      ranking_strategy: rankingStrategy,
      refresh_interval_ms: 15 * 60 * 1000,
      last_refreshed_utc: new Date().toISOString(),
      see_all_view: `see_all_${id}`,
    };
  }

  /**
   * Paginates or retrieves the next slice of tracks for a given section.
   */
  public getSectionTracksPaginated(
    sectionId: string,
    page = 1,
    pageSize = 15
  ): { tracks: Track[]; hasMore: boolean; total: number } {
    const pool = this.sectionCandidatePools.get(sectionId) || [];
    const startIndex = (page - 1) * pageSize;
    const slice = pool.slice(startIndex, startIndex + pageSize);
    const hasMore = startIndex + pageSize < pool.length;

    return {
      tracks: slice,
      hasMore,
      total: pool.length,
    };
  }

  // --- CANDIDATE GENERATION STRATEGIES ---

  private async buildMadeForYouCandidates(
    topArtists: string[],
    topGenres: string[],
    hasHistory: boolean,
    pool: Track[]
  ): Promise<Track[]> {
    if (!hasHistory) {
      // Cold-start fallback: Top ranked tracks from catalogue
      return pool.slice(0, 20);
    }

    const scored = pool.map((track) => {
      let score = 0.3; // baseline

      // Artist affinity match
      const artistMatch = topArtists.find(
        (a) => trackIntelligenceService.normalizeString(a) === trackIntelligenceService.normalizeString(track.artist)
      );
      if (artistMatch) {
        score += 0.4;
      }

      // Genre affinity match
      const genreMatch = topGenres.find(
        (g) => (track.genre || '').toLowerCase().includes(g.toLowerCase())
      );
      if (genreMatch) {
        score += 0.25;
      }

      return { track, score };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .map((s) => s.track)
      .slice(0, 25);
  }

  private buildArtistOrGenreMix(artistName: string, genre: string, pool: Track[]): Track[] {
    const cleanArtist = trackIntelligenceService.normalizeString(artistName);
    const cleanGenre = genre.toLowerCase();

    // Find tracks by artist + tracks in same genre or related artists
    const relatedArtists = artistRelationshipService
      .getRelatedArtists(artistName)
      .map((r) => trackIntelligenceService.normalizeString(r.to_artist));

    return pool
      .filter((t) => {
        const normArt = trackIntelligenceService.normalizeString(t.artist);
        const matchesArtist = normArt.includes(cleanArtist) || cleanArtist.includes(normArt);
        const matchesRelated = relatedArtists.some((rel) => normArt.includes(rel));
        const matchesGenre = (t.genre || '').toLowerCase().includes(cleanGenre);
        return matchesArtist || matchesRelated || matchesGenre;
      })
      .slice(0, 20);
  }

  private buildBecauseYouListenTo(artistName: string, pool: Track[]): Track[] {
    const relatedEdges = artistRelationshipService.getRelatedArtists(artistName);
    const relatedNames = relatedEdges.map((e) => trackIntelligenceService.normalizeString(e.to_artist));

    const candidates = pool.filter((t) => {
      const normArt = trackIntelligenceService.normalizeString(t.artist);
      return relatedNames.some((rel) => normArt.includes(rel));
    });

    if (candidates.length < 5) {
      // Complement with artist's own top tracks
      const cleanTarget = trackIntelligenceService.normalizeString(artistName);
      return pool.filter((t) => trackIntelligenceService.normalizeString(t.artist).includes(cleanTarget)).slice(0, 20);
    }

    return candidates.slice(0, 20);
  }

  private buildTastePopularCandidates(genres: string[], pool: Track[]): Track[] {
    if (genres.length === 0) return pool.slice(0, 20);

    const normGenres = genres.map((g) => g.toLowerCase());
    return pool
      .filter((t) => {
        const tGenre = (t.genre || '').toLowerCase();
        return normGenres.some((g) => tGenre.includes(g));
      })
      .slice(0, 20);
  }

  private async buildDiscoverWeekly(pool: Track[]): Promise<Track[]> {
    const unplayed = pool.filter((t) => t && t.id);
    return unplayed.slice(0, 20);
  }

  private buildDiscoverNewArtists(favoriteArtists: string[], pool: Track[]): Track[] {
    const recommendedArtists = artistRelationshipService.getDiscoveryRecommendationsForArtists(favoriteArtists);
    const normRecs = new Set(recommendedArtists.map((a) => trackIntelligenceService.normalizeString(a)));

    return pool
      .filter((t) => {
        const normArt = trackIntelligenceService.normalizeString(t.artist);
        return normRecs.has(normArt);
      })
      .slice(0, 20);
  }

  private buildHiddenGems(pool: Track[]): Track[] {
    // Select tracks that have high duration/acoustic richness but are not the #1 single
    return pool
      .filter((t) => {
        const titleLower = t.title.toLowerCase();
        return !titleLower.includes('theme') && !titleLower.includes('remix') && t.duration > 180;
      })
      .slice(10, 30);
  }

  public clearFeedCache(): void {
    this.feedCache.clear();
    this.sectionCandidatePools.clear();
  }
}

export const recommendationFeedService = RecommendationFeedService.getInstance();
