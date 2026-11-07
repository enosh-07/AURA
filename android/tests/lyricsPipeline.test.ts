import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  lyricsService,
  sanitizeSearchTitle,
  getPrimaryArtist,
  parseLrcLyrics,
} from '../src/services/lyricsService';
import { useAudioStore } from '../src/stores/useAudioStore';
import { Track } from '../src/types/audio';

describe('Lyrics Pipeline End-to-End Verification', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    lyricsService.clearCache();
  });

  // Acceptance Test 1: Supported Streamed Track via LRCLIB fallback
  it('1. Loads synchronized lyrics for a supported streamed track via LRCLIB', async () => {
    const mockTrack: Track = {
      id: 'stream-101',
      title: 'Blinding Lights (Official Audio)',
      artist: 'The Weeknd, Max Martin',
      album: 'After Hours',
      duration: 200,
      artwork: '',
      audioUrl: 'https://example.com/audio.mp3',
      genre: 'Pop',
    };

    const mockLrcResponse = [
      {
        id: 390,
        trackName: 'Blinding Lights',
        artistName: 'The Weeknd',
        duration: 200,
        instrumental: false,
        syncedLyrics: '[00:05.12] I\'ve been on my own for long enough\n[00:10.45] Maybe you can show me how to love',
        plainLyrics: 'I\'ve been on my own for long enough\nMaybe you can show me how to love',
      },
    ];

    // Mock fetch for LRCLIB
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/search')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: () => Promise.resolve(mockLrcResponse),
        });
      }
      return Promise.resolve({
        ok: false,
        status: 404,
        headers: new Headers(),
        json: () => Promise.resolve({}),
      });
    }));

    const result = await lyricsService.getLyricsForTrack(mockTrack);

    expect(result.status).toBe('loaded');
    expect(result.hasSync).toBe(true);
    expect(result.source).toBe('lrclib');
    expect(result.lines.length).toBe(2);
    expect(result.lines[0].text).toBe('I\'ve been on my own for long enough');
    expect(result.lines[0].time).toBe(5.12);
  });

  // Acceptance Test 2: Supported Local Track with Embedded Lyrics
  it('2. Loads embedded lyrics immediately for a supported local track', async () => {
    const localTrack: Track = {
      id: 'local-test-01',
      title: 'Acoustic Melody',
      artist: 'Studio Artist',
      album: 'Unplugged',
      duration: 120,
      artwork: '',
      audioUrl: 'blob:test',
      genre: 'Acoustic',
      isLocal: true,
      lyrics: [
        { time: 1.5, text: 'Gentle acoustic opening' },
        { time: 8.0, text: 'Melodic chord progression' },
      ],
      plainLyrics: 'Gentle acoustic opening\nMelodic chord progression',
    };

    const result = await lyricsService.getLyricsForTrack(localTrack);

    expect(result.status).toBe('loaded');
    expect(result.source).toBe('embedded');
    expect(result.hasSync).toBe(true);
    expect(result.lines.length).toBe(2);
    expect(result.lines[0].text).toBe('Gentle acoustic opening');
  });

  // Acceptance Test 3: Empty Provider Response Handled Gracefully
  it('3. Handles empty provider response without crashing and falls back to not_found', async () => {
    const obscureTrack: Track = {
      id: 'stream-empty',
      title: 'Obscure Unknown Experimental Sound',
      artist: 'Uncredited Underground Artist',
      album: 'Unknown',
      duration: 180,
      artwork: '',
      audioUrl: 'https://example.com/audio.mp3',
      genre: 'Experimental',
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve([]),
    }));

    const result = await lyricsService.getLyricsForTrack(obscureTrack);

    expect(result.status).toBe('not_found');
    expect(result.hasSync).toBe(false);
    expect(result.lines.length).toBe(0);
  });

  // Acceptance Test 4: Provider Timeout Handled Gracefully
  it('4. Handles provider timeout gracefully without uncaught rejection', async () => {
    const timeoutTrack: Track = {
      id: 'stream-timeout',
      title: 'Timeout Song',
      artist: 'Laggy Band',
      album: 'Latency',
      duration: 150,
      artwork: '',
      audioUrl: 'https://example.com/audio.mp3',
      genre: 'Slowcore',
    };

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Signal timed out')));

    const result = await lyricsService.getLyricsForTrack(timeoutTrack);

    expect(result.status).toBe('not_found');
    expect(result.lines.length).toBe(0);
  });

  // Acceptance Test 5: Invalid Metadata Handled
  it('5. Handles invalid track metadata safely', async () => {
    const invalidTrack = {
      id: 'invalid-001',
      title: '',
      artist: '',
      album: '',
      duration: 0,
      artwork: '',
      audioUrl: '',
      genre: '',
    } as unknown as Track;

    const result = await lyricsService.getLyricsForTrack(invalidTrack);

    expect(result.status).toBe('error');
    expect(result.error).toContain('Invalid track metadata');
  });

  // Acceptance Test 6: Track Changes Clear Previous Lyrics
  it('6. AudioStore resets lyrics state immediately when track changes to prevent stale UI', async () => {
    const trackA: Track = {
      id: 'track-A',
      title: 'First Song',
      artist: 'Artist A',
      album: 'Album A',
      duration: 200,
      artwork: '',
      audioUrl: 'https://example.com/a.mp3',
      genre: 'Pop',
      lyrics: [{ time: 1.0, text: 'Song A line' }],
    };

    const trackB: Track = {
      id: 'track-B',
      title: 'Second Song',
      artist: 'Artist B',
      album: 'Album B',
      duration: 220,
      artwork: '',
      audioUrl: 'https://example.com/b.mp3',
      genre: 'Rock',
    };

    // Simulate play track A
    useAudioStore.setState({ currentTrack: trackA });
    await useAudioStore.getState().fetchLyricsForTrack(trackA);
    expect(useAudioStore.getState().lyricsState.trackId).toBe('track-A');
    expect(useAudioStore.getState().lyricsState.lines.length).toBe(1);

    // Switch to Track B
    useAudioStore.setState({ currentTrack: trackB });
    const fetchPromise = useAudioStore.getState().fetchLyricsForTrack(trackB);

    // Synchronously after calling fetchLyricsForTrack, previous lyrics MUST be wiped
    expect(useAudioStore.getState().lyricsState.trackId).toBe('track-B');
    expect(useAudioStore.getState().lyricsState.status).toBe('loading');
    expect(useAudioStore.getState().lyricsState.lines.length).toBe(0);

    await fetchPromise;
  });

  // Acceptance Test 7: API Failure Shows Useful Error
  it('7. Displays useful error when fetch throws in audio store', async () => {
    const errorTrack: Track = {
      id: 'track-err',
      title: 'Network Down Track',
      artist: 'Offline Band',
      album: 'No Wifi',
      duration: 180,
      artwork: '',
      audioUrl: 'https://example.com/err.mp3',
      genre: 'Grunge',
    };

    vi.spyOn(lyricsService, 'getLyricsForTrack').mockRejectedValueOnce(
      new Error('DNS resolution failed')
    );

    useAudioStore.setState({ currentTrack: errorTrack });
    await useAudioStore.getState().fetchLyricsForTrack(errorTrack);

    const state = useAudioStore.getState().lyricsState;
    expect(state.status).toBe('error');
    expect(state.error).toBe('DNS resolution failed');
  });

  // Acceptance Test 8: Retry Performs a New Request Bypassing Cache
  it('8. Retry forces a new request and clears previous cache', async () => {
    const retryTrack: Track = {
      id: 'track-retry-1',
      title: 'Retry Track',
      artist: 'Resilient Artist',
      album: 'Recovery',
      duration: 190,
      artwork: '',
      audioUrl: 'https://example.com/retry.mp3',
      genre: 'Rock',
    };

    // First attempt fails
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 503,
      headers: new Headers(),
      json: () => Promise.resolve({}),
    }));

    const firstResult = await lyricsService.getLyricsForTrack(retryTrack);
    expect(firstResult.status).toBe('not_found');

    // Second attempt on Retry succeeds
    const mockSuccessResponse = [
      {
        id: 777,
        trackName: 'Retry Track',
        artistName: 'Resilient Artist',
        duration: 190,
        syncedLyrics: '[00:02.00] Recovered lyrics line',
      },
    ];

    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/search')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: () => Promise.resolve(mockSuccessResponse),
        });
      }
      return Promise.resolve({ ok: false, status: 404, headers: new Headers(), json: () => Promise.resolve({}) });
    }));

    const retriedResult = await lyricsService.getLyricsForTrack(retryTrack, { forceRefresh: true });
    expect(retriedResult.status).toBe('loaded');
    expect(retriedResult.lines.length).toBe(1);
    expect(retriedResult.lines[0].text).toBe('Recovered lyrics line');
  });

  // Acceptance Test 9: Plain & Synchronized Lyrics Parsing Accuracy
  it('9. Correctly sanitizes movie/soundtrack titles and parses timestamps', () => {
    const rawTitle = 'Kesariya (From "Brahmastra") [Official Lyric Video]';
    const rawArtist = 'Pritam, Arijit Singh, Amitabh Bhattacharya';

    const cleanTitle = sanitizeSearchTitle(rawTitle);
    const primaryArtist = getPrimaryArtist(rawArtist);

    expect(cleanTitle).toBe('Kesariya');
    expect(primaryArtist).toBe('Pritam');

    const rawLrc = `
[ti:Kesariya]
[ar:Arijit Singh]
[00:15.30] Mujhko itna bataye koi
[00:20.80] Kaise tujhse dil na lagaye koi
`;

    const parsed = parseLrcLyrics(rawLrc);
    expect(parsed.lines.length).toBe(2);
    expect(parsed.lines[0].time).toBe(15.3);
    expect(parsed.lines[0].text).toBe('Mujhko itna bataye koi');
    expect(parsed.lines[1].time).toBe(20.8);
    expect(parsed.lines[1].text).toBe('Kaise tujhse dil na lagaye koi');
  });
});
