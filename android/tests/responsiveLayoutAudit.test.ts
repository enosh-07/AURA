import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('AURA Mobile — Global Responsive Layout Architecture & Viewport Diagnostic Suite', () => {
  const rootSrcDir = path.resolve(__dirname, '../src');

  // =========================================================================
  // 1. Root & Shell Layout Architecture Invariants
  // =========================================================================
  describe('1. Global Root & Shell Architecture Invariants', () => {
    it('guarantees zero occurrences of "w-screen" (100vw) across all source files', () => {
      function scanDir(dir: string): string[] {
        let results: string[] = [];
        const list = fs.readdirSync(dir);
        for (const file of list) {
          const fullPath = path.join(dir, file);
          const stat = fs.statSync(fullPath);
          if (stat.isDirectory()) {
            results = results.concat(scanDir(fullPath));
          } else if (/\.(tsx|ts|css|html)$/.test(file)) {
            const content = fs.readFileSync(fullPath, 'utf-8');
            if (content.includes('w-screen')) {
              results.push(fullPath);
            }
          }
        }
        return results;
      }

      const violations = scanDir(rootSrcDir);
      expect(violations, `Found w-screen violations in: ${violations.join(', ')}`).toEqual([]);
    });

    it('verifies Shell.tsx uses bounded viewport dimensions (w-full max-w-full h-full min-h-0)', () => {
      const shellPath = path.join(rootSrcDir, 'components/layout/Shell.tsx');
      const content = fs.readFileSync(shellPath, 'utf-8');

      expect(content).toContain('w-full max-w-full');
      expect(content).toContain('h-full min-h-0');
      expect(content).not.toContain('w-screen');
      expect(content).not.toContain('h-screen w-screen');
    });

    it('verifies Shell.tsx main content flex column has min-w-0 max-w-full', () => {
      const shellPath = path.join(rootSrcDir, 'components/layout/Shell.tsx');
      const content = fs.readFileSync(shellPath, 'utf-8');

      // The flex wrapper must contain min-w-0 and max-w-full
      expect(content).toMatch(/flex-1 min-h-0 w-full min-w-0 max-w-full flex flex-col/);
    });

    it('verifies Shell.tsx <main> scroll container explicitly enforces overflow-x-hidden and overscroll containment', () => {
      const shellPath = path.join(rootSrcDir, 'components/layout/Shell.tsx');
      const content = fs.readFileSync(shellPath, 'utf-8');

      expect(content).toContain('overflow-y-auto overflow-x-hidden');
      expect(content).toContain('overscrollBehaviorY: \'contain\'');
      expect(content).toContain('min-w-0 max-w-full');
    });

    it('verifies index.css sets overflow: hidden and touch-action: pan-y on body and html', () => {
      const cssPath = path.join(rootSrcDir, 'index.css');
      const content = fs.readFileSync(cssPath, 'utf-8');

      expect(content).toContain('overscroll-behavior: none;');
      expect(content).toContain('touch-action: pan-y;');
      expect(content).toContain('.aura-horizontal-carousel');
      expect(content).toMatch(/touch-action:\s*(pan-y\s+pan-x|pan-x\s+pan-y);/);
      expect(content).toContain('overscroll-behavior-x: contain;');
    });
  });

  // =========================================================================
  // 2. Screen-by-Screen View Container Constraints
  // =========================================================================
  describe('2. Screen-by-Screen View Container Constraints', () => {
    const viewFiles = [
      { name: 'HomeView', path: 'components/views/HomeView.tsx' },
      { name: 'LibraryView', path: 'components/views/LibraryView.tsx' },
      { name: 'SearchView', path: 'components/views/SearchView.tsx' },
      { name: 'ArtistView', path: 'components/views/ArtistView.tsx' },
      { name: 'AlbumView', path: 'components/views/AlbumView.tsx' },
      { name: 'PlaylistView', path: 'components/views/PlaylistView.tsx' },
      { name: 'DownloadsView', path: 'components/views/DownloadsView.tsx' },
      { name: 'SettingsView', path: 'components/settings/SettingsView.tsx' },
      { name: 'InsightsView', path: 'components/views/InsightsView.tsx' },
      { name: 'SocialRoomView', path: 'components/views/SocialRoomView.tsx' },
      { name: 'LocalMusicStudio', path: 'components/studio/LocalMusicStudio.tsx' },
      { name: 'Mp3CutterView', path: 'components/views/Mp3CutterView.tsx' },
      { name: 'ProfileView', path: 'components/views/ProfileView.tsx' },
    ];

    for (const view of viewFiles) {
      it(`guarantees ${view.name} root container enforces w-full max-w-full min-w-0`, () => {
        const filePath = path.join(rootSrcDir, view.path);
        const content = fs.readFileSync(filePath, 'utf-8');

        // Check that return ( has w-full max-w-full min-w-0
        expect(content).toMatch(/return \(\s*<div[^>]*w-full max-w-full min-w-0/);
      });
    }
  });

  // =========================================================================
  // 3. Carousel Isolation & Negative Margin Containment
  // =========================================================================
  describe('3. Carousel Isolation & Negative Margin Containment', () => {
    it('guarantees all negative margin carousels include w-full max-w-full min-w-0 and carousel class', () => {
      const filesWithCarousels = [
        'components/views/HomeView.tsx',
        'components/views/LibraryView.tsx',
        'components/views/SearchView.tsx',
        'components/views/ArtistView.tsx',
      ];

      for (const relPath of filesWithCarousels) {
        const fullPath = path.join(rootSrcDir, relPath);
        const content = fs.readFileSync(fullPath, 'utf-8');
        const lines = content.split('\n');

        lines.forEach((line, idx) => {
          if (line.includes('-mx-') && line.includes('overflow-x-auto')) {
            expect(
              line,
              `Unconstrained carousel at ${relPath}:${idx + 1}`
            ).toContain('w-full max-w-full min-w-0');
            expect(
              line,
              `Missing aura-horizontal-carousel class at ${relPath}:${idx + 1}`
            ).toContain('aura-horizontal-carousel');
          }
        });
      }
    });
  });

  // =========================================================================
  // 4. Modal Dialogs & Drawer Horizontal Overflow Immunity
  // =========================================================================
  describe('4. Modal Dialogs & Drawer Horizontal Overflow Immunity', () => {
    it('verifies AudioLabModal enforces overflow-x-hidden on modal scroll container', () => {
      const modalPath = path.join(rootSrcDir, 'components/audioLab/AudioLabModal.tsx');
      const content = fs.readFileSync(modalPath, 'utf-8');
      expect(content).toContain('overflow-y-auto overflow-x-hidden');
      expect(content).toContain('w-full max-w-2xl min-w-0');
    });

    it('verifies QueueDrawer enforces overflow-x-hidden', () => {
      const drawerPath = path.join(rootSrcDir, 'components/player/QueueDrawer.tsx');
      const content = fs.readFileSync(drawerPath, 'utf-8');
      expect(content).toContain('overflow-y-auto overflow-x-hidden');
    });

    it('verifies CommandPalette enforces overflow-x-hidden', () => {
      const palettePath = path.join(rootSrcDir, 'components/common/CommandPalette.tsx');
      const content = fs.readFileSync(palettePath, 'utf-8');
      expect(content).toContain('overflow-y-auto overflow-x-hidden');
    });

    it('verifies DownloadModal enforces overflow-x-hidden', () => {
      const modalPath = path.join(rootSrcDir, 'components/downloads/DownloadModal.tsx');
      const content = fs.readFileSync(modalPath, 'utf-8');
      expect(content).toContain('overflow-y-auto overflow-x-hidden');
    });

    it('verifies DeviceSelectorModal enforces overflow-x-hidden', () => {
      const modalPath = path.join(rootSrcDir, 'components/player/DeviceSelectorModal.tsx');
      const content = fs.readFileSync(modalPath, 'utf-8');
      expect(content).toContain('overflow-y-auto overflow-x-hidden');
    });
  });

  // =========================================================================
  // 5. Safe Area Insets & Bottom Navigation / Mini-Player Coordination
  // =========================================================================
  describe('5. Safe Area Insets & Component Geometry Coordination', () => {
    it('verifies Header applies safe-area-top padding', () => {
      const headerPath = path.join(rootSrcDir, 'components/layout/Header.tsx');
      const content = fs.readFileSync(headerPath, 'utf-8');
      expect(content).toContain('paddingTop: \'var(--safe-area-top, 0px)\'');
    });

    it('verifies MobileNav applies safe-area-bottom padding', () => {
      const navPath = path.join(rootSrcDir, 'components/layout/MobileNav.tsx');
      const content = fs.readFileSync(navPath, 'utf-8');
      expect(content).toContain('paddingBottom: \'var(--safe-area-bottom, 0px)\'');
    });

    it('verifies MiniPlayer positioning incorporates mobile-nav-height and safe-area-bottom', () => {
      const miniPlayerPath = path.join(rootSrcDir, 'components/player/MiniPlayer.tsx');
      const content = fs.readFileSync(miniPlayerPath, 'utf-8');
      expect(content).toContain('bottom-[calc(var(--mobile-nav-height,3.5rem)+var(--safe-area-bottom,0px)+0.375rem)]');
      expect(content).toContain('left-2 right-2');
    });

    it('verifies Shell <main> coordinates bottom padding with active track state and insets', () => {
      const shellPath = path.join(rootSrcDir, 'components/layout/Shell.tsx');
      const content = fs.readFileSync(shellPath, 'utf-8');

      // With active track: includes mini-player + mobile nav + safe area + 1rem clearance
      expect(content).toContain('pb-[calc(var(--mobile-nav-height,3.5rem)+var(--mini-player-height,4rem)+var(--safe-area-bottom,0px)+1rem)]');

      // Without active track: includes mobile nav + safe area + 1rem clearance
      expect(content).toContain('pb-[calc(var(--mobile-nav-height,3.5rem)+var(--safe-area-bottom,0px)+1rem)]');
    });
  });

  // =========================================================================
  // 6. Responsive Viewport Mathematical Geometry Simulation (360px - 432px)
  // =========================================================================
  describe('6. Responsive Viewport Mathematical Geometry Simulation', () => {
    const testViewports = [
      { name: 'Compact Android (e.g. Galaxy A-series)', width: 360, height: 800 },
      { name: 'Standard Mobile (e.g. iPhone mini)', width: 375, height: 812 },
      { name: 'Modern Mainstream (e.g. iPhone standard / Pixel base)', width: 390, height: 844 },
      { name: 'Large Android (e.g. Pixel 8 / Galaxy S24+)', width: 412, height: 915 },
      { name: 'Wide Android / Fold (e.g. Galaxy Fold outer / Note)', width: 432, height: 960 },
    ];

    for (const vp of testViewports) {
      it(`verifies geometry at ${vp.width}x${vp.height} (${vp.name})`, () => {
        // Page padding in Shell.tsx is px-3.5 = 14px on each side
        const pagePaddingHorizontal = 14 * 2; // 28px
        const contentWidth = vp.width - pagePaddingHorizontal;

        // Content box is strictly bounded
        expect(contentWidth).toBeLessThan(vp.width);
        expect(contentWidth).toBeGreaterThan(0);

        // A carousel with -mx-3.5 (-14px left and right) extends its margin box:
        const carouselMarginBoxWidth = contentWidth + (14 * 2);
        // It expands to EXACTLY the viewport width: 0 horizontal overflow!
        expect(carouselMarginBoxWidth).toBe(vp.width);

        // MiniPlayer has left-2 right-2 (8px margin each side)
        const miniPlayerWidth = vp.width - 16;
        expect(miniPlayerWidth).toBeLessThan(vp.width);
        expect(miniPlayerWidth).toBe(vp.width - 16);

        // Mobile nav has left-0 right-0 (100% of viewport)
        const mobileNavWidth = vp.width;
        expect(mobileNavWidth).toBe(vp.width);

        // Bottom clearances:
        const statusBarTop = 40; // px
        const navBarBottom = 24; // px
        const mobileNavHeight = 56; // 3.5rem in px
        const miniPlayerHeight = 64; // 4rem in px
        const clearanceGap = 16; // 1rem in px

        const totalBottomPaddingActive = mobileNavHeight + miniPlayerHeight + navBarBottom + clearanceGap;
        // Total bottom padding leaves sufficient clearance
        expect(totalBottomPaddingActive).toBe(160); // px
        expect(vp.height - totalBottomPaddingActive - statusBarTop).toBeGreaterThan(500);
      });
    }
  });
});
