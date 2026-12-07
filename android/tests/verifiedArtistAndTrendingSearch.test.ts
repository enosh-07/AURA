import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient } from '../src/services/apiClient';
import { trackIntelligenceService } from '../src/services/trackIntelligence.service';
import { artistDiscographyService } from '../src/services/artistDiscography.service';

describe('Verified Artist Intelligence, Clean Artist Separation & Trending Searches', () => {
  beforeEach(() => {
    apiClient.clearCache();
    artistDiscographyService.clearCache();
    vi.restoreAllMocks();
  });

  it('1. Extracts distinct individual artists and never creates merged multi-artist entities', () => {
    const rawArtistString1 = 'Anirudh Ravichander, Super Subu';
    const extracted1 = trackIntelligenceService.extractArtists(rawArtistString1);

    expect(extracted1.primary).toBe('Anirudh Ravichander');
    expect(extracted1.all).toContain('Anirudh Ravichander');
    expect(extracted1.all).toContain('Super Subu');
    expect(extracted1.all).not.toContain('Anirudh Ravichander, Super Subu');

    const rawArtistString2 = 'Sai Abhyankar, Paal Dabba';
    const extracted2 = trackIntelligenceService.extractArtists(rawArtistString2);

    expect(extracted2.primary).toBe('Sai Abhyankar');
    expect(extracted2.all).toContain('Sai Abhyankar');
    expect(extracted2.all).toContain('Paal Dabba');
    expect(extracted2.all).not.toContain('Sai Abhyankar, Paal Dabba');
  });

  it('2. Discovers and ranks exact artist match as Verified without making shorter names (e.g. Sai) main', async () => {
    const mockJioSaavnPayload = {
      results: [
        {
          id: 'song-101',
          song: 'Katchi Sera',
          singers: 'Sai Abhyankar',
          image: 'http://img.saavn.com/katchisera.jpg',
          duration: '185',
          year: '2024',
          language: 'Tamil',
          more_info: {
            artistMap: {
              primary_artists: [{ name: 'Sai Abhyankar' }],
            },
          },
        },
        {
          id: 'song-102',
          song: 'Aasa Kooda',
          singers: 'Sai Abhyankar, Sai Smriti',
          image: 'http://img.saavn.com/aasakooda.jpg',
          duration: '210',
          year: '2024',
          language: 'Tamil',
          more_info: {
            artistMap: {
              primary_artists: [{ name: 'Sai Abhyankar' }, { name: 'Sai Smriti' }],
            },
          },
        },
        {
          id: 'song-103',
          song: 'Devotional Chant',
          singers: 'Sai',
          image: 'http://img.saavn.com/sai.jpg',
          duration: '300',
          year: '2019',
          language: 'Hindi',
          more_info: {
            artistMap: {
              primary_artists: [{ name: 'Sai' }],
            },
          },
        },
      ],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('search.getResults')) {
        return new Response(JSON.stringify(mockJioSaavnPayload), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    // Search for "sai abhyankar"
    const results = await (apiClient as any).searchDirectProvidersFallback('sai abhyankar', 20);

    expect(results.artists.length).toBeGreaterThan(0);

    // Sai Abhyankar must be the #1 top ranked artist
    const topArtist = results.artists[0];
    expect(topArtist.name).toBe('Sai Abhyankar');
    expect(topArtist.verified).toBe(true);

    // Shorter or devotional artist "Sai" must NOT be the main/top artist
    expect(topArtist.name).not.toBe('Sai');

    // Multi-artist combo strings like "Sai Abhyankar, Sai Smriti" must NOT exist as artist profiles
    const mergedArtist = results.artists.find((a: any) => a.name.includes(','));
    expect(mergedArtist).toBeUndefined();
  });

  it('3. Prevents combining Anirudh with Super Subu into a single artist catalog', async () => {
    const mockAnirudhProfile = {
      id: 'artist_anirudh',
      name: 'Anirudh Ravichander',
      avatar: 'https://img.saavn.com/anirudh.jpg',
      verified: true,
      topTracks: [
        {
          id: 'trk-badass',
          title: 'Badass',
          artist: 'Anirudh Ravichander',
          duration: 229,
        },
        {
          id: 'trk-hukum',
          title: 'Hukum',
          artist: 'Anirudh Ravichander, Super Subu',
          duration: 206,
        },
        {
          id: 'trk-subu-solo',
          title: 'Super Subu Street Rap',
          artist: 'Super Subu',
          duration: 180,
        },
      ],
      albums: [],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('/tracks/online/artist/')) {
        return new Response(JSON.stringify({ success: true, data: mockAnirudhProfile }), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    const artist = await apiClient.getOnlineArtist('artist_anirudh');
    expect(artist).not.toBeNull();
    if (!artist) return;

    expect(artist.name).toBe('Anirudh Ravichander');
    expect(artist.verified).toBe(true);

    // Popular tracks must include Anirudh's songs
    const topTitles = (artist.topTracks || []).map((t) => t.title);
    expect(topTitles).toContain('Badass');
    expect(topTitles).toContain('Hukum');

    // Super Subu's solo track without Anirudh must NOT be included in Anirudh's catalog!
    expect(topTitles).not.toContain('Super Subu Street Rap');
  });

  it('4. Handles multi-artist artistId safely by extracting the primary artist', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('/tracks/online/artist/')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'art-combo',
              name: 'Anirudh Ravichander, Super Subu',
              verified: true,
              topTracks: [],
              albums: [],
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    const artist = await apiClient.getOnlineArtist('artist_Anirudh%20Ravichander%2C%20Super%20Subu');
    expect(artist).not.toBeNull();
    // Artist name must be cleaned to the primary artist
    expect(artist?.name).toBe('Anirudh Ravichander');
  });
});
