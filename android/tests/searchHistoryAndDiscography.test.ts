import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as idbKeyval from 'idb-keyval';

const mockStorage = vi.hoisted(() => new Map<string, any>());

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

import { useSearchHistoryStore } from '../src/stores/useSearchHistoryStore';
import { apiClient } from '../src/services/apiClient';

describe('AURA Search History & Verified Artist Discography', () => {
  beforeEach(() => {
    mockStorage.clear();
    useSearchHistoryStore.setState({ history: [], isLoaded: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Persistent Search History', () => {
    it('persists submitted search queries to local storage', async () => {
      await useSearchHistoryStore.getState().addQuery('Anirudh Ravichander');
      await useSearchHistoryStore.getState().addQuery('Leo Soundtrack');

      const history = useSearchHistoryStore.getState().history;
      expect(history).toEqual(['Leo Soundtrack', 'Anirudh Ravichander']);

      // Check IndexedDB
      expect(mockStorage.get('aura_search_history_v1')).toEqual(['Leo Soundtrack', 'Anirudh Ravichander']);
    });

    it('ignores single-character keystrokes and empty queries', async () => {
      await useSearchHistoryStore.getState().addQuery('');
      await useSearchHistoryStore.getState().addQuery(' ');
      await useSearchHistoryStore.getState().addQuery('a');

      expect(useSearchHistoryStore.getState().history.length).toBe(0);
    });

    it('deduplicates identical queries case-insensitively and brings latest to top', async () => {
      await useSearchHistoryStore.getState().addQuery('A.R. Rahman');
      await useSearchHistoryStore.getState().addQuery('Jailer');
      await useSearchHistoryStore.getState().addQuery('a.r. rahman'); // case-insensitive repeat

      const history = useSearchHistoryStore.getState().history;
      expect(history.length).toBe(2);
      expect(history[0]).toBe('a.r. rahman');
      expect(history[1]).toBe('Jailer');
    });

    it('removes a single query accurately', async () => {
      await useSearchHistoryStore.getState().addQuery('First Query');
      await useSearchHistoryStore.getState().addQuery('Second Query');

      await useSearchHistoryStore.getState().removeQuery('first query');

      const history = useSearchHistoryStore.getState().history;
      expect(history).toEqual(['Second Query']);
      expect(mockStorage.get('aura_search_history_v1')).toEqual(['Second Query']);
    });

    it('clears all history on clearHistory', async () => {
      await useSearchHistoryStore.getState().addQuery('Item 1');
      await useSearchHistoryStore.getState().addQuery('Item 2');

      await useSearchHistoryStore.getState().clearHistory();

      expect(useSearchHistoryStore.getState().history.length).toBe(0);
      expect(mockStorage.get('aura_search_history_v1')).toEqual([]);
    });

    it('enforces a maximum of 50 history entries', async () => {
      for (let i = 0; i < 60; i++) {
        await useSearchHistoryStore.getState().addQuery(`Query ${i}`);
      }

      const history = useSearchHistoryStore.getState().history;
      expect(history.length).toBe(50);
      expect(history[0]).toBe('Query 59');
    });
  });

  describe('2. Verified Artist Discography & Multi-Page Pagination', () => {
    it('categorizes releases into Albums, Singles, EPs, Soundtracks, and Featured correctly', async () => {
      const mockArtistBackend = {
        id: 'saavn_artist_459345',
        name: 'Anirudh Ravichander',
        avatar: 'https://c.saavncdn.com/artists/Anirudh_Ravichander_500x500.jpg',
        genre: 'Soundtrack / Pop',
        monthlyListeners: 22000000,
        verified: true,
        topTracks: [
          {
            id: 'saavn_badass',
            title: 'Badass',
            artist: 'Anirudh Ravichander',
            album: 'Leo',
            artwork: 'https://c.saavncdn.com/badass.jpg',
            duration: 229,
          },
          {
            id: 'saavn_hukum',
            title: 'Hukum',
            artist: 'Anirudh Ravichander, Super Subu',
            album: 'Jailer',
            artwork: 'https://c.saavncdn.com/hukum.jpg',
            duration: 207,
          },
          {
            id: 'saavn_chaleya',
            title: 'Chaleya',
            artist: 'Arijit Singh, Shilpa Rao, Anirudh Ravichander',
            album: 'Jawan',
            artwork: 'https://c.saavncdn.com/chaleya.jpg',
            duration: 200,
          },
        ],
        albums: [
          {
            id: 'saavn_album_leo',
            title: 'Leo (Original Motion Picture Soundtrack)',
            artist: 'Anirudh Ravichander',
            year: 2023,
            trackCount: 8,
            artwork: 'https://c.saavncdn.com/leo.jpg',
          },
          {
            id: 'saavn_album_jailer',
            title: 'Jailer (Original Motion Picture Soundtrack)',
            artist: 'Anirudh Ravichander',
            year: 2023,
            trackCount: 8,
            artwork: 'https://c.saavncdn.com/jailer.jpg',
          },
          {
            id: 'saavn_album_remix',
            title: 'Vaathi Coming (Remix - Single)',
            artist: 'Anirudh Ravichander',
            year: 2021,
            trackCount: 1,
            artwork: 'https://c.saavncdn.com/vaathi.jpg',
          },
          {
            id: 'saavn_album_ep',
            title: 'AURA Beats EP',
            artist: 'Anirudh Ravichander',
            year: 2024,
            trackCount: 3,
            artwork: 'https://c.saavncdn.com/aura_ep.jpg',
          },
          {
            id: 'saavn_album_studio',
            title: '3 (The Album)',
            artist: 'Anirudh Ravichander',
            year: 2012,
            trackCount: 10,
            artwork: 'https://c.saavncdn.com/3.jpg',
          },
        ],
      };

      // Mock backend response
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
        const urlStr = String(url);
        if (urlStr.includes('/tracks/online/artist/')) {
          return {
            ok: true,
            json: async () => ({ success: true, data: mockArtistBackend }),
          } as Response;
        }
        // Multi-page album queries return empty or supplementary
        if (urlStr.includes('getAlbumResults')) {
          return {
            ok: true,
            json: async () => ({ results: [] }),
          } as Response;
        }
        return { ok: false, status: 404 } as Response;
      });

      const artist = await apiClient.getOnlineArtist('saavn_artist_459345');

      expect(artist).not.toBeNull();
      if (!artist) return;

      expect(artist.name).toBe('Anirudh Ravichander');
      expect(artist.verified).toBe(true);

      // Verify Soundtracks section
      expect(artist.soundtracks?.length).toBe(2);
      expect(artist.soundtracks?.some((s) => s.title.includes('Leo'))).toBe(true);
      expect(artist.soundtracks?.some((s) => s.title.includes('Jailer'))).toBe(true);

      // Verify Singles section
      expect(artist.singles?.length).toBe(1);
      expect(artist.singles?.[0].title).toContain('Single');

      // Verify EPs section
      expect(artist.eps?.length).toBe(1);
      expect(artist.eps?.[0].title).toContain('EP');

      // Verify Studio Albums section
      expect(artist.albums?.length).toBe(1);
      expect(artist.albums?.[0].title).toBe('3 (The Album)');

      // Verify Featured vs Popular Tracks
      expect(artist.topTracks?.length).toBeGreaterThan(0);
      expect(artist.featured?.some((t) => t.title === 'Chaleya')).toBe(true);
    });

    it('does not label unverified or fan profiles as officially verified', async () => {
      const mockUnverified = {
        id: 'fan_uploader_999',
        name: 'Fan Remixer',
        avatar: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500',
        genre: 'Remix',
        monthlyListeners: 120,
        verified: false,
        topTracks: [],
        albums: [],
      };

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: mockUnverified }),
      } as Response);

      const artist = await apiClient.getOnlineArtist('fan_uploader_999');
      expect(artist).not.toBeNull();
      expect(artist?.verified).toBe(false);
    });

    it('deduplicates albums with identical normalized titles across multi-page endpoints', async () => {
      const mockBackend = {
        id: 'saavn_artist_rahman',
        name: 'A.R. Rahman',
        avatar: 'https://c.saavncdn.com/rahman.jpg',
        genre: 'Soundtrack',
        verified: true,
        topTracks: [],
        albums: [
          {
            id: 'saavn_album_roja_1',
            title: 'Roja (Original Motion Picture Soundtrack)',
            year: 1992,
            trackCount: 6,
          },
        ],
      };

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
        const urlStr = String(url);
        if (urlStr.includes('/tracks/online/artist/')) {
          return {
            ok: true,
            json: async () => ({ success: true, data: mockBackend }),
          } as Response;
        }
        if (urlStr.includes('getAlbumResults') && urlStr.includes('p=1')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                {
                  id: 'saavn_album_roja_page1',
                  title: 'Roja', // duplicate of Roja OST
                  year: 1992,
                  more_info: { song_pids: '1,2,3,4,5,6' },
                },
              ],
            }),
          } as Response;
        }
        return {
          ok: true,
          json: async () => ({ results: [] }),
        } as Response;
      });

      const artist = await apiClient.getOnlineArtist('saavn_artist_rahman');
      expect(artist).not.toBeNull();

      // Ensure Roja was deduplicated and only appears once across all releases
      const allReleases = [
        ...(artist?.albums || []),
        ...(artist?.soundtracks || []),
        ...(artist?.singles || []),
        ...(artist?.eps || []),
      ];

      const rojaCount = allReleases.filter((r) => r.title.toLowerCase().includes('roja')).length;
      expect(rojaCount).toBe(1);
    });
  });
});
