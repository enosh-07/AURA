import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  extractCoreTitle,
  extractSearchIntent,
  rankAndFilterAlbums,
  rankAndFilterTracks,
} from '../src/utils/searchRanking';
import { Album, Track } from '../src/types/audio';

const makeAlbum = (overrides: Partial<Album> & { trackCount?: number }): Album =>
  ({
    id: overrides.id || 'saavn_album_1',
    title: overrides.title || 'Album',
    artist: overrides.artist || 'Artist',
    artwork: '',
    year: overrides.year || 2023,
    genre: overrides.genre || 'Soundtrack',
    trackIds: overrides.trackIds || [],
    ...(overrides.trackCount ? { trackCount: overrides.trackCount } : {}),
  }) as Album;

const makeTrack = (overrides: Partial<Track>): Track =>
  ({
    id: overrides.id || 'saavn_1',
    title: overrides.title || 'Track',
    artist: overrides.artist || 'Artist',
    album: overrides.album || 'Album',
    duration: overrides.duration || 200,
    artwork: '',
    audioUrl: '',
    isOnline: true,
    year: overrides.year || 2023,
  }) as Track;

describe('Album & OST Search Accuracy Ranking', () => {
  it('detects OST/BGM intent and extracts core query + title cleanly', () => {
    const intent = extractSearchIntent('Vikram OST');
    expect(intent.hasOstIntent).toBe(true);
    expect(intent.coreQuery).toBe('vikram');
    expect(intent.coreNormalized).toBe('vikram');

    expect(extractCoreTitle('Vikram (Original Background Score)')).toBe('Vikram');
    expect(extractCoreTitle('Leo - Original Motion Picture Soundtrack')).toBe('Leo');
    expect(extractCoreTitle('Jailer 2 (Tamil)')).toBe('Jailer 2');
  });

  it('ranks official Vikram OST albums first and filters unrelated results for "vikram ost"', () => {
    const noisyAlbums: Album[] = [
      makeAlbum({ id: 'saavn_album_99', title: 'Kollywood Party Hits 2026', artist: 'Various', trackCount: 15 }),
      makeAlbum({ id: 'saavn_album_2', title: 'Vikram (Tamil)', artist: 'Anirudh Ravichander', trackCount: 5 }),
      makeAlbum({ id: 'saavn_album_3', title: 'Vikramaditya Tales', artist: 'Storyteller', trackCount: 10 }),
      makeAlbum({ id: 'saavn_album_1', title: 'Vikram (Original Background Score)', artist: 'Anirudh Ravichander', trackCount: 12 }),
    ];

    const ranked = rankAndFilterAlbums(noisyAlbums, 'vikram ost');
    expect(ranked[0].title).toBe('Vikram (Original Background Score)');
    expect(ranked.map((a) => a.title)).toContain('Vikram (Tamil)');
    expect(ranked.map((a) => a.title)).not.toContain('Kollywood Party Hits 2026');
  });

  it('rejects false substring matches like Cleopatra / Napoleon / Leopard when searching "leo"', () => {
    const noisyAlbums: Album[] = [
      makeAlbum({ id: 'itunes_album_10', title: 'Cleopatra (Deluxe)', artist: 'The Lumineers', trackCount: 15 }),
      makeAlbum({ id: 'itunes_album_11', title: 'Napoleon (Soundtrack)', artist: 'Martin Phipps', trackCount: 18 }),
      makeAlbum({ id: 'saavn_album_12', title: 'Leopard Beats Mix', artist: 'DJ Beats', trackCount: 8 }),
      makeAlbum({ id: 'saavn_album_20', title: 'Leo (Original Motion Picture Soundtrack)', artist: 'Anirudh Ravichander', trackCount: 10 }),
      makeAlbum({ id: 'saavn_album_21', title: 'Leo', artist: 'Anirudh Ravichander', trackCount: 7 }),
    ];

    const ranked = rankAndFilterAlbums(noisyAlbums, 'leo');
    expect(ranked.length).toBe(2);
    expect(ranked[0].title).toBe('Leo');
    expect(ranked[1].title).toBe('Leo (Original Motion Picture Soundtrack)');
  });

  it('keeps album tracks accurate for "leo" and "jailer 2" queries', () => {
    const tracks: Track[] = [
      makeTrack({ id: 'itunes_1', title: 'Kaleidoscope', album: 'Coldplay Hits', artist: 'Coldplay' }),
      makeTrack({ id: 'saavn_2', title: 'Badass', album: 'Leo (Original Motion Picture Soundtrack)', artist: 'Anirudh Ravichander' }),
      makeTrack({ id: 'saavn_3', title: 'Ordinary Person', album: 'Leo', artist: 'Anirudh Ravichander' }),
      makeTrack({ id: 'saavn_4', title: 'Napoleon Theme', album: 'History', artist: 'Various' }),
    ];

    const rankedLeo = rankAndFilterTracks(tracks, 'leo');
    expect(rankedLeo).toHaveLength(2);
    expect(rankedLeo.map((t) => t.title)).toContain('Ordinary Person');
    expect(rankedLeo.map((t) => t.title)).toContain('Badass');
    expect(rankedLeo.map((t) => t.title)).not.toContain('Kaleidoscope');
    expect(rankedLeo.map((t) => t.title)).not.toContain('Napoleon Theme');

    const jailerTracks: Track[] = [
      makeTrack({ id: 'saavn_10', title: 'Hukum', album: 'Jailer', artist: 'Anirudh Ravichander' }),
      makeTrack({ id: 'saavn_11', title: 'Interval Bang', album: 'Jailer 2', artist: 'Anirudh Ravichander', year: 2026 }),
    ];
    const rankedJailer2 = rankAndFilterTracks(jailerTracks, 'jailer 2');
    expect(rankedJailer2[0].title).toBe('Interval Bang');
  });

  it('wires word-boundary token scoring and OST expansion into AuraEmbeddedServer.java', () => {
    const serverJava = fs.readFileSync(
      path.resolve(__dirname, '../android/app/src/main/java/com/aura/app/AuraEmbeddedServer.java'),
      'utf-8'
    );
    expect(serverJava).toContain('OST_INTENT_TOKENS');
    expect(serverJava).toContain('computeAlbumLexicalScore');
    expect(serverJava).toContain('computeTrackLexicalScore');
    expect(serverJava).toContain('original background score');
  });
});
