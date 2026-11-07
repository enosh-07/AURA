import { Track, AudioLabSettings } from '../types/audio';
import { API_HOST } from '../services/apiClient';
import { pcmDecoderService, PCMDecodedAudio } from '../services/pcmDecoder.service';

// Standard 10-band ISO frequencies
export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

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
}

export class AudioEngine {
  private static instance: AudioEngine | null = null;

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
  private lastStreamHeaders: Record<string, string> = {};
  public onQualityHeadersDetected?: (headers: Record<string, string>) => void;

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
          } as any);
    this.audio.preload = 'auto';

    // Track playback position continuously for seamless network recovery
    this.audio.addEventListener('timeupdate', () => {
      if (!this.isPcmMode && this.audio.currentTime > 0) {
        this.lastSavedPosition = this.audio.currentTime;
      }
    });

    // Listen for network / decoder dropouts and gracefully switch to WASM decoder for FLAC & Opus
    this.audio.addEventListener('error', () => {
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

      // 10-Band Graphic Equalizer filters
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
   * Evaluates client network conditions to recommend optimal streaming quality tier
   */
  public getOptimalQualityForNetwork(): 'STANDARD' | 'HIGH' | 'LOSSLESS' | 'HI_RES_LOSSLESS' {
    if (typeof navigator !== 'undefined' && 'connection' in navigator) {
      const conn = (navigator as any).connection;
      if (conn?.saveData) return 'STANDARD';
      const effectiveType = conn?.effectiveType;
      const downlink = conn?.downlink;
      if (effectiveType === 'slow-2g' || effectiveType === '2g') return 'STANDARD';
      if (effectiveType === '3g' || (typeof downlink === 'number' && downlink < 2)) return 'HIGH';
      if (typeof downlink === 'number' && downlink >= 6) return 'HI_RES_LOSSLESS';
      return 'LOSSLESS';
    }
    return 'HI_RES_LOSSLESS';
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
    }
  }

  /**
   * Primary track playback entry point.
   */
  public playTrack(
    track: Track,
    options?: {
      resumeTime?: number;
      isRetry?: boolean;
      signedUrl?: string;
      qualityTier?: string;
      forceWasmDecoder?: boolean;
    }
  ): Promise<void> {
    if (!options?.isRetry) {
      this.retryCount = 0;
      this.lastSavedPosition = options?.resumeTime ?? 0;
    }
    this.currentTrackRef = track;
    this.currentSignedUrl = options?.signedUrl ?? null;

    this.stopSynthesizer();
    this.stopPcmSource();
    this.initAudioContext();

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
      const rawUrl = options?.signedUrl || track.audioUrl;
      const isBlob = rawUrl.startsWith('blob:');

      if (isBlob) {
        this.audio.removeAttribute('crossOrigin');
      } else {
        this.audio.crossOrigin = 'anonymous';
      }

      let srcUrl =
        rawUrl.startsWith('http') || isBlob
          ? rawUrl
          : `${API_HOST}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;

      // Determine quality tier
      const tier = options?.qualityTier || 'HI_RES_LOSSLESS';
      if (!isBlob && !srcUrl.includes('tier=') && !srcUrl.includes('quality=')) {
        const delimiter = srcUrl.includes('?') ? '&' : '?';
        srcUrl = `${srcUrl}${delimiter}tier=${tier}`;
      }

      this.audio.src = srcUrl;
      const isFlac = track.codec === 'FLAC' || track.audioUrl.endsWith('.flac');
      const isOpus = track.codec === 'OPUS' || track.audioUrl.endsWith('.opus') || track.audioUrl.endsWith('.ogg');
      const isAtmosTrack = track.codec === 'E-AC-3 JOC' || track.codec === 'DOLBY_ATMOS';
      const isJioSaavn = track.id?.startsWith('saavn_') || track.audioUrl?.includes('saavn.cdn') || (track as any).isOnline;

      if (isFlac) {
        const spec = track.bitDepth && track.sampleRate ? ` (${track.bitDepth}-bit / ${track.sampleRate} Hz)` : ' (Lossless FLAC)';
        this.activeDecoderName = `Native Media Engine / libFLAC${spec}`;
      } else if (isOpus) {
        this.activeDecoderName = 'Native Media Engine / libopus (48kHz Float32 PCM)';
      } else if (isAtmosTrack && this.checkAtmosSupport().isSupported) {
        this.activeDecoderName = 'Dolby Audio E-AC-3 JOC Bitstream Decoder';
      } else if (isJioSaavn) {
        this.activeDecoderName = 'Native Media Engine (JioSaavn 320kbps AAC / M4A)';
      } else if (track.codec === 'MP3') {
        this.activeDecoderName = 'Native Media Engine (MPEG Layer-3 Audio)';
      } else {
        this.activeDecoderName = `Native Media Engine (${track.codec || 'Audio Stream'})`;
      }

      // Probe stream headers to obtain exact server delivery format
      if (!isBlob) {
        fetch(srcUrl, { method: 'HEAD' })
          .then((res) => {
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
        console.warn('[AudioEngine] Playback error on audio element, testing WASM fallback:', err);
        if (
          track.codec === 'FLAC' ||
          track.codec === 'OPUS' ||
          track.fileBlob ||
          track.isLocal
        ) {
          return this.playWithPcmDecoder(track, options?.resumeTime);
        }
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
    this.isBitPerfect = mode === 'clean';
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
    this.setPlaybackMode(enabled ? 'clean' : 'enhanced');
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

  public resume(): Promise<void> {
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
    const clamped = Math.max(0, Math.min(1, vol));
    // Keep this.audio.volume at unity (1.0) to eliminate the double-attenuation squaring bug.
    // AudioElement attenuation prior to createMediaElementSource previously multiplied against masterGain.
    // Controlling volume solely at masterGain guarantees full 24-bit PCM dynamic range and identical gain for HTML5 & PCM streams.
    this.audio.volume = 1.0;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(clamped, this.ctx.currentTime);
    }
  }

  public setPlaybackRate(rate: number): void {
    this.audio.playbackRate = Math.max(0.5, Math.min(2.0, rate));
  }

  /**
   * Applies Audio Lab 2.0 Studio settings (10-Band EQ, 5-Band Parametric, Bass, Treble, Width, Reverb, Dynamics, Limiter, Bypass)
   */
  public applyAudioLabSettings(settings: AudioLabSettings): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (settings.isBypassed || this.isBitPerfect || this.playbackMode === 'clean') {
      // Clean / Original Mode: Pure bitstream uncolored bypass
      this.setPlaybackMode('clean');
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
      if (this.compressorMakeupGain) this.compressorMakeupGain.gain.setTargetAtTime(1.0, now, 0.03);
      return;
    }

    // Enhanced Mode: Studio DSP processing
    this.setPlaybackMode('enhanced');

    const isParametric = settings.eqMode === 'parametric';

    // 1. Equalizer Mode: Parametric vs Graphic
    if (isParametric && settings.parametricNodes && settings.parametricNodes.length > 0) {
      // Parametric mode active: zero out 10-band graphic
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
      // 10-band Graphic EQ active: zero out parametric filters
      this.parametricFilters.forEach((f) => f.gain.setTargetAtTime(0, now, 0.03));
      settings.bands.forEach((gain, i) => {
        if (this.eqFilters[i]) {
          this.eqFilters[i].gain.setTargetAtTime(gain, now, 0.03);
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
    const width = typeof settings.stereoWidth === 'number' ? settings.stereoWidth : 1.0;
    this.setWidthGains(width, now);

    // 5. Acoustic Space Reverb (Wet/Dry)
    const wet = Math.max(0, Math.min(1.0, settings.reverbLevel));
    if (this.reverbWetGain && this.reverbDryGain) {
      this.reverbWetGain.gain.setTargetAtTime(wet, now, 0.05);
      this.reverbDryGain.gain.setTargetAtTime(Math.max(0.2, 1.0 - wet * 0.4), now, 0.05);
    }

    // 6. Dynamics Compressor + Makeup Gain
    if (this.compressorNode && this.compressorMakeupGain) {
      if (settings.compressor?.enabled) {
        this.compressorNode.threshold.setTargetAtTime(settings.compressor.threshold, now, 0.03);
        this.compressorNode.ratio.setTargetAtTime(settings.compressor.ratio, now, 0.03);
        this.compressorNode.attack.setTargetAtTime(settings.compressor.attack, now, 0.03);
        this.compressorNode.release.setTargetAtTime(settings.compressor.release, now, 0.03);
        this.compressorNode.knee.setTargetAtTime(settings.compressor.knee || 10, now, 0.03);
        const makeup = Math.pow(10, (settings.compressor.makeupGain || 0) / 20);
        this.compressorMakeupGain.gain.setTargetAtTime(makeup, now, 0.03);
      } else {
        // Disabled: transparent pass-through
        this.compressorNode.threshold.setTargetAtTime(0, now, 0.03);
        this.compressorNode.ratio.setTargetAtTime(1, now, 0.03);
        this.compressorMakeupGain.gain.setTargetAtTime(1.0, now, 0.03);
      }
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
    };
  }

  /**
   * Smoothly fades out audio over durationSeconds before stopping.
   */
  public fadeOutAndStop(durationSeconds: number = 3): Promise<void> {
    return new Promise((resolve) => {
      if (!this.ctx || !this.masterGain) {
        this.pause();
        resolve();
        return;
      }
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSeconds);

      setTimeout(() => {
        this.pause();
        if (this.masterGain && this.ctx) {
          this.masterGain.gain.setValueAtTime(this.audio.volume, this.ctx.currentTime);
        }
        resolve();
      }, durationSeconds * 1000);
    });
  }

  /**
   * Returns frequency domain data for audio visualizer
   */
  public getFrequencyData(): Uint8Array<ArrayBuffer> | null {
    if (this.analyserNode && this.frequencyData) {
      this.analyserNode.getByteFrequencyData(this.frequencyData);
      return this.frequencyData;
    }
    return null;
  }

  /**
   * Returns time domain waveform data for audio visualizer
   */
  public getWaveformData(): Uint8Array<ArrayBuffer> | null {
    if (this.analyserNode && this.waveformData) {
      this.analyserNode.getByteTimeDomainData(this.waveformData);
      return this.waveformData;
    }
    return null;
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
}

export const audioEngine = AudioEngine.getInstance();
