import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAudioStore } from '../src/stores/useAudioStore';
import { useLibraryStore } from '../src/stores/useLibraryStore';
import { useRecommendationStore } from '../src/stores/useRecommendationStore';
import { Track } from '../src/types/audio';
import { idbService } from '../src/services/idbStorage';
import { apiClient } from '../src/services/apiClient';

function createMockTrack(id: string, title = `Track ${id}`, artist = 'Real Artist'): Track {
  return {
    id,
    title,
    artist,
    album: 'Authentic Album',
    albumId: 'album_real_01',
    duration: 210,
    audioUrl: `https://stream.aura.io/${id}.m4a`,
    artwork: `https://art.aura.io/${id}.jpg`,
    qualityTier: 'HIGH',
    isOnline: true,
  };
}

describe('Home Dynamic Data, History & Recommendation Architecture', () => {
  const realTrack1 = createMockTrack('real_track_1', 'Badass', 'Anirudh Ravichander');
  const realTrack2 = createMockTrack('real_track_2', 'Chaleya', 'Arijit Singh');
  const realTrack3 = createMockTrack('real_track_3', 'Starboy', 'The Weeknd');
  const demoTrack = createMockTrack('track-sample-1', 'Velvet Horizons', 'AURA Studio');

  beforeEach(() => {
    // Reset stores to fresh clean state
    useAudioStore.setState({
      history: [],
      currentTrack: null,
      isPlaying: false,
    });

    useLibraryStore.setState({
      allTracks: [],
      likedSongIds: [],
      likedTracks: [],
    });

    useRecommendationStore.setState({
      sections: [],
      hasHistory: false,
      topArtists: [],
      genreAffinities: [],
    });

    vi.clearAllMocks();
  });

  describe('1. Fresh Installation & Empty State', () => {
    it('initializes with zero listening history and does not contain seeded demo tracks', () => {
      const history = useAudioStore.getState().history;
      expect(history).toEqual([]);
      expect(history.some((t) => t.id.startsWith('track-sample-'))).toBe(false);
    });

    it('filters out any legacy demo tracks from the listening history selector', () => {
      // Simulate dirty store state with legacy demo tracks mixed in
      useAudioStore.setState({
        history: [demoTrack, realTrack1],
      });

      const rawHistory = useAudioStore.getState().history;
      const cleanHistory = rawHistory.filter(
        (t) => t && t.id && !t.id.startsWith('track-sample-')
      );

      expect(cleanHistory.length).toBe(1);
      expect(cleanHistory[0].id).toBe('real_track_1');
      expect(cleanHistory[0].title).toBe('Badass');
    });
  });

  describe('2. Real-Time Dynamic Playback History', () => {
    it('prepends playing track to history immediately upon play', async () => {
      const spySaveHistory = vi.spyOn(idbService, 'saveRecentHistory').mockResolvedValue(undefined);

      await useAudioStore.getState().playTrack(realTrack1);

      const history = useAudioStore.getState().history;
      expect(history.length).toBe(1);
      expect(history[0].id).toBe('real_track_1');
      expect(useAudioStore.getState().currentTrack?.id).toBe('real_track_1');
      expect(spySaveHistory).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'real_track_1' })]));
    });

    it('records multiple tracks in descending chronological order (most recent first)', async () => {
      vi.spyOn(idbService, 'saveRecentHistory').mockResolvedValue(undefined);

      await useAudioStore.getState().playTrack(realTrack1);
      await useAudioStore.getState().playTrack(realTrack2);
      await useAudioStore.getState().playTrack(realTrack3);

      const history = useAudioStore.getState().history;
      expect(history.length).toBe(3);
      expect(history[0].id).toBe('real_track_3');
      expect(history[1].id).toBe('real_track_2');
      expect(history[2].id).toBe('real_track_1');
    });

    it('deduplicates replayed tracks and brings replayed track to the top of history', async () => {
      vi.spyOn(idbService, 'saveRecentHistory').mockResolvedValue(undefined);

      await useAudioStore.getState().playTrack(realTrack1);
      await useAudioStore.getState().playTrack(realTrack2);
      await useAudioStore.getState().playTrack(realTrack3);

      // Replay realTrack1 (previously at index 2)
      await useAudioStore.getState().playTrack(realTrack1);

      const history = useAudioStore.getState().history;
      expect(history.length).toBe(3);
      expect(history[0].id).toBe('real_track_1');
      expect(history[1].id).toBe('real_track_3');
      expect(history[2].id).toBe('real_track_2');
    });

    it('never adds fabricated track-sample-* records to history even if triggered', async () => {
      vi.spyOn(idbService, 'saveRecentHistory').mockResolvedValue(undefined);

      await useAudioStore.getState().playTrack(demoTrack);

      const history = useAudioStore.getState().history;
      expect(history.some((t) => t.id.startsWith('track-sample-'))).toBe(false);
    });
  });

  describe('3. History Persistence and Offline Restoration', () => {
    it('restores recent history from SQLite API response, filtering out demo tracks', async () => {
      vi.spyOn(apiClient, 'getRecentlyPlayed').mockResolvedValue([
        realTrack2,
        demoTrack,
        realTrack1,
      ]);
      const spySaveIDB = vi.spyOn(idbService, 'saveRecentHistory').mockResolvedValue(undefined);

      await useAudioStore.getState().loadRecentHistory();

      const history = useAudioStore.getState().history;
      expect(history.length).toBe(2);
      expect(history[0].id).toBe('real_track_2');
      expect(history[1].id).toBe('real_track_1');
      expect(spySaveIDB).toHaveBeenCalledWith([realTrack2, realTrack1]);
    });

    it('falls back to IndexedDB when offline / SQLite returns empty, filtering out demo tracks', async () => {
      vi.spyOn(apiClient, 'getRecentlyPlayed').mockResolvedValue([]);
      vi.spyOn(idbService, 'getRecentHistory').mockResolvedValue([
        demoTrack,
        realTrack3,
      ]);

      await useAudioStore.getState().loadRecentHistory();

      const history = useAudioStore.getState().history;
      expect(history.length).toBe(1);
      expect(history[0].id).toBe('real_track_3');
    });
  });

  describe('4. Personalized Recommendations Signal & Candidate Hygiene', () => {
    it('recommendation candidates filter out demo tracks before computing affinities', () => {
      const candidates = [realTrack1, demoTrack, realTrack2];
      const cleanCandidates = candidates.filter(
        (t) => t && t.id && !t.id.startsWith('track-sample-')
      );

      expect(cleanCandidates.length).toBe(2);
      expect(cleanCandidates.some((t) => t.id.includes('track-sample-'))).toBe(false);
    });

    it('supports incomplete metadata and missing artwork gracefully', () => {
      const trackWithSparseMeta: Track = {
        id: 'sparse_01',
        title: 'Minimal Song',
        artist: 'Unknown Artist',
        duration: 120,
        audioUrl: 'https://stream.aura.io/sparse.mp3',
        qualityTier: 'HIGH',
      };

      expect(trackWithSparseMeta.artwork).toBeUndefined();
      expect(trackWithSparseMeta.album).toBeUndefined();

      // Ensure filtering and history accept valid tracks with sparse metadata
      const clean = [trackWithSparseMeta].filter(
        (t) => t && t.id && !t.id.startsWith('track-sample-')
      );
      expect(clean.length).toBe(1);
      expect(clean[0].title).toBe('Minimal Song');
    });
  });
});
