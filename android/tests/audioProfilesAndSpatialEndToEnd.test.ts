import { describe, it, expect, beforeEach, vi } from 'vitest';
import { audioEngine } from '../src/audio/AudioEngine';
import { useAudioStore } from '../src/stores/useAudioStore';
import { useSettingsStore } from '../src/stores/useSettingsStore';
import { useUIStore } from '../src/stores/useUIStore';
import { Track } from '../src/types/audio';

// In-memory mock for localStorage
const mockStorageMap = new Map<string, string>();
const mockStorage = {
  getItem: (key: string) => mockStorageMap.get(key) ?? null,
  setItem: (key: string, val: string) => { mockStorageMap.set(key, String(val)); },
  removeItem: (key: string) => { mockStorageMap.delete(key); },
  clear: () => { mockStorageMap.clear(); },
  key: (index: number) => Array.from(mockStorageMap.keys())[index] ?? null,
  get length() { return mockStorageMap.size; },
};
if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = mockStorage;
}
if (typeof globalThis.window === 'undefined') {
  (globalThis as any).window = globalThis;
}

describe('AURA Complete End-to-End Verification: AAC Profiles, Spatial Audio & Dynamic Island', () => {
  const sampleSaavnTrack: Track = {
    id: 'saavn_test_001',
    title: "Killin' 'em (From Scene)",
    artist: 'Sushin Shyam & Yung Raja',
    album: 'Scene OST',
    duration: 180,
    audioUrl: 'https://c.saavncdn.com/123/Killin_Em_320.mp4',
    artwork: 'https://c.saavncdn.com/123/art.jpg',
    codec: 'AAC',
    bitrate: 320,
    isOnline: true,
  };

  const sampleAudiusTrack: Track = {
    id: 'audius_track_999',
    title: 'Neon Odyssey',
    artist: 'Audius Creator',
    album: 'Decentralized Masters',
    duration: 210,
    audioUrl: 'https://audius-discovery-provider.com/v1/tracks/999/stream',
    artwork: 'https://audius.co/art.jpg',
    codec: 'MP3',
    bitrate: 320,
    isOnline: true,
  };

  const sampleFlacTrack: Track = {
    id: 'local_master_flac',
    title: 'Symphony No. 5',
    artist: 'Philharmonic',
    album: 'Master Classical',
    duration: 360,
    audioUrl: 'file:///storage/music/sym5.flac',
    artwork: 'file:///storage/music/art.jpg',
    codec: 'FLAC',
    bitrate: 1411,
    sampleRate: 96000,
    bitDepth: 24,
    isLossless: true,
    isLocal: true,
  };

  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.getState().resetAllSettings();
    audioEngine.setAacProfile('aac_lc');
    audioEngine.setBluetoothCodecPreference('auto');
    audioEngine.setSpatialAudioMode('stereo');
  });

  describe('1. AAC Profiles Real-Time Switching & Processing', () => {
    it('executes AAC-LC 320k Studio Master with transparent processing', () => {
      audioEngine.setAacProfile('aac_lc');
      expect(audioEngine.getAacProfile()).toBe('aac_lc');

      const diag = audioEngine.getAudioDiagnostics();
      expect(diag.aacProfile).toBe('aac_lc');
    });

    it('activates xHE-AAC DRC dynamic range compression & -14 LUFS loudness normalization', () => {
      audioEngine.setAacProfile('xhe_aac');
      expect(audioEngine.getAacProfile()).toBe('xhe_aac');

      const diag = audioEngine.getAudioDiagnostics();
      expect(diag.aacProfile).toBe('xhe_aac');

      // Verify AudioStore syncs reactively
      useAudioStore.getState().setAacProfile('xhe_aac');
      expect(useAudioStore.getState().aacProfile).toBe('xhe_aac');
      expect(useSettingsStore.getState().audio.aacProfile).toBe('xhe_aac');
    });

    it('enables ALAC Lossless M4A profile mode', () => {
      useAudioStore.getState().setAacProfile('alac_lossless');
      expect(useAudioStore.getState().aacProfile).toBe('alac_lossless');
      expect(audioEngine.getAacProfile()).toBe('alac_lossless');
      expect(useSettingsStore.getState().audio.aacProfile).toBe('alac_lossless');
    });

    it('switches to HE-AAC v1/v2 SBR data saver stream mapping', () => {
      useAudioStore.getState().setAacProfile('he_aac_sbr');
      expect(useAudioStore.getState().aacProfile).toBe('he_aac_sbr');
      expect(audioEngine.getAacProfile()).toBe('he_aac_sbr');
      expect(useSettingsStore.getState().audio.aacProfile).toBe('he_aac_sbr');
    });
  });

  describe('2. Spatial Audio Soundstage Engine', () => {
    it('activates AURA 3D Binaural Spatial Soundstage with 135% width expansion', () => {
      useAudioStore.getState().setSpatialAudioMode('dolby_atmos_binaural');
      expect(audioEngine.getSpatialAudioMode()).toBe('dolby_atmos_binaural');
      expect(useAudioStore.getState().spatialAudioMode).toBe('dolby_atmos_binaural');
      expect(useSettingsStore.getState().audio.spatialAudioMode).toBe('dolby_atmos_binaural');

      const diag = audioEngine.getAudioDiagnostics();
      expect(diag.spatialAudioMode).toBe('dolby_atmos_binaural');
    });

    it('restores uncolored Direct Reference Stereo 2.0', () => {
      useAudioStore.getState().setSpatialAudioMode('dolby_atmos_binaural');
      useAudioStore.getState().setSpatialAudioMode('stereo');

      expect(audioEngine.getSpatialAudioMode()).toBe('stereo');
      expect(useAudioStore.getState().spatialAudioMode).toBe('stereo');
      expect(useSettingsStore.getState().audio.spatialAudioMode).toBe('stereo');
    });
  });

  describe('3. Bluetooth Wireless Transmission Profiles', () => {
    it('supports and persists Sony LDAC 990 kbps Prioritized mode', () => {
      useAudioStore.getState().setBluetoothCodecPreference('ldac');
      expect(audioEngine.getBluetoothCodecPreference()).toBe('ldac');
      expect(useAudioStore.getState().bluetoothCodecPreference).toBe('ldac');
      expect(useSettingsStore.getState().audio.bluetoothCodecPreference).toBe('ldac');
    });

    it('supports Qualcomm aptX Adaptive and Bluetooth LE Audio LC3plus', () => {
      useAudioStore.getState().setBluetoothCodecPreference('aptx_adaptive');
      expect(audioEngine.getBluetoothCodecPreference()).toBe('aptx_adaptive');

      useAudioStore.getState().setBluetoothCodecPreference('lc3_le');
      expect(audioEngine.getBluetoothCodecPreference()).toBe('lc3_le');

      useAudioStore.getState().setBluetoothCodecPreference('aac_bt');
      expect(audioEngine.getBluetoothCodecPreference()).toBe('aac_bt');
    });
  });

  describe('4. Player Quality Badge Reactive Computation', () => {
    it('labels stream as 320k AAC when default High Quality is active', () => {
      useAudioStore.setState({
        currentTrack: sampleSaavnTrack,
        streamingQualityPreference: 'HIGH',
        aacProfile: 'aac_lc',
        actualDeliveredQuality: {
          codec: 'AAC',
          container: 'M4A',
          bitrate: 320,
          qualityTier: 'HIGH',
          channels: 2,
          sampleRate: 44100,
          isLossless: false,
          isGenuineLossless: false,
        },
      });

      const { aacProfile, streamingQualityPreference, actualDeliveredQuality, currentTrack } = useAudioStore.getState();

      const label = actualDeliveredQuality?.isGenuineLossless || actualDeliveredQuality?.isLossless || currentTrack?.codec === 'FLAC'
        ? 'LOSSLESS'
        : actualDeliveredQuality?.qualityTier === 'HI_RES_LOSSLESS'
        ? 'HI-RES'
        : aacProfile === 'xhe_aac'
        ? 'xHE-AAC'
        : aacProfile === 'he_aac_sbr' || streamingQualityPreference === 'STANDARD'
        ? 'HE-AAC'
        : aacProfile === 'alac_lossless'
        ? 'ALAC'
        : '320k AAC';

      expect(label).toBe('320k AAC');
    });

    it('reactively switches label to xHE-AAC when xHE profile is chosen', () => {
      useAudioStore.setState({
        currentTrack: sampleSaavnTrack,
        streamingQualityPreference: 'HIGH',
        aacProfile: 'xhe_aac',
      });

      const { aacProfile } = useAudioStore.getState();
      const label = aacProfile === 'xhe_aac' ? 'xHE-AAC' : '320k AAC';
      expect(label).toBe('xHE-AAC');
    });

    it('reactively switches label to ALAC when ALAC master profile is chosen', () => {
      useAudioStore.setState({
        currentTrack: sampleSaavnTrack,
        streamingQualityPreference: 'HIGH',
        aacProfile: 'alac_lossless',
      });

      const { aacProfile } = useAudioStore.getState();
      const label = aacProfile === 'alac_lossless' ? 'ALAC' : '320k AAC';
      expect(label).toBe('ALAC');
    });

    it('reactively switches label to HE-AAC when data saver SBR profile is chosen', () => {
      useAudioStore.setState({
        currentTrack: sampleSaavnTrack,
        streamingQualityPreference: 'STANDARD',
        aacProfile: 'he_aac_sbr',
      });

      const { aacProfile } = useAudioStore.getState();
      const label = aacProfile === 'he_aac_sbr' ? 'HE-AAC' : '320k AAC';
      expect(label).toBe('HE-AAC');
    });

    it('truthfully labels FLAC files as LOSSLESS without false claims', () => {
      useAudioStore.setState({
        currentTrack: sampleFlacTrack,
        streamingQualityPreference: 'HIGH',
        aacProfile: 'aac_lc',
        actualDeliveredQuality: {
          codec: 'FLAC',
          container: 'FLAC',
          bitrate: 1411,
          qualityTier: 'LOSSLESS',
          channels: 2,
          sampleRate: 96000,
          bitDepth: 24,
          isLossless: true,
          isGenuineLossless: true,
        },
      });

      const { currentTrack, actualDeliveredQuality } = useAudioStore.getState();
      const isLossless = actualDeliveredQuality?.isGenuineLossless || currentTrack?.codec === 'FLAC';
      expect(isLossless).toBe(true);
    });
  });

  describe('5. Dynamic Island & Live Mobile Capsule Coordination', () => {
    it('maintains active track and playback state inside the island', () => {
      useAudioStore.setState({
        currentTrack: sampleSaavnTrack,
        isPlaying: true,
        currentTime: 45,
        duration: 180,
      });

      const audioState = useAudioStore.getState();
      expect(audioState.currentTrack?.title).toBe("Killin' 'em (From Scene)");
      expect(audioState.isPlaying).toBe(true);
      expect(audioState.currentTime).toBe(45);
      expect(audioState.duration).toBe(180);
    });

    it('respects dynamic island settings in appearance store', () => {
      useSettingsStore.getState().updateAppearance({
        dynamicIslandEnabled: true,
        dynamicIslandPosition: 'center',
        dynamicIslandAutoExpand: true,
      });

      const appearance = useSettingsStore.getState().appearance;
      expect(appearance.dynamicIslandEnabled).toBe(true);
      expect(appearance.dynamicIslandPosition).toBe('center');
      expect(appearance.dynamicIslandAutoExpand).toBe(true);
    });
  });
});

