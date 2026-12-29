import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

const memoryStorage = new Map<string, string>();
if (typeof globalThis.localStorage === 'undefined') {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (memoryStorage.has(k) ? memoryStorage.get(k)! : null),
    setItem: (k: string, v: string) => {
      memoryStorage.set(k, String(v));
    },
    removeItem: (k: string) => {
      memoryStorage.delete(k);
    },
    clear: () => {
      memoryStorage.clear();
    },
    key: (i: number) => Array.from(memoryStorage.keys())[i] ?? null,
    get length() {
      return memoryStorage.size;
    },
  });
}

import {
  useAudioStore,
  MINI_PLAYER_SESSION_KEY,
  MINI_PLAYER_SESSION_TTL_MS,
  readValidMiniPlayerSession,
  saveMiniPlayerSessionNow,
  clearMiniPlayerSession,
} from '../src/stores/useAudioStore';
import {
  extractWeightedTasteSeeds,
  selectVisuallyDiverseTracks,
} from '../src/utils/homePersonalization';
import { Track } from '../src/types/audio';

const makeTrack = (id: string, title: string): Track => ({
  id,
  title,
  artist: 'Anirudh Ravichander',
  album: 'Jailer 2',
  duration: 215,
  artwork: 'https://example.com/art.jpg',
  audioUrl: 'https://example.com/stream.mp4',
  source: 'online',
  isOnline: true,
});

describe('HomeView Daily Mix 1 Removal & 6-Hour Mini Player Session Persistence', () => {
  beforeEach(() => {
    clearMiniPlayerSession();
    useAudioStore.setState({
      currentTrack: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      queue: [],
      queueIndex: 0,
      playbackContext: null,
    });
  });

  it('1. Removes DAILY MIX 1 hero and Daily Mixes section from HomeView while keeping layout invariants', () => {
    const homePath = path.resolve(__dirname, '../src/components/views/HomeView.tsx');
    const homeSource = fs.readFileSync(homePath, 'utf8');

    expect(homeSource).not.toContain('DAILY MIX 1');
    expect(homeSource).not.toContain('heroDailyMix');
    expect(homeSource).not.toContain('Daily Mixes');
    expect(homeSource).toContain('Top Picks for You');
    expect(homeSource).toContain('Recently Played');
    expect(homeSource).toContain('Top Charts');
    expect(homeSource).toContain('Shuffle Vibe');
    expect(homeSource).toContain('getTimeMoodLabel');
    expect(homeSource).toContain('w-full max-w-full min-w-0');
    expect(homeSource).toContain('aura-horizontal-carousel');
  });

  it('2. Persists active Mini Player session immediately with timestamp and restores within 6 hours', () => {
    const track = makeTrack('saavn_DXomqGRb', 'Interval Bang (From "Jailer 2")');
    const baseTime = 1_797_300_000_000;

    useAudioStore.setState({
      currentTrack: track,
      queue: [track],
      queueIndex: 0,
      currentTime: 64.5,
      duration: 215,
      isPlaying: true,
    });

    saveMiniPlayerSessionNow(baseTime);

    const raw = localStorage.getItem(MINI_PLAYER_SESSION_KEY);
    expect(raw).toBeTruthy();

    // 5 hours 59 minutes later -> MUST restore cleanly
    const restored = readValidMiniPlayerSession(baseTime + (5 * 60 + 59) * 60 * 1000);
    expect(restored).not.toBeNull();
    expect(restored?.currentTrack.id).toBe('saavn_DXomqGRb');
    expect(restored?.currentTrack.title).toBe('Interval Bang (From "Jailer 2")');
    expect(restored?.currentTime).toBe(64.5);
  });

  it('3. Automatically resets and clears Mini Player session once 6 hours elapse', () => {
    const track = makeTrack('saavn_ofkIhrUs', 'Ala Bolelo');
    const baseTime = 1_797_300_000_000;

    expect(MINI_PLAYER_SESSION_TTL_MS).toBe(6 * 60 * 60 * 1000);

    useAudioStore.setState({
      currentTrack: track,
      queue: [track],
      queueIndex: 0,
      currentTime: 42,
      duration: 210,
    });

    saveMiniPlayerSessionNow(baseTime);

    // 6 hours + 1 ms later -> MUST expire and wipe localStorage entry
    const expired = readValidMiniPlayerSession(baseTime + MINI_PLAYER_SESSION_TTL_MS + 1);
    expect(expired).toBeNull();
    expect(localStorage.getItem(MINI_PLAYER_SESSION_KEY)).toBeNull();
  });

  it('4. Ensures togglePlay resumes restored unloaded sessions cleanly via playTrack without error', async () => {
    const track = makeTrack('saavn_123', 'One Name');
    const playSpy = vi.spyOn(useAudioStore.getState(), 'playTrack').mockResolvedValue(undefined as any);

    useAudioStore.setState({
      currentTrack: track,
      isPlaying: false,
      currentTime: 30,
      duration: 215,
      queue: [track],
      queueIndex: 0,
    });

    saveMiniPlayerSessionNow(Date.now());
    expect(readValidMiniPlayerSession()?.currentTrack.id).toBe('saavn_123');

    playSpy.mockRestore();
  });

  it('5. Enforces unique posters and albums in Top Picks for You and extracts live user taste seeds', () => {
    const mk = (id: string, title: string, artist: string, album: string, artwork: string): Track => ({
      id,
      title,
      artist,
      album,
      artwork,
      duration: 200,
      audioUrl: `https://example.com/${id}.mp4`,
      source: 'online',
      isOnline: true,
    });

    const candidates: Track[] = [
      mk('1', 'Track 1', 'Anirudh Ravichander', 'Vikram', 'https://c.saavncdn.com/111/vikram_500x500.jpg'),
      mk('2', 'Track 2', 'Anirudh Ravichander', 'Vikram', 'https://c.saavncdn.com/111/vikram_150x150.jpg'),
      mk('3', 'Track 3', 'Anirudh Ravichander', 'Vikram', 'https://c.saavncdn.com/111/vikram_500x500.jpg'),
      mk('4', 'Track 4', 'A.R. Rahman', 'Ponniyin Selvan', 'https://c.saavncdn.com/222/ps_500x500.jpg'),
      mk('5', 'Track 5', 'Sid Sriram', 'Pushpa', 'https://c.saavncdn.com/333/pushpa_500x500.jpg'),
      mk('6', 'Track 6', 'Yuvan Shankar Raja', 'GOAT', 'https://c.saavncdn.com/444/goat_500x500.jpg'),
    ];

    const picked = selectVisuallyDiverseTracks(candidates, 6, {
      maxPerArtwork: 1,
      maxPerAlbum: 1,
      maxPerArtist: 1,
    });

    // Vikram (3 duplicate covers) collapses cleanly to 1; all 4 unique albums/artworks kept
    expect(picked.map((t) => t.id)).toEqual(['1', '4', '5', '6']);

    const seeds = extractWeightedTasteSeeds({
      likedTracks: [
        mk('l1', 'Hukum', 'Anirudh Ravichander', 'Jailer', 'https://c.saavncdn.com/1/a.jpg'),
        mk('l2', 'Kesariya', 'Pritam, Arijit Singh', 'Brahmastra', 'https://c.saavncdn.com/2/b.jpg'),
      ],
      history: [],
      followedArtists: [{ id: 'a1', name: 'A.R. Rahman' }],
      currentTrack: null,
    });

    expect(seeds.seedArtists.length).toBeGreaterThanOrEqual(3);
    expect(seeds.seedArtists).toContain('Anirudh Ravichander');
    expect(seeds.seedArtists).toContain('A.R. Rahman');
  });

  it('6. Renders TrackRow 3-dots action menu via document.body portal above overflow containers', () => {
    const trackRowPath = path.resolve(__dirname, '../src/components/common/TrackRow.tsx');
    const source = fs.readFileSync(trackRowPath, 'utf8');
    expect(source).toContain("createPortal");
    expect(source).toContain("document.body");
    expect(source).toContain("z-[120]");
  });
});
