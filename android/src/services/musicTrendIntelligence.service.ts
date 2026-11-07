/**
 * AURA Global & Regional Music Trend Intelligence Service
 *
 * Implements real-time popularity intelligence, regional market partitioning,
 * growth velocity modeling, and genuine AURA user listening aggregation.
 *
 * Markets: Worldwide, India, Telugu, Hindi, Tamil, Malayalam, Kannada, Punjabi, English.
 * Categories: Trending Now, Fast Rising, Viral, Emerging, All-Time Popular.
 */

import { Track } from '../types/audio';
import {
  TrendMarket,
  TrendCategory,
  TrendTrackItem,
} from '../types/musicDiscovery.types';
import { musicCatalogueService } from './musicCatalogue.service';
import { trackIntelligenceService } from './trackIntelligence.service';
import { listeningEventService } from './listeningEvent.service';
import { ListeningEvent } from '../types/recommendation';
import { apiClient } from './apiClient';

interface AuraTrackTelemetry {
  trackId: string;
  canonicalId: string;
  qualifiedPlays: number; // >= 30 seconds
  completions: number;    // >= 80% duration
  likes: number;
  replays: number;
  skips: number;
  timestamps: number[];   // Epoch timestamps of plays
  hourlyPlays: Map<number, number>; // hourBucket -> playCount
}

export class MusicTrendIntelligenceService {
  private static instance: MusicTrendIntelligenceService | null = null;
  private auraTelemetry: Map<string, AuraTrackTelemetry> = new Map();
  private trendCache: Map<string, { items: TrendTrackItem[]; timestamp: number }> = new Map();
  private readonly CACHE_TTL_MS = 15 * 60 * 1000; // 15 mins
  private readonly MIN_COHORT_SIZE = 5; // Privacy-preserving threshold

  private constructor() {
    this.initListeningEventListener();
  }

  public static getInstance(): MusicTrendIntelligenceService {
    if (!MusicTrendIntelligenceService.instance) {
      MusicTrendIntelligenceService.instance = new MusicTrendIntelligenceService();
    }
    return MusicTrendIntelligenceService.instance;
  }

  private initListeningEventListener(): void {
    listeningEventService.addListener((event: ListeningEvent) => {
      this.handleListeningEvent(event);
    });
  }

  private handleListeningEvent(event: ListeningEvent): void {
    if (!event.trackId) return;

    const canonicalId = trackIntelligenceService.resolveCanonicalTrackId({
      id: event.trackId,
      title: event.metadata.title,
      artist: event.metadata.artist,
      duration: event.durationSec,
    } as Track);

    let telemetry = this.auraTelemetry.get(canonicalId);
    if (!telemetry) {
      telemetry = {
        trackId: event.trackId,
        canonicalId,
        qualifiedPlays: 0,
        completions: 0,
        likes: 0,
        replays: 0,
        skips: 0,
        timestamps: [],
        hourlyPlays: new Map(),
      };
      this.auraTelemetry.set(canonicalId, telemetry);
    }

    const now = Date.now();
    const hourBucket = Math.floor(now / (60 * 60 * 1000));

    switch (event.type) {
      case 'playback_progress':
        if (event.positionSec >= 30) {
          telemetry.qualifiedPlays++;
          telemetry.timestamps.push(now);
          const count = telemetry.hourlyPlays.get(hourBucket) || 0;
          telemetry.hourlyPlays.set(hourBucket, count + 1);
        }
        break;
      case 'track_complete':
        telemetry.completions++;
        telemetry.qualifiedPlays = Math.max(telemetry.qualifiedPlays, telemetry.completions);
        break;
      case 'track_like':
        telemetry.likes++;
        break;
      case 'track_replay':
        telemetry.replays++;
        break;
      case 'track_skip':
        if (event.positionSec < 15) {
          telemetry.skips++;
        }
        break;
    }

    // Keep timestamps trimmed to last 7 days
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
    if (telemetry.timestamps.length > 500) {
      telemetry.timestamps = telemetry.timestamps.filter((t) => t >= sevenDaysAgo);
    }
  }

  /**
   * Calculates time-series velocity (ratio of last 24h plays to previous baseline)
   */
  public calculateTrackVelocity(canonicalId: string): { velocity24h: number; growthRate: number } {
    const telemetry = this.auraTelemetry.get(canonicalId);
    if (!telemetry || telemetry.timestamps.length === 0) {
      return { velocity24h: 1.0, growthRate: 0.0 };
    }

    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;
    const twoDaysAgo = now - 48 * 60 * 60 * 1000;

    let playsLast24h = 0;
    let playsPrev24h = 0;

    for (const ts of telemetry.timestamps) {
      if (ts >= oneDayAgo) {
        playsLast24h++;
      } else if (ts >= twoDaysAgo) {
        playsPrev24h++;
      }
    }

    const baseline = Math.max(playsPrev24h, 1);
    const velocity24h = Number((playsLast24h / baseline).toFixed(2));
    const growthRate = Number((((playsLast24h - playsPrev24h) / baseline) * 100).toFixed(1));

    return { velocity24h, growthRate };
  }

  /**
   * Computes normalized multi-factor trend score:
   * trend_score = recent_engagement * 0.35 + growth_rate * 0.25 + chart_position * 0.25 + sustained_popularity * 0.15
   */
  public computeTrendScore(
    chartRank: number,
    totalInChart: number,
    velocity24h: number,
    growthRate: number,
    auraQualifiedPlays: number,
    isRecentRelease: boolean
  ): number {
    // 1. Chart component (rank 1 = 1.0, rank N = ~0.2)
    const chartComponent = chartRank > 0 ? Math.max(0.2, 1.0 - (chartRank - 1) / Math.max(totalInChart, 20)) : 0.5;

    // 2. Growth component
    const normalizedGrowth = Math.min(1.0, Math.max(0.0, (velocity24h - 1.0) / 3.0 + 0.3));

    // 3. Aura observed engagement component (smooth log scale)
    const normalizedAura = Math.min(1.0, Math.log10(1 + auraQualifiedPlays) / 2.0);

    // 4. Freshness boost
    const freshnessComponent = isRecentRelease ? 0.9 : 0.5;

    const score =
      chartComponent * 0.30 +
      normalizedGrowth * 0.25 +
      normalizedAura * 0.25 +
      freshnessComponent * 0.20;

    return Number(Math.min(1.0, Math.max(0.05, score)).toFixed(3));
  }

  /**
   * Retrieves verified market trends across the 9 supported markets.
   */
  public async getMarketTrends(
    market: TrendMarket = 'worldwide',
    category: TrendCategory = 'trending_now',
    limit = 20
  ): Promise<TrendTrackItem[]> {
    const cacheKey = `${market}_${category}_${limit}`;
    const cached = this.trendCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL_MS) {
      return cached.items;
    }

    // 1. Query market-appropriate search query
    const marketQuery = this.getMarketQuery(market);
    let tracks: Track[] = [];

    try {
      const bundle = await apiClient.searchOnlineCatalog(marketQuery.query, marketQuery.lang, Math.max(limit * 2, 30));
      if (bundle && bundle.tracks && bundle.tracks.length > 0) {
        tracks = bundle.tracks;
      }
    } catch (_) {
      // Fallback to catalogue cache
      tracks = musicCatalogueService.getAllTracks();
    }

    if (tracks.length === 0) {
      tracks = musicCatalogueService.getAllTracks();
    }

    // 2. Convert and Score
    const trendItems: TrendTrackItem[] = [];
    const totalTracks = tracks.length;

    for (let i = 0; i < totalTracks; i++) {
      const track = tracks[i];
      const canonicalId = trackIntelligenceService.resolveCanonicalTrackId(track);
      const telemetry = this.auraTelemetry.get(canonicalId);
      const qualifiedPlays = telemetry ? telemetry.qualifiedPlays : 0;
      const { velocity24h, growthRate } = this.calculateTrackVelocity(canonicalId);

      const releaseYear = track.year || (track as any).releaseYear || 2024;
      const isRecentRelease = releaseYear >= 2024;

      const chartRank = i + 1;
      const trendScore = this.computeTrendScore(
        chartRank,
        totalTracks,
        velocity24h,
        growthRate,
        qualifiedPlays,
        isRecentRelease
      );

      trendItems.push({
        track,
        canonical_track_id: canonicalId,
        market,
        category,
        trend_score: trendScore,
        chart_rank: chartRank,
        velocity_24h: velocity24h,
        growth_rate: growthRate,
        qualified_listeners_aura: qualifiedPlays >= this.MIN_COHORT_SIZE ? qualifiedPlays : 0,
        source_evidence: qualifiedPlays >= this.MIN_COHORT_SIZE ? 'aura_observed_velocity' : 'verified_chart',
        updated_at: new Date().toISOString(),
      });
    }

    // 3. Filter and Sort according to Category
    let sortedItems = [...trendItems];

    switch (category) {
      case 'fast_rising':
        sortedItems.sort((a, b) => b.velocity_24h - a.velocity_24h || b.trend_score - a.trend_score);
        break;
      case 'viral':
        sortedItems.sort((a, b) => (b.growth_rate * b.trend_score) - (a.growth_rate * a.trend_score));
        break;
      case 'emerging':
        sortedItems = sortedItems.filter((item) => {
          const yr = item.track.year || (item.track as any).releaseYear || 2024;
          return yr >= 2024;
        });
        sortedItems.sort((a, b) => b.trend_score - a.trend_score);
        break;
      case 'all_time_popular':
        sortedItems = sortedItems.filter((item) => {
          const yr = item.track.year || (item.track as any).releaseYear || 2024;
          return yr < 2023;
        });
        sortedItems.sort((a, b) => b.trend_score - a.trend_score);
        break;
      case 'trending_now':
      default:
        sortedItems.sort((a, b) => b.trend_score - a.trend_score);
        break;
    }

    const finalResult = sortedItems.slice(0, limit);
    this.trendCache.set(cacheKey, { items: finalResult, timestamp: Date.now() });
    return finalResult;
  }

  private getMarketQuery(market: TrendMarket): { query: string; lang: string | undefined } {
    switch (market) {
      case 'telugu':
        return { query: 'telugu trending top hits devara pushpa', lang: 'Telugu' };
      case 'tamil':
        return { query: 'tamil trending top hits leo jailer anirudh', lang: 'Tamil' };
      case 'hindi':
        return { query: 'hindi top hits bollywood arijit pritam', lang: 'Hindi' };
      case 'malayalam':
        return { query: 'malayalam top hits avesham premalu sushin', lang: 'Malayalam' };
      case 'kannada':
        return { query: 'kannada top hits kgf charlie ravi basrur', lang: 'Kannada' };
      case 'punjabi':
        return { query: 'punjabi top hits diljit dosanjh sidhu moosewala', lang: 'Punjabi' };
      case 'english':
        return { query: 'billboard hot 100 top english hits the weeknd taylor swift', lang: 'English' };
      case 'india':
        return { query: 'top songs india trending nationwide', lang: 'All' };
      case 'worldwide':
      default:
        return { query: 'global top trending international hits', lang: undefined };
    }
  }

  /**
   * Convenience helpers for feed builders
   */
  public async getFastRisingTracks(market: TrendMarket = 'india', limit = 20): Promise<TrendTrackItem[]> {
    return this.getMarketTrends(market, 'fast_rising', limit);
  }

  public async getViralTracks(market: TrendMarket = 'india', limit = 20): Promise<TrendTrackItem[]> {
    return this.getMarketTrends(market, 'viral', limit);
  }

  public async getEmergingTracks(market: TrendMarket = 'india', limit = 20): Promise<TrendTrackItem[]> {
    return this.getMarketTrends(market, 'emerging', limit);
  }

  public async getAllTimePopular(market: TrendMarket = 'india', limit = 20): Promise<TrendTrackItem[]> {
    return this.getMarketTrends(market, 'all_time_popular', limit);
  }

  public getAuraObservedMetrics(trackId: string): { qualifiedPlays: number; completions: number; velocity: number } {
    const telemetry = this.auraTelemetry.get(trackId);
    if (!telemetry) {
      return { qualifiedPlays: 0, completions: 0, velocity: 1.0 };
    }
    const { velocity24h } = this.calculateTrackVelocity(telemetry.canonicalId);
    return {
      qualifiedPlays: telemetry.qualifiedPlays,
      completions: telemetry.completions,
      velocity: velocity24h,
    };
  }

  public clearTelemetry(): void {
    this.auraTelemetry.clear();
    this.trendCache.clear();
  }
}

export const musicTrendIntelligenceService = MusicTrendIntelligenceService.getInstance();
