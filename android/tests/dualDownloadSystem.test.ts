import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DownloadManager, checkDownloadAuthorization, DownloadRecord } from '../src/platform/downloads';
import { sanitizeFilename, saveFileToPhone, verifyAudioFile } from '../src/platform/filesystem';
import { Track } from '../src/types/audio';
import { useDownloadStore } from '../src/stores/useDownloadStore';
import * as idbKeyval from 'idb-keyval';

const mockStorage = new Map<string, any>();

vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => mockStorage.get(key)),
  set: vi.fn(async (key: string, val: any) => {
    mockStorage.set(key, val);
  }),
  del: vi.fn(async (key: string) => {
    mockStorage.delete(key);
  }),
  keys: vi.fn(async () => Array.from(mockStorage.keys())),
}));

describe('AURA Dual Download System', () => {
  const sampleTrack: Track = {
    id: 'saavn_badass_123',
    title: 'Badass',
    artist: 'Anirudh Ravichander',
    album: 'Leo (Original Motion Picture Soundtrack)',
    duration: 229,
    artwork: 'https://c.saavncdn.com/492/Badass-Tamil-500x500.jpg',
    audioUrl: 'https://media.saavncdn.com/badass_320.mp4',
    genre: 'Tamil Soundtrack',
    codec: 'AAC',
    bitrate: 320,
    qualityTier: 'HIGH',
    isOnline: true,
  };

  beforeEach(() => {
    mockStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Dual Destination Selection & Safe Naming', () => {
    it('sanitizes filename safely preventing path traversal and illegal OS characters', () => {
      const dangerousName = 'Anirudh / Ravichander: Badass? *<Special>|Edition';
      const sanitized = sanitizeFilename(dangerousName);

      expect(sanitized).not.toContain('/');
      expect(sanitized).not.toContain(':');
      expect(sanitized).not.toContain('?');
      expect(sanitized).not.toContain('*');
      expect(sanitized).not.toContain('<');
      expect(sanitized).not.toContain('>');
      expect(sanitized).not.toContain('|');
      expect(sanitized.length).toBeGreaterThan(0);
    });

    it('generates correct formatted filename for Phone Downloads', () => {
      const defaultFilename = `${sampleTrack.artist} - ${sampleTrack.title}`;
      const ext = 'm4a';
      const safe = `${sanitizeFilename(defaultFilename)}.${ext}`;

      expect(safe).toBe('Anirudh Ravichander - Badass.m4a');
    });
  });

  describe('2. Provider Licensing & DRM Verification', () => {
    it('authorizes genuine online tracks for offline download', () => {
      const auth = checkDownloadAuthorization(sampleTrack);
      expect(auth.authorized).toBe(true);
    });

    it('rejects DRM-protected or streaming-only tracks with explicit reason', () => {
      const drmTrack: Track = {
        ...sampleTrack,
        id: 'drm_track_999',
        isDrmProtected: true,
      } as any;

      const auth = checkDownloadAuthorization(drmTrack);
      expect(auth.authorized).toBe(false);
      expect(auth.reason).toContain('DRM-protected');
    });

    it('rejects proprietary streaming sources that do not allow audio download', () => {
      const spotifyTrack: Track = {
        ...sampleTrack,
        id: 'spotify_track_888',
        provider: 'Spotify',
        audioUrl: '',
      } as any;

      const auth = checkDownloadAuthorization(spotifyTrack);
      expect(auth.authorized).toBe(false);
      expect(auth.reason).toContain('streaming sources do not permit direct audio file downloads');
    });
  });

  describe('3. Option A: Download in AURA — Offline Listening', () => {
    it('stores track metadata, artwork, source info, quality and status in local database', async () => {
      // Mock audio binary fetch
      // MP3 frame sync header: 0xFF, 0xFB, 0x90, 0x64 followed by dummy bytes
      const validAudioBytes = new Uint8Array(12000);
      validAudioBytes[0] = 0xff;
      validAudioBytes[1] = 0xfb;
      validAudioBytes[2] = 0x90;
      validAudioBytes[3] = 0x64;

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        headers: new Headers({
          'content-type': 'audio/mp4',
          'content-length': '12000',
        }),
        body: {
          getReader: () => {
            let done = false;
            return {
              read: async () => {
                if (done) return { done: true, value: undefined };
                done = true;
                return { done: false, value: validAudioBytes };
              },
            };
          },
        },
      } as any);

      const record = await DownloadManager.downloadToAura(sampleTrack);

      expect(record.status).toBe('complete');
      expect(record.destination).toBe('aura');
      expect(record.trackId).toBe(sampleTrack.id);
      expect(record.trackTitle).toBe('Badass');
      expect(record.trackArtist).toBe('Anirudh Ravichander');
      expect(record.localPath).toBeTruthy();
      expect(record.fileSizeBytes).toBe(12000);

      // Verify persisted in IndexedDB
      const savedInDb = await idbKeyval.get<DownloadRecord>(`aura_download_${sampleTrack.id}_aura`);
      expect(savedInDb).not.toBeNull();
      expect(savedInDb?.status).toBe('complete');
    });

    it('prevents duplicate downloads of the same track and reuses existing record', async () => {
      // Seed existing complete record
      const existingRecord: DownloadRecord = {
        id: `${sampleTrack.id}_aura`,
        trackId: sampleTrack.id,
        trackTitle: sampleTrack.title,
        trackArtist: sampleTrack.artist,
        artwork: sampleTrack.artwork,
        duration: sampleTrack.duration,
        qualityTier: 'HIGH',
        destination: 'aura',
        status: 'complete',
        progress: 1,
        localPath: 'idb:' + sampleTrack.id,
        fileSizeBytes: 15000,
        downloadedAt: Date.now(),
        provider: 'JioSaavn 320kbps',
      };
      await idbKeyval.set(`aura_download_${sampleTrack.id}_aura`, existingRecord);

      // Subsequent call should reuse existing completed record without re-fetching
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const record = await DownloadManager.downloadToAura(sampleTrack);

      expect(record.status).toBe('complete');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('resolves local playback URL for offline playback in airplane mode', async () => {
      const existingRecord: DownloadRecord = {
        id: `${sampleTrack.id}_aura`,
        trackId: sampleTrack.id,
        trackTitle: sampleTrack.title,
        trackArtist: sampleTrack.artist,
        artwork: sampleTrack.artwork,
        duration: sampleTrack.duration,
        qualityTier: 'HIGH',
        destination: 'aura',
        status: 'complete',
        progress: 1,
        localPath: 'file:///data/user/0/com.aura.app/files/downloads/saavn_badass_123.m4a',
        fileSizeBytes: 15000,
        downloadedAt: Date.now(),
        provider: 'JioSaavn 320kbps',
      };
      await idbKeyval.set(`aura_download_${sampleTrack.id}_aura`, existingRecord);

      const localUrl = await DownloadManager.getLocalPlaybackUrl(sampleTrack.id);
      expect(localUrl).toBe('file:///data/user/0/com.aura.app/files/downloads/saavn_badass_123.m4a');
    });
  });

  describe('4. Storage Management & Per-Track Deletion', () => {
    it('calculates total offline storage telemetry accurately', async () => {
      const rec1: DownloadRecord = {
        id: 'track1_aura',
        trackId: 'track1',
        trackTitle: 'Song 1',
        trackArtist: 'Artist 1',
        artwork: '',
        duration: 200,
        qualityTier: 'HIGH',
        destination: 'aura',
        status: 'complete',
        progress: 1,
        localPath: 'idb:track1',
        fileSizeBytes: 10 * 1024 * 1024, // 10 MB
        downloadedAt: Date.now(),
        provider: 'Catalog',
      };
      const rec2: DownloadRecord = {
        id: 'track2_aura',
        trackId: 'track2',
        trackTitle: 'Song 2',
        trackArtist: 'Artist 2',
        artwork: '',
        duration: 180,
        qualityTier: 'HIGH',
        destination: 'aura',
        status: 'complete',
        progress: 1,
        localPath: 'idb:track2',
        fileSizeBytes: 15 * 1024 * 1024, // 15 MB
        downloadedAt: Date.now(),
        provider: 'Catalog',
      };

      await idbKeyval.set('aura_download_track1_aura', rec1);
      await idbKeyval.set('aura_download_track2_aura', rec2);

      const usage = await DownloadManager.getStorageUsage();
      expect(usage.trackCount).toBe(2);
      expect(usage.bytesUsed).toBe(25 * 1024 * 1024);
      expect(usage.formattedSize).toBe('25.0 MB');
    });

    it('deletes an individual download and updates storage telemetry', async () => {
      const rec: DownloadRecord = {
        id: 'track1_aura',
        trackId: 'track1',
        trackTitle: 'Song 1',
        trackArtist: 'Artist 1',
        artwork: '',
        duration: 200,
        qualityTier: 'HIGH',
        destination: 'aura',
        status: 'complete',
        progress: 1,
        localPath: 'idb:track1',
        fileSizeBytes: 10 * 1024 * 1024,
        downloadedAt: Date.now(),
        provider: 'Catalog',
      };
      await idbKeyval.set('aura_download_track1_aura', rec);

      await DownloadManager.deleteDownload('track1', 'aura');
      const loaded = await idbKeyval.get('aura_download_track1_aura');
      expect(loaded).toBeUndefined();

      const usageAfter = await DownloadManager.getStorageUsage();
      expect(usageAfter.trackCount).toBe(0);
      expect(usageAfter.bytesUsed).toBe(0);
    });

    it('clears all offline downloads on user request', async () => {
      const rec1: DownloadRecord = {
        id: 'track1_aura',
        trackId: 'track1',
        trackTitle: 'Song 1',
        trackArtist: 'Artist 1',
        artwork: '',
        duration: 200,
        qualityTier: 'HIGH',
        destination: 'aura',
        status: 'complete',
        progress: 1,
        localPath: 'idb:track1',
        fileSizeBytes: 5000000,
        downloadedAt: Date.now(),
        provider: 'Catalog',
      };
      await idbKeyval.set('aura_download_track1_aura', rec1);

      const cleared = await DownloadManager.clearAllDownloads('aura');
      expect(cleared.count).toBe(1);
      expect(cleared.bytesFreed).toBe(5000000);

      const all = await DownloadManager.getOfflineAuraTracks();
      expect(all.length).toBe(0);
    });
  });

  describe('5. Magic Byte Audio Verification & Error Payload Rejection', () => {
    it('rejects HTML or JSON server error payloads from being saved as valid audio', async () => {
      const htmlError = new TextEncoder().encode('<!DOCTYPE html><html><body>Error 404</body></html>');

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'content-type': 'text/html' }),
        body: {
          getReader: () => {
            let done = false;
            return {
              read: async () => {
                if (done) return { done: true, value: undefined };
                done = true;
                return { done: false, value: htmlError };
              },
            };
          },
        },
      } as any);

      await expect(DownloadManager.downloadToAura(sampleTrack)).rejects.toThrow(
        /non-audio response/i
      );
    });

    it('rejects truncated payloads under 10KB to prevent corrupt audio files', async () => {
      const tinyBytes = new Uint8Array(500); // 500 bytes (too small to be audio)

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'content-type': 'audio/mpeg' }),
        body: {
          getReader: () => {
            let done = false;
            return {
              read: async () => {
                if (done) return { done: true, value: undefined };
                done = true;
                return { done: false, value: tinyBytes };
              },
            };
          },
        },
      } as any);

      await expect(DownloadManager.downloadToAura(sampleTrack)).rejects.toThrow(
        /too small to be playable audio/i
      );
    });
  });

  describe('6. useDownloadStore Integration', () => {
    it('tracks isDownloadedToAura and isDownloadedToPhone states accurately', async () => {
      const store = useDownloadStore.getState();

      const auraRec: DownloadRecord = {
        id: 'track_123_aura',
        trackId: 'track_123',
        trackTitle: 'Test Song',
        trackArtist: 'Test Artist',
        artwork: '',
        duration: 180,
        qualityTier: 'HIGH',
        destination: 'aura',
        status: 'complete',
        progress: 1,
        localPath: 'idb:track_123',
        fileSizeBytes: 8000000,
        downloadedAt: Date.now(),
        provider: 'Catalog',
      };
      const phoneRec: DownloadRecord = {
        id: 'track_456_phone',
        trackId: 'track_456',
        trackTitle: 'Phone Song',
        trackArtist: 'Phone Artist',
        artwork: '',
        duration: 210,
        qualityTier: 'HIGH',
        destination: 'phone',
        status: 'complete',
        progress: 1,
        localPath: '/storage/emulated/0/Download/AURA/Phone Song.mp3',
        fileSizeBytes: 9000000,
        downloadedAt: Date.now(),
        provider: 'Catalog',
      };

      useDownloadStore.setState({ downloads: [auraRec, phoneRec] });

      expect(useDownloadStore.getState().isDownloadedToAura('track_123')).toBe(true);
      expect(useDownloadStore.getState().isDownloadedToPhone('track_123')).toBe(false);

      expect(useDownloadStore.getState().isDownloadedToPhone('track_456')).toBe(true);
      expect(useDownloadStore.getState().isDownloadedToAura('track_456')).toBe(false);
    });
  });
});
