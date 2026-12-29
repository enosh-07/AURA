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

export interface GeneralPreferences {
  defaultLandingView: 'home' | 'library' | 'studio' | 'search';
  autoResumePlayback: boolean;
  autoplay: boolean;
  showNotifications: boolean;
  confirmBeforeExit: boolean;
  language: string;
}

export interface AppearancePreferences {
  theme: 'midnight' | 'charcoal' | 'obsidian';
  accentColor: string;
  dynamicArtworkBg: boolean;
  reducedMotion: boolean;
  visualizerMode: VisualizerMode;
  visualizerIntensity: number;
}

export interface LibraryPreferences {
  localFolderPath: string | null;
  autoScanStartup: boolean;
}

interface SettingsStoreState {
  activeCategory: SettingsCategory;
  searchQuery: string;
  general: GeneralPreferences;
  appearance: AppearancePreferences;
  library: LibraryPreferences;
  lastSavedTimestamp: number | null;

  // Actions
  setActiveCategory: (cat: SettingsCategory) => void;
  setSearchQuery: (query: string) => void;
  updateGeneral: (updates: Partial<GeneralPreferences>) => void;
  updateAppearance: (updates: Partial<AppearancePreferences>) => void;
  updateLibrary: (updates: Partial<LibraryPreferences>) => void;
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
  theme: 'midnight',
  accentColor: '#00f2fe',
  dynamicArtworkBg: true,
  reducedMotion: false,
  visualizerMode: 'bars',
  visualizerIntensity: 1.0,
};

const DEFAULT_LIBRARY: LibraryPreferences = {
  localFolderPath: null,
  autoScanStartup: true,
};

function loadStoredPreferences(): {
  general: GeneralPreferences;
  appearance: AppearancePreferences;
  library: LibraryPreferences;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        general: { ...DEFAULT_GENERAL, ...(parsed.general || {}) },
        appearance: { ...DEFAULT_APPEARANCE, ...(parsed.appearance || {}) },
        library: { ...DEFAULT_LIBRARY, ...(parsed.library || {}) },
      };
    }
  } catch {}
  return {
    general: DEFAULT_GENERAL,
    appearance: DEFAULT_APPEARANCE,
    library: DEFAULT_LIBRARY,
  };
}

function persistPreferences(state: {
  general: GeneralPreferences;
  appearance: AppearancePreferences;
  library: LibraryPreferences;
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

  updateLibrary: (updates) => {
    set((state) => {
      const newLibrary = { ...state.library, ...updates };
      const nextState = {
        general: state.general,
        appearance: state.appearance,
        library: newLibrary,
      };
      persistPreferences(nextState);
      return { library: newLibrary, lastSavedTimestamp: Date.now() };
    });
  },

  resetAllSettings: () => {
    const nextState = {
      general: DEFAULT_GENERAL,
      appearance: DEFAULT_APPEARANCE,
      library: DEFAULT_LIBRARY,
    };
    persistPreferences(nextState);

    useUIStore.getState().setAccentColor(DEFAULT_APPEARANCE.accentColor);
    useUIStore.getState().setReducedMotion(DEFAULT_APPEARANCE.reducedMotion);
    useUIStore.getState().setSelectedLanguage(DEFAULT_GENERAL.language);

    set({
      general: DEFAULT_GENERAL,
      appearance: DEFAULT_APPEARANCE,
      library: DEFAULT_LIBRARY,
      lastSavedTimestamp: Date.now(),
    });
  },
}));
