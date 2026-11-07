import { create } from 'zustand';
import { useUIStore } from './useUIStore';
import { VisualizerMode } from '../types/audio';

export type SettingsCategory =
  | 'general'
  | 'audio'
  | 'dsp'
  | 'appearance'
  | 'library'
  | 'sync'
  | 'shortcuts'
  | 'diagnostics';

export type ThemePreset = 'amoled-black' | 'midnight-purple' | 'ocean-blue' | 'emerald' | 'sunset';
export type ThemeMode = 'dynamic' | 'preset';
export type ArtworkPresentationMode = 'full' | 'balanced' | 'compact';

export interface GeneralPreferences {
  defaultLandingView: 'home' | 'library' | 'studio' | 'search';
  autoResumePlayback: boolean;
  autoplay: boolean;
  showNotifications: boolean;
  confirmBeforeExit: boolean;
  language: string;
}

export interface AppearancePreferences {
  themeMode: ThemeMode;
  activePreset: ThemePreset;
  theme: 'midnight' | 'charcoal' | 'obsidian' | ThemePreset;
  accentColor: string;
  dynamicArtworkBg: boolean;
  liveVisualEffects: boolean;
  reducedMotion: boolean;
  visualizerMode: VisualizerMode;
  visualizerIntensity: number;
  nowPlayingArtworkMode: ArtworkPresentationMode;
}

export interface LibraryPreferences {
  localFolderPath: string | null;
  autoScanStartup: boolean;
}

export interface GesturePreferences {
  enabled: boolean;
  sensitivity: 'low' | 'medium' | 'high';
  doubleTapSeek: boolean;
}

interface SettingsStoreState {
  activeCategory: SettingsCategory;
  searchQuery: string;
  general: GeneralPreferences;
  appearance: AppearancePreferences;
  library: LibraryPreferences;
  gestures: GesturePreferences;
  lastSavedTimestamp: number | null;

  // Actions
  setActiveCategory: (cat: SettingsCategory) => void;
  setSearchQuery: (query: string) => void;
  updateGeneral: (updates: Partial<GeneralPreferences>) => void;
  updateAppearance: (updates: Partial<AppearancePreferences>) => void;
  setNowPlayingArtworkMode: (mode: ArtworkPresentationMode) => void;
  updateLibrary: (updates: Partial<LibraryPreferences>) => void;
  updateGestures: (updates: Partial<GesturePreferences>) => void;
  resetAllSettings: () => void;
}

const STORAGE_KEY = 'aura_settings_preferences_v2';

const DEFAULT_GENERAL: GeneralPreferences = {
  defaultLandingView: 'home',
  autoResumePlayback: false,
  autoplay: true,
  showNotifications: true,
  confirmBeforeExit: false,
  language: 'All',
};

const DEFAULT_APPEARANCE: AppearancePreferences = {
  themeMode: 'dynamic',
  activePreset: 'amoled-black',
  theme: 'obsidian',
  accentColor: '#00e5ff',
  dynamicArtworkBg: true,
  liveVisualEffects: true,
  reducedMotion: false,
  visualizerMode: 'bars',
  visualizerIntensity: 1.0,
  nowPlayingArtworkMode: 'balanced',
};

const DEFAULT_LIBRARY: LibraryPreferences = {
  localFolderPath: null,
  autoScanStartup: true,
};

const DEFAULT_GESTURES: GesturePreferences = {
  enabled: true,
  sensitivity: 'medium',
  doubleTapSeek: true,
};

function loadStoredPreferences(): {
  general: GeneralPreferences;
  appearance: AppearancePreferences;
  library: LibraryPreferences;
  gestures: GesturePreferences;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        general: { ...DEFAULT_GENERAL, ...(parsed.general || {}) },
        appearance: { ...DEFAULT_APPEARANCE, ...(parsed.appearance || {}) },
        library: { ...DEFAULT_LIBRARY, ...(parsed.library || {}) },
        gestures: { ...DEFAULT_GESTURES, ...(parsed.gestures || {}) },
      };
    }
  } catch {}
  return {
    general: DEFAULT_GENERAL,
    appearance: DEFAULT_APPEARANCE,
    library: DEFAULT_LIBRARY,
    gestures: DEFAULT_GESTURES,
  };
}

function persistPreferences(state: {
  general: GeneralPreferences;
  appearance: AppearancePreferences;
  library: LibraryPreferences;
  gestures: GesturePreferences;
}) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

const initialPrefs = loadStoredPreferences();

export const useSettingsStore = create<SettingsStoreState>((set, get) => ({
  activeCategory: 'general',
  searchQuery: '',
  general: initialPrefs.general,
  appearance: initialPrefs.appearance,
  library: initialPrefs.library,
  gestures: initialPrefs.gestures,
  lastSavedTimestamp: null,

  setActiveCategory: (cat) => set({ activeCategory: cat }),
  setSearchQuery: (query) => set({ searchQuery: query }),

  updateGeneral: (updates) => {
    set((state) => {
      const newGeneral = { ...state.general, ...updates };
      const nextState = {
        general: newGeneral,
        appearance: state.appearance,
        library: state.library,
        gestures: state.gestures,
      };
      persistPreferences(nextState);

      // Sync language to UIStore if updated
      if (updates.language) {
        useUIStore.getState().setSelectedLanguage(updates.language);
      }

      return { general: newGeneral, lastSavedTimestamp: Date.now() };
    });
  },

  updateAppearance: (updates) => {
    set((state) => {
      const newAppearance = { ...state.appearance, ...updates };
      const nextState = {
        general: state.general,
        appearance: newAppearance,
        library: state.library,
        gestures: state.gestures,
      };
      persistPreferences(nextState);

      // Sync accentColor & reducedMotion to UIStore
      if (updates.accentColor) {
        useUIStore.getState().setAccentColor(updates.accentColor);
      }
      if (typeof updates.reducedMotion === 'boolean') {
        useUIStore.getState().setReducedMotion(updates.reducedMotion);
      }
      if (updates.visualizerMode) {
        useUIStore.getState().setVisualizerMode(updates.visualizerMode);
      }
      if (typeof updates.visualizerIntensity === 'number') {
        useUIStore.getState().setVisualizerIntensity(updates.visualizerIntensity);
      }

      return { appearance: newAppearance, lastSavedTimestamp: Date.now() };
    });
  },

  setNowPlayingArtworkMode: (mode: ArtworkPresentationMode) => {
    get().updateAppearance({ nowPlayingArtworkMode: mode });
  },

  updateLibrary: (updates) => {
    set((state) => {
      const newLibrary = { ...state.library, ...updates };
      const nextState = {
        general: state.general,
        appearance: state.appearance,
        library: newLibrary,
        gestures: state.gestures,
      };
      persistPreferences(nextState);
      return { library: newLibrary, lastSavedTimestamp: Date.now() };
    });
  },

  updateGestures: (updates) => {
    set((state) => {
      const newGestures = { ...state.gestures, ...updates };
      const nextState = {
        general: state.general,
        appearance: state.appearance,
        library: state.library,
        gestures: newGestures,
      };
      persistPreferences(nextState);
      return { gestures: newGestures, lastSavedTimestamp: Date.now() };
    });
  },

  resetAllSettings: () => {
    const nextState = {
      general: DEFAULT_GENERAL,
      appearance: DEFAULT_APPEARANCE,
      library: DEFAULT_LIBRARY,
      gestures: DEFAULT_GESTURES,
    };
    persistPreferences(nextState);

    useUIStore.getState().setAccentColor(DEFAULT_APPEARANCE.accentColor);
    useUIStore.getState().setReducedMotion(DEFAULT_APPEARANCE.reducedMotion);
    useUIStore.getState().setSelectedLanguage(DEFAULT_GENERAL.language);

    set({
      general: DEFAULT_GENERAL,
      appearance: DEFAULT_APPEARANCE,
      library: DEFAULT_LIBRARY,
      gestures: DEFAULT_GESTURES,
      lastSavedTimestamp: Date.now(),
    });
  },
}));
