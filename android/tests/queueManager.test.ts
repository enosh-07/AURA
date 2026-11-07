import { describe, it, expect, beforeEach, vi } from 'vitest';
import { QueueManagerService, QueueSnapshot } from '../src/services/queueManager.service';
import { Track, PlaybackContext, PlayTrackOptions } from '../src/types/audio';

function createMockTrack(id: string, title = `Track ${id}`, artist = 'Test Artist'): Track {
  return {
    id,
    title,
    artist,
    album: 'Master Album',
    albumId: 'album_01',
    duration: 200,
    audioUrl: `https://cdn.aura.io/tracks/${id}_320.mp4`,
    artwork: `https://cdn.aura.io/art/${id}_500x500.jpg`,
    codec: 'AAC',
    bitrate: 320,
    qualityTier: 'HIGH',
    isOnline: true,
  };
}

describe('QueueManagerService — Queue Orchestration & Playback State Machine', () => {
  let qm: QueueManagerService;
  let playTrackMock: ReturnType<typeof vi.fn<(track: Track, options?: PlayTrackOptions) => Promise<void>>>;
  let pauseTrackMock: ReturnType<typeof vi.fn<() => void>>;

  const t1 = createMockTrack('t1', 'Song One');
  const t2 = createMockTrack('t2', 'Song Two');
  const t3 = createMockTrack('t3', 'Song Three');
  const trackList = [t1, t2, t3];
  const contextAlbum: PlaybackContext = {
    type: 'album',
    id: 'album_01',
    name: 'Master Album',
    tracks: trackList,
  };

  beforeEach(() => {
    qm = QueueManagerService.getInstance();
    qm.clearAllQueues();
    qm.setRepeat('off');
    qm.setShuffle(false);
    qm.setPlayOnce(false);
    qm.setAutoplay(false);

    playTrackMock = vi.fn<(track: Track, options?: PlayTrackOptions) => Promise<void>>().mockResolvedValue(undefined);
    pauseTrackMock = vi.fn<() => void>();

    // registerPlaybackDelegates accepts (playDelegate, pauseDelegate) directly
    qm.registerPlaybackDelegates(playTrackMock, pauseTrackMock);
  });

  describe('1. Context Loading & Initial Playback', () => {
    it('loads context album and plays requested track', async () => {
      await qm.play(t1, trackList, { context: contextAlbum });

      const snapshot = qm.getSnapshot();
      expect(snapshot.currentTrack?.id).toBe('t1');
      expect(snapshot.contextQueue.length).toBe(3);
      expect(snapshot.contextIndex).toBe(0);
      expect(snapshot.effectiveQueue.length).toBe(3);
      expect(playTrackMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: 't1' }),
        expect.anything()
      );
    });

    it('emits snapshot notifications to subscribers on state change', async () => {
      const listener = vi.fn();
      const unsubscribe = qm.subscribe(listener);

      // Initial call on subscribe
      expect(listener).toHaveBeenCalled();
      const initialCallCount = listener.mock.calls.length;

      await qm.play(t2, trackList, { context: contextAlbum });
      expect(listener.mock.calls.length).toBeGreaterThan(initialCallCount);
      const latestSnapshot: QueueSnapshot = listener.mock.calls[listener.mock.calls.length - 1][0];
      expect(latestSnapshot.currentTrack?.id).toBe('t2');
      expect(latestSnapshot.contextIndex).toBe(1);

      unsubscribe();
    });
  });

  describe('2. Queue Advancement & Track Progression', () => {
    beforeEach(async () => {
      await qm.play(t1, trackList, { context: contextAlbum });
      playTrackMock.mockClear();
    });

    it('advances sequentially through context queue on manual skip', async () => {
      await qm.advanceNextTrack('manual');
      expect(qm.getSnapshot().currentTrack?.id).toBe('t2');
      expect(qm.getSnapshot().contextIndex).toBe(1);

      await qm.advanceNextTrack('manual');
      expect(qm.getSnapshot().currentTrack?.id).toBe('t3');
      expect(qm.getSnapshot().contextIndex).toBe(2);
    });

    it('pauses playback when reaching the end of queue with repeat=off and autoplay=off', async () => {
      await qm.advanceNextTrack('manual'); // t2
      await qm.advanceNextTrack('manual'); // t3
      await qm.advanceNextTrack('natural'); // end of context queue

      expect(pauseTrackMock).toHaveBeenCalled();
    });

    it('loops back to beginning of context queue when repeat=all', async () => {
      qm.setRepeat('all');
      await qm.advanceNextTrack('manual'); // t2
      await qm.advanceNextTrack('manual'); // t3
      await qm.advanceNextTrack('manual'); // should loop to t1

      expect(qm.getSnapshot().currentTrack?.id).toBe('t1');
      expect(qm.getSnapshot().contextIndex).toBe(0);
    });

    it('replays same track on natural finish when repeat=one', async () => {
      qm.setRepeat('one');
      await qm.advanceNextTrack('natural');

      expect(qm.getSnapshot().currentTrack?.id).toBe('t1');
      expect(playTrackMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: 't1' }),
        expect.objectContaining({ transitionReason: 'natural_completion' })
      );
    });
  });

  describe('3. Previous Track Behavior', () => {
    beforeEach(async () => {
      await qm.play(t2, trackList, { context: contextAlbum });
      playTrackMock.mockClear();
    });

    it('restarts current song from beginning if currentTime > 3 seconds', async () => {
      await qm.advancePrevTrack(4.5);
      expect(playTrackMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: 't2' }),
        expect.objectContaining({ transitionReason: 'manual' })
      );
      expect(qm.getSnapshot().currentTrack?.id).toBe('t2');
    });

    it('steps back to previous context song if currentTime <= 3 seconds', async () => {
      await qm.advancePrevTrack(1.2);
      expect(qm.getSnapshot().currentTrack?.id).toBe('t1');
      expect(qm.getSnapshot().contextIndex).toBe(0);
    });
  });

  describe('4. User Queue Prioritization', () => {
    beforeEach(async () => {
      await qm.play(t1, trackList, { context: contextAlbum });
      playTrackMock.mockClear();
    });

    it('playNext inserts track at top of user queue and plays it before upcoming context songs', async () => {
      const priorityTrack = createMockTrack('urgent_1', 'Urgent Track');
      qm.playNext(priorityTrack);

      expect(qm.getSnapshot().userQueue.length).toBe(1);
      expect(qm.getSnapshot().userQueue[0].id).toBe('urgent_1');

      await qm.advanceNextTrack('manual');
      expect(qm.getSnapshot().currentTrack?.id).toBe('urgent_1');
      expect(qm.getSnapshot().userQueue.length).toBe(0);

      // Next skip should resume next context track (t2)
      await qm.advanceNextTrack('manual');
      expect(qm.getSnapshot().currentTrack?.id).toBe('t2');
      expect(qm.getSnapshot().contextIndex).toBe(1);
    });

    it('addToQueue appends track to the end of user queue', () => {
      const q1 = createMockTrack('q1');
      const q2 = createMockTrack('q2');

      qm.addToQueue(q1);
      qm.addToQueue(q2);

      const snapshot = qm.getSnapshot();
      expect(snapshot.userQueue.length).toBe(2);
      expect(snapshot.userQueue[0].id).toBe('q1');
      expect(snapshot.userQueue[1].id).toBe('q2');

      qm.removeFromUserQueue(0);
      expect(qm.getSnapshot().userQueue.length).toBe(1);
      expect(qm.getSnapshot().userQueue[0].id).toBe('q2');

      qm.clearUserQueue();
      expect(qm.getSnapshot().userQueue.length).toBe(0);
    });
  });

  describe('5. Shuffle State Machine', () => {
    beforeEach(async () => {
      await qm.play(t1, trackList, { context: contextAlbum });
    });

    it('toggles shuffle and preserves currently playing track at index 0', () => {
      qm.setShuffle(true);
      expect(qm.getShuffle()).toBe(true);

      const snapshot = qm.getSnapshot();
      expect(snapshot.shuffle).toBe(true);
      expect(snapshot.currentTrack?.id).toBe('t1');

      qm.setShuffle(false);
      expect(qm.getShuffle()).toBe(false);
      expect(qm.getSnapshot().currentTrack?.id).toBe('t1');
    });
  });

  describe('6. Play Once Safeguard', () => {
    beforeEach(async () => {
      await qm.play(t1, trackList, { context: contextAlbum });
      pauseTrackMock.mockClear();
    });

    it('pauses playback on natural end when playOnce is active', async () => {
      qm.setPlayOnce(true);
      expect(qm.getPlayOnce()).toBe(true);

      await qm.advanceNextTrack('natural');

      expect(pauseTrackMock).toHaveBeenCalled();
    });
  });
});
