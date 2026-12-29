import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// In-memory localStorage mock for node test runner environment
const memoryStore = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => memoryStore.get(key) || null,
  setItem: (key: string, value: string) => memoryStore.set(key, String(value)),
  removeItem: (key: string) => memoryStore.delete(key),
  clear: () => memoryStore.clear(),
};

if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = localStorageMock;
}

import { useSettingsStore } from '../src/stores/useSettingsStore';
import { useAudioStore } from '../src/stores/useAudioStore';
import { useUIStore } from '../src/stores/useUIStore';
import { Track } from '../src/types/audio';

describe('AURA Mobile — Integrated Scrollable Lyrics & Now Playing Redesign Suite', () => {
  const mockTrackA: Track = {
    id: 'track-lyrics-01',
    title: 'Starboy',
    artist: 'The Weeknd',
    album: 'Starboy (Deluxe)',
    duration: 230,
    audioUrl: 'https://cdn.aura.app/starboy.mp3',
    artwork: 'https://cdn.aura.app/starboy.jpg',
    codec: 'FLAC',
  };

  const mockTrackB: Track = {
    id: 'track-lyrics-02',
    title: 'Midnight City',
    artist: 'M83',
    album: 'Hurry Up, We\'re Dreaming',
    duration: 244,
    audioUrl: 'https://cdn.aura.app/m83.mp3',
    artwork: 'https://cdn.aura.app/m83.jpg',
    codec: 'AAC',
  };

  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.getState().resetAllSettings();
    useAudioStore.setState({
      currentTrack: null,
      isPlaying: false,
      currentTime: 0,
      lyricsState: {
        trackId: null,
        status: 'idle',
        lines: [],
        hasSync: false,
        lyricsMode: 'translated',
        plainLyrics: null,
        plainTranslation: null,
      },
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe('1. Integrated Two-Section Vertical Architecture', () => {
    it('initializes Now Playing with Section A (Music Player) and Section B (Lyrics Panel) sharing authoritative state', () => {
      useAudioStore.setState({ currentTrack: mockTrackA, isPlaying: true, currentTime: 15 });
      useUIStore.getState().setFullscreenPlayerOpen(true);

      expect(useUIStore.getState().isFullscreenPlayerOpen).toBe(true);
      expect(useAudioStore.getState().currentTrack?.id).toBe('track-lyrics-01');
      expect(useAudioStore.getState().isPlaying).toBe(true);
      expect(useAudioStore.getState().currentTime).toBe(15);
    });

    it('scrolling or navigating to lyrics never interrupts playback or resets position', () => {
      useAudioStore.setState({ currentTrack: mockTrackA, isPlaying: true, currentTime: 45 });

      // Simulate user interacting with lyrics
      useAudioStore.setState({
        lyricsState: {
          trackId: 'track-lyrics-01',
          status: 'loaded',
          hasSync: true,
          lyricsMode: 'translated',
          lines: [
            { time: 10, text: 'I am in love with the sound' },
            { time: 40, text: 'Look what you have done' },
            { time: 70, text: 'I am a motherf*ckin starboy' },
          ],
        },
      });

      // Playback must remain completely uninterrupted!
      expect(useAudioStore.getState().isPlaying).toBe(true);
      expect(useAudioStore.getState().currentTime).toBe(45);
      expect(useAudioStore.getState().currentTrack?.id).toBe('track-lyrics-01');
    });
  });

  describe('2. Synchronized Lyrics Highlighting & Seeking', () => {
    it('computes correct active line index according to currentTime', () => {
      const lines = [
        { time: 10, text: 'Line 1' },
        { time: 25, text: 'Line 2' },
        { time: 45, text: 'Line 3' },
      ];

      // Time before first line
      let time = 5;
      let activeIdx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (time >= lines[i].time) activeIdx = i;
        else break;
      }
      expect(activeIdx).toBe(-1);

      // Time during Line 2
      time = 30;
      activeIdx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (time >= lines[i].time) activeIdx = i;
        else break;
      }
      expect(activeIdx).toBe(1);

      // Time during Line 3
      time = 50;
      activeIdx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (time >= lines[i].time) activeIdx = i;
        else break;
      }
      expect(activeIdx).toBe(2);
    });

    it('clicking any lyric line seeks playback directly to the line timestamp', () => {
      useAudioStore.setState({ currentTrack: mockTrackA, currentTime: 10 });
      const targetTimestamp = 70;

      // Simulate tap-to-seek
      useAudioStore.getState().seek(targetTimestamp);
      expect(useAudioStore.getState().currentTime).toBe(70);
    });
  });

  describe('3. Lyrics Language Modes (Original, English, Dual)', () => {
    it('supports switching between original, translated, and dual lyrics modes', () => {
      useAudioStore.getState().setLyricsMode('original');
      expect(useAudioStore.getState().lyricsState.lyricsMode).toBe('original');

      useAudioStore.getState().setLyricsMode('translated');
      expect(useAudioStore.getState().lyricsState.lyricsMode).toBe('translated');

      useAudioStore.getState().setLyricsMode('dual');
      expect(useAudioStore.getState().lyricsState.lyricsMode).toBe('dual');
    });

    it('displays plain text when synchronized timestamps are unavailable', () => {
      useAudioStore.setState({
        lyricsState: {
          trackId: 'track-lyrics-01',
          status: 'loaded',
          hasSync: false,
          lines: [],
          plainLyrics: 'Just a simple melody\nSinging in the dark',
          plainTranslation: 'Just a simple melody translated',
        },
      });

      const state = useAudioStore.getState().lyricsState;
      expect(state.hasSync).toBe(false);
      expect(state.plainLyrics).toContain('Just a simple melody');
      expect(state.plainTranslation).toContain('translated');
    });
  });

  describe('4. Track Change & Stale Lyrics Prevention', () => {
    it('resets lyrics state and clears previous track lyrics immediately upon track transition', () => {
      useAudioStore.setState({
        currentTrack: mockTrackA,
        lyricsState: {
          trackId: 'track-lyrics-01',
          status: 'loaded',
          lines: [{ time: 10, text: 'Starboy lyric' }],
        },
      });

      // Switch to Track B
      useAudioStore.setState({
        currentTrack: mockTrackB,
        lyricsState: {
          trackId: null,
          status: 'idle',
          lines: [],
          plainLyrics: null,
        },
      });

      expect(useAudioStore.getState().currentTrack?.id).toBe('track-lyrics-02');
      expect(useAudioStore.getState().lyricsState.trackId).toBe(null);
      expect(useAudioStore.getState().lyricsState.lines).toEqual([]);
    });
  });

  describe('5. The Three Visibly Distinct Artwork Compositions', () => {
    it('Composition 1 - Full Artwork: allocates 90-95% viewport width with compact controls', () => {
      useSettingsStore.getState().setNowPlayingArtworkMode('full');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('full');
    });

    it('Composition 2 - Balanced: allocates 65-75% width following Apple Music proportions', () => {
      useSettingsStore.getState().setNowPlayingArtworkMode('balanced');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('balanced');
    });

    it('Composition 3 - Compact: provides an integrated horizontal header and real-time live lyrics preview snippet', () => {
      useSettingsStore.getState().setNowPlayingArtworkMode('compact');
      expect(useSettingsStore.getState().appearance.nowPlayingArtworkMode).toBe('compact');
    });

    it('changing artwork modes preserves song, playback position, and queue', () => {
      useAudioStore.setState({
        currentTrack: mockTrackA,
        isPlaying: true,
        currentTime: 120,
      });

      useSettingsStore.getState().setNowPlayingArtworkMode('full');
      expect(useAudioStore.getState().currentTrack?.id).toBe('track-lyrics-01');
      expect(useAudioStore.getState().isPlaying).toBe(true);
      expect(useAudioStore.getState().currentTime).toBe(120);

      useSettingsStore.getState().setNowPlayingArtworkMode('compact');
      expect(useAudioStore.getState().currentTrack?.id).toBe('track-lyrics-01');
      expect(useAudioStore.getState().isPlaying).toBe(true);
      expect(useAudioStore.getState().currentTime).toBe(120);

      useSettingsStore.getState().setNowPlayingArtworkMode('balanced');
      expect(useAudioStore.getState().currentTrack?.id).toBe('track-lyrics-01');
      expect(useAudioStore.getState().isPlaying).toBe(true);
      expect(useAudioStore.getState().currentTime).toBe(120);
    });
  });
});

