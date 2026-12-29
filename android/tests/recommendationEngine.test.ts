import { describe, it, expect, beforeEach } from 'vitest';
import { RecommendationEngine } from '../src/services/recommendationEngine';
import { PreferenceProfileService } from '../src/services/preferenceProfile.service';
import { Track } from '../src/types/audio';

function createTrack(id: string, title: string, artist: string, genre = 'Ambient', album = 'Test Album'): Track {
  return {
    id,
    title,
    artist,
    genre,
    album,
    duration: 210,
    audioUrl: `https://cdn.aura.io/${id}.mp3`,
    artwork: `https://art.aura.io/${id}.jpg`,
    qualityTier: 'HIGH',
    isOnline: true,
  };
}

describe('P3 — Recommendation Engine & Personalized Ranking', () => {
  let engine: RecommendationEngine;
  let profileService: PreferenceProfileService;

  beforeEach(async () => {
    profileService = PreferenceProfileService.getInstance();
    await profileService.resetProfile();
    engine = new RecommendationEngine(profileService);
    engine.invalidateCache();
  });

  it('deduplicates candidate tracks by normalized title and artist', () => {
    const t1 = createTrack('1', 'Nightcall', 'Kavinsky');
    const t2 = createTrack('2', 'nightcall', 'KAVINSKY'); // same normalized key
    const t3 = createTrack('3', 'Pacific Coast', 'Kavinsky');

    const deduplicated = engine.deduplicateTracks([t1, t2, t3]);
    expect(deduplicated.length).toBe(2);
    expect(deduplicated.map((t) => t.id)).toEqual(['1', '3']);
  });

  it('boosts candidate score when user explicitly liked the track', () => {
    const unlikedTrack = createTrack('t_unliked', 'Solaris', 'Cliff');
    const likedTrack = createTrack('t_liked', 'Solaris 2', 'Cliff');

    // Simulate explicit like event in profile
    profileService.processEvent({
      id: 'evt_1',
      type: 'track_like',
      trackId: 't_liked',
      timestamp: Date.now(),
      positionSec: 100,
      durationSec: 200,
      fraction: 0.5,
      metadata: { title: 'Solaris 2', artist: 'Cliff', genre: 'Electronic' },
      source: 'ui',
    });

    const unlikedScore = engine.scoreCandidate(unlikedTrack);
    const likedScore = engine.scoreCandidate(likedTrack);

    expect(likedScore.breakdown.explicitLikeBonus).toBe(18);
    expect(unlikedScore.breakdown.explicitLikeBonus).toBe(0);
    expect(likedScore.score).toBeGreaterThan(unlikedScore.score);
  });

  it('applies measured skip dampening without treating every skip as an absolute dislike', () => {
    const track = createTrack('t_skipped', 'Drift', 'Tycho');

    // Single early skip
    profileService.processEvent({
      id: 'skip_1',
      type: 'track_skip',
      trackId: 't_skipped',
      timestamp: Date.now(),
      positionSec: 10,
      durationSec: 200,
      fraction: 0.05,
      metadata: { title: 'Drift', artist: 'Tycho', genre: 'Ambient' },
      source: 'player',
    });

    const singleSkipScore = engine.scoreCandidate(track);
    expect(singleSkipScore.breakdown.skipPenalty).toBe(3.5);

    // If the user previously completed the track, the skip penalty is offset
    profileService.processEvent({
      id: 'complete_1',
      type: 'track_complete',
      trackId: 't_skipped',
      timestamp: Date.now(),
      positionSec: 200,
      durationSec: 200,
      fraction: 1.0,
      metadata: { title: 'Drift', artist: 'Tycho', genre: 'Ambient' },
      source: 'player',
    });

    const offsetScore = engine.scoreCandidate(track);
    // net skips = max(0, 1 skip - 1 completion) = 0
    expect(offsetScore.breakdown.skipPenalty).toBe(0);
  });

  it('prevents consecutive recommendations from the same artist in diversify()', () => {
    const tA1 = createTrack('a1', 'Song A1', 'Artist Alpha');
    const tA2 = createTrack('a2', 'Song A2', 'Artist Alpha');
    const tB1 = createTrack('b1', 'Song B1', 'Artist Beta');
    const tC1 = createTrack('c1', 'Song C1', 'Artist Gamma');

    // Scored tracks with Alpha having highest scores
    const scored = [
      { track: tA1, score: 95, breakdown: {} as any },
      { track: tA2, score: 90, breakdown: {} as any },
      { track: tB1, score: 85, breakdown: {} as any },
      { track: tC1, score: 80, breakdown: {} as any },
    ];

    const diversified = engine.diversify(scored, { limit: 4, maxPerArtist: 2 });

    // Without anti-consecutive, A1 and A2 would be adjacent [A1, A2, B1, C1].
    // With anti-consecutive, A2 is deferred so B1 separates them: [A1, B1, A2, C1] or [A1, B1, C1, A2].
    expect(diversified[0].artist).toBe('Artist Alpha');
    expect(diversified[1].artist).not.toBe('Artist Alpha');
  });

  it('handles tracks with missing or sparse metadata gracefully without crashing', () => {
    const emptyTrack: Track = {
      id: 'empty_track',
      title: '',
      artist: '',
      album: undefined as any,
      genre: undefined as any,
      duration: 0,
      audioUrl: 'https://cdn.aura.io/empty.mp3',
      artwork: '',
      qualityTier: 'STANDARD',
      isOnline: true,
    };

    expect(() => {
      const score = engine.scoreCandidate(emptyTrack);
      expect(Number.isFinite(score.score)).toBe(true);
    }).not.toThrow();
  });

  it('caches generated sections and invalidates upon invalidateCache() call', () => {
    const pool = [
      createTrack('p1', 'Track 1', 'Artist 1'),
      createTrack('p2', 'Track 2', 'Artist 2'),
    ];

    const firstGen = engine.generatePersonalizedSections(pool, null, []);
    const secondGen = engine.generatePersonalizedSections(pool, null, []);

    // Exact reference equality due to cache hit
    expect(firstGen).toBe(secondGen);

    // Invalidate cache
    engine.invalidateCache();
    const thirdGen = engine.generatePersonalizedSections(pool, null, []);

    // Fresh generation creates new array reference
    expect(thirdGen).not.toBe(firstGen);
    expect(thirdGen.length).toBe(firstGen.length);
  });
});
