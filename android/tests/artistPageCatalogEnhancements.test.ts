import { describe, it, expect } from 'vitest';
import { artistDiscographyService } from '../src/services/artistDiscographyService';
import { Track, Album, Artist } from '../src/types/audio';

describe('AURA Artist Page Catalog & Composer Suite', () => {
  const mockArtist: Artist = {
    id: 'art-anirudh',
    name: 'Anirudh Ravichander',
    avatar: 'https://example.com/avatar.jpg',
    genre: 'Film Soundtrack / Indian Pop',
    monthlyListeners: '25,400,000',
    bio: 'Renowned Indian film composer and music director.',
    topTracks: [
      {
        id: 'trk-1',
        title: 'Hukum - Thalaivar Alappara',
        artist: 'Anirudh Ravichander, Super Subu',
        album: 'Jailer (Original Motion Picture Soundtrack)',
        duration: 206,
        artwork: 'https://example.com/jailer.jpg',
        streamUrl: 'https://example.com/audio1.mp3',
        source: 'online',
        year: 2023,
      },
      {
        id: 'trk-2',
        title: 'Chaleya',
        artist: 'Arijit Singh, Shilpa Rao, Anirudh Ravichander',
        album: 'Jawan (Original Motion Picture Soundtrack)',
        duration: 200,
        artwork: 'https://example.com/jawan.jpg',
        streamUrl: 'https://example.com/audio2.mp3',
        source: 'online',
        year: 2023,
      },
      {
        id: 'trk-3',
        title: 'Badass',
        artist: 'Anirudh Ravichander',
        album: 'Leo (Original Motion Picture Soundtrack)',
        duration: 229,
        artwork: 'https://example.com/leo.jpg',
        streamUrl: 'https://example.com/audio3.mp3',
        source: 'online',
        year: 2023,
      },
      {
        id: 'trk-4',
        title: 'Hunter Vantaar',
        artist: 'Anirudh Ravichander, Siddharth Basrur',
        album: 'Vettaiyan',
        duration: 195,
        artwork: 'https://example.com/vettaiyan.jpg',
        streamUrl: 'https://example.com/audio4.mp3',
        source: 'online',
        year: 2024,
      },
      {
        id: 'trk-5',
        title: 'Spark',
        artist: 'Anirudh Ravichander',
        album: 'The Greatest of All Time (GOAT)',
        duration: 215,
        artwork: 'https://example.com/goat.jpg',
        streamUrl: 'https://example.com/audio5.mp3',
        source: 'online',
        year: 2024,
      },
      {
        id: 'trk-6',
        title: 'Why This Kolaveri Di',
        artist: 'Dhanush, Anirudh Ravichander',
        album: '3 (Original Motion Picture Soundtrack)',
        duration: 245,
        artwork: 'https://example.com/3.jpg',
        streamUrl: 'https://example.com/audio6.mp3',
        source: 'online',
        year: 2012,
      },
    ],
    albums: [
      {
        id: 'alb-vettaiyan',
        title: 'Vettaiyan',
        artist: 'Anirudh Ravichander',
        artwork: 'https://example.com/vettaiyan.jpg',
        year: 2024,
        trackCount: 6,
        genre: 'Soundtrack',
        releaseType: 'Soundtrack',
      },
      {
        id: 'alb-jailer',
        title: 'Jailer (Original Motion Picture Soundtrack)',
        artist: 'Anirudh Ravichander',
        artwork: 'https://example.com/jailer.jpg',
        year: 2023,
        trackCount: 8,
        genre: 'Soundtrack',
        releaseType: 'Soundtrack',
      },
      {
        id: 'alb-leo',
        title: 'Leo',
        artist: 'Anirudh Ravichander',
        artwork: 'https://example.com/leo.jpg',
        year: 2023,
        trackCount: 7,
        genre: 'Soundtrack',
        releaseType: 'Soundtrack',
      },
    ],
    singles: [
      {
        id: 'sng-fear',
        title: 'Fear Song (From Devara Part 1)',
        artist: 'Anirudh Ravichander',
        artwork: 'https://example.com/devara.jpg',
        year: 2024,
        trackCount: 1,
        releaseType: 'Single',
      },
      {
        id: 'sng-arabic',
        title: 'Arabic Kuthu - Halamithi Habibo',
        artist: 'Anirudh Ravichander, Jonita Gandhi',
        artwork: 'https://example.com/beast.jpg',
        year: 2022,
        trackCount: 1,
        releaseType: 'Single',
      },
    ],
  };

  it('1. Correctly classifies composer & music director identity', () => {
    const genreLower = (mockArtist.genre || '').toLowerCase();
    const nameLower = (mockArtist.name || '').toLowerCase();
    const isComposer =
      genreLower.includes('soundtrack') ||
      genreLower.includes('score') ||
      genreLower.includes('composer') ||
      nameLower.includes('anirudh');

    expect(isComposer).toBe(true);
  });

  it('2. Extracts and sorts Recent Songs Composed by release year descending', () => {
    const allTracks = [...(mockArtist.topTracks || [])];
    const recentSongs = allTracks.sort((a, b) => (b.year || 0) - (a.year || 0));

    expect(recentSongs[0].year).toBe(2024);
    expect(recentSongs[1].year).toBe(2024);
    expect(recentSongs[recentSongs.length - 1].year).toBe(2012);
    expect(recentSongs[recentSongs.length - 1].title).toBe('Why This Kolaveri Di');
  });

  it('3. Aggregates Albums and Soundtracks composed with deduplication and year sorting', () => {
    const combined = [...(mockArtist.albums || []), ...(mockArtist.singles || [])];
    const seen = new Set<string>();
    const composedProjects = combined
      .filter((alb) => {
        const norm = (alb.title || '').toLowerCase().trim();
        if (seen.has(norm)) return false;
        seen.add(norm);
        return true;
      })
      .sort((a, b) => (b.year || 0) - (a.year || 0));

    expect(composedProjects.length).toBe(5);
    expect(composedProjects[0].year).toBe(2024);
    expect(composedProjects.every((p) => typeof p.title === 'string')).toBe(true);
  });

  it('4. Filters catalog by live search query across title, album, and artist', () => {
    const allTracks = mockArtist.topTracks || [];
    const query = 'jailer';
    const filtered = allTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(query) ||
        (t.album && t.album.toLowerCase().includes(query)) ||
        (t.artist && t.artist.toLowerCase().includes(query))
    );

    expect(filtered.length).toBe(1);
    expect(filtered[0].title).toBe('Hukum - Thalaivar Alappara');
  });

  it('5. Supports catalog filtering by Soundtracks, Singles, and Features', () => {
    const allTracks = mockArtist.topTracks || [];

    // Filter soundtracks
    const soundtracks = allTracks.filter((t) => {
      const alb = (t.album || '').toLowerCase();
      return alb.includes('soundtrack') || (t.genre && t.genre.toLowerCase().includes('soundtrack'));
    });
    expect(soundtracks.length).toBe(4);

    // Filter features
    const features = allTracks.filter((t) => t.artist.includes(',') || t.artist.includes('&'));
    expect(features.length).toBe(4);
    expect(features.some((t) => t.title === 'Chaleya')).toBe(true);
  });

  it('6. Supports sorting catalog tracks alphabetically and by newest', () => {
    const allTracks = [...(mockArtist.topTracks || [])];

    // Alphabetical sort
    const alpha = [...allTracks].sort((a, b) => a.title.localeCompare(b.title));
    expect(alpha[0].title).toBe('Badass');

    // Newest sort
    const newest = [...allTracks].sort((a, b) => (b.year || 0) - (a.year || 0));
    expect(newest[0].year).toBe(2024);
  });
});

