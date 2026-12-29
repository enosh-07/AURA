import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  checkDownloadNetworkAllowed,
  loadDownloadPreferences,
  saveDownloadPreferences,
} from '../src/platform/downloads';
import { computeVisibleWindowCount } from '../src/hooks/useIncrementalList';
import { computeLyricLineProgress } from '../src/utils/lyricsProgress';

describe('Streaming Parity Gap Implementations', () => {
  const originalNavigator = globalThis.navigator;
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
      },
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
    });
  });

  describe('1. Offline Download Preferences & Wi-Fi Only Guard', () => {
    it('loads default preferences and persists updates cleanly', () => {
      const defaults = loadDownloadPreferences();
      expect(defaults).toEqual({ wifiOnly: false, maxCacheMb: 0 });

      saveDownloadPreferences({ wifiOnly: true, maxCacheMb: 1024 });
      expect(loadDownloadPreferences()).toEqual({ wifiOnly: true, maxCacheMb: 1024 });
    });

    it('blocks cellular downloads when Wi-Fi Only mode is enabled', () => {
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true, connection: { type: 'cellular' } },
        configurable: true,
      });

      expect(checkDownloadNetworkAllowed(false)).toEqual({ allowed: true });
      const blocked = checkDownloadNetworkAllowed(true);
      expect(blocked.allowed).toBe(false);
      expect(blocked.reason).toContain('Wi-Fi Only');
    });

    it('permits Wi-Fi and ethernet downloads when Wi-Fi Only mode is enabled', () => {
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true, connection: { type: 'wifi' } },
        configurable: true,
      });
      expect(checkDownloadNetworkAllowed(true)).toEqual({ allowed: true });
    });
  });

  describe('2. Incremental Large-List Windowing', () => {
    it('caps visible item counts cleanly for empty and massive libraries', () => {
      expect(computeVisibleWindowCount(0, 40)).toBe(0);
      expect(computeVisibleWindowCount(12, 40)).toBe(12);
      expect(computeVisibleWindowCount(1500, 40)).toBe(40);
      expect(computeVisibleWindowCount(1500, 120)).toBe(120);
      expect(computeVisibleWindowCount(1500, 0)).toBe(1);
    });
  });

  describe('3. Progressive Phrase-Sweep Lyrics Interpolation', () => {
    it('computes normalized 0..1 progress between timestamps and caps long instrumental gaps', () => {
      expect(computeLyricLineProgress(9.5, 10, 14)).toBe(0);
      expect(computeLyricLineProgress(12, 10, 14)).toBeCloseTo(0.5, 5);
      expect(computeLyricLineProgress(14, 10, 14)).toBe(1);
      // Long 20s break caps sweep span at 7.5s
      expect(computeLyricLineProgress(13.75, 10, 30)).toBeCloseTo(0.5, 5);
      expect(computeLyricLineProgress(17.5, 10, 30)).toBe(1);
      // Last line fallback span (4.2s)
      expect(computeLyricLineProgress(12.1, 10, undefined)).toBeCloseTo(0.5, 5);
    });
  });

  describe('4. Native Android & UI Wiring Contracts', () => {
    it('wires MBC loudness normalization and Sound Check hooks into DynamicsProcessing', () => {
      const fxJava = fs.readFileSync(
        path.resolve(__dirname, '../android/app/src/main/java/com/aura/app/AuraAudioEffectsManager.java'),
        'utf-8'
      );
      expect(fxJava).toContain('DynamicsProcessing.MbcBand');
      expect(fxJava).toContain('setLoudnessNormalization(boolean enabled)');
      expect(fxJava).toContain('loudnessNormalizationEnabled');

      const pluginJava = fs.readFileSync(
        path.resolve(__dirname, '../android/app/src/main/java/com/aura/app/AuraExoPlayerPlugin.java'),
        'utf-8'
      );
      expect(pluginJava).toContain('public void setLoudnessNormalization(PluginCall call)');
    });

    it('exposes MediaLibraryService browse tree and voice search for Android Auto', () => {
      const serviceJava = fs.readFileSync(
        path.resolve(__dirname, '../android/app/src/main/java/com/aura/app/AuraPlaybackService.java'),
        'utf-8'
      );
      expect(serviceJava).toContain('extends MediaLibraryService');
      expect(serviceJava).toContain('onGetLibraryRoot');
      expect(serviceJava).toContain('onGetChildren');
      expect(serviceJava).toContain('onSearch');
      expect(serviceJava).toContain('onGetSearchResult');
      expect(serviceJava).toContain('onSetMediaItems');

      const manifestXml = fs.readFileSync(
        path.resolve(__dirname, '../android/app/src/main/AndroidManifest.xml'),
        'utf-8'
      );
      expect(manifestXml).toContain('androidx.media3.session.MediaLibraryService');
      expect(manifestXml).toContain('com.google.android.gms.car.application');

      const autoDescPath = path.resolve(
        __dirname,
        '../android/app/src/main/res/xml/automotive_app_desc.xml'
      );
      expect(fs.existsSync(autoDescPath)).toBe(true);
    });

    it('wires Liked Songs batch download, cancel, filter, and incremental windowing', () => {
      const libView = fs.readFileSync(
        path.resolve(__dirname, '../src/components/views/LibraryView.tsx'),
        'utf-8'
      );
      expect(libView).toContain('useIncrementalList');
      expect(libView).toContain('downloadBatch(likedTracks');
      expect(libView).toContain('cancelBatchDownload');
      expect(libView).toContain('Filter liked songs');

      const dlView = fs.readFileSync(
        path.resolve(__dirname, '../src/components/views/DownloadsView.tsx'),
        'utf-8'
      );
      expect(dlView).toContain('Wi-Fi Only Offline Sync');
      expect(dlView).toContain('Storage Cap:');
      expect(dlView).toContain('cancelBatchDownload');
    });
  });
});
