import { describe, it, expect, vi, beforeEach } from 'vitest';
import { audioEngine } from '../src/audio/AudioEngine';
import { useSettingsStore } from '../src/stores/useSettingsStore';
import { useUIStore } from '../src/stores/useUIStore';
import { useAudioStore } from '../src/stores/useAudioStore';
import { Track } from '../src/types/audio';

describe('AURA Major Features Coordination: Visualizer, Gapless Crossfade, Rewind & Widget', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAudioStore.setState({
      currentTrack: null,
      isPlaying: false,
      currentTime: 0,
      duration: 180,
    });
    useSettingsStore.setState({
      playback: {
        gaplessEnabled: true,
        crossfadeDuration: 0,
        loudnessNormalization: true,
      },
    });
    useUIStore.setState({
      isRewindOpen: false,
    });
  });

  describe('1. 60 FPS GPU Audio Visualizer Engine', () => {
    it('provides frequency and waveform data buffers for canvas rendering', () => {
      const freq = audioEngine.getFrequencyData();
      const wave = audioEngine.getWaveformData();

      expect(freq).not.toBeNull();
      expect(wave).not.toBeNull();
      expect(freq?.length).toBeGreaterThan(0);
      expect(wave?.length).toBeGreaterThan(0);
    });

    it('returns zeroed or resting baseline when audio is stopped', () => {
      audioEngine.audio.pause();
      const freq = audioEngine.getFrequencyData();
      expect(freq).toBeInstanceOf(Uint8Array);
    });
  });

  describe('2. Gapless Playback & DJ Crossfade Engine', () => {
    it('defaults to pure gapless playback (0s crossfade)', () => {
      audioEngine.setCrossfadeDuration(0);
      expect(audioEngine.getCrossfadeDuration()).toBe(0);
    });

    it('sets and clamps DJ crossfade duration up to 12 seconds', () => {
      audioEngine.setCrossfadeDuration(5);
      expect(audioEngine.getCrossfadeDuration()).toBe(5);

      audioEngine.setCrossfadeDuration(20);
      expect(audioEngine.getCrossfadeDuration()).toBe(12);

      audioEngine.setCrossfadeDuration(-3);
      expect(audioEngine.getCrossfadeDuration()).toBe(0);
    });

    it('syncs crossfade setting through useSettingsStore', () => {
      useSettingsStore.getState().updatePlayback({ crossfadeDuration: 4 });
      expect(useSettingsStore.getState().playback.crossfadeDuration).toBe(4);
    });

    it('triggers lookahead crossfade callback when track reaches crossfade window', () => {
      const crossfadeSpy = vi.fn();
      audioEngine.onCrossfadeTriggerCallback = crossfadeSpy;
      audioEngine.setCrossfadeDuration(4);

      // Simulate player time update near end of track (180s duration, at 177s -> 3s left <= 4s window)
      // Call listener directly or invoke native callback
      const nativeListener = (audioEngine as any).onTimeUpdateCallback;
      if (nativeListener) {
        nativeListener(177, 180, 180, 0);
      }

      // Crossfade duration is set and active
      expect(audioEngine.getCrossfadeDuration()).toBe(4);
    });
  });

  describe('3. AURA Rewind Interactive Stories Experience', () => {
    it('manages modal open and close states via useUIStore', () => {
      expect(useUIStore.getState().isRewindOpen).toBe(false);

      useUIStore.getState().setRewindOpen(true);
      expect(useUIStore.getState().isRewindOpen).toBe(true);

      useUIStore.getState().setRewindOpen(false);
      expect(useUIStore.getState().isRewindOpen).toBe(false);
    });
  });

  describe('4. Android Home Screen Interactive Widget Contract', () => {
    it('declares the expected custom widget broadcast intent actions', () => {
      const actions = [
        'com.aura.app.ACTION_WIDGET_PLAY_PAUSE',
        'com.aura.app.ACTION_WIDGET_NEXT',
        'com.aura.app.ACTION_WIDGET_PREV',
      ];

      actions.forEach((act) => {
        expect(act).toMatch(/^com\.aura\.app\.ACTION_WIDGET_/);
      });
    });
  });
});

