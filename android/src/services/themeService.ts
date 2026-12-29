import { extractArtworkPalette, ArtworkPalette } from '../utils/paletteExtractor';
import { useSettingsStore, AppearancePreferences } from '../stores/useSettingsStore';
import { useAudioStore } from '../stores/useAudioStore';
import { useUIStore } from '../stores/useUIStore';
import { Track } from '../types/audio';

export type ThemePresetId =
  | 'amoled-black'
  | 'midnight-purple'
  | 'ocean-blue'
  | 'emerald'
  | 'sunset';

export type ThemeMode = 'dynamic' | 'preset';

export interface ThemeColors {
  id: string;
  name: string;
  description: string;
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  accent: string;
  accentSecondary: string;
  accentGlow: string;
  accentRgb: [number, number, number];
  previewGradient: string;
}

export const THEME_PRESETS: Record<ThemePresetId, ThemeColors> = {
  'amoled-black': {
    id: 'amoled-black',
    name: 'AMOLED Black',
    description: 'Pure pitch-black surfaces with crisp high-contrast silver highlights',
    bg: '#000000',
    surface: '#0b0b0e',
    surfaceElevated: '#141419',
    border: 'rgba(255, 255, 255, 0.08)',
    accent: '#f8fafc',
    accentSecondary: '#94a3b8',
    accentGlow: 'radial-gradient(circle at 50% 30%, rgba(255, 255, 255, 0.07) 0%, rgba(0, 0, 0, 0.98) 75%)',
    accentRgb: [248, 250, 252],
    previewGradient: 'linear-gradient(135deg, #000000 0%, #1e293b 100%)',
  },
  'midnight-purple': {
    id: 'midnight-purple',
    name: 'Midnight Purple',
    description: 'Deep violet depths with luminous electric lavender neon',
    bg: '#090511',
    surface: '#130a24',
    surfaceElevated: '#1e1136',
    border: 'rgba(192, 132, 252, 0.16)',
    accent: '#c084fc',
    accentSecondary: '#e879f9',
    accentGlow: 'radial-gradient(circle at 50% 30%, rgba(192, 132, 252, 0.22) 0%, rgba(9, 5, 17, 0.96) 75%)',
    accentRgb: [192, 132, 252],
    previewGradient: 'linear-gradient(135deg, #090511 0%, #7e22ce 100%)',
  },
  'ocean-blue': {
    id: 'ocean-blue',
    name: 'Ocean Blue',
    description: 'Abyssal deep marine navy with radiant cyan sea glow',
    bg: '#040b14',
    surface: '#08172c',
    surfaceElevated: '#0e2343',
    border: 'rgba(56, 189, 248, 0.16)',
    accent: '#38bdf8',
    accentSecondary: '#00e5ff',
    accentGlow: 'radial-gradient(circle at 50% 30%, rgba(56, 189, 248, 0.22) 0%, rgba(4, 11, 20, 0.96) 75%)',
    accentRgb: [56, 189, 248],
    previewGradient: 'linear-gradient(135deg, #040b14 0%, #0284c7 100%)',
  },
  'emerald': {
    id: 'emerald',
    name: 'Emerald',
    description: 'Midnight jade and deep forest obsidian with glowing mint accents',
    bg: '#030f08',
    surface: '#071e11',
    surfaceElevated: '#0d2e1b',
    border: 'rgba(52, 211, 153, 0.16)',
    accent: '#34d399',
    accentSecondary: '#10b981',
    accentGlow: 'radial-gradient(circle at 50% 30%, rgba(52, 211, 153, 0.22) 0%, rgba(3, 15, 8, 0.96) 75%)',
    accentRgb: [52, 211, 153],
    previewGradient: 'linear-gradient(135deg, #030f08 0%, #059669 100%)',
  },
  'sunset': {
    id: 'sunset',
    name: 'Sunset',
    description: 'Ember horizon dusk with warm glowing tangerine & coral highlights',
    bg: '#110603',
    surface: '#220c06',
    surfaceElevated: '#34140a',
    border: 'rgba(251, 146, 60, 0.16)',
    accent: '#fb923c',
    accentSecondary: '#f43f5e',
    accentGlow: 'radial-gradient(circle at 50% 30%, rgba(251, 146, 60, 0.22) 0%, rgba(17, 6, 3, 0.96) 75%)',
    accentRgb: [251, 146, 60],
    previewGradient: 'linear-gradient(135deg, #110603 0%, #ea580c 100%)',
  },
};

// Safe fallback theme (Obsidian Cyan)
export const DEFAULT_THEME: ThemeColors = {
  id: 'obsidian-cyan',
  name: 'AURA Obsidian',
  description: 'Deep obsidian surfaces with vibrant precision cyan',
  bg: '#07070a',
  surface: '#0e0f15',
  surfaceElevated: '#161722',
  border: 'rgba(255, 255, 255, 0.07)',
  accent: '#00e5ff',
  accentSecondary: '#0284c7',
  accentGlow: 'radial-gradient(circle at 50% 30%, rgba(0, 229, 255, 0.18) 0%, rgba(7, 7, 10, 0.96) 75%)',
  accentRgb: [0, 229, 255],
  previewGradient: 'linear-gradient(135deg, #07070a 0%, #00e5ff 100%)',
};

class ThemeService {
  private currentColors: ThemeColors = DEFAULT_THEME;
  private isInitialized = false;
  private currentTrackId: string | null = null;
  private extractionInProgress = false;

  public getCurrentTheme(): ThemeColors {
    return this.currentColors;
  }

  /**
   * Applies theme colors to the document's CSS root variables.
   * Completely decoupled from playback to prevent any player teardown or audio interruption.
   * Seamlessly honors Flagship OLED True Black mode.
   */
  public applyTheme(colors: ThemeColors): void {
    const appearance = useSettingsStore.getState().appearance;
    const isOled = appearance?.oledMode;

    const finalColors: ThemeColors = isOled
      ? {
          ...colors,
          bg: '#000000',
          surface: '#050507',
          surfaceElevated: '#0c0d12',
          border: 'rgba(255, 255, 255, 0.08)',
        }
      : colors;

    this.currentColors = finalColors;
    if (typeof document === 'undefined') return;

    const root = document.documentElement;
    root.style.setProperty('--aura-bg', finalColors.bg);
    root.style.setProperty('--aura-surface', finalColors.surface);
    root.style.setProperty('--aura-surface-elevated', finalColors.surfaceElevated);
    root.style.setProperty('--aura-border', finalColors.border);
    root.style.setProperty('--aura-accent', finalColors.accent);
    root.style.setProperty('--aura-accent-secondary', finalColors.accentSecondary);
    root.style.setProperty('--aura-accent-glow', finalColors.accentGlow);
    root.style.setProperty('--aura-accent-rgb', `${finalColors.accentRgb[0]}, ${finalColors.accentRgb[1]}, ${finalColors.accentRgb[2]}`);

    document.body.style.backgroundColor = finalColors.bg;

    // Sync accent color with UI store for components reading accentColor
    useUIStore.getState().setAccentColor(finalColors.accent);
  }

  /**
   * Builds ThemeColors from an extracted ArtworkPalette.
   */
  public paletteToTheme(palette: ArtworkPalette, trackTitle = ''): ThemeColors {
    const [r, g, b] = palette.accentRgb;
    
    // Calculate balanced low-luminance background tint
    const bgR = Math.max(5, Math.min(16, Math.round(r * 0.06)));
    const bgG = Math.max(5, Math.min(16, Math.round(g * 0.06)));
    const bgB = Math.max(8, Math.min(20, Math.round(b * 0.08)));
    const bg = `rgb(${bgR}, ${bgG}, ${bgB})`;

    const surfR = Math.max(10, Math.min(26, Math.round(r * 0.11)));
    const surfG = Math.max(10, Math.min(26, Math.round(g * 0.11)));
    const surfB = Math.max(15, Math.min(32, Math.round(b * 0.14)));
    const surface = `rgb(${surfR}, ${surfG}, ${surfB})`;

    const elevR = Math.max(16, Math.min(36, Math.round(r * 0.16)));
    const elevG = Math.max(16, Math.min(36, Math.round(g * 0.16)));
    const elevB = Math.max(22, Math.min(44, Math.round(b * 0.20)));
    const surfaceElevated = `rgb(${elevR}, ${elevG}, ${elevB})`;

    const border = `rgba(${r}, ${g}, ${b}, 0.16)`;

    return {
      id: `dynamic-${trackTitle.toLowerCase().replace(/\s+/g, '-')}`,
      name: `Dynamic (${trackTitle || 'Track'})`,
      description: 'Extracted from currently playing album artwork',
      bg,
      surface,
      surfaceElevated,
      border,
      accent: palette.primary,
      accentSecondary: palette.secondary,
      accentGlow: palette.glow,
      accentRgb: palette.accentRgb,
      previewGradient: `linear-gradient(135deg, ${bg} 0%, ${palette.primary} 100%)`,
    };
  }

  /**
   * Updates theme based on current settings and playback state.
   */
  public async updateTheme(): Promise<void> {
    const appearance = useSettingsStore.getState().appearance;
    const mode = appearance.themeMode || 'dynamic';
    const presetId = appearance.activePreset || 'amoled-black';

    // Fixed Theme Mode
    if (mode === 'preset') {
      const preset = THEME_PRESETS[presetId] || THEME_PRESETS['amoled-black'];
      this.applyTheme(preset);
      return;
    }

    // Dynamic Artwork Mode
    const currentTrack = useAudioStore.getState().currentTrack;
    if (!currentTrack || !currentTrack.artwork) {
      // Safe default when no track or artwork is present
      const fallbackPreset = THEME_PRESETS[presetId] || DEFAULT_THEME;
      this.applyTheme(fallbackPreset);
      return;
    }

    // If already analyzing this track, skip duplicate extraction
    if (this.currentTrackId === currentTrack.id && this.extractionInProgress) {
      return;
    }

    this.currentTrackId = currentTrack.id;
    this.extractionInProgress = true;

    try {
      const palette = await extractArtworkPalette(currentTrack.artwork, currentTrack.accentColor || '#00e5ff');
      
      // Ensure current track didn't change while extracting
      const activeTrack = useAudioStore.getState().currentTrack;
      if (activeTrack?.id === currentTrack.id) {
        const theme = this.paletteToTheme(palette, currentTrack.title);
        this.applyTheme(theme);
      }
    } catch (err) {
      console.warn('Dynamic theme extraction fallback:', err);
      this.applyTheme(DEFAULT_THEME);
    } finally {
      this.extractionInProgress = false;
    }
  }

  /**
   * Initializes theme subscribers. Call once at application bootstrap.
   */
  public init(): void {
    if (this.isInitialized) return;
    this.isInitialized = true;

    // 1. Initial application
    this.updateTheme().catch(() => {});

    // 2. React to Appearance Preferences changes
    useSettingsStore.subscribe((state, prevState) => {
      if (
        state.appearance.themeMode !== prevState.appearance.themeMode ||
        state.appearance.activePreset !== prevState.appearance.activePreset ||
        state.appearance.liveVisualEffects !== prevState.appearance.liveVisualEffects ||
        state.appearance.oledMode !== prevState.appearance.oledMode
      ) {
        this.updateTheme().catch(() => {});
      }
    });

    // 3. React to Track changes (Audio Store)
    useAudioStore.subscribe((state, prevState) => {
      if (state.currentTrack?.id !== prevState.currentTrack?.id) {
        const mode = useSettingsStore.getState().appearance.themeMode;
        if (mode === 'dynamic') {
          this.updateTheme().catch(() => {});
        }
      }
    });
  }
}

export const themeService = new ThemeService();
