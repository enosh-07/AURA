/**
 * Recommendation Store
 *
 * Provides real-time reactive state for personalized sections, debounces
 * recomputations, and connects the listening event bus directly to the UI.
 */

import { create } from 'zustand';
import { PersonalizedSection } from '../types/recommendation';
import { recommendationEngine } from '../services/recommendationEngine';
import { preferenceProfileService } from '../services/preferenceProfile.service';
import { listeningEventService } from '../services/listeningEvent.service';
import { useLibraryStore } from './useLibraryStore';
import { useAudioStore } from './useAudioStore';
import { apiClient } from '../services/apiClient';

interface RecommendationStoreState {
  sections: PersonalizedSection[];
  isComputing: boolean;
  lastUpdated: number;
  hasHistory: boolean;
  topGenres: Array<{ genre: string; score: number }>;
  topArtists: Array<{ artistName: string; score: number; playCount: number }>;
  totalMinutes: number;
  totalListens: number;
  error: string | null;

  // Actions
  initialize: () => Promise<void>;
  recomputeRecommendations: (reason?: string) => Promise<void>;
  resetPersonalization: () => Promise<void>;
}

let debounceTimer: any = null;
let isInitialized = false;

export const useRecommendationStore = create<RecommendationStoreState>((set, get) => ({
  sections: [],
  isComputing: false,
  lastUpdated: 0,
  hasHistory: false,
  topGenres: [],
  topArtists: [],
  totalMinutes: 0,
  totalListens: 0,
  error: null,

  initialize: async () => {
    if (isInitialized) return;
    isInitialized = true;

    try {
      await preferenceProfileService.initialize();

      // Listen to player & library events to update profile in real-time
      listeningEventService.addListener((event) => {
        preferenceProfileService.processEvent(event);

        // Meaningful milestones trigger a debounced recomputation
        if (
          event.type === 'track_complete' ||
          event.type === 'track_like' ||
          event.type === 'track_unlike' ||
          event.type === 'playlist_add' ||
          (event.type === 'playback_progress' && event.fraction >= 0.5) ||
          event.type === 'track_skip'
        ) {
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

        // Gather all eligible tracks across library and online catalog
        const { localTracks, onlineTracks, allTracks } = useLibraryStore.getState();
        const { currentTrack, history } = useAudioStore.getState();

        // Combine all candidate tracks
        const combinedPool = [...localTracks, ...onlineTracks, ...allTracks];

        // If online pool is sparse, fetch trending online tracks to enrich candidate pool
        if (combinedPool.length < 15) {
          try {
            const fetchedTrending = await apiClient.getOnlineTrending('All', 25);
            if (fetchedTrending && fetchedTrending.length > 0) {
              combinedPool.push(...fetchedTrending);
            }
          } catch {}
        }

        const sections = recommendationEngine.generatePersonalizedSections(
          combinedPool,
          currentTrack,
          history
        );

        const profile = preferenceProfileService.getProfile();
        const topGenres = preferenceProfileService.getTopGenres(5);
        const topArtists = preferenceProfileService.getTopArtists(5);
        const hasHistory = preferenceProfileService.hasSufficientHistory();

        set({
          sections,
          isComputing: false,
          lastUpdated: Date.now(),
          hasHistory,
          topGenres,
          topArtists,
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

  resetPersonalization: async () => {
    try {
      set({ isComputing: true });
      await preferenceProfileService.resetProfile();
      listeningEventService.resetSession();

      set({
        hasHistory: false,
        topGenres: [],
        topArtists: [],
        totalMinutes: 0,
        totalListens: 0,
      });

      await get().recomputeRecommendations('reset');
    } catch (err: any) {
      console.warn('[useRecommendationStore] Reset error:', err);
      set({ isComputing: false, error: err?.message || 'Failed to reset personalization' });
    }
  },
}));
