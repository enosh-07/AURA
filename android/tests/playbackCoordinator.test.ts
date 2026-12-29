import { describe, it, expect, beforeEach, vi } from 'vitest';
import { playbackCoordinator } from '../src/services/playbackCoordinator.service';
import { queueManager } from '../src/services/queueManager.service';
import { audioEngine } from '../src/audio/AudioEngine';
import { useAudioStore } from '../src/stores/useAudioStore';
import { Track, PlaybackContext } from '../src/types/audio';

function createMockTrack(id: string, title = `Track ${id}`, artist = 'Test Artist'): Track {
  return {
    id,
    title,
    artist,
    genre: 'Soundtrack',
    album: 'Master OST',
    duration: 210,
    audioUrl: `https://stream.aura.io/${id}.mp3`,
    artwork: `https://art.aura.io/${id}.jpg`,
    qualityTier: 'HIGH',
    isOnline: true,
  };
}

describe('PHASE 1: Single Playback Coordinator & Queue Lookahead Integrity', () => {
  const t1 = createMockTrack('track_001', 'First Light', 'Composer A');
  const t2 = createMockTrack('track_002', 'Midnight Run', 'Composer B');
  const t3 = createMockTrack('track_003', 'Sunrise', 'Composer C');
  const trackList = [t1, t2, t3];
  const albumContext: PlaybackContext = {
    type: 'album',
    id: 'album_master_ost',
    name: 'Master OST',
    tracks: trackList,
  };

  beforeEach(() => {
    playbackCoordinator.resetTimestampsForTesting();
    queueManager.clearAllQueues();
    queueManager.setRepeat('off');
    queueManager.setShuffle(false);
    queueManager.setPlayOnce(false);
    queueManager.setAutoplay(false);
    useAudioStore.setState({ currentTrack: null, isPlaying: false, queue: [] });
  });

  describe('1. Monotonic Request ID & Stale Request Protection', () => {
    it('generates a unique monotonically increasing request ID on each track selection', async () => {
      const initialId = playbackCoordinator.getActiveRequestId();

      await playbackCoordinator.requestPlayback(t1, trackList, { context: albumContext });
      const id1 = playbackCoordinator.getActiveRequestId();
      expect(id1).toBeGreaterThan(initialId);

      await playbackCoordinator.requestPlayback(t2, trackList, { context: albumContext });
      const id2 = playbackCoordinator.getActiveRequestId();
      expect(id2).toBeGreaterThan(id1);
    });

    it('ensures rapid consecutive clicks do not allow older requests to overwrite newer selections', async () => {
      // Simulate fast consecutive user clicks
      const p1 = playbackCoordinator.requestPlayback(t1, trackList, { context: albumContext });
      const p2 = playbackCoordinator.requestPlayback(t2, trackList, { context: albumContext });
      const p3 = playbackCoordinator.requestPlayback(t3, trackList, { context: albumContext });

      await Promise.all([p1, p2, p3]);

      // The authoritative active track must be the final clicked track (t3)
      expect(queueManager.getSnapshot().currentTrack?.id).toBe('track_003');
    });
  });

  describe('2. Comprehensive getNextUpcomingTrack Lookahead Accuracy', () => {
    it('returns null when playOnce is active', async () => {
      await queueManager.play(t1, trackList, { context: albumContext });
      queueManager.setPlayOnce(true);

      const upcoming = queueManager.getNextUpcomingTrack();
      expect(upcoming).toBeNull();
    });

    it('returns current track when repeat is "one"', async () => {
      await queueManager.play(t2, trackList, { context: albumContext });
      queueManager.setRepeat('one');

      const upcoming = queueManager.getNextUpcomingTrack();
      expect(upcoming?.id).toBe('track_002');
    });

    it('returns sequential next track under normal playback', async () => {
      await queueManager.play(t1, trackList, { context: albumContext });
      queueManager.setRepeat('off');
      queueManager.setShuffle(false);

      const upcoming = queueManager.getNextUpcomingTrack();
      expect(upcoming?.id).toBe('track_002');
    });

    it('wraps to track 0 when at queue end and repeat is "all"', async () => {
      await queueManager.play(t3, trackList, { context: albumContext });
      queueManager.setRepeat('all');
      queueManager.setShuffle(false);

      const upcoming = queueManager.getNextUpcomingTrack();
      expect(upcoming?.id).toBe('track_001');
    });

    it('returns correct shuffled candidate when shuffle is enabled', async () => {
      await queueManager.play(t1, trackList, { context: albumContext });
      queueManager.setShuffle(true);

      const upcoming = queueManager.getNextUpcomingTrack();
      expect(upcoming).toBeDefined();
      expect(upcoming?.id).not.toBe('track_001');
      expect(['track_002', 'track_003']).toContain(upcoming?.id);
    });
  });

  describe('3. Authoritative Native MediaItem Transitions', () => {
    it('seamlessly synchronizes state on REASON_AUTO without reloading audio', async () => {
      await queueManager.play(t1, trackList, { context: albumContext });
      expect(queueManager.getSnapshot().currentTrack?.id).toBe('track_001');

      const playTrackSpy = vi.spyOn(audioEngine, 'playTrack');

      // Native ExoPlayer automatically transitioned from t1 to lookahead t2
      playbackCoordinator.handleNativeTransition({
        reason: 1, // MEDIA_ITEM_TRANSITION_REASON_AUTO
        title: t2.title,
        artist: t2.artist,
      });

      // Queue manager and React store must reflect t2
      expect(queueManager.getSnapshot().currentTrack?.id).toBe('track_002');
      expect(useAudioStore.getState().currentTrack?.id).toBe('track_002');

      // Crucial: AudioEngine.playTrack must NOT be invoked again because ExoPlayer is ALREADY playing t2
      expect(playTrackSpy).not.toHaveBeenCalled();

      playTrackSpy.mockRestore();
    });

    it('synchronizes state when REASON_SEEK is triggered from Notification/Bluetooth Next button', async () => {
      await queueManager.play(t1, trackList, { context: albumContext });

      playbackCoordinator.handleNativeTransition({
        reason: 2, // MEDIA_ITEM_TRANSITION_REASON_SEEK
        title: t2.title,
        artist: t2.artist,
      });

      expect(queueManager.getSnapshot().currentTrack?.id).toBe('track_002');
      expect(useAudioStore.getState().currentTrack?.id).toBe('track_002');
    });

    it('ignores REASON_SEEK when target is the current track (prevents skipping during seek/load)', async () => {
      await queueManager.play(t1, trackList, { context: albumContext });

      playbackCoordinator.handleNativeTransition({
        reason: 2, // MEDIA_ITEM_TRANSITION_REASON_SEEK
        title: t1.title, // Event is for the current track t1
        artist: t1.artist,
      });

      // Must remain strictly on t1
      expect(queueManager.getSnapshot().currentTrack?.id).toBe('track_001');
      expect(useAudioStore.getState().currentTrack?.id).toBe('track_001');
    });

    it('ignores REASON_PLAYLIST_CHANGED (reason = 3) to prevent premature skipping on manual load', async () => {
      await queueManager.play(t1, trackList, { context: albumContext });

      playbackCoordinator.handleNativeTransition({
        reason: 3, // MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED
        title: t1.title,
        artist: t1.artist,
      });

      // Must remain strictly on t1
      expect(queueManager.getSnapshot().currentTrack?.id).toBe('track_001');
      expect(useAudioStore.getState().currentTrack?.id).toBe('track_001');
    });

    it('advances queue on unexpected REASON_REPEAT (reason = 0) when repeat is off', async () => {
      await queueManager.play(t1, trackList, { context: albumContext });
      queueManager.setRepeat('off');
      const advanceSpy = vi.spyOn(queueManager, 'advanceNextTrack');

      playbackCoordinator.handleNativeTransition({
        reason: 0, // MEDIA_ITEM_TRANSITION_REASON_REPEAT
        mediaId: t1.id,
        title: t1.title,
      });

      expect(advanceSpy).toHaveBeenCalledWith('natural');
      advanceSpy.mockRestore();
    });

    it('keeps full native playlist synced instead of truncating via setNextTrack during lookahead transition', async () => {
      await queueManager.play(t1, trackList, { context: albumContext });
      const syncQueueSpy = vi.spyOn(audioEngine, 'syncNativeQueue');
      const setNextSpy = vi.spyOn(audioEngine, 'setNextTrack');

      playbackCoordinator.handleNativeTransition({
        reason: 1, // MEDIA_ITEM_TRANSITION_REASON_AUTO
        mediaId: t2.id,
        title: t2.title,
      });

      expect(syncQueueSpy).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: 'track_001' }),
          expect.objectContaining({ id: 'track_002' }),
          expect.objectContaining({ id: 'track_003' }),
        ]),
        expect.objectContaining({ id: 'track_002' }),
        'off',
        true
      );
      expect(setNextSpy).not.toHaveBeenCalled();
      syncQueueSpy.mockRestore();
      setNextSpy.mockRestore();
    });

    it('expands partial album context queue when full album tracks arrive', async () => {
      const partialAlbumCtx: PlaybackContext = {
        type: 'album',
        id: 'album_master_ost',
        name: 'Master OST',
        tracks: [t1],
      };
      await queueManager.play(t1, [t1], { context: partialAlbumCtx });
      expect(queueManager.getSnapshot().contextQueue.length).toBe(1);

      queueManager.updateContextTracksIfActive('album_master_ost', trackList);
      const snap = queueManager.getSnapshot();
      expect(snap.contextQueue.length).toBe(3);
      expect(snap.currentTrack?.id).toBe('track_001');
      expect(queueManager.getNextUpcomingTrack()?.id).toBe('track_002');
    });
  });

  describe('4. Track-Ended Debouncing & Manual Selection Guards', () => {
    it('suppresses dying trackEnded events emitted within 1500ms of manual selection', async () => {
      const advanceSpy = vi.spyOn(queueManager, 'advanceNextTrack');

      // User manually selects t1
      await playbackCoordinator.requestPlayback(t1, trackList, { context: albumContext });

      // Dying trackEnded event from previous player teardown arrives immediately
      playbackCoordinator.handleTrackEnded();

      // Must NOT advance queue because of manual selection guard
      expect(advanceSpy).not.toHaveBeenCalled();

      advanceSpy.mockRestore();
    });

    it('debounces rapid duplicate ended events', () => {
      const advanceSpy = vi.spyOn(queueManager, 'advanceNextTrack');

      playbackCoordinator.handleTrackEnded();
      playbackCoordinator.handleTrackEnded();
      playbackCoordinator.handleTrackEnded();

      // Only one advance should be triggered
      expect(advanceSpy).toHaveBeenCalledTimes(1);

      advanceSpy.mockRestore();
    });
  });
});
