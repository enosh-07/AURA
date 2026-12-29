import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { shouldReloadOnResume, STALE_ONLINE_PAUSE_MS } from '../src/utils/resumeRecovery';

describe('Pause & Resume Session Recovery', () => {
  it('reloads when native service was killed, IDLE, empty queue, or errored', () => {
    expect(
      shouldReloadOnResume({
        needsReload: true,
        pausedDurationMs: 1000,
        isOnlineStream: false,
      })
    ).toBe(true);

    expect(
      shouldReloadOnResume({
        playbackState: 'IDLE',
        mediaItemCount: 1,
        pausedDurationMs: 2000,
        isOnlineStream: false,
      })
    ).toBe(true);

    expect(
      shouldReloadOnResume({
        playbackState: 'READY',
        mediaItemCount: 0,
        pausedDurationMs: 2000,
        isOnlineStream: false,
      })
    ).toBe(true);

    expect(
      shouldReloadOnResume({
        playbackState: 'READY',
        mediaItemCount: 3,
        expectedMediaId: 'saavn_a',
        currentMediaId: 'saavn_b',
        pausedDurationMs: 2000,
        isOnlineStream: true,
      })
    ).toBe(true);
  });

  it('reloads online streams after long pause to refresh expired CDN URLs', () => {
    expect(
      shouldReloadOnResume({
        playbackState: 'READY',
        mediaItemCount: 2,
        expectedMediaId: 'saavn_123',
        currentMediaId: 'saavn_123',
        pausedDurationMs: STALE_ONLINE_PAUSE_MS + 1000,
        isOnlineStream: true,
      })
    ).toBe(true);

    // Local/offline track stays hot if still READY in ExoPlayer
    expect(
      shouldReloadOnResume({
        playbackState: 'READY',
        mediaItemCount: 2,
        expectedMediaId: 'local_123',
        currentMediaId: 'local_123',
        pausedDurationMs: STALE_ONLINE_PAUSE_MS + 1000,
        isOnlineStream: false,
      })
    ).toBe(false);

    // Short online pause resumes instantaneously without reloading
    expect(
      shouldReloadOnResume({
        playbackState: 'READY',
        mediaItemCount: 2,
        expectedMediaId: 'saavn_123',
        currentMediaId: 'saavn_123',
        pausedDurationMs: 30_000,
        isOnlineStream: true,
      })
    ).toBe(false);
  });

  it('verifies native ExoPlayer play() reports needsReload & recovers IDLE/ENDED states', () => {
    const pluginJava = fs.readFileSync(
      path.resolve(__dirname, '../android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java'),
      'utf-8'
    );
    expect(pluginJava).toContain('ret.put("needsReload", true)');
    expect(pluginJava).toContain('if (state == Player.STATE_ENDED)');
    expect(pluginJava).toContain('if (state == Player.STATE_IDLE)');
    expect(pluginJava).toContain('player.prepare()');

    const audioStore = fs.readFileSync(
      path.resolve(__dirname, '../src/stores/useAudioStore.ts'),
      'utf-8'
    );
    expect(audioStore).toContain('checkNativeNeedsReload');
    expect(audioStore).toContain('reloadAtResumePosition');
  });
});
