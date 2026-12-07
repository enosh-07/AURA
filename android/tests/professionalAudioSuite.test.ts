import { describe, it, expect, beforeEach } from 'vitest';
import { autoEqService, AUTO_EQ_DATABASE } from '../src/services/autoEq.service';
import { loudnessNormalizationService } from '../src/services/loudnessNormalization.service';
import { harmonicIntelligenceService, CAMELOT_TO_MUSICAL } from '../src/services/harmonicIntelligence.service';
import { productionCreditsService } from '../src/services/productionCredits.service';
import { Track } from '../src/types/audio';

describe('AURA Professional Audio & Studio Engineering Suite', () => {
  beforeEach(() => {
    autoEqService.setActiveProfileId(null);
    loudnessNormalizationService.setEnabled(true);
    loudnessNormalizationService.setTargetMode('streaming');
  });

  // =========================================================================
  // 1. AutoEQ Headphone Calibration Database
  // =========================================================================
  describe('1. AutoEQ Headphone Calibration Database', () => {
    it('contains calibrated Harman target profiles for leading audiophile and consumer headphones', () => {
      const profiles = autoEqService.getAllProfiles();
      expect(profiles.length).toBeGreaterThanOrEqual(10);

      const xm5 = autoEqService.getProfileById('sony-wh1000xm5');
      expect(xm5).toBeDefined();
      expect(xm5?.brand).toBe('Sony');
      expect(xm5?.model).toBe('WH-1000XM5');
      expect(xm5?.baseBands).toHaveLength(10);
      expect(xm5?.parametricNodes).toHaveLength(5);
      expect(xm5?.preampGain).toBeLessThanOrEqual(0); // Must attenuate to prevent clipping

      const airpods = autoEqService.getProfileById('apple-airpods-pro-2');
      expect(airpods).toBeDefined();
      expect(airpods?.targetCurve).toContain('Harman In-Ear');

      const hd650 = autoEqService.getProfileById('sennheiser-hd650');
      expect(hd650).toBeDefined();
      expect(hd650?.targetCurve).toContain('Harman Over-Ear');
    });

    it('manages active headphone calibration profile correctly', () => {
      expect(autoEqService.getActiveProfile()).toBeNull();

      autoEqService.setActiveProfileId('moondrop-chu-2');
      const active = autoEqService.getActiveProfile();
      expect(active?.model).toBe('Chu II (IEM)');
      expect(active?.brand).toBe('Moondrop');

      autoEqService.setActiveProfileId(null);
      expect(autoEqService.getActiveProfile()).toBeNull();
    });
  });

  // =========================================================================
  // 2. EBU R128 / ITU-R BS.1770 Studio Loudness Normalization
  // =========================================================================
  describe('2. EBU R128 / ITU-R BS.1770 Studio Loudness Normalization', () => {
    it('normalizes hot master tracks to -14.0 LUFS streaming standard with gain reduction', () => {
      // Modern loud track (-9.0 LUFS)
      const hotProfile = loudnessNormalizationService.calculateTrackNormalization(-9.0, 0.0);
      expect(hotProfile.targetLufs).toBe(-14.0);
      expect(hotProfile.loudnessGainDb).toBe(-5.0); // -14 - (-9) = -5.0 dB
      expect(hotProfile.enabled).toBe(true);
    });

    it('elevates quiet acoustic tracks without exceeding true-peak ceiling (-0.5 dBTP)', () => {
      // Quiet acoustic track (-20.0 LUFS, peak -4.0 dBFS)
      const quietProfile = loudnessNormalizationService.calculateTrackNormalization(-20.0, -4.0);
      expect(quietProfile.targetLufs).toBe(-14.0);
      // Gain requested: -14 - (-20) = +6.0 dB. Peak: -4.0 + 6.0 = +2.0 dBFS (clips!)
      // Must engage true-peak limiter to clamp at -0.5 dBTP
      expect(quietProfile.isLimiterEngaged).toBe(true);
      expect(quietProfile.truePeakDbFS).toBeLessThanOrEqual(-0.5);
    });

    it('switches between streaming (-14 LUFS), audiophile (-16 LUFS), and club (-11 LUFS) targets', () => {
      loudnessNormalizationService.setTargetMode('audiophile');
      let res = loudnessNormalizationService.calculateTrackNormalization(-12.0, -1.0);
      expect(res.targetLufs).toBe(-16.0);
      expect(res.loudnessGainDb).toBe(-4.0);

      loudnessNormalizationService.setTargetMode('club');
      res = loudnessNormalizationService.calculateTrackNormalization(-12.0, -3.0);
      expect(res.targetLufs).toBe(-11.0);
      expect(res.loudnessGainDb).toBe(1.0);
    });

    it('bypasses normalization cleanly when disabled', () => {
      loudnessNormalizationService.setEnabled(false);
      const res = loudnessNormalizationService.calculateTrackNormalization(-9.0, 0.0);
      expect(res.enabled).toBe(false);
      expect(res.loudnessGainDb).toBe(0);
    });
  });

  // =========================================================================
  // 3. Harmonic Key & BPM Camelot Wheel Mixing
  // =========================================================================
  describe('3. Harmonic Key & BPM Camelot Wheel Mixing', () => {
    it('computes and looks up accurate Camelot and musical keys', () => {
      const mockTrack = {
        id: 'track_test_1',
        title: 'Veezha Veera',
        artist: 'Sai Abhyankkar',
        bpm: 128,
        audioProfile: {
          camelotKey: '8A',
          musicalKey: 'A minor',
          bpm: 128,
        },
      };

      const info = harmonicIntelligenceService.getTrackHarmonicInfo(mockTrack);
      expect(info.camelotKey).toBe('8A');
      expect(info.musicalKey).toBe('A minor');
      expect(info.bpm).toBe(128);
      expect(info.scale).toBe('minor');
    });

    it('evaluates exact harmonic match (8A to 8A) as perfect 100% synergy', () => {
      const track1 = { camelotKey: '8A', musicalKey: 'A minor', bpm: 128, scale: 'minor' as const };
      const track2 = { camelotKey: '8A', musicalKey: 'A minor', bpm: 128, scale: 'minor' as const };

      const res = harmonicIntelligenceService.evaluateCompatibility(track1, track2);
      expect(res.score).toBe(100);
      expect(res.relation).toBe('identical');
    });

    it('evaluates relative major/minor shift (8A to 8B) as smooth transition', () => {
      const track1 = { camelotKey: '8A', musicalKey: 'A minor', bpm: 128, scale: 'minor' as const };
      const track2 = { camelotKey: '8B', musicalKey: 'C Major', bpm: 128, scale: 'major' as const };

      const res = harmonicIntelligenceService.evaluateCompatibility(track1, track2);
      expect(res.score).toBeGreaterThanOrEqual(90);
      expect(res.relation).toBe('relative');
    });

    it('evaluates adjacent key step (+1 Camelot: 8A to 9A) as energy lift', () => {
      const track1 = { camelotKey: '8A', musicalKey: 'A minor', bpm: 128, scale: 'minor' as const };
      const track2 = { camelotKey: '9A', musicalKey: 'E minor', bpm: 126, scale: 'minor' as const };

      const res = harmonicIntelligenceService.evaluateCompatibility(track1, track2);
      expect(res.score).toBeGreaterThanOrEqual(85);
      expect(res.relation).toBe('energy_boost');
    });

    it('penalizes harmonic key clashes with distant Camelot codes', () => {
      const track1 = { camelotKey: '8A', musicalKey: 'A minor', bpm: 128, scale: 'minor' as const };
      const track2 = { camelotKey: '2A', musicalKey: 'Eb minor', bpm: 90, scale: 'minor' as const };

      const res = harmonicIntelligenceService.evaluateCompatibility(track1, track2);
      expect(res.relation).toBe('clashing');
      expect(res.score).toBeLessThan(60);
    });
  });

  // =========================================================================
  // 4. Studio Production Credits & Deep Liner Notes
  // =========================================================================
  describe('4. Studio Production Credits & Deep Liner Notes', () => {
    it('constructs rich contributor credits with performers, writers, and audio engineers', () => {
      const mockTrack: Track = {
        id: 'track_roddy_theme',
        title: 'Roddy Theme (Jailer 2)',
        artist: 'Anirudh Ravichander, Hrithik Roshan',
        album: 'Jailer 2 (Original Soundtrack)',
        duration: 210,
        artwork: 'https://example.com/art.jpg',
        audioUrl: 'https://example.com/audio.mp3',
        genre: 'Soundtrack',
        year: 2026,
      };

      const credits = productionCreditsService.getCreditsForTrack(mockTrack);
      expect(credits).toBeDefined();
      expect(credits.title).toBe('Roddy Theme (Jailer 2)');
      expect(credits.releaseYear).toBe(2026);
      expect(credits.isrc).toBeDefined();

      const performerNames = credits.contributors
        .filter((c) => c.category === 'performer')
        .map((c) => c.name);
      expect(performerNames).toContain('Anirudh Ravichander');

      const composers = credits.contributors
        .filter((c) => c.category === 'writing')
        .map((c) => c.name);
      expect(composers).toContain('Anirudh Ravichander');

      const mixEngineers = credits.contributors.filter((c) => c.category === 'production');
      expect(mixEngineers.length).toBeGreaterThanOrEqual(2);
    });
  });
});

