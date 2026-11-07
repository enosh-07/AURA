import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { artistDiscographyService } from '../src/services/artistDiscography.service';
import { apiClient } from '../src/services/apiClient';

describe('AURA Complete Artist Discography Recovery & Multi-Page Pagination', () => {
  beforeEach(() => {
    artistDiscographyService.clearCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Root Cause Elimination: Deep Track Pagination (> 30 Tracks)', () => {
    it('retrieves and aggregates multiple pages of tracks beyond the previous 30-song limit', async () => {
      // Mock JioSaavn search.getResults for pages 1 and 2 (50 songs each = 100 songs)
      const mockFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('search.getResults') && url.includes('p=1')) {
          const results = Array.from({ length: 50 }, (_, i) => ({
            id: `saavn_song_${i + 1}`,
            song: `Hit Track ${i + 1}`,
            singers: 'The Weeknd',
            duration: '210',
            image: 'http://img.saavn.com/150x150.jpg',
            year: '2023',
          }));
          return new Response(JSON.stringify({ results }), { status: 200 });
        }
        if (url.includes('search.getResults') && url.includes('p=2')) {
          const results = Array.from({ length: 50 }, (_, i) => ({
            id: `saavn_song_${i + 51}`,
            song: `Deep Track ${i + 51}`,
            singers: 'The Weeknd',
            duration: '195',
            image: 'http://img.saavn.com/150x150.jpg',
            year: '2022',
          }));
          return new Response(JSON.stringify({ results }), { status: 200 });
        }
        if (url.includes('search.getAlbumResults')) {
          const results = Array.from({ length: 15 }, (_, i) => ({
            id: `alb_${i + 1}`,
            title: `Studio Album ${i + 1}`,
            artist: 'The Weeknd',
            year: `${2024 - i}`,
            more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10' },
          }));
          return new Response(JSON.stringify({ results }), { status: 200 });
        }
        if (url.includes('itunes.apple.com/search') && url.includes('entity=song')) {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        if (url.includes('itunes.apple.com/search') && url.includes('entity=album')) {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      });

      const report = await artistDiscographyService.getCompleteDiscography('artist_the_weeknd', 'The Weeknd');

      expect(report).toBeDefined();
      expect(report.artist_name).toBe('The Weeknd');
      // Verifies all_tracks indexed exceeds the previous 30-track limitation
      expect(report.all_tracks?.length).toBeGreaterThanOrEqual(100);
      expect(report.top_tracks.length).toBeGreaterThan(0);
      expect(report.pagination.total_tracks_indexed).toBeGreaterThanOrEqual(100);

      mockFetch.mockRestore();
    });
  });

  describe('2. Root Cause Elimination: Deep Album Harvesting (> 4 Albums)', () => {
    it('retrieves multiple pages of albums and categorizes releases into studio albums, soundtracks, singles, EPs, and compilations', async () => {
      const mockFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('search.getAlbumResults') && url.includes('p=1')) {
          const results = [
            { id: '1', title: 'After Hours', artist: 'The Weeknd', year: '2020', more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10,11,12,13,14' } },
            { id: '2', title: 'Starboy', artist: 'The Weeknd', year: '2016', more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18' } },
            { id: '3', title: 'Dawn FM', artist: 'The Weeknd', year: '2022', more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16' } },
            { id: '4', title: 'Beauty Behind the Madness', artist: 'The Weeknd', year: '2015', more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10,11,12,13,14' } },
            { id: '5', title: 'Kiss Land', artist: 'The Weeknd', year: '2013', more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10' } },
            { id: '6', title: 'House of Balloons', artist: 'The Weeknd', year: '2011', more_info: { song_pids: '1,2,3,4,5,6,7,8,9' } },
            { id: '7', title: 'My Dear Melancholy, - EP', artist: 'The Weeknd', year: '2018', more_info: { song_pids: '1,2,3,4,5,6' } },
            { id: '8', title: 'Blinding Lights - Single', artist: 'The Weeknd', year: '2019', more_info: { song_pids: '1,2' } },
            { id: '9', title: 'The Idol Vol. 1 (Original Motion Picture Soundtrack)', artist: 'The Weeknd', year: '2023', more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10' } },
            { id: '10', title: 'The Highlights (Greatest Hits)', artist: 'The Weeknd', year: '2021', more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18' } },
            { id: '11', title: 'Live at SoFi Stadium', artist: 'The Weeknd', year: '2023', more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20' } },
            { id: '12', title: 'Starboy (Remixes)', artist: 'The Weeknd', year: '2017', more_info: { song_pids: '1,2,3,4' } },
          ];
          return new Response(JSON.stringify({ results }), { status: 200 });
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      });

      const report = await artistDiscographyService.getCompleteDiscography('artist_the_weeknd', 'The Weeknd');

      expect(report.albums.length).toBeGreaterThan(4); // Exceeds previous 4-album ceiling
      expect(report.eps.length).toBeGreaterThan(0);
      expect(report.singles.length).toBeGreaterThan(0);
      expect(report.soundtracks.length).toBeGreaterThan(0);
      expect(report.compilations.length).toBeGreaterThan(0);
      expect(report.live_albums?.length).toBeGreaterThan(0);
      expect(report.remixes?.length).toBeGreaterThan(0);
      expect(report.latest_releases?.length).toBeGreaterThan(0);
      expect(report.older_releases?.length).toBeGreaterThan(0);

      mockFetch.mockRestore();
    });
  });

  describe('3. Cross-Provider Deduplication & Canonical Normalization', () => {
    it('deduplicates identical albums retrieved from both JioSaavn and Apple iTunes', async () => {
      const mockFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('search.getAlbumResults')) {
          return new Response(
            JSON.stringify({
              results: [
                { id: 'saavn_101', title: '1989 (Taylor\'s Version)', artist: 'Taylor Swift', year: '2023', more_info: { song_pids: '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21' } },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes('itunes.apple.com/search') && url.includes('entity=album')) {
          return new Response(
            JSON.stringify({
              results: [
                { collectionId: 202, collectionName: '1989 (Taylor\'s Version)', artistName: 'Taylor Swift', releaseDate: '2023-10-27T07:00:00Z', trackCount: 21 },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      });

      const report = await artistDiscographyService.getCompleteDiscography('artist_taylor_swift', 'Taylor Swift');

      // The duplicate release should be consolidated into a single entry
      expect(report.albums.length).toBe(1);
      expect(report.albums[0].title).toBe("1989 (Taylor's Version)");

      mockFetch.mockRestore();
    });
  });

  describe('4. Explicit Completeness State Machine', () => {
    it('assigns COMPLETE_WITHIN_AVAILABLE_PROVIDERS when all pages succeed without error', async () => {
      const mockFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ results: [] }), { status: 200 })
      );

      const report = await artistDiscographyService.getCompleteDiscography('artist_sid_sriram', 'Sid Sriram');
      expect(report.completeness.status).toBe('COMPLETE_WITHIN_AVAILABLE_PROVIDERS');
      expect(report.completeness.provider_coverage).toContain('JioSaavn');

      mockFetch.mockRestore();
    });

    it('assigns PARTIALLY_AVAILABLE when some provider pages fail but partial catalogue exists', async () => {
      let callCount = 0;
      const mockFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes('search.getAlbumResults')) {
          callCount++;
          if (callCount === 1) {
            return new Response(
              JSON.stringify({
                results: Array.from({ length: 30 }, (_, i) => ({
                  id: `alb_${i}`,
                  title: `Album ${i}`,
                  artist: 'A. R. Rahman',
                  year: '2024',
                })),
              }),
              { status: 200 }
            );
          }
          // Subsequent page fails
          return new Response(JSON.stringify({ error: 'Server load' }), { status: 503 });
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      });

      const report = await artistDiscographyService.getCompleteDiscography('artist_ar_rahman', 'A. R. Rahman');
      expect(report.completeness.status).toBe('PARTIALLY_AVAILABLE');
      expect(report.completeness.unfetched_pages_count).toBeGreaterThan(0);

      mockFetch.mockRestore();
    });
  });

  describe('5. Discography Sorting & Filtering', () => {
    it('sorts releases chronologically by Latest and Oldest', () => {
      const mockAlbums: any[] = [
        { id: '1', title: 'Middle', year: 2018, trackCount: 10, releaseType: 'album' },
        { id: '2', title: 'Oldest', year: 2010, trackCount: 8, releaseType: 'album' },
        { id: '3', title: 'Newest', year: 2024, trackCount: 12, releaseType: 'album' },
      ];

      const latest = artistDiscographyService.filterReleases(mockAlbums, 'all', 'latest');
      expect(latest[0].title).toBe('Newest');
      expect(latest[2].title).toBe('Oldest');

      const oldest = artistDiscographyService.filterReleases(mockAlbums, 'all', 'oldest');
      expect(oldest[0].title).toBe('Oldest');
      expect(oldest[2].title).toBe('Newest');
    });

    it('sorts releases alphabetically and by popularity (trackCount)', () => {
      const mockAlbums: any[] = [
        { id: '1', title: 'Zebra', year: 2020, trackCount: 5, releaseType: 'album' },
        { id: '2', title: 'Apple', year: 2020, trackCount: 20, releaseType: 'album' },
      ];

      const alpha = artistDiscographyService.filterReleases(mockAlbums, 'all', 'alphabetical');
      expect(alpha[0].title).toBe('Apple');

      const popular = artistDiscographyService.filterReleases(mockAlbums, 'all', 'popular');
      expect(popular[0].title).toBe('Apple'); // 20 tracks > 5 tracks
    });
  });

  describe('6. Verified Catalogues for Core Target Artists', () => {
    const targetArtists = [
      'The Weeknd',
      'Taylor Swift',
      'Arijit Singh',
      'Anirudh Ravichander',
      'A. R. Rahman',
      'Sid Sriram',
    ];

    for (const artistName of targetArtists) {
      it(`initializes canonical discography structure for ${artistName}`, async () => {
        const mockFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
          new Response(
            JSON.stringify({
              results: [
                { id: '1', title: `${artistName} Greatest Hits`, artist: artistName, year: '2023', more_info: { song_pids: '1,2,3,4,5,6,7,8' } },
                { id: '2', title: `${artistName} Masterpiece OST`, artist: artistName, year: '2024', more_info: { song_pids: '1,2,3,4,5,6' } },
              ],
            }),
            { status: 200 }
          )
        );

        const report = await artistDiscographyService.getCompleteDiscography(`artist_${artistName}`, artistName);
        expect(report.artist_name).toBe(artistName);
        expect(report.biography).toBeDefined();
        expect(report.completeness.provider_coverage.length).toBeGreaterThan(0);

        mockFetch.mockRestore();
      });
    }
  });
});
