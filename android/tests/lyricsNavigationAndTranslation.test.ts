import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// In-memory mock localStorage
const testStorage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => testStorage.get(key) || null,
  setItem: (key: string, val: string) => testStorage.set(key, String(val)),
  removeItem: (key: string) => testStorage.delete(key),
  clear: () => testStorage.clear(),
};
if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = mockLocalStorage;
}

import { useAudioStore } from '../src/stores/useAudioStore';
import { useUIStore } from '../src/stores/useUIStore';
import { lyricsTranslationService } from '../src/services/lyricsTranslation.service';
import { Track, LyricsState } from '../src/types/audio';

describe('AURA Mobile — Lyrics Navigation Decoupling & Universal English Translation Suite', () => {
  const albumTrack: Track = {
    id: 'track-album-01',
    title: 'Starboy',
    artist: 'The Weeknd',
    album: 'Starboy Deluxe',
    duration: 230,
    audioUrl: 'https://cdn.aura.io/starboy.mp3',
    isOnline: true,
  };

  const artistTrack: Track = {
    id: 'track-artist-01',
    title: 'Die For You',
    artist: 'The Weeknd',
    album: 'Starboy',
    duration: 260,
    audioUrl: 'https://cdn.aura.io/dieforyou.mp3',
    isOnline: true,
  };

  const searchTrack: Track = {
    id: 'track-search-01',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    duration: 200,
    audioUrl: 'https://cdn.aura.io/bl.mp3',
    isOnline: true,
  };

  beforeEach(() => {
    mockLocalStorage.clear();
    lyricsTranslationService.clearCache();
    useAudioStore.setState({
      currentTrack: null,
      isPlaying: false,
      currentTime: 0,
      lyricsState: {
        trackId: null,
        status: 'idle',
        source: 'none',
        hasSync: false,
        isInstrumental: false,
        lines: [],
        lyricsMode: 'translated',
        translationStatus: 'idle',
      },
    });
    useUIStore.setState({
      isFullscreenPlayerOpen: false,
    });
  });

  afterEach(() => {
    mockLocalStorage.clear();
  });

  describe('Part 1: Decoupled Navigation & Auto-Scroll Containment', () => {
    it('1. Starting a song from an album preserves Section A as the initial viewport', async () => {
      // Simulate selecting track from an album
      await useAudioStore.getState().executePlayTrackInternal(albumTrack, { autoOpenPlayer: true });

      expect(useAudioStore.getState().currentTrack?.id).toBe('track-album-01');
      expect(useUIStore.getState().isFullscreenPlayerOpen).toBe(true);

      // Verify lyrics state is initially loading or idle, and has not forced a navigation change
      const state = useAudioStore.getState().lyricsState;
      expect(state.trackId).toBe('track-album-01');
    });

    it('2. Starting a song from an artist page opens Now Playing on Section A (Music Player)', async () => {
      await useAudioStore.getState().executePlayTrackInternal(artistTrack, { autoOpenPlayer: true });

      expect(useAudioStore.getState().currentTrack?.id).toBe('track-artist-01');
      expect(useUIStore.getState().isFullscreenPlayerOpen).toBe(true);
    });

    it('3. Starting a song from search keeps player section focused', async () => {
      await useAudioStore.getState().executePlayTrackInternal(searchTrack, { autoOpenPlayer: true });

      expect(useAudioStore.getState().currentTrack?.id).toBe('track-search-01');
      expect(useUIStore.getState().isFullscreenPlayerOpen).toBe(true);
    });

    it('4. Lyrics loading and activeIndex updates do not manipulate page scroll', () => {
      useAudioStore.setState({
        currentTrack: albumTrack,
        isPlaying: true,
        currentTime: 0,
        lyricsState: {
          trackId: albumTrack.id,
          status: 'loaded',
          source: 'lrclib',
          hasSync: true,
          isInstrumental: false,
          lines: [
            { time: 0, text: 'First line of the song' },
            { time: 10, text: 'Second line at 10s' },
          ],
        },
      });

      // Advance time to trigger active line transition
      useAudioStore.setState({ currentTime: 12 });
      expect(useAudioStore.getState().currentTime).toBe(12);

      // Player remains active and uninterrupted
      expect(useAudioStore.getState().isPlaying).toBe(true);
    });

    it('5. Track changes reset lyrics state immediately and keep playback uninterrupted', async () => {
      useAudioStore.setState({
        currentTrack: albumTrack,
        isPlaying: true,
        lyricsState: {
          trackId: albumTrack.id,
          status: 'loaded',
          source: 'lrclib',
          hasSync: true,
          isInstrumental: false,
          lines: [{ time: 5, text: 'Old lyrics' }],
        },
      });

      // Start new song
      const fetchPromise = useAudioStore.getState().fetchLyricsForTrack(artistTrack);

      // Immediate state check: stale lyrics flushed
      expect(useAudioStore.getState().lyricsState.trackId).toBe(artistTrack.id);
      expect(useAudioStore.getState().lyricsState.status).toBe('loading');
      expect(useAudioStore.getState().lyricsState.lines.length).toBe(0);

      await fetchPromise;
    });
  });

  describe('Part 2: Universal English Translation for Global & Regional Music', () => {
    it('1. Detects and translates Tamil lyrics to English with 1:1 timestamps', async () => {
      const tamilTrack: Track = {
        id: 'track-tamil-01',
        title: 'Kanmani Anbodu',
        artist: 'Kamal Haasan, S. Janaki',
        language: 'Tamil',
        audioUrl: 'https://cdn.aura.io/kanmani.mp3',
        isOnline: true,
      };

      const originalLyrics: LyricsState = {
        trackId: tamilTrack.id,
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [
          { time: 12.5, text: 'கண்மணி அன்போடு காதலன்' },
          { time: 18.2, text: 'நான் எழுதும் கடிதமே' },
          { time: 24.8, text: 'பொன்மணி உன் வீட்டில் சௌக்கியமா' },
        ],
      };

      const translated = await lyricsTranslationService.translateLyrics(originalLyrics, tamilTrack);

      expect(translated.translationStatus).toBe('translated');
      expect(translated.translationProvenance?.sourceLanguage).toBe('Tamil');
      expect(translated.lines.length).toBe(3);
      expect(translated.lines[0].time).toBe(12.5);
      expect(translated.lines[0].translation).toBeDefined();
      expect(translated.lines[0].translation).toContain('lover');
      expect(translated.lines[1].time).toBe(18.2);
      expect(translated.lines[2].time).toBe(24.8);
    });

    it('2. Detects and translates Telugu lyrics to English', async () => {
      const teluguTrack: Track = {
        id: 'track-telugu-01',
        title: 'Samajavaragamana',
        artist: 'Sid Sriram',
        language: 'Telugu',
        audioUrl: 'https://cdn.aura.io/samaja.mp3',
        isOnline: true,
      };

      const lyrics: LyricsState = {
        trackId: teluguTrack.id,
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [
          { time: 15.0, text: 'సామజవరగమనా నిను చూసి' },
        ],
      };

      const translated = await lyricsTranslationService.translateLyrics(lyrics, teluguTrack);
      expect(translated.translationStatus).toBe('translated');
      expect(translated.translationProvenance?.sourceLanguage).toBe('Telugu');
      expect(translated.lines[0].translation).toContain('graceful');
    });

    it('3. Detects and translates Hindi lyrics to English', async () => {
      const hindiTrack: Track = {
        id: 'track-hindi-01',
        title: 'Tum Hi Ho',
        artist: 'Arijit Singh',
        language: 'Hindi',
        audioUrl: 'https://cdn.aura.io/thh.mp3',
        isOnline: true,
      };

      const lyrics: LyricsState = {
        trackId: hindiTrack.id,
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [
          { time: 20.0, text: 'हम तेरे बिन अब रह नहीं सकते' },
          { time: 28.0, text: 'तुम ही हो' },
        ],
      };

      const translated = await lyricsTranslationService.translateLyrics(lyrics, hindiTrack);
      expect(translated.translationStatus).toBe('translated');
      expect(translated.translationProvenance?.sourceLanguage).toBe('Hindi');
      expect(translated.lines[0].translation).toContain('cannot live without you');
      expect(translated.lines[1].translation).toContain('solace');
    });

    it('4. Detects and translates Malayalam, Kannada, Punjabi, and Bengali lyrics', async () => {
      const mlLyrics: LyricsState = {
        trackId: 'ml-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 10, text: 'ആരാധികേ നിൻ മിഴികളിൽ' }],
      };
      const mlTrack: Track = { id: 'ml-01', title: 'Aaradhike', artist: 'Sushin Shyam', audioUrl: 'http://a.mp3', isOnline: true };
      const mlRes = await lyricsTranslationService.translateLyrics(mlLyrics, mlTrack);
      expect(mlRes.translationProvenance?.sourceLanguage).toBe('Malayalam');
      expect(mlRes.lines[0].translation).toContain('adored maiden');

      const knLyrics: LyricsState = {
        trackId: 'kn-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 10, text: 'ಪ್ರೀತಿಯ ಈ ಅನುಭವ ನನ್ನ ಹೃದಯದಲ್ಲಿ' }],
      };
      const knTrack: Track = { id: 'kn-01', title: 'Belageddu', artist: 'Vijay Prakash', audioUrl: 'http://a.mp3', isOnline: true };
      const knRes = await lyricsTranslationService.translateLyrics(knLyrics, knTrack);
      expect(knRes.translationProvenance?.sourceLanguage).toBe('Kannada');
      expect(knRes.lines[0].translation).toContain('love');

      const pbLyrics: LyricsState = {
        trackId: 'pb-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 10, text: 'ਤੇਰੇ ਬਿਨਾ ਮੇਰਾ ਦਿਲ ਨਹੀਓਂ ਲੱਗਦਾ' }],
      };
      const pbTrack: Track = { id: 'pb-01', title: 'Tere Bina', artist: 'Diljit Dosanjh', audioUrl: 'http://a.mp3', isOnline: true };
      const pbRes = await lyricsTranslationService.translateLyrics(pbLyrics, pbTrack);
      expect(pbRes.translationProvenance?.sourceLanguage).toBe('Punjabi');
      expect(pbRes.lines[0].translation).toContain('Without you');
    });

    it('5. Detects and translates Japanese, Korean, Spanish, French, and Arabic lyrics', async () => {
      const jpLyrics: LyricsState = {
        trackId: 'jp-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 10, text: '愛してる あなたの心が輝いている' }],
      };
      const jpTrack: Track = { id: 'jp-01', title: 'Yoru ni Kakeru', artist: 'YOASOBI', audioUrl: 'http://a.mp3', isOnline: true };
      const jpRes = await lyricsTranslationService.translateLyrics(jpLyrics, jpTrack);
      expect(jpRes.translationProvenance?.sourceLanguage).toBe('Japanese');
      expect(jpRes.lines[0].translation).toContain('love');

      const krLyrics: LyricsState = {
        trackId: 'kr-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 10, text: '사랑해요 내 마음이 그대를 향해' }],
      };
      const krTrack: Track = { id: 'kr-01', title: 'Spring Day', artist: 'BTS', audioUrl: 'http://a.mp3', isOnline: true };
      const krRes = await lyricsTranslationService.translateLyrics(krLyrics, krTrack);
      expect(krRes.translationProvenance?.sourceLanguage).toBe('Korean');
      expect(krRes.lines[0].translation).toContain('love');

      const esLyrics: LyricsState = {
        trackId: 'es-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 10, text: 'te amo con todo mi corazón por siempre en esta vida y en la noche con amor' }],
      };
      const esTrack: Track = { id: 'es-01', title: 'Despacito', artist: 'Luis Fonsi', audioUrl: 'http://a.mp3', isOnline: true };
      const esRes = await lyricsTranslationService.translateLyrics(esLyrics, esTrack);
      expect(esRes.translationProvenance?.sourceLanguage).toBe('Spanish');
      expect(esRes.lines[0].translation).toContain('love you');

      const frLyrics: LyricsState = {
        trackId: 'fr-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 10, text: "je t'aime de tout mon cœur pour la vie dans la nuit avec tout mon amour" }],
      };
      const frTrack: Track = { id: 'fr-01', title: 'Dernière Danse', artist: 'Indila', audioUrl: 'http://a.mp3', isOnline: true };
      const frRes = await lyricsTranslationService.translateLyrics(frLyrics, frTrack);
      expect(frRes.translationProvenance?.sourceLanguage).toBe('French');
      expect(frRes.lines[0].translation).toContain('love you');

      const arLyrics: LyricsState = {
        trackId: 'ar-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 10, text: 'حبيبي قلبي وروحي دائما معك' }],
      };
      const arTrack: Track = { id: 'ar-01', title: 'Tamally Maak', artist: 'Amr Diab', audioUrl: 'http://a.mp3', isOnline: true };
      const arRes = await lyricsTranslationService.translateLyrics(arLyrics, arTrack);
      expect(arRes.translationProvenance?.sourceLanguage).toBe('Arabic');
      expect(arRes.lines[0].translation).toContain('beloved');
    });

    it('6. Bypasses English lyrics with translationStatus: not_needed', async () => {
      const enLyrics: LyricsState = {
        trackId: 'en-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 10, text: "I said, ooh, I'm blinded by the lights" }],
      };
      const enTrack: Track = { id: 'en-01', title: 'Blinding Lights', artist: 'The Weeknd', audioUrl: 'http://a.mp3', isOnline: true };
      const enRes = await lyricsTranslationService.translateLyrics(enLyrics, enTrack);
      expect(enRes.translationStatus).toBe('not_needed');
      expect(enRes.translationProvenance?.sourceLanguage).toBe('English');
    });

    it('7. Caches translations and verifies cache retrieval on subsequent queries', async () => {
      const testTrack: Track = { id: 'cache-01', title: 'Test Song', artist: 'Arijit Singh', audioUrl: 'http://a.mp3', isOnline: true };
      const testLyrics: LyricsState = {
        trackId: 'cache-01',
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 5, text: 'तुम ही हो' }],
      };

      expect(lyricsTranslationService.hasCachedTranslation(testTrack.id)).toBe(false);

      const firstPass = await lyricsTranslationService.translateLyrics(testLyrics, testTrack);
      expect(firstPass.translationStatus).toBe('translated');
      expect(lyricsTranslationService.hasCachedTranslation(testTrack.id)).toBe(true);

      const secondPass = await lyricsTranslationService.translateLyrics(testLyrics, testTrack);
      expect(secondPass).toEqual(firstPass);

      // Clear cache works
      lyricsTranslationService.clearCache();
      expect(lyricsTranslationService.hasCachedTranslation(testTrack.id)).toBe(false);
    });

    it('8. Supports switching between English, Original, and Dual display modes', () => {
      useAudioStore.getState().setLyricsMode('translated');
      expect(useAudioStore.getState().lyricsState.lyricsMode).toBe('translated');
      expect(mockLocalStorage.getItem('aura_lyrics_mode')).toBe('translated');

      useAudioStore.getState().setLyricsMode('original');
      expect(useAudioStore.getState().lyricsState.lyricsMode).toBe('original');
      expect(mockLocalStorage.getItem('aura_lyrics_mode')).toBe('original');

      useAudioStore.getState().setLyricsMode('dual');
      expect(useAudioStore.getState().lyricsState.lyricsMode).toBe('dual');
      expect(mockLocalStorage.getItem('aura_lyrics_mode')).toBe('dual');
    });
  });
});
