import { describe, it, expect, beforeEach, vi } from 'vitest';
import { QueueManagerService } from '../src/services/queueManager.service';
import { useAudioStore } from '../src/stores/useAudioStore';
import { Track, PlaybackContext, PlayTrackOptions } from '../src/types/audio';
import { errorLogger } from '../src/utils/errorLogger';

function createMockTrack(id: string, title = `Track ${id}`, artist = 'Test Artist'): Track {
  return {
    id,
    title,
    artist,
    genre: 'Electronic',
    album: 'Audiophile Master',
    duration: 180,
    audioUrl: `https://stream.aura.io/${id}.mp3`,
    artwork: `https://art.aura.io/${id}.jpg`,
    qualityTier: 'HIGH',
    isOnline: true,
  };
}

describe('P1 & P2 — Playback Progression, Shuffle, Repeat & Play Once Stability', () => {
  let qm: QueueManagerService;
  let playTrackMock: ReturnType<typeof vi.fn<(track: Track, options?: PlayTrackOptions) => Promise<void>>>;
  let pauseTrackMock: ReturnType<typeof vi.fn<() => void>>;

  const t1 = createMockTrack('track_1', 'Genesis', 'Artist A');
  const t2 = createMockTrack('track_2', 'Horizon', 'Artist B');
  const t3 = createMockTrack('track_3', 'Zenith', 'Artist C');
  const trackList = [t1, t2, t3];
  const albumContext: PlaybackContext = {
    type: 'album',
    id: 'album_master',
    name: 'Audiophile Master',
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
    qm.registerPlaybackDelegates(playTrackMock, pauseTrackMock);
  });

  it('P1: Normal completion advances automatically to the next track in album/playlist', async () => {
    await qm.play(t1, trackList, { context: albumContext });
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_1');

    // Simulate natural end of song 1
    await qm.advanceNextTrack('natural');
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_2');
    expect(qm.getSnapshot().contextIndex).toBe(1);

    // Simulate natural end of song 2
    await qm.advanceNextTrack('natural');
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_3');
    expect(qm.getSnapshot().contextIndex).toBe(2);
  });

  it('P1: Repeat Off stops cleanly at queue boundary without looping', async () => {
    await qm.play(t3, trackList, { context: albumContext });
    qm.setRepeat('off');

    // Track 3 completes naturally at the end of album
    await qm.advanceNextTrack('natural');
    expect(pauseTrackMock).toHaveBeenCalled();
  });

  it('P1: Repeat All wraps back to the start of the queue', async () => {
    await qm.play(t3, trackList, { context: albumContext });
    qm.setRepeat('all');

    await qm.advanceNextTrack('natural');
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_1');
    expect(qm.getSnapshot().contextIndex).toBe(0);
  });

  it('P1: Repeat One replays current track on natural completion', async () => {
    await qm.play(t2, trackList, { context: albumContext });
    qm.setRepeat('one');
    playTrackMock.mockClear();

    await qm.advanceNextTrack('natural');
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_2');
    expect(playTrackMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'track_2' }),
      expect.objectContaining({ transitionReason: 'natural_completion' })
    );
  });

  it('P1: Play Once halts playback upon natural completion, resets flag, and restores progression on next action', async () => {
    await qm.play(t1, trackList, { context: albumContext });
    qm.setPlayOnce(true);
    pauseTrackMock.mockClear();

    await qm.advanceNextTrack('natural');
    expect(pauseTrackMock).toHaveBeenCalled();
    // Current track should remain t1
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_1');
    // Play Once flag must be reset upon natural completion
    expect(qm.getPlayOnce()).toBe(false);

    // Next user action (e.g. tapping Next) must progress normally to track 2
    await qm.advanceNextTrack('manual');
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_2');
    expect(qm.getSnapshot().contextIndex).toBe(1);
  });

  it('P2: Disabling Play Once restores normal automatic advancement', async () => {
    await qm.play(t1, trackList, { context: albumContext });
    qm.setPlayOnce(true);
    expect(qm.getPlayOnce()).toBe(true);

    // Turn off Play Once
    qm.setPlayOnce(false);
    expect(qm.getPlayOnce()).toBe(false);

    // Should advance normally to track 2
    await qm.advanceNextTrack('natural');
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_2');
  });

  it('P2: Enforces mutual exclusivity between Play Once and Repeat modes', () => {
    // 1. Setting Play Once disables Repeat
    qm.setRepeat('all');
    expect(qm.getRepeat()).toBe('all');
    qm.setPlayOnce(true);
    expect(qm.getPlayOnce()).toBe(true);
    expect(qm.getRepeat()).toBe('off');

    // 2. Setting Repeat disables Play Once
    qm.setRepeat('one');
    expect(qm.getRepeat()).toBe('one');
    expect(qm.getPlayOnce()).toBe(false);
  });

  it('P2: Zustand audio store cycleRepeat and setPlayOnce maintain mutual exclusivity', () => {
    const store = useAudioStore.getState();

    // Toggle Play Once ON
    store.setPlayOnce(true);
    expect(useAudioStore.getState().playOnce).toBe(true);
    expect(useAudioStore.getState().repeat).toBe('off');

    // Cycling repeat to 'all' turns Play Once OFF
    store.cycleRepeat(); // off -> all
    expect(useAudioStore.getState().repeat).toBe('all');
    expect(useAudioStore.getState().playOnce).toBe(false);

    // Toggling Play Once ON turns repeat OFF
    store.togglePlayOnce();
    expect(useAudioStore.getState().playOnce).toBe(true);
    expect(useAudioStore.getState().repeat).toBe('off');
  });

  it('P1: Duplicate completion events do not skip tracks (concurrency debounce)', async () => {
    await qm.play(t1, trackList, { context: albumContext });
    playTrackMock.mockClear();

    // Fire two completion events in rapid succession
    const call1 = qm.advanceNextTrack('natural');
    const call2 = qm.advanceNextTrack('natural');
    await Promise.all([call1, call2]);

    // Should have advanced exactly once to track 2
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_2');
    expect(qm.getSnapshot().contextIndex).toBe(1);
  });

  it('P2: Shuffle generates valid non-empty sequence and preserves current playing track', async () => {
    await qm.play(t1, trackList, { context: albumContext });
    qm.setShuffle(true);
    expect(qm.getShuffle()).toBe(true);
    expect(qm.getSnapshot().currentTrack?.id).toBe('track_1');

    // Next track must be one of the eligible remaining tracks (t2 or t3)
    await qm.advanceNextTrack('manual');
    const newTrackId = qm.getSnapshot().currentTrack?.id;
    expect(['track_2', 'track_3']).toContain(newTrackId);
  });
});

describe('P0 — Error Logger Sanitization & Reliability', () => {
  it('sanitizes authentication bearer tokens, JWTs, and query parameters', () => {
    const rawError = new Error('Request failed with Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-ID and url https://api.aura.io/stream?token=secret123456');
    errorLogger.log(rawError, 'TestComponent');

    const logs = errorLogger.getLogs();
    expect(logs.length).toBeGreaterThan(0);
    const lastLog = logs[logs.length - 1];

    expect(lastLog.message).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9');
    expect(lastLog.message).not.toContain('secret123456');
    expect(lastLog.message).toContain('Bearer [REDACTED]');
    expect(lastLog.componentStack).toBe('TestComponent');
  });
});
