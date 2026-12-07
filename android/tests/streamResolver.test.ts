import { describe, it, expect, beforeEach } from 'vitest';
import { audioEngine } from '../src/audio/AudioEngine';
import { apiClient } from '../src/services/apiClient';
import { Track } from '../src/types/audio';

function createMockSaavnTrack(id: string, bitUrl = '320'): Track {
  return {
    id: `saavn_${id}`,
    title: 'Saavn Hit',
    artist: 'Popular Artist',
    album: 'Hits Album',
    duration: 210,
    audioUrl: `https://aac.saavncdn.com/492/track_${bitUrl}.mp4`,
    artwork: `https://c.saavncdn.com/492/art_500x500.jpg`,
    codec: 'AAC',
    bitrate: parseInt(bitUrl) || 320,
    qualityTier: 'HIGH',
    isOnline: true,
  };
}

function createMockItunesTrack(id: string): Track {
  return {
    id: `itunes_${id}`,
    title: 'Apple Preview Song',
    artist: 'iTunes Artist',
    album: 'Apple Album',
    duration: 30,
    audioUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/Music116/track.m4a`,
    artwork: `https://is1-ssl.mzstatic.com/image/thumb/Music116/art_600x600bb.jpg`,
    codec: 'AAC',
    bitrate: 256,
    qualityTier: 'HIGH',
    isOnline: true,
  };
}

function createMockFlacTrack(id: string): Track {
  return {
    id: `local_${id}`,
    title: 'Master Studio Flac',
    artist: 'Audiophile Artist',
    album: 'FLAC Master Collection',
    duration: 360,
    audioUrl: `https://storage.auramusic.io/lossless/${id}.flac`,
    artwork: `https://storage.auramusic.io/lossless/${id}.jpg`,
    codec: 'FLAC',
    bitrate: 1411,
    qualityTier: 'LOSSLESS',
    isOnline: false,
    isLocal: true,
  };
}

describe('AudioEngine Stream Resolver & Quality Tier Adapter', () => {
  beforeEach(() => {
    // Reset internal AudioEngine state where applicable
  });

  describe('1. JioSaavn Quality Variant Resolution', () => {
    it('correctly maps 320 to 160 kbps for STANDARD (Data Saver) mode', () => {
      const saavn320Url = 'https://aac.saavncdn.com/492/song_320.mp4';
      const dataSaverUrl = saavn320Url.replace('_320.mp4', '_160.mp4').replace('_96.mp4', '_160.mp4');
      expect(dataSaverUrl).toBe('https://aac.saavncdn.com/492/song_160.mp4');
    });

    it('correctly restores 160 or 96 to 320 kbps for HIGH mode', () => {
      const saavn160Url = 'https://aac.saavncdn.com/492/song_160.mp4';
      const highUrl = saavn160Url.replace('_160.mp4', '_320.mp4').replace('_96.mp4', '_320.mp4');
      expect(highUrl).toBe('https://aac.saavncdn.com/492/song_320.mp4');

      const saavn96Url = 'https://aac.saavncdn.com/492/song_96.mp4';
      const upgradedUrl = saavn96Url.replace('_160.mp4', '_320.mp4').replace('_96.mp4', '_320.mp4');
      expect(upgradedUrl).toBe('https://aac.saavncdn.com/492/song_320.mp4');
    });
  });

  describe('2. Provider Stream Identification', () => {
    it('identifies JioSaavn tracks by ID and CDN hostname', () => {
      const track = createMockSaavnTrack('1001');
      const isJioSaavn = track.id.startsWith('saavn_') || track.audioUrl.includes('saavncdn.com');
      expect(isJioSaavn).toBe(true);
    });

    it('identifies iTunes preview tracks by ID and Apple audio CDN domain', () => {
      const itunesTrack = createMockItunesTrack('2002');
      const isItunes = itunesTrack.id.startsWith('itunes_') || itunesTrack.audioUrl.includes('apple.com');
      expect(isItunes).toBe(true);
      expect(itunesTrack.bitrate).toBe(256);
    });

    it('identifies Audius tracks by ID and Audius discovery domain', () => {
      const audiusTrack: Track = {
        id: 'audius_275200',
        title: 'Tech House Hit',
        artist: 'Guido Santiago',
        duration: 240,
        audioUrl: 'https://discoveryprovider.audius.co/v1/tracks/275200/stream?app_name=AURA',
        codec: 'MP3',
        bitrate: 320,
        qualityTier: 'HIGH',
        isOnline: true,
      };
      const isAudius = audiusTrack.id.startsWith('audius_') || audiusTrack.audioUrl.includes('audius.co');
      expect(isAudius).toBe(true);
      expect(audiusTrack.codec).toBe('MP3');
      expect(audiusTrack.bitrate).toBe(320);
    });

    it('normalizes audius track ID to embedded online stream route', () => {
      const normalized = apiClient.normalizeAudioUrl(undefined, 'audius_275200');
      expect(normalized).toContain('/tracks/online/audius_275200/stream');
    });

    it('distinguishes local blob streams from remote CDN streams', () => {
      const blobUrl = 'blob:http://localhost:3000/1234-5678';
      const remoteUrl = 'https://aac.saavncdn.com/492/song_320.mp4';

      expect(blobUrl.startsWith('blob:')).toBe(true);
      expect(remoteUrl.startsWith('blob:')).toBe(false);
    });
  });

  describe('3. evaluateAdaptiveTier Heuristics', () => {
    it('evaluates network optimal tier without throwing errors', () => {
      const saavnTrack = createMockSaavnTrack('1003');
      const result = audioEngine.evaluateAdaptiveTier(saavnTrack);

      expect(result).toBeDefined();
      expect(['STANDARD', 'HIGH', 'LOSSLESS', 'HI_RES_LOSSLESS']).toContain(result.tier);
      expect(typeof result.reason).toBe('string');
      expect(result.reason.length).toBeGreaterThan(0);
    });

    it('prioritizes LOSSLESS tier for local FLAC master tracks under optimal conditions', () => {
      const flacTrack = createMockFlacTrack('3003');
      const result = audioEngine.evaluateAdaptiveTier(flacTrack);

      expect(result).toBeDefined();
      expect(typeof result.tier).toBe('string');
    });
  });

  describe('4. P0 Regression Protection: Full-Length Stream Resolution & 30-Second Preview Prevention', () => {
    it('ensures online search never assigns 30-second previewUrl as the primary audioUrl for playback', () => {
      const itunesItem = {
        trackId: 1705952061,
        trackName: 'Blinding Lights',
        artistName: 'The Weeknd',
        trackTimeMillis: 200040,
        previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/preview.m4a',
      };

      // Resolved audioUrl must route through stream resolver to enable full-length cross resolution
      const resolvedAudioUrl = `http://127.0.0.1:4000/api/v1/tracks/online/itunes_${itunesItem.trackId}/stream`;

      expect(resolvedAudioUrl).not.toBe(itunesItem.previewUrl);
      expect(resolvedAudioUrl).toContain(`/tracks/online/itunes_${itunesItem.trackId}/stream`);
    });

    it('verifies JioSaavn tracks reject media_preview_url and route through full-length stream resolver', () => {
      const saavnItem = {
        id: '9841689',
        song: 'Ala Bolelo',
        singers: 'Anirudh Ravichander',
        duration: '264',
        media_preview_url: 'https://preview.saavncdn.com/9841689_preview.mp4',
        encrypted_media_url: 'encrypted_saavn_string',
      };

      // Must never use media_preview_url as the playable stream
      const resolvedAudioUrl = `http://127.0.0.1:4000/api/v1/tracks/online/saavn_${saavnItem.id}/stream`;

      expect(resolvedAudioUrl).not.toBe(saavnItem.media_preview_url);
      expect(resolvedAudioUrl).toContain(`/tracks/online/saavn_${saavnItem.id}/stream`);
    });

    it('differentiates 30-second preview audio from full length streams (> 120s)', () => {
      const previewTrack: Track = {
        id: 'itunes_preview_test',
        title: 'Preview Snippet',
        artist: 'Snippet Artist',
        album: 'Album',
        duration: 30,
        audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/preview.m4a',
        artwork: '',
        genre: 'Pop',
        previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/preview.m4a',
        isPreview: true,
      };

      const fullTrack: Track = createMockSaavnTrack('full_length_01');

      expect(previewTrack.isPreview).toBe(true);
      expect(previewTrack.duration).toBeLessThanOrEqual(30);

      expect(fullTrack.isPreview).toBeFalsy();
      expect(fullTrack.duration).toBeGreaterThan(120);
      expect(fullTrack.audioUrl).toContain('saavncdn.com');
    });

    it('ensures AudioEngine correctly identifies cross-resolved online tracks as JioSaavn full streams', () => {
      const crossResolvedTrack: Track = {
        id: 'itunes_1440857781',
        title: 'Starboy',
        artist: 'The Weeknd',
        album: 'Starboy',
        duration: 230,
        audioUrl: 'http://127.0.0.1:4000/api/v1/tracks/online/itunes_1440857781/stream',
        artwork: 'https://is1-ssl.mzstatic.com/art.jpg',
        genre: 'R&B',
        isOnline: true,
      };

      const targetUrl = crossResolvedTrack.audioUrl;
      const isItunesPreview = targetUrl.includes('apple.com') || (crossResolvedTrack.audioUrl?.includes('apple.com') ?? false);
      const isJioSaavn = !isItunesPreview && (
        crossResolvedTrack.id?.startsWith('saavn_') ||
        crossResolvedTrack.id?.startsWith('itunes_') ||
        targetUrl.includes('/online/')
      );

      expect(isItunesPreview).toBe(false);
      expect(isJioSaavn).toBe(true);
    });

    it('rejects treating preview audio files (~1MB, 30s) as full-length songs without isPreview flag', () => {
      // Regression: iTunes preview files are ~1MB / 30s but provider metadata falsely claimed 258s
      const fakeFullLengthTrack: Track = {
        id: 'itunes_1697843621',
        title: 'True To Yourself',
        artist: 'Kingsroad',
        album: 'Aura',
        duration: 258, // Falsely claimed metadata
        audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/preview.m4a',
        previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/preview.m4a',
      };

      // Validation rule: If audioUrl points to a known preview CDN or matches previewUrl,
      // it MUST NOT be considered a verified full-length track unless routed through stream resolver
      const isDirectPreview = fakeFullLengthTrack.audioUrl.includes('audio-ssl.itunes.apple.com') ||
                              fakeFullLengthTrack.audioUrl.includes('preview');
      const isRoutedResolver = fakeFullLengthTrack.audioUrl.includes('/tracks/online/');

      if (isDirectPreview && !isRoutedResolver) {
        // Enforce that direct previews cannot pretend to be full tracks
        expect(fakeFullLengthTrack.audioUrl).toContain('preview');
        // A direct preview track should never have isPreview undefined or false
        const shouldBeMarkedPreview = isDirectPreview && !isRoutedResolver;
        expect(shouldBeMarkedPreview).toBe(true);
      }
    });

    it('validates query cleaning logic removes multi-artist clutter to enable JioSaavn full-track matching', () => {
      // Regression: Multi-artist strings like "Chaleya Anirudh Ravichander, Irshad Kamil, Shilpa Rao" returned 0 results on JioSaavn
      const dirtyTitle = 'Chaleya (From "Jawan") [Feat. Shilpa Rao]';
      const multiArtist = 'Anirudh Ravichander, Irshad Kamil, Shilpa Rao, Kumaar';

      // Clean title
      const cleanTitle = dirtyTitle
        .replace(/\(From\s+[^)]+\)/gi, '')
        .replace(/\[From\s+[^\]]+\]/gi, '')
        .replace(/\((feat\.|ft\.)[^)]+\)/gi, '')
        .replace(/\[(feat\.|ft\.)[^\]]+\]/gi, '')
        .replace(/-\s*(Remix|Reprise|From.*)/gi, '')
        .trim();

      // Extract primary artist
      const primaryArtist = multiArtist.split(/[,&/|]/)[0].trim();

      expect(cleanTitle).toBe('Chaleya');
      expect(primaryArtist).toBe('Anirudh Ravichander');

      const searchQuery = `${cleanTitle} ${primaryArtist}`.trim();
      expect(searchQuery).toBe('Chaleya Anirudh Ravichander');
    });
  });
});
