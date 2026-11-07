/**
 * AURA Recommendation Evaluation & Telemetry Service
 *
 * Implements rigorous, offline and online evaluation metrics for the recommendation engine:
 * - Impression & Click-Through Rate (CTR) tracking across surfaces
 * - Engagement Quality: Play-through rate (>=30s), completion rate (>=80%), early skip rate (<10s)
 * - Diversity Metrics: Unique artist/genre coverage & Shannon Entropy
 * - Baseline Comparison: Measures empirical CTR lift over a pure popularity baseline
 */

import {
  RecommendationSurface,
  RecommendationMetrics,
  StructuredListeningEvent,
} from '../types/recommendationEngine.types';
import { recommendationEventsService } from './recommendationEvents.service';

interface ImpressionRecord {
  recommendationId: string;
  trackId: string;
  surface: RecommendationSurface;
  shownAtUtc: string;
  selected: boolean;
  selectedAtUtc?: string;
  playThrough30s: boolean;
  completed80pct: boolean;
  earlySkip10s: boolean;
  liked: boolean;
  saved: boolean;
  dismissed: boolean;
  artist?: string;
  genre?: string;
}

export class RecommendationEvaluationService {
  private static instance: RecommendationEvaluationService | null = null;
  private impressions: Map<string, ImpressionRecord> = new Map(); // key: recId + '_' + trackId
  private baselineImpressions = 0;
  private baselineSelections = 0;
  private catalogTrackIds: Set<string> = new Set();
  private recommendedCanonicalIds: Set<string> = new Set();

  private constructor() {
    recommendationEventsService.addListener((event) => this.handleEvent(event));
  }

  public static getInstance(): RecommendationEvaluationService {
    if (!RecommendationEvaluationService.instance) {
      RecommendationEvaluationService.instance = new RecommendationEvaluationService();
    }
    return RecommendationEvaluationService.instance;
  }

  public registerCatalogTracks(trackIds: string[]): void {
    for (const id of trackIds) {
      this.catalogTrackIds.add(id);
    }
  }

  private handleEvent(event: StructuredListeningEvent): void {
    const meta = event.metadata || {};
    const trackId = event.track_id;
    const recId = event.recommendation_id;

    if (event.event_type === 'RECOMMENDATION_SHOWN' && recId && trackId) {
      const key = `${recId}_${trackId}`;
      if (!this.impressions.has(key)) {
        this.impressions.set(key, {
          recommendationId: recId,
          trackId,
          surface: (event.source_surface as RecommendationSurface) || 'home_made_for_you',
          shownAtUtc: event.timestamp_utc,
          selected: false,
          playThrough30s: false,
          completed80pct: false,
          earlySkip10s: false,
          liked: false,
          saved: false,
          dismissed: false,
          artist: meta.artist,
          genre: meta.genre,
        });
        if (event.canonical_track_id) {
          this.recommendedCanonicalIds.add(event.canonical_track_id);
        }
      }
      return;
    }

    if (event.event_type === 'RECOMMENDATION_SELECTED' && recId && trackId) {
      const key = `${recId}_${trackId}`;
      const record = this.impressions.get(key);
      if (record) {
        record.selected = true;
        record.selectedAtUtc = event.timestamp_utc;
      }
      return;
    }

    if (event.event_type === 'RECOMMENDATION_DISMISSED' && recId && trackId) {
      const key = `${recId}_${trackId}`;
      const record = this.impressions.get(key);
      if (record) {
        record.dismissed = true;
      }
      return;
    }

    // Correlate playback engagement back to impression if recommendationId matches
    if (recId && trackId) {
      const key = `${recId}_${trackId}`;
      const record = this.impressions.get(key);
      if (record) {
        if (event.event_type === 'PLAY_PROGRESS' && event.playback_position_ms && event.playback_position_ms >= 30000) {
          record.playThrough30s = true;
        } else if (event.event_type === 'PLAY_COMPLETED') {
          record.playThrough30s = true;
          record.completed80pct = true;
        } else if (event.event_type === 'SONG_SKIPPED') {
          if (event.playback_position_ms && event.playback_position_ms < 10000) {
            record.earlySkip10s = true;
          }
        } else if (event.event_type === 'SONG_LIKED') {
          record.liked = true;
        } else if (event.event_type === 'ADDED_TO_PLAYLIST') {
          record.saved = true;
        }
      }
    }
  }

  /**
   * Records a synthetic or observed baseline impression and selection
   * for calculating comparative lift against a naive popularity ranker.
   */
  public recordBaselineInteraction(selected: boolean): void {
    this.baselineImpressions++;
    if (selected) {
      this.baselineSelections++;
    }
  }

  /**
   * Computes Shannon Entropy for artist diversity:
   * H = -Sum(p_i * log2(p_i))
   */
  private calculateArtistEntropy(records: ImpressionRecord[]): number {
    const counts: Record<string, number> = {};
    let total = 0;

    for (const r of records) {
      if (r.artist) {
        const art = r.artist.trim().toLowerCase();
        counts[art] = (counts[art] || 0) + 1;
        total++;
      }
    }

    if (total === 0) return 0;

    let entropy = 0;
    for (const art of Object.keys(counts)) {
      const p = counts[art] / total;
      if (p > 0) {
        entropy -= p * Math.log2(p);
      }
    }

    return Math.round(entropy * 1000) / 1000;
  }

  /**
   * Generates real-time recommendation evaluation metrics.
   * Can be filtered by recommendation surface.
   */
  public getMetrics(surfaceFilter?: RecommendationSurface): RecommendationMetrics {
    let records = Array.from(this.impressions.values());
    if (surfaceFilter) {
      records = records.filter((r) => r.surface === surfaceFilter);
    }

    const totalImpressions = records.length;
    if (totalImpressions === 0) {
      return {
        total_impressions: 0,
        total_selections: 0,
        click_through_rate: 0,
        play_through_rate: 0,
        completion_rate: 0,
        skip_rate: 0,
        like_rate: 0,
        save_rate: 0,
        dismiss_rate: 0,
        unique_artists_recommended: 0,
        artist_entropy: 0,
        unique_genres_recommended: 0,
        catalogue_coverage: 0,
        baseline_ctr_lift: 0,
      };
    }

    const selections = records.filter((r) => r.selected).length;
    const playThroughs = records.filter((r) => r.playThrough30s).length;
    const completions = records.filter((r) => r.completed80pct).length;
    const skips = records.filter((r) => r.earlySkip10s).length;
    const likes = records.filter((r) => r.liked).length;
    const saves = records.filter((r) => r.saved).length;
    const dismisses = records.filter((r) => r.dismissed).length;

    const uniqueArtists = new Set(records.map((r) => r.artist).filter(Boolean)).size;
    const uniqueGenres = new Set(records.map((r) => r.genre).filter(Boolean)).size;

    const ctr = selections / totalImpressions;

    // Baseline lift calculation
    const baselineCtr = this.baselineImpressions > 0 ? this.baselineSelections / this.baselineImpressions : 0.08;
    const lift = baselineCtr > 0 ? (ctr - baselineCtr) / baselineCtr : 0;

    // Catalogue coverage
    const totalCatalogSize = Math.max(1, this.catalogTrackIds.size);
    const coverage = Math.min(1.0, this.recommendedCanonicalIds.size / totalCatalogSize);

    return {
      total_impressions: totalImpressions,
      total_selections: selections,
      click_through_rate: Math.round(ctr * 1000) / 1000,
      play_through_rate: Math.round((playThroughs / totalImpressions) * 1000) / 1000,
      completion_rate: Math.round((completions / totalImpressions) * 1000) / 1000,
      skip_rate: Math.round((skips / totalImpressions) * 1000) / 1000,
      like_rate: Math.round((likes / totalImpressions) * 1000) / 1000,
      save_rate: Math.round((saves / totalImpressions) * 1000) / 1000,
      dismiss_rate: Math.round((dismisses / totalImpressions) * 1000) / 1000,
      unique_artists_recommended: uniqueArtists,
      artist_entropy: this.calculateArtistEntropy(records),
      unique_genres_recommended: uniqueGenres,
      catalogue_coverage: Math.round(coverage * 1000) / 1000,
      baseline_ctr_lift: Math.round(lift * 1000) / 1000,
    };
  }

  public resetMetrics(): void {
    this.impressions.clear();
    this.baselineImpressions = 0;
    this.baselineSelections = 0;
    this.recommendedCanonicalIds.clear();
  }
}

export const recommendationEvaluationService = RecommendationEvaluationService.getInstance();
