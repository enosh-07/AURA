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

export type QualityTier = 'STANDARD' | 'HIGH' | 'LOSSLESS' | 'HI_RES_LOSSLESS';
export type QualityPreference = 'AUTO' | 'STANDARD' | 'HIGH' | 'LOSSLESS' | 'HI_RES_LOSSLESS';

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
  bands: number[]; // 10 bands: 32Hz, 64Hz, 125Hz, 250Hz, 500Hz, 1kHz, 2kHz, 4kHz, 8kHz, 16kHz (-12 to +12 dB)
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
  sourceType: 'remote' | 'cached' | 'local';
  estimatedDataPerMinMB: number;
  estimatedDataPerHourMB: number;
  bytesReceivedBytes: number;
  bytesReceivedMB: number;
  isSupported: boolean;
  unsupportedReason?: string;
  adaptationReason?: string;
}
