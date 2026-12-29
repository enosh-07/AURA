export type RepeatMode = 'off' | 'all' | 'one';

export type PlayerPresentationMode = 'full' | 'mini';
export type FullPlayerTab = 'artwork' | 'live-lyrics' | 'recommended';

export type LyricsLoadingStatus = 'idle' | 'loading' | 'loaded' | 'error' | 'not_found' | 'instrumental';
export type LyricsSource = 'embedded' | 'database' | 'lrclib' | 'none';

export type LyricsMode = 'original' | 'translated' | 'dual';

export interface LyricsTranslationProvenance {
  sourceLanguage: string;
  sourceLanguageConfidence: number; // 0.0 - 1.0
  targetLanguage: string; // 'en'
  provider: string; // e.g. 'lrclib_verified' | 'jiosaavn_english' | 'neural_translation_engine' | 'meaning_preserving_ai'
  translatedAt: string; // ISO string
  isMachineGenerated: boolean;
  isSynchronized: boolean;
  cached?: boolean;
  modelIdentifier?: string;
}

export interface LyricsLine {
  time: number; // in seconds
  text: string;
  translation?: string; // Aligned English translation
}

export interface LyricsState {
  trackId: string | null;
  status: LyricsLoadingStatus;
  source: LyricsSource;
  hasSync: boolean;
  isInstrumental: boolean;
  lines: LyricsLine[];
  plainLyrics?: string;
  error?: string | null;
  // Part B - Lyrics Translation extensions:
  lyricsMode?: LyricsMode;
  translatedLines?: LyricsLine[];
  plainTranslation?: string;
  translationStatus?: 'idle' | 'translating' | 'translated' | 'unavailable' | 'not_needed';
  translationProvenance?: LyricsTranslationProvenance;
}

export type StreamBitrateTier = 'LOW' | 'STANDARD' | 'HIGH';
export type QualityTier = 'LOW' | 'STANDARD' | 'HIGH' | 'LOSSLESS' | 'HI_RES_LOSSLESS';
export type QualityPreference = 'AUTO' | 'LOW' | 'STANDARD' | 'HIGH' | 'LOSSLESS' | 'HI_RES_LOSSLESS';

export interface StreamQualityParameters {
  id: StreamBitrateTier;
  bitrateKbps: number;
  label: string;
  qualityLevel: 'Low' | 'Medium' | 'High';
  dataRateBytesPerSec: number;
  fileSize1MinMB: number;
  estimatedDataPerHourMB: number;
  sampleRateLabel: string;
  sampleRateHz: number;
  channelsLabel: string;
  frequencyResponse: string;
  streamSuffix: '_96.mp4' | '_160.mp4' | '_320.mp4';
}

export const STREAM_QUALITY_PARAMETERS: Record<StreamBitrateTier, StreamQualityParameters> = {
  LOW: {
    id: 'LOW',
    bitrateKbps: 90,
    label: '90 kbps',
    qualityLevel: 'Low',
    dataRateBytesPerSec: 11250,
    fileSize1MinMB: 0.67,
    estimatedDataPerHourMB: 40.5,
    sampleRateLabel: '44.1 / 48 kHz',
    sampleRateHz: 44100,
    channelsLabel: 'Mono / Stereo',
    frequencyResponse: '~14–15 kHz',
    streamSuffix: '_96.mp4',
  },
  STANDARD: {
    id: 'STANDARD',
    bitrateKbps: 160,
    label: '160 kbps',
    qualityLevel: 'Medium',
    dataRateBytesPerSec: 20000,
    fileSize1MinMB: 1.20,
    estimatedDataPerHourMB: 72.0,
    sampleRateLabel: '44.1 / 48 kHz',
    sampleRateHz: 44100,
    channelsLabel: 'Stereo',
    frequencyResponse: '~17–18 kHz',
    streamSuffix: '_160.mp4',
  },
  HIGH: {
    id: 'HIGH',
    bitrateKbps: 320,
    label: '320 kbps',
    qualityLevel: 'High',
    dataRateBytesPerSec: 40000,
    fileSize1MinMB: 2.40,
    estimatedDataPerHourMB: 144.0,
    sampleRateLabel: '44.1 / 48 kHz',
    sampleRateHz: 44100,
    channelsLabel: 'Stereo',
    frequencyResponse: '~20 kHz',
    streamSuffix: '_320.mp4',
  },
};

export function normalizeStreamingQualityPreference(pref?: string | null): 'AUTO' | StreamBitrateTier {
  if (!pref) return 'AUTO';
  const upper = pref.trim().toUpperCase();
  if (upper === 'LOW') return 'LOW';
  if (upper === 'STANDARD') return 'STANDARD';
  if (upper === 'HIGH' || upper === 'LOSSLESS' || upper === 'HI_RES_LOSSLESS') return 'HIGH';
  return 'AUTO';
}

export function getStreamQualityParameters(tierOrBitrate: QualityPreference | QualityTier | number): StreamQualityParameters {
  if (typeof tierOrBitrate === 'number') {
    if (tierOrBitrate <= 128) return STREAM_QUALITY_PARAMETERS.LOW;
    if (tierOrBitrate <= 224) return STREAM_QUALITY_PARAMETERS.STANDARD;
    return STREAM_QUALITY_PARAMETERS.HIGH;
  }
  const upper = String(tierOrBitrate || 'HIGH').toUpperCase();
  if (upper === 'LOW') return STREAM_QUALITY_PARAMETERS.LOW;
  if (upper === 'STANDARD') return STREAM_QUALITY_PARAMETERS.STANDARD;
  return STREAM_QUALITY_PARAMETERS.HIGH;
}

export type AacProfilePreference = 'aac_lc' | 'xhe_aac' | 'alac_lossless' | 'he_aac_sbr';
export type BluetoothCodecPreference = 'auto' | 'ldac' | 'aptx_adaptive' | 'lc3_le' | 'aac_standard';
export type SpatialAudioModePreference = 'stereo' | 'dolby_atmos_binaural';

export interface AacProfileOption {
  id: AacProfilePreference;
  name: string;
  shortLabel: string;
  description: string;
  bitrateRange: string;
  techBadge: string;
  features: string[];
}

export interface BluetoothCodecOption {
  id: BluetoothCodecPreference;
  name: string;
  badge: string;
  bitrate: string;
  description: string;
}

export interface SpatialAudioOption {
  id: SpatialAudioModePreference;
  name: string;
  badge: string;
  description: string;
}

export const AAC_PROFILE_OPTIONS: AacProfileOption[] = [
  {
    id: 'aac_lc',
    name: 'AAC-LC (Studio Master)',
    shortLabel: 'AAC-LC 320k',
    description: 'Industry-standard studio reference profile. Uncompressed treble spectrum up to 20–22 kHz with pristine dynamic range and zero perceptual smearing.',
    bitrateRange: '320 kbps (Max Stream)',
    techBadge: 'STUDIO MASTER',
    features: ['Full 20–22 kHz Treble Extension', 'Direct MPEG-4 Container (.m4a/.mp4)', 'Transparent Perceptual Fidelity'],
  },
  {
    id: 'xhe_aac',
    name: 'xHE-AAC (Extended HE-AAC)',
    shortLabel: 'xHE-AAC + DRC',
    description: 'Modern upgraded AAC featuring MPEG-D Dynamic Range Control (DRC) and intelligent loudness normalization (-14 LUFS). Delivers vocal clarity without clipping.',
    bitrateRange: '128 – 320 kbps (Adaptive)',
    techBadge: 'MPEG-D DRC & NORMALIZATION',
    features: ['MPEG-D DRC Loudness Control', 'Speech & Vocal Presence Clarity', 'Zero-Clipping Dynamics Normalization'],
  },
  {
    id: 'alac_lossless',
    name: 'ALAC (Apple Lossless M4A Master)',
    shortLabel: 'ALAC Lossless',
    description: 'Apple Lossless Audio Codec in MP4/M4A container. Byte-identical bit-perfect reproduction for local audio vault files and pristine studio masters.',
    bitrateRange: 'Up to 24-bit / 192 kHz',
    techBadge: 'BIT-PERFECT MASTER',
    features: ['Bit-Identical Reconstruction', 'Lossless M4A Stream Compatibility', 'Direct Hardware DAC Pass-Through'],
  },
  {
    id: 'he_aac_sbr',
    name: 'HE-AAC v1/v2 (SBR Data Saver)',
    shortLabel: 'HE-AAC SBR',
    description: 'High-Efficiency AAC utilizing Spectral Band Replication (SBR) and Parametric Stereo. Cuts data usage by ~60% while maintaining crisp perceived clarity.',
    bitrateRange: '96 – 160 kbps (Data Saver)',
    techBadge: 'SBR DATA SAVER',
    features: ['Spectral Band Replication (SBR)', '60%+ Cellular Bandwidth Savings', 'Optimized for Mobile Roaming'],
  },
];

export const BLUETOOTH_CODEC_OPTIONS: BluetoothCodecOption[] = [
  {
    id: 'auto',
    name: 'Auto (System Negotiated)',
    badge: 'SYSTEM DEFAULT',
    bitrate: 'Dynamic A2DP',
    description: 'Android OS and connected earbuds negotiate the optimal supported wireless codec automatically.',
  },
  {
    id: 'ldac',
    name: 'Sony LDAC Prioritized',
    badge: '990 kbps HI-RES',
    bitrate: '990 / 660 / 330 kbps @ 24-bit/96kHz',
    description: 'Prioritizes maximum 990 kbps transmission bandwidth. Sized for Sony WH/WF-1000XM, Technics, and Hi-Res wireless audio gear.',
  },
  {
    id: 'aptx_adaptive',
    name: 'Qualcomm aptX Adaptive',
    badge: '24-BIT / 96kHz',
    bitrate: '279 – 860 kbps (Dynamic)',
    description: 'Dynamically adapts bitrates with ultra-low latency for cinema, gaming, and Sennheiser/Bose wireless headphones.',
  },
  {
    id: 'lc3_le',
    name: 'LC3plus / Bluetooth LE Audio',
    badge: 'NEXT-GEN LE AUDIO',
    bitrate: '160 – 345 kbps',
    description: 'Next-generation low-complexity communication codec. High fidelity at lower power consumption for Bluetooth 5.2+ LE Audio devices.',
  },
  {
    id: 'aac_standard',
    name: 'Bluetooth AAC-LC High Bitrate',
    badge: '256 / 320 kbps AAC',
    bitrate: '256 – 320 kbps VBR/CBR',
    description: 'Universal high-quality wireless standard optimized for Apple AirPods, Beats, and premium multi-platform Bluetooth headphones.',
  },
];

export const SPATIAL_AUDIO_OPTIONS: SpatialAudioOption[] = [
  {
    id: 'stereo',
    name: 'Direct Reference Stereo (2.0)',
    badge: 'BIT-PERFECT 2.0',
    description: 'Pure 2-channel audio path directly to drivers with zero phase modification or virtualization.',
  },
  {
    id: 'dolby_atmos_binaural',
    name: 'AURA 3D Binaural Spatial Soundstage',
    badge: 'DOLBY ATMOS BINAURAL',
    description: 'Virtualizes a 3D surround soundstage for any headphones using psychoacoustic HRTF acoustic crossfeed and subtle room reverberation.',
  },
];

export interface AudioVariant {
  id: string;
  trackId: string;
  qualityTier: QualityTier;
  codec: string;
  container?: string;
  bitrate?: number;
  sampleRate?: number;
  bitDepth?: number;
  channels?: number;
  fileSize?: number;
  mimeType: string;
  isLossless: boolean;
  isGenuineLossless: boolean;
  validationNotes?: string;
  isDefault?: boolean;
  streamUrl: string;
}

export type VerificationStatus = 'VERIFIED' | 'FALLBACK_LOSSY' | 'MISMATCH' | 'UNVERIFIED';
export type AtmosStatus = 'VERIFIED_ATMOS' | 'NOT_ATMOS' | 'NO_ATMOS_STREAM' | 'UNSUPPORTED_PLATFORM';

export interface AudioQualityReport {
  trackId: string;
  title: string;
  artist: string;
  requestedTier: QualityTier | 'AUTO';
  deliveredTier: QualityTier;
  provider: {
    id: string;
    displayName: string;
    sourceType: string;
    authRequirement: string;
    licensingTerms: string;
  };
  source: {
    codec: string;
    container: string;
    bitrate: number | null;
    sampleRate: number | null;
    bitDepth: number | null;
    channels: number;
    channelLayout: string;
    isLossless: boolean;
    isHiRes: boolean;
    fileSize: number | null;
    duration: number;
    provenance: string;
  };
  playback: {
    audioContextSampleRate: number | null;
    outputSampleRate: number | null;
    bitPerfectBypass: boolean;
    dspActive: boolean;
    osMixerNote: string;
  };
  dolbyAtmos: {
    isDolbyAtmos: boolean;
    status: AtmosStatus;
    badgeVisible: boolean;
    reason: string;
    spatialRenderingMode: 'DISCRETE_ATMOS' | 'AURA_BINAURAL_SIMULATION' | 'STEREO_PASSTHROUGH';
  };
  verification: {
    status: VerificationStatus;
    notes: string;
    losslessAlternativeAvailable?: {
      trackId: string;
      title: string;
      artist: string;
      album?: string;
      provider: string;
      tier: QualityTier;
      codec: string;
      sampleRate: number;
      bitDepth?: number;
    } | null;
  };
}

export interface TrackQualityInfo {
  trackId: string;
  title: string;
  artist: string;
  codec: string;
  container: string;
  bitDepth: number;
  sampleRate: number;
  channels: number;
  bitrate: number;
  duration: number;
  fileSize: number;
  sourceType: string;
  qualityTier: QualityTier;
  losslessStatus: boolean;
  lossless: boolean;
  isGenuineLossless: boolean;
  validationNotes?: string;
  variants: AudioVariant[];
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  album: string;
  albumId?: string;
  duration: number; // in seconds
  artwork: string;
  artworkUrl?: string;
  audioUrl: string;
  streamUrl?: string;
  genre: string;
  language?: string;
  year?: number;
  isLocal?: boolean;
  isOnline?: boolean;
  fileBlob?: Blob;
  lyrics?: LyricsLine[];
  plainLyrics?: string;
  bpm?: number;
  mood?: string;
  accentColor?: string; // hex or rgb for dynamic artwork lighting
  playCount?: number;
  isFavorite?: boolean;
  previewUrl?: string;
  isPreview?: boolean;
  canonical_track_id?: string;

  // Genuine Lossless Audio System Fields
  codec?: string;
  container?: string;
  bitDepth?: number;
  sampleRate?: number;
  channels?: number;
  bitrate?: number;
  fileSize?: number;
  sourceType?: string;
  qualityTier?: QualityTier;
  losslessStatus?: boolean;
  lossless?: boolean;
  isLossless?: boolean;
  isGenuineLossless?: boolean;
  validationNotes?: string;
  variants?: AudioVariant[];
  currentVariant?: AudioVariant;
  audioProfile?: AudioProfile;
}

export interface AudioProfile {
  id?: string;
  trackId: string;
  bpm: number | null;
  bpmConfidence: number | null;
  danceability: number | null;
  musicalKey: string | null;
  keyConfidence: number | null;
  camelotKey: string | null;
  scale: string | null;
  integratedLoudness: number | null; // LUFS
  loudnessRange: number | null;      // LU
  truePeak: number | null;           // dBFS
  dynamicRange: number | null;       // dB
  energy: number | null;
  valence: number | null;
  acousticness: number | null;
  instrumentalness: number | null;
  speechRatio: number | null;
  spectralCentroid: number | null;   // Hz
  spectralRolloff: number | null;    // Hz
  spectralFlatness: number | null;
  spectralSpread: number | null;
  spectralFeatures?: string | null;
  primaryMood: string | null;
  secondaryMood: string | null;
  detectedGenre: string | null;
  genreConfidence: number | null;
  fingerprint: string | null;
  durationMs: number | null;
  analyzedAt: string | Date;
  analyzerVersion: string;
  analysisSource: string;
  isComplete: boolean;
}

export interface Playlist {
  id: string;
  title: string;
  description: string;
  coverUrl: string;
  trackIds: string[];
  createdAt: string;
  isCustom?: boolean;
  tracks?: Track[];
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  artwork: string;
  year: number;
  trackIds: string[];
  genre: string;
  trackCount?: number;
  tracks?: Track[];
  releaseType?: 'album' | 'single' | 'ep' | 'soundtrack' | 'compilation' | 'remix' | 'live' | 'featured' | 'other';
  isOfficial?: boolean;
}

export interface Artist {
  id: string;
  name: string;
  avatar: string;
  bio?: string;
  trackIds: string[];
  genre?: string;
  monthlyListeners?: number;
  verified?: boolean;
  topTracks?: Track[];
  albums?: Album[];
  singles?: Album[];
  eps?: Album[];
  soundtracks?: Album[];
  featured?: Track[];
  otherReleases?: Album[];
}

export type VisualizerMode =
  | 'bars'
  | 'circular'
  | 'waveform'
  | 'particles'
  | 'fluid'
  | 'pulse'
  | 'neon'
  | 'minimal';

export interface ParametricFilterNode {
  id: string;
  type: BiquadFilterType;
  frequency: number; // 20 to 20000 Hz
  gain: number; // -12 to +12 dB
  q: number; // 0.1 to 10.0
  enabled: boolean;
}

export interface CompressorSettings {
  enabled: boolean;
  threshold: number; // -60 to 0 dB
  ratio: number; // 1 to 20
  attack: number; // 0.001 to 0.1s
  release: number; // 0.05 to 1.0s
  knee: number; // 0 to 40 dB
  makeupGain: number; // 0 to 12 dB
}

export interface AudioLabSettings {
  isSimpleMode?: boolean; // Default true (Simple Mode first)
  intensity?: 'low' | 'balanced' | 'high'; // Simple Mode Intensity: low=0.5x, balanced=1.0x, high=1.4x
  preampGain?: number; // -12 to +12 dB
  midrange?: number; // -12 to +12 dB
  eqMode?: 'graphic' | 'parametric';
  bands: number[]; // 5-Band Equalizer: 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz (-10 to +10 dB)
  parametricNodes?: ParametricFilterNode[];
  bassBoost: number; // 0 to +12 dB
  treble: number; // -12 to +12 dB
  stereoPan: number; // -1 (Left) to +1 (Right)
  stereoWidth?: number; // 0 (Mono) to 1.0 (Normal) to 2.0 (Ultra Wide)
  reverbLevel: number; // 0 to 1 (Wet/Dry)
  reverbSize?: number; // 0.5 to 3.0s decay
  compressor?: CompressorSettings;
  limiterEnabled?: boolean;
  isBypassed: boolean;
  preset: string;
}

export interface ListeningSession {
  trackId: string;
  timestamp: number;
  durationListened: number;
  completed: boolean;
}

export type PlaybackContextType =
  | 'album'
  | 'playlist'
  | 'artist'
  | 'search'
  | 'user_queue'
  | 'single'
  | 'radio';

export interface RadioSeed {
  type: 'track' | 'artist' | 'album' | 'current';
  id: string;
  title?: string;
  artist?: string;
  artistName?: string;
  artistId?: string;
  album?: string;
  albumTitle?: string;
  albumId?: string;
  genre?: string;
  artwork?: string;
  track?: Track;
}

export interface PlaybackContext {
  type: PlaybackContextType;
  id?: string;
  name?: string;
  description?: string;
  tracks?: Track[];
  sourceIndex?: number;
  radioSeed?: RadioSeed;
  radioSessionId?: string;
}

export interface PlayTrackOptions {
  autoOpenPlayer?: boolean;
  context?: PlaybackContext;
  transitionReason?: 'manual' | 'natural_completion' | 'error_retry' | 'user_queue';
}

export interface AuraDevice {
  id: string;
  userId: string;
  name: string;
  platform: 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'web' | string;
  browser?: string;
  userAgent?: string;
  lastSeenAt: string;
  createdAt: string;
  isCurrent?: boolean;
}

export interface PlaybackStatePayload {
  deviceId?: string;
  currentTrackId?: string | null;
  positionSec?: number;
  isPlaying?: boolean;
  volume?: number;
  queue?: any[];
  playbackMode?: string;
  losslessTier?: string;
  bitPerfectMode?: boolean;
}


export interface DataUsageReport {
  selectedPreference: QualityPreference;
  effectiveTier: QualityTier;
  codec: string;
  bitrate: number;
  dataRateBytesPerSec: number;
  frequencyResponse: string;
  qualityLevel: string;
  channelsLabel: string;
  networkDownlinkMbps?: number | null;
  networkEffectiveType?: string | null;
  sourceType: 'remote' | 'cached' | 'local';
  estimatedDataPerMinMB: number;
  estimatedDataPerHourMB: number;
  bytesReceivedBytes: number;
  bytesReceivedMB: number;
  isSupported: boolean;
  unsupportedReason?: string;
  adaptationReason?: string;
}
