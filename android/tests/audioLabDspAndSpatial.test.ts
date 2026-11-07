import { describe, it, expect, beforeEach, vi } from 'vitest';
import { audioEngine } from '../src/audio/AudioEngine';
import { useAudioLabStore, SIMPLE_PRESETS, INTENSITY_FACTORS } from '../src/stores/useAudioLabStore';
import { useAudioStore } from '../src/stores/useAudioStore';
import { NativeExoPlayer } from '../src/platform/nativeExoPlayer';
import { Track } from '../src/types/audio';

// Mock in-memory localStorage for node test environment
const mockStorage = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => mockStorage.get(key) || null,
  setItem: (key: string, val: string) => mockStorage.set(key, val),
  removeItem: (key: string) => mockStorage.delete(key),
  clear: () => mockStorage.clear(),
};
vi.stubGlobal('localStorage', localStorageMock);

// Mock NativeExoPlayer plugin calls
let mockNativeEqualizerState = {
  isEqualizerSupported: true,
  isBassBoostSupported: true,
  isVirtualizerSupported: true,
  isLoudnessSupported: true,
  isEnabled: true,
  audioSessionId: 101,
  currentPreset: 'Original',
  intensity: 'balanced',
  bassBoostStrength: 0.0,
  virtualizerStrength: 0.0,
  preampGainDb: 0.0,
  bandGainsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  nativeBandCount: 10,
  headroomCompensationDb: 0.0,
  effectivePreampDb: 0.0,
  clippingPreventionActive: false,
  isOriginalBypassed: true,
  systemEqBypassed: true,
  isBinauralForced: false,
  virtualizationMode: 'OFF',
  spatializer: {
    supported: true,
    available: true,
    enabled: true,
    immersiveLevel: 1,
    headTrackingSupported: false,
    binauralVirtualizationActive: false,
  },
  applied: true,
};

vi.mock('@capacitor/core', async () => {
  const actual = await vi.importActual('@capacitor/core');
  return {
    ...actual,
    registerPlugin: () => ({
      isAvailable: vi.fn(async () => ({ available: true, engine: 'AndroidX Media3 ExoPlayer', version: '1.5.1' })),
      load: vi.fn(async () => ({ loaded: true, url: '', audioSessionId: 101 })),
      play: vi.fn(async () => ({ playing: true })),
      pause: vi.fn(async () => ({ paused: true })),
      seekTo: vi.fn(async (opts: any) => ({ seeked: true, positionMs: opts.positionMs })),
      getEqualizerCapabilities: vi.fn(async () => mockNativeEqualizerState),
      setEqualizerEnabled: vi.fn(async (opts: any) => {
        mockNativeEqualizerState.isEnabled = opts.enabled;
        return { enabled: opts.enabled };
      }),
      setEqualizerBands: vi.fn(async (opts: any) => {
        mockNativeEqualizerState.bandGainsDb = [...opts.bands];
        const maxGain = Math.max(0, ...opts.bands);
        if (maxGain > 1.5) {
          mockNativeEqualizerState.headroomCompensationDb = maxGain * 0.4;
          mockNativeEqualizerState.clippingPreventionActive = true;
        } else {
          mockNativeEqualizerState.headroomCompensationDb = 0;
          mockNativeEqualizerState.clippingPreventionActive = false;
        }
        return { applied: true };
      }),
      setEqualizerPreset: vi.fn(async (opts: any) => {
        mockNativeEqualizerState.currentPreset = opts.preset;
        if (opts.intensity) mockNativeEqualizerState.intensity = opts.intensity;
        return { preset: opts.preset, intensity: opts.intensity };
      }),
      setEqualizerIntensity: vi.fn(async (opts: any) => {
        mockNativeEqualizerState.intensity = opts.intensity;
        return { intensity: opts.intensity };
      }),
      setBassBoost: vi.fn(async (opts: any) => {
        mockNativeEqualizerState.bassBoostStrength = opts.strength;
        return { strength: opts.strength };
      }),
      setVirtualizer: vi.fn(async (opts: any) => {
        mockNativeEqualizerState.virtualizerStrength = opts.strength;
        if (opts.strength > 0.01) {
          mockNativeEqualizerState.isBinauralForced = true;
          mockNativeEqualizerState.virtualizationMode = 'BINAURAL';
          mockNativeEqualizerState.spatializer.binauralVirtualizationActive = true;
        } else {
          mockNativeEqualizerState.isBinauralForced = false;
          mockNativeEqualizerState.virtualizationMode = 'OFF';
          mockNativeEqualizerState.spatializer.binauralVirtualizationActive = false;
        }
        return { strength: opts.strength };
      }),
      setPreamp: vi.fn(async (opts: any) => {
        mockNativeEqualizerState.preampGainDb = Math.max(0, opts.gainDb);
        return { gainDb: Math.max(0, opts.gainDb) };
      }),
      confirmAudioEffectsApplied: vi.fn(async () => ({
        ...mockNativeEqualizerState,
        applied: true,
      })),
      isSpatialAudioSupported: vi.fn(async () => mockNativeEqualizerState.spatializer),
      setSpatialAudioEnabled: vi.fn(async (opts: any) => {
        mockNativeEqualizerState.virtualizerStrength = opts.enabled ? 0.75 : 0.0;
        mockNativeEqualizerState.isBinauralForced = opts.enabled;
        return { spatialAudioEnabled: opts.enabled, virtualizationStrength: opts.enabled ? 0.75 : 0.0 };
      }),
      setSpatialAudioIntensity: vi.fn(async (opts: any) => {
        mockNativeEqualizerState.virtualizerStrength = opts.intensity;
        return { intensity: opts.intensity };
      }),
      addListener: vi.fn(async () => ({ remove: vi.fn() })),
    }),
  };
});

describe('AURA Audio Lab — Real DSP Effect Implementation & Spatial Audio', () => {
  beforeEach(() => {
    mockStorage.clear();
    audioEngine.setExoPlayerSupportedForTesting(true);
    useAudioLabStore.getState().resetToOriginal();
    useAudioLabStore.getState().setIntensity('balanced');
  });

  describe('Part 1: Preset Acoustic Tuning & Frequency Response', () => {
    it('1. Original: Configures pure bitstream bypass without tonal alteration', () => {
      useAudioLabStore.getState().applySimplePreset('Original');
      const { settings, playbackMode } = useAudioLabStore.getState();

      expect(settings.preset).toBe('Original');
      expect(settings.isBypassed).toBe(true);
      expect(playbackMode).toBe('clean');
      expect(settings.bands.every((b) => b === 0)).toBe(true);
      expect(settings.bassBoost).toBe(0);
      expect(settings.stereoWidth).toBe(1.0);
    });

    it('2. AURA Signature: Implements balanced audiophile contour with sub-bass punch and vocal air', () => {
      useAudioLabStore.getState().applySimplePreset('AURA Signature');
      const { settings, playbackMode } = useAudioLabStore.getState();

      expect(settings.preset).toBe('AURA Signature');
      expect(settings.isBypassed).toBe(false);
      expect(playbackMode).toBe('enhanced');

      // Low-end extension (+3.5 dB at 32Hz, +3.0 dB at 64Hz)
      expect(settings.bands[0]).toBe(3.5);
      expect(settings.bands[1]).toBe(3.0);
      // Mid-mud control (-1.0 dB at 250Hz, -0.5 dB at 500Hz)
      expect(settings.bands[3]).toBe(-1.0);
      expect(settings.bands[4]).toBe(-0.5);
      // Upper mids and treble air (+2.5 dB at 2kHz, +3.5 dB at 16kHz)
      expect(settings.bands[6]).toBe(2.5);
      expect(settings.bands[9]).toBe(3.5);
      // Punchy bass boost
      expect(settings.bassBoost).toBe(2.5);
    });

    it('3. Deep Bass: Implements parametric low-shelf foundation with clipping protection', () => {
      useAudioLabStore.getState().applySimplePreset('Deep Bass');
      const { settings } = useAudioLabStore.getState();

      expect(settings.preset).toBe('Deep Bass');
      // Sub-bass foundation (+8.0 dB at 32Hz, +7.0 dB at 64Hz, +4.5 dB at 125Hz)
      expect(settings.bands[0]).toBe(8.0);
      expect(settings.bands[1]).toBe(7.0);
      expect(settings.bands[2]).toBe(4.5);
      // Mid cut to prevent mudding vocals (-1.5 dB at 500Hz & 1kHz)
      expect(settings.bands[4]).toBe(-1.5);
      expect(settings.bands[5]).toBe(-1.5);
      // High hardware bass boost
      expect(settings.bassBoost).toBe(8.5);
    });

    it('4. Vocal Clarity: Implements low-mid de-mudding and forward vocal presence', () => {
      useAudioLabStore.getState().applySimplePreset('Vocal Clarity');
      const { settings } = useAudioLabStore.getState();

      expect(settings.preset).toBe('Vocal Clarity');
      // Low-mid de-mudding (-3.0 dB at 32Hz, -2.5 dB at 64Hz & 125Hz)
      expect(settings.bands[0]).toBe(-3.0);
      expect(settings.bands[1]).toBe(-2.5);
      expect(settings.bands[2]).toBe(-2.5);
      // Forward vocal presence (+3.5 dB at 1kHz, +5.0 dB at 2kHz, +4.0 dB at 4kHz)
      expect(settings.bands[5]).toBe(3.5);
      expect(settings.bands[6]).toBe(5.0);
      expect(settings.bands[7]).toBe(4.0);
      // Bass boost zeroed out for speech and vocal focus
      expect(settings.bassBoost).toBe(0);
    });

    it('5. Instrument Detail: Elevates midrange articulation and upper-treble sparkle', () => {
      useAudioLabStore.getState().applySimplePreset('Instrument Detail');
      const { settings } = useAudioLabStore.getState();

      expect(settings.preset).toBe('Instrument Detail');
      // String and percussion articulation (+3.5 dB at 4kHz, +4.5 dB at 8kHz, +6.0 dB at 16kHz)
      expect(settings.bands[7]).toBe(3.5);
      expect(settings.bands[8]).toBe(4.5);
      expect(settings.bands[9]).toBe(6.0);
      // Moderate width
      expect(settings.stereoWidth).toBe(1.25);
    });

    it('6. Immersive: Engages expanded binaural soundstage with center vocal stability', () => {
      useAudioLabStore.getState().applySimplePreset('Immersive');
      const { settings } = useAudioLabStore.getState();

      expect(settings.preset).toBe('Immersive');
      // Enhanced width
      expect(settings.stereoWidth).toBe(1.45);
      // Stable vocal center frequency contour (+1.5 dB at 1kHz, +2.0 dB at 2kHz)
      expect(settings.bands[5]).toBe(1.5);
      expect(settings.bands[6]).toBe(2.0);
    });
  });

  describe('Part 2: Intensity Modulation & Dynamic Gain Staging', () => {
    it('1. Scales curves accurately across Low (0.5x), Balanced (1.0x), and High (1.4x)', () => {
      const store = useAudioLabStore.getState();
      store.applySimplePreset('AURA Signature');

      // Balanced (1.0x)
      store.setIntensity('balanced');
      const balancedBands = [...useAudioLabStore.getState().settings.bands];
      const balancedBass = useAudioLabStore.getState().settings.bassBoost;
      expect(balancedBands[0]).toBe(3.5);
      expect(balancedBass).toBe(2.5);

      // Low (0.5x)
      store.setIntensity('low');
      const lowBands = [...useAudioLabStore.getState().settings.bands];
      const lowBass = useAudioLabStore.getState().settings.bassBoost;
      expect(lowBands[0]).toBeCloseTo(1.8, 1);
      expect(lowBass).toBeCloseTo(1.3, 1);

      // High (1.4x)
      store.setIntensity('high');
      const highBands = [...useAudioLabStore.getState().settings.bands];
      const highBass = useAudioLabStore.getState().settings.bassBoost;
      expect(highBands[0]).toBeCloseTo(4.9, 1);
      expect(highBass).toBeCloseTo(3.5, 1);
    });

    it('2. Keeps Original preset fully bypassed regardless of intensity changes', () => {
      const store = useAudioLabStore.getState();
      store.applySimplePreset('Original');

      store.setIntensity('high');
      expect(useAudioLabStore.getState().settings.isBypassed).toBe(true);
      expect(useAudioLabStore.getState().settings.bands.every((b) => b === 0)).toBe(true);

      store.setIntensity('low');
      expect(useAudioLabStore.getState().settings.isBypassed).toBe(true);
      expect(useAudioLabStore.getState().settings.bands.every((b) => b === 0)).toBe(true);
    });
  });

  describe('Part 3: Native DSP Coordination & Continuity', () => {
    it('1. Changing presets does NOT stop, reload, or interrupt the active playing track', () => {
      const testTrack: Track = {
        id: 'test-track-1',
        title: 'Master Track',
        artist: 'Acoustic Soloist',
        album: 'AURA Fidelity',
        duration: 240,
        audioUrl: 'https://cdn.aura.app/test.flac',
        codec: 'FLAC',
        bitrate: 1411,
        sampleRate: 44100,
        bitDepth: 16,
      };

      useAudioStore.setState({
        currentTrack: testTrack,
        isPlaying: true,
        currentTime: 125.4,
      });

      // Switch multiple presets in rapid succession
      useAudioLabStore.getState().applySimplePreset('Deep Bass');
      useAudioLabStore.getState().applySimplePreset('Vocal Clarity');
      useAudioLabStore.getState().applySimplePreset('Immersive');

      // Verify track playback integrity is perfectly preserved
      const audioState = useAudioStore.getState();
      expect(audioState.currentTrack?.id).toBe('test-track-1');
      expect(audioState.isPlaying).toBe(true);
      expect(audioState.currentTime).toBe(125.4);
    });

    it('2. Synchronizes DSP parameters to native ExoPlayer effects manager', async () => {
      useAudioLabStore.getState().applySimplePreset('Deep Bass');
      await useAudioLabStore.getState().refreshNativeStatus();

      const nativeState = useAudioLabStore.getState().nativeStatus;
      expect(nativeState.isNativeApplied).toBe(true);
      expect(nativeState.audioSessionId).toBe(101);
      expect(nativeState.clippingPreventionActive).toBe(true);
      expect(nativeState.headroomCompensationDb).toBeGreaterThan(0);
    });

    it('3. Engages binaural virtualization and spatializer intelligence on Immersive mode', async () => {
      useAudioLabStore.getState().applySimplePreset('Immersive');
      await useAudioLabStore.getState().refreshNativeStatus();

      const nativeState = useAudioLabStore.getState().nativeStatus;
      expect(nativeState.spatialBinauralActive).toBe(true);
      expect(nativeState.virtualizationMode).toBe('BINAURAL');
    });

    it('4. Master bypass disables native equalizer without crashing LoudnessEnhancer', () => {
      useAudioLabStore.getState().applySimplePreset('AURA Signature');
      expect(useAudioLabStore.getState().settings.isBypassed).toBe(false);

      useAudioLabStore.getState().toggleMaster(false);
      expect(useAudioLabStore.getState().settings.isBypassed).toBe(true);
      expect(useAudioLabStore.getState().playbackMode).toBe('clean');

      // Native equalizer should be bypassed
      expect(mockNativeEqualizerState.isEnabled).toBe(false);
    });
  });
});
