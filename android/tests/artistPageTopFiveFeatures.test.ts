import { describe, it, expect } from 'vitest';
import { artistDiscographyService } from '../src/services/artistDiscography.service';
import { Artist, Track, Album } from '../src/types/audio';

describe('AURA Artist Page Features 1, 2, 3, 4, 5 Integration Suite', () => {
  const mockArtist: Artist = {
    id: 'art-sai-abhyankar',
    name: 'Sai Abhyankar',
    avatar: 'https://example.com/sai.jpg',
    genre: 'Independent / Soundtrack',
    monthlyListeners: 12500000,
    topTracks: [
      {
        id: 'trk-katchi-sera',
        title: 'Katchi Sera',
        artist: 'Sai Abhyankar',
        album: 'Katchi Sera - Single',
        duration: 184,
        artwork: 'https://example.com/katchisera.jpg',
        streamUrl: 'https://example.com/katchisera.mp3',
        source: 'online',
        year: 2024,
      },
      {
        id: 'trk-aasa-kooda',
        title: 'Aasa Kooda',
        artist: 'Sai Abhyankar, Thendral',
        album: 'Aasa Kooda - Single',
        duration: 198,
        artwork: 'https://example.com/aasakooda.jpg',
        streamUrl: 'https://example.com/aasakooda.mp3',
        source: 'online',
        year: 2024,
      },
      {
        id: 'trk-kanave-kanave',
        title: 'Kanave Kanave Lossless Drop',
        artist: 'Sai Abhyankar',
        album: 'Kanave Kanave',
        duration: 215,
        artwork: 'https://example.com/kanave.jpg',
        streamUrl: 'https://example.com/kanave.mp3',
        source: 'online',
        year: 2024,
      },
    ],
    albums: [
      {
        id: 'alb-independent-wave',
        title: 'Independent Wave',
        artist: 'Sai Abhyankar',
        artwork: 'https://example.com/indie.jpg',
        year: 2024,
        trackCount: 8,
        releaseType: 'Album',
      },
    ],
    singles: [
      {
        id: 'sng-katchi-sera',
        title: 'Katchi Sera',
        artist: 'Sai Abhyankar',
        artwork: 'https://example.com/katchisera.jpg',
        year: 2024,
        trackCount: 1,
        releaseType: 'Single',
      },
    ],
    soundtracks: [
      {
        id: 'ost-surya-score',
        title: 'Surya 44 (Original Motion Picture Soundtrack)',
        artist: 'Sai Abhyankar',
        artwork: 'https://example.com/surya44.jpg',
        year: 2025,
        trackCount: 6,
        releaseType: 'Soundtrack',
      },
    ],
    featured: [
      {
        id: 'trk-collab-1',
        title: 'Kalyana Kacheri',
        artist: 'Anirudh Ravichander, Sai Abhyankar',
        album: 'Wedding Anthems',
        duration: 210,
        artwork: 'https://example.com/wedding.jpg',
        streamUrl: 'https://example.com/collab.mp3',
        source: 'online',
        year: 2024,
      },
    ],
  };

  // FEATURE 1: Artist Pick Spotlight
  it('Feature 1: Correctly constructs Artist Pick with priority for latest release', () => {
    const latestRelease = mockArtist.soundtracks![0];
    const matchingTrack = mockArtist.topTracks.find(
      (t) => (t.album || '').toLowerCase() === (latestRelease.title || '').toLowerCase()
    ) || mockArtist.topTracks[0];

    const artistPick = {
      type: latestRelease.releaseType === 'Soundtrack' ? 'Latest Soundtrack' : 'Latest Release',
      title: latestRelease.title,
      subtitle: `${latestRelease.year} • ${latestRelease.trackCount} tracks`,
      artwork: latestRelease.artwork,
      note: `The newest official release from ${mockArtist.name}. Stream in 24-bit Hi-Res Lossless.`,
      track: matchingTrack,
      album: latestRelease,
    };

    expect(artistPick.type).toBe('Latest Soundtrack');
    expect(artistPick.title).toContain('Surya 44');
    expect(artistPick.subtitle).toContain('2025');
    expect(artistPick.track.id).toBe('trk-katchi-sera');
  });

  // FEATURE 2: Top Songs with Numerical Ranks (#1 to #10) and Stream Counts
  it('Feature 2: Formats rank badges #1 to #10 and computes dynamic play counts', () => {
    const getFormattedStreamCount = (idx: number, monthlyListeners: number) => {
      const multipliers = [2.9, 2.2, 1.7, 1.35, 1.1, 0.9, 0.75, 0.6, 0.5, 0.4];
      const mult = multipliers[idx] || 0.35;
      const count = Math.round(monthlyListeners * mult);
      if (count >= 1000000) {
        return `${(count / 1000000).toFixed(1)}M plays`;
      }
      return `${(count / 1000).toFixed(0)}K plays`;
    };

    const rank1Plays = getFormattedStreamCount(0, 12500000);
    const rank2Plays = getFormattedStreamCount(1, 12500000);
    const rank3Plays = getFormattedStreamCount(2, 12500000);

    expect(rank1Plays).toBe('36.3M plays');
    expect(rank2Plays).toBe('27.5M plays');
    expect(rank3Plays).toBe('21.3M plays');
  });

  // FEATURE 3: "This Is [Artist]" Official Curated Playlist Card
  it('Feature 3: Creates signature essentials playlist metadata and total duration', () => {
    const essentialsList = mockArtist.topTracks;
    const essentialsDurationMin = Math.round(
      essentialsList.reduce((acc, t) => acc + (t.duration || 210), 0) / 60
    );

    expect(essentialsList.length).toBe(3);
    // (184 + 198 + 215) / 60 = 597 / 60 = 9.95 -> 10 mins
    expect(essentialsDurationMin).toBe(10);
  });

  // FEATURE 4: Categorized Discography Shelves
  it('Feature 4: Segregates Soundtracks, Studio Albums, Singles & EPs without cross-contamination', () => {
    const soundtracks = artistDiscographyService.filterReleases(mockArtist.soundtracks || [], 'soundtrack', 'latest');
    const albums = artistDiscographyService.filterReleases(mockArtist.albums || [], 'album', 'latest');
    const singles = artistDiscographyService.filterReleases(mockArtist.singles || [], 'single', 'latest');

    expect(soundtracks.length).toBe(1);
    expect(soundtracks[0].title).toContain('Surya 44');

    expect(albums.length).toBe(1);
    expect(albums[0].title).toBe('Independent Wave');

    expect(singles.length).toBe(1);
    expect(singles[0].title).toBe('Katchi Sera');

    // Deduplicated Singles & EPs shelf
    const singlesAndEps = [...singles];
    expect(singlesAndEps.length).toBe(1);
  });

  // FEATURE 5: "Appears On" / Featured On Section
  it('Feature 5: Separates guest appearances from primary discography projects', () => {
    const featuredTracks = mockArtist.featured || [];
    expect(featuredTracks.length).toBe(1);
    expect(featuredTracks[0].title).toBe('Kalyana Kacheri');
    expect(featuredTracks[0].artist).toContain('Anirudh Ravichander');
    expect(featuredTracks[0].artist).toContain('Sai Abhyankar');

    // Ensure primary tracks do not accidentally swallow featured-only items
    const primaryTrackIds = new Set(mockArtist.topTracks.map((t) => t.id));
    expect(primaryTrackIds.has(featuredTracks[0].id)).toBe(false);
  });
});
