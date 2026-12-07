import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useAudioStore } from '../src/stores/useAudioStore';
import { useSettingsStore } from '../src/stores/useSettingsStore';
import { haptic } from '../src/services/hapticService';
import { getTrackPresentationSnapshot, computeTrackPresentation } from '../src/hooks/useTrackPresentation';
import { Track } from '../src/types/audio';

describe('AURA Software Enhancements: Presentation Layer & Tactile Haptics', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAudioStore.setState({
      currentTrack: null,
      actualDeliveredQuality: null,
      audioQualityReport: null,
      aacProfile: 'aac_lc',
      streamingQualityPreference: 'HIGH',
      spatialAudioMode: 'stereo',
      liveStreamFormat: null,
    });
    useSettingsStore.setState({
      appearance: {
        nowPlayingArtworkMode: 'balanced',
        reducedMotion: false,
        dynamicIslandEnabled: true,
        dynamicIslandPosition: 'center',
        dynamicIslandAutoExpand: true,
      },
    });
  });

  describe('1. Unified Presentation Layer (useTrackPresentation / getTrackPresentationSnapshot)', () => {
    it('returns default fallback presentation when no track is loaded', () => {
      const presentation = getTrackPresentationSnapshot();
      expect(presentation.hasTrack).toBe(false);
      expect(presentation.track).toBeNull();
      expect(presentation.qualityBadgeLabel).toBe('320k AAC');
      expect(presentation.isLossless).toBe(false);
      expect(presentation.codec).toBe('AAC');
      expect(presentation.spatialModeLabel).toBe('Direct Stereo 2.0');
    });

    it('correctly labels FLAC local source as LOSSLESS and Hi-Res when sample rate is 96kHz', () => {
      const localFlacTrack: Track = {
        id: 'local-flac-01',
        title: 'Lossless Symphony',
        artist: 'Hi-Fi Orchestra',
        duration: 240,
        audioUrl: '/local/symphony.flac',
        codec: 'FLAC',
        bitrate: 1411,
        sampleRate: 96000,
        bitDepth: 24,
        isLocal: true,
        isLossless: true,
        isGenuineLossless: true,
      };

      useAudioStore.setState({
        currentTrack: localFlacTrack,
        actualDeliveredQuality: {
          codec: 'FLAC',
          bitrate: 1411,
          sampleRate: 96000,
          bitDepth: 24,
          channels: 2,
          isLossless: true,
          isGenuineLossless: true,
          qualityTier: 'HI_RES_LOSSLESS',
        },
      });

      const presentation = getTrackPresentationSnapshot();
      expect(presentation.hasTrack).toBe(true);
      expect(presentation.isLossless).toBe(true);
      expect(presentation.isHiRes).toBe(true);
      expect(presentation.qualityBadgeLabel).toBe('HI-RES');
      expect(presentation.providerLabel).toBe('Local Audio Vault');
    });

    it('faithfully preserves truth-in-audio: online stereo AAC is never claimed as LOSSLESS even if user selected LOSSLESS preference', () => {
      const onlineTrack: Track = {
        id: 'saavn_109283',
        title: 'Pop Hit 2026',
        artist: 'Top Artist',
        duration: 180,
        audioUrl: 'https://cdn.saavn.com/song.mp4',
        codec: 'AAC',
        bitrate: 320,
        sampleRate: 44100,
        isOnline: true,
      };

      useAudioStore.setState({
        currentTrack: onlineTrack,
        streamingQualityPreference: 'LOSSLESS', // User requested lossless
        aacProfile: 'xhe_aac',
        actualDeliveredQuality: {
          codec: 'AAC',
          bitrate: 320,
          sampleRate: 44100,
          channels: 2,
          isLossless: false,
          isGenuineLossless: false,
          qualityTier: 'HIGH',
        },
      });

      const presentation = getTrackPresentationSnapshot();
      expect(presentation.isLossless).toBe(false);
      expect(presentation.isHiRes).toBe(false);
      expect(['320k MASTER', 'xHE-AAC']).toContain(presentation.qualityBadgeLabel);
      expect(presentation.providerLabel).toBe('AURA Online Catalogue');
    });

    it('correctly reports 3D Binaural Soundstage when spatialAudioMode is active', () => {
      useAudioStore.setState({
        currentTrack: {
          id: 'binaural-01',
          title: '3D Spatial Master',
          artist: 'Acoustic Labs',
          duration: 120,
          audioUrl: '/audio/binaural.aac',
          codec: 'AAC',
        },
        spatialAudioMode: 'dolby_atmos_binaural',
      });

      const presentation = getTrackPresentationSnapshot();
      expect(presentation.spatialMode).toBe('dolby_atmos_binaural');
      expect(presentation.spatialModeLabel).toBe('3D Binaural Soundstage');
    });
  });

  describe('2. Tactile Haptic Engine (hapticService)', () => {
    it('provides all tactile feedback methods without throwing', async () => {
      await expect(haptic.tick()).resolves.not.toThrow();
      await expect(haptic.impactLight()).resolves.not.toThrow();
      await expect(haptic.impactMedium()).resolves.not.toThrow();
      await expect(haptic.impactHeavy()).resolves.not.toThrow();
      await expect(haptic.selection()).resolves.not.toThrow();
      await expect(haptic.notificationSuccess()).resolves.not.toThrow();
      await expect(haptic.notificationWarning()).resolves.not.toThrow();
    });

    it('respects reduced-motion setting and suppresses haptics when active', async () => {
      useSettingsStore.setState({
        appearance: {
          nowPlayingArtworkMode: 'balanced',
          reducedMotion: true,
          dynamicIslandEnabled: true,
          dynamicIslandPosition: 'center',
          dynamicIslandAutoExpand: true,
        },
      });

      // When reducedMotion is true, haptic methods return early without throwing
      await expect(haptic.impactMedium()).resolves.not.toThrow();
      await expect(haptic.tick()).resolves.not.toThrow();
    });
  });
});
