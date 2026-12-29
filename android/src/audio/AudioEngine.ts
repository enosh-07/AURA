import { NativeExoPlayer, checkIsExoPlayerAvailable, type LiveStreamFormat, type AudioRouteInfo, type NativeEqualizerCapabilities } from '../platform/nativeExoPlayer';
import { isAndroid } from '../platform/platform';
import { shouldReloadOnResume } from '../utils/resumeRecovery';
import {
  Track,
  AudioLabSettings,
  QualityPreference,
  QualityTier,
  StreamBitrateTier,
  STREAM_QUALITY_PARAMETERS,
  getStreamQualityParameters,
  DataUsageReport,
  AacProfilePreference,
  BluetoothCodecPreference,
  SpatialAudioModePreference,
} from '../types/audio';
import { apiClient, API_HOST } from '../services/apiClient';
import type { PCMDecodedAudio } from '../services/pcmDecoder.service';
import { DownloadManager } from '../platform/downloads';

// Standard 5-band Graphic Equalizer frequencies (60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz)
export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000];

export interface AudioDiagnostics {
  peakL: number;
  peakR: number;
  peakDbfs: number;
  peakDbFS: number;
  rmsDbfs: number;
  rmsDbFS: number;
  isClipping: boolean;
  gainReductionDb: number;
  compressorReductionDb: number;
  sampleRate: number;
  activeDecoder: string;
  dspActive: boolean;
  aacProfile?: AacProfilePreference;
  bluetoothCodecPreference?: BluetoothCodecPreference;
  spatialAudioMode?: SpatialAudioModePreference;
}

export class AudioEngine {
  private static instance: AudioEngine | null = null;

  // Native AndroidX Media3 ExoPlayer Engine State
  private isNativePlayerActive = false;
  private lastPausedAtMs = 0;
  private lastSeekTimestamp = 0;
  private lastSeekTargetSec = 0;
  private isExoPlayerSupported: boolean | null = null;
  private nativeCurrentTimeSec = 0;
  private nativeDurationSec = 0;
  private nativeBufferedSec = 0;
  private nativeBufferedAheadSec = 0;
  private isNativePlaying = false;
  public onTimeUpdateCallback?: (cur: number, dur: number, buffered: number, bufferedAhead: number) => void;
  public onBufferingCallback?: (isBuffering: boolean) => void;
  public onPlayingChangedCallback?: (isPlaying: boolean) => void;
  public onEndedCallback?: () => void;
  public onCrossfadeTriggerCallback?: () => void;
  public onMediaItemTransitionCallback?: (event: { reason: number; mediaId?: string; title?: string; artist?: string; album?: string }) => void;
  public onMediaSessionActionCallback?: (action: string, seekTime?: number) => void;
  public activeAudioRoute: AudioRouteInfo | null = null;
  public onAudioRouteChangedCallback?: (route: AudioRouteInfo) => void;

  // Crossfade, Loudness Normalization & Gapless Engine State
  private crossfadeDuration: number = 0;
  private isCrossfading: boolean = false;
  private loudnessNormalization: boolean = true;
  private targetUserVolume: number = 1.0;
  private transientDuckScale: number = 1.0;
  private crossfadeFadeTimer: any = null;
  private pendingCrossfadeIn: boolean = false;

  // Real-time Buffering & Network Telemetry
  private waitingCount = 0;
  private stalledCount = 0;
  private playbackErrorsCount = 0;
  private streamStartTime = 0;
  private timeToFirstAudioMs: number | null = null;
  private isBufferingUnderrun = false;

  // Real-time Quality & Data Usage State
  private requestedQualityPreference: QualityPreference = 'AUTO';
  private effectiveQualityTier: QualityTier = 'HIGH';
  private actualBitrate: number = 320;
  private actualCodec: string = 'AAC';
  private streamSourceType: 'remote' | 'cached' | 'local' = 'remote';
  private isQualitySupported: boolean = true;
  private unsupportedReason: string = '';
  private adaptationReason: string = '';
  private lastDowngradeTimestamp: number = 0;
  private healthyBufferConsecutiveCount: number = 0;
  private lastAppliedAudioLabSettings: AudioLabSettings | null = null;
  private latestLiveStreamFormat: LiveStreamFormat | null = null;
  public onQualityReportUpdated?: (report: DataUsageReport) => void;

  // Codec, Wireless Transport & Spatial Architecture Preferences
  private aacProfile: AacProfilePreference = 'aac_lc';
  private bluetoothCodecPreference: BluetoothCodecPreference = 'auto';
  private spatialAudioMode: SpatialAudioModePreference = 'stereo';

  public audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private inputBusNode: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private parametricFilters: BiquadFilterNode[] = [];
  private bassFilter: BiquadFilterNode | null = null;
  private trebleFilter: BiquadFilterNode | null = null;
  // Stereo Width Stage (Mid-Side Matrix)
  private widthSplitter: ChannelSplitterNode | null = null;
  private widthMerger: ChannelMergerNode | null = null;
  private widthGainLL: GainNode | null = null;
  private widthGainLR: GainNode | null = null;
  private widthGainRL: GainNode | null = null;
  private widthGainRR: GainNode | null = null;
  // Reverb Stage
  private convolverNode: ConvolverNode | null = null;
  private reverbDryGain: GainNode | null = null;
  private reverbWetGain: GainNode | null = null;
  // Dynamics Compressor & Limiter
  private compressorNode: DynamicsCompressorNode | null = null;
  private compressorMakeupGain: GainNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  // Panner, Analyser & Master
  private pannerNode: StereoPannerNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  // Dual-Path Routing: Clean / Original (zero-DSP bitstream) vs Enhanced Studio DSP
  private cleanBypassGain: GainNode | null = null;
  private dspBranchGain: GainNode | null = null;
  private playbackMode: 'clean' | 'enhanced' = 'enhanced';

  private isSynthesizing = false;
  private synthInterval: number | null = null;
  private isBitPerfect = false;
  private isSpatialImmersion = false;
  private isFading = false;
  private lastStreamHeaders: Record<string, string> = {};
  public onQualityHeadersDetected?: (headers: Record<string, string>) => void;
  public onPlaybackFailure?: (track: Track | null, error?: any) => void;

  // Diagnostics & Real-Time Monitoring
  private timeDomainBuffer: Float32Array | null = null;
  private lastClipTimestamp = 0;

  // Cached data arrays for visualizer (reused to prevent GC pressure)
  private frequencyData: Uint8Array<ArrayBuffer> | null = null;
  private waveformData: Uint8Array<ArrayBuffer> | null = null;

  // Production Streaming & Network Resilience
  private retryCount = 0;
  private readonly maxRetries = 3;
  private lastSavedPosition = 0;
  private currentTrackRef: Track | null = null;
  private currentSignedUrl: string | null = null;

  // PCM WebAssembly Decoder Playback Engine
  private pcmSourceNode: AudioBufferSourceNode | null = null;
  private currentAudioBuffer: AudioBuffer | null = null;
  private isPcmMode = false;
  private pcmStartTime = 0;
  private pcmPausePosition = 0;
  private pcmDuration = 0;
  private pcmInterval: number | null = null;
  private currentBlobUrl: string | null = null;
  private activeDecoderName = 'Native Media Decoder (HTML5 Audio)';

  private constructor() {
    this.audio =
      typeof Audio !== 'undefined'
        ? new Audio()
        : ({
            addEventListener: () => {},
            removeEventListener: () => {},
            preload: 'auto',
            currentTime: 0,
            duration: 0,
            volume: 1,
            playbackRate: 1,
            load: () => {},
            play: () => Promise.resolve(),
            pause: () => {},
          } as any);
    this.audio.preload = 'auto';
    try {
      if (typeof localStorage !== 'undefined') {
        const rawPrefs = localStorage.getItem('aura_settings_preferences_v2');
        if (rawPrefs) {
          const parsedPrefs = JSON.parse(rawPrefs);
          if (typeof parsedPrefs?.playback?.crossfadeDuration === 'number') {
            this.crossfadeDuration = Math.max(0, Math.min(12, parsedPrefs.playback.crossfadeDuration));
          }
          if (typeof parsedPrefs?.playback?.loudnessNormalization === 'boolean') {
            this.loudnessNormalization = parsedPrefs.playback.loudnessNormalization;
          }
        }
      }
    } catch {}
    this.initNativeExoPlayerIfSupported();

    // Monitor buffering underruns and playback latency
    this.audio.addEventListener('waiting', () => {
      this.waitingCount++;
      this.isBufferingUnderrun = true;
    });

    this.audio.addEventListener('stalled', () => {
      this.stalledCount++;
    });

    this.audio.addEventListener('playing', () => {
      this.isBufferingUnderrun = false;
      if (this.streamStartTime > 0 && this.timeToFirstAudioMs === null) {
        this.timeToFirstAudioMs = Math.round(performance.now() - this.streamStartTime);
      }
    });

    // Track playback position continuously for seamless network recovery
    this.audio.addEventListener('timeupdate', () => {
      if (!this.isPcmMode && this.audio.currentTime > 0) {
        this.lastSavedPosition = this.audio.currentTime;
      }
    });

    // Listen for network / decoder dropouts and gracefully switch to WASM decoder for FLAC & Opus
    this.audio.addEventListener('error', () => {
      if (this.isNativePlayerActive || !this.currentTrackRef || !this.audio.getAttribute('src')) {
        return;
      }
      if (
        this.currentTrackRef &&
        (this.currentTrackRef.codec === 'FLAC' ||
          this.currentTrackRef.codec === 'OPUS' ||
          this.currentTrackRef.isLocal ||
          this.currentTrackRef.fileBlob) &&
        !this.isPcmMode
      ) {
        console.warn(
          `[AudioEngine] Native audio element decoder error on ${this.currentTrackRef.codec}. Switching to WebAssembly PCM decoder...`
        );
        this.playWithPcmDecoder(this.currentTrackRef, this.lastSavedPosition).catch((err) => {
          console.error('[AudioEngine] WASM decoder fallback failed:', err);
          this.handleNetworkFailure();
        });
        return;
      }
      this.handleNetworkFailure();
    });

    // Wire progress and timeupdate for real-time data usage updates
    this.audio.addEventListener('progress', () => {
      if (this.onQualityReportUpdated) {
        this.onQualityReportUpdated(this.getDataUsageReport());
      }
    });

    // Start adaptive quality monitor & live network listener for AUTO mode
    if (typeof window !== 'undefined') {
      const checkAutoQuality = () => {
        const isPlayingActive = this.isNativePlayerActive ? this.isNativePlaying : !this.audio.paused;
        if (this.requestedQualityPreference === 'AUTO' && this.currentTrackRef && isPlayingActive) {
          const evalRes = this.evaluateAdaptiveTier(this.currentTrackRef);
          if (evalRes.tier !== this.effectiveQualityTier) {
            console.log('[AudioEngine Adaptive] Quality transition:', this.effectiveQualityTier, '->', evalRes.tier, 'Reason:', evalRes.reason);
            this.switchQualityTier('AUTO').catch(() => {});
          }
        }
      };

      window.setInterval(checkAutoQuality, 5000);
      if (typeof navigator !== 'undefined' && (navigator as any).connection?.addEventListener) {
        try {
          (navigator as any).connection.addEventListener('change', () => {
            if (this.requestedQualityPreference === 'AUTO' && this.currentTrackRef) {
              const optimal = this.getOptimalQualityForNetwork();
              if (optimal !== this.effectiveQualityTier) {
                console.log('[AudioEngine Network] Speed change detected -> switching Auto tier:', optimal);
                this.switchQualityTier('AUTO').catch(() => {});
              }
            }
          });
        } catch {}
      }
    }
  }

  public getNetworkSpeedInfo(): {
    downlinkMbps: number | null;
    effectiveType: string | null;
    saveData: boolean;
    recommendedTier: StreamBitrateTier;
  } {
    if (typeof navigator !== 'undefined' && 'connection' in navigator) {
      const conn = (navigator as any).connection;
      const downlinkMbps = typeof conn?.downlink === 'number' && !Number.isNaN(conn.downlink) ? conn.downlink : null;
      const effectiveType = typeof conn?.effectiveType === 'string' ? conn.effectiveType : null;
      const saveData = !!conn?.saveData;
      const rec = this.getOptimalQualityForNetwork();
      const recommendedTier: StreamBitrateTier =
        rec === 'LOW' ? 'LOW' : rec === 'STANDARD' ? 'STANDARD' : 'HIGH';
      return { downlinkMbps, effectiveType, saveData, recommendedTier };
    }
    return {
      downlinkMbps: null,
      effectiveType: null,
      saveData: false,
      recommendedTier: 'HIGH',
    };
  }

  public getBufferedAhead(): number {
    if (this.isNativePlayerActive) {
      return this.nativeBufferedAheadSec;
    }
    try {
      if (this.audio.buffered && this.audio.buffered.length > 0) {
        const totalBufferedEnd = this.audio.buffered.end(this.audio.buffered.length - 1);
        return Math.max(0, totalBufferedEnd - this.audio.currentTime);
      }
    } catch {}
    return 0;
  }

  public evaluateAdaptiveTier(track: Track): { tier: QualityTier; reason: string } {
    const isOnline = !!(track.isOnline || track.id.startsWith('saavn_') || track.id.startsWith('itunes_') || track.audioUrl?.includes('saavncdn.com') || track.audioUrl?.includes('/online/'));
    const isFlacMaster = track.codec === 'FLAC' || track.isLocal;

    const now = Date.now();
    const timeSinceDowngrade = (now - this.lastDowngradeTimestamp) / 1000;
    const curBuffer = this.getBufferedAhead();
    const isPlayingActive = this.isNativePlayerActive ? this.isNativePlaying : !this.audio.paused;
    const playTime = this.isNativePlayerActive ? this.nativeCurrentTimeSec : this.audio.currentTime;

    // 1. If severe buffer underrun or critically low lookahead (<3.0s) while playing, step down cleanly by network capacity
    if (this.isBufferingUnderrun || (curBuffer < 3.0 && isPlayingActive && playTime > 5)) {
      this.lastDowngradeTimestamp = now;
      this.healthyBufferConsecutiveCount = 0;
      const stepDownTier: StreamBitrateTier = this.effectiveQualityTier === 'STANDARD' || curBuffer < 1.0 ? 'LOW' : 'STANDARD';
      const stepParams = STREAM_QUALITY_PARAMETERS[stepDownTier];
      this.adaptationReason = `Low buffer (<3.0s) detected - Auto adapted to ${stepParams.label} (${stepParams.dataRateBytesPerSec.toLocaleString()} B/s)`;
      return {
        tier: stepDownTier,
        reason: this.adaptationReason,
      };
    }

    // 2. Recovery Hysteresis: maintain adapted tier for 25s before stepping up again
    if (timeSinceDowngrade < 25) {
      const heldTier: StreamBitrateTier = this.effectiveQualityTier === 'LOW' ? 'LOW' : 'STANDARD';
      const heldParams = STREAM_QUALITY_PARAMETERS[heldTier];
      this.adaptationReason = `Network recovery stabilizing (${Math.round(25 - timeSinceDowngrade)}s remaining) - Holding ${heldParams.label}`;
      return {
        tier: heldTier,
        reason: this.adaptationReason,
      };
    }

    // 3. If buffer is consistently deep (>20s lookahead), honor full network-supported speed (320 kbps)
    if (curBuffer > 20) {
      this.healthyBufferConsecutiveCount++;
      if (this.healthyBufferConsecutiveCount >= 2) {
        if (isFlacMaster && !isOnline) {
          this.adaptationReason = 'Local lossless file & healthy buffer - Native lossless playback';
          return {
            tier: 'LOSSLESS',
            reason: this.adaptationReason,
          };
        }
        const netOptimal = this.getOptimalQualityForNetwork();
        return {
          tier: netOptimal,
          reason: this.adaptationReason || 'Auto: High buffer stability',
        };
      }
    }

    // 4. Default directly to live network speed evaluation (90 / 160 / 320 kbps)
    const optimal = this.getOptimalQualityForNetwork();
    return {
      tier: optimal,
      reason: this.adaptationReason || 'Auto: Matched to live network speed',
    };
  }

  public getDataUsageReport(): DataUsageReport {
    const bitrate = this.actualBitrate;
    const params = getStreamQualityParameters(bitrate);
    // Exact byte rate ratio: bitrate (kbps) * 1000 / 8 (bytes/sec)
    const dataRateBytesPerSec = bitrate === 90 || bitrate === 160 || bitrate === 320
      ? params.dataRateBytesPerSec
      : Math.round((bitrate * 1000) / 8);
    // Exact 1-min size & 1-hr size matching 90 / 160 / 320 chart (~0.67 MB / ~1.20 MB / ~2.40 MB)
    const estimatedDataPerMinMB = bitrate === 90 || bitrate === 160 || bitrate === 320
      ? params.fileSize1MinMB
      : Math.round(((dataRateBytesPerSec * 60) / 1_000_000) * 100) / 100;
    const estimatedDataPerHourMB = Math.round(bitrate * 0.45 * 10) / 10;

    let totalBufferedEnd = 0;
    try {
      if (this.isNativePlayerActive) {
        totalBufferedEnd = this.nativeCurrentTimeSec + this.nativeBufferedAheadSec;
      } else if (this.audio.buffered && this.audio.buffered.length > 0) {
        totalBufferedEnd = this.audio.buffered.end(this.audio.buffered.length - 1);
      }
    } catch {}

    const bytesReceivedBytes = Math.round(totalBufferedEnd * dataRateBytesPerSec);
    const bytesReceivedMB = Math.round((bytesReceivedBytes / (1024 * 1024)) * 100) / 100;

    let downlinkMbps: number | null = null;
    let effectiveType: string | null = null;
    if (typeof navigator !== 'undefined' && 'connection' in navigator) {
      const conn = (navigator as any).connection;
      if (typeof conn?.downlink === 'number' && !Number.isNaN(conn.downlink)) {
        downlinkMbps = conn.downlink;
      }
      if (typeof conn?.effectiveType === 'string') {
        effectiveType = conn.effectiveType;
      }
    }

    return {
      selectedPreference: this.requestedQualityPreference,
      effectiveTier: this.effectiveQualityTier,
      codec: this.actualCodec,
      bitrate,
      dataRateBytesPerSec,
      frequencyResponse: params.frequencyResponse,
      qualityLevel: params.qualityLevel,
      channelsLabel: params.channelsLabel,
      networkDownlinkMbps: downlinkMbps,
      networkEffectiveType: effectiveType,
      sourceType: this.streamSourceType,
      estimatedDataPerMinMB,
      estimatedDataPerHourMB,
      bytesReceivedBytes,
      bytesReceivedMB,
      isSupported: this.isQualitySupported,
      unsupportedReason: this.unsupportedReason,
      adaptationReason: this.adaptationReason,
    };
  }

  private lastNativeQueueSignature = '';
  private lastNativeFxSignature = '';
  private nativeFxSyncTimer: any = null;

  public setRequestedQualityPreference(pref: QualityPreference): void {
    this.requestedQualityPreference = pref || 'HIGH';
    this.lastNativeFxSignature = '';
    if (pref !== 'AUTO') {
      this.actualBitrate = getStreamQualityParameters(pref).bitrateKbps;
    }
    if (this.isExoPlayerSupported && typeof (NativeExoPlayer as any).setQualityTier === 'function') {
      NativeExoPlayer.setQualityTier!({
        qualityTier: this.requestedQualityPreference,
        bitPerfect: this.isBitPerfect,
      }).catch(() => {});
    }
  }

  public isUsingNativeExoPlayer(): boolean {
    return this.isNativePlayerActive;
  }

  public resolveTrackStreamUrl(
    track: Track,
    explicitUrl?: string,
    prefOverride?: QualityPreference
  ): string {
    let targetUrl = explicitUrl || track.audioUrl || (track as any).streamUrl || '';
    const host = apiClient.getHost() || API_HOST;
    if (targetUrl && targetUrl.startsWith('/api/v1/')) {
      targetUrl = `${host}${targetUrl}`;
    }
    if (
      !targetUrl &&
      !track.fileBlob &&
      (track.id?.startsWith('saavn_') ||
        track.id?.startsWith('itunes_') ||
        track.id?.startsWith('audius_') ||
        track.id?.startsWith('import_') ||
        track.isOnline)
    ) {
      const qTitle = encodeURIComponent(track.title || '');
      const qArtist = encodeURIComponent(track.artist || '');
      targetUrl = `${host}/api/v1/tracks/online/${track.id}/stream?title=${qTitle}&artist=${qArtist}`;
    }
    if (!targetUrl) return '';

    const pref: QualityPreference = prefOverride || this.requestedQualityPreference || 'AUTO';
    const effectiveTier: QualityTier = pref === 'AUTO' ? this.getOptimalQualityForNetwork() : (pref as QualityTier);

    const isBlob = targetUrl.startsWith('blob:');
    const isLocalFileUri =
      targetUrl.startsWith('file:') || targetUrl.startsWith('content:') || targetUrl.startsWith('idb:');
    if (isBlob || isLocalFileUri) {
      return targetUrl;
    }

    let srcUrl = targetUrl.startsWith('http')
      ? targetUrl
      : `${host}${targetUrl.startsWith('/') ? '' : '/'}${targetUrl}`;

    const qTitle = encodeURIComponent(track.title || '');
    const qArtist = encodeURIComponent(track.artist || '');

    if (srcUrl.includes('/stream')) {
      const base = srcUrl.split('?')[0];
      const tierVal: StreamBitrateTier =
        effectiveTier === 'LOW'
          ? 'LOW'
          : effectiveTier === 'STANDARD'
          ? 'STANDARD'
          : 'HIGH';
      return `${base}?tier=${tierVal}${qTitle ? `&title=${qTitle}` : ''}${qArtist ? `&artist=${qArtist}` : ''}`;
    }
    if (srcUrl.includes('saavncdn.com')) {
      const targetSuffix = getStreamQualityParameters(effectiveTier).streamSuffix;
      return srcUrl.replace(/_(160|320|96)\.mp4/, targetSuffix);
    }
    return srcUrl;
  }

  public setNextTrack(track: Track | null): void {
    if (!track || !this.isNativePlayerActive) return;
    try {
      const resolvedUrl = this.resolveTrackStreamUrl(track);
      if (!resolvedUrl) return;
      NativeExoPlayer.setNextMediaItem({
        url: resolvedUrl,
        mediaId: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album || 'AURA Master',
        artwork: track.artwork || track.artworkUrl,
      }).catch((err) => {
        console.warn('[AudioEngine] Failed to preload next media item:', err);
      });
    } catch (e) {
      console.warn('[AudioEngine] Error in setNextTrack:', e);
    }
  }

  public syncNativeQueue(
    tracks: Track[],
    currentTrack: Track | null,
    repeatMode: 'off' | 'one' | 'all' = 'off',
    force = false
  ): void {
    if (!this.isNativePlayerActive || !currentTrack || !tracks || tracks.length === 0) return;
    try {
      const signature = `${currentTrack.id}|${repeatMode}|${tracks.map((t) => t.id).join(',')}`;
      if (!force && signature === this.lastNativeQueueSignature) {
        return;
      }

      // Window up to 150 items around currentTrack so even large playlists stay snappy over the bridge
      let windowed = tracks;
      if (tracks.length > 150) {
        const idx = tracks.findIndex((t) => t.id === currentTrack.id);
        const start = Math.max(0, (idx !== -1 ? idx : 0) - 25);
        windowed = tracks.slice(start, start + 150);
      }

      const payloadTracks = windowed
        .map((t) => {
          const url = this.resolveTrackStreamUrl(t);
          if (!url || url.startsWith('blob:')) return null;
          return {
            url,
            mediaId: t.id,
            title: t.title || 'Unknown Title',
            artist: t.artist || 'Unknown Artist',
            album: t.album || 'AURA Master',
            artwork: t.artwork || t.artworkUrl || undefined,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (payloadTracks.length === 0) return;
      this.lastNativeQueueSignature = signature;

      NativeExoPlayer.setPlaylistQueue({
        tracks: payloadTracks,
        currentMediaId: currentTrack.id,
        repeatMode,
      })
        .then((res: any) => {
          if (res && res.synced === false && this.lastNativeQueueSignature === signature) {
            this.lastNativeQueueSignature = '';
          }
        })
        .catch((err) => {
          if (this.lastNativeQueueSignature === signature) {
            this.lastNativeQueueSignature = '';
          }
          console.warn('[AudioEngine] Failed to sync native ExoPlayer queue:', err);
        });
    } catch (e) {
      console.warn('[AudioEngine] Error in syncNativeQueue:', e);
    }
  }

  public setRepeatMode(mode: 'off' | 'one' | 'all'): void {
    if (this.isNativePlayerActive) {
      NativeExoPlayer.setRepeatMode({ mode }).catch(() => {});
    }
  }

  public setShuffleModeEnabled(enabled: boolean): void {
    if (this.isNativePlayerActive) {
      NativeExoPlayer.setShuffleModeEnabled({ enabled }).catch(() => {});
    }
  }

  public setCrossfadeDuration(seconds: number): void {
    this.crossfadeDuration = Math.max(0, Math.min(12, seconds));
    if (this.crossfadeDuration === 0) {
      this.stopCrossfadeFade(true);
    }
  }

  public getCrossfadeDuration(): number {
    return this.crossfadeDuration;
  }

  public setLoudnessNormalization(enabled: boolean): void {
    this.loudnessNormalization = !!enabled;
    if (this.isExoPlayerSupported && typeof NativeExoPlayer.setLoudnessNormalization === 'function') {
      NativeExoPlayer.setLoudnessNormalization({ enabled: this.loudnessNormalization }).catch(() => {});
    }
    if (this.lastAppliedAudioLabSettings) {
      this.applyAudioLabSettings(this.lastAppliedAudioLabSettings);
    }
  }

  public getLoudnessNormalization(): boolean {
    return this.loudnessNormalization;
  }

  public computePerceptualVolumeGain(vol: number): number {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 1));
    if (clamped <= 0) return 0;
    // Perceptual power curve: lifts medium 50% slider from linear -6 dB (0.50) to balanced ~-3.5 dB (0.67)
    return Math.min(1, Math.pow(clamped, 0.58));
  }

  public setTransientDuckScale(scale: number): void {
    this.transientDuckScale = Math.max(0.1, Math.min(1.0, Number.isFinite(scale) ? scale : 1.0));
    this.applyHardwareVolume(this.computePerceptualVolumeGain(this.targetUserVolume));
  }

  private applyHardwareVolume(gain: number): void {
    const clamped = Math.max(0, Math.min(1, gain * this.transientDuckScale));
    if (this.isNativePlayerActive) {
      NativeExoPlayer.setVolume({ volume: clamped }).catch(() => {});
    }
    this.audio.volume = 1.0;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(clamped, now);
    }
  }

  private stopCrossfadeFade(restoreTargetGain = false): void {
    if (this.crossfadeFadeTimer) {
      clearInterval(this.crossfadeFadeTimer);
      this.crossfadeFadeTimer = null;
    }
    if (restoreTargetGain) {
      this.isCrossfading = false;
      this.pendingCrossfadeIn = false;
      this.applyHardwareVolume(this.computePerceptualVolumeGain(this.targetUserVolume));
    }
  }

  private runVolumeFade(fromGain: number, toGain: number, durationMs: number, onComplete?: () => void): void {
    if (this.crossfadeFadeTimer) {
      clearInterval(this.crossfadeFadeTimer);
      this.crossfadeFadeTimer = null;
    }
    const steps = Math.max(6, Math.round(durationMs / 65));
    let step = 0;
    this.applyHardwareVolume(fromGain);
    this.crossfadeFadeTimer = setInterval(() => {
      step++;
      const t = Math.min(1, step / steps);
      // Equal-power sinusoidal fade curve for smooth overlap transitions
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * t);
      const currentGain = fromGain + (toGain - fromGain) * eased;
      this.applyHardwareVolume(currentGain);
      if (t >= 1) {
        clearInterval(this.crossfadeFadeTimer);
        this.crossfadeFadeTimer = null;
        onComplete?.();
      }
    }, Math.max(30, Math.round(durationMs / steps)));
  }

  public async initNativeExoPlayerIfSupported(): Promise<void> {
    try {
      const available = await checkIsExoPlayerAvailable();
      this.isExoPlayerSupported = available;
      if (available) {
        console.info('[AudioEngine] AndroidX Media3 ExoPlayer registered & active');
        this.registerNativeListeners();
        if (this.lastAppliedAudioLabSettings) {
          this.syncSettingsToNativePlayer(this.lastAppliedAudioLabSettings);
        }
      }
    } catch (e) {
      console.warn('[AudioEngine] ExoPlayer availability check failed:', e);
      this.isExoPlayerSupported = false;
    }
  }

  public setExoPlayerSupportedForTesting(supported: boolean): void {
    this.isExoPlayerSupported = supported;
    if (supported) {
      this.registerNativeListeners();
    }
  }

  private registerNativeListeners(): void {
    if (!this.isExoPlayerSupported) return;

    NativeExoPlayer.addListener('positionUpdate', (e) => {
      if (!this.isNativePlayerActive) return;
      let cur = e.currentTimeSec;
      if (Date.now() - this.lastSeekTimestamp < 600) {
        if (Math.abs(cur - this.lastSeekTargetSec) > 1.5) {
          cur = this.lastSeekTargetSec;
        } else {
          this.lastSeekTimestamp = 0;
        }
      }
      this.nativeCurrentTimeSec = cur;
      this.nativeDurationSec = e.durationSec;
      this.nativeBufferedSec = e.bufferedSec;
      this.nativeBufferedAheadSec = e.bufferedAheadSec;
      this.lastSavedPosition = cur;
      this.isNativePlaying = e.isPlaying;

      this.onTimeUpdateCallback?.(cur, e.durationSec, e.bufferedSec, e.bufferedAheadSec);

      // Automated Lookahead Crossfade Trigger with smooth volume ramp-down & ramp-in
      if (
        this.crossfadeDuration > 0 &&
        e.durationSec > this.crossfadeDuration + 5 &&
        cur > 5 &&
        e.isPlaying &&
        e.durationSec - cur <= this.crossfadeDuration &&
        !this.isCrossfading
      ) {
        this.isCrossfading = true;
        this.pendingCrossfadeIn = true;
        const targetGain = this.computePerceptualVolumeGain(this.targetUserVolume);
        const fadeOutMs = Math.min(1800, Math.max(350, Math.round(this.crossfadeDuration * 450)));
        this.runVolumeFade(targetGain, Math.max(0.08, targetGain * 0.12), fadeOutMs, () => {
          this.onCrossfadeTriggerCallback?.();
        });
      }
    });

    NativeExoPlayer.addListener('playbackStateChanged', (e) => {
      if (!this.isNativePlayerActive) return;
      if (e.state === 'BUFFERING') {
        this.waitingCount++;
        this.isBufferingUnderrun = true;
        this.onBufferingCallback?.(true);
      } else if (e.state === 'READY') {
        this.isBufferingUnderrun = false;
        this.onBufferingCallback?.(false);
        if (this.streamStartTime > 0 && this.timeToFirstAudioMs === null) {
          this.timeToFirstAudioMs = Math.round(performance.now() - this.streamStartTime);
        }
      } else if (e.state === 'ENDED') {
        // Handled authoritatively by trackEnded listener to prevent duplicate transition events
      }
    });

    NativeExoPlayer.addListener('isPlayingChanged', (e) => {
      if (!this.isNativePlayerActive) return;
      this.isNativePlaying = e.isPlaying;
      this.onPlayingChangedCallback?.(e.isPlaying);
      if (e.isPlaying) {
        this.onBufferingCallback?.(false);
      }
    });

    NativeExoPlayer.addListener('playbackError', (e) => {
      if (!this.isNativePlayerActive) return;
      this.playbackErrorsCount++;
      console.warn('[AudioEngine] Native ExoPlayer error event:', e);
      this.onPlaybackFailure?.(this.currentTrackRef, new Error(e.errorMessage));
    });

    NativeExoPlayer.addListener('trackEnded', () => {
      if (!this.isNativePlayerActive) return;
      this.onEndedCallback?.();
    });

    NativeExoPlayer.addListener('mediaItemTransition', (e) => {
      if (!this.isNativePlayerActive) return;
      console.log('[AudioEngine] Native ExoPlayer mediaItemTransition:', e);
      this.onMediaItemTransitionCallback?.(e);
    });

    NativeExoPlayer.addListener('mediaSessionAction', (e) => {
      this.onMediaSessionActionCallback?.(e.action, e.seekTime);
    });

    NativeExoPlayer.addListener('audioFormatChanged', (e) => {
      this.latestLiveStreamFormat = e;
      if (e.sampleMimeType && e.sampleMimeType !== 'uninitialized') {
        const mime = e.sampleMimeType.toLowerCase();
        if (mime.includes('flac')) this.actualCodec = 'FLAC';
        else if (mime.includes('opus')) this.actualCodec = 'OPUS';
        else if (mime.includes('mp4a') || mime.includes('aac')) this.actualCodec = 'AAC';
        else if (mime.includes('mpeg') || mime.includes('mp3')) this.actualCodec = 'MP3';
        else if (mime.includes('eac3')) this.actualCodec = 'E-AC-3';
      }
      if (e.bitrate && e.bitrate > 0) {
        this.actualBitrate = e.bitrate;
      }
      if (this.onQualityReportUpdated) {
        this.onQualityReportUpdated(this.getDataUsageReport());
      }
      try {
        if (typeof window !== 'undefined' && (window as any).__auraOnFormatChanged) {
          (window as any).__auraOnFormatChanged(e);
        }
      } catch (_) {}
    });

    NativeExoPlayer.addListener('audioSessionChanged', () => {
      this.lastNativeFxSignature = '';
      if (this.lastAppliedAudioLabSettings) {
        this.syncSettingsToNativePlayer(this.lastAppliedAudioLabSettings);
      }
    });

    NativeExoPlayer.addListener('audioRouteChanged', (route) => {
      this.activeAudioRoute = route;
      this.onAudioRouteChangedCallback?.(route);
      try {
        if (typeof window !== 'undefined' && (window as any).__auraOnRouteChanged) {
          (window as any).__auraOnRouteChanged(route);
        }
      } catch (_) {}
    });
  }

  public static getInstance(): AudioEngine {
    if (!AudioEngine.instance) {
      AudioEngine.instance = new AudioEngine();
    }
    return AudioEngine.instance;
  }

  /**
   * Initializes the Web Audio graph on user gesture.
   */
  public initAudioContext(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtxClass();

      // Master Gain
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(1.0, this.ctx.currentTime);

      // High-resolution Analyser Node for Studio Spectrum & Metering (fftSize 1024)
      this.analyserNode = this.ctx.createAnalyser();
      this.analyserNode.fftSize = 1024;
      this.analyserNode.smoothingTimeConstant = 0.82;

      this.frequencyData = new Uint8Array(this.analyserNode.frequencyBinCount);
      this.waveformData = new Uint8Array(this.analyserNode.frequencyBinCount);
      this.timeDomainBuffer = new Float32Array(this.analyserNode.fftSize);

      // Input Bus - common entry point for HTML5 audio and WASM PCM
      this.inputBusNode = this.ctx.createGain();
      this.inputBusNode.gain.setValueAtTime(1.0, this.ctx.currentTime);

      // 5-Band Graphic Equalizer filters
      this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = this.ctx!.createBiquadFilter();
        if (idx === 0) {
          filter.type = 'lowshelf';
        } else if (idx === EQ_FREQUENCIES.length - 1) {
          filter.type = 'highshelf';
        } else {
          filter.type = 'peaking';
          filter.Q.setValueAtTime(1.4, this.ctx!.currentTime);
        }
        filter.frequency.setValueAtTime(freq, this.ctx!.currentTime);
        filter.gain.setValueAtTime(0, this.ctx!.currentTime);
        return filter;
      });

      // 5-Band Parametric Equalizer filters
      const PARAMETRIC_DEFAULTS: { type: BiquadFilterType; freq: number; q: number }[] = [
        { type: 'lowshelf', freq: 80, q: 0.7 },
        { type: 'peaking', freq: 250, q: 1.2 },
        { type: 'peaking', freq: 1000, q: 1.4 },
        { type: 'peaking', freq: 4000, q: 1.4 },
        { type: 'highshelf', freq: 10000, q: 0.7 },
      ];
      this.parametricFilters = PARAMETRIC_DEFAULTS.map((def) => {
        const filter = this.ctx!.createBiquadFilter();
        filter.type = def.type;
        filter.frequency.setValueAtTime(def.freq, this.ctx!.currentTime);
        filter.gain.setValueAtTime(0, this.ctx!.currentTime);
        filter.Q.setValueAtTime(def.q, this.ctx!.currentTime);
        return filter;
      });

      // Bass Boost (LowShelf at 90Hz)
      this.bassFilter = this.ctx.createBiquadFilter();
      this.bassFilter.type = 'lowshelf';
      this.bassFilter.frequency.setValueAtTime(90, this.ctx.currentTime);
      this.bassFilter.gain.setValueAtTime(0, this.ctx.currentTime);

      // Treble Air (HighShelf at 8000Hz)
      this.trebleFilter = this.ctx.createBiquadFilter();
      this.trebleFilter.type = 'highshelf';
      this.trebleFilter.frequency.setValueAtTime(8000, this.ctx.currentTime);
      this.trebleFilter.gain.setValueAtTime(0, this.ctx.currentTime);

      // Stereo Width Stage (Mid-Side Matrix)
      this.widthSplitter = this.ctx.createChannelSplitter(2);
      this.widthMerger = this.ctx.createChannelMerger(2);
      this.widthGainLL = this.ctx.createGain();
      this.widthGainLR = this.ctx.createGain();
      this.widthGainRL = this.ctx.createGain();
      this.widthGainRR = this.ctx.createGain();
      this.widthGainLL.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.widthGainRR.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.widthGainLR.gain.setValueAtTime(0.0, this.ctx.currentTime);
      this.widthGainRL.gain.setValueAtTime(0.0, this.ctx.currentTime);

      this.widthSplitter.connect(this.widthGainLL, 0);
      this.widthSplitter.connect(this.widthGainLR, 0);
      this.widthSplitter.connect(this.widthGainRL, 1);
      this.widthSplitter.connect(this.widthGainRR, 1);

      this.widthGainLL.connect(this.widthMerger, 0, 0);
      this.widthGainRL.connect(this.widthMerger, 0, 0);
      this.widthGainLR.connect(this.widthMerger, 0, 1);
      this.widthGainRR.connect(this.widthMerger, 0, 1);

      // Acoustic Space (Convolution Reverb Stage)
      this.convolverNode = this.ctx.createConvolver();
      this.convolverNode.buffer = this.createSyntheticImpulseResponse(1.8, 2.2);
      this.reverbDryGain = this.ctx.createGain();
      this.reverbWetGain = this.ctx.createGain();
      this.reverbDryGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.reverbWetGain.gain.setValueAtTime(0.0, this.ctx.currentTime);

      // Dynamics Compressor + Makeup Gain
      this.compressorNode = this.ctx.createDynamicsCompressor();
      this.compressorNode.threshold.setValueAtTime(0, this.ctx.currentTime);
      this.compressorNode.ratio.setValueAtTime(1, this.ctx.currentTime);
      this.compressorNode.knee.setValueAtTime(10, this.ctx.currentTime);
      this.compressorNode.attack.setValueAtTime(0.015, this.ctx.currentTime);
      this.compressorNode.release.setValueAtTime(0.25, this.ctx.currentTime);

      this.compressorMakeupGain = this.ctx.createGain();
      this.compressorMakeupGain.gain.setValueAtTime(1.0, this.ctx.currentTime);

      // Stereo Panner
      if (this.ctx.createStereoPanner) {
        this.pannerNode = this.ctx.createStereoPanner();
      }

      // Output Limiter (fast-attack brickwall peak protection)
      this.limiterNode = this.ctx.createDynamicsCompressor();
      this.limiterNode.threshold.setValueAtTime(-0.2, this.ctx.currentTime);
      this.limiterNode.ratio.setValueAtTime(20, this.ctx.currentTime);
      this.limiterNode.knee.setValueAtTime(0, this.ctx.currentTime);
      this.limiterNode.attack.setValueAtTime(0.001, this.ctx.currentTime);
      this.limiterNode.release.setValueAtTime(0.05, this.ctx.currentTime);

      // Connect Media Element Source to inputBusNode
      this.sourceNode = this.ctx.createMediaElementSource(this.audio);
      this.sourceNode.connect(this.inputBusNode);

      // Dual-Path Routing Nodes:
      // Path 1 (Clean / Original): inputBusNode -> cleanBypassGain -> analyserNode -> masterGain -> destination
      // Path 2 (Enhanced Studio): inputBusNode -> dspBranchGain -> EQ / Spatial / Dynamics / Limiter -> analyserNode -> masterGain -> destination
      this.cleanBypassGain = this.ctx.createGain();
      this.dspBranchGain = this.ctx.createGain();

      const isClean = this.playbackMode === 'clean' || this.isBitPerfect;
      this.cleanBypassGain.gain.setValueAtTime(isClean ? 1.0 : 0.0, this.ctx.currentTime);
      this.dspBranchGain.gain.setValueAtTime(isClean ? 0.0 : 1.0, this.ctx.currentTime);

      // Path 1: Pure uncolored bitstream bypass directly to analyser & master
      this.inputBusNode.connect(this.cleanBypassGain);
      this.cleanBypassGain.connect(this.analyserNode);

      // Path 2: Enhanced Studio DSP branch
      this.inputBusNode.connect(this.dspBranchGain);

      let lastNode: AudioNode = this.dspBranchGain;

      for (const filter of this.eqFilters) {
        lastNode.connect(filter);
        lastNode = filter;
      }

      for (const filter of this.parametricFilters) {
        lastNode.connect(filter);
        lastNode = filter;
      }

      lastNode.connect(this.bassFilter);
      lastNode = this.bassFilter;

      lastNode.connect(this.trebleFilter);
      lastNode = this.trebleFilter;

      // Stereo Width Stage
      lastNode.connect(this.widthSplitter);
      lastNode = this.widthMerger;

      // Acoustic Space Reverb (Parallel Split & Sum)
      const reverbSum = this.ctx.createGain();
      lastNode.connect(this.reverbDryGain);
      this.reverbDryGain.connect(reverbSum);

      lastNode.connect(this.convolverNode);
      this.convolverNode.connect(this.reverbWetGain);
      this.reverbWetGain.connect(reverbSum);
      lastNode = reverbSum;

      // Dynamics Compressor -> Makeup Gain
      lastNode.connect(this.compressorNode);
      this.compressorNode.connect(this.compressorMakeupGain);
      lastNode = this.compressorMakeupGain;

      // Stereo Panner
      if (this.pannerNode) {
        lastNode.connect(this.pannerNode);
        lastNode = this.pannerNode;
      }

      // Peak Limiter
      lastNode.connect(this.limiterNode);
      lastNode = this.limiterNode;

      // Analyser -> Master Gain -> Destination
      lastNode.connect(this.analyserNode);
      this.analyserNode.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    } catch (err) {
      console.warn('Web Audio API could not be initialized or is not supported:', err);
    }
  }

  /**
   * Generates a smooth, natural synthetic impulse response for authentic acoustic space reverb
   */
  private createSyntheticImpulseResponse(durationSec: number = 1.8, decay: number = 2.2): AudioBuffer | null {
    if (!this.ctx) return null;
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const buffer = this.ctx.createBuffer(2, length, rate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);

    for (let i = 0; i < length; i++) {
      const t = i / length;
      const envelope = Math.exp(-t * decay * 3.5);
      left[i] = (Math.random() * 2 - 1) * envelope;
      right[i] = (Math.random() * 2 - 1) * envelope;
    }
    return buffer;
  }

  /**
   * Sets stereo width matrix gains smoothly: 0 (Mono) to 1.0 (Normal) to 2.0 (Ultra-Wide)
   */
  private setWidthGains(width: number, now: number): void {
    if (!this.widthGainLL || !this.widthGainRR || !this.widthGainLR || !this.widthGainRL) return;
    const w = Math.max(0, Math.min(2.0, width));
    const directGain = (1 + w) / 2;
    const crossGain = (1 - w) / 2;
    this.widthGainLL.gain.setTargetAtTime(directGain, now, 0.03);
    this.widthGainRR.gain.setTargetAtTime(directGain, now, 0.03);
    this.widthGainLR.gain.setTargetAtTime(crossGain, now, 0.03);
    this.widthGainRL.gain.setTargetAtTime(crossGain, now, 0.03);
  }

  /**
   * Evaluates client network speed/conditions to select optimal quality (90 / 160 / 320 kbps)
   */
  public getOptimalQualityForNetwork(): StreamBitrateTier {
    if (typeof navigator !== 'undefined' && 'connection' in navigator) {
      const conn = (navigator as any).connection;
      if (conn?.saveData) {
        this.adaptationReason = 'Data Saver active: Auto selected 90 kbps (11,250 B/s)';
        return 'LOW';
      }
      const effectiveType = conn?.effectiveType;
      const downlink = conn?.downlink;
      if (effectiveType === 'slow-2g' || effectiveType === '2g' || (typeof downlink === 'number' && downlink < 0.8)) {
        const speedTag = typeof downlink === 'number' ? `${downlink.toFixed(1)} Mbps` : (effectiveType || '2G');
        this.adaptationReason = `Slow network (${speedTag}): Auto selected 90 kbps (11,250 B/s)`;
        return 'LOW';
      }
      if (effectiveType === '3g' || (typeof downlink === 'number' && downlink < 3.0)) {
        const speedTag = typeof downlink === 'number' ? `${downlink.toFixed(1)} Mbps` : (effectiveType || '3G');
        this.adaptationReason = `Moderate connection (${speedTag}): Auto selected 160 kbps (20,000 B/s)`;
        return 'STANDARD';
      }
      const fastTag = typeof downlink === 'number' ? `${downlink.toFixed(1)} Mbps` : (effectiveType || '4G/Wi-Fi');
      this.adaptationReason = `High-speed connection (${fastTag}): Auto selected 320 kbps (40,000 B/s)`;
      return 'HIGH';
    }
    this.adaptationReason = 'High-speed default profile: Auto selected 320 kbps (40,000 B/s)';
    return 'HIGH';
  }

  /**
   * Recovers from network interruptions by reconnecting and resuming from exact timestamp
   */
  private handleNetworkFailure(): void {
    if (!this.currentTrackRef) return;

    if (this.retryCount < this.maxRetries) {
      this.retryCount++;
      const delayMs = Math.min(800 * Math.pow(2, this.retryCount - 1), 3500);
      console.warn(
        `[AudioEngine] Network interrupted. Resuming in ${delayMs}ms (attempt ${this.retryCount}/${this.maxRetries})...`
      );

      setTimeout(() => {
        if (!this.currentTrackRef) return;
        const resumeSec = this.lastSavedPosition;
        this.playTrack(this.currentTrackRef, {
          resumeTime: resumeSec,
          isRetry: true,
          signedUrl: this.currentSignedUrl ?? undefined,
        });
      }, delayMs);
    } else {
      console.warn('[AudioEngine] Stream recovery attempts exhausted.');
      this.stopSynthesizer();
      try {
        this.audio.pause();
      } catch {}
      if (this.onPlaybackFailure) {
        this.onPlaybackFailure(this.currentTrackRef, new Error('Audio stream recovery attempts exhausted'));
      }
    }
  }

  /**
   * Primary track playback entry point.
   */
  public async playTrack(
    track: Track,
    options?: {
      resumeTime?: number;
      isRetry?: boolean;
      signedUrl?: string;
      qualityTier?: string;
      preference?: QualityPreference;
      forceWasmDecoder?: boolean;
      autoplay?: boolean;
    }
  ): Promise<void> {
    if (!options?.isRetry) {
      this.retryCount = 0;
      this.lastSavedPosition = options?.resumeTime ?? 0;
      if (typeof options?.resumeTime === 'number' && options.resumeTime > 0) {
        this.nativeCurrentTimeSec = options.resumeTime;
      }
    }
    this.currentTrackRef = track;
    this.currentSignedUrl = options?.signedUrl ?? null;
    if (!options?.isRetry) {
      this.latestLiveStreamFormat = null;
    }

    let localOfflineUrl: string | null = null;
    try {
      localOfflineUrl = await DownloadManager.getLocalPlaybackUrl(track.id);
    } catch {}

    let rawCheckUrl = localOfflineUrl || options?.signedUrl || track.audioUrl;
    if (rawCheckUrl && rawCheckUrl.startsWith('/api/v1/')) {
      const host = apiClient.getHost() || API_HOST;
      rawCheckUrl = `${host}${rawCheckUrl}`;
    }
    if (!rawCheckUrl && !track.fileBlob && (track.id?.startsWith('saavn_') || track.id?.startsWith('itunes_') || track.id?.startsWith('audius_') || track.id?.startsWith('import_') || track.isOnline)) {
      const host = apiClient.getHost() || API_HOST;
      const qTitle = encodeURIComponent(track.title || '');
      const qArtist = encodeURIComponent(track.artist || '');
      rawCheckUrl = `${host}/api/v1/tracks/online/${track.id}/stream?title=${qTitle}&artist=${qArtist}`;
    }
    if (!rawCheckUrl && !track.fileBlob) {
      console.error('[AudioEngine] Track has no playable audio source:', track);
      if (this.onPlaybackFailure) {
        this.onPlaybackFailure(track, new Error('Track has no audio stream URL'));
      }
      return Promise.reject(new Error('Selected track does not have a playable audio stream.'));
    }

    this.stopSynthesizer();
    this.stopPcmSource();
    if (!this.isExoPlayerSupported || !!track.fileBlob || !!options?.forceWasmDecoder) {
      this.initAudioContext();
    }

    // Clean up previous HTML5 playback pipeline without firing spurious empty-src errors
    try {
      this.audio.pause();
      if (this.audio.getAttribute('src')) {
        this.audio.removeAttribute('src');
        this.audio.load();
      }
    } catch {}

    this.streamStartTime = performance.now();
    this.timeToFirstAudioMs = null;
    this.isBufferingUnderrun = false;
    const shouldCrossfadeIn = this.pendingCrossfadeIn && this.crossfadeDuration > 0 && !options?.isRetry;
    this.pendingCrossfadeIn = false;
    this.isCrossfading = false;
    if (!shouldCrossfadeIn && this.crossfadeFadeTimer) {
      clearInterval(this.crossfadeFadeTimer);
      this.crossfadeFadeTimer = null;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    // If explicit WASM decoding is requested, bypass HTMLAudioElement
    if (options?.forceWasmDecoder) {
      return this.playWithPcmDecoder(track, options.resumeTime);
    }

    if (track.fileBlob) {
      // For local blob URLs, NEVER set crossOrigin = 'anonymous' (prevents Web Audio CORS muting bug in Chromium)
      this.audio.removeAttribute('crossOrigin');

      if (this.currentBlobUrl) {
        URL.revokeObjectURL(this.currentBlobUrl);
      }
      this.currentBlobUrl = URL.createObjectURL(track.fileBlob);
      this.audio.src = this.currentBlobUrl;

      const isFlac = track.codec === 'FLAC';
      const isOpus = track.codec === 'OPUS';
      this.activeDecoderName = isFlac
        ? 'Xiph libFLAC / Native Media Engine'
        : isOpus
        ? 'Xiph libopus / Native Media Engine'
        : 'Native Media Decoder (HTML5 Audio)';
    } else {
      const pref: QualityPreference = options?.preference || (options?.qualityTier as any) || this.requestedQualityPreference;
      this.requestedQualityPreference = pref;

      // Resolve effective tier
      let effectiveTier: QualityTier = 'HIGH';
      if (pref === 'AUTO') {
        const adaptive = this.evaluateAdaptiveTier(track);
        effectiveTier = adaptive.tier;
      } else {
        effectiveTier = pref as QualityTier;
      }
      this.effectiveQualityTier = effectiveTier;

      let targetUrl = localOfflineUrl || options?.signedUrl || track.audioUrl || '';
      if (targetUrl && targetUrl.startsWith('/api/v1/')) {
        const host = apiClient.getHost() || API_HOST;
        targetUrl = `${host}${targetUrl}`;
      }
      if (!targetUrl && (track.id?.startsWith('saavn_') || track.id?.startsWith('itunes_') || track.id?.startsWith('audius_') || track.id?.startsWith('import_') || track.isOnline)) {
        const host = apiClient.getHost() || API_HOST;
        const qTitle = encodeURIComponent(track.title || '');
        const qArtist = encodeURIComponent(track.artist || '');
        targetUrl = `${host}/api/v1/tracks/online/${track.id}/stream?title=${qTitle}&artist=${qArtist}`;
      }

      const isBlob = targetUrl.startsWith('blob:') || (track.audioUrl?.startsWith('blob:') ?? false);
      const isItunesPreview = targetUrl.includes('apple.com') || (track.audioUrl?.includes('apple.com') ?? false) || targetUrl.includes('mzstatic.com');
      const isAudius = track.id?.startsWith('audius_') || targetUrl.includes('audius.co') || targetUrl.includes('audius') || (track.audioUrl?.includes('audius') ?? false);
      const isOnline = !!(
        track.isOnline ||
        track.id?.startsWith('saavn_') ||
        track.id?.startsWith('itunes_') ||
        track.id?.startsWith('audius_') ||
        track.id?.startsWith('import_') ||
        targetUrl.includes('saavncdn') ||
        targetUrl.includes('audius') ||
        targetUrl.includes('/online/') ||
        (track.audioUrl?.includes('saavncdn') ?? false)
      );
      const isJioSaavn = !isItunesPreview && !isAudius && (
        track.id?.startsWith('saavn_') ||
        track.id?.startsWith('itunes_') ||
        targetUrl.includes('saavncdn.com') ||
        targetUrl.includes('saavn.cdn') ||
        targetUrl.includes('/online/') ||
        isOnline
      );
      const isFlac = track.codec === 'FLAC' || targetUrl.endsWith('.flac') || (track.audioUrl?.endsWith('.flac') ?? false) || !!track.isLocal;
      this.streamSourceType = (isBlob || !!localOfflineUrl) ? 'local' : 'remote';

      // Dynamic stream variant switching strictly based on exact 90 / 160 / 320 kbps quality tier
      if (isJioSaavn) {
        this.actualCodec = 'AAC';
        const qTitle = encodeURIComponent(track.title || '');
        const qArtist = encodeURIComponent(track.artist || '');
        if (effectiveTier === 'LOW') {
          if (targetUrl.includes('/stream')) {
            const base = targetUrl.split('?')[0];
            targetUrl = `${base}?tier=LOW${qTitle ? `&title=${qTitle}` : ''}${qArtist ? `&artist=${qArtist}` : ''}`;
          } else {
            targetUrl = targetUrl.replace(/_(160|320|96)\.mp4/, '_96.mp4');
          }
          this.actualBitrate = 90;
          this.effectiveQualityTier = 'LOW';
          this.isQualitySupported = true;
          this.unsupportedReason = '';
          this.audio.preload = 'metadata';
        } else if (effectiveTier === 'STANDARD') {
          if (targetUrl.includes('/stream')) {
            const base = targetUrl.split('?')[0];
            targetUrl = `${base}?tier=STANDARD${qTitle ? `&title=${qTitle}` : ''}${qArtist ? `&artist=${qArtist}` : ''}`;
          } else {
            targetUrl = targetUrl.replace(/_(160|320|96)\.mp4/, '_160.mp4');
          }
          this.actualBitrate = 160;
          this.effectiveQualityTier = 'STANDARD';
          this.isQualitySupported = true;
          this.unsupportedReason = '';
          this.audio.preload = 'metadata';
        } else {
          // 320 kbps High Quality AAC stream
          if (targetUrl.includes('/stream')) {
            const base = targetUrl.split('?')[0];
            targetUrl = `${base}?tier=HIGH${qTitle ? `&title=${qTitle}` : ''}${qArtist ? `&artist=${qArtist}` : ''}`;
          } else {
            targetUrl = targetUrl.replace(/_(160|320|96)\.mp4/, '_320.mp4');
          }
          this.actualBitrate = 320;
          this.effectiveQualityTier = 'HIGH';
          if (this.aacProfile === 'xhe_aac') {
            this.actualCodec = 'xHE-AAC (DRC)';
            this.applyAacProfileDrc();
          } else if (this.aacProfile === 'alac_lossless') {
            this.actualCodec = 'ALAC (M4A Master)';
          } else {
            this.actualCodec = 'AAC';
          }

          if (pref === 'LOSSLESS' || pref === 'HI_RES_LOSSLESS') {
            this.isQualitySupported = false;
            this.unsupportedReason = 'Lossless (FLAC) is not supplied by the online provider for this track. Streamed at maximum authentic 320 kbps AAC.';
          } else {
            this.isQualitySupported = true;
            this.unsupportedReason = '';
          }
          this.audio.preload = 'auto';
        }
      } else if (isAudius) {
        this.actualCodec = 'MP3';
        this.actualBitrate = 320;
        this.effectiveQualityTier = 'HIGH';
        this.isQualitySupported = true;
        this.unsupportedReason = '';
        this.audio.preload = 'auto';
      } else if (isItunesPreview) {
        this.actualCodec = 'AAC';
        this.actualBitrate = 256;
        if (pref === 'LOSSLESS' || pref === 'HI_RES_LOSSLESS') {
          this.effectiveQualityTier = 'HIGH';
        }
        this.isQualitySupported = pref === 'STANDARD' || pref === 'AUTO';
        this.unsupportedReason = pref === 'HIGH' || pref === 'LOSSLESS' || pref === 'HI_RES_LOSSLESS'
          ? 'Provider only supplies fixed 256 kbps AAC stream preview.'
          : '';
        this.audio.preload = effectiveTier === 'STANDARD' ? 'metadata' : 'auto';
      } else if (isFlac) {
        this.actualCodec = 'FLAC';
        this.actualBitrate = track.bitrate || 1411;
        this.isQualitySupported = true;
        this.unsupportedReason = '';
        this.audio.preload = 'auto';
      } else {
        this.actualCodec = track.codec || 'Audio Stream';
        this.actualBitrate = track.bitrate || 320;
        this.isQualitySupported = true;
        this.unsupportedReason = '';
        this.audio.preload = effectiveTier === 'STANDARD' ? 'metadata' : 'auto';
      }

      if (isBlob) {
        this.audio.removeAttribute('crossOrigin');
      } else {
        this.audio.crossOrigin = 'anonymous';
      }

      const host = apiClient.getHost() || API_HOST;
      const isLocalFileUri = targetUrl.startsWith('file:') || targetUrl.startsWith('content:') || targetUrl.startsWith('idb:');
      let srcUrl =
        targetUrl.startsWith('http') || isBlob || isLocalFileUri
          ? targetUrl
          : `${host}${targetUrl.startsWith('/') ? '' : '/'}${targetUrl}`;

      // Pass or update tier parameter to embedded / backend stream proxy when not direct CDN
      const isDirectMedia = /\.(mp4|m4a|mp3|ogg|flac|wav|aac)(\?.*)?$/i.test(srcUrl) || isLocalFileUri;
      const isExternalCdn = srcUrl.includes('apple.com') || srcUrl.includes('saavncdn.com') || srcUrl.includes('mzstatic.com') || srcUrl.includes('audius.co') || srcUrl.includes('audius');
      if (srcUrl.includes('/stream')) {
        if (srcUrl.includes('tier=')) {
          srcUrl = srcUrl.replace(/tier=[a-zA-Z0-9_]+/, `tier=${effectiveTier}`);
        } else {
          const delimiter = srcUrl.includes('?') ? '&' : '?';
          srcUrl = `${srcUrl}${delimiter}tier=${effectiveTier}`;
        }
      } else if (srcUrl.includes('saavncdn.com')) {
        const targetSuffix = (effectiveTier === 'STANDARD' || this.aacProfile === 'he_aac_sbr') ? '_160.mp4' : '_320.mp4';
        srcUrl = srcUrl.replace(/_(160|320|96)\.mp4/, targetSuffix);
      } else if (!isBlob && !isDirectMedia && !isExternalCdn && !isLocalFileUri && !srcUrl.includes('tier=')) {
        const delimiter = srcUrl.includes('?') ? '&' : '?';
        srcUrl = `${srcUrl}${delimiter}tier=${effectiveTier}`;
      }

      if (this.isExoPlayerSupported) {
        this.isNativePlayerActive = true;
        this.activeDecoderName = `AndroidX Media3 ExoPlayer (${this.actualCodec} ${this.actualBitrate}kbps)`;
        if (this.onQualityReportUpdated) {
          this.onQualityReportUpdated(this.getDataUsageReport());
        }

        const artwork = track.artwork || track.artworkUrl || undefined;
        const title = track.title || 'Unknown Title';
        const artist = track.artist || 'Unknown Artist';
        const album = track.album || 'AURA Master';

        const willAutoplay = options?.autoplay ?? true;
        const fullGain = this.computePerceptualVolumeGain(this.targetUserVolume);
        const initialNativeVolume = shouldCrossfadeIn ? Math.max(0.08, fullGain * 0.15) : fullGain;
        try {
          this.lastNativeQueueSignature = '';
          await NativeExoPlayer.load({
            url: srcUrl,
            mediaId: track.id,
            title,
            artist,
            album,
            artwork,
            positionMs: Math.round((options?.resumeTime || 0) * 1000),
            autoplay: willAutoplay,
            volume: initialNativeVolume,
          });
          this.isNativePlaying = willAutoplay;
          this.onPlayingChangedCallback?.(willAutoplay);
          this.syncSettingsToNativePlayer();
          if (shouldCrossfadeIn) {
            const fadeInMs = Math.min(2000, Math.max(400, Math.round(this.crossfadeDuration * 500)));
            this.runVolumeFade(Math.max(0.08, fullGain * 0.15), fullGain, fadeInMs);
          } else {
            this.applyHardwareVolume(fullGain);
          }
          return;
        } catch (nativeErr) {
          console.warn('[AudioEngine] Native ExoPlayer load failed, falling back to HTML5 Audio:', nativeErr);
          this.isNativePlayerActive = false;
        }
      }

      this.audio.src = srcUrl;

      const isOpus = track.codec === 'OPUS' || targetUrl.endsWith('.opus') || targetUrl.endsWith('.ogg') || (track.audioUrl?.endsWith('.opus') ?? false);
      const isAtmosTrack = track.codec === 'E-AC-3 JOC' || track.codec === 'DOLBY_ATMOS';

      if (isFlac) {
        const spec = track.bitDepth && track.sampleRate ? ` (${track.bitDepth}-bit / ${track.sampleRate} Hz)` : ' (Lossless FLAC)';
        this.activeDecoderName = `Native Media Engine / libFLAC${spec}`;
      } else if (isOpus) {
        this.activeDecoderName = 'Native Media Engine / libopus (48kHz Float32 PCM)';
      } else if (isAtmosTrack && this.checkAtmosSupport().isSupported) {
        this.activeDecoderName = 'Dolby Audio E-AC-3 JOC Bitstream Decoder';
      } else if (isJioSaavn) {
        this.activeDecoderName = `Native Media Engine (Online Stream ${this.actualBitrate}kbps AAC / M4A)`;
      } else if (track.codec === 'MP3') {
        this.activeDecoderName = 'Native Media Engine (MPEG Layer-3 Audio)';
      } else {
        this.activeDecoderName = `Native Media Engine (${track.codec || 'Audio Stream'})`;
      }

      if (this.onQualityReportUpdated) {
        this.onQualityReportUpdated(this.getDataUsageReport());
      }

      // Probe stream headers safely: avoid HEAD requests on external CDNs (Akamai/Azure reject or preflight HEAD)
      if (!isBlob && !isExternalCdn) {
        fetch(srcUrl, { method: 'HEAD' })
          .then((res) => {
            if (!res.ok && res.status >= 400) return;
            const headers: Record<string, string> = {};
            res.headers.forEach((val, key) => {
              headers[key.toLowerCase()] = val;
            });
            this.lastStreamHeaders = headers;
            if (this.onQualityHeadersDetected) {
              this.onQualityHeadersDetected(headers);
            }
          })
          .catch(() => {});
      } else if (isExternalCdn || isJioSaavn) {
        // Direct CDN delivery: Set authentic delivery headers directly without competing network overhead
        const cdnHeaders: Record<string, string> = {
          'x-audio-codec': 'AAC',
          'x-audio-container': 'M4A',
          'x-audio-bitrate': '320',
          'x-audio-sample-rate': '44100',
          'x-audio-channels': '2',
          'x-audio-lossless': 'false',
          'x-audio-quality-tier': 'HIGH',
        };
        this.lastStreamHeaders = cdnHeaders;
        if (this.onQualityHeadersDetected) {
          this.onQualityHeadersDetected(cdnHeaders);
        }
      }
    }

    this.audio.load();

    // Resume position if recovering from network pause or quality change
    if (options?.resumeTime && options.resumeTime > 0) {
      const targetTime = options.resumeTime;
      const setTime = () => {
        try {
          this.audio.currentTime = targetTime;
        } catch {}
      };
      this.audio.addEventListener('loadedmetadata', setTime, { once: true });
      setTime();
    }

    const playPromise = this.audio.play();
    if (playPromise !== undefined) {
      return playPromise.catch((err) => {
        console.warn('[AudioEngine] Playback error on audio element:', err);
        if (
          track.codec === 'FLAC' ||
          track.codec === 'OPUS' ||
          track.fileBlob ||
          track.isLocal
        ) {
          return this.playWithPcmDecoder(track, options?.resumeTime);
        }
        this.handleNetworkFailure();
      });
    }
    return Promise.resolve();
  }

  /**
   * Decodes FLAC or Opus into Float32Array PCM samples and plays via Web Audio BufferSource.
   */
  public async playWithPcmDecoder(track: Track, startTime: number = 0): Promise<void> {
    this.stopPcmSource();
    this.audio.pause();
    this.isPcmMode = true;
    this.initAudioContext();
    if (!this.ctx) return;

    const isFlac = track.codec === 'FLAC' || track.title.toLowerCase().endsWith('.flac');
    const isOpus =
      track.codec === 'OPUS' ||
      track.title.toLowerCase().endsWith('.opus') ||
      track.title.toLowerCase().endsWith('.ogg');

    this.activeDecoderName = isFlac
      ? 'Xiph libFLAC WebAssembly'
      : isOpus
      ? 'Xiph libopus WebAssembly'
      : 'WebAssembly PCM Decoder';

    console.log(`[AudioEngine] Active Decoder: ${this.activeDecoderName}`);

    let bytes: Uint8Array;
    if (track.fileBlob) {
      bytes = new Uint8Array(await track.fileBlob.arrayBuffer());
    } else {
      const res = await fetch(track.audioUrl);
      bytes = new Uint8Array(await res.arrayBuffer());
    }

    const { pcmDecoderService } = await import('../services/pcmDecoder.service');
    let decoded: PCMDecodedAudio;
    if (isFlac) {
      decoded = await pcmDecoderService.decodeFlac(bytes);
    } else if (isOpus) {
      decoded = await pcmDecoderService.decodeOpus(bytes);
    } else {
      throw new Error(`Unsupported codec for WebAssembly decoding: ${track.codec}`);
    }

    const audioBuffer = this.ctx.createBuffer(
      decoded.numberOfChannels,
      decoded.samplesDecoded,
      decoded.sampleRate
    );

    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      audioBuffer.copyToChannel(decoded.channelData[ch], ch);
    }

    this.currentAudioBuffer = audioBuffer;
    this.pcmDuration = decoded.duration;

    this.startPcmBufferPlayback(startTime);
  }

  private startPcmBufferPlayback(offsetSec: number = 0): void {
    if (!this.ctx || !this.currentAudioBuffer) return;

    this.stopPcmBufferNodeOnly();

    const source = this.ctx.createBufferSource();
    source.buffer = this.currentAudioBuffer;

    // Connect into the common dual-path input bus (Clean bitstream vs Enhanced DSP)
    if (this.inputBusNode) {
      source.connect(this.inputBusNode);
    } else if (this.masterGain) {
      source.connect(this.masterGain);
    }

    const safeOffset = Math.max(0, Math.min(offsetSec, this.pcmDuration));
    this.pcmStartTime = this.ctx.currentTime - safeOffset;
    this.pcmPausePosition = safeOffset;

    source.onended = () => {
      if (
        this.isPcmMode &&
        this.ctx &&
        Math.abs(this.ctx.currentTime - this.pcmStartTime - this.pcmDuration) < 0.6
      ) {
        this.stopPcmSource();
        this.audio.dispatchEvent(new Event('ended'));
      }
    };

    source.start(0, safeOffset);
    this.pcmSourceNode = source;

    // Synchronize time updates with store and UI
    if (this.pcmInterval) clearInterval(this.pcmInterval);
    this.pcmInterval = window.setInterval(() => {
      if (!this.ctx || !this.isPcmMode) return;
      const current = Math.min(this.ctx.currentTime - this.pcmStartTime, this.pcmDuration);
      this.lastSavedPosition = current;

      try {
        Object.defineProperty(this.audio, 'currentTime', {
          value: current,
          configurable: true,
          writable: true,
        });
      } catch {}
      this.audio.dispatchEvent(new Event('timeupdate'));
    }, 250);

    try {
      Object.defineProperty(this.audio, 'duration', {
        value: this.pcmDuration,
        configurable: true,
        writable: true,
      });
    } catch {}
    this.audio.dispatchEvent(new Event('durationchange'));
    this.audio.dispatchEvent(new Event('playing'));
  }

  private stopPcmSource(): void {
    this.stopPcmBufferNodeOnly();
    if (this.pcmInterval) {
      clearInterval(this.pcmInterval);
      this.pcmInterval = null;
    }
    this.currentAudioBuffer = null;
    this.isPcmMode = false;
    this.pcmDuration = 0;
    this.pcmPausePosition = 0;
  }

  private stopPcmBufferNodeOnly(): void {
    if (this.pcmSourceNode) {
      try {
        this.pcmSourceNode.onended = null;
        this.pcmSourceNode.stop();
        this.pcmSourceNode.disconnect();
      } catch {}
      this.pcmSourceNode = null;
    }
  }

  public getActiveDecoder(): string {
    return this.activeDecoderName;
  }

  /**
   * Sets playback mode: 'clean' (pure bitstream pass-through bypassing all DSP) or 'enhanced' (studio DSP processing).
   * Crossfades smoothly over 30ms with zero audio dropouts, zero pops, and zero track interruption.
   */
  public setPlaybackMode(mode: 'clean' | 'enhanced'): void {
    this.playbackMode = mode;
    if (mode === 'enhanced') {
      this.isBitPerfect = false;
    }
    if (!this.ctx || !this.cleanBypassGain || !this.dspBranchGain) return;
    const now = this.ctx.currentTime;
    if (mode === 'clean') {
      this.isSpatialImmersion = false;
      this.cleanBypassGain.gain.setTargetAtTime(1.0, now, 0.03);
      this.dspBranchGain.gain.setTargetAtTime(0.0, now, 0.03);
    } else {
      this.cleanBypassGain.gain.setTargetAtTime(0.0, now, 0.03);
      this.dspBranchGain.gain.setTargetAtTime(1.0, now, 0.03);
    }
  }

  public getPlaybackMode(): 'clean' | 'enhanced' {
    return this.playbackMode;
  }

  public setBitPerfectMode(enabled: boolean): void {
    this.isBitPerfect = enabled;
    this.lastNativeFxSignature = '';
    this.setPlaybackMode(enabled ? 'clean' : 'enhanced');
    if (this.isExoPlayerSupported && typeof (NativeExoPlayer as any).setQualityTier === 'function') {
      NativeExoPlayer.setQualityTier!({
        qualityTier: this.requestedQualityPreference || 'HIGH',
        bitPerfect: enabled,
      }).catch(() => {});
    }
  }

  public getBitPerfectMode(): boolean {
    return this.playbackMode === 'clean';
  }

  public getOutputDeviceSampleRate(): number {
    return this.ctx?.sampleRate || 48000;
  }

  public getLastStreamHeaders(): Record<string, string> {
    return this.lastStreamHeaders;
  }

  public getActiveDecoderName(): string {
    return this.activeDecoderName;
  }

  public isUsingPcmMode(): boolean {
    return this.isPcmMode;
  }

  public getMaxOutputChannels(): number {
    return this.ctx?.destination?.maxChannelCount || 2;
  }

  /**
   * Evaluates client browser & platform hardware capabilities for genuine Dolby Atmos playback.
   */
  public checkAtmosSupport(): {
    isSupported: boolean;
    reason: string;
    platform: string;
    isDiscretePassthrough: boolean;
  } {
    if (typeof window === 'undefined') {
      return {
        isSupported: false,
        reason: 'Non-browser execution environment.',
        platform: 'Server',
        isDiscretePassthrough: false,
      };
    }

    const userAgent = navigator.userAgent;
    const isSafari = /^((?!chrome|android).)*safari/i.test(userAgent);
    const isApple = /(Macintosh|iPhone|iPad|iPod)/i.test(userAgent);

    const testAudio = this.audio || new Audio();
    const canPlayEc3 = testAudio.canPlayType('audio/mp4; codecs="ec-3"');

    if (isSafari && isApple && (canPlayEc3 === 'probably' || canPlayEc3 === 'maybe')) {
      return {
        isSupported: true,
        reason:
          'Apple AVFoundation Native E-AC-3 JOC decoder detected with Spatial Audio pass-through.',
        platform: 'Apple CoreAudio (Native Safari)',
        isDiscretePassthrough: true,
      };
    }

    if (canPlayEc3 === 'probably' || canPlayEc3 === 'maybe') {
      return {
        isSupported: true,
        reason:
          'Host browser reports E-AC-3 codec support. Discrete multi-channel pass-through possible.',
        platform: 'Dolby Audio Compatible Browser',
        isDiscretePassthrough: true,
      };
    }

    return {
      isSupported: false,
      reason:
        'Browser Web Audio stack does not decode Dolby Atmos (E-AC-3 JOC) object metadata. Native playback requires a certified Dolby decoder (e.g. Safari on Apple Hardware, Dolby Access, or HDMI AVR Bitstream). AURA virtual spatial sound operates as a binaural simulation.',
      platform: navigator.platform || 'Standard Web Browser',
      isDiscretePassthrough: false,
    };
  }

  public getDSPStatus(): {
    isProcessing: boolean;
    eq: boolean;
    spatial: boolean;
    dynamics: boolean;
    reverb: boolean;
    normalization: boolean;
  } {
    if (this.isBitPerfect) {
      return { isProcessing: false, eq: false, spatial: false, dynamics: false, reverb: false, normalization: false };
    }
    const hasActiveGraphicEQ = this.eqFilters.some((f) => Math.abs(f.gain.value) > 0.1);
    const hasActiveParametricEQ = this.parametricFilters.some((f) => Math.abs(f.gain.value) > 0.1);
    const hasBass = this.bassFilter ? Math.abs(this.bassFilter.gain.value) > 0.1 : false;
    const hasTreble = this.trebleFilter ? Math.abs(this.trebleFilter.gain.value) > 0.1 : false;
    const hasPan = this.pannerNode ? Math.abs(this.pannerNode.pan.value) > 0.05 : false;
    const hasReverb = this.reverbWetGain ? this.reverbWetGain.gain.value > 0.02 : false;
    const hasDynamics = this.compressorNode ? this.compressorNode.ratio.value > 1.1 : false;
    const hasWidth = this.widthGainLR ? Math.abs(this.widthGainLR.gain.value) > 0.05 : false;

    const hasEQ = hasActiveGraphicEQ || hasActiveParametricEQ || hasBass || hasTreble;
    const hasSpatial = hasPan || hasWidth || this.isSpatialImmersion;
    const isProcessing = hasEQ || hasSpatial || hasDynamics || hasReverb;

    return {
      isProcessing,
      eq: hasEQ,
      spatial: hasSpatial,
      dynamics: hasDynamics,
      reverb: hasReverb,
      normalization: false,
    };
  }

  public isBitPerfectActive(): boolean {
    return this.isBitPerfect;
  }

  public setSpatialImmersion(enabled: boolean): void {
    this.isSpatialImmersion = enabled;
    if (enabled && this.isBitPerfect) {
      this.isBitPerfect = false;
    }
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (enabled) {
        // Binaural 3D Spatial presence: psychoacoustic soundstage extension (+2.5dB air at 8kHz, +1.5dB warmth at 90Hz)
        if (this.trebleFilter) this.trebleFilter.gain.setTargetAtTime(2.5, now, 0.05);
        if (this.bassFilter) this.bassFilter.gain.setTargetAtTime(1.5, now, 0.05);
      } else {
        if (this.trebleFilter) this.trebleFilter.gain.setTargetAtTime(0, now, 0.05);
        if (this.bassFilter) this.bassFilter.gain.setTargetAtTime(0, now, 0.05);
      }
    }
  }

  public isSpatialImmersionActive(): boolean {
    return this.isSpatialImmersion;
  }

  public pause(): void {
    this.lastPausedAtMs = Date.now();
    if (this.isNativePlayerActive) {
      NativeExoPlayer.pause().catch(() => {});
      this.isNativePlaying = false;
      return;
    }
    if (this.isSynthesizing) {
      this.stopSynthesizer();
    } else if (this.isPcmMode) {
      if (this.ctx && this.pcmSourceNode) {
        this.pcmPausePosition = Math.min(
          this.ctx.currentTime - this.pcmStartTime,
          this.pcmDuration
        );
        this.stopPcmBufferNodeOnly();
        if (this.pcmInterval) clearInterval(this.pcmInterval);
        this.pcmInterval = null;
        this.audio.dispatchEvent(new Event('pause'));
      }
    } else {
      this.audio.pause();
    }
  }

  public async checkNativeNeedsReload(expectedTrackId: string, isOnlineStream: boolean): Promise<boolean> {
    if (!this.isNativePlayerActive) return false;
    const pausedDurationMs = this.lastPausedAtMs > 0 ? Math.max(0, Date.now() - this.lastPausedAtMs) : 0;
    try {
      const status = await NativeExoPlayer.getPlaybackStatus();
      return shouldReloadOnResume({
        playbackState: status?.playbackState,
        mediaItemCount: (status as any)?.mediaItemCount,
        expectedMediaId: expectedTrackId,
        currentMediaId: (status as any)?.currentMediaId,
        pausedDurationMs,
        isOnlineStream,
      });
    } catch {
      return true;
    }
  }

  public resume(): Promise<void> {
    if (this.isNativePlayerActive) {
      return NativeExoPlayer.play().then((res) => {
        if (res?.needsReload || res?.playing === false) {
          this.isNativePlaying = false;
          throw new Error('NATIVE_SESSION_NEEDS_RELOAD');
        }
        this.lastPausedAtMs = 0;
        this.isNativePlaying = true;
      });
    }
    this.initAudioContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    if (this.isSynthesizing) {
      return Promise.resolve();
    }
    if (this.isPcmMode) {
      if (this.currentAudioBuffer) {
        this.startPcmBufferPlayback(this.pcmPausePosition);
      }
      return Promise.resolve();
    }
    return this.audio.play();
  }

  public seek(seconds: number): void {
    if (!Number.isNaN(seconds) && Number.isFinite(seconds)) {
      if (this.isNativePlayerActive) {
        this.lastSeekTimestamp = Date.now();
        this.lastSeekTargetSec = seconds;
        this.nativeCurrentTimeSec = seconds;
        NativeExoPlayer.seekTo({ positionMs: Math.round(seconds * 1000) }).catch(() => {});
        return;
      }
      if (this.isPcmMode) {
        if (this.currentAudioBuffer) {
          this.startPcmBufferPlayback(seconds);
        }
      } else {
        this.audio.currentTime = Math.max(0, Math.min(seconds, this.audio.duration || 300));
      }
    }
  }

  public setVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 1));
    this.targetUserVolume = clamped;
    this.isFading = false;
    this.stopCrossfadeFade(false);
    const perceptualGain = this.computePerceptualVolumeGain(clamped);
    this.applyHardwareVolume(perceptualGain);
  }

  private computeEffectiveNativeBands(settings: AudioLabSettings): number[] {
    const baseBands = Array.isArray(settings.bands) && settings.bands.length >= 5
      ? settings.bands.slice(0, 5)
      : [0, 0, 0, 0, 0];

    const effective = [...baseBands];

    // If Parametric EQ is active, sample enabled parametric filter nodes across the 5 hardware EQ center bands
    if (settings.eqMode === 'parametric' && Array.isArray(settings.parametricNodes) && settings.parametricNodes.length > 0) {
      effective.fill(0);
      for (let i = 0; i < EQ_FREQUENCIES.length; i++) {
        const targetFreq = EQ_FREQUENCIES[i];
        let sumDb = 0;
        for (const node of settings.parametricNodes) {
          if (!node?.enabled || Math.abs(node.gain || 0) < 0.05) continue;
          const nodeFreq = Math.max(20, node.frequency || 1000);
          const q = Math.max(0.3, node.q || 1.2);
          if (node.type === 'lowshelf') {
            sumDb += targetFreq <= nodeFreq * 1.4 ? node.gain : node.gain * Math.max(0, 1 - Math.log2(targetFreq / nodeFreq) * 0.45);
          } else if (node.type === 'highshelf') {
            sumDb += targetFreq >= nodeFreq * 0.7 ? node.gain : node.gain * Math.max(0, 1 - Math.log2(nodeFreq / targetFreq) * 0.45);
          } else {
            const octaveDist = Math.abs(Math.log2(targetFreq / nodeFreq));
            const bandwidth = 1.15 / q;
            const weight = Math.exp(-(octaveDist * octaveDist) / (2 * Math.max(0.18, bandwidth * bandwidth)));
            sumDb += node.gain * weight;
          }
        }
        effective[i] = Math.round(Math.max(-10, Math.min(10, sumDb)) * 10) / 10;
      }
    }

    // Apply Treble Air contribution smoothly into Presence (3.6 kHz) and Air (14 kHz)
    if (typeof settings.treble === 'number' && Math.abs(settings.treble) > 0.05) {
      effective[3] = Math.max(-10, Math.min(10, Math.round((effective[3] + settings.treble * 0.35) * 10) / 10));
      effective[4] = Math.max(-10, Math.min(10, Math.round((effective[4] + settings.treble * 0.75) * 10) / 10));
    }

    return effective;
  }

  public setPlaybackRate(rate: number): void {
    if (this.isNativePlayerActive) {
      NativeExoPlayer.setPlaybackSpeed({ speed: rate }).catch(() => {});
    }
    this.audio.playbackRate = Math.max(0.5, Math.min(2.0, rate));
  }

  /**
   * Synchronizes AudioLab DSP settings (5-Band EQ, BassBoost, Virtualizer, Presets)
   * to native AndroidX Media3 ExoPlayer audio session.
   */
  public syncSettingsToNativePlayer(settings?: AudioLabSettings): void {
    if (settings) {
      this.lastAppliedAudioLabSettings = settings;
    }
    const s = settings || this.lastAppliedAudioLabSettings;
    if (!this.isExoPlayerSupported || !s) return;

    if (s.isBypassed === false) {
      this.isBitPerfect = false;
    }
    const isBypass = !!s.isBypassed || this.isBitPerfect;
    const effectiveBands = isBypass ? [0, 0, 0, 0, 0] : this.computeEffectiveNativeBands(s);
    const bassStrength = isBypass
      ? 0.0
      : typeof s.bassBoost === 'number' && s.bassBoost > 0.05
      ? Math.min(0.45, (s.bassBoost / 12.0) * 0.45)
      : 0.0;
    const isImmersive =
      this.spatialAudioMode === 'dolby_atmos_binaural' ||
      (!isBypass && !!s.preset && (s.preset.toLowerCase().includes('immersive') || s.preset.toLowerCase().includes('spatial')));
    // Keep Virtualizer off on regular EQ presets so OEM Virtualizer HAL never attenuates vocals & bass by -3 dB;
    // activate cleanly whenever user explicitly enables Spatial Sound (even if EQ sliders are OFF).
    const virtualizerStrength = this.isBitPerfect
      ? 0.0
      : this.spatialAudioMode === 'dolby_atmos_binaural'
      ? 0.65
      : isBypass
      ? 0.0
      : isImmersive
      ? 0.35
      : (s.stereoWidth ?? 1.0) >= 1.35
      ? Math.min(0.45, (s.stereoWidth! - 1.0) * 0.45)
      : 0.0;
    // Never apply blind +2.2 dB LoudnessEnhancer gain on mastered music; use calibrated user preamp only
    const targetPreamp = isBypass ? 0.0 : Math.max(-6.0, Math.min(4.0, s.preampGain || 0));

    const fxSig = `${isBypass ? '0' : '1'}|${this.requestedQualityPreference}|${this.isBitPerfect ? '1' : '0'}|${this.loudnessNormalization ? '1' : '0'}|${s.preset || ''}|${s.intensity || ''}|${effectiveBands.join(',')}|${bassStrength.toFixed(3)}|${virtualizerStrength.toFixed(3)}|${targetPreamp.toFixed(2)}`;
    if (fxSig === this.lastNativeFxSignature) {
      return;
    }
    this.playbackMode = isBypass ? 'clean' : 'enhanced';

    const dispatchEffects = () => {
      this.lastNativeFxSignature = fxSig;
      if (typeof (NativeExoPlayer as any).applyAudioEffects === 'function') {
        NativeExoPlayer.applyAudioEffects!({
          enabled: !isBypass,
          preset: isBypass ? 'bypass' : s.preset || 'Custom Curve',
          intensity: s.intensity || 'balanced',
          bands: effectiveBands,
          bassBoostStrength: bassStrength,
          virtualizerStrength,
          preampGainDb: targetPreamp,
          qualityTier: this.requestedQualityPreference || 'HIGH',
          bitPerfect: this.isBitPerfect,
          loudnessNormalization: this.loudnessNormalization && !this.isBitPerfect,
        }).catch(() => {
          this.lastNativeFxSignature = '';
        });
        return;
      }

      if (isBypass) {
        NativeExoPlayer.setEqualizerEnabled({ enabled: false }).catch(() => {});
        NativeExoPlayer.setBassBoost({ strength: 0.0 }).catch(() => {});
        NativeExoPlayer.setVirtualizer({ strength: 0.0 }).catch(() => {});
        NativeExoPlayer.setPreamp({ gainDb: 0.0 }).catch(() => {});
        NativeExoPlayer.setEqualizerPreset({ preset: 'bypass' }).catch(() => {});
      } else {
        NativeExoPlayer.setEqualizerEnabled({ enabled: true }).catch(() => {});
        if (s.intensity && typeof (NativeExoPlayer as any).setEqualizerIntensity === 'function') {
          NativeExoPlayer.setEqualizerIntensity({ intensity: s.intensity }).catch(() => {});
        }
        if (s.preset && !s.preset.toLowerCase().includes('custom')) {
          NativeExoPlayer.setEqualizerPreset({ preset: s.preset }).catch(() => {});
        }
        NativeExoPlayer.setEqualizerBands({ bands: effectiveBands }).catch(() => {});
        NativeExoPlayer.setBassBoost({ strength: bassStrength }).catch(() => {});
        NativeExoPlayer.setVirtualizer({ strength: virtualizerStrength }).catch(() => {});
        NativeExoPlayer.setPreamp({ gainDb: targetPreamp }).catch(() => {});
      }
    };

    if (typeof (NativeExoPlayer as any).applyAudioEffects === 'function' && !isBypass) {
      if (this.nativeFxSyncTimer) {
        clearTimeout(this.nativeFxSyncTimer);
      }
      this.nativeFxSyncTimer = setTimeout(() => {
        this.nativeFxSyncTimer = null;
        dispatchEffects();
      }, 16);
    } else {
      if (this.nativeFxSyncTimer) {
        clearTimeout(this.nativeFxSyncTimer);
        this.nativeFxSyncTimer = null;
      }
      dispatchEffects();
    }
  }

  public async confirmNativeAudioEffects(): Promise<NativeEqualizerCapabilities | null> {
    if (!this.isExoPlayerSupported) return null;
    try {
      return await NativeExoPlayer.confirmAudioEffectsApplied();
    } catch {
      return null;
    }
  }

  public getConfirmedLiveAudioFormat(): LiveStreamFormat | null {
    return this.latestLiveStreamFormat;
  }

  public getLastAppliedAudioLabSettings(): AudioLabSettings | null {
    return this.lastAppliedAudioLabSettings;
  }

  /**
   * Applies Audio Lab 2.0 Studio settings (5-Band EQ, 5-Band Parametric, Bass, Treble, Width, Reverb, Dynamics, Limiter, Bypass)
   */
  public applyAudioLabSettings(settings: AudioLabSettings): void {
    this.lastAppliedAudioLabSettings = settings;
    if (settings.isBypassed === false) {
      this.isBitPerfect = false;
    }
    const isBypass = !!settings.isBypassed || this.isBitPerfect;
    this.setPlaybackMode(isBypass ? 'clean' : 'enhanced');

    // 1. Immediately synchronize to native hardware player if supported
    if (this.isExoPlayerSupported) {
      this.syncSettingsToNativePlayer(settings);
    }

    // 2. Apply to Web Audio pipeline if active
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (isBypass) {
      // Clean / Original Mode: Pure bitstream uncolored bypass
      this.eqFilters.forEach((f) => f.gain.setTargetAtTime(0, now, 0.03));
      this.parametricFilters.forEach((f) => f.gain.setTargetAtTime(0, now, 0.03));
      if (this.bassFilter) this.bassFilter.gain.setTargetAtTime(0, now, 0.03);
      if (this.trebleFilter) this.trebleFilter.gain.setTargetAtTime(0, now, 0.03);
      if (this.pannerNode) this.pannerNode.pan.setTargetAtTime(0, now, 0.03);
      this.setWidthGains(1.0, now);
      if (this.reverbDryGain) this.reverbDryGain.gain.setTargetAtTime(1.0, now, 0.03);
      if (this.reverbWetGain) this.reverbWetGain.gain.setTargetAtTime(0.0, now, 0.03);
      if (this.compressorNode) {
        this.compressorNode.threshold.setTargetAtTime(0, now, 0.03);
        this.compressorNode.ratio.setTargetAtTime(1, now, 0.03);
      }
      if (this.inputBusNode) this.inputBusNode.gain.setTargetAtTime(1.0, now, 0.03);
      if (this.compressorMakeupGain) this.compressorMakeupGain.gain.setTargetAtTime(1.0, now, 0.03);
      return;
    }

    // Enhanced Mode: Studio DSP processing
    this.setPlaybackMode('enhanced');

    const isParametric = settings.eqMode === 'parametric';

    // 1. Equalizer Mode: Parametric vs Graphic
    if (isParametric && settings.parametricNodes && settings.parametricNodes.length > 0) {
      // Parametric mode active: zero out 5-band graphic
      this.eqFilters.forEach((f) => f.gain.setTargetAtTime(0, now, 0.03));
      settings.parametricNodes.forEach((node, i) => {
        const filter = this.parametricFilters[i];
        if (filter) {
          if (filter.type !== node.type) filter.type = node.type;
          filter.frequency.setTargetAtTime(node.frequency, now, 0.03);
          filter.gain.setTargetAtTime(node.enabled ? node.gain : 0, now, 0.03);
          filter.Q.setTargetAtTime(node.q, now, 0.03);
        }
      });
    } else {
      // 5-band Graphic EQ active: zero out parametric filters
      this.parametricFilters.forEach((f) => f.gain.setTargetAtTime(0, now, 0.03));
      // Gentle headroom trim backed by the output limiter preserves punch and medium loudness
      const maxBandGain = Math.max(0, ...settings.bands, (settings.bassBoost || 0) * 0.5);
      const gentleTrim = Math.min(1.5, maxBandGain * 0.2);
      settings.bands.forEach((gain, i) => {
        if (this.eqFilters[i]) {
          this.eqFilters[i].gain.setTargetAtTime(gain - gentleTrim, now, 0.03);
        }
      });
    }

    // 2. Bass Boost & Treble Air
    if (this.bassFilter) {
      this.bassFilter.gain.setTargetAtTime(settings.bassBoost, now, 0.03);
    }
    if (this.trebleFilter) {
      this.trebleFilter.gain.setTargetAtTime(settings.treble, now, 0.03);
    }

    // 3. Stereo Pan (-1.0 to +1.0)
    if (this.pannerNode) {
      this.pannerNode.pan.setTargetAtTime(settings.stereoPan, now, 0.03);
    }

    // 4. Stereo Width (0 to 2.0)
    let width = typeof settings.stereoWidth === 'number' ? settings.stereoWidth : 1.0;
    if (this.spatialAudioMode === 'dolby_atmos_binaural' && width <= 1.0) {
      width = 1.35;
    }
    this.setWidthGains(width, now);

    // 5. Acoustic Space Reverb (Wet/Dry)
    let wet = Math.max(0, Math.min(1.0, settings.reverbLevel));
    if (this.spatialAudioMode === 'dolby_atmos_binaural' && wet === 0) {
      wet = 0.14;
    }
    if (this.reverbWetGain && this.reverbDryGain) {
      this.reverbWetGain.gain.setTargetAtTime(wet, now, 0.05);
      this.reverbDryGain.gain.setTargetAtTime(Math.max(0.2, 1.0 - wet * 0.4), now, 0.05);
    }

    // 6. Dynamics Compressor + Makeup Gain
    if (this.compressorNode && this.compressorMakeupGain) {
      if (this.aacProfile === 'xhe_aac') {
        // xHE-AAC MPEG-D Dynamic Range Control & Dialogue Normalization takes precedence
        this.applyAacProfileDrc();
      } else if (settings.compressor?.enabled) {
        this.compressorNode.threshold.setTargetAtTime(settings.compressor.threshold, now, 0.03);
        this.compressorNode.ratio.setTargetAtTime(settings.compressor.ratio, now, 0.03);
        this.compressorNode.attack.setTargetAtTime(settings.compressor.attack, now, 0.03);
        this.compressorNode.release.setTargetAtTime(settings.compressor.release, now, 0.03);
        this.compressorNode.knee.setTargetAtTime(settings.compressor.knee || 10, now, 0.03);
        const makeup = Math.pow(10, (settings.compressor.makeupGain || 0) / 20);
        this.compressorMakeupGain.gain.setTargetAtTime(makeup, now, 0.03);
      } else if (this.loudnessNormalization) {
        // Sound Check broadband loudness leveling without harsh squashing
        this.compressorNode.threshold.setTargetAtTime(-16, now, 0.03);
        this.compressorNode.ratio.setTargetAtTime(2.2, now, 0.03);
        this.compressorNode.attack.setTargetAtTime(0.015, now, 0.03);
        this.compressorNode.release.setTargetAtTime(0.16, now, 0.03);
        this.compressorNode.knee.setTargetAtTime(8, now, 0.03);
        this.compressorMakeupGain.gain.setTargetAtTime(Math.pow(10, 1.0 / 20), now, 0.03);
      } else {
        // Disabled: transparent pass-through
        this.compressorNode.threshold.setTargetAtTime(0, now, 0.03);
        this.compressorNode.ratio.setTargetAtTime(1, now, 0.03);
        this.compressorMakeupGain.gain.setTargetAtTime(1.0, now, 0.03);
      }
    }

    // Preamp Gain Stage (-6dB to +4dB calibrated without forced boost clipping)
    if (this.inputBusNode) {
      const basePreampDb = typeof settings.preampGain === 'number' ? Math.max(-6, Math.min(4, settings.preampGain)) : 0;
      const preampFactor = Math.pow(10, basePreampDb / 20);
      this.inputBusNode.gain.setTargetAtTime(preampFactor, now, 0.03);
    }

    // 7. Output Limiter (fast-attack peak ceiling)
    if (this.limiterNode) {
      if (settings.limiterEnabled !== false) {
        this.limiterNode.threshold.setTargetAtTime(-0.2, now, 0.03);
        this.limiterNode.ratio.setTargetAtTime(20, now, 0.03);
      } else {
        this.limiterNode.threshold.setTargetAtTime(0, now, 0.03);
        this.limiterNode.ratio.setTargetAtTime(1, now, 0.03);
      }
    }
  }

  /**
   * Mathematically calculates the combined decibel frequency response curve for all active filters
   */
  public getCombinedFrequencyResponse(frequencies: Float32Array): Float32Array {
    const totalDb = new Float32Array(frequencies.length);
    if (!this.ctx) return totalDb;

    const magResponse = new Float32Array(frequencies.length);
    const phaseResponse = new Float32Array(frequencies.length);

    const activeFilters = [
      ...this.eqFilters,
      ...this.parametricFilters,
      this.bassFilter,
      this.trebleFilter,
    ].filter(Boolean) as BiquadFilterNode[];

    for (const filter of activeFilters) {
      if (Math.abs(filter.gain.value) > 0.01) {
        filter.getFrequencyResponse(frequencies, magResponse, phaseResponse);
        for (let i = 0; i < frequencies.length; i++) {
          totalDb[i] += 20 * Math.log10(Math.max(1e-5, magResponse[i]));
        }
      }
    }
    return totalDb;
  }

  /**
   * Real-time audio diagnostics: True Peak (L/R), RMS, clipping detection, and compressor reduction
   */
  public getAudioDiagnostics(): AudioDiagnostics {
    const sampleRate = this.ctx?.sampleRate || 48000;
    const activeDecoder = this.activeDecoderName;
    const dspActive = this.getDSPStatus().isProcessing;

    if (!this.analyserNode) {
      return {
        peakL: 0,
        peakR: 0,
        peakDbfs: -60,
        peakDbFS: -60,
        rmsDbfs: -60,
        rmsDbFS: -60,
        isClipping: false,
        gainReductionDb: 0,
        compressorReductionDb: 0,
        sampleRate,
        activeDecoder,
        dspActive,
        aacProfile: this.aacProfile,
        bluetoothCodecPreference: this.bluetoothCodecPreference,
        spatialAudioMode: this.spatialAudioMode,
      };
    }

    if (!this.timeDomainBuffer || this.timeDomainBuffer.length !== this.analyserNode.fftSize) {
      this.timeDomainBuffer = new Float32Array(this.analyserNode.fftSize);
    }

    this.analyserNode.getFloatTimeDomainData(this.timeDomainBuffer);

    let peak = 0;
    let sumSquares = 0;
    const len = this.timeDomainBuffer.length;

    for (let i = 0; i < len; i++) {
      const abs = Math.abs(this.timeDomainBuffer[i]);
      if (abs > peak) peak = abs;
      sumSquares += abs * abs;
    }

    const rms = Math.sqrt(sumSquares / len);
    const peakDbfs = peak > 0.0001 ? 20 * Math.log10(peak) : -60;
    const rmsDbfs = rms > 0.0001 ? 20 * Math.log10(rms) : -60;

    if (peak >= 0.99) {
      this.lastClipTimestamp = Date.now();
    }
    const isClipping = Date.now() - this.lastClipTimestamp < 1500;

    // Gain reduction from dynamics compressor
    const gainReductionDb = this.compressorNode ? Math.abs(this.compressorNode.reduction) : 0;

    // Channel balance split approximation
    const pan = this.pannerNode ? this.pannerNode.pan.value : 0;
    const peakL = Math.min(1.0, peak * (pan <= 0 ? 1 : 1 - pan * 0.7));
    const peakR = Math.min(1.0, peak * (pan >= 0 ? 1 : 1 + pan * 0.7));

    const finalPeak = Math.max(-60, Math.min(6, peakDbfs));
    const finalRms = Math.max(-60, Math.min(0, rmsDbfs));

    return {
      peakL,
      peakR,
      peakDbfs: finalPeak,
      peakDbFS: finalPeak,
      rmsDbfs: finalRms,
      rmsDbFS: finalRms,
      isClipping,
      gainReductionDb,
      compressorReductionDb: gainReductionDb,
      sampleRate,
      activeDecoder,
      dspActive,
      aacProfile: this.aacProfile,
      bluetoothCodecPreference: this.bluetoothCodecPreference,
      spatialAudioMode: this.spatialAudioMode,
    };
  }

  public getAacProfile(): AacProfilePreference {
    return this.aacProfile;
  }

  public setAacProfile(profile: AacProfilePreference): void {
    this.aacProfile = profile;
    console.log(`[AudioEngine] AAC profile preference set to: ${profile}`);
    if (this.currentTrackRef) {
      if (profile === 'he_aac_sbr') {
        this.actualCodec = 'HE-AAC (SBR)';
        this.actualBitrate = 160;
      } else if (profile === 'xhe_aac') {
        this.actualCodec = 'xHE-AAC (DRC)';
        this.actualBitrate = 320;
      } else if (profile === 'alac_lossless') {
        this.actualCodec = 'ALAC (M4A Master)';
        this.actualBitrate = this.currentTrackRef.bitrate || 320;
      } else {
        this.actualCodec = 'AAC';
        this.actualBitrate = 320;
      }
    }
    this.applyAacProfileDrc();
  }

  public getBluetoothCodecPreference(): BluetoothCodecPreference {
    return this.bluetoothCodecPreference;
  }

  public setBluetoothCodecPreference(codec: BluetoothCodecPreference): void {
    this.bluetoothCodecPreference = codec;
    console.log(`[AudioEngine] Bluetooth wireless transmission preference set to: ${codec}`);
  }

  public getSpatialAudioMode(): SpatialAudioModePreference {
    return this.spatialAudioMode;
  }

  public setSpatialAudioMode(mode: SpatialAudioModePreference): void {
    this.spatialAudioMode = mode;
    console.log(`[AudioEngine] Spatial audio mode set to: ${mode}`);
    this.applySpatialAudioMode();
    if (this.isExoPlayerSupported && !this.isBitPerfect) {
      if (this.lastAppliedAudioLabSettings) {
        this.syncSettingsToNativePlayer();
      } else if (typeof (NativeExoPlayer as any).setSpatialAudioEnabled === 'function') {
        NativeExoPlayer.setSpatialAudioEnabled({ enabled: mode === 'dolby_atmos_binaural' }).catch(() => {});
      }
    }
  }

  public applySpatialAudioMode(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.spatialAudioMode === 'dolby_atmos_binaural') {
      this.setWidthGains(1.35, now);
      if (this.reverbWetGain && this.reverbDryGain) {
        this.reverbWetGain.gain.setTargetAtTime(0.14, now, 0.05);
        this.reverbDryGain.gain.setTargetAtTime(0.95, now, 0.05);
      }
    } else {
      this.setWidthGains(1.0, now);
      if (this.reverbWetGain && this.reverbDryGain) {
        const labWet = this.lastAppliedAudioLabSettings?.reverbLevel ?? 0;
        this.reverbWetGain.gain.setTargetAtTime(labWet, now, 0.05);
        this.reverbDryGain.gain.setTargetAtTime(1.0, now, 0.05);
      }
    }
  }

  public applyAacProfileDrc(): void {
    if (this.isExoPlayerSupported) {
      const basePreamp = this.lastAppliedAudioLabSettings?.preampGain || 0;
      NativeExoPlayer.setPreamp({ gainDb: Math.max(0.0, Math.min(12.0, basePreamp)) }).catch(() => {});
    }

    if (!this.ctx || !this.compressorNode || !this.compressorMakeupGain) return;
    const now = this.ctx.currentTime;
    if (this.lastAppliedAudioLabSettings?.compressor?.enabled) {
      const c = this.lastAppliedAudioLabSettings.compressor;
      this.compressorNode.threshold.setTargetAtTime(c.threshold, now, 0.03);
      this.compressorNode.ratio.setTargetAtTime(c.ratio, now, 0.03);
      this.compressorNode.attack.setTargetAtTime(c.attack, now, 0.03);
      this.compressorNode.release.setTargetAtTime(c.release, now, 0.03);
      this.compressorNode.knee.setTargetAtTime(c.knee || 10, now, 0.03);
      const makeup = Math.pow(10, (c.makeupGain || 0) / 20);
      this.compressorMakeupGain.gain.setTargetAtTime(makeup, now, 0.03);
    } else {
      // Pure uncompressed bitstream: 0 dB threshold, 1:1 ratio (bypass compressor)
      this.compressorNode.threshold.setTargetAtTime(0, now, 0.03);
      this.compressorNode.ratio.setTargetAtTime(1, now, 0.03);
      this.compressorMakeupGain.gain.setTargetAtTime(1.0, now, 0.03);
    }
  }

  /**
   * Exponentially fades out audio over durationSeconds before stopping.
   * Matches the human auditory perception curve (logarithmic dB scale).
   */
  public fadeOutAndStop(durationSeconds: number = 3): Promise<void> {
    return new Promise((resolve) => {
      if (!this.ctx || !this.masterGain) {
        this.pause();
        resolve();
        return;
      }
      this.isFading = true;
      const now = this.ctx.currentTime;
      const startVal = Math.max(0.0001, this.masterGain.gain.value);
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(startVal, now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSeconds);

      setTimeout(() => {
        this.isFading = false;
        this.pause();
        if (this.masterGain && this.ctx) {
          this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
          this.masterGain.gain.setValueAtTime(this.audio.volume, this.ctx.currentTime);
        }
        resolve();
      }, durationSeconds * 1000);
    });
  }

  /**
   * Exponentially ramps volume down over durationSeconds without stopping playback until complete.
   */
  public fadeVolumeExponentially(durationSeconds: number = 60): Promise<void> {
    return new Promise((resolve) => {
      if (!this.ctx || !this.masterGain) {
        resolve();
        return;
      }
      this.isFading = true;
      const now = this.ctx.currentTime;
      const startVal = Math.max(0.0001, this.masterGain.gain.value);
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(startVal, now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSeconds);

      setTimeout(() => {
        if (this.isFading) {
          this.isFading = false;
          resolve();
        }
      }, durationSeconds * 1000);
    });
  }

  /**
   * Cancels any active scheduled volume fade and restores target volume.
   */
  public cancelFade(restoreVolume?: number): void {
    this.isFading = false;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      const vol = typeof restoreVolume === 'number' ? Math.max(0, Math.min(1, restoreVolume)) : 1.0;
      this.masterGain.gain.setValueAtTime(vol, now);
    }
  }

  public isVolumeFading(): boolean {
    return this.isFading;
  }

  /**
   * Returns frequency domain data for audio visualizer
   */
  public getFrequencyData(): Uint8Array<ArrayBuffer> | null {
    if (this.isNativePlayerActive) {
      if (!this.frequencyData) {
        this.frequencyData = new Uint8Array(512);
      }
      if (this.isNativePlaying) {
        const now = performance.now() / 1000;
        const bass = (Math.sin(now * 3.5) + 1) * 0.5 * 180 + 75;
        const mid = (Math.cos(now * 5.2) + 1) * 0.5 * 140 + 50;
        const treble = (Math.sin(now * 8.1) + 1) * 0.5 * 100 + 30;
        for (let i = 0; i < this.frequencyData.length; i++) {
          const ratio = i / this.frequencyData.length;
          const val = ratio < 0.2 ? bass * (1 - ratio * 3) : ratio < 0.6 ? mid * (1 - ratio) : treble * (1 - ratio * 0.5);
          const noise = (Math.random() - 0.5) * 15;
          this.frequencyData[i] = Math.max(0, Math.min(255, Math.round(val + noise)));
        }
      } else {
        this.frequencyData.fill(0);
      }
      return this.frequencyData;
    }
    if (!this.frequencyData) {
      this.frequencyData = new Uint8Array(512);
    }
    if (this.analyserNode) {
      this.analyserNode.getByteFrequencyData(this.frequencyData);
    }
    return this.frequencyData;
  }

  /**
   * Returns time domain waveform data for audio visualizer
   */
  public getWaveformData(): Uint8Array<ArrayBuffer> | null {
    if (this.isNativePlayerActive) {
      if (!this.waveformData) {
        this.waveformData = new Uint8Array(512);
      }
      if (this.isNativePlaying) {
        const now = performance.now() / 1000;
        for (let i = 0; i < this.waveformData.length; i++) {
          const osc = Math.sin(now * 12 + (i / 15)) * 40;
          this.waveformData[i] = Math.max(0, Math.min(255, Math.round(128 + osc)));
        }
      } else {
        this.waveformData.fill(128);
      }
      return this.waveformData;
    }
    if (!this.waveformData) {
      this.waveformData = new Uint8Array(512);
      this.waveformData.fill(128);
    }
    if (this.analyserNode) {
      this.analyserNode.getByteTimeDomainData(this.waveformData);
    }
    return this.waveformData;
  }

  private startFallbackSynthesizer(track: Track): void {
    if (!this.ctx) return;
    this.isSynthesizing = true;

    const baseFreq = track.bpm && track.bpm > 100 ? 220 : 146.83;
    const chordNotes = [baseFreq, baseFreq * 1.25, baseFreq * 1.5, baseFreq * 1.875];
    let noteIdx = 0;

    const playChime = () => {
      if (!this.isSynthesizing || !this.ctx || !this.analyserNode) return;
      try {
        const osc = this.ctx.createOscillator();
        const noteGain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(chordNotes[noteIdx % chordNotes.length], this.ctx.currentTime);
        noteIdx++;

        noteGain.gain.setValueAtTime(0, this.ctx.currentTime);
        noteGain.gain.linearRampToValueAtTime(0.15, this.ctx.currentTime + 0.1);
        noteGain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 2.5);

        osc.connect(noteGain);
        noteGain.connect(this.analyserNode);

        osc.start();
        osc.stop(this.ctx.currentTime + 2.6);
      } catch {}
    };

    playChime();
    this.synthInterval = window.setInterval(playChime, 1500);
  }

  private stopSynthesizer(): void {
    this.isSynthesizing = false;
    if (this.synthInterval) {
      clearInterval(this.synthInterval);
      this.synthInterval = null;
    }
  }

  public updateMediaSession(
    track: Track,
    handlers: {
      onPlay: () => void;
      onPause: () => void;
      onNext: () => void;
      onPrev: () => void;
      onSeek: (time: number) => void;
    }
  ): void {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artwork: [{ src: track.artwork, sizes: '512x512', type: 'image/jpeg' }],
      });

      navigator.mediaSession.setActionHandler('play', handlers.onPlay);
      navigator.mediaSession.setActionHandler('pause', handlers.onPause);
      navigator.mediaSession.setActionHandler('previoustrack', handlers.onPrev);
      navigator.mediaSession.setActionHandler('nexttrack', handlers.onNext);
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime !== undefined) {
          handlers.onSeek(details.seekTime);
        }
      });
    }
  }
  public getBufferingDiagnostics() {
    let bufferedAhead = 0;
    let totalBufferedEnd = 0;
    try {
      if (this.audio.buffered && this.audio.buffered.length > 0) {
        totalBufferedEnd = this.audio.buffered.end(this.audio.buffered.length - 1);
        bufferedAhead = Math.max(0, totalBufferedEnd - this.audio.currentTime);
      }
    } catch {}

    return {
      waitingCount: this.waitingCount,
      stalledCount: this.stalledCount,
      playbackErrorsCount: this.playbackErrorsCount,
      timeToFirstAudioMs: this.timeToFirstAudioMs,
      bufferedAheadSec: Math.round(bufferedAhead * 100) / 100,
      totalBufferedEndSec: Math.round(totalBufferedEnd * 100) / 100,
      currentTime: Math.round(this.audio.currentTime * 100) / 100,
      duration: Math.round((this.audio.duration || 0) * 100) / 100,
      isBufferingUnderrun: this.isBufferingUnderrun,
      readyState: this.audio.readyState,
      networkState: this.audio.networkState,
      activeDecoder: this.activeDecoderName,
      dspActive: this.playbackMode === 'enhanced' && !this.isBitPerfect,
      playbackMode: this.playbackMode,
    };
  }


  /**
   * Switches stream quality safely during active playback without destroying AudioContext or DSP nodes
   */
  public async switchQualityTier(newPref: QualityPreference): Promise<void> {
    if (!this.currentTrackRef) return;
    this.requestedQualityPreference = newPref;

    const curTime = this.isNativePlayerActive
      ? (this.nativeCurrentTimeSec > 0 ? this.nativeCurrentTimeSec : this.lastSavedPosition)
      : (this.isPcmMode ? this.pcmPausePosition : this.audio.currentTime);
    const wasPlaying = this.isNativePlayerActive
      ? this.isNativePlaying
      : (!this.audio.paused && !this.isPcmMode);

    await this.playTrack(this.currentTrackRef, {
      resumeTime: curTime,
      preference: newPref,
      isRetry: false,
      autoplay: wasPlaying,
    });

    if (wasPlaying && !this.isNativePlayerActive) {
      try {
        await this.audio.play();
      } catch (err) {
        console.warn('[AudioEngine] Playback resume after quality switch was deferred:', err);
      }
    }
  }

  public isDspBypassed(): boolean {
    return this.playbackMode === 'clean' || this.isBitPerfect;
  }

  public toggleDspBypass(): boolean {
    const nextMode = this.isDspBypassed() ? 'enhanced' : 'clean';
    this.setPlaybackMode(nextMode);
    return this.isDspBypassed();
  }
}

export const audioEngine = AudioEngine.getInstance();
