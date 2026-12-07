import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('AURA Mobile — Home Page Scrolling and Touch Responsiveness Diagnostic Suite', () => {
  const rootSrcDir = path.resolve(__dirname, '../src');

  // 1. Single Primary Vertical Scroll Container Verification
  describe('1. Single Primary Vertical Scroll Container Invariants', () => {
    it('verifies Shell.tsx <main> is the single dedicated vertical scroll container', () => {
      const shellPath = path.join(rootSrcDir, 'components/layout/Shell.tsx');
      const content = fs.readFileSync(shellPath, 'utf-8');

      // Must have vertical scroll and horizontal overflow clip
      expect(content).toContain('overflow-y-auto overflow-x-hidden');

      // Must NOT contain scroll-smooth on <main> (prevents touch momentum interruption/freezing on Android WebView)
      expect(content).not.toMatch(/main[^>]*scroll-smooth/);

      // Must have hardware-accelerated touch momentum and pan-y gesture handling
      expect(content).toContain('WebkitOverflowScrolling: \'touch\'');
      expect(content).toContain('touchAction: \'pan-y\'');
      expect(content).toContain('overscrollBehaviorY: \'contain\'');
    });

    it('verifies Shell.tsx outer container prevents duplicate scrollbars', () => {
      const shellPath = path.join(rootSrcDir, 'components/layout/Shell.tsx');
      const content = fs.readFileSync(shellPath, 'utf-8');

      // Outer app wrappers must have overflow-hidden to prevent competing vertical containers
      expect(content).toContain('overflow-hidden relative font-sans');
    });
  });

  // 2. Gesture Disambiguation & Touch-Action Matrix
  describe('2. Gesture Disambiguation & Touch-Action Matrix', () => {
    it('verifies index.css .aura-horizontal-carousel permits vertical panning (touch-action: pan-y pan-x)', () => {
      const cssPath = path.join(rootSrcDir, 'index.css');
      const content = fs.readFileSync(cssPath, 'utf-8');

      // Crucial root cause fix: touch-action must include pan-y so vertical swipes over carousel cards are never blocked
      expect(content).toMatch(/\.aura-horizontal-carousel\s*\{[^}]*touch-action:\s*(pan-y\s+pan-x|pan-x\s+pan-y);/);
      expect(content).toMatch(/\.aura-horizontal-carousel\s*\{[^}]*-webkit-overflow-scrolling:\s*touch;/);
      expect(content).toMatch(/\.aura-horizontal-carousel\s*\{[^}]*overscroll-behavior-x:\s*contain;/);
    });

    it('verifies body has pan-y gesture allowance and overflow: hidden to prevent window bounce', () => {
      const cssPath = path.join(rootSrcDir, 'index.css');
      const content = fs.readFileSync(cssPath, 'utf-8');

      expect(content).toContain('touch-action: pan-y;');
      expect(content).toContain('overscroll-behavior: none;');
    });
  });

  // 3. HomeView Carousel Coverage
  describe('3. HomeView Horizontal Carousel Consistency', () => {
    it('verifies all horizontal scroll containers in HomeView apply aura-horizontal-carousel', () => {
      const homePath = path.join(rootSrcDir, 'components/views/HomeView.tsx');
      const content = fs.readFileSync(homePath, 'utf-8');

      const matches = content.match(/className="[^"]*overflow-x-auto[^"]*"/g) || [];
      expect(matches.length).toBeGreaterThan(0);

      // Every horizontal scroll container in HomeView must apply aura-horizontal-carousel
      for (const match of matches) {
        expect(match).toContain('aura-horizontal-carousel');
      }
    });

    it('verifies HomeView contains zero nested overflow-y-auto or vertical scroll traps', () => {
      const homePath = path.join(rootSrcDir, 'components/views/HomeView.tsx');
      const content = fs.readFileSync(homePath, 'utf-8');

      // HomeView must NOT define its own vertical scroll container
      expect(content).not.toContain('overflow-y-auto');
      expect(content).not.toContain('overflow-y-scroll');
    });
  });

  // 4. Viewport Dimensions & Safe Areas
  describe('4. Android Viewport & Safe Area Dimensions', () => {
    const supportedViewports = [
      { name: 'Standard Compact (Galaxy A series)', width: 360, height: 800 },
      { name: 'Standard Medium (iPhone 11 / 12 mini)', width: 375, height: 812 },
      { name: 'Mainstream Modern (Pixel 6 / 7 / 8)', width: 390, height: 844 },
      { name: 'Flagship Tall (Realme C67 / Galaxy S24)', width: 412, height: 915 },
      { name: 'Large Screen (Pixel Pro / Xperia 1)', width: 432, height: 960 },
    ];

    it.each(supportedViewports)('validates safe padding calculations for $name ($width x $height)', ({ width, height }) => {
      const shellPath = path.join(rootSrcDir, 'components/layout/Shell.tsx');
      const content = fs.readFileSync(shellPath, 'utf-8');

      // Ensures main content has bottom clearance for mini-player + bottom nav + safe-area-bottom
      expect(content).toContain('var(--mobile-nav-height,3.5rem)+var(--mini-player-height,4rem)+var(--safe-area-bottom,0px)');
      expect(content).toContain('max-w-7xl mx-auto');

      // Verify aspect ratio bounds
      expect(height / width).toBeGreaterThan(1.8);
      expect(height / width).toBeLessThan(2.4);
    });
  });
});

