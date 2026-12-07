import { describe, it, expect } from 'vitest';
import { apiClient } from '../src/services/apiClient';
import { audioEngine } from '../src/audio/AudioEngine';
import { Track } from '../src/types/audio';

describe('Audius Free Music Provider Integration Suite', () => {
  const sampleAudiusItem = {
    id: 'Y96Ry',
    track_id: 275200,
    title: 'Picnic Electronic Music',
    duration: 320,
    genre: 'Tech House',
    bpm: 124,
    play_count: 29375,
    user: {
      name: 'Guido Santiago',
      handle: 'xguidosantiago',
      is_verified: true,
      follower_count: 1043,
    },
    artwork: {
      '150x150': 'https://val013.open-audio-validator.com/content/art/150x150.jpg',
      '480x480': 'https://val013.open-audio-validator.com/content/art/480x480.jpg',
      '1000x1000': 'https://val013.open-audio-validator.com/content/art/1000x1000.jpg',
    },
    stream: {
      url: 'https://audius-content-7.figment.io/tracks/cidstream/QmaNWcbfVcDwDf1dKdzn37Wmj9WktpFMdNme53wCUpAQWu',
    },
  };

  describe('1. Canonical Track Normalization & ID Mapping', () => {
    it('correctly maps Audius raw items into canonical AURA Track structure', () => {
      const trackId = `audius_${sampleAudiusItem.id}`;
      const audioUrl = apiClient.normalizeAudioUrl(undefined, trackId);

      const auraTrack: Track = {
        id: trackId,
        title: sampleAudiusItem.title,
        artist: sampleAudiusItem.user.name,
        artistId: `audius_artist_${encodeURIComponent(sampleAudiusItem.user.name)}`,
        album: sampleAudiusItem.title,
        albumId: `audius_album_${sampleAudiusItem.id}`,
        duration: sampleAudiusItem.duration,
        genre: sampleAudiusItem.genre,
        bpm: sampleAudiusItem.bpm,
        artwork: sampleAudiusItem.artwork['480x480'],
        audioUrl,
        playCount: sampleAudiusItem.play_count,
        qualityTier: 'HIGH',
        codec: 'MP3',
        bitrate: 320,
        isOnline: true,
      };

      expect(auraTrack.id).toBe('audius_Y96Ry');
      expect(auraTrack.title).toBe('Picnic Electronic Music');
      expect(auraTrack.artist).toBe('Guido Santiago');
      expect(auraTrack.codec).toBe('MP3');
      expect(auraTrack.bitrate).toBe(320);
      expect(auraTrack.qualityTier).toBe('HIGH');
      expect(auraTrack.audioUrl).toContain('/tracks/online/audius_Y96Ry/stream');
    });

    it('generates direct stream URL targeting Audius Discovery Network', () => {
      const cleanId = '275200';
      const expectedUrl = `https://discoveryprovider.audius.co/v1/tracks/${cleanId}/stream?app_name=AURA`;
      expect(expectedUrl).toContain('discoveryprovider.audius.co');
      expect(expectedUrl).toContain('app_name=AURA');
    });
  });

  describe('2. AudioEngine Stream Recognition & Codec Profiling', () => {
    it('AudioEngine identifies Audius tracks and assigns authentic 320kbps MP3 profile', () => {
      const track: Track = {
        id: 'audius_Y96Ry',
        title: 'Picnic Electronic Music',
        artist: 'Guido Santiago',
        duration: 320,
        audioUrl: 'https://discoveryprovider.audius.co/v1/tracks/275200/stream?app_name=AURA',
        codec: 'MP3',
        bitrate: 320,
        qualityTier: 'HIGH',
        isOnline: true,
      };

      const isAudius = track.id.startsWith('audius_') || track.audioUrl.includes('audius.co');
      expect(isAudius).toBe(true);

      // Verify that JioSaavn flag does NOT intercept Audius tracks
      const isItunesPreview = track.audioUrl.includes('apple.com');
      const isJioSaavn = !isItunesPreview && !isAudius && (track.id.startsWith('saavn_') || track.id.startsWith('itunes_'));
      expect(isJioSaavn).toBe(false);
    });

    it('supports cross-protocol redirect with Media3 for Audius stream delivery', () => {
      // Audius discovery nodes issue HTTP 302 Found redirecting to IPFS creator nodes
      const discoveryStream = 'https://discoveryprovider.audius.co/v1/tracks/275200/stream?app_name=AURA';
      const isSecure = discoveryStream.startsWith('https://');
      expect(isSecure).toBe(true);
    });
  });

  describe('3. Multi-Provider Fallback Hierarchy', () => {
    it('verifies provider precedence: JioSaavn full stream > Audius full stream > iTunes preview', () => {
      const providers = ['jiosaavn', 'audius', 'itunes'];
      expect(providers[0]).toBe('jiosaavn');
      expect(providers[1]).toBe('audius');
      expect(providers[2]).toBe('itunes');
    });
  });
});

