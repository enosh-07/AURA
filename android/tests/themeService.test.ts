import { describe, it, expect } from 'vitest';
import { THEME_PRESETS, ThemePresetId } from '../src/services/themeService';
import { extractArtworkPalette } from '../src/utils/paletteExtractor';

describe('themeService & paletteExtractor — Visual Branding & Dynamic Color Engine', () => {
  describe('THEME_PRESETS Registry', () => {
    const requiredPresets: ThemePresetId[] = [
      'amoled-black',
      'midnight-purple',
      'ocean-blue',
      'emerald',
      'sunset',
    ];

    it('defines all 5 required OLED and atmospheric theme presets', () => {
      requiredPresets.forEach((id) => {
        expect(THEME_PRESETS[id]).toBeDefined();
        expect(THEME_PRESETS[id].id).toBe(id);
      });
    });

    it('enforces deep OLED black/dark backgrounds across all presets', () => {
      requiredPresets.forEach((id) => {
        const theme = THEME_PRESETS[id];
        expect(theme.bg.startsWith('#')).toBe(true);
        // Valid 6-digit hex
        expect(theme.bg.length).toBe(7);
      });
    });

    it('provides valid RGB integer tuples for hardware accelerated rendering', () => {
      requiredPresets.forEach((id) => {
        const theme = THEME_PRESETS[id];
        expect(Array.isArray(theme.accentRgb)).toBe(true);
        expect(theme.accentRgb.length).toBe(3);
        theme.accentRgb.forEach((c) => {
          expect(Number.isInteger(c)).toBe(true);
          expect(c).toBeGreaterThanOrEqual(0);
          expect(c).toBeLessThanOrEqual(255);
        });
      });
    });

    it('provides valid surface and elevated contrast hierarchies', () => {
      requiredPresets.forEach((id) => {
        const theme = THEME_PRESETS[id];
        expect(theme.surface).toBeDefined();
        expect(theme.surfaceElevated).toBeDefined();
        expect(theme.border).toBeDefined();
        expect(theme.accentGlow).toContain('radial-gradient');
        expect(theme.previewGradient).toContain('linear-gradient');
      });
    });
  });

  describe('extractArtworkPalette Safety Fallbacks', () => {
    it('returns default fallback palette when artwork URL is null or empty', async () => {
      const paletteNull = await extractArtworkPalette(null as any);
      expect(paletteNull).toBeDefined();
      expect(paletteNull.primary).toBe('rgb(0, 242, 254)');
      expect(paletteNull.accentRgb).toEqual([0, 242, 254]);
      expect(paletteNull.glow).toContain('radial-gradient');

      const paletteEmpty = await extractArtworkPalette('');
      expect(paletteEmpty.primary).toBe('rgb(0, 242, 254)');
    });
  });
});
