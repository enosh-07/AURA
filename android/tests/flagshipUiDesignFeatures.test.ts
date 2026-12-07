import { describe, it, expect, beforeEach } from 'vitest';
import { useSettingsStore } from '../src/stores/useSettingsStore';
import { themeService, THEME_PRESETS } from '../src/services/themeService';
import { useAudioStore } from '../src/stores/useAudioStore';
import { Track } from '../src/types/audio';

describe('Flagship UI Design Features (1, 2, 4, 5, 6, 7)', () => {
  beforeEach(() => {
    useSettingsStore.getState().resetAllSettings();
  });

  describe('Feature 5: Collector\'s Showcase (Jewel Case & Vinyl)', () => {
    it('supports jewel_case and vinyl artwork presentation modes', () => {
      const { setNowPlayingArtworkMode } = useSettingsStore.getState();
      
      setNowPlayingArtworkMode('jewel_case');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('jewel_case');

      setNowPlayingArtworkMode('vinyl');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('vinyl');

      setNowPlayingArtworkMode('balanced');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('balanced');
    });
  });

  describe('Feature 7: Chameleon Dynamic UI & OLED True Black Engine', () => {
    it('allows toggling OLED True Black mode in SettingsStore', () => {
      expect(useSettingsStore.getState().appearance.oledMode).toBe(false);

      useSettingsStore.getState().setOledMode(true);
      expect(useSettingsStore.getState().appearance.oledMode).toBe(true);

      useSettingsStore.getState().setOledMode(false);
      expect(useSettingsStore.getState().appearance.oledMode).toBe(false);
    });

    it('enforces true #000000 black background and deep obsidian surfaces when OLED mode is active', () => {
      useSettingsStore.getState().setOledMode(true);

      const preset = THEME_PRESETS['midnight-purple'];
      themeService.applyTheme(preset);

      const activeTheme = themeService.getCurrentTheme();
      expect(activeTheme.bg).toBe('#000000');
      expect(activeTheme.surface).toBe('#050507');
      expect(activeTheme.surfaceElevated).toBe('#0c0d12');
      // Preserves vibrant neon accent
      expect(activeTheme.accent).toBe(preset.accent);
    });

    it('restores standard preset background colors when OLED mode is disabled', () => {
      useSettingsStore.getState().setOledMode(false);

      const preset = THEME_PRESETS['midnight-purple'];
      themeService.applyTheme(preset);

      const activeTheme = themeService.getCurrentTheme();
      expect(activeTheme.bg).toBe(preset.bg);
      expect(activeTheme.surface).toBe(preset.surface);
      expect(activeTheme.accent).toBe(preset.accent);
    });
  });

  describe('Feature 6: Bento Grid & Adaptive Layout Models', () => {
    it('correctly associates track metadata for Quick Resume candidate', async () => {
      const mockTrack: Track = {
        id: 'track-bento-1',
        title: 'Starboy',
        artist: 'The Weeknd',
        duration: 230,
        artwork: 'https://example.com/art.jpg',
        streamUrl: 'https://example.com/stream.m4a',
        codec: 'AAC',
        bitrate: '320kbps',
      };

      await useAudioStore.getState().playTrack(mockTrack, [mockTrack]).catch(() => {});
      expect(useAudioStore.getState().currentTrack?.id).toBe('track-bento-1');
    });
  });
});

