/**
 * AURA Recommendation Store
 *
 * Provides real-time reactive state for:
 * - 6 Dedicated Experiences: Made for You, Discover Weekly, Daily Mixes, Release Radar, Mood Mix, Song Radio
 * - 3-tier User Taste Profile (Long-Term, Short-Term, Session Intent)
 * - Recommendation Evaluation Metrics (CTR, Completion Rate, Shannon Entropy Diversity)
 * - Automatic impression tracking & feedback recording (Played, Skipped, Dismissed)
 */

import { create } from 'zustand';
import { PersonalizedSection } from '../types/recommendation';
import {
  RecommendationExperienceSection,
  RecommendationMetrics,
  UserTasteProfile,
  ScoredRecommendationCandidate,
  RecommendationSurface,
} from '../types/recommendationEngine.types';
import {
  RecommendationFeedSection,
  FeedSectionGroup,
} from '../types/musicDiscovery.types';
import { Track } from '../types/audio';
import { recommendationEngine } from '../services/recommendationEngine';
import { preferenceProfileService } from '../services/preferenceProfile.service';
import { listeningEventService } from '../services/listeningEvent.service';
import { userTasteProfileService } from '../services/userTasteProfile.service';
import { hybridRecommendationService } from '../services/hybridRecommendation.service';
import { recommendationEventsService } from '../services/recommendationEvents.service';
import { recommendationEvaluationService } from '../services/recommendationEvaluation.service';
import { trackIntelligenceService } from '../services/trackIntelligence.service';
import { recommendationFeedService } from '../services/recommendationFeed.service';
import { musicCatalogueService } from '../services/musicCatalogue.service';
import { useLibraryStore } from './useLibraryStore';
import { useAudioStore } from './useAudioStore';
import { apiClient } from '../services/apiClient';

interface RecommendationStoreState {
  sections: PersonalizedSection[];
  hybridSections: RecommendationExperienceSection[];
  discoveryFeedSections: RecommendationFeedSection[];
  activeFeedGroup: FeedSectionGroup | 'all';
  activeTasteProfile: UserTasteProfile | null;
  evaluationMetrics: RecommendationMetrics | null;
  isComputing: boolean;
  lastUpdated: number;
  hasHistory: boolean;
  topGenres: Array<{ genre: string; score: number }>;
  topArtists: Array<{ artistName: string; score: number; playCount: number }>;
  topLanguages: Array<{ language: string; score: number; playCount: number }>;
  dominantLanguage: string | null;
  totalMinutes: number;
  totalListens: number;
  error: string | null;

  // Actions
  initialize: () => Promise<void>;
  recomputeRecommendations: (reason?: string) => Promise<void>;
  setFeedGroup: (group: FeedSectionGroup | 'all') => void;
  loadMoreSectionTracks: (sectionId: string) => void;
  onRecommendationSelected: (track: Track, section: RecommendationExperienceSection) => void;
  onRecommendationDismissed: (track: Track, section: RecommendationExperienceSection) => void;
  resetPersonalization: () => Promise<void>;
}

let debounceTimer: any = null;
let isInitialized = false;

export const useRecommendationStore = create<RecommendationStoreState>((set, get) => ({
  sections: [],
  hybridSections: [],
  discoveryFeedSections: [],
  activeFeedGroup: 'all',
  activeTasteProfile: null,
  evaluationMetrics: null,
  isComputing: false,
  lastUpdated: 0,
  hasHistory: false,
  topGenres: [],
  topArtists: [],
  topLanguages: [],
  dominantLanguage: null,
  totalMinutes: 0,
  totalListens: 0,
  error: null,

  initialize: async () => {
    if (isInitialized) return;
    isInitialized = true;

    try {
      await Promise.all([
        preferenceProfileService.initialize(),
        userTasteProfileService.initialize(),
      ]);

      // Connect listening events to update taste profiles in real time
      listeningEventService.addListener((event) => {
        preferenceProfileService.processEvent(event);

        if (
          event.type === 'track_complete' ||
          event.type === 'track_like' ||
          event.type === 'track_unlike' ||
          event.type === 'playlist_add' ||
          (event.type === 'playback_progress' && event.fraction >= 0.5) ||
          event.type === 'track_skip'
        ) {
          recommendationEngine.invalidateCache();
          get().recomputeRecommendations(`event:${event.type}`);
        }
      });

      // Initial computation
      await get().recomputeRecommendations('initial_load');
    } catch (err: any) {
      console.warn('[useRecommendationStore] Init error:', err);
      set({ error: err?.message || 'Failed to initialize recommendations' });
    }
  },

  recomputeRecommendations: async (_reason?: string) => {
    if (debounceTimer) clearTimeout(debounceTimer);

    debounceTimer = setTimeout(async () => {
      try {
        set({ isComputing: true });

        // Gather candidate tracks from library (including user likedTracks) and online catalog
        const { localTracks, onlineTracks, allTracks, likedTracks } = useLibraryStore.getState();
        const { currentTrack, history } = useAudioStore.getState();

        const combinedPool = [...likedTracks, ...history, ...localTracks, ...onlineTracks, ...allTracks];
        const { dominantLanguage } = preferenceProfileService.getLanguageDominance();

        // Enrich sparse pool with multi-language trending
        if (combinedPool.length < 35) {
          try {
            const fetchedTrending = await apiClient.getOnlineTrending('All', 30);
            if (fetchedTrending && fetchedTrending.length > 0) {
              combinedPool.push(...fetchedTrending);
            }
            if (dominantLanguage && dominantLanguage !== 'All') {
              const regional = await apiClient.getOnlineTrending(dominantLanguage, 20);
              if (regional && regional.length > 0) {
                combinedPool.push(...regional);
              }
            }
          } catch (_) {}
        }

        // Clean pool
        const cleanPool = combinedPool.filter(
          (t) => t && t.id && !t.id.startsWith('track-sample-')
        );

        // Register catalog for coverage metrics
        recommendationEvaluationService.registerCatalogTracks(cleanPool.map((t) => t.id));

        // 1. Compute Multi-Section Discovery Feed (Personalized, Discovery, Trends, Releases, Classics)
        const targetLanguages = ['All', dominantLanguage || 'Telugu', 'Tamil', 'Hindi', 'English'];
        const discoveryFeedSections = await recommendationFeedService.generateMultiSectionFeed(
          'guest',
          targetLanguages,
          false
        );

        // 2. Compute Hybrid Experiences (Made for You, Discover Weekly, Daily Mixes, Release Radar, Mood Flow)
        const hybridSections = await hybridRecommendationService.generateCompleteHomeFeed(cleanPool);

        // Track impressions for each section's tracks
        for (const sec of hybridSections) {
          recommendationEventsService.onRecommendationImpression(sec.surface, sec.id, sec.tracks);
        }

        // 3. Compute Legacy sections for backwards-compatible views
        const sections = recommendationEngine.generatePersonalizedSections(
          cleanPool,
          currentTrack,
          history
        );

        const profile = preferenceProfileService.getProfile();
        const tasteProfile = userTasteProfileService.getProfile();
        const topGenres = preferenceProfileService.getTopGenres(5);
        const topArtists = preferenceProfileService.getTopArtists(5);
        const topLanguages = preferenceProfileService.getTopLanguages(6);
        const hasHistory = preferenceProfileService.hasSufficientHistory();
        const metrics = recommendationEvaluationService.getMetrics();

        set({
          sections,
          hybridSections,
          discoveryFeedSections,
          activeTasteProfile: tasteProfile,
          evaluationMetrics: metrics,
          isComputing: false,
          lastUpdated: Date.now(),
          hasHistory,
          topGenres,
          topArtists,
          topLanguages,
          dominantLanguage,
          totalMinutes: profile.totalMinutes,
          totalListens: profile.totalListens,
          error: null,
        });
      } catch (err: any) {
        console.warn('[useRecommendationStore] Recompute error:', err);
        set({ isComputing: false, error: err?.message || 'Failed to compute recommendations' });
      }
    }, 400); // 400ms debounce
  },

  setFeedGroup: (group: FeedSectionGroup | 'all') => {
    set({ activeFeedGroup: group });
  },

  loadMoreSectionTracks: (sectionId: string) => {
    const current = get().discoveryFeedSections;
    const target = current.find((s) => s.id === sectionId);
    if (!target || !target.has_more) return;

    const nextPage = (target.page || 1) + 1;
    const paginated = recommendationFeedService.getSectionTracksPaginated(sectionId, nextPage, target.page_size || 18);

    const updated = current.map((s) => {
      if (s.id === sectionId) {
        return {
          ...s,
          page: nextPage,
          tracks: [...s.tracks, ...paginated.tracks],
          has_more: paginated.hasMore,
        };
      }
      return s;
    });

    set({ discoveryFeedSections: updated });
  },

  onRecommendationSelected: (track: Track, section: RecommendationExperienceSection) => {
    recommendationEventsService.onRecommendationAction(track, section.id, 'selected', section.surface);
    const metrics = recommendationEvaluationService.getMetrics();
    set({ evaluationMetrics: metrics });
  },

  onRecommendationDismissed: (track: Track, section: RecommendationExperienceSection) => {
    recommendationEventsService.onRecommendationAction(track, section.id, 'dismissed', section.surface);
    const canonicalId = trackIntelligenceService.resolveCanonicalTrackId(track);
    hybridRecommendationService.suppressTrack(canonicalId);

    // Remove dismissed track from the reactive section
    const currentSections = get().hybridSections;
    const updated = currentSections.map((s) => {
      if (s.id === section.id) {
        return {
          ...s,
          tracks: s.tracks.filter((t) => t.id !== track.id),
        };
      }
      return s;
    });

    const metrics = recommendationEvaluationService.getMetrics();
    set({ hybridSections: updated, evaluationMetrics: metrics });
  },

  resetPersonalization: async () => {
    try {
      set({ isComputing: true });
      await preferenceProfileService.resetProfile();
      userTasteProfileService.resetProfile();
      recommendationEvaluationService.resetMetrics();
      listeningEventService.resetSession();

      set({
        hasHistory: false,
        topGenres: [],
        topArtists: [],
        totalMinutes: 0,
        totalListens: 0,
        evaluationMetrics: null,
      });

      await get().recomputeRecommendations('reset');
    } catch (err: any) {
      console.warn('[useRecommendationStore] Reset error:', err);
      set({ isComputing: false, error: err?.message || 'Failed to reset personalization' });
    }
  },
}));
