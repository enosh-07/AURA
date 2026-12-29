import { create } from 'zustand';
import { AudioLabSettings, ParametricFilterNode, CompressorSettings } from '../types/audio';
import { audioEngine } from '../audio/AudioEngine';
import { apiClient } from '../services/apiClient';

export type IntensityLevel = 'low' | 'balanced' | 'high';

export interface SimplePresetDefinition {
  id: string;
  name: string;
  description: string;
  badge: string;
  isBypassed: boolean;
  baseBands: number[]; // 5-Band Equalizer (60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz)
  bassBoost?: number;
  treble?: number;
  stereoWidth?: number;
  reverbLevel?: number;
}

export const SIMPLE_PRESETS: SimplePresetDefinition[] = [
  {
    id: 'original',
    name: 'Original',
    description: 'Pure, uncolored bitstream without equalization or digital processing',
    badge: 'BYPASS',
    isBypassed: true,
    baseBands: [0, 0, 0, 0, 0],
    bassBoost: 0,
    treble: 0,
    stereoWidth: 1.0,
    reverbLevel: 0,
  },
  {
    id: 'aura-signature',
    name: 'AURA Signature',
    description: 'Balanced audiophile sound with controlled punchy bass and natural vocal presence',
    badge: 'REFERENCE',
    isBypassed: false,
    baseBands: [6.0, 3.5, -1.0, 2.5, 3.5],
    bassBoost: 2.5,
    treble: 2.0,
    stereoWidth: 1.15,
    reverbLevel: 0.04,
  },
  {
    id: 'deep-bass',
    name: 'Deep Bass',
    description: 'Powerful low-frequency extension without muddying vocals or acoustic instruments',
    badge: 'BASS',
    isBypassed: false,
    baseBands: [7.0, 5.0, 0.0, 1.0, 1.5],
    bassBoost: 6.0,
    treble: 0.5,
    stereoWidth: 1.1,
    reverbLevel: 0.02,
  },
  {
    id: 'vocal-clarity',
    name: 'Vocal Clarity',
    description: 'Elevated vocal frequencies and intelligibility with smooth, sibilance-free highs',
    badge: 'VOCAL',
    isBypassed: false,
    baseBands: [-2.5, -1.0, 3.5, 4.0, 1.0],
    bassBoost: 0,
    treble: 1.5,
    stereoWidth: 1.05,
    reverbLevel: 0.06,
  },
  {
    id: 'instrument-detail',
    name: 'Instrument Detail',
    description: 'Carefully tuned clarity and tonal balance for strings, brass, and percussion',
    badge: 'DETAIL',
    isBypassed: false,
    baseBands: [1.5, 1.0, 2.0, 3.5, 5.0],
    bassBoost: 1.0,
    treble: 3.5,
    stereoWidth: 1.25,
    reverbLevel: 0.08,
  },
  {
    id: 'immersive',
    name: 'Immersive',
    description: 'Wider acoustic soundstage with subtle spatial expansion and depth',
    badge: 'SPATIAL',
    isBypassed: false,
    baseBands: [2.5, 1.5, 1.0, 2.5, 4.0],
    bassBoost: 2.0,
    treble: 2.5,
    stereoWidth: 1.45,
    reverbLevel: 0.16,
  },
];

export const INTENSITY_FACTORS: Record<IntensityLevel, number> = {
  low: 0.5,
  balanced: 1.0,
  high: 1.4,
};

export interface EQPreset {
  id?: string;
  name: string;
  category?: 'Reference' | 'Genre' | 'Acoustic' | 'Spatial' | 'Custom';
  description?: string;
  eqMode?: 'graphic' | 'parametric';
  bands: number[]; // 5-Band values in dB (-10 to +10)
  parametricNodes?: ParametricFilterNode[];
  bassBoost?: number;
  treble?: number;
  stereoPan?: number;
  stereoWidth?: number;
  reverbLevel?: number;
  reverbSize?: number;
  compressor?: CompressorSettings;
  limiterEnabled?: boolean;
  isCustom?: boolean;
}

export const DEFAULT_PARAMETRIC_NODES: ParametricFilterNode[] = [
  { id: 'node-1', type: 'lowshelf', frequency: 80, gain: 0, q: 0.7, enabled: true },
  { id: 'node-2', type: 'peaking', frequency: 250, gain: 0, q: 1.2, enabled: true },
  { id: 'node-3', type: 'peaking', frequency: 1000, gain: 0, q: 1.4, enabled: true },
  { id: 'node-4', type: 'peaking', frequency: 4000, gain: 0, q: 1.4, enabled: true },
  { id: 'node-5', type: 'highshelf', frequency: 10000, gain: 0, q: 0.7, enabled: true },
];

export const EQ_PRESETS: EQPreset[] = [
  {
    name: 'Normal',
    category: 'Reference',
    description: 'Flat uncolored response across all 5 frequency bands',
    eqMode: 'graphic',
    bands: [0, 0, 0, 0, 0],
    bassBoost: 0,
    treble: 0,
    stereoPan: 0,
    stereoWidth: 1.0,
    reverbLevel: 0,
    reverbSize: 1.5,
    compressor: { enabled: false, threshold: -20, ratio: 2, attack: 0.02, release: 0.25, knee: 10, makeupGain: 0 },
    limiterEnabled: true,
  },
  {
    name: 'Classical',
    category: 'Genre',
    description: 'Rich low-end body with expressive orchestral presence and sweet airy highs',
    eqMode: 'graphic',
    bands: [5.0, 3.0, -2.0, 3.0, 4.0],
    bassBoost: 1.5,
    treble: 2.0,
    stereoPan: 0,
    stereoWidth: 1.2,
    reverbLevel: 0.1,
    reverbSize: 2.0,
    compressor: { enabled: false, threshold: -20, ratio: 2, attack: 0.02, release: 0.25, knee: 10, makeupGain: 0 },
    limiterEnabled: true,
  },
  {
    name: 'Dance',
    category: 'Genre',
    description: 'Punchy 60Hz kick foundation, rhythmic mid-bass, and crisp high-frequency drive',
    eqMode: 'graphic',
    bands: [7.0, 4.0, 1.0, 4.0, 5.0],
    bassBoost: 4.0,
    treble: 2.5,
    stereoPan: 0,
    stereoWidth: 1.3,
    reverbLevel: 0.08,
    reverbSize: 1.6,
    compressor: { enabled: true, threshold: -18, ratio: 3.0, attack: 0.015, release: 0.2, knee: 10, makeupGain: 1.5 },
    limiterEnabled: true,
  },
  {
    name: 'Flat',
    category: 'Reference',
    description: 'Completely linear unity 0 dB response on all bands',
    eqMode: 'graphic',
    bands: [0, 0, 0, 0, 0],
    bassBoost: 0,
    treble: 0,
    stereoPan: 0,
    stereoWidth: 1.0,
    reverbLevel: 0,
    reverbSize: 1.5,
    compressor: { enabled: false, threshold: -20, ratio: 2, attack: 0.02, release: 0.25, knee: 10, makeupGain: 0 },
    limiterEnabled: true,
  },
  {
    name: 'Folk',
    category: 'Acoustic',
    description: 'Intimate acoustic guitar warmth and clean vocal mid-presence',
    eqMode: 'graphic',
    bands: [3.0, 2.0, 0.0, 2.0, -1.0],
    bassBoost: 1.0,
    treble: 0.5,
    stereoPan: 0,
    stereoWidth: 1.1,
    reverbLevel: 0.06,
    reverbSize: 1.5,
    compressor: { enabled: false, threshold: -20, ratio: 2, attack: 0.02, release: 0.25, knee: 10, makeupGain: 0 },
    limiterEnabled: true,
  },
  {
    name: 'Heavy Metal',
    category: 'Genre',
    description: 'Aggressive low-end thump, scooped 910Hz mids, and searing 3.6kHz guitar bite',
    eqMode: 'graphic',
    bands: [6.0, 2.0, -2.0, 4.0, 3.0],
    bassBoost: 3.5,
    treble: 2.0,
    stereoPan: 0,
    stereoWidth: 1.15,
    reverbLevel: 0.05,
    reverbSize: 1.4,
    compressor: { enabled: true, threshold: -18, ratio: 3.5, attack: 0.01, release: 0.15, knee: 8, makeupGain: 2.0 },
    limiterEnabled: true,
  },
  {
    name: 'Hip Hop',
    category: 'Genre',
    description: 'Maximum sub-bass slam at 60Hz and 230Hz with crisp 14kHz hi-hat sheen',
    eqMode: 'graphic',
    bands: [8.0, 5.0, -1.0, 2.0, 3.0],
    bassBoost: 6.0,
    treble: 1.5,
    stereoPan: 0,
    stereoWidth: 1.1,
    reverbLevel: 0.04,
    reverbSize: 1.4,
    compressor: { enabled: true, threshold: -20, ratio: 3.5, attack: 0.015, release: 0.2, knee: 8, makeupGain: 2.0 },
    limiterEnabled: true,
  },
  {
    name: 'Jazz',
    category: 'Acoustic',
    description: 'Smooth upright bass, warm piano body, and delicate ride cymbal air',
    eqMode: 'graphic',
    bands: [4.0, 3.0, -2.0, 3.0, 4.0],
    bassBoost: 1.5,
    treble: 1.5,
    stereoPan: 0,
    stereoWidth: 1.25,
    reverbLevel: 0.12,
    reverbSize: 2.0,
    compressor: { enabled: false, threshold: -20, ratio: 2, attack: 0.02, release: 0.25, knee: 10, makeupGain: 0 },
    limiterEnabled: true,
  },
  {
    name: 'Pop',
    category: 'Genre',
    description: 'Enhanced vocal presence at 910Hz and 3.6kHz with tight controlled bass',
    eqMode: 'graphic',
    bands: [2.0, 4.0, 6.0, 3.0, -2.0],
    bassBoost: 2.0,
    treble: 1.0,
    stereoPan: 0,
    stereoWidth: 1.15,
    reverbLevel: 0.08,
    reverbSize: 1.6,
    compressor: { enabled: true, threshold: -18, ratio: 2.5, attack: 0.02, release: 0.25, knee: 10, makeupGain: 1.5 },
    limiterEnabled: true,
  },
  {
    name: 'Rock',
    category: 'Genre',
    description: 'Thunderous drum transients, rich 230Hz body, and cutting 3.6kHz lead guitars',
    eqMode: 'graphic',
    bands: [6.0, 4.0, -1.0, 3.0, 5.0],
    bassBoost: 3.0,
    treble: 2.5,
    stereoPan: 0,
    stereoWidth: 1.2,
    reverbLevel: 0.08,
    reverbSize: 1.6,
    compressor: { enabled: true, threshold: -20, ratio: 3.0, attack: 0.02, release: 0.25, knee: 10, makeupGain: 1.8 },
    limiterEnabled: true,
  },
  {
    name: 'AURA Signature Audiophile',
    category: 'Reference',
    description: 'Balanced audiophile curve with deep 60Hz punch and shimmering 14kHz air',
    eqMode: 'graphic',
    bands: [6.0, 3.5, -1.0, 2.5, 3.5],
    bassBoost: 3.0,
    treble: 2.0,
    stereoPan: 0,
    stereoWidth: 1.2,
    reverbLevel: 0.06,
    reverbSize: 1.6,
    compressor: { enabled: true, threshold: -18, ratio: 2.5, attack: 0.02, release: 0.3, knee: 12, makeupGain: 1.5 },
    limiterEnabled: true,
  },
  {
    name: 'Sub-Bass Heavyweight',
    category: 'Genre',
    description: 'Massive low-end foundation for EDM, trap & bassline',
    eqMode: 'graphic',
    bands: [9.5, 6.5, 0.0, 1.0, 1.5],
    bassBoost: 6.0,
    treble: 0.5,
    stereoPan: 0,
    stereoWidth: 1.1,
    reverbLevel: 0.04,
    reverbSize: 1.4,
    compressor: { enabled: true, threshold: -22, ratio: 3.5, attack: 0.015, release: 0.2, knee: 8, makeupGain: 2.0 },
    limiterEnabled: true,
  },
  {
    name: 'Pristine Vocal Clarity',
    category: 'Acoustic',
    description: 'Clean low-end with prominent vocal focus at 910Hz and 3.6kHz',
    eqMode: 'graphic',
    bands: [-2.5, -1.0, 3.5, 4.0, 1.0],
    bassBoost: 0,
    treble: 1.0,
    stereoPan: 0,
    stereoWidth: 1.0,
    reverbLevel: 0.1,
    reverbSize: 1.8,
    compressor: { enabled: true, threshold: -24, ratio: 3.0, attack: 0.01, release: 0.25, knee: 12, makeupGain: 2.5 },
    limiterEnabled: true,
  },
];

export interface AudioLabNativeStatus {
  isNativeApplied: boolean;
  audioSessionId: number | null;
  activePreset: string | null;
  intensity: IntensityLevel | string;
  clippingPreventionActive: boolean;
  headroomCompensationDb: number;
  spatialBinauralActive: boolean;
  spatializerSupported: boolean;
  spatializerEnabled: boolean;
  virtualizationMode: string;
}

interface AudioLabStoreState {
  settings: AudioLabSettings;
  customPresets: EQPreset[];
  nativeStatus: AudioLabNativeStatus;
  refreshNativeStatus: () => Promise<void>;
  abState: {
    stateA: AudioLabSettings;
    stateB: AudioLabSettings;
    activeSlot: 'A' | 'B';
  };

  // Simple Mode Actions
  isSimpleMode: boolean;
  setIsSimpleMode: (simple: boolean) => void;
  toggleSimpleMode: () => void;
  intensity: IntensityLevel;
  setIntensity: (intensity: IntensityLevel) => void;
  applySimplePreset: (presetIdOrName: string) => void;
  resetToOriginal: () => void;
  toggleMaster: (enabled?: boolean) => void;

  // Advanced Mode Controls
  setEqMode: (mode: 'graphic' | 'parametric') => void;
  setBandGain: (index: number, gain: number) => void;
  setParametricNode: (index: number, updates: Partial<ParametricFilterNode>) => void;
  setBassBoost: (boost: number) => void;
  setTreble: (treble: number) => void;
  setMidrange: (mid: number) => void;
  setPreampGain: (gain: number) => void;
  setStereoPan: (pan: number) => void;
  setStereoWidth: (width: number) => void;
  setReverbLevel: (reverb: number) => void;
  setReverbSize: (size: number) => void;
  setCompressor: (compressor: Partial<CompressorSettings>) => void;
  setLimiterEnabled: (enabled: boolean) => void;
  playbackMode: 'clean' | 'enhanced';
  setPlaybackMode: (mode: 'clean' | 'enhanced') => void;
  toggleBypass: () => void;
  applyPreset: (presetName: string) => void;
  resetToFlat: () => void;

  // A/B Auditioning
  toggleAB: () => void;
  copyCurrentToB: () => void;

  // Persistence & Custom Presets
  loadStoredSettings: () => void;
  applyLoadedPreferences: (prefs: Partial<AudioLabSettings>) => void;
  loadCloudPresets: () => Promise<void>;
  saveCustomPreset: (name: string, category?: string) => Promise<boolean>;
  renameCustomPreset: (oldName: string, newName: string) => Promise<boolean>;
  deleteCustomPreset: (id?: string, name?: string) => Promise<boolean>;
}

const defaultSettings: AudioLabSettings = {
  isSimpleMode: true,
  intensity: 'balanced',
  preampGain: 0,
  midrange: 0,
  eqMode: 'graphic',
  bands: [0, 0, 0, 0, 0],
  parametricNodes: DEFAULT_PARAMETRIC_NODES,
  bassBoost: 0,
  treble: 0,
  stereoPan: 0,
  stereoWidth: 1.0,
  reverbLevel: 0,
  reverbSize: 1.5,
  compressor: {
    enabled: false,
    threshold: -20,
    ratio: 3.0,
    attack: 0.015,
    release: 0.25,
    knee: 10,
    makeupGain: 0,
  },
  limiterEnabled: true,
  isBypassed: true, // Default to Original (clean bitstream)
  preset: 'Original',
};

const STORAGE_KEY = 'aura_audiolab_settings_v3';
const LEGACY_STORAGE_KEY = 'aura_audiolab_settings_v2';
const CUSTOM_PRESETS_KEY = 'aura_audiolab_custom_presets_v2';

export function loadStoredSettings(): AudioLabSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      let loadedBands = [0, 0, 0, 0, 0];
      if (Array.isArray(parsed.bands)) {
        if (parsed.bands.length === 5) {
          loadedBands = parsed.bands.map((b: number) => Math.max(-10, Math.min(10, b)));
        } else if (parsed.bands.length === 10) {
          // Downsample legacy 10-band array to 5-band (60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz)
          loadedBands = [
            Math.max(-10, Math.min(10, parsed.bands[1] ?? 0)), // ~64Hz -> 60Hz
            Math.max(-10, Math.min(10, parsed.bands[3] ?? 0)), // ~250Hz -> 230Hz
            Math.max(-10, Math.min(10, parsed.bands[5] ?? 0)), // ~1kHz -> 910Hz
            Math.max(-10, Math.min(10, parsed.bands[7] ?? 0)), // ~4kHz -> 3.6kHz
            Math.max(-10, Math.min(10, parsed.bands[9] ?? 0)), // ~16kHz -> 14kHz
          ];
        }
      }
      return {
        ...defaultSettings,
        ...parsed,
        bands: loadedBands,
        isSimpleMode: parsed.isSimpleMode !== undefined ? parsed.isSimpleMode : true,
        intensity: parsed.intensity || 'balanced',
        preampGain: parsed.preampGain ?? 0,
        midrange: parsed.midrange ?? 0,
        parametricNodes: parsed.parametricNodes || DEFAULT_PARAMETRIC_NODES,
        compressor: { ...defaultSettings.compressor, ...(parsed.compressor || {}) },
      };
    }
  } catch {}
  return defaultSettings;
}

function loadStoredCustomPresets(): EQPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {}
  return [];
}

let syncTimeout: any = null;
let nativeRefreshTimer: any = null;
function scheduleRefreshNativeStatus(fn?: () => Promise<void>) {
  if (!fn) return;
  if (nativeRefreshTimer) clearTimeout(nativeRefreshTimer);
  nativeRefreshTimer = setTimeout(() => {
    nativeRefreshTimer = null;
    fn().catch(() => {});
  }, 180);
}
function persistSettings(settings: AudioLabSettings) {
  try {
    const serialized = JSON.stringify(settings);
    localStorage.setItem(STORAGE_KEY, serialized);
    localStorage.setItem(LEGACY_STORAGE_KEY, serialized);
  } catch {}

  if (syncTimeout) clearTimeout(syncTimeout);
  syncTimeout = setTimeout(() => {
    apiClient.updatePreferences({
      eqBands: settings.bands,
      bassBoost: settings.bassBoost,
      treble: settings.treble,
      stereoPan: settings.stereoPan,
      reverbLevel: settings.reverbLevel,
      eqPreset: settings.preset,
      eqBypassed: settings.isBypassed,
    }).catch(() => {});
  }, 1000);
}

export const useAudioLabStore = create<AudioLabStoreState>((set, get) => {
  const initialSettings = loadStoredSettings();
  const initialCustomPresets = loadStoredCustomPresets();

  // Prime AudioEngine with persisted DSP and Equalizer settings on startup
  try {
    audioEngine.applyAudioLabSettings(initialSettings);
  } catch (_) {}

  return {
    settings: initialSettings,
    isSimpleMode: initialSettings.isSimpleMode ?? true,
    intensity: (initialSettings.intensity as IntensityLevel) || 'balanced',
    playbackMode: initialSettings.isBypassed ? 'clean' : 'enhanced',
    customPresets: initialCustomPresets,
    nativeStatus: {
      isNativeApplied: false,
      audioSessionId: null,
      activePreset: initialSettings.preset || 'Original',
      intensity: (initialSettings.intensity as IntensityLevel) || 'balanced',
      clippingPreventionActive: false,
      headroomCompensationDb: 0,
      spatialBinauralActive: false,
      spatializerSupported: false,
      spatializerEnabled: false,
      virtualizationMode: 'OFF',
    },
    abState: {
      stateA: initialSettings,
      stateB: initialSettings,
      activeSlot: 'A',
    },

    refreshNativeStatus: async () => {
      try {
        const caps = await audioEngine.confirmNativeAudioEffects();
        if (caps) {
          set({
            nativeStatus: {
              isNativeApplied: true,
              audioSessionId: caps.audioSessionId || null,
              activePreset: caps.currentPreset || null,
              intensity: caps.intensity || get().intensity,
              clippingPreventionActive: !!caps.clippingPreventionActive,
              headroomCompensationDb: caps.headroomCompensationDb || 0,
              spatialBinauralActive: !!caps.isBinauralForced || !!caps.spatializer?.binauralVirtualizationActive,
              spatializerSupported: !!caps.spatializer?.supported,
              spatializerEnabled: !!caps.spatializer?.enabled,
              virtualizationMode: caps.virtualizationMode || (caps.isBinauralForced ? 'BINAURAL' : 'OFF'),
            },
          });
        }
      } catch {}
    },

    // Mode Toggle
    setIsSimpleMode: (simple) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, isSimpleMode: simple };
      set({ isSimpleMode: simple, settings: updated });
      persistSettings(updated);
    },

    toggleSimpleMode: () => {
      const current = get().isSimpleMode;
      get().setIsSimpleMode(!current);
    },

    // Simple Mode: Apply Preset
    applySimplePreset: (presetIdOrName) => {
      const target = SIMPLE_PRESETS.find(
        (p) =>
          p.id.toLowerCase() === presetIdOrName.toLowerCase() ||
          p.name.toLowerCase() === presetIdOrName.toLowerCase()
      ) || SIMPLE_PRESETS[0];

      const currentIntensity = get().intensity;
      const multiplier = INTENSITY_FACTORS[currentIntensity];

      const scaledBands = target.isBypassed
        ? [0, 0, 0, 0, 0]
        : target.baseBands.map((b) => Math.max(-10, Math.min(10, Math.round(b * multiplier * 10) / 10)));

      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        preset: target.name,
        isBypassed: target.isBypassed,
        bands: scaledBands,
        bassBoost: target.isBypassed ? 0 : Math.round((target.bassBoost || 0) * multiplier * 10) / 10,
        treble: target.isBypassed ? 0 : Math.round((target.treble || 0) * multiplier * 10) / 10,
        stereoWidth: target.stereoWidth ?? 1.0,
        reverbLevel: target.isBypassed ? 0 : target.reverbLevel ?? 0,
        eqMode: 'graphic',
      };

      set({
        settings: updated,
        playbackMode: target.isBypassed ? 'clean' : 'enhanced',
      });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    // Simple Mode: Intensity Selector (low, balanced, high)
    setIntensity: (intensity) => {
      set({ intensity });
      const { settings } = get();
      const activeSimple = SIMPLE_PRESETS.find((p) => p.name === settings.preset);

      if (activeSimple && !activeSimple.isBypassed) {
        const multiplier = INTENSITY_FACTORS[intensity];
        const scaledBands = activeSimple.baseBands.map((b) =>
          Math.max(-10, Math.min(10, Math.round(b * multiplier * 10) / 10))
        );
        const updated: AudioLabSettings = {
          ...settings,
          intensity,
          bands: scaledBands,
          bassBoost: Math.round((activeSimple.bassBoost || 0) * multiplier * 10) / 10,
          treble: Math.round((activeSimple.treble || 0) * multiplier * 10) / 10,
        };
        set({ settings: updated });
        audioEngine.applyAudioLabSettings(updated);
        persistSettings(updated);
      } else {
        const updated: AudioLabSettings = { ...settings, intensity };
        set({ settings: updated });
        persistSettings(updated);
      }
    },

    // Reset to Original Preset
    resetToOriginal: () => {
      get().applySimplePreset('Original');
    },

    // Master EQ Toggle
    toggleMaster: (enabled) => {
      const { settings } = get();
      const shouldBypass = enabled !== undefined ? !enabled : !settings.isBypassed;
      const updated: AudioLabSettings = { ...settings, isBypassed: shouldBypass };
      set({
        settings: updated,
        playbackMode: shouldBypass ? 'clean' : 'enhanced',
      });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    // Advanced: EQ Mode (graphic vs parametric)
    setEqMode: (mode) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, eqMode: mode };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    // Advanced: Individual Graphic Band Gain
    setBandGain: (index, gain) => {
      const { settings } = get();
      const newBands = [...settings.bands];
      newBands[index] = Math.max(-10, Math.min(10, gain));
      const updated: AudioLabSettings = {
        ...settings,
        bands: newBands,
        preset: 'Custom Curve',
        isBypassed: false,
      };
      set({ settings: updated, playbackMode: 'enhanced' });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setParametricNode: (index, updates) => {
      const { settings } = get();
      const nodes = [...(settings.parametricNodes || DEFAULT_PARAMETRIC_NODES)];
      if (nodes[index]) {
        nodes[index] = { ...nodes[index], ...updates };
        const updated: AudioLabSettings = { ...settings, parametricNodes: nodes, preset: 'Custom Parametric', isBypassed: false };
        set({ settings: updated, playbackMode: 'enhanced' });
        audioEngine.applyAudioLabSettings(updated);
        persistSettings(updated);
      }
    },

    setBassBoost: (boost) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, bassBoost: Math.max(0, Math.min(12, boost)) };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setTreble: (treble) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, treble: Math.max(-12, Math.min(12, treble)) };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setMidrange: (mid) => {
      const { settings } = get();
      const clamped = Math.max(-10, Math.min(10, mid));
      // Adjust mid band (index 2: 910Hz)
      const newBands = [...settings.bands];
      if (newBands.length >= 3) {
        newBands[2] = clamped;
      }

      const updated: AudioLabSettings = {
        ...settings,
        midrange: clamped,
        bands: newBands,
        preset: 'Custom Curve',
        isBypassed: false,
      };
      set({ settings: updated, playbackMode: 'enhanced' });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setPreampGain: (gain) => {
      const { settings } = get();
      const clamped = Math.max(-12, Math.min(12, gain));
      const updated: AudioLabSettings = { ...settings, preampGain: clamped };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setStereoPan: (pan) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, stereoPan: Math.max(-1, Math.min(1, pan)) };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setStereoWidth: (width) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, stereoWidth: Math.max(0, Math.min(2.0, width)) };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setReverbLevel: (reverb) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, reverbLevel: Math.max(0, Math.min(1, reverb)) };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setReverbSize: (size) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, reverbSize: Math.max(0.5, Math.min(3.0, size)) };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setCompressor: (compressor) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        compressor: { ...(settings.compressor || defaultSettings.compressor!), ...compressor },
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setLimiterEnabled: (enabled) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, limiterEnabled: enabled };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    setPlaybackMode: (mode) => {
      const isBypassed = mode === 'clean';
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, isBypassed };
      set({ playbackMode: mode, settings: updated });
      audioEngine.setPlaybackMode(mode);
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    toggleBypass: () => {
      const { settings } = get();
      const newBypassed = !settings.isBypassed;
      const updated: AudioLabSettings = { ...settings, isBypassed: newBypassed };
      set({
        settings: updated,
        playbackMode: newBypassed ? 'clean' : 'enhanced',
      });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    applyPreset: (presetName) => {
      // First check simple presets
      const simple = SIMPLE_PRESETS.find((p) => p.name === presetName || p.id === presetName);
      if (simple) {
        get().applySimplePreset(simple.name);
        return;
      }

      // Check studio EQ presets
      const studioPreset = EQ_PRESETS.find((p) => p.name === presetName);
      if (studioPreset) {
        const { settings } = get();
        const updated: AudioLabSettings = {
          ...settings,
          preset: studioPreset.name,
          bands: [...studioPreset.bands],
          bassBoost: studioPreset.bassBoost ?? 0,
          treble: studioPreset.treble ?? 0,
          stereoWidth: studioPreset.stereoWidth ?? 1.0,
          reverbLevel: studioPreset.reverbLevel ?? 0,
          reverbSize: studioPreset.reverbSize ?? 1.5,
          compressor: studioPreset.compressor ? { ...studioPreset.compressor } : settings.compressor,
          limiterEnabled: studioPreset.limiterEnabled ?? true,
          eqMode: studioPreset.eqMode || 'graphic',
          isBypassed: false,
        };
        set({ settings: updated, playbackMode: 'enhanced' });
        audioEngine.applyAudioLabSettings(updated);
        persistSettings(updated);
        return;
      }

      // Check custom presets
      const custom = get().customPresets.find((p) => p.name === presetName);
      if (custom) {
        const { settings } = get();
        const updated: AudioLabSettings = {
          ...settings,
          preset: custom.name,
          bands: [...custom.bands],
          bassBoost: custom.bassBoost ?? 0,
          treble: custom.treble ?? 0,
          stereoWidth: custom.stereoWidth ?? 1.0,
          reverbLevel: custom.reverbLevel ?? 0,
          reverbSize: custom.reverbSize ?? 1.5,
          compressor: custom.compressor ? { ...custom.compressor } : settings.compressor,
          limiterEnabled: custom.limiterEnabled ?? true,
          eqMode: custom.eqMode || 'graphic',
          isBypassed: false,
        };
        set({ settings: updated, playbackMode: 'enhanced' });
        audioEngine.applyAudioLabSettings(updated);
        persistSettings(updated);
      }
    },

    resetToFlat: () => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        bands: [0, 0, 0, 0, 0],
        bassBoost: 0,
        treble: 0,
        midrange: 0,
        preampGain: 0,
        stereoPan: 0,
        stereoWidth: 1.0,
        reverbLevel: 0,
        preset: 'Flat',
        isBypassed: false,
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    // A/B Comparison
    toggleAB: () => {
      const { abState, settings } = get();
      if (abState.activeSlot === 'A') {
        const updatedA = { ...settings };
        const newSettings = { ...abState.stateB };
        set({
          abState: { ...abState, stateA: updatedA, activeSlot: 'B' },
          settings: newSettings,
          playbackMode: newSettings.isBypassed ? 'clean' : 'enhanced',
        });
        audioEngine.applyAudioLabSettings(newSettings);
        persistSettings(newSettings);
      } else {
        const updatedB = { ...settings };
        const newSettings = { ...abState.stateA };
        set({
          abState: { ...abState, stateB: updatedB, activeSlot: 'A' },
          settings: newSettings,
          playbackMode: newSettings.isBypassed ? 'clean' : 'enhanced',
        });
        audioEngine.applyAudioLabSettings(newSettings);
        persistSettings(newSettings);
      }
    },

    copyCurrentToB: () => {
      const { settings, abState } = get();
      set({
        abState: {
          ...abState,
          stateB: { ...settings },
        },
      });
    },

    loadStoredSettings: () => {
      const loaded = loadStoredSettings();
      set({ settings: loaded, playbackMode: loaded.isBypassed ? 'clean' : 'enhanced' });
      audioEngine.applyAudioLabSettings(loaded);
    },

    applyLoadedPreferences: (prefs) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        bands: prefs.bands || settings.bands,
        bassBoost: prefs.bassBoost !== undefined ? prefs.bassBoost : settings.bassBoost,
        treble: prefs.treble !== undefined ? prefs.treble : settings.treble,
        preset: prefs.preset || settings.preset,
        isBypassed: prefs.isBypassed !== undefined ? prefs.isBypassed : settings.isBypassed,
      };
      set({ settings: updated, playbackMode: updated.isBypassed ? 'clean' : 'enhanced' });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
      scheduleRefreshNativeStatus(get().refreshNativeStatus);
    },

    loadCloudPresets: async () => {
      try {
        const presets = await apiClient.getAudioPresets();
        if (Array.isArray(presets) && presets.length > 0) {
          const mapped: EQPreset[] = presets.map((p: any) => ({
            id: p.id,
            name: p.name,
            category: p.category || 'Custom',
            description: p.description || 'Custom Cloud Preset',
            eqMode: p.eqMode || 'graphic',
            bands: p.bands || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            bassBoost: p.bassBoost || 0,
            treble: p.treble || 0,
            stereoPan: p.stereoPan || 0,
            stereoWidth: p.stereoWidth || 1.0,
            reverbLevel: p.reverbLevel || 0,
            reverbSize: p.reverbSize || 1.5,
            limiterEnabled: p.limiterEnabled ?? true,
            isCustom: true,
          }));

          set({ customPresets: mapped });
          localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(mapped));
        }
      } catch {}
    },

    saveCustomPreset: async (name, category = 'Custom') => {
      if (!name.trim()) return false;
      const { settings, customPresets } = get();

      const newPreset: EQPreset = {
        id: `custom-${Date.now()}`,
        name: name.trim(),
        category: category as any,
        description: 'User Created Preset',
        eqMode: settings.eqMode,
        bands: [...settings.bands],
        bassBoost: settings.bassBoost,
        treble: settings.treble,
        stereoPan: settings.stereoPan,
        stereoWidth: settings.stereoWidth,
        reverbLevel: settings.reverbLevel,
        reverbSize: settings.reverbSize,
        compressor: settings.compressor ? { ...settings.compressor } : undefined,
        limiterEnabled: settings.limiterEnabled,
        isCustom: true,
      };

      const existingIndex = customPresets.findIndex(
        (p) => p.name.toLowerCase() === name.trim().toLowerCase()
      );
      let updatedPresets: EQPreset[];
      if (existingIndex >= 0) {
        updatedPresets = [...customPresets];
        updatedPresets[existingIndex] = newPreset;
      } else {
        updatedPresets = [newPreset, ...customPresets];
      }

      set({ customPresets: updatedPresets });
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(updatedPresets));

      try {
        await apiClient.saveAudioPreset(newPreset);
      } catch {}

      return true;
    },

    renameCustomPreset: async (oldName, newName) => {
      if (!newName.trim()) return false;
      const { customPresets, settings } = get();
      const updated = customPresets.map((p) =>
        p.name === oldName ? { ...p, name: newName.trim() } : p
      );
      set({ customPresets: updated });
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(updated));

      if (settings.preset === oldName) {
        const updatedSettings = { ...settings, preset: newName.trim() };
        set({ settings: updatedSettings });
        persistSettings(updatedSettings);
      }
      return true;
    },

    deleteCustomPreset: async (id, name) => {
      const { customPresets, settings } = get();
      const filtered = customPresets.filter(
        (p) => (id && p.id !== id) || (name && p.name !== name)
      );
      set({ customPresets: filtered });
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(filtered));

      if (settings.preset === name) {
        get().resetToOriginal();
      }

      if (id) {
        try {
          await apiClient.deleteAudioPreset(id);
        } catch {}
      }
      return true;
    },
  };
});
