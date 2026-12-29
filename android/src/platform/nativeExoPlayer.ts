import { registerPlugin, PluginListenerHandle } from '@capacitor/core';
import { isAndroid } from './platform';
import type { Track } from '../types/audio';

export interface PlaybackStatus {
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  bufferedSec: number;
  bufferedAheadSec: number;
  playbackState: 'IDLE' | 'BUFFERING' | 'READY' | 'ENDED';
  audioSessionId?: number;
  currentMediaId?: string;
  currentIndex?: number;
  mediaItemCount?: number;
  title?: string;
  artist?: string;
  album?: string;
  artwork?: string;
}

export interface PositionUpdateEvent {
  currentTimeSec: number;
  durationSec: number;
  bufferedSec: number;
  bufferedAheadSec: number;
  isPlaying: boolean;
}

export interface PlaybackStateEvent {
  state: 'IDLE' | 'BUFFERING' | 'READY' | 'ENDED';
}

export interface IsPlayingEvent {
  isPlaying: boolean;
}

export interface PlaybackErrorEvent {
  errorCode: number;
  errorMessage: string;
}


export interface DeviceAudioCapabilities {
  deviceModel: string;
  androidVersion: string;
  sdkInt: number;
  hasDolbyDecoder: boolean;
  hasEac3Decoder: boolean;
  hasEac3JocDecoder: boolean;
  hasAc4Decoder: boolean;
  isSpatializerAvailable: boolean;
  isSpatializerEnabled: boolean;
  immersiveAudioLevel: number;
  isHeadTrackingSupported: boolean;
  canSpatializeMusic?: boolean;
  spatializationMode?: number;
  spatializationLevel?: number;
  supportedChannelMasks?: number[];
  isDolbyAtmosPassthroughSupported: boolean;
}

export interface LiveStreamFormat {
  sampleMimeType: string;
  codecs: string;
  bitrate: number;
  channelCount: number;
  sampleRate: number;
  isDolbyAtmos: boolean;
}

export interface NativeEqualizerCapabilities {
  isEqualizerSupported: boolean;
  isBassBoostSupported: boolean;
  isVirtualizerSupported: boolean;
  isLoudnessSupported: boolean;
  isEnabled: boolean;
  audioSessionId: number;
  currentPreset: string;
  intensity?: string;
  bassBoostStrength: number;
  virtualizerStrength: number;
  preampGainDb: number;
  initError?: string;
  bandGainsDb: number[];
  nativeBandCount?: number;
  nativeMinLevelDb?: number;
  nativeMaxLevelDb?: number;
  nativeCenterFreqsHz?: number[];
  nativeBandLevelsDb?: number[];
  nativePresets?: string[];
  headroomCompensationDb?: number;
  effectivePreampDb?: number;
  clippingPreventionActive?: boolean;
  isOriginalBypassed?: boolean;
  systemEqBypassed?: boolean;
  isBinauralForced?: boolean;
  virtualizationMode?: string;
  spatializer?: {
    supported: boolean;
    available: boolean;
    enabled: boolean;
    immersiveLevel: number;
    spatializationMode?: number;
    spatializationLevel?: number;
    headTrackingSupported: boolean;
    canSpatializeMusic?: boolean;
    supportedChannelMasks?: number[];
    binauralVirtualizationActive: boolean;
  };
  applied?: boolean;
}

export interface AudioRouteInfo {
  routeType: 'BLUETOOTH_A2DP' | 'BLUETOOTH_LE' | 'WIRED_HEADPHONES' | 'USB_DAC' | 'BUILTIN_SPEAKER' | 'UNKNOWN';
  deviceName: string;
  isBluetooth: boolean;
  bluetoothCodec: 'SBC' | 'AAC' | 'aptX' | 'aptX HD' | 'LDAC' | 'LC3' | 'UNAVAILABLE' | 'NOT_APPLICABLE' | string;
  bluetoothCodecStatus: 'VERIFIED' | 'UNAVAILABLE' | 'NOT_APPLICABLE';
  bluetoothSampleRate?: number;
  bluetoothBitsPerSample?: number;
}

export interface AudioTrackAndDeviceFormat {
  streamFormat: LiveStreamFormat;
  deviceCapabilities: DeviceAudioCapabilities;
  equalizer?: NativeEqualizerCapabilities;
  audioRoute?: AudioRouteInfo;
}

export interface MediaSessionActionEvent {
  action: 'next' | 'prev' | 'play' | 'pause' | 'seek';
  seekTime?: number;
}

export interface AuraExoPlayerPluginInterface {
  isAvailable(): Promise<{ available: boolean; engine: string; version: string }>;
  load(options: {
    url: string;
    mediaId?: string;
    title: string;
    artist: string;
    album: string;
    artwork?: string;
    positionMs?: number;
    autoplay?: boolean;
    volume?: number;
  }): Promise<{ loaded: boolean; url: string; mediaId?: string; audioSessionId?: number }>;
  applyAudioEffects?(options: {
    enabled: boolean;
    preset?: string;
    intensity?: string;
    bands: number[];
    bassBoostStrength: number;
    virtualizerStrength: number;
    preampGainDb: number;
    qualityTier?: string;
    bitPerfect?: boolean;
    loudnessNormalization?: boolean;
  }): Promise<NativeEqualizerCapabilities & { applied: boolean }>;
  setQualityTier?(options: { qualityTier: string; bitPerfect?: boolean }): Promise<{ qualityTier: string; bitPerfect: boolean }>;
  setLoudnessNormalization?(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  play(): Promise<{
    playing: boolean;
    needsReload?: boolean;
    playbackState?: string;
    mediaItemCount?: number;
    currentMediaId?: string;
    error?: string;
  }>;
  pause(): Promise<{ paused: boolean }>;
  seekTo(options: { positionMs: number }): Promise<{ seeked: boolean; positionMs: number }>;
  setVolume(options: { volume: number }): Promise<{ volume: number }>;
  setPlaybackSpeed(options: { speed: number }): Promise<{ speed: number }>;
  getPlaybackStatus(): Promise<PlaybackStatus>;
  getAudioTrackAndDeviceFormat(): Promise<AudioTrackAndDeviceFormat>;
  getAudioRoute(): Promise<AudioRouteInfo>;
  getEqualizerCapabilities(): Promise<NativeEqualizerCapabilities>;
  setEqualizerEnabled(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  setEqualizerBands(options: { bands: number[] }): Promise<{ applied: boolean }>;
  setEqualizerBandGain(options: { band: number; gainDb: number }): Promise<{ band: number; gainDb: number }>;
  setEqualizerPreset(options: { preset: string; intensity?: string }): Promise<{ preset: string; intensity?: string }>;
  setEqualizerIntensity(options: { intensity: string }): Promise<{ intensity: string }>;
  confirmAudioEffectsApplied(): Promise<NativeEqualizerCapabilities & { applied: boolean }>;
  isSpatialAudioSupported(): Promise<{
    supported: boolean;
    available: boolean;
    enabled: boolean;
    immersiveLevel: number;
    headTrackingSupported: boolean;
    binauralVirtualizationActive: boolean;
  }>;
  setSpatialAudioEnabled(options: { enabled: boolean }): Promise<{ spatialAudioEnabled: boolean; virtualizationStrength: number }>;
  setSpatialAudioIntensity(options: { intensity: number }): Promise<{ intensity: number }>;
  setBassBoost(options: { strength: number }): Promise<{ strength: number }>;
  setVirtualizer(options: { strength: number }): Promise<{ strength: number }>;
  setPreamp(options: { gainDb: number }): Promise<{ gainDb: number }>;
  setNextMediaItem(options: {
    url: string;
    mediaId?: string;
    title?: string;
    artist?: string;
    album?: string;
    artwork?: string;
  }): Promise<{ preloaded: boolean; mediaId?: string; title?: string }>;
  setPlaylistQueue(options: {
    tracks: Array<{
      url: string;
      mediaId: string;
      title: string;
      artist: string;
      album?: string;
      artwork?: string;
    }>;
    currentMediaId: string;
    repeatMode?: 'off' | 'one' | 'all';
  }): Promise<{ synced: boolean; count: number; currentIndex?: number }>;
  setRepeatMode(options: { mode: 'off' | 'one' | 'all' }): Promise<{ repeatMode: string }>;
  setShuffleModeEnabled(options: { enabled: boolean }): Promise<{ shuffleModeEnabled: boolean }>;
  release(): Promise<{ released: boolean }>;
  addListener(
    eventName: 'positionUpdate',
    listenerFunc: (event: PositionUpdateEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'playbackStateChanged',
    listenerFunc: (event: PlaybackStateEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'isPlayingChanged',
    listenerFunc: (event: IsPlayingEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'playbackError',
    listenerFunc: (event: PlaybackErrorEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'trackEnded',
    listenerFunc: (event: { ended: boolean }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'mediaItemTransition',
    listenerFunc: (event: { reason: number; mediaId?: string; title?: string; artist?: string; album?: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'mediaSessionAction',
    listenerFunc: (event: MediaSessionActionEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'audioFormatChanged',
    listenerFunc: (event: LiveStreamFormat) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'audioSessionChanged',
    listenerFunc: (event: { audioSessionId: number }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'audioRouteChanged',
    listenerFunc: (event: AudioRouteInfo) => void
  ): Promise<PluginListenerHandle>;
}

export const NativeExoPlayer = registerPlugin<AuraExoPlayerPluginInterface>('AuraExoPlayer');

let isExoPlayerSupported: boolean | null = null;

export async function checkIsExoPlayerAvailable(): Promise<boolean> {
  if (isExoPlayerSupported !== null) return isExoPlayerSupported;
  try {
    const res = await NativeExoPlayer.isAvailable();
    isExoPlayerSupported = !!res?.available;
    return isExoPlayerSupported;
  } catch {
    isExoPlayerSupported = false;
    return false;
  }
}

export function setExoPlayerAvailableForTesting(available: boolean | null): void {
  isExoPlayerSupported = available;
}
