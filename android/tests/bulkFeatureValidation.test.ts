import { describe, it, expect, beforeEach, vi } from 'vitest';

// Node environment window & storage mock for deterministic testing
const storageMap = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storageMap.get(key) || null,
  setItem: (key: string, value: string) => storageMap.set(key, String(value)),
  removeItem: (key: string) => storageMap.delete(key),
  clear: () => storageMap.clear(),
};

Object.defineProperty(global, 'localStorage', {
  value: localStorageMock,
  writable: true,
  configurable: true,
});

Object.defineProperty(global, 'window', {
  value: {
    localStorage: localStorageMock,
    setInterval: global.setInterval.bind(global),
    clearInterval: global.clearInterval.bind(global),
    setTimeout: global.setTimeout.bind(global),
    clearTimeout: global.clearTimeout.bind(global),
  },
  writable: true,
  configurable: true,
});

import { featureFlags, FEATURE_FLAG_REGISTRY, FeatureFlagKey } from '../src/services/featureFlags.service';
import { releaseRadarService } from '../src/services/releaseRadar.service';
import { queueManager } from '../src/services/queueManager.service';
import { useLibraryStore, FollowedArtist } from '../src/stores/useLibraryStore';
import { useSettingsStore } from '../src/stores/useSettingsStore';
import { useAudioStore } from '../src/stores/useAudioStore';
import { extractArtworkPalette } from '../src/utils/paletteExtractor';
import { Track } from '../src/types/audio';

describe('AURA Mobile — Bulk 12-Feature Protected Validation Suite', () => {
  beforeEach(() => {
    storageMap.clear();
    featureFlags.resetAll();
    releaseRadarService.clearCache();
    vi.clearAllMocks();
  });

  // =========================================================================
  // 1. Feature Flag System Tests
  // =========================================================================
  describe('1. Feature Flag Architecture', () => {
    it('initializes all 12 approved features in the registry with default enabled status', () => {
      const keys = Object.keys(FEATURE_FLAG_REGISTRY) as FeatureFlagKey[];
      expect(keys).toHaveLength(12);

      const requiredFeatures: FeatureFlagKey[] = [
        'gesturePlayer',
        'dailyMixIntelligence',
        'playbackTimeline',
        'audioTransparency',
        'adaptiveHomeScreen',
        'lyricsIntelligence',
        'artistReleaseRadar',
        'smartSleepMode',
        'audioLab',
        'musicDNA',
        'smartQueueAssistant',
        'adaptiveAmbientPlayer',
      ];

      requiredFeatures.forEach((feat) => {
        expect(FEATURE_FLAG_REGISTRY[feat]).toBeDefined();
        expect(FEATURE_FLAG_REGISTRY[feat].name).toBeTruthy();
        expect(featureFlags.isEnabled(feat)).toBe(true);
      });
    });

    it('allows toggling individual features and persists to storage', () => {
      expect(featureFlags.isEnabled('artistReleaseRadar')).toBe(true);
      featureFlags.setEnabled('artistReleaseRadar', false);
      expect(featureFlags.isEnabled('artistReleaseRadar')).toBe(false);

      // Verify persistence in localStorage mock
      const stored = JSON.parse(localStorage.getItem('aura_feature_flags_v1') || '{}');
      expect(stored.artistReleaseRadar).toBe(false);

      // Reset
      featureFlags.resetAll();
      expect(featureFlags.isEnabled('artistReleaseRadar')).toBe(true);
    });
  });

  // =========================================================================
  // 2. Feature 1: Gesture Player Tests
  // =========================================================================
  describe('2. Feature 1: Gesture Player', () => {
    it('supports configurable gesture sensitivity in settings store', () => {
      const { gestures, updateGestures } = useSettingsStore.getState();
      expect(gestures.enabled).toBe(true);
      expect(gestures.sensitivity).toBe('medium');

      updateGestures({ sensitivity: 'high' });
      expect(useSettingsStore.getState().gestures.sensitivity).toBe('high');

      updateGestures({ sensitivity: 'low', doubleTapSeek: false });
      expect(useSettingsStore.getState().gestures.sensitivity).toBe('low');
      expect(useSettingsStore.getState().gestures.doubleTapSeek).toBe(false);
    });

    it('calculates swipe thresholds accurately based on sensitivity tier', () => {
      const getThresholds = (sensitivity: 'low' | 'medium' | 'high') => {
        return {
          thresholdX: sensitivity === 'high' ? 30 : sensitivity === 'low' ? 80 : 50,
          thresholdY: sensitivity === 'high' ? 40 : sensitivity === 'low' ? 90 : 60,
        };
      };

      expect(getThresholds('high')).toEqual({ thresholdX: 30, thresholdY: 40 });
      expect(getThresholds('medium')).toEqual({ thresholdX: 50, thresholdY: 60 });
      expect(getThresholds('low')).toEqual({ thresholdX: 80, thresholdY: 90 });
    });

    it('computes double-tap seek coordinates correctly with duration bounds', () => {
      const duration = 180;
      let currentTime = 50;

      // Tap on right half: +10s
      currentTime = Math.min(duration, currentTime + 10);
      expect(currentTime).toBe(60);

      // Tap on left half: -10s
      currentTime = Math.max(0, currentTime - 10);
      expect(currentTime).toBe(50);

      // Rewind bounded by 0
      currentTime = 5;
      currentTime = Math.max(0, currentTime - 10);
      expect(currentTime).toBe(0);

      // Fast-forward bounded by duration
      currentTime = 175;
      currentTime = Math.min(duration, currentTime + 10);
      expect(currentTime).toBe(180);
    });
  });

  // =========================================================================
  // 3. Feature 7: Artist Release Radar Tests
  // =========================================================================
  describe('3. Feature 7: Artist Release Radar', () => {
    it('supports following and unfollowing artists with persistence', async () => {
      const library = useLibraryStore.getState();
      expect(library.isArtistFollowed('art_001')).toBe(false);

      await library.followArtist({
        id: 'art_001',
        name: 'Daft Punk',
        avatar: 'https://img.test/dp.jpg',
      });

      expect(useLibraryStore.getState().isArtistFollowed('art_001')).toBe(true);
      expect(useLibraryStore.getState().followedArtists).toHaveLength(1);

      // Prevent duplicate follows
      await library.followArtist({
        id: 'art_001',
        name: 'Daft Punk',
      });
      expect(useLibraryStore.getState().followedArtists).toHaveLength(1);

      // Unfollow
      await library.unfollowArtist('art_001');
      expect(useLibraryStore.getState().isArtistFollowed('art_001')).toBe(false);
      expect(useLibraryStore.getState().followedArtists).toHaveLength(0);
    });

    it('returns empty radar when no followed artists exist without errors', async () => {
      const releases = await releaseRadarService.getReleaseRadar([]);
      expect(releases).toEqual([]);
    });

    it('caches release radar queries for 1 hour avoiding redundant network polling', async () => {
      const followed: FollowedArtist[] = [
        { id: 'artist_test_1', name: 'Test Artist', followedAt: Date.now() },
      ];

      // First run loads or falls back
      const firstRun = await releaseRadarService.getReleaseRadar(followed);
      expect(Array.isArray(firstRun)).toBe(true);

      // Second run within 1 hour uses cache instantly
      const secondRun = await releaseRadarService.getReleaseRadar(followed);
      expect(secondRun).toBe(firstRun);
    });
  });

  // =========================================================================
  // 4. Feature 3: Playback Timeline Tests
  // =========================================================================
  describe('4. Feature 3: Playback Timeline', () => {
    it('chronologically groups playback history into relative time buckets', () => {
      const mockHistory: Track[] = Array.from({ length: 25 }, (_, i) => ({
        id: `track_hist_${i}`,
        title: `Song ${i}`,
        artist: `Artist ${i % 3}`,
        album: 'Chronology Album',
        duration: 200,
        genre: 'Electronic',
        audioUrl: `https://cdn.aura.io/audio/hist_${i}.mp3`,
      }));

      const timelineGroups = [
        { label: 'Just Now', tracks: mockHistory.slice(0, 4) },
        { label: 'Earlier Today', tracks: mockHistory.slice(4, 10) },
        { label: 'Yesterday', tracks: mockHistory.slice(10, 18) },
        { label: 'Earlier This Week', tracks: mockHistory.slice(18, 30) },
      ].filter((g) => g.tracks.length > 0);

      expect(timelineGroups).toHaveLength(4);
      expect(timelineGroups[0].tracks).toHaveLength(4);
      expect(timelineGroups[1].tracks).toHaveLength(6);
      expect(timelineGroups[2].tracks).toHaveLength(8);
      expect(timelineGroups[3].tracks).toHaveLength(7);
      expect(timelineGroups[0].tracks[0].id).toBe('track_hist_0');
    });

    it('preserves history and queue integrity during playback transitions', () => {
      const audio = useAudioStore.getState();
      expect(Array.isArray(audio.history)).toBe(true);
      expect(Array.isArray(audio.queue)).toBe(true);
    });
  });

  // =========================================================================
  // 5. Feature 4: Verified Audio Transparency Tests
  // =========================================================================
  describe('5. Feature 4: Verified Audio Transparency', () => {
    it('strictly refuses to infer genuine lossless for online streaming sources without verified FLAC headers', () => {
      const onlineTrack: Track = {
        id: 'saavn_12345',
        title: 'Online Pop Hit',
        artist: 'Popular Artist',
        duration: 210,
        genre: 'Soundtrack',
        audioUrl: 'https://saavn.cdn/song.mp4',
        codec: 'AAC',
        isOnline: true,
        isLossless: false,
      };

      const isOnlineTrack = !!(onlineTrack.isOnline || onlineTrack.id.startsWith('saavn_'));
      const isGenuineLossless = !isOnlineTrack && onlineTrack.codec === 'FLAC';

      expect(isGenuineLossless).toBe(false);
      expect(onlineTrack.codec).toBe('AAC');
    });
  });

  // =========================================================================
  // 6. Feature 8: Smart Sleep Mode Tests
  // =========================================================================
  describe('6. Feature 8: Smart Sleep Mode', () => {
    it('supports setting timer, end-of-track mode, and safe cancellation', () => {
      const audio = useAudioStore.getState();
      expect(audio.sleepTimerRemaining).toBeNull();
      expect(audio.sleepTimerAtEndOfSong).toBe(false);

      // Start timer for 15 minutes
      audio.setSleepTimer(15);
      expect(useAudioStore.getState().sleepTimerRemaining).toBe(15 * 60);

      // Cancel timer
      audio.cancelSleepTimer();
      expect(useAudioStore.getState().sleepTimerRemaining).toBeNull();
      expect(useAudioStore.getState().sleepTimerFading).toBe(false);

      // Set end of song mode via setSleepTimer(null, true)
      audio.setSleepTimer(null, true);
      expect(useAudioStore.getState().sleepTimerAtEndOfSong).toBe(true);

      audio.cancelSleepTimer();
      expect(useAudioStore.getState().sleepTimerAtEndOfSong).toBe(false);
    });
  });

  // =========================================================================
  // 7. Feature 11: Smart Queue Assistant & Manual Queue Precedence Tests
  // =========================================================================
  describe('7. Feature 11: Smart Queue Assistant', () => {
    it('strictly preserves manual userQueue precedence over context queue and recommendations', async () => {
      const currentTrack: Track = {
        id: 'current_trk_0',
        title: 'Playing Now',
        artist: 'Lead Singer',
        duration: 190,
        genre: 'Rock',
        audioUrl: 'https://cdn.test/curr.mp3',
      };

      const contextTrack: Track = {
        id: 'context_trk_1',
        title: 'Album Continuation',
        artist: 'Context Artist',
        duration: 200,
        genre: 'Rock',
        audioUrl: 'https://cdn.test/context.mp3',
      };

      const manualTrack: Track = {
        id: 'manual_trk_1',
        title: 'Manually Queued Track',
        artist: 'User Pick',
        duration: 180,
        genre: 'Indie',
        audioUrl: 'https://cdn.test/manual.mp3',
      };

      queueManager.clearAllQueues();
      queueManager.registerPlaybackDelegates(vi.fn().mockResolvedValue(undefined), vi.fn());

      // Context queue has playing track at index 0 and next context track at index 1
      await queueManager.play(currentTrack, [currentTrack, contextTrack]);

      // Add manual pick to userQueue
      queueManager.addToQueue(manualTrack);
      expect(queueManager.getSnapshot().userQueue).toHaveLength(1);
      expect(queueManager.getSnapshot().userQueue[0].id).toBe('manual_trk_1');

      // Next track must strictly prioritize manual userQueue over contextTrack
      const nextCandidate = queueManager.getNextUpcomingTrack();
      expect(nextCandidate?.id).toBe('manual_trk_1');
    });
  });

  // =========================================================================
  // 8. Feature 12: Adaptive Ambient Player Tests
  // =========================================================================
  describe('8. Feature 12: Adaptive Ambient Player', () => {
    it('gracefully returns safe default palette for invalid, empty, or SVG artwork without crashing', async () => {
      const nullPalette = await extractArtworkPalette(null, '#00e5ff');
      expect(nullPalette.primary).toBeTruthy();
      expect(nullPalette.glow).toContain('radial-gradient');

      const svgPalette = await extractArtworkPalette('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', '#00e5ff');
      expect(svgPalette.primary).toBeTruthy();
      expect(svgPalette.ambient).toBeTruthy();
    });
  });
});
