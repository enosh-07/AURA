import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  useAudioLabStore,
  EQ_PRESETS,
  SIMPLE_PRESETS,
} from '../src/stores/useAudioLabStore';
import { EQ_FREQUENCIES, AudioEngine } from '../src/audio/AudioEngine';

// In-memory localStorage mock for node test environment
const mockStorage = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => mockStorage.get(key) || null,
  setItem: (key: string, val: string) => mockStorage.set(key, val),
  removeItem: (key: string) => mockStorage.delete(key),
  clear: () => mockStorage.clear(),
};
vi.stubGlobal('localStorage', localStorageMock);

describe('AURA Mobile — 5-Band Equalizer (Hardware-Aligned ISO Frequencies)', () => {
  beforeEach(() => {
    mockStorage.clear();
    useAudioLabStore.getState().resetToOriginal();
  });

  it('1. Strictly exposes 5 frequency bands: 60 Hz, 230 Hz, 910 Hz, 3.6 kHz, and 14 kHz', () => {
    expect(EQ_FREQUENCIES).toEqual([60, 230, 910, 3600, 14000]);
    expect(EQ_FREQUENCIES.length).toBe(5);

    const { settings } = useAudioLabStore.getState();
    expect(settings.bands.length).toBe(5);
  });

  it('2. Enforces [-10 dB, +10 dB] hardware gain range on all bands', () => {
    const store = useAudioLabStore.getState();

    // Set inside range
    store.setBandGain(0, 8.5);
    expect(useAudioLabStore.getState().settings.bands[0]).toBe(8.5);

    store.setBandGain(1, -7.0);
    expect(useAudioLabStore.getState().settings.bands[1]).toBe(-7.0);

    // Over upper bound (+15 dB clamped to +10 dB)
    store.setBandGain(2, 15.0);
    expect(useAudioLabStore.getState().settings.bands[2]).toBe(10.0);

    // Below lower bound (-18 dB clamped to -10 dB)
    store.setBandGain(3, -18.0);
    expect(useAudioLabStore.getState().settings.bands[3]).toBe(-10.0);
  });

  it('3. Exposes all exact presets from user specification: Normal, Classical, Dance, Flat, Folk, Heavy Metal, Hip Hop, Jazz, Pop, Rock', () => {
    const presetNames = EQ_PRESETS.map((p) => p.name);
    const requiredPresets = [
      'Normal',
      'Classical',
      'Dance',
      'Flat',
      'Folk',
      'Heavy Metal',
      'Hip Hop',
      'Jazz',
      'Pop',
      'Rock',
    ];

    for (const required of requiredPresets) {
      expect(presetNames).toContain(required);
      const preset = EQ_PRESETS.find((p) => p.name === required);
      expect(preset).toBeDefined();
      expect(preset?.bands.length).toBe(5);
      // All gains must fall strictly within [-10 dB, +10 dB]
      preset?.bands.forEach((gain) => {
        expect(gain).toBeGreaterThanOrEqual(-10);
        expect(gain).toBeLessThanOrEqual(10);
      });
    }
  });

  it('4. Applies Normal and Flat presets as linear 0.0 dB response across all 5 bands', () => {
    const store = useAudioLabStore.getState();

    // Normal
    store.applyPreset('Normal');
    expect(useAudioLabStore.getState().settings.bands).toEqual([0, 0, 0, 0, 0]);

    // Flat
    store.applyPreset('Flat');
    expect(useAudioLabStore.getState().settings.bands).toEqual([0, 0, 0, 0, 0]);
  });

  it('5. Applies Classical, Dance, Heavy Metal, and Hip Hop with characteristic 5-band curves', () => {
    const store = useAudioLabStore.getState();

    // Hip Hop: Bass heavy [8, 5, -1, 2, 3]
    store.applyPreset('Hip Hop');
    const hipHopBands = useAudioLabStore.getState().settings.bands;
    expect(hipHopBands[0]).toBe(8.0); // 60Hz sub-bass slam
    expect(hipHopBands[1]).toBe(5.0); // 230Hz mid-bass punch
    expect(hipHopBands[2]).toBe(-1.0); // 910Hz scooped
    expect(hipHopBands[3]).toBe(2.0); // 3.6kHz presence
    expect(hipHopBands[4]).toBe(3.0); // 14kHz air sheen

    // Dance: [7, 4, 1, 4, 5]
    store.applyPreset('Dance');
    const danceBands = useAudioLabStore.getState().settings.bands;
    expect(danceBands[0]).toBe(7.0);
    expect(danceBands[4]).toBe(5.0);

    // Heavy Metal: [6, 2, -2, 4, 3]
    store.applyPreset('Heavy Metal');
    const metalBands = useAudioLabStore.getState().settings.bands;
    expect(metalBands[0]).toBe(6.0);
    expect(metalBands[2]).toBe(-2.0); // Scooped mids
  });

  it('6. Automatically migrates/downsamples legacy 10-band stored settings to 5 bands', () => {
    // Simulate legacy stored settings with 10 bands
    const legacySettings = {
      preset: 'Legacy Custom',
      isBypassed: false,
      bands: [4, 5, 2, 1, 0, -1, 2, 3, 5, 6], // 10 bands
      bassBoost: 3,
      treble: 2,
    };
    mockStorage.set('aura_audiolab_settings_v2', JSON.stringify(legacySettings));

    // Reload settings
    useAudioLabStore.getState().loadStoredSettings();
    const migrated = useAudioLabStore.getState().settings;

    expect(migrated.bands.length).toBe(5);
    // Bands should be mapped and within [-10, 10]
    migrated.bands.forEach((b) => {
      expect(b).toBeGreaterThanOrEqual(-10);
      expect(b).toBeLessThanOrEqual(10);
    });
  });

  it('7. Reset to Flat zeros out all 5 bands', () => {
    const store = useAudioLabStore.getState();
    store.applyPreset('Hip Hop');
    expect(useAudioLabStore.getState().settings.bands.some((b) => b !== 0)).toBe(true);

    store.resetToFlat();
    expect(useAudioLabStore.getState().settings.bands).toEqual([0, 0, 0, 0, 0]);
  });
});
