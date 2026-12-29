/**
 * AURA Dynamic Artwork Palette Extractor
 * =====================================
 * High-performance, non-blocking client-side color extraction.
 * Extracts dominant vibrant, secondary, and ambient shadow colors from album artwork.
 * Results are cached in-memory by artwork identity to guarantee 0ms retrieval on track repeats.
 */

export interface ArtworkPalette {
  primary: string;       // Dominant vibrant color for glow, highlights, progress
  secondary: string;     // Complementary or secondary tone for dual radial ambient lighting
  ambient: string;       // Deep midnight background tint (low luminance)
  glow: string;          // Formatted radial glow CSS string
  accentRgb: [number, number, number];
}

const DEFAULT_PALETTE: ArtworkPalette = {
  primary: '#00f2fe',
  secondary: '#7000ff',
  ambient: '#0b0c10',
  glow: 'radial-gradient(circle at 50% 35%, rgba(0, 242, 254, 0.22) 0%, rgba(112, 0, 255, 0.12) 45%, #08080a 85%)',
  accentRgb: [0, 242, 254],
};

// In-memory cache for extracted palettes
const paletteCache = new Map<string, ArtworkPalette>();

/**
 * Converts RGB to HSL for color filtering and sorting
 */
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h * 360, s, l];
}

/**
 * Parses hex color to RGB tuple
 */
function hexToRgb(hex: string): [number, number, number] {
  let c = hex.replace('#', '');
  if (c.length === 3) {
    c = c.split('').map((char) => char + char).join('');
  }
  const num = parseInt(c, 16);
  if (isNaN(num)) return [0, 242, 254];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Ensures extracted accent colors maintain legible luminance on obsidian dark surfaces
 * and readable contrast when paired with dark text inside active pills/buttons.
 */
export function ensureAccessibleAccentRgb(rgb: [number, number, number]): [number, number, number] {
  let [r, g, b] = rgb;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const targetLum = 138;
  if (lum < targetLum) {
    // Preserve hue while lifting dark colors (e.g., dark crimson) into vibrant legible range
    const mix = Math.min(0.75, (targetLum - lum) / Math.max(1, 255 - lum));
    const maxCh = Math.max(r, g, b, 1);
    const tintR = Math.round((r / maxCh) * 255);
    const tintG = Math.round((g / maxCh) * 255);
    const tintB = Math.round((b / maxCh) * 255);
    r = Math.min(255, Math.round(r + (Math.max(tintR, 90) - r) * mix + mix * 55));
    g = Math.min(255, Math.round(g + (Math.max(tintG, 75) - g) * mix + mix * 45));
    b = Math.min(255, Math.round(b + (Math.max(tintB, 75) - b) * mix + mix * 45));
  }
  return [r, g, b];
}

/**
 * Extracts a balanced 3-color palette from an image URL using a downsampled 32x32 canvas.
 * Safe, asynchronous, non-blocking, and never interferes with audio playback.
 */
export async function extractArtworkPalette(
  artworkUrl?: string | null,
  fallbackAccent = '#00f2fe'
): Promise<ArtworkPalette> {
  if (!artworkUrl || typeof artworkUrl !== 'string') {
    return createPaletteFromHex(fallbackAccent);
  }

  // Check cache first
  const cacheKey = artworkUrl.trim();
  if (paletteCache.has(cacheKey)) {
    return paletteCache.get(cacheKey)!;
  }

  return new Promise((resolve) => {
    // If it's a data URL SVG placeholder, extract accent directly
    if (artworkUrl.startsWith('data:image/svg')) {
      const pal = createPaletteFromHex(fallbackAccent);
      paletteCache.set(cacheKey, pal);
      resolve(pal);
      return;
    }

    let resolved = false;
    const safeResolve = (palette: ArtworkPalette) => {
      if (!resolved) {
        resolved = true;
        paletteCache.set(cacheKey, palette);
        resolve(palette);
      }
    };

    if (typeof Image === 'undefined') {
      safeResolve(createPaletteFromHex(fallbackAccent));
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';

    // Timeout safety: if image takes > 1200ms to load, return fallback immediately
    const timer = setTimeout(() => {
      safeResolve(createPaletteFromHex(fallbackAccent));
    }, 1200);

    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          safeResolve(createPaletteFromHex(fallbackAccent));
          return;
        }

        // Downsample to 28x28 for instant analysis (<3ms)
        const size = 28;
        canvas.width = size;
        canvas.height = size;
        ctx.drawImage(img, 0, 0, size, size);

        const imgData = ctx.getImageData(0, 0, size, size).data;
        const colorBuckets: { rgb: [number, number, number]; sat: number; score: number }[] = [];

        // Sample every 2nd pixel
        for (let i = 0; i < imgData.length; i += 8) {
          const r = imgData[i];
          const g = imgData[i + 1];
          const b = imgData[i + 2];
          const a = imgData[i + 3];

          if (a < 128) continue; // Skip transparent

          const [, s, l] = rgbToHsl(r, g, b);

          // Skip pure black/dark gray and pure white/blown out highlights
          if (l < 0.12 || l > 0.88) continue;

          // Score colors by saturation and pleasant medium lightness
          const score = s * 1.5 + (1 - Math.abs(l - 0.5));
          colorBuckets.push({ rgb: [r, g, b], sat: s, score });
        }

        if (colorBuckets.length === 0) {
          safeResolve(createPaletteFromHex(fallbackAccent));
          return;
        }

        // Sort by vibrant score
        colorBuckets.sort((a, b) => b.score - a.score);

        const rawPrimaryRgb = colorBuckets[0].rgb;
        const primaryRgb = ensureAccessibleAccentRgb(rawPrimaryRgb);

        // Find a distinct secondary color
        let secondaryRgb = rawPrimaryRgb;
        for (let j = 1; j < colorBuckets.length; j++) {
          const c = colorBuckets[j].rgb;
          const diff =
            Math.abs(c[0] - rawPrimaryRgb[0]) +
            Math.abs(c[1] - rawPrimaryRgb[1]) +
            Math.abs(c[2] - rawPrimaryRgb[2]);
          if (diff > 90) {
            secondaryRgb = c;
            break;
          }
        }
        secondaryRgb = ensureAccessibleAccentRgb(secondaryRgb);

        const primaryHex = `rgb(${primaryRgb[0]}, ${primaryRgb[1]}, ${primaryRgb[2]})`;
        const secondaryHex = `rgb(${secondaryRgb[0]}, ${secondaryRgb[1]}, ${secondaryRgb[2]})`;
        const ambientRgb = [
          Math.max(8, Math.round(primaryRgb[0] * 0.08)),
          Math.max(8, Math.round(primaryRgb[1] * 0.08)),
          Math.max(12, Math.round(primaryRgb[2] * 0.1)),
        ];
        const ambientHex = `rgb(${ambientRgb[0]}, ${ambientRgb[1]}, ${ambientRgb[2]})`;

        const glow = `radial-gradient(circle at 45% 35%, rgba(${primaryRgb.join(',')}, 0.28) 0%, rgba(${secondaryRgb.join(',')}, 0.14) 50%, #08080a 88%)`;

        safeResolve({
          primary: primaryHex,
          secondary: secondaryHex,
          ambient: ambientHex,
          glow,
          accentRgb: primaryRgb,
        });
      } catch (err) {
        // In case of canvas security taint or read error, fallback smoothly
        safeResolve(createPaletteFromHex(fallbackAccent));
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      safeResolve(createPaletteFromHex(fallbackAccent));
    };

    img.src = artworkUrl;
  });
}

function createPaletteFromHex(hex: string): ArtworkPalette {
  const rgb = ensureAccessibleAccentRgb(hexToRgb(hex));
  const primary = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  const secondary = `rgb(${Math.round(rgb[0] * 0.7)}, ${Math.round(rgb[1] * 0.5)}, ${Math.min(255, Math.round(rgb[2] * 1.3))})`;
  const ambient = `rgb(${Math.max(8, Math.round(rgb[0] * 0.08))}, ${Math.max(8, Math.round(rgb[1] * 0.08))}, ${Math.max(12, Math.round(rgb[2] * 0.12))})`;
  const glow = `radial-gradient(circle at 50% 35%, rgba(${rgb.join(',')}, 0.25) 0%, rgba(${Math.round(rgb[0] * 0.6)}, ${Math.round(rgb[1] * 0.4)}, 220, 0.12) 50%, #08080a 88%)`;

  return {
    primary,
    secondary,
    ambient,
    glow,
    accentRgb: rgb,
  };
}
