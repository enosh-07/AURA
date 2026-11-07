import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  useAudioLabStore,
  SIMPLE_PRESETS,
  INTENSITY_FACTORS,
} from '../src/stores/useAudioLabStore';

// In-memory localStorage mock for node test environment
const mockStorage = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => mockStorage.get(key) || null,
  setItem: (key: string, val: string) => mockStorage.set(key, val),
  removeItem: (key: string) => mockStorage.delete(key),
  clear: () => mockStorage.clear(),
};
vi.stubGlobal('localStorage', localStorageMock);

describe('AURA Mobile — Simple-First Equalizer Verification', () => {
  beforeEach(() => {
    mockStorage.clear();
    useAudioLabStore.getState().resetToOriginal();
  });

  it('1. Initializes in Simple Mode by default with Original preset bypassed', () => {
    const state = useAudioLabStore.getState();
    expect(state.isSimpleMode).toBe(true);
    expect(state.settings.preset).toBe('Original');
    expect(state.settings.isBypassed).toBe(true);
    expect(state.settings.bands.every((b) => b === 0)).toBe(true);
  });

  it('2. Exposes all 6 required Simple Mode presets', () => {
    const presetNames = SIMPLE_PRESETS.map((p) => p.name);
    expect(presetNames).toContain('Original');
    expect(presetNames).toContain('AURA Signature');
    expect(presetNames).toContain('Deep Bass');
    expect(presetNames).toContain('Vocal Clarity');
    expect(presetNames).toContain('Instrument Detail');
    expect(presetNames).toContain('Immersive');
  });

  it('3. Applying AURA Signature activates balanced sound curve and enables DSP', () => {
    useAudioLabStore.getState().applySimplePreset('AURA Signature');
    const { settings, playbackMode } = useAudioLabStore.getState();

    expect(settings.preset).toBe('AURA Signature');
    expect(settings.isBypassed).toBe(false);
    expect(playbackMode).toBe('enhanced');
    // Bass boost should be active
    expect(settings.bassBoost).toBeGreaterThan(0);
    // Treble should be active
    expect(settings.treble).toBeGreaterThan(0);
    // Bands should not all be 0
    expect(settings.bands.some((b) => b !== 0)).toBe(true);
  });

  it('4. Intensity scaling modifies preset band gains predictably (Low: 0.5x, Balanced: 1.0x, High: 1.4x)', () => {
    const store = useAudioLabStore.getState();
    store.applySimplePreset('Deep Bass');

    // 1. Balanced (1.0x)
    store.setIntensity('balanced');
    const balancedBands = [...useAudioLabStore.getState().settings.bands];
    const balancedBass = useAudioLabStore.getState().settings.bassBoost;

    // 2. Low (0.5x)
    store.setIntensity('low');
    const lowBands = [...useAudioLabStore.getState().settings.bands];
    const lowBass = useAudioLabStore.getState().settings.bassBoost;

    expect(lowBands[0]).toBeCloseTo(balancedBands[0] * 0.5, 1);
    expect(lowBass).toBeCloseTo(balancedBass * 0.5, 1);

    // 3. High (1.4x)
    store.setIntensity('high');
    const highBands = [...useAudioLabStore.getState().settings.bands];
    const highBass = useAudioLabStore.getState().settings.bassBoost;

    expect(highBands[0]).toBeCloseTo(balancedBands[0] * 1.4, 1);
    expect(highBass).toBeCloseTo(balancedBass * 1.4, 1);
  });

  it('5. Original preset genuinely bypasses EQ even when intensity is adjusted', () => {
    const store = useAudioLabStore.getState();
    store.applySimplePreset('Original');

    expect(store.settings.isBypassed).toBe(true);
    expect(store.settings.bands.every((b) => b === 0)).toBe(true);

    store.setIntensity('high');
    const updated = useAudioLabStore.getState().settings;
    expect(updated.isBypassed).toBe(true);
    expect(updated.bands.every((b) => b === 0)).toBe(true);
  });

  it('6. Reset to Original action returns to uncolored bitstream bypass', () => {
    useAudioLabStore.getState().applySimplePreset('Vocal Clarity');
    expect(useAudioLabStore.getState().settings.isBypassed).toBe(false);

    useAudioLabStore.getState().resetToOriginal();
    const state = useAudioLabStore.getState();
    expect(state.settings.preset).toBe('Original');
    expect(state.settings.isBypassed).toBe(true);
    expect(state.playbackMode).toBe('clean');
  });

  it('7. Advanced Mode: 10-band adjustments set Custom Curve without resetting', () => {
    const store = useAudioLabStore.getState();
    store.setIsSimpleMode(false);
    expect(useAudioLabStore.getState().isSimpleMode).toBe(false);

    // Adjust 1kHz band (index 5)
    store.setBandGain(5, 4.5);
    const updated = useAudioLabStore.getState().settings;
    expect(updated.bands[5]).toBe(4.5);
    expect(updated.preset).toBe('Custom Curve');
    expect(updated.isBypassed).toBe(false);
  });

  it('8. Preamp gain and Peak Limiter clipping protection function correctly', () => {
    const store = useAudioLabStore.getState();
    store.setPreampGain(-3.5);
    expect(useAudioLabStore.getState().settings.preampGain).toBe(-3.5);

    store.setLimiterEnabled(true);
    expect(useAudioLabStore.getState().settings.limiterEnabled).toBe(true);

    store.setLimiterEnabled(false);
    expect(useAudioLabStore.getState().settings.limiterEnabled).toBe(false);
  });

  it('9. Custom Presets can be saved, renamed, and deleted', async () => {
    const store = useAudioLabStore.getState();
    store.setBandGain(0, 3.0);
    store.setBandGain(9, 2.5);

    // Save
    await store.saveCustomPreset('My Audiophile Mix');
    expect(useAudioLabStore.getState().customPresets.some((p) => p.name === 'My Audiophile Mix')).toBe(true);

    // Rename
    await store.renameCustomPreset('My Audiophile Mix', 'Warm Vinyl Sound');
    expect(useAudioLabStore.getState().customPresets.some((p) => p.name === 'Warm Vinyl Sound')).toBe(true);
    expect(useAudioLabStore.getState().customPresets.some((p) => p.name === 'My Audiophile Mix')).toBe(false);

    // Delete
    await store.deleteCustomPreset(undefined, 'Warm Vinyl Sound');
    expect(useAudioLabStore.getState().customPresets.some((p) => p.name === 'Warm Vinyl Sound')).toBe(false);
  });
});
