import { describe, it, expect, vi, beforeEach } from 'vitest';
import { playlistImportService } from '../src/services/playlistImport.service';
import { apiClient } from '../src/services/apiClient';
import { useLibraryStore } from '../src/stores/useLibraryStore';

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

vi.mock('idb-keyval', () => ({
  get: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue(undefined),
  del: vi.fn().mockResolvedValue(undefined),
  keys: vi.fn().mockResolvedValue([]),
}));

describe('AURA Playlist Import Engine Suite', () => {
  beforeEach(() => {
    localStorageMock.clear();
    vi.restoreAllMocks();
  });

  describe('1. Platform Detection & URL Parsing', () => {
    it('detects Spotify playlist and album links', () => {
      expect(
        playlistImportService.detectPlatform('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')
      ).toBe('spotify');
      expect(
        playlistImportService.detectPlatform('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M')
      ).toBe('spotify');
    });

    it('detects JioSaavn featured and playlist links', () => {
      expect(
        playlistImportService.detectPlatform(
          'https://www.jiosaavn.com/featured/hindi-india-superhits-top-50/zlJfJYVuyjpxWb5,FqsjKg__'
        )
      ).toBe('jiosaavn');
      expect(
        playlistImportService.detectPlatform('https://saavn.me/playlists?id=1134543272')
      ).toBe('jiosaavn');
    });

    it('detects YouTube and YouTube Music playlist links', () => {
      expect(
        playlistImportService.detectPlatform('https://www.youtube.com/playlist?list=PLrAlr4X3M4xN6k...')
      ).toBe('youtube');
      expect(
        playlistImportService.detectPlatform('https://music.youtube.com/playlist?list=PLrAlr4X3M4xN6k...')
      ).toBe('youtube');
      expect(playlistImportService.detectPlatform('https://youtu.be/playlist?list=PL123')).toBe('youtube');
    });

    it('detects Apple Music playlist links', () => {
      expect(
        playlistImportService.detectPlatform(
          'https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb'
        )
      ).toBe('apple');
    });

    it('falls back to raw text for non-URL inputs', () => {
      expect(playlistImportService.detectPlatform('Arijit Singh - Kesariya\nThe Weeknd - Blinding Lights')).toBe(
        'text'
      );
    });
  });

  describe('2. Query Normalization & Noise Cleaning', () => {
    it('removes video and release noise from track titles', () => {
      const res1 = playlistImportService.normalizeTrackQuery(
        'Kesariya (From "Brahmastra") [Official Video]',
        'Arijit Singh, Pritam'
      );
      expect(res1.cleanTitle.toLowerCase()).toContain('kesariya');
      expect(res1.cleanTitle.toLowerCase()).not.toContain('official video');
      expect(res1.cleanArtist.toLowerCase()).toContain('arijit singh');

      const res2 = playlistImportService.normalizeTrackQuery(
        'The Rise of Ojas Gambheera (Original Background Score)',
        'S.S. Thaman'
      );
      expect(res2.cleanTitle.toLowerCase()).toContain('the rise of ojas gambheera');
      expect(res2.cleanTitle.toLowerCase()).not.toContain('background score');
    });

    it('cleans HTML entities and special symbols', () => {
      const res = playlistImportService.normalizeTrackQuery(
        'Tu Mil Jaaye (From &quot;KING&quot;)',
        'Sachin&amp;Jigar'
      );
      expect(res.cleanTitle).toContain('Tu Mil Jaaye');
      expect(res.cleanTitle).not.toContain('&quot;');
      expect(res.cleanArtist).toContain('Sachin Jigar');
    });
  });

  describe('3. Text and List Parsing', () => {
    it('parses hyphenated "Artist - Title" text lists', async () => {
      const input = `
        Arijit Singh - Kesariya
        The Weeknd - Blinding Lights
        # Comment line to ignore
        Coldplay - Yellow
      `;
      const parsed = await playlistImportService.inspectExternalPlaylist(input, 'text');
      expect(parsed.totalTracks).toBe(3);
      expect(parsed.tracks[0].title).toBe('Kesariya');
      expect(parsed.tracks[0].artist).toBe('Arijit Singh');
      expect(parsed.tracks[1].title).toBe('Blinding Lights');
      expect(parsed.tracks[1].artist).toBe('The Weeknd');
    });

    it('parses "Title by Artist" format', async () => {
      const input = 'Starboy by The Weeknd\nFix You by Coldplay';
      const parsed = await playlistImportService.inspectExternalPlaylist(input, 'text');
      expect(parsed.totalTracks).toBe(2);
      expect(parsed.tracks[0].title).toBe('Starboy');
      expect(parsed.tracks[0].artist).toBe('The Weeknd');
    });
  });

  describe('4. Intelligent Song-Matching Pipeline', () => {
    it('matches tracks against catalog, scoring 320 kbps candidates higher', async () => {
      const mockCandidates = [
        {
          id: 'saavn_101',
          title: 'Kesariya',
          artist: 'Arijit Singh, Pritam',
          album: 'Brahmastra',
          artwork: 'https://example.com/art.jpg',
          streamUrl: 'https://example.com/audio.m4a',
          duration: 268,
          bitrate: '320kbps',
          isOnline: true,
          qualityTier: 'master' as const,
        },
      ];

      vi.spyOn(apiClient, 'searchOnlineCatalog').mockResolvedValue(mockCandidates as any);

      const result = await playlistImportService.matchSingleTrack({
        title: 'Kesariya (From "Brahmastra")',
        artist: 'Arijit Singh',
      });

      expect(result.status).toBe('matched');
      expect(result.matchedTrack).not.toBeNull();
      expect(result.matchedTrack?.id).toBe('saavn_101');
      expect(result.confidenceScore).toBeGreaterThanOrEqual(70);
    });

    it('marks track unmatched when no candidate satisfies similarity', async () => {
      vi.spyOn(apiClient, 'searchOnlineCatalog').mockResolvedValue([]);

      const result = await playlistImportService.matchSingleTrack({
        title: 'NonExistentObscureTrack_99999',
        artist: 'UnknownArtist_XYZ',
      });

      expect(result.status).toBe('unmatched');
      expect(result.matchedTrack).toBeNull();
      expect(result.confidenceScore).toBe(0);
    });

    it('reports incremental progress during batch matching', async () => {
      const candidates = [
        { title: 'Song 1', artist: 'Artist A' },
        { title: 'Song 2', artist: 'Artist B' },
        { title: 'Song 3', artist: 'Artist C' },
      ];

      vi.spyOn(apiClient, 'searchOnlineCatalog').mockResolvedValue([
        {
          id: 'res_01',
          title: 'Song 1',
          artist: 'Artist A',
          duration: 180,
          bitrate: '320kbps',
        } as any,
      ]);

      const progressTicks: number[] = [];
      const results = await playlistImportService.matchPlaylistTracks(candidates, (p) => {
        progressTicks.push(p.percentage);
      });

      expect(results.length).toBe(3);
      expect(progressTicks.length).toBeGreaterThanOrEqual(1);
      expect(progressTicks[progressTicks.length - 1]).toBe(100);
    });
  });

  describe('5. Permanent Playlist Persistence', () => {
    it('creates an imported playlist in useLibraryStore and persists all tracks', async () => {
      const mockTracks = [
        {
          id: 'imported_01',
          title: 'Imported Song 1',
          artist: 'Artist 1',
          album: 'Album 1',
          artwork: 'https://example.com/1.jpg',
          streamUrl: 'https://example.com/audio1.m4a',
          duration: 200,
          bitrate: '320kbps',
          isOnline: true,
        },
      ] as any;

      vi.spyOn(apiClient, 'createPlaylist').mockResolvedValue({
        id: 'pl-imported-123',
        title: 'My Spotify Favorites',
        description: 'Imported from Spotify',
        tracks: mockTracks,
      });

      const playlist = await playlistImportService.saveImportedPlaylist(
        'My Spotify Favorites',
        'Imported from Spotify',
        'https://example.com/cover.jpg',
        mockTracks
      );

      expect(playlist).toBeDefined();
      expect(playlist.title).toBe('My Spotify Favorites');
      expect(playlist.trackIds).toContain('imported_01');

      // Verify track was added to allTracks in useLibraryStore
      const allTracks = useLibraryStore.getState().allTracks;
      expect(allTracks.some((t) => t.id === 'imported_01')).toBe(true);
    });

    it('converts candidates into playable 320k tracks without dropping unmatched items', () => {
      const candidates = [
        { title: 'Track One', artist: 'Artist One' },
        { title: 'Track Two', artist: 'Artist Two' },
      ];

      const tracks = playlistImportService.convertCandidatesToTracks(
        candidates,
        'Test Playlist',
        'https://example.com/cover.jpg'
      );

      expect(tracks).toHaveLength(2);
      expect(tracks[0].title).toBe('Track One');
      expect(tracks[0].bitrate).toBe(320);
      expect(tracks[0].qualityTier).toBe('HIGH');
      expect(tracks[0].audioUrl).toContain('/api/v1/tracks/online/');
      expect(tracks[1].title).toBe('Track Two');
    });

    it('imports and saves 100% of detected tracks in importAndSaveAll', async () => {
      const parsedPlaylist = {
        platform: 'spotify' as const,
        title: 'Complete Playlist',
        totalTracks: 3,
        coverUrl: 'https://example.com/cover.jpg',
        tracks: [
          { title: 'Song Alpha', artist: 'Singer A' },
          { title: 'Song Beta', artist: 'Singer B' },
          { title: 'Song Gamma', artist: 'Singer C' },
        ],
      };

      vi.spyOn(apiClient, 'createPlaylist').mockImplementation(async (args: any) => ({
        id: 'pl-complete-999',
        title: args.title,
        description: args.description,
        tracks: args.tracks,
      }));

      const res = await playlistImportService.importAndSaveAll(parsedPlaylist);
      expect(res).toBeDefined();
      expect(res.trackIds).toHaveLength(3);
    });
  });

  describe('6. Mobile Share Text & Resilient Fallbacks', () => {
    it('extracts clean URL from Spotify mobile share message and resolves tracks', async () => {
      vi.spyOn(apiClient, 'inspectExternalPlaylist').mockResolvedValue({
        success: true,
        platform: 'spotify',
        title: 'Today’s Top Hits',
        coverUrl: 'https://i.scdn.co/image/art.jpg',
        tracks: [
          { title: 'Espresso', artist: 'Sabrina Carpenter', duration: 175, artwork: '', sourceId: '1' },
          { title: 'Birds of a Feather', artist: 'Billie Eilish', duration: 196, artwork: '', sourceId: '2' },
        ],
      });

      const shareText = 'Check out this playlist on Spotify: https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abcd1234';
      const parsed = await playlistImportService.inspectExternalPlaylist(shareText);

      expect(parsed.totalTracks).toBe(2);
      expect(parsed.title).toBe('Today’s Top Hits');
      expect(parsed.tracks[0].title).toBe('Espresso');
      expect(parsed.tracks[0].artist).toBe('Sabrina Carpenter');
    });

    it('handles fallback oEmbed gracefully without returning 0 tracks', async () => {
      vi.spyOn(apiClient, 'inspectExternalPlaylist').mockResolvedValue(null);
      (globalThis as any).fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('spotify.com/embed')) {
          return Promise.resolve({ ok: false });
        }
        if (url.includes('spotify.com/oembed')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              title: 'Blinding Lights',
              author_name: 'The Weeknd',
              thumbnail_url: 'https://i.scdn.co/thumb.jpg',
            }),
          });
        }
        return Promise.resolve({ ok: false });
      });

      const parsed = await playlistImportService.inspectExternalPlaylist('https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b');
      expect(parsed.totalTracks).toBe(1);
      expect(parsed.tracks[0].title).toBe('Blinding Lights');
      expect(parsed.tracks[0].artist).toBe('The Weeknd');
    });
  });
});
