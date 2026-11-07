import { describe, it, expect } from 'vitest';
import { getOptimizedArtworkUrl, generateAuraPlaceholder } from '../src/utils/artworkHelper';

describe('artworkHelper — Artwork Resilience & Neutral Vector Engine', () => {
  describe('getOptimizedArtworkUrl', () => {
    it('returns null for null, undefined, empty, or whitespace inputs', () => {
      expect(getOptimizedArtworkUrl(null)).toBeNull();
      expect(getOptimizedArtworkUrl(undefined)).toBeNull();
      expect(getOptimizedArtworkUrl('')).toBeNull();
      expect(getOptimizedArtworkUrl('   ')).toBeNull();
    });

    it('upscales JioSaavn 150x150 and 50x50 thumbnails to 500x500 high-resolution', () => {
      const saavn150 = 'https://c.saavncdn.com/492/Leo-Tamil-2023-20231019124446_150x150.jpg';
      const expected500 = 'https://c.saavncdn.com/492/Leo-Tamil-2023-20231019124446_500x500.jpg';
      expect(getOptimizedArtworkUrl(saavn150)).toBe(expected500);

      const saavn50 = 'https://c.saavncdn.com/123/Badass-50x50.jpeg';
      expect(getOptimizedArtworkUrl(saavn50)).toBe('https://c.saavncdn.com/123/Badass-500x500.jpeg');

      const saavnUnderscore = 'https://c.saavncdn.com/123/album_50x50.jpg';
      expect(getOptimizedArtworkUrl(saavnUnderscore)).toBe('https://c.saavncdn.com/123/album_500x500.jpg');
    });

    it('upscales iTunes 100x100 and 200x200 thumbnails to 600x600 high-resolution', () => {
      const itunes100 = 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/100x100bb.jpg';
      const expected600 = 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/600x600bb.jpg';
      expect(getOptimizedArtworkUrl(itunes100)).toBe(expected600);

      const itunes200 = 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/200x200bb.png';
      expect(getOptimizedArtworkUrl(itunes200)).toBe('https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/600x600bb.png');
    });

    it('enforces secure HTTPS protocol upgrading on plain HTTP URLs', () => {
      const insecure = 'http://static.auramusic.io/covers/track99.jpg';
      expect(getOptimizedArtworkUrl(insecure)).toBe('https://static.auramusic.io/covers/track99.jpg');
    });

    it('preserves generic valid HTTPS artwork URLs untouched', () => {
      const customUrl = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800';
      expect(getOptimizedArtworkUrl(customUrl)).toBe(customUrl);
    });
  });

  describe('generateAuraPlaceholder', () => {
    it('generates a valid SVG data URI', () => {
      const placeholder = generateAuraPlaceholder('Badass', 'Anirudh Ravichander', '#00f2fe');
      expect(placeholder.startsWith('data:image/svg+xml;utf8,')).toBe(true);
      expect(placeholder).toContain('AURA%20SOUND');
    });

    it('falls back to default title and artist when omitted', () => {
      const placeholder = generateAuraPlaceholder();
      const decoded = decodeURIComponent(placeholder);
      expect(decoded).toContain('AURA');
      expect(decoded).toContain('Master Audio');
      expect(decoded).toContain('#00f2fe');
    });

    it('correctly escapes XML characters to prevent SVG malformation or injection', () => {
      const maliciousTitle = '<Rock> & "Roll" \'24';
      const placeholder = generateAuraPlaceholder(maliciousTitle, 'Artist & Friends');
      const decoded = decodeURIComponent(placeholder);

      expect(decoded).not.toContain('<Rock>');
      expect(decoded).toContain('&lt;Rock&gt;');
      expect(decoded).toContain('&amp;');
      expect(decoded).toContain('&quot;');
      expect(decoded).toContain('&apos;');
    });

    it('applies custom accent color into gradient glow and center label', () => {
      const customAccent = '#ff0055';
      const placeholder = generateAuraPlaceholder('Track', 'Artist', customAccent);
      const decoded = decodeURIComponent(placeholder);
      expect(decoded).toContain(customAccent);
    });
  });
});
