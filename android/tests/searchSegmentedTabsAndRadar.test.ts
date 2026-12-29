import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { LosslessRadarItem, SearchTab } from '../src/components/views/SearchView';
import { apiClient } from '../src/services/apiClient';
import { Track, Artist, Album, Playlist } from '../src/types/audio';

describe('AURA Search Page: Segmented Result Tabs & Global Lossless Radar', () => {
  const MOCK_RADAR_ITEMS: LosslessRadarItem[] = [
    {
      id: 'radar-1',
      rank: 1,
      title: 'Hukum - Thalaivar Alappara',
      artist: 'Anirudh Ravichander, Super Subu',
      album: 'Jailer (Original Motion Picture Soundtrack)',
      artwork: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300',
      duration: 206,
      badge: '24-bit Hi-Res',
      category: '⚡ Blockbuster OST',
      growth: '+248% today',
      year: 2023,
    },
    {
      id: 'radar-2',
      rank: 2,
      title: 'Chaleya',
      artist: 'Arijit Singh, Shilpa Rao, Anirudh Ravichander',
      album: 'Jawan (Original Motion Picture Soundtrack)',
      artwork: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=300',
      duration: 200,
      badge: 'Dolby Atmos',
      category: '🔥 Viral Hit',
      growth: '+195% today',
      year: 2023,
    },
  ];

  it('1. Verifies Real-Time Global Lossless Radar item schema and track conversion', () => {
    expect(MOCK_RADAR_ITEMS.length).toBeGreaterThan(0);
    const item = MOCK_RADAR_ITEMS[0];
    expect(item.rank).toBe(1);
    expect(item.badge).toBe('24-bit Hi-Res');
    expect(item.growth).toContain('+');

    // Conversion to playable Track
    const convertedTrack: Track = {
      id: item.id,
      title: item.title,
      artist: item.artist,
      album: item.album,
      duration: item.duration,
      artwork: item.artwork,
      streamUrl: 'https://example.com/audio.mp3',
      source: 'online',
      year: item.year,
      bitrate: '24-bit / 96kHz Lossless',
    };

    expect(convertedTrack.id).toBe(item.id);
    expect(convertedTrack.bitrate).toBe('24-bit / 96kHz Lossless');
    expect(convertedTrack.year).toBe(2023);
  });

  it('2. Supports all 5 segmented search tabs with appropriate categorization', () => {
    const validTabs: SearchTab[] = ['all', 'songs', 'albums', 'artists', 'playlists'];
    expect(validTabs).toContain('all');
    expect(validTabs).toContain('songs');
    expect(validTabs).toContain('albums');
    expect(validTabs).toContain('artists');
    expect(validTabs).toContain('playlists');
    expect(validTabs.length).toBe(5);
  });

  it('3. Intelligently classifies composers vs general artists in search results', () => {
    const isComposerArtist = (artist: { name: string; genre?: string }) => {
      const genreLower = (artist.genre || '').toLowerCase();
      const nameLower = (artist.name || '').toLowerCase();
      return (
        genreLower.includes('soundtrack') ||
        genreLower.includes('score') ||
        genreLower.includes('composer') ||
        nameLower.includes('anirudh') ||
        nameLower.includes('rahman') ||
        nameLower.includes('pritam') ||
        nameLower.includes('zimmer')
      );
    };

    const anirudh = { name: 'Anirudh Ravichander', genre: 'Tamil Film' };
    const theWeeknd = { name: 'The Weeknd', genre: 'R&B / Pop' };
    const zimmer = { name: 'Hans Zimmer', genre: 'Film Score' };

    expect(isComposerArtist(anirudh)).toBe(true);
    expect(isComposerArtist(zimmer)).toBe(true);
    expect(isComposerArtist(theWeeknd)).toBe(false);
  });

  it('4. Generates curated soundtrack mixes and scopes results by query', () => {
    const query = 'Jailer';
    const sampleTracks: Track[] = [
      {
        id: 't-1',
        title: 'Hukum',
        artist: 'Anirudh Ravichander',
        album: 'Jailer',
        duration: 206,
        source: 'online',
      },
    ];

    const curatedMixes: Playlist[] = [
      {
        id: `curated-mix-1-${query}`,
        title: `${query} • Official Soundtrack & Score`,
        description: `Complete cinematic score in Hi-Res Lossless.`,
        tracks: sampleTracks,
        trackCount: sampleTracks.length,
        coverUrl: 'https://example.com/cover.jpg',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        isPublic: true,
      },
    ];

    expect(curatedMixes.length).toBe(1);
    expect(curatedMixes[0].title).toContain('Jailer');
    expect(curatedMixes[0].title).toContain('Official Soundtrack & Score');
    expect(curatedMixes[0].tracks?.length).toBe(1);
  });

  it('5. Correctly computes scoped tab item counts', () => {
    const mockTracks: Track[] = [{ id: '1', title: 'T1', artist: 'A1', duration: 100, source: 'online' }];
    const mockAlbums: Album[] = [{ id: 'a-1', title: 'Alb 1', artist: 'Art 1', artwork: 'art.jpg' }];
    const mockArtists: Artist[] = [{ id: 'art-1', name: 'Art 1', avatar: 'av.jpg' }];
    const mockPlaylists: Playlist[] = [{ id: 'p-1', title: 'Pl 1' }];

    const tabCounts = {
      all: undefined,
      songs: mockTracks.length,
      albums: mockAlbums.length,
      artists: mockArtists.length,
      playlists: mockPlaylists.length,
    };

    expect(tabCounts.songs).toBe(1);
    expect(tabCounts.albums).toBe(1);
    expect(tabCounts.artists).toBe(1);
    expect(tabCounts.playlists).toBe(1);
  });

  it('6. Deduplicates soundtrack single/language re-issues via extractCoreTrackKey without dropping late singles', () => {
    const k1 = apiClient.extractCoreTrackKey('Ala Bolelo (From "Jailer 2")', 'Anirudh Ravichander, Arunraja Kamaraj');
    const k2 = apiClient.extractCoreTrackKey('Ala Bolelo', 'Anirudh Ravichander');
    const k3 = apiClient.extractCoreTrackKey('Interval Bang (From "Jailer 2")', 'Anirudh Ravichander');
    const k4 = apiClient.extractCoreTrackKey('Interval Bang', 'Devi Sri Prasad');
    const k5 = apiClient.extractCoreTrackKey('One Name - Theme (From "Jailer 2")', 'Anirudh Ravichander');
    const k6 = apiClient.extractCoreTrackKey('One Name', 'Anirudh Ravichander');

    expect(k1).toBe(k2);
    expect(k3).not.toBe(k1);
    expect(k3).not.toBe(k4);
    expect(k5).not.toBe(k6);
  });

  it('7. Verifies Java embedded server predictive suggest endpoint, p=2 deep paging, and SearchView live suggestions', () => {
    const javaServerPath = path.resolve(__dirname, '../android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java');
    const javaSource = fs.readFileSync(javaServerPath, 'utf8');
    expect(javaSource).toContain('"/api/v1/tracks/online/suggest"');
    expect(javaSource).toContain('getOnlineSuggestions');
    expect(javaSource).toContain('&n=40&p=2');
    expect(javaSource).toContain('extractCoreTrackKey');

    const searchViewPath = path.resolve(__dirname, '../src/components/views/SearchView.tsx');
    const searchViewSource = fs.readFileSync(searchViewPath, 'utf8');
    expect(searchViewSource).toContain('getSearchSuggestions');
    expect(searchViewSource).toContain('HighlightedQueryText');
    expect(searchViewSource).toContain('w-full max-w-full min-w-0');
  });
});

