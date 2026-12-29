import { create } from 'zustand';
import { AudioLabSettings, ParametricFilterNode, CompressorSettings } from '../types/audio';
import { audioEngine } from '../audio/AudioEngine';
import { apiClient } from '../services/apiClient';

export interface EQPreset {
  id?: string;
  name: string;
  category?: 'Reference' | 'Genre' | 'Acoustic' | 'Spatial' | 'Custom';
  description?: string;
  eqMode?: 'graphic' | 'parametric';
  bands: number[]; // 10 values in dB (-12 to +12)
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
    name: 'Flat Studio Reference',
    category: 'Reference',
    description: 'Neutral, transparent, uncolored studio monitoring response',
    eqMode: 'graphic',
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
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
    name: 'AURA Signature Audiophile',
    category: 'Reference',
    description: 'Punchy low-end, scooped mids, and shimmering air with wide stage',
    eqMode: 'graphic',
    bands: [4.5, 3.5, 1.5, -1.0, -0.5, 1.0, 2.5, 3.0, 4.0, 4.5],
    bassBoost: 3.5,
    treble: 2.0,
    stereoPan: 0,
    stereoWidth: 1.2,
    reverbLevel: 0.08,
    reverbSize: 1.6,
    compressor: { enabled: true, threshold: -18, ratio: 2.5, attack: 0.02, release: 0.3, knee: 12, makeupGain: 1.5 },
    limiterEnabled: true,
  },
  {
    name: 'Sub-Bass Heavyweight',
    category: 'Genre',
    description: 'Sub-bass rumble, 45Hz punch for electronic, hip-hop & bassline',
    eqMode: 'graphic',
    bands: [7.0, 6.0, 4.5, 2.0, 0, -1.0, -1.0, 0, 1.0, 1.5],
    bassBoost: 6.0,
    treble: 0,
    stereoPan: 0,
    stereoWidth: 1.1,
    reverbLevel: 0.05,
    reverbSize: 1.4,
    compressor: { enabled: true, threshold: -22, ratio: 3.5, attack: 0.015, release: 0.2, knee: 8, makeupGain: 2.0 },
    limiterEnabled: true,
  },
  {
    name: 'Pristine Vocal Clarity',
    category: 'Acoustic',
    description: 'Forward vocal presence, intelligibility & rumble suppression',
    eqMode: 'graphic',
    bands: [-2.0, -1.5, 0, 2.0, 3.5, 4.0, 3.0, 1.5, 0, -1.0],
    bassBoost: 0,
    treble: 1.0,
    stereoPan: 0,
    stereoWidth: 1.0,
    reverbLevel: 0.12,
    reverbSize: 1.8,
    compressor: { enabled: true, threshold: -24, ratio: 3.0, attack: 0.01, release: 0.25, knee: 12, makeupGain: 2.5 },
    limiterEnabled: true,
  },
  {
    name: 'Electronic Rave',
    category: 'Genre',
    description: 'Ultra-tight kicks, hyper-detailed highs & wide stereo imaging',
    eqMode: 'graphic',
    bands: [5.5, 4.0, 1.0, -1.5, -2.0, 1.0, 3.5, 4.5, 5.0, 5.5],
    bassBoost: 4.0,
    treble: 3.0,
    stereoPan: 0,
    stereoWidth: 1.35,
    reverbLevel: 0.15,
    reverbSize: 1.8,
    compressor: { enabled: true, threshold: -16, ratio: 4.0, attack: 0.01, release: 0.15, knee: 10, makeupGain: 2.0 },
    limiterEnabled: true,
  },
  {
    name: 'Rock & Transients',
    category: 'Genre',
    description: 'Snare crack, driven electric guitars & energetic punch',
    eqMode: 'graphic',
    bands: [4.0, 3.0, 1.5, 0, -1.5, 1.5, 3.0, 3.5, 3.0, 2.0],
    bassBoost: 2.0,
    treble: 1.5,
    stereoPan: 0,
    stereoWidth: 1.15,
    reverbLevel: 0.1,
    reverbSize: 1.6,
    compressor: { enabled: true, threshold: -20, ratio: 3.0, attack: 0.02, release: 0.25, knee: 10, makeupGain: 1.8 },
    limiterEnabled: true,
  },
  {
    name: 'Acoustic Strings & Jazz',
    category: 'Acoustic',
    description: 'Warm natural wood body, intimate room acoustic & string air',
    eqMode: 'graphic',
    bands: [2.0, 2.5, 1.5, 0, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5],
    bassBoost: 1.0,
    treble: 1.5,
    stereoPan: 0,
    stereoWidth: 1.25,
    reverbLevel: 0.22,
    reverbSize: 2.2,
    compressor: { enabled: false, threshold: -20, ratio: 2, attack: 0.03, release: 0.3, knee: 10, makeupGain: 0 },
    limiterEnabled: true,
  },
  {
    name: 'Night Dynamic Control',
    category: 'Reference',
    description: 'Controlled dynamics and smoothed peaks for late-night low volume',
    eqMode: 'graphic',
    bands: [-3.0, -2.0, -1.0, 0, 1.0, 1.0, 0.5, -1.0, -2.0, -3.5],
    bassBoost: 0,
    treble: -2.0,
    stereoPan: 0,
    stereoWidth: 1.0,
    reverbLevel: 0,
    reverbSize: 1.2,
    compressor: { enabled: true, threshold: -28, ratio: 4.5, attack: 0.005, release: 0.4, knee: 15, makeupGain: 3.5 },
    limiterEnabled: true,
  },
  {
    name: 'Spatial Immersion Stage',
    category: 'Spatial',
    description: 'Expanded 3D soundstage, concert hall reflections & binaural warmth',
    eqMode: 'graphic',
    bands: [2.0, 1.5, 0.5, 0, 0.5, 1.0, 2.0, 3.0, 3.5, 4.0],
    bassBoost: 1.5,
    treble: 2.5,
    stereoPan: 0,
    stereoWidth: 1.65,
    reverbLevel: 0.28,
    reverbSize: 2.4,
    compressor: { enabled: true, threshold: -18, ratio: 2.0, attack: 0.02, release: 0.35, knee: 12, makeupGain: 1.0 },
    limiterEnabled: true,
  },
];

interface AudioLabStoreState {
  settings: AudioLabSettings;
  customPresets: EQPreset[];
  abState: {
    stateA: AudioLabSettings;
    stateB: AudioLabSettings;
    activeSlot: 'A' | 'B';
  };

  // Actions
  setEqMode: (mode: 'graphic' | 'parametric') => void;
  setBandGain: (index: number, gain: number) => void;
  setParametricNode: (index: number, updates: Partial<ParametricFilterNode>) => void;
  setBassBoost: (boost: number) => void;
  setTreble: (treble: number) => void;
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

  // Persistence
  applyLoadedPreferences: (prefs: Partial<AudioLabSettings>) => void;
  loadCloudPresets: () => Promise<void>;
  saveCustomPreset: (name: string, category?: string) => Promise<boolean>;
  deleteCustomPreset: (id?: string, name?: string) => Promise<boolean>;
}

const defaultSettings: AudioLabSettings = {
  eqMode: 'graphic',
  bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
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
  isBypassed: false,
  preset: 'Flat Studio Reference',
};

const STORAGE_KEY = 'aura_audiolab_settings_v2';
const CUSTOM_PRESETS_KEY = 'aura_audiolab_custom_presets_v2';

function loadStoredSettings(): AudioLabSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...defaultSettings,
        ...parsed,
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
function persistSettings(settings: AudioLabSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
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

  return {
    settings: initialSettings,
    playbackMode: initialSettings.isBypassed ? 'clean' : 'enhanced',
    customPresets: initialCustomPresets,
    abState: {
      stateA: initialSettings,
      stateB: initialSettings,
      activeSlot: 'A',
    },

    setEqMode: (mode) => {
      const { settings } = get();
      const updated: AudioLabSettings = { ...settings, eqMode: mode };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setBandGain: (index, gain) => {
      const { settings } = get();
      const newBands = [...settings.bands];
      newBands[index] = Math.max(-12, Math.min(12, gain));
      const updated: AudioLabSettings = { ...settings, bands: newBands, preset: 'Custom Curve' };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setParametricNode: (index, updates) => {
      const { settings } = get();
      const nodes = [...(settings.parametricNodes || DEFAULT_PARAMETRIC_NODES)];
      if (nodes[index]) {
        nodes[index] = { ...nodes[index], ...updates };
      }
      const updated: AudioLabSettings = {
        ...settings,
        eqMode: 'parametric',
        parametricNodes: nodes,
        preset: 'Custom Curve',
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setBassBoost: (boost) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        bassBoost: Math.max(0, Math.min(12, boost)),
        preset: 'Custom Curve',
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setTreble: (treble) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        treble: Math.max(-12, Math.min(12, treble)),
        preset: 'Custom Curve',
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setStereoPan: (pan) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        stereoPan: Math.max(-1, Math.min(1, pan)),
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setStereoWidth: (width) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        stereoWidth: Math.max(0, Math.min(2.0, width)),
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setReverbLevel: (reverb) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        reverbLevel: Math.max(0, Math.min(1.0, reverb)),
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setReverbSize: (size) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        reverbSize: Math.max(0.5, Math.min(3.0, size)),
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setCompressor: (updates) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        compressor: {
          ...(settings.compressor || defaultSettings.compressor!),
          ...updates,
        },
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setLimiterEnabled: (enabled) => {
      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        limiterEnabled: enabled,
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    setPlaybackMode: (mode) => {
      const { settings } = get();
      const isClean = mode === 'clean';
      const updated: AudioLabSettings = {
        ...settings,
        isBypassed: isClean,
      };
      set({ settings: updated, playbackMode: mode });
      audioEngine.setPlaybackMode(mode);
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    toggleBypass: () => {
      const { settings } = get();
      const newBypassed = !settings.isBypassed;
      const newMode = newBypassed ? 'clean' : 'enhanced';
      const updated: AudioLabSettings = {
        ...settings,
        isBypassed: newBypassed,
      };
      set({ settings: updated, playbackMode: newMode });
      audioEngine.setPlaybackMode(newMode);
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    toggleAB: () => {
      const { abState, settings } = get();
      if (abState.activeSlot === 'A') {
        // Switch to B: save current to A, load B
        const newAB = { ...abState, stateA: settings, activeSlot: 'B' as const };
        set({ abState: newAB, settings: abState.stateB });
        audioEngine.applyAudioLabSettings(abState.stateB);
      } else {
        // Switch to A: save current to B, load A
        const newAB = { ...abState, stateB: settings, activeSlot: 'A' as const };
        set({ abState: newAB, settings: abState.stateA });
        audioEngine.applyAudioLabSettings(abState.stateA);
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

    applyPreset: (presetName) => {
      const all = [...EQ_PRESETS, ...get().customPresets];
      const preset = all.find((p) => p.name === presetName);
      if (!preset) return;

      const { settings } = get();
      const updated: AudioLabSettings = {
        ...settings,
        eqMode: preset.eqMode || 'graphic',
        bands: [...preset.bands],
        parametricNodes: preset.parametricNodes ? [...preset.parametricNodes] : settings.parametricNodes,
        bassBoost: preset.bassBoost ?? 0,
        treble: preset.treble ?? 0,
        stereoPan: preset.stereoPan ?? settings.stereoPan,
        stereoWidth: preset.stereoWidth ?? 1.0,
        reverbLevel: preset.reverbLevel ?? 0,
        reverbSize: preset.reverbSize ?? 1.5,
        compressor: preset.compressor ? { ...preset.compressor } : settings.compressor,
        limiterEnabled: preset.limiterEnabled ?? true,
        preset: preset.name,
      };

      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    resetToFlat: () => {
      const updated: AudioLabSettings = {
        ...defaultSettings,
        preset: 'Flat Studio Reference',
      };
      set({ settings: updated });
      audioEngine.applyAudioLabSettings(updated);
      persistSettings(updated);
    },

    applyLoadedPreferences: (prefs) => {
      const { settings } = get();
      const merged: AudioLabSettings = {
        ...settings,
        ...prefs,
        bands: Array.isArray(prefs.bands) ? prefs.bands : settings.bands,
      };
      set({ settings: merged });
      audioEngine.applyAudioLabSettings(merged);
    },

    loadCloudPresets: async () => {
      try {
        const data = await apiClient.getEQPresets();
        if (data && Array.isArray(data.user) && data.user.length > 0) {
          const mapped: EQPreset[] = data.user.map((p: any) => ({
            id: p.id,
            name: p.name,
            category: 'Custom',
            description: 'Cloud Synced DSP Preset',
            bands: Array.isArray(p.bands)
              ? p.bands
              : typeof p.bands === 'string'
              ? JSON.parse(p.bands)
              : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            bassBoost: p.bassBoost || 0,
            treble: p.treble || 0,
            stereoPan: p.stereoPan || 0,
            reverbLevel: p.reverbLevel || 0,
            isCustom: true,
          }));
          set({ customPresets: mapped });
          try {
            localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(mapped));
          } catch {}
        }
      } catch {}
    },

    saveCustomPreset: async (name, category = 'Custom') => {
      const { settings, customPresets } = get();
      const trimmed = name.trim();
      if (!trimmed) return false;

      const newPreset: EQPreset = {
        name: trimmed,
        category: category as any,
        description: 'User Custom Acoustic Profile',
        eqMode: settings.eqMode,
        bands: [...settings.bands],
        parametricNodes: settings.parametricNodes ? [...settings.parametricNodes] : undefined,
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

      try {
        const saved = await apiClient.saveEQPreset({
          name: trimmed,
          bands: settings.bands,
          bassBoost: settings.bassBoost,
          treble: settings.treble,
          stereoPan: settings.stereoPan,
          reverbLevel: settings.reverbLevel,
        });

        if (saved && saved.id) {
          newPreset.id = saved.id;
        }
      } catch {}

      const updatedPresets = [newPreset, ...customPresets.filter((p) => p.name !== trimmed)];
      set({
        customPresets: updatedPresets,
        settings: { ...settings, preset: trimmed },
      });

      try {
        localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(updatedPresets));
      } catch {}
      return true;
    },

    deleteCustomPreset: async (id, name) => {
      const { customPresets, settings } = get();
      const filtered = customPresets.filter((p) => (id ? p.id !== id : p.name !== name));
      set({ customPresets: filtered });
      try {
        localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(filtered));
      } catch {}

      if (id) {
        apiClient.deleteEQPreset(id).catch(() => {});
      }
      if (settings.preset === name) {
        set({ settings: { ...settings, preset: 'Flat Studio Reference' } });
      }
      return true;
    },
  };
});
