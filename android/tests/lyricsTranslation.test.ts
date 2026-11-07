import { describe, it, expect, vi, beforeEach } from 'vitest';
import { lyricsTranslationService } from '../src/services/lyricsTranslation.service';
import { useAudioStore } from '../src/stores/useAudioStore';
import { Track, LyricsState, LyricsLine } from '../src/types/audio';

const mockLocalStorage = new Map<string, string>();
const fakeLocalStorage = {
  getItem: (key: string) => mockLocalStorage.get(key) || null,
  setItem: (key: string, val: string) => mockLocalStorage.set(key, String(val)),
  removeItem: (key: string) => mockLocalStorage.delete(key),
  clear: () => mockLocalStorage.clear(),
};
(globalThis as any).localStorage = fakeLocalStorage;

describe('AURA Universal English Lyrics Translation Pipeline', () => {
  beforeEach(() => {
    lyricsTranslationService.clearCache();
    fakeLocalStorage.clear();
  });

  describe('1. Source Language Detection via Unicode Scripts & Metadata', () => {
    it('detects Tamil lyrics via Unicode script range', () => {
      const tamilSample = 'கண்மணி அன்போடு காதலன் நான் எழுதும் கடிதமே\nபொன்மணி உன் வீட்டில் சௌக்கியமா';
      const result = lyricsTranslationService.detectSourceLanguage(tamilSample);
      expect(result.language).toBe('Tamil');
      expect(result.isEnglish).toBe(false);
      expect(result.confidence).toBeGreaterThan(0.7);
    });

    it('detects Telugu lyrics via Unicode script range', () => {
      const teluguSample = 'సామజవరగమనా నిను చూసి ఆగలేనమ్మా\nనీ సుందర రూపం నా కన్నుల్లో నిండిపోయింది';
      const result = lyricsTranslationService.detectSourceLanguage(teluguSample);
      expect(result.language).toBe('Telugu');
      expect(result.isEnglish).toBe(false);
    });

    it('detects Hindi (Devanagari) lyrics via Unicode script range', () => {
      const hindiSample = 'हम तेरे बिन अब रह नहीं सकते\nतेरे बिना क्या वजूद मेरा';
      const result = lyricsTranslationService.detectSourceLanguage(hindiSample);
      expect(result.language).toBe('Hindi');
      expect(result.isEnglish).toBe(false);
    });

    it('detects Malayalam, Kannada, Punjabi, Japanese, Korean, and Arabic scripts accurately', () => {
      expect(lyricsTranslationService.detectSourceLanguage('ആരാധികേ നിൻ മിഴികളിൽ').language).toBe('Malayalam');
      expect(lyricsTranslationService.detectSourceLanguage('ಪ್ರೀತಿಯ ಈ ಅನುಭವ ನನ್ನ ಹೃದಯದಲ್ಲಿ').language).toBe('Kannada');
      expect(lyricsTranslationService.detectSourceLanguage('ਤੇਰੇ ਬਿਨਾ ਮੇਰਾ ਦਿਲ ਨਹੀਓਂ ਲੱਗਦਾ').language).toBe('Punjabi');
      expect(lyricsTranslationService.detectSourceLanguage('愛してる あなたの心が輝いている').language).toBe('Japanese');
      expect(lyricsTranslationService.detectSourceLanguage('사랑해요 내 마음이 그대를 향해').language).toBe('Korean');
      expect(lyricsTranslationService.detectSourceLanguage('حبيبي قلبي وروحي دائما معك').language).toBe('Arabic');
    });

    it('detects Spanish and French in Latin script', () => {
      const spanishSample = 'te amo con todo mi corazón por siempre en esta vida y en la noche con amor';
      expect(lyricsTranslationService.detectSourceLanguage(spanishSample).language).toBe('Spanish');

      const frenchSample = 'je t\'aime de tout mon cœur pour la vie dans la nuit avec tout mon amour';
      expect(lyricsTranslationService.detectSourceLanguage(frenchSample).language).toBe('French');
    });

    it('detects English lyrics and flags isEnglish as true', () => {
      const englishSample = 'I see your face in my dreams tonight\nYou will always be my only love in this world';
      const result = lyricsTranslationService.detectSourceLanguage(englishSample);
      expect(result.isEnglish).toBe(true);
      expect(result.language).toBe('English');
    });
  });

  describe('2. English Bypass & Resource Optimization', () => {
    it('bypasses translation if original lyrics are English without triggering unnecessary translation requests', async () => {
      const mockTrack: Track = {
        id: 'track_blinding_lights',
        title: 'Blinding Lights',
        artist: 'The Weeknd',
        audioUrl: 'https://cdn.aura.io/bl.mp3',
        isOnline: true,
      };

      const originalLyricsState: LyricsState = {
        trackId: mockTrack.id,
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [
          { time: 10.5, text: "I've been on my own for long enough" },
          { time: 15.2, text: "Maybe you can show me how to love, maybe" },
        ],
      };

      const result = await lyricsTranslationService.translateLyrics(originalLyricsState, mockTrack);

      expect(result.translationStatus).toBe('not_needed');
      expect(result.translationProvenance?.sourceLanguage).toBe('English');
      // Original lines remain untouched
      expect(result.lines[0].text).toBe("I've been on my own for long enough");
    });
  });

  describe('3. Synchronized LRC Timestamps & Line-by-Line Alignment', () => {
    it('preserves exact playback timestamps when translating non-English synced lyrics', async () => {
      const mockTrack: Track = {
        id: 'track_kanmani',
        title: 'Kanmani Anbodu',
        artist: 'Kamal Haasan',
        language: 'Tamil',
        audioUrl: 'https://cdn.aura.io/kanmani.mp3',
        isOnline: true,
      };

      const syncedLyricsState: LyricsState = {
        trackId: mockTrack.id,
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [
          { time: 12.45, text: 'கண்மணி அன்போடு காதலன்' },
          { time: 18.2, text: 'நான் எழுதும் கடிதமே' },
          { time: 24.85, text: 'பொன்மணி உன் வீட்டில் சௌக்கியமா' },
        ],
      };

      const result = await lyricsTranslationService.translateLyrics(syncedLyricsState, mockTrack);

      expect(result.translationStatus).toBe('translated');
      expect(result.lines.length).toBe(3);

      // Timestamps must exactly match original line timestamps
      expect(result.lines[0].time).toBe(12.45);
      expect(result.lines[1].time).toBe(18.2);
      expect(result.lines[2].time).toBe(24.85);

      // Both original and aligned translation must be available
      expect(result.lines[0].text).toBe('கண்மணி அன்போடு காதலன்');
      expect(result.lines[0].translation).toBeDefined();
      expect(result.lines[0].translation).toContain('lover');
      expect(result.translationProvenance?.isSynchronized).toBe(true);
    });
  });

  describe('4. Translation Caching & Hash Invalidation', () => {
    it('caches successful translations and retrieves from cache on identical request', async () => {
      const mockTrack: Track = {
        id: 'track_tum_hi_ho',
        title: 'Tum Hi Ho',
        artist: 'Arijit Singh',
        language: 'Hindi',
        audioUrl: 'https://cdn.aura.io/thh.mp3',
        isOnline: true,
      };

      const lyricsState: LyricsState = {
        trackId: mockTrack.id,
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 5.0, text: 'तुम ही हो' }],
      };

      const firstPass = await lyricsTranslationService.translateLyrics(lyricsState, mockTrack);
      expect(firstPass.translationStatus).toBe('translated');

      const secondPass = await lyricsTranslationService.translateLyrics(lyricsState, mockTrack);
      expect(secondPass).toEqual(firstPass);
    });

    it('invalidates cache if original lyrics text changes for the same track ID', async () => {
      const mockTrack: Track = {
        id: 'track_changing',
        title: 'Dynamic Song',
        artist: 'Multilingual Artist',
        language: 'Tamil',
        audioUrl: 'https://cdn.aura.io/dynamic.mp3',
        isOnline: true,
      };

      const v1Lyrics: LyricsState = {
        trackId: mockTrack.id,
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 5.0, text: 'காதல்' }],
      };

      const v2Lyrics: LyricsState = {
        trackId: mockTrack.id,
        status: 'loaded',
        source: 'lrclib',
        hasSync: true,
        isInstrumental: false,
        lines: [{ time: 5.0, text: 'உயிர்' }],
      };

      const hash1 = lyricsTranslationService.hashLyrics(v1Lyrics.lines.map((l) => l.text).join('\n'));
      const hash2 = lyricsTranslationService.hashLyrics(v2Lyrics.lines.map((l) => l.text).join('\n'));

      expect(hash1).not.toBe(hash2);
    });
  });

  describe('5. AudioStore Integration & User Preference Persistence', () => {
    it('persists preferred lyrics mode in localStorage and updates store state', () => {
      useAudioStore.getState().setLyricsMode('dual');
      expect(useAudioStore.getState().lyricsState.lyricsMode).toBe('dual');
      expect(localStorage.getItem('aura_lyrics_mode')).toBe('dual');

      useAudioStore.getState().setLyricsMode('original');
      expect(useAudioStore.getState().lyricsState.lyricsMode).toBe('original');
      expect(localStorage.getItem('aura_lyrics_mode')).toBe('original');

      useAudioStore.getState().setLyricsMode('translated');
      expect(useAudioStore.getState().lyricsState.lyricsMode).toBe('translated');
      expect(localStorage.getItem('aura_lyrics_mode')).toBe('translated');
    });

    it('immediately resets lyrics state on track change to prevent stale display', async () => {
      const track1: Track = { id: 't1', title: 'Song 1', artist: 'Artist 1', audioUrl: 'http://a.mp3', isOnline: true };
      const track2: Track = { id: 't2', title: 'Song 2', artist: 'Artist 2', audioUrl: 'http://b.mp3', isOnline: true };

      useAudioStore.setState({
        currentTrack: track1,
        lyricsState: {
          trackId: 't1',
          status: 'loaded',
          source: 'lrclib',
          hasSync: true,
          isInstrumental: false,
          lines: [{ time: 10, text: 'Song 1 Line' }],
        },
      });

      // Calling fetchLyricsForTrack for track 2 must immediately reset trackId to track2 with status loading
      const fetchPromise = useAudioStore.getState().fetchLyricsForTrack(track2);
      expect(useAudioStore.getState().lyricsState.trackId).toBe('t2');
      expect(useAudioStore.getState().lyricsState.status).toBe('loading');
      expect(useAudioStore.getState().lyricsState.lines.length).toBe(0);

      await fetchPromise;
    });
  });
});
