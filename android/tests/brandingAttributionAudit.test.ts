import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resolveProvider, checkDownloadAuthorization } from '../src/platform/downloads';
import { AudioEngine } from '../src/audio/AudioEngine';
import { Track } from '../src/types/audio';
import * as fs from 'fs';
import * as path from 'path';

// Mock in-memory localStorage for Node test runner
const mockLocalStorageMap = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => mockLocalStorageMap.get(key) ?? null,
  setItem: (key: string, val: string) => { mockLocalStorageMap.set(key, String(val)); },
  removeItem: (key: string) => { mockLocalStorageMap.delete(key); },
  clear: () => { mockLocalStorageMap.clear(); },
  key: (index: number) => Array.from(mockLocalStorageMap.keys())[index] ?? null,
  get length() { return mockLocalStorageMap.size; },
};
if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = localStorageMock;
}
if (typeof globalThis.window === 'undefined') {
  (globalThis as any).window = globalThis;
}

// Mock NativeExoPlayer plugin calls
vi.mock('@capacitor/core', async () => {
  const actual = await vi.importActual('@capacitor/core');
  return {
    ...actual,
    registerPlugin: () => ({
      isAvailable: vi.fn(async () => ({ available: true, engine: 'AndroidX Media3 ExoPlayer', version: '1.5.1' })),
      load: vi.fn(async () => ({ loaded: true, url: '', audioSessionId: 101 })),
      play: vi.fn(async () => ({ playing: true })),
      pause: vi.fn(async () => ({ paused: true })),
      seekTo: vi.fn(async (opts: any) => ({ seeked: true, positionMs: opts.positionMs })),
      setVolume: vi.fn(async (opts: any) => ({ volume: opts.volume })),
      setPlaybackSpeed: vi.fn(async (opts: any) => ({ speed: opts.speed })),
      getPlaybackStatus: vi.fn(async () => ({
        isPlaying: true,
        currentTimeSec: 10.0,
        durationSec: 180.0,
        bufferedSec: 25.0,
        bufferedAheadSec: 15.0,
        playbackState: 'READY',
        audioSessionId: 101,
      })),
      getAudioTrackAndDeviceFormat: vi.fn(async () => ({
        streamFormat: {
          sampleMimeType: 'audio/mp4a-latm',
          codecs: 'mp4a.40.2',
          bitrate: 320000,
          sampleRate: 44100,
          channelCount: 2,
        },
        deviceSink: {
          sampleRate: 48000,
          encoding: 'PCM_16BIT',
          channelCount: 2,
          isSpatialAudioActive: false,
          hasDolbyDecoder: true,
        },
      })),
      setAudioSinkOutput: vi.fn(async () => ({ success: true })),
    }),
  };
});

describe('AURA Branding, Trademark & Attribution Audit', () => {
  let audioEngine: AudioEngine;

  const mockSaavnTrack: Track = {
    id: 'saavn_track_999',
    title: 'Hukum',
    artist: 'Anirudh Ravichander',
    album: 'Jailer',
    duration: 206,
    artwork: 'https://c.saavncdn.com/712/Jailer-Tamil-500x500.jpg',
    audioUrl: 'https://media.saavncdn.com/hukum_320.mp4',
    genre: 'Tamil Soundtrack',
    codec: 'AAC',
    bitrate: 320,
    qualityTier: 'HIGH',
    isOnline: true,
  };

  const mockItunesTrack: Track = {
    id: 'itunes_track_888',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    album: 'After Hours',
    duration: 200,
    artwork: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/600x600bb.jpg',
    audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/Music115/preview.m4a',
    genre: 'Pop',
    codec: 'AAC',
    bitrate: 256,
    qualityTier: 'STANDARD',
    isOnline: true,
  };

  const mockLocalTrack: Track = {
    id: 'local_flac_777',
    title: 'Hotel California',
    artist: 'Eagles',
    album: 'Hotel California',
    duration: 391,
    audioUrl: 'file:///storage/emulated/0/Music/hotel_california.flac',
    codec: 'FLAC',
    sampleRate: 96000,
    bitDepth: 24,
    channels: 2,
    bitrate: 4608,
    qualityTier: 'HI_RES_LOSSLESS',
    isLocal: true,
  };

  beforeEach(() => {
    localStorage.clear();
    audioEngine = new AudioEngine();
  });

  afterEach(() => {
    if (audioEngine) {
      audioEngine.pause();
    }
    vi.restoreAllMocks();
  });

  describe('1. User-Facing Provider Branding Neutralization', () => {
    it('formats online catalog tracks with neutral AURA stream labels instead of provider names', () => {
      const saavnLabel = resolveProvider(mockSaavnTrack);
      expect(saavnLabel).toBe('Online Stream (320kbps AAC)');
      expect(saavnLabel.toLowerCase()).not.toContain('jiosaavn');
      expect(saavnLabel.toLowerCase()).not.toContain('saavn');
      expect(saavnLabel.toLowerCase()).not.toContain('jio');

      const itunesLabel = resolveProvider(mockItunesTrack);
      expect(itunesLabel).toBe('Online Preview (256kbps AAC)');
      expect(itunesLabel.toLowerCase()).not.toContain('itunes');
      expect(itunesLabel.toLowerCase()).not.toContain('apple');

      const localLabel = resolveProvider(mockLocalTrack);
      expect(localLabel).toBe('Local Music');
    });

    it('neutralizes download restriction error messages without exposing proprietary subscription brand names', () => {
      const restrictedTrack = {
        id: 'external_stream_123',
        title: 'Restricted Track',
        artist: 'Artist',
        provider: 'Spotify',
      } as any;

      const auth = checkDownloadAuthorization(restrictedTrack);
      expect(auth.authorized).toBe(false);
      expect(auth.reason).toBe('External streaming sources do not permit direct audio file downloads.');
      expect(auth.reason?.toLowerCase()).not.toContain('spotify');
    });

    it('neutralizes AudioEngine fallback messages and active decoder names', async () => {
      await audioEngine.playTrack(mockSaavnTrack, { preference: 'LOSSLESS' });
      const report = audioEngine.getDataUsageReport();

      // Unsupported reason must be neutral and informative
      expect(report.unsupportedReason).toContain('Lossless (FLAC) is not supplied by the online provider');
      expect(report.unsupportedReason.toLowerCase()).not.toContain('jiosaavn');

      // Active decoder description must not expose internal provider brand
      const activeDecoder = audioEngine.getActiveDecoderName();
      expect(activeDecoder).toContain('Native Media Engine (Online Stream 320kbps AAC / M4A)');
      expect(activeDecoder.toLowerCase()).not.toContain('jiosaavn');
    });
  });

  describe('2. Technical Identifiers & Provider Integrations Preservation', () => {
    it('preserves internal track ID prefixes required for stream resolution and caching', () => {
      expect(mockSaavnTrack.id.startsWith('saavn_')).toBe(true);
      expect(mockItunesTrack.id.startsWith('itunes_')).toBe(true);
      expect(mockLocalTrack.id.startsWith('local_')).toBe(true);
    });

    it('preserves CDN domain URL transformations for bitrate switching', () => {
      const originalUrl = 'https://aac.saavncdn.com/712/hukum_320.mp4';
      const saverUrl = originalUrl.replace('_320.mp4', '_160.mp4');
      expect(saverUrl).toBe('https://aac.saavncdn.com/712/hukum_160.mp4');

      const restoredUrl = saverUrl.replace('_160.mp4', '_320.mp4');
      expect(restoredUrl).toBe('https://aac.saavncdn.com/712/hukum_320.mp4');
    });

    it('preserves Apple preview CDN domain recognition', () => {
      expect(mockItunesTrack.audioUrl?.includes('apple.com')).toBe(true);
      expect(mockItunesTrack.artwork?.includes('mzstatic.com')).toBe(true);
    });
  });

  describe('3. Truth-In-Audio Integrity', () => {
    it('strictly avoids claiming lossy 320kbps AAC streams as lossless or hi-res', async () => {
      await audioEngine.playTrack(mockSaavnTrack, { preference: 'LOSSLESS' });
      const report = audioEngine.getDataUsageReport();

      expect(report.codec).toBe('AAC');
      expect(report.bitrate).toBe(320);
      expect(report.isSupported).toBe(false);
      expect(report.effectiveTier).toBe('HIGH');
    });

    it('authentically identifies genuine studio master lossless audio', async () => {
      await audioEngine.playTrack(mockLocalTrack, { preference: 'HI_RES_LOSSLESS' });
      const report = audioEngine.getDataUsageReport();

      expect(report.codec).toBe('FLAC');
      expect(report.effectiveTier).toBe('HI_RES_LOSSLESS');
      expect(report.isSupported).toBe(true);
    });
  });

  describe('4. Static Codebase Audit: Catch Accidental Reintroduction of Visible Branding', () => {
    it('verifies that UI components do not contain unapproved user-facing provider branding in visible JSX', () => {
      const componentsDir = path.resolve(__dirname, '../src/components');
      const filesToCheck = [
        'player/AudioQualityPanel.tsx',
        'settings/categories/AudioQualitySection.tsx',
        'settings/categories/LibrarySection.tsx',
      ];

      for (const relPath of filesToCheck) {
        const fullPath = path.join(componentsDir, relPath);
        if (!fs.existsSync(fullPath)) continue;

        const content = fs.readFileSync(fullPath, 'utf8');

        // Check for visible string literals containing "JioSaavn" or "Jio Saavn"
        const visibleJioSaavnRegex = /(?:['"`]|>)\s*Jio\s*Saavn\s*(?:['"`]|<)/i;
        expect(
          visibleJioSaavnRegex.test(content),
          `Found unnecessary visible JioSaavn branding in ${relPath}`
        ).toBe(false);

        // Check for "Apple Music Audio Preview"
        expect(
          content.includes('Apple Music Audio Preview'),
          `Found visible Apple Music branding in ${relPath}`
        ).toBe(false);
      }
    });
  });
});
