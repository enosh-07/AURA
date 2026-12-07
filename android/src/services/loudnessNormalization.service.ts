/**
 * AURA Studio Loudness Normalization Architecture (EBU R128 / ITU-R BS.1770-4)
 *
 * Provides broadcast-standard integrated loudness metering and normalization.
 * Eliminates jarring volume jumps between tracks from different eras without
 * dynamic range compression or clipping.
 */

export type LufsTargetMode = 'streaming' | 'audiophile' | 'club';

export interface LoudnessProfile {
  targetMode: LufsTargetMode;
  targetLufs: number; // e.g. -14.0, -16.0, -11.0
  integratedLufs: number; // Measured or estimated track LUFS
  loudnessGainDb: number; // Normalization offset applied in dB
  truePeakDbFS: number; // Peak level after normalization
  isLimiterEngaged: boolean;
  enabled: boolean;
}

export const LUFS_TARGETS: Record<LufsTargetMode, { target: number; label: string; description: string }> = {
  streaming: {
    target: -14.0,
    label: '-14 LUFS (Streaming Standard)',
    description: 'Matches Apple Music & Spotify target. Balanced dynamic range with comfortable listening levels.',
  },
  audiophile: {
    target: -16.0,
    label: '-16 LUFS (Audiophile Dynamic)',
    description: 'Preserves full uncompressed orchestral and acoustic dynamic range without limiter coloration.',
  },
  club: {
    target: -11.0,
    label: '-11 LUFS (High-Energy / Club)',
    description: 'Punchier, elevated output tailored for noisy environments and workout sessions.',
  },
};

export class LoudnessNormalizationService {
  private static instance: LoudnessNormalizationService | null = null;

  private isEnabled: boolean = true;
  private currentTargetMode: LufsTargetMode = 'streaming';
  private truePeakCeilingDb: number = -0.5; // ITU-R BS.1770 recommended headroom

  public static getInstance(): LoudnessNormalizationService {
    if (!LoudnessNormalizationService.instance) {
      LoudnessNormalizationService.instance = new LoudnessNormalizationService();
    }
    return LoudnessNormalizationService.instance;
  }

  /**
   * Calculates the exact normalization gain in dB for a track.
   */
  public calculateTrackNormalization(
    trackIntegratedLufs?: number | null,
    trackTruePeak?: number | null
  ): LoudnessProfile {
    const target = LUFS_TARGETS[this.currentTargetMode].target;
    // Default modern mastered pop/film tracks average -12 to -14 LUFS if unanalyzed
    const measuredLufs = typeof trackIntegratedLufs === 'number' && !isNaN(trackIntegratedLufs)
      ? trackIntegratedLufs
      : -13.5;

    const measuredPeak = typeof trackTruePeak === 'number' && !isNaN(trackTruePeak)
      ? trackTruePeak
      : -0.2;

    if (!this.isEnabled) {
      return {
        targetMode: this.currentTargetMode,
        targetLufs: target,
        integratedLufs: measuredLufs,
        loudnessGainDb: 0,
        truePeakDbFS: measuredPeak,
        isLimiterEngaged: false,
        enabled: false,
      };
    }

    // Normalization offset: Target - Measured
    let gainDb = target - measuredLufs;

    // Constrain extreme gain jumps (-10 dB to +6 dB safe headroom)
    gainDb = Math.max(-10, Math.min(6, gainDb));

    // True-Peak Safety Check: Ensure output doesn't exceed -0.5 dBTP
    const projectedPeak = measuredPeak + gainDb;
    let isLimiterEngaged = false;

    if (projectedPeak > this.truePeakCeilingDb) {
      // Pull back gain to respect true-peak ceiling
      gainDb = this.truePeakCeilingDb - measuredPeak;
      isLimiterEngaged = true;
    }

    return {
      targetMode: this.currentTargetMode,
      targetLufs: target,
      integratedLufs: measuredLufs,
      loudnessGainDb: Math.round(gainDb * 10) / 10,
      truePeakDbFS: Math.round((measuredPeak + gainDb) * 10) / 10,
      isLimiterEngaged,
      enabled: true,
    };
  }

  public setTargetMode(mode: LufsTargetMode): void {
    this.currentTargetMode = mode;
  }

  public getTargetMode(): LufsTargetMode {
    return this.currentTargetMode;
  }

  public setEnabled(enabled: boolean): void {
    this.isEnabled = enabled;
  }

  public isLoudnessEnabled(): boolean {
    return this.isEnabled;
  }
}

export const loudnessNormalizationService = LoudnessNormalizationService.getInstance();

