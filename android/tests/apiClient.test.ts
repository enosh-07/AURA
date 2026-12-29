import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiClient } from '../src/services/apiClient';
import { Track } from '../src/types/audio';

describe('apiClient — Provider Adapters & Metadata Normalization Engine', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  describe('1. JioSaavn Album Detail Normalization', () => {
    it('normalizes JioSaavn API fallback response into authoritative Album and Track entities', async () => {
      const mockSaavnPayload = {
        title: 'Leo (Original Motion Picture Soundtrack)',
        primary_artists: 'Anirudh Ravichander',
        image: 'https://c.saavncdn.com/492/Leo-Tamil-2023-20231019124446_150x150.jpg',
        year: '2023',
        language: 'Tamil',
        songs: [
          {
            id: 's_badass',
            song: 'Badass',
            primary_artists: 'Anirudh Ravichander',
            image: 'https://c.saavncdn.com/492/Badass-Tamil-150x150.jpg',
            duration: '229',
            media_preview_url: 'https://preview.saavncdn.com/badass_preview.mp4',
          },
          {
            id: 's_naaready',
            song: 'Naa Ready',
            primary_artists: 'Thalapathy Vijay, Anirudh Ravichander',
            image: 'https://c.saavncdn.com/492/NaaReady-150x150.jpg',
            duration: '248',
            media_preview_url: 'https://preview.saavncdn.com/naaready_preview.mp4',
          },
        ],
      };

      // Call 1: Embedded backend (offline/404)
      fetchSpy.mockResolvedValueOnce({
        ok: false,
        status: 404,
      } as Response);

      // Call 2: Direct JioSaavn fallback
      fetchSpy.mockResolvedValueOnce({
        ok: true,
        json: async () => mockSaavnPayload,
      } as Response);

      const albumId = 'saavn_album_80989012_test';
      const album = await apiClient.getOnlineAlbum(albumId);

      expect(album).not.toBeNull();
      if (!album) return;

      expect(album.id).toBe(albumId);
      expect(album.title).toBe('Leo (Original Motion Picture Soundtrack)');
      expect(album.artist).toBe('Anirudh Ravichander');
      expect(album.artwork).toBe('https://c.saavncdn.com/492/Leo-Tamil-2023-20231019124446_500x500.jpg');
      expect(album.year).toBe(2023);
      expect(album.trackCount).toBe(2);
      expect(album.tracks?.length).toBe(2);

      // Verify track properties
      const track1 = album.tracks![0];
      expect(track1.id).toBe('saavn_s_badass');
      expect(track1.title).toBe('Badass');
      expect(track1.artist).toBe('Anirudh Ravichander');
      expect(track1.artwork).toBe('https://c.saavncdn.com/492/Badass-Tamil-500x500.jpg');
      expect(track1.duration).toBe(229);
      expect(track1.codec).toBe('AAC');
      expect(track1.bitrate).toBe(320);
      expect(track1.isOnline).toBe(true);
    });

    it('returns null gracefully when provider returns non-OK HTTP status', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 404,
      } as Response);

      const album = await apiClient.getOnlineAlbum('saavn_album_nonexistent_9999');
      expect(album).toBeNull();
    });
  });

  describe('2. getSimilarTracks Recommendation Cascade', () => {
    it('returns normalized tracks from primary embedded recommendation endpoint', async () => {
      const mockRecommendations = {
        success: true,
        data: [
          {
            id: 'rec_01',
            title: 'Hukum',
            artist: 'Anirudh Ravichander',
            audioUrl: 'https://cdn.aura.io/hukum.mp3',
            artwork: 'https://cdn.aura.io/hukum.jpg',
            duration: 210,
          },
          {
            id: 'rec_02',
            title: 'Vathi Coming',
            artist: 'Anirudh Ravichander',
            audioUrl: 'https://cdn.aura.io/vathi.mp3',
            artwork: 'https://cdn.aura.io/vathi.jpg',
            duration: 220,
          },
        ],
      };

      fetchSpy.mockResolvedValueOnce({
        ok: true,
        json: async () => mockRecommendations,
      } as Response);

      const results = await apiClient.getSimilarTracks('seed_track_001', 5);
      expect(results.length).toBe(2);
      expect(results[0].id).toBe('rec_01');
      expect(results[0].title).toBe('Hukum');
      expect(results[1].id).toBe('rec_02');
    });

    it('filters out the currently playing seed track from recommended suggestions', async () => {
      const mockRecommendations = {
        success: true,
        data: [
          {
            id: 'seed_track_001', // Should be filtered out
            title: 'Current Song',
            artist: 'Artist',
            audioUrl: 'https://cdn.aura.io/current.mp3',
          },
          {
            id: 'rec_03',
            title: 'Different Song',
            artist: 'Artist',
            audioUrl: 'https://cdn.aura.io/different.mp3',
          },
        ],
      };

      fetchSpy.mockResolvedValueOnce({
        ok: true,
        json: async () => mockRecommendations,
      } as Response);

      const results = await apiClient.getSimilarTracks('seed_track_001', 5);
      expect(results.length).toBe(1);
      expect(results[0].id).toBe('rec_03');
    });

    it('falls back cleanly to empty array on complete network blackout without throwing unhandled crash', async () => {
      // Mock all fetch calls failing
      fetchSpy.mockRejectedValue(new Error('Network offline'));

      const results = await apiClient.getSimilarTracks('seed_999', 5);
      expect(Array.isArray(results)).toBe(true);
      expect(results.length).toBe(0);
    });
  });
});
