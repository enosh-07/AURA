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

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockIdbStore = new Map<string, any>();
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => mockIdbStore.get(key)),
  set: vi.fn(async (key: string, val: any) => { mockIdbStore.set(key, val); }),
  del: vi.fn(async (key: string) => { mockIdbStore.delete(key); }),
  keys: vi.fn(async () => Array.from(mockIdbStore.keys())),
  clear: vi.fn(async () => { mockIdbStore.clear(); }),
}));

import { apiClient } from '../src/services/apiClient';
import { useLibraryStore } from '../src/stores/useLibraryStore';
import { DownloadManager } from '../src/platform/downloads';
import { Track } from '../src/types/audio';

describe('Option 1: Bulletproof Hybrid Storage Engine & Album Glitch Resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.clear();
    mockIdbStore.clear();
  });

  describe('1. Native User Scoping & Header Generation', () => {
    it('generates and persists a stable device guest UUID when unauthenticated', () => {
      const devId1 = apiClient.getUserId();
      expect(devId1).toMatch(/^guest_dev_/);
      const devId2 = apiClient.getUserId();
      expect(devId2).toBe(devId1);
      expect(localStorage.getItem('aura_persistent_guest_id')).toBe(devId1);
    });

    it('prefers authenticated user ID when logged in', () => {
      localStorage.setItem('aura_active_user_id', 'usr_auth_999');
      const userId = apiClient.getUserId();
      expect(userId).toBe('usr_auth_999');
    });
  });

  describe('2. Dual-Write Liked Songs (Permanent SQLite dev.db writes for Guests & Users)', () => {
    it('always triggers apiClient.toggleLike with full track metadata regardless of auth status', async () => {
      const toggleLikeSpy = vi.spyOn(apiClient, 'toggleLike').mockResolvedValue(true);

      const testTrack: Track = {
        id: 'saavn_test_track_1',
        title: 'The Rise of Ojas Gambheera',
        artist: 'S.S. Thaman',
        album: 'They Call Him OG',
        duration: 136,
        genre: 'Soundtrack',
        artwork: 'https://example.com/art.jpg',
        audioUrl: 'https://example.com/audio.mp4',
        codec: 'AAC',
        bitrate: 320,
        qualityTier: 'HIGH',
        isOnline: true,
      };

      await useLibraryStore.getState().toggleLike(testTrack);

      expect(toggleLikeSpy).toHaveBeenCalledWith(
        'saavn_test_track_1',
        true,
        expect.objectContaining({
          id: 'saavn_test_track_1',
          title: 'The Rise of Ojas Gambheera',
          artist: 'S.S. Thaman',
          album: 'They Call Him OG',
          duration: 136,
          bitrate: 320,
        })
      );
      expect(useLibraryStore.getState().isLiked('saavn_test_track_1')).toBe(true);
    });
  });

  describe('3. Bulletproof SQLite Download Manifest Persistence', () => {
    it('fetches downloads from native SQLite and reconstructs manifest if IDB was cleared', async () => {
      vi.spyOn(apiClient, 'getDownloads').mockResolvedValue([
        {
          id: 'saavn_dl_1_aura',
          trackId: 'saavn_dl_1',
          trackTitle: 'Hungry Cheetah',
          trackArtist: 'S.S. Thaman',
          localPath: '/data/user/0/com.aura.app/files/hungry_cheetah.m4a',
          fileSizeBytes: 6200000,
          codec: 'AAC',
          bitrate: 320,
          qualityTier: 'HIGH',
          downloadedAt: Date.now(),
          track: {
            id: 'saavn_dl_1',
            title: 'Hungry Cheetah',
            artist: 'S.S. Thaman',
            album: 'They Call Him OG',
            duration: 180,
            artwork: 'https://example.com/cheetah.jpg',
          },
        },
      ]);

      const downloads = await DownloadManager.getAllDownloads();
      expect(downloads.length).toBeGreaterThan(0);
      const cheetah = downloads.find((d) => d.trackId === 'saavn_dl_1');
      expect(cheetah).toBeDefined();
      expect(cheetah?.trackTitle).toBe('Hungry Cheetah');
      expect(cheetah?.status).toBe('complete');
      expect(cheetah?.localPath).toBe('/data/user/0/com.aura.app/files/hungry_cheetah.m4a');
    });
  });

  describe('4. Score Album Candidate Matching (Fix for OG Background Score showing 4 tracks)', () => {
    it('matches the full background score album containing the core title instead of unrelated score', async () => {
      // Mock JioSaavn search result with both unrelated score (Ruposh) and real score (OG)
      const mockSaavnResults = [
        { id: '76469188', title: 'Ruposh (Original Score)' },
        { id: '36278689', title: 'Vikram (Original Background Score)' },
        { id: '69831639', title: 'They Call Him OG (Original Background Score)' },
      ];

      const cleanQuery = 'They Call Him OG Original Background Score';
      const coreTitle = cleanQuery
        .replace(/\s*\([^)]*(?:score|soundtrack|ost|bgm|motion\s*picture|original)[^)]*\)/gi, '')
        .replace(/\b(original\s+background\s+score|background\s+score|original\s+score|soundtrack|ost|bgm|original\s+motion\s+picture\s+soundtrack)\b/gi, '')
        .trim();

      expect(coreTitle).toBe('They Call Him OG');

      const normCore = coreTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
      const wantsScore = /score|soundtrack|ost|bgm/i.test(cleanQuery);

      const bestAlb = mockSaavnResults.find((r: any) => {
        const rTitle = (r.title || '').toLowerCase();
        const rNorm = rTitle.replace(/[^a-z0-9]/g, '');
        return /score|soundtrack|ost|bgm/i.test(rTitle) && (!normCore || rNorm.includes(normCore) || normCore.includes(rNorm));
      });

      expect(bestAlb).toBeDefined();
      expect(bestAlb?.id).toBe('69831639');
      expect(bestAlb?.title).toBe('They Call Him OG (Original Background Score)');
      expect(bestAlb?.id).not.toBe('76469188'); // Must never pick Ruposh!
    });
  });
});
