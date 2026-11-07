import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RadioService } from '../src/services/radio.service';
import { QueueManagerService } from '../src/services/queueManager.service';
import { apiClient } from '../src/services/apiClient';
import { Track, RadioSeed, PlayTrackOptions } from '../src/types/audio';
import { useAudioStore } from '../src/stores/useAudioStore';
import { useLibraryStore } from '../src/stores/useLibraryStore';

function createMockTrack(
  id: string,
  title = `Track ${id}`,
  artist = 'Test Artist',
  overrides: Partial<Track> = {}
): Track {
  return {
    id,
    title,
    artist,
    album: 'Test Album',
    albumId: 'album_01',
    duration: 210,
    audioUrl: `https://stream.aura.io/${id}.m4a`,
    streamUrl: `https://stream.aura.io/${id}.m4a`,
    artwork: `https://art.aura.io/${id}.jpg`,
    qualityTier: 'HIGH',
    isOnline: true,
    ...overrides,
  };
}

describe('AURA Mobile — Infinite Song Radio Suite', () => {
  let radioService: RadioService;
  let qm: QueueManagerService;
  let playTrackMock: ReturnType<typeof vi.fn<(track: Track, options?: PlayTrackOptions) => Promise<void>>>;
  let pauseTrackMock: ReturnType<typeof vi.fn<() => void>>;

  const seedTrack = createMockTrack('seed_01', 'Midnight City', 'M83');
  const candidate1 = createMockTrack('cand_01', 'Intro', 'M83');
  const candidate2 = createMockTrack('cand_02', 'Reunion', 'M83');
  const candidate3 = createMockTrack('cand_03', 'Wait', 'M83'); // 3rd M83 track (test diversity cap)
  const candidate4 = createMockTrack('cand_04', 'Outro', 'M83');
  const candidate5 = createMockTrack('cand_05', 'Genesis', 'Grimes');
  const candidate6 = createMockTrack('cand_06', 'Oblivion', 'Grimes');
  const candidate7 = createMockTrack('cand_07', 'Shooting Stars', 'Bag Raiders');
  const candidate8 = createMockTrack('cand_08', 'Instant Crush', 'Daft Punk');

  beforeEach(() => {
    vi.clearAllMocks();

    radioService = RadioService.getInstance();
    qm = QueueManagerService.getInstance();

    radioService.stopRadio();
    qm.clearAllQueues();
    qm.setRepeat('off');
    qm.setShuffle(false);
    qm.setPlayOnce(false);
    qm.setAutoplay(false);

    playTrackMock = vi.fn<(track: Track, options?: PlayTrackOptions) => Promise<void>>().mockResolvedValue(undefined);
    pauseTrackMock = vi.fn<() => void>();
    qm.registerPlaybackDelegates(playTrackMock, pauseTrackMock);

    useAudioStore.setState({
      currentTrack: null,
      isPlaying: false,
      queue: [],
      history: [],
      isRadioActive: false,
      radioSeed: null,
      isReplenishingRadio: false,
      radioExhausted: false,
    });

    useLibraryStore.setState({
      allTracks: [],
      likedTracks: [],
      history: [],
    });

    vi.spyOn(apiClient, 'searchOnline').mockResolvedValue([]);
    vi.spyOn(apiClient, 'searchOnlineCatalog').mockResolvedValue({ tracks: [], artists: [], albums: [] });
  });

  afterEach(() => {
    radioService.stopRadio();
    vi.restoreAllMocks();
  });

  describe('1. Recommendation Logic & Validation', () => {
    it('track-radio seed produces valid, ranked candidates', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([candidate1, candidate5, candidate7]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        artist: seedTrack.artist,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      expect(radioService.isRadioActive()).toBe(true);
      expect(radioService.getCurrentSeed()?.id).toBe(seedTrack.id);

      const snapshot = qm.getSnapshot();
      expect(snapshot.currentTrack?.id).toBe(seedTrack.id);
      expect(snapshot.contextQueue.length).toBeGreaterThan(1);
      // Ensure seed is the currently playing track and initial candidates follow
      expect(snapshot.contextQueue[0].id).toBe(seedTrack.id);
      expect(snapshot.contextQueue.some((t) => t.id === candidate5.id)).toBe(true);
    });

    it('artist radio seed resolves artist candidates and starts playback', async () => {
      vi.spyOn(apiClient, 'getOnlineArtist').mockResolvedValue({
        id: 'artist_m83',
        name: 'M83',
        monthlyListeners: 5000000,
        topTracks: [candidate1, candidate2],
        albums: [],
        singles: [],
      });
      vi.spyOn(apiClient, 'searchOnline').mockResolvedValue([candidate1, candidate2, candidate5]);

      const seed: RadioSeed = {
        type: 'artist',
        id: 'artist_m83',
        title: 'M83',
        artistName: 'M83',
      };

      await radioService.startRadio(seed);

      expect(radioService.isRadioActive()).toBe(true);
      const snapshot = qm.getSnapshot();
      expect(snapshot.currentTrack).toBeTruthy();
      expect(snapshot.contextQueue.length).toBeGreaterThan(0);
      expect(snapshot.playbackContext?.type).toBe('radio');
      expect(snapshot.playbackContext?.name).toContain('Artist Radio');
    });

    it('album radio seed uses album context and discovers related tracks', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([candidate5, candidate7, candidate8]);

      const seed: RadioSeed = {
        type: 'album',
        id: 'album_hurry_up',
        title: 'Hurry Up, We Are Dreaming',
        albumTitle: 'Hurry Up, We Are Dreaming',
        artistName: 'M83',
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      expect(radioService.isRadioActive()).toBe(true);
      const snapshot = qm.getSnapshot();
      expect(snapshot.currentTrack?.id).toBe(seedTrack.id);
      expect(snapshot.playbackContext?.name).toContain('Album Radio');
    });

    it('removes duplicate tracks and duplicate provider IDs', async () => {
      const duplicate1 = createMockTrack('dup_01', 'Solaris', 'Cliff');
      const duplicate2 = createMockTrack('dup_02', 'solaris', 'CLIFF'); // same normalized key
      const duplicate3 = createMockTrack('dup_01', 'Solaris (Alt)', 'Cliff'); // same ID

      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([
        duplicate1,
        duplicate2,
        duplicate3,
        candidate5,
      ]);
      vi.spyOn(apiClient, 'searchOnline').mockResolvedValue([]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      const snapshot = qm.getSnapshot();
      const ids = snapshot.contextQueue.map((t) => t.id);
      // No duplicate IDs
      expect(new Set(ids).size).toBe(ids.length);
      // Only one version of 'Solaris' by 'Cliff' should be retained
      const solarisTracks = snapshot.contextQueue.filter(
        (t) => t.title.toLowerCase().includes('solaris') && t.artist.toLowerCase() === 'cliff'
      );
      expect(solarisTracks.length).toBe(1);
    });

    it('rejects unplayable or invalid candidates without valid stream URLs or titles', async () => {
      const invalidNoUrl = createMockTrack('bad_01', 'Bad Track 1', 'Unknown', {
        audioUrl: '',
        streamUrl: undefined,
      });
      const invalidNoTitle = createMockTrack('bad_02', '   ', 'Unknown', {
        title: '',
      });
      const validTrack = createMockTrack('good_01', 'Good Track', 'Valid Artist');

      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([invalidNoUrl, invalidNoTitle, validTrack]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      const snapshot = qm.getSnapshot();
      expect(snapshot.contextQueue.some((t) => t.id === 'bad_01')).toBe(false);
      expect(snapshot.contextQueue.some((t) => t.id === 'bad_02')).toBe(false);
      expect(snapshot.contextQueue.some((t) => t.id === 'good_01')).toBe(true);
    });

    it('enforces artist diversity limit (caps tracks per artist)', async () => {
      // 4 tracks from M83 and 2 from Grimes and 1 from Daft Punk
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([
        candidate1, // M83 #1
        candidate2, // M83 #2
        candidate3, // M83 #3 (should be excluded by diversity cap of 2 for track radio)
        candidate4, // M83 #4 (should be excluded)
        candidate5, // Grimes #1
        candidate6, // Grimes #2
        candidate8, // Daft Punk #1
      ]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      const snapshot = qm.getSnapshot();
      // In track radio, upcoming tracks from M83 should not exceed max 2
      const upcomingM83 = snapshot.contextQueue.slice(1).filter((t) => t.artist.toLowerCase() === 'm83');
      expect(upcomingM83.length).toBeLessThanOrEqual(2);
    });

    it('ranking is deterministic given the same inputs', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([candidate7, candidate5, candidate8]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);
      const firstRunIds = qm.getSnapshot().contextQueue.map((t) => t.id);

      radioService.stopRadio();
      qm.clearAllQueues();

      await radioService.startRadio(seed, seedTrack);
      const secondRunIds = qm.getSnapshot().contextQueue.map((t) => t.id);

      expect(firstRunIds).toEqual(secondRunIds);
    });

    it('excludes seed track and previously played tracks from recommendations', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([
        seedTrack, // The seed itself!
        candidate1,
        candidate5,
      ]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      const snapshot = qm.getSnapshot();
      // The seed is at index 0 (currentTrack). It must NOT appear again in upcoming queue
      const upcoming = snapshot.contextQueue.slice(1);
      expect(upcoming.some((t) => t.id === seedTrack.id)).toBe(false);
    });
  });

  describe('2. Infinite Queue Management & Concurrency', () => {
    it('replenishes queue when upcoming context count falls below threshold (< 3)', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValueOnce([candidate1]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      // Now context queue has [seedTrack, candidate1] -> upcoming is 1 (< 3)
      expect(qm.getSnapshot().contextQueue.length).toBe(2);

      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValueOnce([candidate5, candidate7, candidate8]);

      const replenished = await radioService.replenishCurrentSession();
      expect(replenished).toBe(true);

      const snapshot = qm.getSnapshot();
      expect(snapshot.contextQueue.length).toBeGreaterThan(2);
      expect(snapshot.contextQueue.some((t) => t.id === candidate5.id)).toBe(true);
    });

    it('does not trigger replenishment when upcoming count is healthy (>= 3)', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([
        candidate1,
        candidate2,
        candidate5,
        candidate7,
      ]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      const spy = vi.spyOn(apiClient, 'getSimilarTracks');
      spy.mockClear();
      const replenished = await radioService.replenishCurrentSession();

      // Should return false and not query provider again
      expect(replenished).toBe(false);
      expect(spy).not.toHaveBeenCalled();
    });

    it('mutex prevents concurrent duplicate replenishment requests', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValueOnce([candidate1]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      let delayedResolve: (tracks: Track[]) => void;
      const delayedPromise = new Promise<Track[]>((resolve) => {
        delayedResolve = resolve;
      });

      vi.spyOn(apiClient, 'getSimilarTracks').mockReturnValue(delayedPromise);

      // Trigger first replenishment (in-flight)
      const promise1 = radioService.replenishCurrentSession();
      expect(radioService.isReplenishing()).toBe(true);

      // Trigger second replenishment while first is in-flight
      const promise2 = radioService.replenishCurrentSession();
      expect(await promise2).toBe(false); // Rejected by mutex lock

      delayedResolve!([candidate5, candidate7]);
      expect(await promise1).toBe(true);
    });

    it('stale session results are discarded when user switches seeds or stops radio', async () => {
      let delayedResolve: (tracks: Track[]) => void;
      const slowPromise = new Promise<Track[]>((resolve) => {
        delayedResolve = resolve;
      });

      vi.spyOn(apiClient, 'getSimilarTracks').mockReturnValue(slowPromise);

      const seed1: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      // Start session 1
      const startPromise1 = radioService.startRadio(seed1, seedTrack);

      // User immediately changes mind and starts Session 2
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([candidate7, candidate8]);
      const seed2: RadioSeed = {
        type: 'track',
        id: candidate5.id,
        title: candidate5.title,
        track: candidate5,
      };
      await radioService.startRadio(seed2, candidate5);

      const activeSessionId = radioService.getSessionId();

      // Now Session 1 finally resolves late
      delayedResolve!([candidate1, candidate2]);
      await startPromise1;

      // Ensure Session 2 was not overwritten or contaminated by Session 1
      expect(radioService.getSessionId()).toBe(activeSessionId);
      expect(qm.getSnapshot().currentTrack?.id).toBe(candidate5.id);
    });

    it('stopping radio deactivates radio mode and prevents further replenishment', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([candidate1]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);
      expect(radioService.isRadioActive()).toBe(true);
      expect(qm.isRadioActiveMode()).toBe(true);

      radioService.stopRadio();

      expect(radioService.isRadioActive()).toBe(false);
      expect(qm.isRadioActiveMode()).toBe(false);

      const replenished = await radioService.replenishCurrentSession();
      expect(replenished).toBe(false);
    });

    it('user-added queue items (Play Next / Add to Queue) take precedence before radio items', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([candidate1, candidate2]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      // User explicitly queues a manual track
      const manualTrack = createMockTrack('manual_01', 'User Choice Track', 'Special Artist');
      qm.addToQueue(manualTrack);

      const snapshot = qm.getSnapshot();
      expect(snapshot.userQueue.length).toBe(1);
      expect(snapshot.userQueue[0].id).toBe('manual_01');

      // Advancing next must play the manual track first before context radio tracks
      await qm.advanceNextTrack('manual');
      expect(qm.getSnapshot().currentTrack?.id).toBe('manual_01');
    });

    it('exhausted recommendations stop fetching and prevent infinite retry loop', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([candidate1]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      // Provider returns 0 candidates repeatedly
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([]);
      vi.spyOn(apiClient, 'searchOnline').mockResolvedValue([]);

      await radioService.replenishCurrentSession(); // failure 1
      expect(radioService.isExhausted()).toBe(false);

      await radioService.replenishCurrentSession(); // failure 2
      expect(radioService.isExhausted()).toBe(false);

      await radioService.replenishCurrentSession(); // failure 3 -> exhausted!
      expect(radioService.isExhausted()).toBe(true);

      // Subsequent replenishment calls immediately return false without calling provider
      const spy = vi.spyOn(apiClient, 'getSimilarTracks');
      spy.mockClear();
      const result = await radioService.replenishCurrentSession();
      expect(result).toBe(false);
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('3. Resilience & Error Handling', () => {
    it('provider timeout or network rejection does not crash and preserves active playback', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockRejectedValue(new Error('Network timeout: 504 Gateway Timeout'));
      vi.spyOn(apiClient, 'searchOnline').mockRejectedValue(new Error('Network offline'));

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      // startRadio must not throw unhandled rejection
      await expect(radioService.startRadio(seed, seedTrack)).resolves.not.toThrow();

      // Current track must still be playing safely
      const snapshot = qm.getSnapshot();
      expect(snapshot.currentTrack?.id).toBe(seedTrack.id);
    });

    it('recovers from temporary provider failure on next replenishment cycle', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValueOnce([candidate1]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      // Fail cycle 1
      vi.spyOn(apiClient, 'getSimilarTracks').mockRejectedValueOnce(new Error('Rate limit 429'));
      vi.spyOn(apiClient, 'searchOnline').mockRejectedValueOnce(new Error('Rate limit 429'));
      await radioService.replenishCurrentSession();

      // Recover cycle 2
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValueOnce([candidate5, candidate7]);
      const recovered = await radioService.replenishCurrentSession();

      expect(recovered).toBe(true);
      expect(qm.getSnapshot().contextQueue.some((t) => t.id === candidate5.id)).toBe(true);
    });
  });

  describe('4. Regression Protection & Audio Engine Independence', () => {
    it('normal playback, shuffle, and repeat outside radio mode are untouched', async () => {
      radioService.stopRadio();
      qm.clearAllQueues();

      const tracks = [candidate1, candidate2, candidate5];
      await qm.play(candidate1, tracks, {
        context: { type: 'playlist', id: 'pl_01', name: 'My Playlist', tracks },
      });

      expect(qm.isRadioActiveMode()).toBe(false);
      expect(qm.getSnapshot().playbackContext?.type).toBe('playlist');

      qm.setShuffle(true);
      expect(qm.getSnapshot().shuffle).toBe(true);

      qm.setRepeat('all');
      expect(qm.getSnapshot().repeat).toBe('all');
    });

    it('starting and stopping radio does not modify equalizer or audio quality preferences', async () => {
      const initialStoreState = useAudioStore.getState();
      const initialCaps = initialStoreState.nativeEqualizerCapabilities;
      const initialQuality = initialStoreState.actualDeliveredQuality;

      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([candidate1, candidate5]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);
      radioService.stopRadio();

      const postStoreState = useAudioStore.getState();
      expect(postStoreState.nativeEqualizerCapabilities).toEqual(initialCaps);
      expect(postStoreState.actualDeliveredQuality).toEqual(initialQuality);
    });

    it('radio uses existing playback delegates rather than spawning a second player', async () => {
      vi.spyOn(apiClient, 'getSimilarTracks').mockResolvedValue([candidate1]);

      const seed: RadioSeed = {
        type: 'track',
        id: seedTrack.id,
        title: seedTrack.title,
        track: seedTrack,
      };

      await radioService.startRadio(seed, seedTrack);

      expect(playTrackMock).toHaveBeenCalledTimes(1);
      expect(playTrackMock).toHaveBeenCalledWith(
        seedTrack,
        expect.objectContaining({
          context: expect.objectContaining({ type: 'radio' }),
        })
      );
    });
  });
});
