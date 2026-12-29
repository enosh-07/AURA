import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  AAC_PROFILE_OPTIONS,
  BLUETOOTH_CODEC_OPTIONS,
  SPATIAL_AUDIO_OPTIONS,
  AacProfilePreference,
  BluetoothCodecPreference,
  SpatialAudioModePreference,
} from '../src/types/audio';
import { audioEngine } from '../src/audio/AudioEngine';
import { useAudioStore } from '../src/stores/useAudioStore';
import { useSettingsStore } from '../src/stores/useSettingsStore';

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

describe('AAC Profiles, Bluetooth Wireless Architecture & Spatial Sound', () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.getState().resetAllSettings();
  });

  describe('1. Profile Specifications & Definitions', () => {
    it('defines all 4 AAC upgraded profiles with complete metadata', () => {
      const ids = AAC_PROFILE_OPTIONS.map((o) => o.id);
      expect(ids).toEqual(['aac_lc', 'xhe_aac', 'alac_lossless', 'he_aac_sbr']);

      const aacLc = AAC_PROFILE_OPTIONS.find((o) => o.id === 'aac_lc')!;
      expect(aacLc.name).toContain('AAC-LC');
      expect(aacLc.bitrateRange).toContain('320 kbps');
      expect(aacLc.techBadge).toBe('STUDIO MASTER');
      expect(aacLc.features.length).toBeGreaterThan(1);

      const xhe = AAC_PROFILE_OPTIONS.find((o) => o.id === 'xhe_aac')!;
      expect(xhe.name).toContain('xHE-AAC');
      expect(xhe.techBadge).toContain('DRC');
      expect(xhe.description.toLowerCase()).toContain('loudness normalization');

      const alac = AAC_PROFILE_OPTIONS.find((o) => o.id === 'alac_lossless')!;
      expect(alac.name).toContain('ALAC');
      expect(alac.techBadge).toContain('BIT-PERFECT');
      expect(alac.features.some((f) => f.includes('Bit-Identical'))).toBe(true);

      const sbr = AAC_PROFILE_OPTIONS.find((o) => o.id === 'he_aac_sbr')!;
      expect(sbr.name).toContain('HE-AAC');
      expect(sbr.techBadge).toContain('DATA SAVER');
      expect(sbr.bitrateRange).toContain('160 kbps');
    });

    it('defines 5 Bluetooth transmission output architectures including LDAC, aptX Adaptive and LC3', () => {
      const ids = BLUETOOTH_CODEC_OPTIONS.map((b) => b.id);
      expect(ids).toEqual(['auto', 'ldac', 'aptx_adaptive', 'lc3_le', 'aac_standard']);

      const ldac = BLUETOOTH_CODEC_OPTIONS.find((b) => b.id === 'ldac')!;
      expect(ldac.name).toContain('Sony LDAC');
      expect(ldac.badge).toContain('990 kbps');
      expect(ldac.bitrate).toContain('990');

      const aptx = BLUETOOTH_CODEC_OPTIONS.find((b) => b.id === 'aptx_adaptive')!;
      expect(aptx.name).toContain('Qualcomm aptX Adaptive');
      expect(aptx.badge).toContain('24-BIT');

      const lc3 = BLUETOOTH_CODEC_OPTIONS.find((b) => b.id === 'lc3_le')!;
      expect(lc3.name).toContain('LC3');
      expect(lc3.badge).toContain('LE AUDIO');

      const aacStd = BLUETOOTH_CODEC_OPTIONS.find((b) => b.id === 'aac_standard')!;
      expect(aacStd.name).toContain('Bluetooth AAC');
    });

    it('defines 2 spatial audio modes (Direct Reference Stereo vs 3D Binaural Soundstage)', () => {
      const ids = SPATIAL_AUDIO_OPTIONS.map((s) => s.id);
      expect(ids).toEqual(['stereo', 'dolby_atmos_binaural']);

      const stereo = SPATIAL_AUDIO_OPTIONS.find((s) => s.id === 'stereo')!;
      expect(stereo.name).toContain('Direct Reference Stereo');
      expect(stereo.badge).toContain('BIT-PERFECT');

      const atmos = SPATIAL_AUDIO_OPTIONS.find((s) => s.id === 'dolby_atmos_binaural')!;
      expect(atmos.name).toContain('3D Binaural');
      expect(atmos.badge).toContain('DOLBY ATMOS');
    });
  });

  describe('2. AudioEngine Architecture Integration', () => {
    it('sets and retrieves AAC profiles, updating diagnostics telemetry', () => {
      audioEngine.setAacProfile('xhe_aac');
      expect(audioEngine.getAacProfile()).toBe('xhe_aac');

      const diag = audioEngine.getAudioDiagnostics();
      expect(diag.aacProfile).toBe('xhe_aac');

      audioEngine.setAacProfile('he_aac_sbr');
      expect(audioEngine.getAacProfile()).toBe('he_aac_sbr');
      expect(audioEngine.getAudioDiagnostics().aacProfile).toBe('he_aac_sbr');

      audioEngine.setAacProfile('aac_lc');
      expect(audioEngine.getAacProfile()).toBe('aac_lc');
    });

    it('sets and retrieves Bluetooth wireless output preferences', () => {
      audioEngine.setBluetoothCodecPreference('ldac');
      expect(audioEngine.getBluetoothCodecPreference()).toBe('ldac');
      expect(audioEngine.getAudioDiagnostics().bluetoothCodecPreference).toBe('ldac');

      audioEngine.setBluetoothCodecPreference('aptx_adaptive');
      expect(audioEngine.getBluetoothCodecPreference()).toBe('aptx_adaptive');

      audioEngine.setBluetoothCodecPreference('lc3_le');
      expect(audioEngine.getBluetoothCodecPreference()).toBe('lc3_le');

      audioEngine.setBluetoothCodecPreference('auto');
      expect(audioEngine.getBluetoothCodecPreference()).toBe('auto');
    });

    it('toggles Spatial Audio Mode between Pure Stereo and 3D Binaural Soundstage', () => {
      audioEngine.setSpatialAudioMode('dolby_atmos_binaural');
      expect(audioEngine.getSpatialAudioMode()).toBe('dolby_atmos_binaural');
      expect(audioEngine.getAudioDiagnostics().spatialAudioMode).toBe('dolby_atmos_binaural');

      audioEngine.setSpatialAudioMode('stereo');
      expect(audioEngine.getSpatialAudioMode()).toBe('stereo');
      expect(audioEngine.getAudioDiagnostics().spatialAudioMode).toBe('stereo');
    });
  });

  describe('3. Store Synchronization & Persistence', () => {
    it('propagates setAacProfile through useAudioStore, useSettingsStore, and AudioEngine', async () => {
      await useAudioStore.getState().setAacProfile('xhe_aac');

      expect(useAudioStore.getState().aacProfile).toBe('xhe_aac');
      expect(useSettingsStore.getState().audio.aacProfile).toBe('xhe_aac');
      expect(audioEngine.getAacProfile()).toBe('xhe_aac');

      await useAudioStore.getState().setAacProfile('alac_lossless');
      expect(useAudioStore.getState().aacProfile).toBe('alac_lossless');
      expect(useSettingsStore.getState().audio.aacProfile).toBe('alac_lossless');
      expect(audioEngine.getAacProfile()).toBe('alac_lossless');
    });

    it('propagates setBluetoothCodecPreference through useAudioStore and useSettingsStore', () => {
      useAudioStore.getState().setBluetoothCodecPreference('ldac');

      expect(useAudioStore.getState().bluetoothCodecPreference).toBe('ldac');
      expect(useSettingsStore.getState().audio.bluetoothCodecPreference).toBe('ldac');
      expect(audioEngine.getBluetoothCodecPreference()).toBe('ldac');

      useAudioStore.getState().setBluetoothCodecPreference('aptx_adaptive');
      expect(useAudioStore.getState().bluetoothCodecPreference).toBe('aptx_adaptive');
      expect(useSettingsStore.getState().audio.bluetoothCodecPreference).toBe('aptx_adaptive');
    });

    it('propagates setSpatialAudioMode through useAudioStore and useSettingsStore', () => {
      useAudioStore.getState().setSpatialAudioMode('dolby_atmos_binaural');

      expect(useAudioStore.getState().spatialAudioMode).toBe('dolby_atmos_binaural');
      expect(useSettingsStore.getState().audio.spatialAudioMode).toBe('dolby_atmos_binaural');
      expect(audioEngine.getSpatialAudioMode()).toBe('dolby_atmos_binaural');

      useAudioStore.getState().setSpatialAudioMode('stereo');
      expect(useAudioStore.getState().spatialAudioMode).toBe('stereo');
      expect(useSettingsStore.getState().audio.spatialAudioMode).toBe('stereo');
      expect(audioEngine.getSpatialAudioMode()).toBe('stereo');
    });

    it('resets audio preferences to defaults on resetAllSettings', () => {
      useSettingsStore.getState().updateAudio({
        aacProfile: 'xhe_aac',
        bluetoothCodecPreference: 'ldac',
        spatialAudioMode: 'dolby_atmos_binaural',
      });

      expect(useSettingsStore.getState().audio.aacProfile).toBe('xhe_aac');
      expect(useSettingsStore.getState().audio.bluetoothCodecPreference).toBe('ldac');

      useSettingsStore.getState().resetAllSettings();

      expect(useSettingsStore.getState().audio.aacProfile).toBe('aac_lc');
      expect(useSettingsStore.getState().audio.bluetoothCodecPreference).toBe('auto');
      expect(useSettingsStore.getState().audio.spatialAudioMode).toBe('stereo');
    });
  });
});
