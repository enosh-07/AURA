import { describe, it, expect, beforeEach } from 'vitest';
import { RecommendationEngine } from '../src/services/recommendationEngine';
import { PreferenceProfileService } from '../src/services/preferenceProfile.service';
import { resolveTrackLanguage } from '../src/utils/languageHelper';
import { classifyTrackMood } from '../src/utils/moodHelper';
import { createTrackShareUrl } from '../src/platform/deepLinks';
import { Track } from '../src/types/audio';

function makeTrack(overrides: Partial<Track>): Track {
  return {
    id: overrides.id || `track_${Math.random().toString(36).substring(2, 9)}`,
    title: overrides.title || 'Untitled Track',
    artist: overrides.artist || 'Unknown Artist',
    album: overrides.album || 'Catalog Album',
    genre: overrides.genre || 'Soundtrack',
    duration: overrides.duration ?? 210,
    audioUrl: overrides.audioUrl || 'https://cdn.aura.io/stream.mp3',
    artwork: overrides.artwork || 'https://art.aura.io/cover.jpg',
    qualityTier: 'HIGH',
    isOnline: true,
    language: overrides.language,
    mood: overrides.mood,
    bpm: overrides.bpm,
    audioProfile: overrides.audioProfile,
    playCount: overrides.playCount,
  };
}

describe('AURA Mobile — Multi-Language Music Discovery & Recommendations', () => {
  let profileService: PreferenceProfileService;
  let engine: RecommendationEngine;

  beforeEach(async () => {
    profileService = PreferenceProfileService.getInstance();
    await profileService.resetProfile();
    engine = new RecommendationEngine(profileService);
    engine.invalidateCache();
  });

  // ─────────────────────────────────────────────────────────────
  // 1. Language Inference and Metadata Resolution
  // ─────────────────────────────────────────────────────────────
  describe('Language Resolution & Integrity', () => {
    it('prioritizes explicit track.language metadata', () => {
      const track = makeTrack({
        id: 't1',
        title: 'Butta Bomma',
        artist: 'Armaan Malik',
        language: 'Telugu',
      });
      expect(resolveTrackLanguage(track)).toBe('Telugu');
    });

    it('infers language from genre tags when track.language is not explicitly set', () => {
      const teluguTrack = makeTrack({ id: 't2', genre: 'Tollywood Hits' });
      const hindiTrack = makeTrack({ id: 't3', genre: 'Bollywood Romantic' });
      const tamilTrack = makeTrack({ id: 't4', genre: 'Kollywood Beats' });
      const malayalamTrack = makeTrack({ id: 't5', genre: 'Mollywood Classics' });
      const kannadaTrack = makeTrack({ id: 't6', genre: 'Sandalwood Pop' });

      expect(resolveTrackLanguage(teluguTrack)).toBe('Telugu');
      expect(resolveTrackLanguage(hindiTrack)).toBe('Hindi');
      expect(resolveTrackLanguage(tamilTrack)).toBe('Tamil');
      expect(resolveTrackLanguage(malayalamTrack)).toBe('Malayalam');
      expect(resolveTrackLanguage(kannadaTrack)).toBe('Kannada');
    });

    it('resolves language via composer and primary artist directory', () => {
      const anirudh = makeTrack({ id: 't7', artist: 'Anirudh Ravichander', genre: 'Soundtrack' });
      const dsp = makeTrack({ id: 't8', artist: 'Devi Sri Prasad', genre: 'Film Score' });
      const arijit = makeTrack({ id: 't9', artist: 'Arijit Singh', genre: 'Pop' });
      const sidSriram = makeTrack({ id: 't10', artist: 'Sid Sriram', title: 'Inkem Inkem Inkem Kaavaale (Telugu)' });

      expect(resolveTrackLanguage(anirudh)).toBe('Tamil');
      expect(resolveTrackLanguage(dsp)).toBe('Telugu');
      expect(resolveTrackLanguage(arijit)).toBe('Hindi');
      expect(resolveTrackLanguage(sidSriram)).toBe('Telugu');
    });

    it('marks language as unknown when no reliable signals exist without fabricating', () => {
      const unknownTrack = makeTrack({
        id: 't_unknown',
        title: 'Electronic Pulse',
        artist: 'Synthia',
        album: 'Synthesized',
        genre: 'Electronic',
      });
      expect(resolveTrackLanguage(unknownTrack)).toBe('unknown');
    });
  });

  // ─────────────────────────────────────────────────────────────
  // 2. Preference Profile & Language Dominance
  // ─────────────────────────────────────────────────────────────
  describe('Language Affinity & Dominance Tracking', () => {
    it('detects a new user with no listening history as having no dominant language', () => {
      const dominance = profileService.getLanguageDominance();
      expect(dominance.dominantLanguage).toBeNull();
      expect(dominance.dominanceRatio).toBe(0);
      expect(profileService.hasSufficientHistory()).toBe(false);
    });

    it('detects a Telugu-dominant listening profile when user history is >= 60% Telugu', () => {
      // User listens to 5 Telugu songs to completion
      for (let i = 0; i < 5; i++) {
        profileService.processEvent({
          id: `telugu_evt_${i}`,
          type: 'track_complete',
          trackId: `telugu_trk_${i}`,
          timestamp: Date.now() + i * 1000,
          positionSec: 210,
          durationSec: 210,
          fraction: 1.0,
          metadata: {
            title: `Telugu Song ${i}`,
            artist: 'Devi Sri Prasad',
            genre: 'Telugu',
          },
          source: 'player',
        });
      }

      // User listens to 1 Hindi song
      profileService.processEvent({
        id: 'hindi_evt_1',
        type: 'track_complete',
        trackId: 'hindi_trk_1',
        timestamp: Date.now() + 6000,
        positionSec: 180,
        durationSec: 180,
        fraction: 1.0,
        metadata: {
          title: 'Hindi Song 1',
          artist: 'Arijit Singh',
          genre: 'Hindi',
        },
        source: 'player',
      });

      const dominance = profileService.getLanguageDominance();
      expect(dominance.dominantLanguage).toBe('Telugu');
      expect(dominance.dominanceRatio).toBeGreaterThanOrEqual(0.6);

      const topLangs = profileService.getTopLanguages();
      expect(topLangs[0].language).toBe('Telugu');
    });

    it('detects balanced language preferences when user listens across multiple languages', () => {
      const langs = ['Telugu', 'Tamil', 'Hindi', 'English'];
      langs.forEach((lang, idx) => {
        profileService.processEvent({
          id: `multi_evt_${idx}`,
          type: 'track_complete',
          trackId: `multi_trk_${idx}`,
          timestamp: Date.now() + idx * 1000,
          positionSec: 200,
          durationSec: 200,
          fraction: 1.0,
          metadata: {
            title: `${lang} Hit`,
            artist: `Artist ${lang}`,
            genre: lang,
          },
          source: 'player',
        });
      });

      const dominance = profileService.getLanguageDominance();
      expect(dominance.dominantLanguage).toBeNull(); // No single language reaches 60%
    });
  });

  // ─────────────────────────────────────────────────────────────
  // 3. Across Languages Mixed Ranking
  // ─────────────────────────────────────────────────────────────
  describe('Across Languages Mixed Ranking', () => {
    const catalogPool: Track[] = [
      makeTrack({ id: 'tel_1', title: 'Samajavaragamana', artist: 'Thaman S', language: 'Telugu' }),
      makeTrack({ id: 'tel_2', title: 'Oo Antava', artist: 'Devi Sri Prasad', language: 'Telugu' }),
      makeTrack({ id: 'tel_3', title: 'Ramuloo Ramulaa', artist: 'Anurag Kulkarni', language: 'Telugu' }),
      makeTrack({ id: 'tam_1', title: 'Hukum', artist: 'Anirudh Ravichander', language: 'Tamil' }),
      makeTrack({ id: 'tam_2', title: 'Naa Ready', artist: 'Thalapathy Vijay', language: 'Tamil' }),
      makeTrack({ id: 'hin_1', title: 'Tum Hi Ho', artist: 'Arijit Singh', language: 'Hindi' }),
      makeTrack({ id: 'hin_2', title: 'Kesariya', artist: 'Pritam', language: 'Hindi' }),
      makeTrack({ id: 'mal_1', title: 'Darshana', artist: 'Hesham Abdul Wahab', language: 'Malayalam' }),
      makeTrack({ id: 'kan_1', title: 'Singara Siriye', artist: 'Vijay Prakash', language: 'Kannada' }),
      makeTrack({ id: 'eng_1', title: 'Blinding Lights', artist: 'The Weeknd', language: 'English' }),
      makeTrack({ id: 'pun_1', title: 'Softly', artist: 'Karan Aujla', language: 'Punjabi' }),
    ];

    it('allocates high proportion to dominant language while maintaining cross-language discovery', () => {
      // Simulate Telugu dominance
      for (let i = 0; i < 6; i++) {
        profileService.processEvent({
          id: `fav_tel_${i}`,
          type: 'track_like',
          trackId: `tel_${i}`,
          timestamp: Date.now(),
          metadata: { title: 'T', artist: 'A', genre: 'Telugu' },
          source: 'ui',
        });
      }

      const usedIds = new Set<string>();
      const section = engine.generateAcrossLanguagesSection(catalogPool, usedIds);

      expect(section).not.toBeNull();
      expect(section!.tracks.length).toBeGreaterThanOrEqual(5);

      const teluguCount = section!.tracks.filter((t) => resolveTrackLanguage(t) === 'Telugu').length;
      const otherCount = section!.tracks.filter((t) => resolveTrackLanguage(t) !== 'Telugu').length;

      // Demonstrates user preference respected while maintaining cross-language discovery
      expect(teluguCount).toBeGreaterThanOrEqual(2);
      expect(otherCount).toBeGreaterThanOrEqual(2);
    });

    it('distributes across languages evenly for new users or diverse preferences', async () => {
      await profileService.resetProfile();
      const usedIds = new Set<string>();
      const section = engine.generateAcrossLanguagesSection(catalogPool, usedIds);

      expect(section).not.toBeNull();
      const languagesFound = new Set(section!.tracks.map((t) => resolveTrackLanguage(t)));
      expect(languagesFound.size).toBeGreaterThanOrEqual(4);
    });
  });

  // ─────────────────────────────────────────────────────────────
  // 4. Mood Mix Classification
  // ─────────────────────────────────────────────────────────────
  describe('Mood Mix Classification', () => {
    it('classifies explicit mood metadata', () => {
      const romantic = makeTrack({ id: 'm1', mood: 'romantic love ballad' });
      const energetic = makeTrack({ id: 'm2', mood: 'party dance energetic' });
      const chill = makeTrack({ id: 'm3', mood: 'relaxing calm chill' });
      const emotional = makeTrack({ id: 'm4', mood: 'heartbreak sad emotional' });
      const focus = makeTrack({ id: 'm5', mood: 'ambient instrumental focus' });

      expect(classifyTrackMood(romantic)).toBe('romantic');
      expect(classifyTrackMood(energetic)).toBe('energetic');
      expect(classifyTrackMood(chill)).toBe('chill');
      expect(classifyTrackMood(emotional)).toBe('emotional');
      expect(classifyTrackMood(focus)).toBe('focus');
    });

    it('classifies mood from audio profile signals and BPM', () => {
      const highEnergy = makeTrack({
        id: 'bpm_fast',
        bpm: 135,
        audioProfile: { energy: 0.85, valence: 0.7, danceability: 0.8, acousticness: 0.1 },
      });
      const lowValenceSad = makeTrack({
        id: 'sad_tune',
        audioProfile: { energy: 0.3, valence: 0.2, danceability: 0.3, acousticness: 0.6 },
      });
      const acousticFocus = makeTrack({
        id: 'acoustic_focus',
        audioProfile: { energy: 0.25, valence: 0.5, danceability: 0.2, acousticness: 0.85 },
      });

      expect(classifyTrackMood(highEnergy)).toBe('energetic');
      expect(classifyTrackMood(lowValenceSad)).toBe('emotional');
      expect(classifyTrackMood(acousticFocus)).toBe('focus');
    });

    it('classifies mood from regional and global title markers', () => {
      const romanticPrema = makeTrack({ id: 'prema', title: 'Nee Prema Kosam', genre: 'Melody' });
      const romanticKadhal = makeTrack({ id: 'kadhal', title: 'Kadhal Rojave', genre: 'Tamil Melody' });
      const energeticParty = makeTrack({ id: 'party', title: 'Lungi Dance Remix Club Mix' });

      expect(classifyTrackMood(romanticPrema)).toBe('romantic');
      expect(classifyTrackMood(romanticKadhal)).toBe('romantic');
      expect(classifyTrackMood(energeticParty)).toBe('energetic');
    });
  });

  // ─────────────────────────────────────────────────────────────
  // 5. Cross-Section Deduplication & Artist Diversity
  // ─────────────────────────────────────────────────────────────
  describe('Cross-Section Deduplication & Diversity', () => {
    it('ensures no track ID repeats across generated sections', () => {
      const bigPool: Track[] = [
        makeTrack({ id: 't_fav_1', title: 'A1', artist: 'Artist One', language: 'Telugu', playCount: 50 }),
        makeTrack({ id: 't_fav_2', title: 'A2', artist: 'Artist Two', language: 'Telugu', playCount: 40 }),
        makeTrack({ id: 't_fav_3', title: 'A3', artist: 'Artist Three', language: 'Tamil', playCount: 35 }),
        makeTrack({ id: 't_fav_4', title: 'A4', artist: 'Artist Four', language: 'Hindi', playCount: 30 }),
        makeTrack({ id: 't_mood_1', title: 'Love Melody', artist: 'Artist Five', mood: 'romantic', playCount: 25 }),
        makeTrack({ id: 't_mood_2', title: 'Workout Beat', artist: 'Artist Six', mood: 'energetic', playCount: 20 }),
        makeTrack({ id: 't_mood_3', title: 'Deep Relax', artist: 'Artist Seven', mood: 'chill', playCount: 15 }),
        makeTrack({ id: 't_art_1', title: 'Solo 1', artist: 'Artist Eight', playCount: 10 }),
        makeTrack({ id: 't_art_2', title: 'Solo 2', artist: 'Artist Nine', playCount: 8 }),
        makeTrack({ id: 't_art_3', title: 'Solo 3', artist: 'Artist Ten', playCount: 5 }),
        makeTrack({ id: 't_trend_1', title: 'Top Hit', artist: 'Artist Eleven', playCount: 100 }),
        makeTrack({ id: 't_trend_2', title: 'Chart Buster', artist: 'Artist Twelve', playCount: 90 }),
      ];

      const sections = engine.generatePersonalizedSections(bigPool);

      const seenIds = new Set<string>();
      let duplicateFound = false;

      for (const sec of sections) {
        for (const track of sec.tracks) {
          if (seenIds.has(track.id)) {
            duplicateFound = true;
          }
          seenIds.add(track.id);
        }
      }

      expect(duplicateFound).toBe(false);
    });

    it('enforces strict artist diversity in Discover Artists section (max 1 track per artist)', () => {
      const candidatePool: Track[] = [
        makeTrack({ id: 'c1', title: 'Song 1', artist: 'Anirudh Ravichander' }),
        makeTrack({ id: 'c2', title: 'Song 2', artist: 'Anirudh Ravichander' }),
        makeTrack({ id: 'c3', title: 'Song 3', artist: 'A. R. Rahman' }),
        makeTrack({ id: 'c4', title: 'Song 4', artist: 'A. R. Rahman' }),
        makeTrack({ id: 'c5', title: 'Song 5', artist: 'Devi Sri Prasad' }),
        makeTrack({ id: 'c6', title: 'Song 6', artist: 'Thaman S' }),
      ];

      const usedIds = new Set<string>();
      const section = engine.generateDiscoverArtistsSection(candidatePool, usedIds);

      expect(section).not.toBeNull();
      const artistCounts: Record<string, number> = {};
      for (const t of section!.tracks) {
        artistCounts[t.artist] = (artistCounts[t.artist] || 0) + 1;
      }

      Object.values(artistCounts).forEach((count) => {
        expect(count).toBe(1);
      });
    });

    it('orders Trending Music by genuine popularity without repeats', () => {
      const candidates: Track[] = [
        makeTrack({ id: 'tr_low', title: 'Low', artist: 'Art 1', playCount: 10 }),
        makeTrack({ id: 'tr_high', title: 'High', artist: 'Art 2', playCount: 500 }),
        makeTrack({ id: 'tr_mid', title: 'Mid', artist: 'Art 3', playCount: 150 }),
      ];

      const usedIds = new Set<string>();
      const section = engine.generateTrendingSection(candidates, usedIds);

      expect(section).not.toBeNull();
      expect(section!.tracks[0].id).toBe('tr_high');
      expect(section!.tracks[1].id).toBe('tr_mid');
      expect(section!.tracks[2].id).toBe('tr_low');
    });
  });

  // ─────────────────────────────────────────────────────────────
  // 6. Graceful Fallbacks & Offline Integrity
  // ─────────────────────────────────────────────────────────────
  describe('Robust Fallbacks & Missing Metadata Handling', () => {
    it('gracefully handles missing artwork and audio profile without failing', () => {
      const sparseTrack = makeTrack({
        id: 'sparse_1',
        title: 'Minimal Metadata',
        artist: 'Unknown',
        artwork: undefined,
        audioProfile: undefined,
      });

      expect(() => {
        const lang = resolveTrackLanguage(sparseTrack);
        const mood = classifyTrackMood(sparseTrack);
        const score = engine.scoreCandidate(sparseTrack);

        expect(lang).toBe('unknown');
        expect(mood).toBeNull();
        expect(typeof score.score).toBe('number');
      }).not.toThrow();
    });

    it('generates fallback starter recommendations for brand new users with no history', () => {
      const emptyUserSections = engine.generatePersonalizedSections([
        makeTrack({ id: 'f1', title: 'Track 1', artist: 'A', playCount: 50, language: 'Telugu' }),
        makeTrack({ id: 'f2', title: 'Track 2', artist: 'B', playCount: 40, language: 'Tamil' }),
        makeTrack({ id: 'f3', title: 'Track 3', artist: 'C', playCount: 30, language: 'Hindi' }),
        makeTrack({ id: 'f4', title: 'Track 4', artist: 'D', playCount: 20, language: 'English' }),
      ]);

      expect(emptyUserSections.length).toBeGreaterThan(0);
      const firstSection = emptyUserSections[0];
      expect(firstSection.tracks.length).toBeGreaterThan(0);
    });
  });

  // ─────────────────────────────────────────────────────────────
  // 7. Canonical Sharing & Deep Linking Integrity
  // ─────────────────────────────────────────────────────────────
  describe('Canonical Sharing & Deep Links', () => {
    it('generates public HTTPS url and native deep link without localhost', () => {
      const share = createTrackShareUrl('saavn_123456');
      expect(share.url).toBe('https://aura-music.app/track/saavn_123456');
      expect(share.deepLink).toBe('aura://track/saavn_123456');
      expect(share.url.includes('localhost')).toBe(false);
    });
  });
});
