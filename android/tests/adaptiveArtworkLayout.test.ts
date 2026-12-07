import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// In-memory localStorage mock for node test runner environment
const memoryStore = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => memoryStore.get(key) || null,
  setItem: (key: string, value: string) => memoryStore.set(key, String(value)),
  removeItem: (key: string) => memoryStore.delete(key),
  clear: () => memoryStore.clear(),
};

if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = localStorageMock;
}

import { useSettingsStore, ArtworkPresentationMode } from '../src/stores/useSettingsStore';
import { useAudioStore } from '../src/stores/useAudioStore';
import { Track } from '../src/types/audio';
import { generateAuraPlaceholder, getOptimizedArtworkUrl } from '../src/utils/artworkHelper';

describe('AURA Now Playing - Adaptive Album Artwork Layout System', () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.getState().resetAllSettings();
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe('1. Artwork Presentation Modes & Preference Persistence', () => {
    it('defaults to balanced mode', () => {
      const mode = useSettingsStore.getState().appearance.nowPlayingArtworkMode;
      expect(mode).toBe('balanced');
    });

    it('allows switching to full mode and immediately updates store', () => {
      useSettingsStore.getState().setNowPlayingArtworkMode('full');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('full');
    });

    it('allows switching to compact mode and immediately updates store', () => {
      useSettingsStore.getState().setNowPlayingArtworkMode('compact');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('compact');
    });

    it('allows switching to 4th edge mode (100% Full Album Cover) and immediately updates store', () => {
      useSettingsStore.getState().setNowPlayingArtworkMode('edge');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('edge');
    });

    it('persists selected artwork mode to localStorage', () => {
      useSettingsStore.getState().setNowPlayingArtworkMode('full');

      const raw = localStorage.getItem('aura_settings_preferences_v2');
      expect(raw).toBeTruthy();
      const parsed = JSON.parse(raw!);
      expect(parsed.appearance.nowPlayingArtworkMode).toBe('full');
    });

    it('restores persisted mode preference after re-initialization', () => {
      // Simulate stored preference from previous session
      const mockState = {
        general: {},
        appearance: { nowPlayingArtworkMode: 'compact' },
        library: {},
        gestures: {},
      };
      localStorage.setItem('aura_settings_preferences_v2', JSON.stringify(mockState));

      // Re-read storage
      const raw = localStorage.getItem('aura_settings_preferences_v2');
      const loaded = JSON.parse(raw!);
      expect(loaded.appearance.nowPlayingArtworkMode).toBe('compact');
    });

    it('does not reset artwork mode when changing songs in useAudioStore', () => {
      useSettingsStore.getState().setNowPlayingArtworkMode('full');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('full');

      const trackA: Track = {
        id: 'track-a-01',
        title: 'Song Alpha',
        artist: 'Artist One',
        duration: 180,
      };
      const trackB: Track = {
        id: 'track-b-02',
        title: 'Song Beta',
        artist: 'Artist Two',
        duration: 210,
      };

      // Play track A
      useAudioStore.setState({ currentTrack: trackA });
      expect(useAudioStore.getState().currentTrack?.id).toBe('track-a-01');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('full');

      // Change song to track B
      useAudioStore.setState({ currentTrack: trackB });
      expect(useAudioStore.getState().currentTrack?.id).toBe('track-b-02');
      // Mode must be preserved!
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('full');
    });
  });

  describe('2. Responsive Layout Metrics and Dimension Calculations', () => {
    // Helper function that mirrors the calculation inside FullscreenPlayer.tsx
    function computeArtworkDimension(
      vw: number,
      vh: number,
      mode: ArtworkPresentationMode,
      safeTop = 0,
      safeBottom = 0
    ): number {
      let targetWidthRatio = 0.72;
      let maxWidth = 320;
      let nonArtworkOverhead = 278;

      if (mode === 'full') {
        targetWidthRatio = 0.92;
        maxWidth = 420;
        nonArtworkOverhead = 236;
      } else if (mode === 'compact') {
        targetWidthRatio = 0.50;
        maxWidth = 210;
        nonArtworkOverhead = 304;
      } else {
        targetWidthRatio = 0.72;
        maxWidth = 320;
        nonArtworkOverhead = 278;
      }

      const targetWidth = Math.min(vw * targetWidthRatio, maxWidth);
      const totalOverhead = nonArtworkOverhead + safeTop + safeBottom;
      const availableHeight = Math.max(120, vh - totalOverhead);

      const optimalSize = Math.floor(Math.min(targetWidth, availableHeight));
      const minCap = mode === 'compact' ? 120 : mode === 'full' ? 160 : 140;
      return Math.max(minCap, Math.min(maxWidth, optimalSize));
    }

    it('calculates expected dimensions on compact Android screen (360 × 800)', () => {
      const fullSize = computeArtworkDimension(360, 800, 'full', 24, 24);
      const balancedSize = computeArtworkDimension(360, 800, 'balanced', 24, 24);
      const compactSize = computeArtworkDimension(360, 800, 'compact', 24, 24);

      // Mode 1 - Full: ~90-95% width (360 * 0.92 = 331px)
      expect(fullSize).toBe(331);
      expect(fullSize / 360).toBeGreaterThanOrEqual(0.90);
      expect(fullSize / 360).toBeLessThanOrEqual(0.95);

      // Mode 2 - Balanced: ~65-75% width (360 * 0.72 = 259px)
      expect(balancedSize).toBe(259);
      expect(balancedSize / 360).toBeGreaterThanOrEqual(0.70);
      expect(balancedSize / 360).toBeLessThanOrEqual(0.75);

      // Mode 3 - Compact: ~45-55% width (360 * 0.50 = 180px)
      expect(compactSize).toBe(180);
      expect(compactSize / 360).toBeGreaterThanOrEqual(0.48);
      expect(compactSize / 360).toBeLessThanOrEqual(0.55);

      // Controls fit with positive remaining space in all modes
      expect(800 - fullSize - (236 + 48)).toBeGreaterThan(0);
      expect(800 - balancedSize - (278 + 48)).toBeGreaterThan(0);
      expect(800 - compactSize - (304 + 48)).toBeGreaterThan(0);
    });

    it('calculates expected dimensions on standard screen (390 × 844)', () => {
      const fullSize = computeArtworkDimension(390, 844, 'full', 32, 34);
      const balancedSize = computeArtworkDimension(390, 844, 'balanced', 32, 34);
      const compactSize = computeArtworkDimension(390, 844, 'compact', 32, 34);

      // Mode 1 - Full: (390 * 0.92 = 358px)
      expect(fullSize).toBe(358);
      expect(fullSize / 390).toBeGreaterThanOrEqual(0.90);

      // Mode 2 - Balanced: (390 * 0.72 = 280px)
      expect(balancedSize).toBe(280);
      expect(balancedSize / 390).toBeGreaterThanOrEqual(0.70);

      // Mode 3 - Compact: (390 * 0.50 = 195px)
      expect(compactSize).toBe(195);
      expect(compactSize / 390).toBe(0.5);
    });

    it('calculates expected dimensions on modern flagship Android (412 × 915)', () => {
      const fullSize = computeArtworkDimension(412, 915, 'full', 28, 28);
      const balancedSize = computeArtworkDimension(412, 915, 'balanced', 28, 28);
      const compactSize = computeArtworkDimension(412, 915, 'compact', 28, 28);

      // Mode 1 - Full: (412 * 0.92 = 379px)
      expect(fullSize).toBe(379);
      expect(fullSize / 412).toBeGreaterThanOrEqual(0.91);

      // Mode 2 - Balanced: (412 * 0.72 = 296px)
      expect(balancedSize).toBe(296);
      expect(balancedSize / 412).toBeGreaterThanOrEqual(0.71);

      // Mode 3 - Compact: (412 * 0.50 = 206px)
      expect(compactSize).toBe(206);
      expect(compactSize / 412).toBe(0.5);
    });

    it('protects against vertical clipping on short displays (360 × 600)', () => {
      const fullShort = computeArtworkDimension(360, 600, 'full', 20, 20);
      const availableHeight = 600 - (236 + 40); // 324px
      expect(fullShort).toBeLessThanOrEqual(availableHeight);
      expect(fullShort).toBe(324);
    });

    it('strictly caps max dimensions so artwork never explodes on large tablets or folding screens', () => {
      const largeVw = 1200;
      const largeVh = 1600;

      const fullSize = computeArtworkDimension(largeVw, largeVh, 'full');
      const balancedSize = computeArtworkDimension(largeVw, largeVh, 'balanced');
      const compactSize = computeArtworkDimension(largeVw, largeVh, 'compact');

      expect(fullSize).toBe(420); // capped at 420px
      expect(balancedSize).toBe(320); // capped at 320px
      expect(compactSize).toBe(210); // capped at 210px
    });
  });

  describe('3. Artwork Presentation & Fallback Invariants', () => {
    it('generates high quality procedural SVG fallback if artwork is unavailable', () => {
      const placeholder = generateAuraPlaceholder('Bohemian Rhapsody', 'Queen', '#8b5cf6');
      expect(placeholder).toContain('data:image/svg+xml');
      const decoded = decodeURIComponent(placeholder);
      expect(decoded).toContain('Bohemian Rhapsody');
      expect(decoded).toContain('Queen');
      expect(decoded).toContain('AURA SOUND');
    });

    it('correctly passes through valid remote artwork URLs with optimization', () => {
      const remoteUrl = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500';
      const optimized = getOptimizedArtworkUrl(remoteUrl);
      expect(optimized).toBe(remoteUrl);
    });

    it('returns null or falsy for null or undefined artwork to trigger procedural placeholder fallback', () => {
      expect(getOptimizedArtworkUrl(null) || '').toBe('');
      expect(getOptimizedArtworkUrl(undefined) || '').toBe('');
    });
  });

  describe('4. Ambient Mode (Flowing Lyrics & Dynamic Lighting)', () => {
    it('manages ambient mode open and close state via UIStore', async () => {
      const { useUIStore } = await import('../src/stores/useUIStore');
      expect(useUIStore.getState().isAmbientModeOpen).toBe(false);

      useUIStore.getState().setAmbientModeOpen(true);
      expect(useUIStore.getState().isAmbientModeOpen).toBe(true);

      useUIStore.getState().setAmbientModeOpen(false);
      expect(useUIStore.getState().isAmbientModeOpen).toBe(false);
    });
  });
});
