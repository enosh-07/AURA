import {
  NativeExoPlayer,
  checkIsExoPlayerAvailable,
  type DeviceAudioCapabilities,
  type LiveStreamFormat,
  type NativeEqualizerCapabilities,
  type AudioRouteInfo,
} from '../platform/nativeExoPlayer';
import { create } from 'zustand';
import {
  Track,
  RepeatMode,
  QualityTier,
  QualityPreference,
  normalizeStreamingQualityPreference,
  getStreamQualityParameters,
  PlayerPresentationMode,
  FullPlayerTab,
  LyricsState,
  LyricsMode,
  AudioQualityReport,
  DataUsageReport,
  PlaybackContext,
  PlayTrackOptions,
  RadioSeed,
  AacProfilePreference,
  BluetoothCodecPreference,
  SpatialAudioModePreference,
} from '../types/audio';
import { audioEngine } from '../audio/AudioEngine';
import { apiClient, API_BASE_URL } from '../services/apiClient';
import { useLibraryStore } from './useLibraryStore';
import { useUIStore } from './useUIStore';
import { useSettingsStore } from './useSettingsStore';
import { mediaControls } from '../platform/mediaControls';
import {
  activateBackgroundPlayback,
  registerAppLifecycleListeners,
  setBackgroundPlaybackCallbacks,
} from '../platform/backgroundPlayback';
import { requestNativeAudioFocus, abandonNativeAudioFocus } from '../platform';
import { isAndroid } from '../platform/platform';
import { registerDeepLinkListeners, addDeepLinkHandler } from '../platform/deepLinks';
import { DownloadManager } from '../platform/downloads';
import { listeningEventService } from '../services/listeningEvent.service';
import { queueManager } from '../services/queueManager.service';
import { audioEventAdapter } from '../audio/AudioEventAdapter';
import { lyricsService } from '../services/lyricsService';
import { lyricsTranslationService } from '../services/lyricsTranslation.service';
import { idbService } from '../services/idbStorage';
import { playbackCoordinator } from '../services/playbackCoordinator.service';

export interface DeliveredQuality {
  codec: string;
  container: string;
  bitDepth: number | null;
  sampleRate: number;
  channels: number;
  bitrate: number;
  qualityTier: QualityTier;
  isLossless: boolean;
  isGenuineLossless: boolean;
  validationNotes?: string;
}

interface AudioStoreState {
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  queue: Track[];
  queueIndex: number;
  history: Track[];
  shuffle: boolean;
  repeat: RepeatMode;
  playOnce: boolean;
  sleepTimerRemaining: number | null; // in seconds
  sleepTimerAtEndOfSong: boolean;
  sleepTimerFading: boolean;
  isBuffering: boolean;

  // Context-Aware Queue & Autoplay State
  playbackContext: PlaybackContext | null;
  userQueue: Track[];
  recommendationQueue: Track[];
  autoplay: boolean;
  isTransitioning: boolean;

  // Genuine Lossless System & Bit-Perfect State
  streamingQualityPreference: QualityPreference;
  bitPerfectMode: boolean;
  actualDeliveredQuality: DeliveredQuality | null;
  audioQualityReport: AudioQualityReport | null;
  deviceAudioCapabilities: DeviceAudioCapabilities | null;
  liveStreamFormat: LiveStreamFormat | null;
  nativeEqualizerCapabilities: NativeEqualizerCapabilities | null;
  activeAudioRoute: AudioRouteInfo | null;
  aacProfile: AacProfilePreference;
  bluetoothCodecPreference: BluetoothCodecPreference;
  spatialAudioMode: SpatialAudioModePreference;
  setDeviceAudioCapabilities: (caps: DeviceAudioCapabilities | null) => void;
  setLiveStreamFormat: (format: LiveStreamFormat | null) => void;
  setNativeEqualizerCapabilities: (caps: NativeEqualizerCapabilities | null) => void;
  setActiveAudioRoute: (route: AudioRouteInfo | null) => void;
  fetchAudioTrackAndDeviceFormat: () => Promise<void>;
  dataUsageReport: DataUsageReport | null;
  setDataUsageReport: (report: DataUsageReport | null) => void;

  // Presentation & Live Lyrics
  playerPresentationMode: PlayerPresentationMode;
  fullPlayerTab: FullPlayerTab;
  lyricsState: LyricsState;

  isRadioActive: boolean;
  radioSeed: RadioSeed | null;
  isReplenishingRadio: boolean;
  radioExhausted: boolean;

  // Actions
  playTrack: (track: Track, newQueue?: Track[], options?: PlayTrackOptions) => Promise<void> | void;
  startTrackRadio: (track: Track) => Promise<void>;
  startArtistRadio: (artistName: string, artistId?: string, fallbackTrack?: Track) => Promise<void>;
  startAlbumRadio: (album: { id: string; title: string; artist?: string; artwork?: string; tracks?: Track[] }, startTrack?: Track) => Promise<void>;
  startCurrentListeningRadio: () => Promise<void>;
  stopRadio: () => void;
  executePlayTrackInternal: (track: Track, options?: PlayTrackOptions) => Promise<void>;
  setPlayerPresentationMode: (mode: PlayerPresentationMode) => void;
  setFullPlayerTab: (tab: FullPlayerTab) => void;
  fetchLyricsForTrack: (track: Track, options?: { forceRefresh?: boolean }) => Promise<void>;
  setLyricsMode: (mode: LyricsMode) => void;
  retryTranslation: () => Promise<void>;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  setPlaybackRate: (rate: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  togglePlayOnce: () => void;
  setPlayOnce: (enabled: boolean) => void;
  setAutoplay: (autoplay: boolean) => void;
  setPlaybackContext: (context: PlaybackContext | null) => void;
  addToQueue: (track: Track) => void;
  playNext: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (startIndex: number, endIndex: number) => void;
  clearQueue: () => void;
  setSleepTimer: (minutes: number | null, atEndOfSong?: boolean) => void;
  cancelSleepTimer: () => void;
  updateCurrentTime: (time: number) => void;
  setBuffering: (buffering: boolean) => void;
  setStreamingQualityPreference: (pref: QualityPreference) => Promise<void> | void;
  setBitPerfectMode: (enabled: boolean) => void;
  setActualDeliveredQuality: (quality: DeliveredQuality | null) => void;
  setAacProfile: (profile: AacProfilePreference) => Promise<void> | void;
  setBluetoothCodecPreference: (pref: BluetoothCodecPreference) => void;
  setSpatialAudioMode: (mode: SpatialAudioModePreference) => void;
  fetchQualityInfo: (trackId: string) => Promise<void>;
  fetchQualityReport: (trackId: string, requestedTier?: QualityPreference) => Promise<void>;
  switchToLosslessAlternative: (altTrackId: string) => Promise<void>;
  restorePlaybackFromDB: () => Promise<void>;
  loadRecentHistory: () => Promise<void>;
}

export const MINI_PLAYER_SESSION_KEY = 'aura_mini_player_session_v1';
export const MINI_PLAYER_SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface PersistedMiniPlayerSession {
  currentTrack: Track;
  queue: Track[];
  queueIndex: number;
  currentTime: number;
  duration: number;
  playbackContext: PlaybackContext | null;
  savedAt: number;
}

export function clearMiniPlayerSession(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(MINI_PLAYER_SESSION_KEY);
  } catch {}
}

export function readValidMiniPlayerSession(now: number = Date.now()): PersistedMiniPlayerSession | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(MINI_PLAYER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedMiniPlayerSession;
    if (!parsed || !parsed.currentTrack || !parsed.currentTrack.id || typeof parsed.savedAt !== 'number') {
      clearMiniPlayerSession();
      return null;
    }
    if (now - parsed.savedAt > MINI_PLAYER_SESSION_TTL_MS) {
      clearMiniPlayerSession();
      return null;
    }
    return {
      currentTrack: parsed.currentTrack,
      queue: Array.isArray(parsed.queue) && parsed.queue.length > 0 ? parsed.queue : [parsed.currentTrack],
      queueIndex: typeof parsed.queueIndex === 'number' && parsed.queueIndex >= 0 ? parsed.queueIndex : 0,
      currentTime: typeof parsed.currentTime === 'number' && parsed.currentTime >= 0 ? parsed.currentTime : 0,
      duration: typeof parsed.duration === 'number' && parsed.duration > 0 ? parsed.duration : (parsed.currentTrack.duration || 0),
      playbackContext: parsed.playbackContext || null,
      savedAt: parsed.savedAt,
    };
  } catch {
    clearMiniPlayerSession();
    return null;
  }
}

export function saveMiniPlayerSessionNow(savedAtOverride?: number): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const state = useAudioStore.getState();
    if (!state.currentTrack || !state.currentTrack.id) {
      clearMiniPlayerSession();
      return;
    }
    const ts = typeof savedAtOverride === 'number'
      ? savedAtOverride
      : (lastPlaybackActivityAt > 0 ? lastPlaybackActivityAt : Date.now());
    const payload: PersistedMiniPlayerSession = {
      currentTrack: state.currentTrack,
      queue: state.queue.slice(0, 40),
      queueIndex: state.queueIndex,
      currentTime: state.currentTime || 0,
      duration: state.duration || state.currentTrack.duration || 0,
      playbackContext: state.playbackContext || null,
      savedAt: ts,
    };
    localStorage.setItem(MINI_PLAYER_SESSION_KEY, JSON.stringify(payload));
  } catch {}
}

let dbSyncTimeout: any = null;
export function syncPlaybackToDB() {
  saveMiniPlayerSessionNow();
  if (dbSyncTimeout) clearTimeout(dbSyncTimeout);
  dbSyncTimeout = setTimeout(() => {
    const state = useAudioStore.getState();
    if (!state.currentTrack) return;
    apiClient.updatePlaybackState({
      currentTrackId: state.currentTrack.id,
      positionSec: state.currentTime,
      isPlaying: state.isPlaying,
      volume: state.volume,
      queue: state.queue.map((t) => t.id),
      playbackMode: state.repeat === 'one' ? 'repeat_one' : state.shuffle ? 'shuffle' : state.repeat === 'all' ? 'repeat' : 'normal',
      losslessTier: state.streamingQualityPreference,
      bitPerfectMode: state.bitPerfectMode,
    }).catch(() => {});
  }, 1000);
}

let sleepTimerInterval: number | null = null;

const initialQualityPreference: QualityPreference =
  typeof localStorage !== 'undefined'
    ? normalizeStreamingQualityPreference(localStorage.getItem('aura_streaming_quality_preference'))
    : 'AUTO';

const initialAudioSettings = typeof localStorage !== 'undefined'
  ? (() => {
      try {
        const raw = localStorage.getItem('aura_settings_preferences_v2');
        if (raw) {
          const parsed = JSON.parse(raw);
          return parsed.audio || {};
        }
      } catch {}
      return {};
    })()
  : {};

const initialAacProfile: AacProfilePreference = initialAudioSettings.aacProfile || 'aac_lc';
const initialBluetoothCodec: BluetoothCodecPreference = initialAudioSettings.bluetoothCodecPreference || 'auto';
const initialSpatialAudioMode: SpatialAudioModePreference = initialAudioSettings.spatialAudioMode || 'stereo';

audioEngine.setRequestedQualityPreference(initialQualityPreference);
audioEngine.setAacProfile(initialAacProfile);
audioEngine.setBluetoothCodecPreference(initialBluetoothCodec);
audioEngine.setSpatialAudioMode(initialSpatialAudioMode);

const initialRestoredSession = readValidMiniPlayerSession();
let hasRestoredUnloadedSession = Boolean(initialRestoredSession);
let lastPlaybackActivityAt = initialRestoredSession ? initialRestoredSession.savedAt : 0;
let lastPausedAtMs = initialRestoredSession ? initialRestoredSession.savedAt : 0;
let currentPlaybackTransactionId = 0;

if (initialRestoredSession?.playbackContext) {
  try {
    queueManager.setPlaybackContext(initialRestoredSession.playbackContext);
  } catch {}
}

export const useAudioStore = create<AudioStoreState>((set, get) => ({
  currentTrack: initialRestoredSession?.currentTrack ?? null,
  isPlaying: false,
  currentTime: initialRestoredSession?.currentTime ?? 0,
  duration: initialRestoredSession?.duration ?? 0,
  volume: 1.0,
  isMuted: false,
  playbackRate: 1.0,
  queue: initialRestoredSession?.queue ?? [],
  queueIndex: initialRestoredSession?.queueIndex ?? 0,
  history: [],
  shuffle: false,
  repeat: 'off',
  playOnce: false,
  sleepTimerRemaining: null,
  sleepTimerAtEndOfSong: false,
  sleepTimerFading: false,
  isBuffering: false,

  // Context-Aware Queue Initial State
  playbackContext: initialRestoredSession?.playbackContext ?? null,
  userQueue: [],
  recommendationQueue: [],
  autoplay: queueManager.getAutoplay(),
  isTransitioning: false,
  isRadioActive: false,
  radioSeed: null,
  isReplenishingRadio: false,
  radioExhausted: false,

  // Genuine Lossless System & Bit-Perfect Initial State
  streamingQualityPreference: initialQualityPreference,
  bitPerfectMode: false,
  actualDeliveredQuality: null,
  audioQualityReport: null,
  deviceAudioCapabilities: null,
  liveStreamFormat: null,
  nativeEqualizerCapabilities: null,
  activeAudioRoute: null,
  aacProfile: initialAacProfile,
  bluetoothCodecPreference: initialBluetoothCodec,
  spatialAudioMode: initialSpatialAudioMode,
  setDeviceAudioCapabilities: (caps) => set({ deviceAudioCapabilities: caps }),
  setLiveStreamFormat: (format) => set({ liveStreamFormat: format }),
  setNativeEqualizerCapabilities: (caps) => set({ nativeEqualizerCapabilities: caps }),
  setActiveAudioRoute: (route) => set({ activeAudioRoute: route }),
  fetchAudioTrackAndDeviceFormat: async () => {
    try {
      const isExo = await checkIsExoPlayerAvailable();
      if (isExo) {
        const res = await NativeExoPlayer.getAudioTrackAndDeviceFormat();
        if (res) {
          set({
            liveStreamFormat: res.streamFormat,
            deviceAudioCapabilities: res.deviceCapabilities,
            nativeEqualizerCapabilities: res.equalizer || null,
            activeAudioRoute: res.audioRoute || null,
          });
        }
      }
    } catch (e) {
      console.warn('[useAudioStore] Could not fetch audio track and device format:', e);
    }
  },
  dataUsageReport: null,
  setDataUsageReport: (report) => set({ dataUsageReport: report }),

  // Presentation & Live Lyrics
  playerPresentationMode: 'mini',
  fullPlayerTab: 'artwork',
  lyricsState: {
    trackId: null,
    status: 'idle',
    source: 'none',
    hasSync: false,
    isInstrumental: false,
    lines: [],
  },

  setPlayerPresentationMode: (mode) => {
    set({ playerPresentationMode: mode });
    useUIStore.getState().setFullscreenPlayerOpen(mode === 'full');
  },

  setFullPlayerTab: (tab) => {
    set({ fullPlayerTab: tab });
    useUIStore.getState().setFullPlayerTab(tab);
  },

  fetchLyricsForTrack: async (track: Track, options?: { forceRefresh?: boolean }) => {
    const savedMode = (typeof localStorage !== 'undefined'
      ? (localStorage.getItem('aura_lyrics_mode') as LyricsMode)
      : null) || 'translated';

    // 1. Immediately reset state so previous track lyrics never display
    set({
      lyricsState: {
        trackId: track.id,
        status: 'loading',
        source: 'none',
        hasSync: false,
        isInstrumental: false,
        lines: [],
        plainLyrics: undefined,
        error: null,
        lyricsMode: savedMode,
        translationStatus: 'idle',
      },
    });

    try {
      const resolved = await lyricsService.getLyricsForTrack(track, options);
      // Guard against race conditions if track changed while fetching
      if (get().currentTrack?.id !== track.id) return;
      set({ lyricsState: resolved });

      // Trigger universal English translation for loaded lyrics
      if (resolved.status === 'loaded' && (resolved.lines.length > 0 || resolved.plainLyrics)) {
        set((state) => ({
          lyricsState: {
            ...state.lyricsState,
            translationStatus: 'translating',
          },
        }));
        try {
          const translatedState = await lyricsTranslationService.translateLyrics(resolved, track);
          if (get().currentTrack?.id === track.id) {
            set({ lyricsState: translatedState });
          }
        } catch (transErr) {
          console.warn('[AudioStore] Translation execution failed:', transErr);
          if (get().currentTrack?.id === track.id) {
            set((state) => ({
              lyricsState: {
                ...state.lyricsState,
                translationStatus: 'unavailable',
              },
            }));
          }
        }
      }
    } catch (err: any) {
      if (get().currentTrack?.id !== track.id) return;
      set({
        lyricsState: {
          trackId: track.id,
          status: 'error',
          source: 'none',
          hasSync: false,
          isInstrumental: false,
          lines: [],
          error: err?.message || 'Failed to load lyrics',
        },
      });
    }
  },

  retryTranslation: async () => {
    const { currentTrack, lyricsState } = get();
    if (!currentTrack || (!lyricsState.lines.length && !lyricsState.plainLyrics)) return;
    set((state) => ({
      lyricsState: {
        ...state.lyricsState,
        translationStatus: 'translating',
      },
    }));
    try {
      const translatedState = await lyricsTranslationService.translateLyrics(
        lyricsState,
        currentTrack,
        { forceRefresh: true }
      );
      if (get().currentTrack?.id === currentTrack.id) {
        set({ lyricsState: translatedState });
      }
    } catch (transErr) {
      console.warn('[AudioStore] Retry translation failed:', transErr);
      if (get().currentTrack?.id === currentTrack.id) {
        set((state) => ({
          lyricsState: {
            ...state.lyricsState,
            translationStatus: 'unavailable',
          },
        }));
      }
    }
  },

  setLyricsMode: (mode: LyricsMode) => {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('aura_lyrics_mode', mode);
      } catch (_) {}
    }
    set((state) => ({
      lyricsState: {
        ...state.lyricsState,
        lyricsMode: mode,
      },
    }));
  },

  executePlayTrackInternal: async (track: Track, options?: PlayTrackOptions) => {
    const transactionId = ++currentPlaybackTransactionId;
    hasRestoredUnloadedSession = false;
    lastPlaybackActivityAt = Date.now();
    const shouldOpen = options?.autoOpenPlayer ?? false;

    // Ensure genuine track is prepended to history, deduplicating prior plays and excluding sample fixtures
    const isDemo = !track || !track.id || track.id.startsWith('track-sample-');
    const existingClean = get().history.filter((t) => t && t.id && !t.id.startsWith('track-sample-') && t.id !== track.id);
    const updatedHistory = isDemo ? existingClean : [track, ...existingClean].slice(0, 50);

    // Set playback state and optionally open Full Player
    // Immediately clear stale quality telemetry so previous song's metadata is never shown
    set((state) => ({
      currentTrack: track,
      isPlaying: true,
      playerPresentationMode: shouldOpen ? 'full' : state.playerPresentationMode,
      currentTime: 0,
      duration: track.duration,
      history: updatedHistory,
      actualDeliveredQuality: null,
      audioQualityReport: null,
    }));

    idbService.saveRecentHistory(updatedHistory).catch(() => {});
    saveMiniPlayerSessionNow(lastPlaybackActivityAt);

    // Dispatch real-time listening event for personalized recommendation engine & Music DNA analytics
    import('./useAnalyticsStore')
      .then(({ useAnalyticsStore }) => {
        const analytics = useAnalyticsStore.getState();
        analytics.initLiveTracking();
        analytics.registerTrack(track);
      })
      .catch(() => {});
    listeningEventService.onTrackStart(track);

    if (shouldOpen) {
      useUIStore.getState().setFullscreenPlayerOpen(true);
      useUIStore.getState().setPlayerPresentationMode('full');
    }

    // Trigger instant lyrics fetch for new track
    get().fetchLyricsForTrack(track);

    // Determine network-aware quality tier
    const pref = get().streamingQualityPreference;
    const effectiveTier = pref === 'AUTO' ? audioEngine.getOptimalQualityForNetwork() : pref;

    // Check if track is downloaded inside AURA for offline playback!
    let offlineUrl: string | null = null;
    try {
      offlineUrl = await DownloadManager.getLocalPlaybackUrl(track.id);
    } catch {}

    if (transactionId !== currentPlaybackTransactionId) {
      console.warn('[useAudioStore] Stale playback transaction superseded after local check:', track.id);
      return;
    }

    // Check prefetched token first for zero-gap playback
    let signedUrl: string | undefined = offlineUrl || queueManager.getPrefetchedToken(track.id);
    const isOnlineTrack = !!(
      track.isOnline ||
      track.id.startsWith('saavn_') ||
      track.id.startsWith('itunes_') ||
      track.audioUrl?.includes('/online/')
    );

    if (!signedUrl && !track.fileBlob && !track.audioUrl?.startsWith('blob:')) {
      if (!isOnlineTrack) {
        try {
          const tokenRes = await apiClient.getStreamToken(track.id, effectiveTier);
          if (tokenRes?.streamUrl) {
            signedUrl = tokenRes.streamUrl;
          }
        } catch (err) {
          console.warn('[useAudioStore] Could not obtain signed stream token, falling back to direct stream:', err);
        }
      } else if (!track.audioUrl || !track.audioUrl.startsWith('http')) {
        signedUrl = `${apiClient.getBaseUrl()}/tracks/online/${track.id}/stream?tier=${effectiveTier}`;
      }
    }

    if (transactionId !== currentPlaybackTransactionId) {
      console.warn('[useAudioStore] Stale playback transaction superseded after network token resolution:', track.id);
      return;
    }

    requestNativeAudioFocus().catch(() => {});
    set({ isPlaying: true, isBuffering: false, currentTrack: track });
    try {
      await audioEngine.playTrack(track, { signedUrl, qualityTier: effectiveTier, preference: pref });
      if (transactionId !== currentPlaybackTransactionId) {
        console.warn('[useAudioStore] Stale playback transaction superseded after audioEngine.playTrack:', track.id);
        return;
      }
      const usage = audioEngine.getDataUsageReport();
      const tierParams = getStreamQualityParameters(effectiveTier);
      const currentDelivered: DeliveredQuality = {
        codec: usage.codec || (isOnlineTrack ? 'AAC' : 'FLAC'),
        container: isOnlineTrack ? (usage.codec === 'MP3' ? 'MP3' : 'M4A') : 'FLAC',
        bitDepth: isOnlineTrack ? null : 16,
        sampleRate: 44100,
        channels: 2,
        bitrate: usage.bitrate || tierParams.bitrateKbps,
        qualityTier: usage.effectiveTier || effectiveTier,
        isLossless: !isOnlineTrack && (track.codec === 'FLAC' || !!track.isLossless),
        isGenuineLossless: !isOnlineTrack && (track.codec === 'FLAC' || !!track.isLossless),
        validationNotes: `${tierParams.label} (${tierParams.dataRateBytesPerSec.toLocaleString()} B/s • ${tierParams.frequencyResponse})`,
      };
      set({ 
        dataUsageReport: usage,
        actualDeliveredQuality: currentDelivered,
      });
    } catch (err) {
      console.warn('[useAudioStore] playTrack failure:', err);
      throw err;
    }
    get().fetchQualityInfo(track.id);
    syncPlaybackToDB();

    // Platform-abstracted media controls (Web Media Session / Capacitor / Tauri)
    mediaControls.setHandlers({
      onPlay: () => {
        if (!get().isPlaying) get().togglePlay();
      },
      onPause: () => {
        if (get().isPlaying) get().togglePlay();
      },
      onNext: () => get().nextTrack(),
      onPrev: () => get().prevTrack(),
      onSeek: (time) => get().seek(time),
    });

    // Update media metadata for lock screen / notification controls
    mediaControls.update({
      track,
      isPlaying: true,
      positionSec: 0,
      durationSec: track.duration,
    });

    // Activate background audio on first play
    activateBackgroundPlayback().catch(() => {});

    // Sync full effective queue into native ExoPlayer playlist for seamless background auto-next & Bluetooth/LockScreen controls
    const snap = queueManager.getSnapshot();
    if (snap.effectiveQueue.length > 1) {
      audioEngine.syncNativeQueue(snap.effectiveQueue, track, snap.repeat, true);
    } else {
      const nextUpcoming = queueManager.getNextUpcomingTrack();
      if (nextUpcoming) {
        audioEngine.setNextTrack(nextUpcoming);
      }
    }
  },

  playTrack: async (track: Track, newQueue?: Track[], options?: PlayTrackOptions) => {
    await playbackCoordinator.requestPlayback(track, newQueue, options);
  },

  startTrackRadio: async (track: Track) => {
    try {
      const { radioService } = await import('../services/radio.service');
      await radioService.startRadio({
        type: 'track',
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        genre: track.genre,
        artwork: track.artwork,
      }, track);
    } catch (err) {
      console.warn('[useAudioStore] startTrackRadio fallback to single track:', err);
      await queueManager.play(track, [track], {
        context: {
          type: 'radio',
          name: `Radio • ${track.title}`,
          id: `radio_${track.id}`,
        },
      });
    }
  },

  startArtistRadio: async (artistName: string, artistId?: string, fallbackTrack?: Track) => {
    try {
      const { radioService } = await import('../services/radio.service');
      await radioService.startRadio({
        type: 'artist',
        id: artistId || `artist_${encodeURIComponent(artistName)}`,
        title: artistName,
        artist: artistName,
        artistId,
        artwork: fallbackTrack?.artwork,
      }, fallbackTrack);
    } catch (err) {
      console.warn('[useAudioStore] startArtistRadio error:', err);
    }
  },

  startAlbumRadio: async (album: { id: string; title: string; artist?: string; artwork?: string; tracks?: Track[] }, startTrack?: Track) => {
    try {
      const { radioService } = await import('../services/radio.service');
      const initialTrack = startTrack || (album.tracks && album.tracks.length > 0 ? album.tracks[0] : undefined);
      await radioService.startRadio({
        type: 'album',
        id: album.id,
        title: album.title,
        album: album.title,
        artist: album.artist || initialTrack?.artist,
        albumId: album.id,
        artwork: album.artwork || initialTrack?.artwork,
      }, initialTrack);
    } catch (err) {
      console.warn('[useAudioStore] startAlbumRadio error:', err);
    }
  },

  startCurrentListeningRadio: async () => {
    const currentTrack = get().currentTrack;
    if (!currentTrack) return;
    try {
      const { radioService } = await import('../services/radio.service');
      await radioService.startRadio({
        type: 'current',
        id: currentTrack.id,
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        genre: currentTrack.genre,
        artwork: currentTrack.artwork,
      }, currentTrack);
    } catch (err) {
      console.warn('[useAudioStore] startCurrentListeningRadio error:', err);
    }
  },

  stopRadio: () => {
    import('../services/radio.service').then(({ radioService }) => {
      radioService.stopRadio();
    }).catch(() => {});
  },

  togglePlay: () => {
    const { isPlaying, currentTrack, currentTime, duration, queue, playbackContext } = get();
    if (!currentTrack) return;

    if (isPlaying) {
      lastPlaybackActivityAt = Date.now();
      lastPausedAtMs = lastPlaybackActivityAt;
      audioEngine.pause();
      abandonNativeAudioFocus().catch(() => {});
      set({ isPlaying: false });
      mediaControls.update({
        track: currentTrack,
        isPlaying: false,
        positionSec: currentTime,
        durationSec: duration || currentTrack.duration,
      });
      saveMiniPlayerSessionNow(lastPlaybackActivityAt);
    } else {
      const targetQueue = queue.length > 0 ? queue : [currentTrack];
      const resumeSec = currentTime || 0;
      const reloadAtResumePosition = () => {
        hasRestoredUnloadedSession = false;
        lastPausedAtMs = 0;
        lastPlaybackActivityAt = Date.now();
        return Promise.resolve(
          get().playTrack(currentTrack, targetQueue, {
            autoOpenPlayer: false,
            context: playbackContext || undefined,
          })
        )
          .then(() => {
            if (resumeSec > 2 && resumeSec < ((currentTrack.duration || get().duration || 9999) - 3)) {
              audioEngine.seek(resumeSec);
              set({ currentTime: resumeSec });
            }
            saveMiniPlayerSessionNow(lastPlaybackActivityAt);
          })
          .catch(console.error);
      };

      if (hasRestoredUnloadedSession) {
        void reloadAtResumePosition();
        return;
      }

      lastPlaybackActivityAt = Date.now();
      requestNativeAudioFocus().catch(() => {});
      const isOnlineStream = Boolean(currentTrack.isOnline || (currentTrack.id && /^(saavn_|itunes_|audius_|jamendo_)/.test(currentTrack.id)));
      audioEngine
        .checkNativeNeedsReload(currentTrack.id, isOnlineStream)
        .then((needsReload) => {
          if (needsReload) {
            return reloadAtResumePosition();
          }
          return audioEngine
            .resume()
            .then(() => {
              lastPausedAtMs = 0;
              set({ isPlaying: true });
              mediaControls.update({
                track: currentTrack,
                isPlaying: true,
                positionSec: resumeSec,
                durationSec: duration || currentTrack.duration,
              });
              saveMiniPlayerSessionNow(lastPlaybackActivityAt);
            })
            .catch(() => reloadAtResumePosition());
        })
        .catch(() => reloadAtResumePosition());
    }
    syncPlaybackToDB();
  },

  nextTrack: () => {
    const { currentTrack, currentTime, queue, queueIndex, playbackContext } = get();
    if (hasRestoredUnloadedSession && queue.length > 0) {
      hasRestoredUnloadedSession = false;
      lastPlaybackActivityAt = Date.now();
      const nextIdx = (queueIndex + 1) % queue.length;
      void Promise.resolve(
        get().playTrack(queue[nextIdx], queue, {
          autoOpenPlayer: false,
          context: playbackContext || undefined,
        })
      );
      return;
    }
    if (currentTrack) {
      listeningEventService.onTrackSkip(currentTrack, currentTime);
    }
    queueManager.advanceNextTrack('manual');
  },

  prevTrack: () => {
    const { queue, queueIndex, playbackContext } = get();
    if (hasRestoredUnloadedSession && queue.length > 0) {
      hasRestoredUnloadedSession = false;
      lastPlaybackActivityAt = Date.now();
      const prevIdx = (queueIndex - 1 + queue.length) % queue.length;
      void Promise.resolve(
        get().playTrack(queue[prevIdx], queue, {
          autoOpenPlayer: false,
          context: playbackContext || undefined,
        })
      );
      return;
    }
    queueManager.advancePrevTrack(get().currentTime);
  },

  seek: (seconds: number) => {
    lastPlaybackActivityAt = Date.now();
    audioEventAdapter.notifySeekStart();
    audioEngine.seek(seconds);
    set({ currentTime: seconds });
    saveMiniPlayerSessionNow(lastPlaybackActivityAt);
    setTimeout(() => {
      audioEventAdapter.notifySeekEnd();
    }, 150);
    syncPlaybackToDB();
  },

  setVolume: (vol: number) => {
    audioEngine.setVolume(vol);
    set({ volume: vol, isMuted: vol === 0 });
    syncPlaybackToDB();
  },

  toggleMute: () => {
    const { isMuted, volume } = get();
    if (isMuted) {
      audioEngine.setVolume(volume || 0.8);
      set({ isMuted: false });
    } else {
      audioEngine.setVolume(0);
      set({ isMuted: true });
    }
    syncPlaybackToDB();
  },

  setPlaybackRate: (rate: number) => {
    audioEngine.setPlaybackRate(rate);
    set({ playbackRate: rate });
  },

  toggleShuffle: () => {
    const nextShuffle = !get().shuffle;
    queueManager.setShuffle(nextShuffle);
    audioEngine.setShuffleModeEnabled(nextShuffle);
    syncPlaybackToDB();
  },

  cycleRepeat: () => {
    const modes: RepeatMode[] = ['off', 'all', 'one'];
    const current = get().repeat;
    const next = modes[(modes.indexOf(current) + 1) % modes.length];
    queueManager.setRepeat(next);
    audioEngine.setRepeatMode(next);
    if (next !== 'off') {
      queueManager.setPlayOnce(false);
      set({ repeat: next, playOnce: false });
    } else {
      set({ repeat: next });
    }
    syncPlaybackToDB();
  },

  togglePlayOnce: () => {
    const next = !get().playOnce;
    queueManager.setPlayOnce(next);
    set({ playOnce: next });
    if (next) {
      queueManager.setRepeat('off');
      set({ repeat: 'off' });
    }
    syncPlaybackToDB();
  },

  setPlayOnce: (enabled: boolean) => {
    queueManager.setPlayOnce(enabled);
    set({ playOnce: enabled });
    if (enabled) {
      queueManager.setRepeat('off');
      set({ repeat: 'off' });
    }
    syncPlaybackToDB();
  },


  setAutoplay: (autoplay: boolean) => {
    queueManager.setAutoplay(autoplay);
    set({ autoplay });
  },

  setPlaybackContext: (context: PlaybackContext | null) => {
    queueManager.setPlaybackContext(context);
    set({ playbackContext: context });
  },

  addToQueue: (track: Track) => {
    queueManager.addToQueue(track);
    syncPlaybackToDB();
  },

  playNext: (track: Track) => {
    queueManager.playNext(track);
    syncPlaybackToDB();
  },

  removeFromQueue: (index: number) => {
    const { queue } = get();
    const track = queue[index];
    if (track) {
      const snap = queueManager.getSnapshot();
      const userIdx = snap.userQueue.findIndex((t) => t.id === track.id);
      if (userIdx !== -1) {
        queueManager.removeFromUserQueue(userIdx);
      }
    }
    syncPlaybackToDB();
  },

  reorderQueue: (startIndex: number, endIndex: number) => {
    queueManager.reorderUserQueue(startIndex, endIndex);
    syncPlaybackToDB();
  },

  clearQueue: () => {
    queueManager.clearAllQueues();
    syncPlaybackToDB();
  },

  setSleepTimer: (minutes: number | null, atEndOfSong = false) => {
    if (sleepTimerInterval) {
      clearInterval(sleepTimerInterval);
      sleepTimerInterval = null;
    }

    if (minutes === null && !atEndOfSong) {
      audioEngine.cancelFade(get().volume);
      set({ sleepTimerRemaining: null, sleepTimerAtEndOfSong: false, sleepTimerFading: false });
      return;
    }

    if (atEndOfSong) {
      audioEngine.cancelFade(get().volume);
      set({ sleepTimerRemaining: null, sleepTimerAtEndOfSong: true, sleepTimerFading: false });
      return;
    }

    const totalSeconds = (minutes || 15) * 60;
    set({ sleepTimerRemaining: totalSeconds, sleepTimerAtEndOfSong: false, sleepTimerFading: false });

    sleepTimerInterval = window.setInterval(() => {
      const remaining = get().sleepTimerRemaining;
      if (remaining === null || remaining <= 1) {
        if (sleepTimerInterval) clearInterval(sleepTimerInterval);
        sleepTimerInterval = null;
        set({ sleepTimerRemaining: null, sleepTimerFading: false });
        audioEngine.fadeOutAndStop(2).then(() => {
          set({ isPlaying: false });
        });
      } else {
        const nextRemaining = remaining - 1;
        set({ sleepTimerRemaining: nextRemaining });

        // Trigger smooth exponential volume fade in the final 60 seconds
        if (nextRemaining === 60 && !get().sleepTimerFading) {
          set({ sleepTimerFading: true });
          audioEngine.fadeVolumeExponentially(60).catch(() => {});
        }
      }
    }, 1000);
  },

  cancelSleepTimer: () => {
    if (sleepTimerInterval) {
      clearInterval(sleepTimerInterval);
      sleepTimerInterval = null;
    }
    audioEngine.cancelFade(get().volume);
    set({ sleepTimerRemaining: null, sleepTimerAtEndOfSong: false, sleepTimerFading: false });
  },

  updateCurrentTime: (time: number) => {
    set({ currentTime: time });
  },

  setBuffering: (buffering: boolean) => {
    set({ isBuffering: buffering });
  },

  setStreamingQualityPreference: async (pref: QualityPreference) => {
    const currentPref = get().streamingQualityPreference;
    if (pref === currentPref) {
      // Avoid unnecessary stream re-resolution when selected quality has not changed
      return;
    }

    set({ streamingQualityPreference: pref });
    audioEngine.setRequestedQualityPreference(pref);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('aura_streaming_quality_preference', pref);
      }
    } catch {}

    const { currentTrack, currentTime, aacProfile } = get();
    if (currentTrack) {
      // Check if current track is local or offline downloaded
      let isOffline = false;
      try {
        const localOfflineUrl = await DownloadManager.getLocalPlaybackUrl(currentTrack.id);
        if (localOfflineUrl) isOffline = true;
      } catch {}

      const isLocal = currentTrack.isLocal || !!currentTrack.fileBlob || currentTrack.id.startsWith('local-') || isOffline;
      if (isLocal) {
        // Offline/local files have fixed on-disk encoded format. Online quality changes do not alter local files.
        get().fetchQualityInfo(currentTrack.id);
        get().fetchQualityReport(currentTrack.id, pref);
        syncPlaybackToDB();
        return;
      }

      const isOnlineTrack = !!(
        currentTrack.isOnline ||
        currentTrack.id.startsWith('saavn_') ||
        currentTrack.id.startsWith('itunes_') ||
        currentTrack.audioUrl?.includes('/online/')
      );
      const isDirectApplePreview = !!(
        currentTrack.audioUrl &&
        (currentTrack.audioUrl.includes('apple.com') || currentTrack.audioUrl.includes('mzstatic.com'))
      );

      if (isDirectApplePreview) {
        // Provider exposes only fixed 256k preview. Do not interrupt playback.
        get().fetchQualityInfo(currentTrack.id);
        get().fetchQualityReport(currentTrack.id, pref);
        syncPlaybackToDB();
        return;
      }

      // For JioSaavn and multi-variant providers:
      const effectiveTier = pref === 'AUTO' ? audioEngine.getOptimalQualityForNetwork() : pref;
      const tierParams = getStreamQualityParameters(effectiveTier);
      let signedUrl: string | undefined;

      if (isOnlineTrack) {
        if (currentTrack.audioUrl?.includes('saavncdn.com')) {
          signedUrl = currentTrack.audioUrl.replace(/_(160|320|96)\.mp4/, tierParams.streamSuffix);
        } else {
          signedUrl = `${apiClient.getBaseUrl()}/tracks/online/${currentTrack.id}/stream?tier=${tierParams.id}`;
        }
      } else if (!currentTrack.audioUrl?.startsWith('blob:')) {
        try {
          const tokenRes = await apiClient.getStreamToken(currentTrack.id, effectiveTier);
          if (tokenRes?.streamUrl) {
            signedUrl = tokenRes.streamUrl;
          }
        } catch (err) {
          console.warn('[useAudioStore] Failed to acquire stream token for new quality:', err);
        }
      }

      // Always re-resolve when URL changed (or force reload if queryless stream switched tier)
      if (signedUrl && signedUrl !== currentTrack.audioUrl) {
        currentTrack.audioUrl = signedUrl;
        // Clear previous stream's format telemetry immediately so Quality UI reflects the newly requested bitrate cleanly
        set({ liveStreamFormat: null });
        await audioEngine
          .playTrack(currentTrack, { resumeTime: currentTime, signedUrl, qualityTier: tierParams.id, preference: pref })
          .catch(console.error);
        get().fetchAudioTrackAndDeviceFormat().catch(() => {});
        setTimeout(() => {
          get().fetchAudioTrackAndDeviceFormat().catch(() => {});
        }, 900);
      }

      // Keep upcoming native ExoPlayer playlist items aligned with new quality tier
      const snap = queueManager.getSnapshot();
      if (snap.effectiveQueue.length > 1) {
        audioEngine.syncNativeQueue(snap.effectiveQueue, currentTrack, snap.repeat, true);
      }

      const usage = audioEngine.getDataUsageReport();
      const currentDelivered: DeliveredQuality = {
        codec: usage.codec || (isOnlineTrack ? 'AAC' : 'FLAC'),
        container: isOnlineTrack ? (usage.codec === 'MP3' ? 'MP3' : 'M4A') : 'FLAC',
        bitDepth: isOnlineTrack ? null : 16,
        sampleRate: 44100,
        channels: 2,
        bitrate: usage.bitrate || tierParams.bitrateKbps,
        qualityTier: usage.effectiveTier || tierParams.id,
        isLossless: !isOnlineTrack && (currentTrack.codec === 'FLAC' || !!currentTrack.isLossless),
        isGenuineLossless: !isOnlineTrack && (currentTrack.codec === 'FLAC' || !!currentTrack.isLossless),
        validationNotes: `${tierParams.label} (${tierParams.dataRateBytesPerSec.toLocaleString()} B/s • ${tierParams.frequencyResponse})`,
      };
      set({ 
        dataUsageReport: usage,
        actualDeliveredQuality: currentDelivered,
      });
      get().fetchQualityInfo(currentTrack.id);
      get().fetchQualityReport(currentTrack.id, pref);
    }
    syncPlaybackToDB();
  },

  setBitPerfectMode: (enabled: boolean) => {
    set({ bitPerfectMode: enabled });
    audioEngine.setBitPerfectMode(enabled);
    syncPlaybackToDB();
  },

  setActualDeliveredQuality: (quality: DeliveredQuality | null) => {
    set({ actualDeliveredQuality: quality });
  },

  setAacProfile: async (profile: AacProfilePreference) => {
    set({ aacProfile: profile });
    audioEngine.setAacProfile(profile);
    useSettingsStore.getState().updateAudio({ aacProfile: profile });

    const { currentTrack, currentTime, streamingQualityPreference } = get();
    if (currentTrack) {
      let isOffline = false;
      try {
        const localOfflineUrl = await DownloadManager.getLocalPlaybackUrl(currentTrack.id);
        if (localOfflineUrl) isOffline = true;
      } catch {}

      const isLocal = currentTrack.isLocal || !!currentTrack.fileBlob || currentTrack.id.startsWith('local-') || isOffline;
      const isOnlineTrack = !isLocal && !!(
        currentTrack.isOnline ||
        currentTrack.id.startsWith('saavn_') ||
        currentTrack.id.startsWith('itunes_') ||
        currentTrack.audioUrl?.includes('/online/')
      );

      if (isOnlineTrack) {
        const effectiveTier = streamingQualityPreference === 'AUTO' ? audioEngine.getOptimalQualityForNetwork() : streamingQualityPreference;
        let signedUrl: string | undefined;

        if (currentTrack.audioUrl?.includes('saavncdn.com')) {
          const targetSuffix = (profile === 'he_aac_sbr' || effectiveTier === 'STANDARD') ? '_160.mp4' : '_320.mp4';
          signedUrl = currentTrack.audioUrl.replace(/_(160|320|96)\.mp4/, targetSuffix);
        } else {
          signedUrl = `${apiClient.getBaseUrl()}/tracks/online/${currentTrack.id}/stream?tier=${effectiveTier}`;
        }

        if (signedUrl && signedUrl !== currentTrack.audioUrl) {
          currentTrack.audioUrl = signedUrl;
          await audioEngine
            .playTrack(currentTrack, { resumeTime: currentTime, signedUrl, qualityTier: effectiveTier, preference: streamingQualityPreference })
            .catch(console.error);
        }
      }

      const usage = audioEngine.getDataUsageReport();
      const currentDelivered: DeliveredQuality = {
        codec: usage.codec || (profile === 'he_aac_sbr' ? 'HE-AAC (SBR)' : profile === 'xhe_aac' ? 'xHE-AAC (DRC)' : 'AAC'),
        container: 'M4A',
        bitDepth: null,
        sampleRate: 44100,
        channels: 2,
        bitrate: usage.bitrate || (profile === 'he_aac_sbr' ? 160 : 320),
        qualityTier: usage.effectiveTier || streamingQualityPreference,
        isLossless: false,
        isGenuineLossless: false,
        validationNotes: `AAC profile switched to ${profile} (${usage.bitrate || 320} kbps)`,
      };
      set({
        dataUsageReport: usage,
        actualDeliveredQuality: currentDelivered,
      });

      get().fetchQualityInfo(currentTrack.id);
      get().fetchQualityReport(currentTrack.id);
    }
    syncPlaybackToDB();
  },

  setBluetoothCodecPreference: (pref: BluetoothCodecPreference) => {
    set({ bluetoothCodecPreference: pref });
    audioEngine.setBluetoothCodecPreference(pref);
    useSettingsStore.getState().updateAudio({ bluetoothCodecPreference: pref });
  },

  setSpatialAudioMode: (mode: SpatialAudioModePreference) => {
    set({ spatialAudioMode: mode });
    audioEngine.setSpatialAudioMode(mode);
    useSettingsStore.getState().updateAudio({ spatialAudioMode: mode });
  },

  fetchQualityInfo: async (trackId: string) => {
    // Fetch both telemetry info and the comprehensive typed quality report
    const pref = get().streamingQualityPreference;
    const effectiveTier = pref === 'AUTO' ? audioEngine.getOptimalQualityForNetwork() : pref;
    get().fetchQualityReport(trackId, effectiveTier);
    try {
      const res = await fetch(`${API_BASE_URL}/tracks/${trackId}/quality-info?tier=${effectiveTier}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          set({
            actualDeliveredQuality: {
              codec: json.data.codec,
              container: json.data.container,
              bitDepth: json.data.bitDepth,
              sampleRate: json.data.sampleRate,
              channels: json.data.channels,
              bitrate: json.data.bitrate,
              qualityTier: json.data.qualityTier,
              isLossless: json.data.lossless,
              isGenuineLossless: json.data.isGenuineLossless,
              validationNotes: json.data.validationNotes,
            },
          });
        }
      }
    } catch (_) {}
  },

  fetchQualityReport: async (trackId: string, requestedTier?: QualityPreference) => {
    try {
      const { streamingQualityPreference, currentTrack } = get();
      const tier = requestedTier || streamingQualityPreference || 'AUTO';

      // If local audio file, generate authoritative report directly from verified binary metadata
      if (trackId.startsWith('local-') || currentTrack?.isLocal) {
        const isLossless = currentTrack?.isLossless ?? false;
        const codec = currentTrack?.codec || 'PCM';
        const container = currentTrack?.container || (codec === 'FLAC' ? 'FLAC' : codec === 'OPUS' ? 'OGG' : 'WAV');
        const sampleRate = currentTrack?.sampleRate || 44100;
        const bitDepth = isLossless ? (currentTrack?.bitDepth ?? null) : null;
        const channels = currentTrack?.channels || 2;
        const bitrate = currentTrack?.bitrate || (isLossless ? Math.round((sampleRate * channels * (bitDepth || 16)) / 1000) : 160);
        const isHiRes = isLossless && ((sampleRate >= 88200) || (bitDepth !== null && bitDepth >= 24));
        const activeDecoder = audioEngine.getActiveDecoder();

        const localReport: AudioQualityReport = {
          trackId,
          title: currentTrack?.title || 'Local Audio Master',
          artist: currentTrack?.artist || 'Local Vault',
          requestedTier: tier,
          deliveredTier: (isHiRes ? 'HI_RES_LOSSLESS' : isLossless ? 'LOSSLESS' : 'HIGH') as QualityTier,
          provider: {
            id: 'local',
            displayName: 'Local Audio Master (Device Vault)',
            sourceType: 'LOCAL_VAULT',
            authRequirement: 'NONE',
            licensingTerms: 'User owned local audio master parsed non-destructively on client disk.',
          },
          source: {
            codec,
            container,
            bitrate,
            bitDepth: isLossless ? bitDepth : null,
            sampleRate,
            channels,
            channelLayout: channels === 1 ? 'Mono (1.0)' : 'Stereo (2.0)',
            isLossless,
            isHiRes,
            fileSize: currentTrack?.fileBlob ? currentTrack.fileBlob.size : null,
            duration: currentTrack?.duration || 0,
            provenance: 'Local file on device',
          },
          playback: {
            audioContextSampleRate: audioEngine.getOutputDeviceSampleRate(),
            outputSampleRate: audioEngine.getOutputDeviceSampleRate(),
            bitPerfectBypass: audioEngine.getBitPerfectMode(),
            dspActive: audioEngine.getDSPStatus().isProcessing,
            osMixerNote: `Decoded via ${activeDecoder}. Clean audio pipeline.`,
          },
          verification: {
            status: isLossless ? 'VERIFIED' : 'FALLBACK_LOSSY',
            notes: isLossless
              ? `Verified native ${codec} master (${bitDepth ? bitDepth + '-bit / ' : ''}${(sampleRate / 1000).toFixed(1)} kHz). Decoded via ${activeDecoder}.`
              : codec === 'OPUS'
              ? `Opus perceptual lossy audio stream (${bitrate} kbps, ${(sampleRate / 1000).toFixed(1)} kHz). Decoded via ${activeDecoder} — lossy MDCT has no discrete bit depth.`
              : `Local ${codec} compressed audio file (${bitrate} kbps).`,
          },
          dolbyAtmos: {
            isDolbyAtmos: false,
            status: 'NOT_ATMOS',
            badgeVisible: false,
            reason: channels > 2
              ? 'Multi-channel audio master. True Dolby Atmos requires licensed hardware object bitstream decoding.'
              : 'Track master is 2-channel stereo. True Dolby Atmos requires discrete height/bed objects (E-AC-3 JOC).',
            spatialRenderingMode: 'STEREO_PASSTHROUGH',
          },
        };

        set({
          audioQualityReport: localReport,
          actualDeliveredQuality: {
            codec,
            container,
            bitDepth: isLossless ? bitDepth : null,
            sampleRate,
            channels,
            bitrate,
            qualityTier: localReport.deliveredTier,
            isLossless,
            isGenuineLossless: currentTrack?.isGenuineLossless ?? isLossless,
            validationNotes: localReport.verification.notes,
          },
        });
        return;
      }

      const params = new URLSearchParams({ tier });
      if (currentTrack?.title) params.append('title', currentTrack.title);
      if (currentTrack?.artist) params.append('artist', currentTrack.artist);

      const res = await fetch(`${API_BASE_URL}/tracks/${trackId}/quality-report?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const report: AudioQualityReport = json.data;
          // Inject real client browser audio metrics
          report.playback.outputSampleRate = audioEngine.getOutputDeviceSampleRate();
          report.playback.bitPerfectBypass = audioEngine.getBitPerfectMode();
          report.playback.dspActive = audioEngine.getDSPStatus().isProcessing;

          set({
            audioQualityReport: report,
            actualDeliveredQuality: {
              codec: report.source.codec,
              container: report.source.container,
              bitDepth: report.source.bitDepth,
              sampleRate: report.source.sampleRate || 44100,
              channels: report.source.channels,
              bitrate: report.source.bitrate || 320,
              qualityTier: report.deliveredTier,
              isLossless: report.source.isLossless,
              isGenuineLossless: report.source.isLossless,
              validationNotes: report.verification.notes,
            },
          });
        }
      }
    } catch (err) {
      console.warn('[useAudioStore] Failed to fetch quality report:', err);
    }
  },

  switchToLosslessAlternative: async (altTrackId: string) => {
    const { currentTime, isPlaying } = get();
    try {
      const res = await fetch(`${API_BASE_URL}/tracks/${altTrackId}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const altTrack: Track = json.data;
          // Seamless switch preserving timestamp without resetting play state
          await get().playTrack(altTrack, undefined, { autoOpenPlayer: false });
          audioEngine.seek(currentTime);
          set({ currentTime });
          if (!isPlaying) {
            audioEngine.pause();
            set({ isPlaying: false });
          }
        }
      }
    } catch (err) {
      console.warn('[useAudioStore] Failed to switch to lossless alternative:', err);
    }
  },

  restorePlaybackFromDB: async () => {
    try {
      // Never clobber an active playing session or a valid local 6h Mini Player snapshot
      if (get().isPlaying && get().currentTrack) return;
      if (hasRestoredUnloadedSession && get().currentTrack) return;
      const saved = await apiClient.getPlaybackState();
      if (!saved) return;
      const savedTs = saved.updatedAt ? Date.parse(saved.updatedAt) : NaN;
      if (!Number.isNaN(savedTs) && Date.now() - savedTs > MINI_PLAYER_SESSION_TTL_MS) {
        return;
      }

      const { allTracks } = useLibraryStore.getState();
      let matchedTrack = saved.currentTrack;
      if (!matchedTrack && saved.currentTrackId) {
        matchedTrack = allTracks.find((t) => t.id === saved.currentTrackId);
      }

      if (matchedTrack) {
        let restoredQueue: Track[] = [];
        if (Array.isArray(saved.queue) && saved.queue.length > 0) {
          restoredQueue = saved.queue
            .map((id: string) => allTracks.find((t) => t.id === id))
            .filter(Boolean) as Track[];
        }
        if (restoredQueue.length === 0) {
          restoredQueue = [matchedTrack];
        }

        const qIdx = restoredQueue.findIndex((t) => t.id === matchedTrack.id);

        const restoredShuffle = saved.playbackMode === 'shuffle';
        const restoredRepeat: RepeatMode =
          saved.playbackMode === 'repeat_one' ? 'one' : saved.playbackMode === 'repeat' ? 'all' : 'off';
        const restoredPlayOnce = saved.playbackMode === 'play_once';

        queueManager.setRepeat(restoredRepeat);
        queueManager.setShuffle(restoredShuffle);
        queueManager.setPlayOnce(restoredPlayOnce);
        audioEngine.setRepeatMode(restoredRepeat);
        audioEngine.setShuffleModeEnabled(restoredShuffle);

        const persistedPref =
          typeof localStorage !== 'undefined'
            ? localStorage.getItem('aura_streaming_quality_preference')
            : null;
        const restoredQuality: QualityPreference = persistedPref
          ? normalizeStreamingQualityPreference(persistedPref)
          : normalizeStreamingQualityPreference(saved.losslessTier);
        audioEngine.setRequestedQualityPreference(restoredQuality);

        // On Android mobile (where system hardware volume buttons control output),
        // always restore 1.0 unity gain so any previous ducked DB value never traps volume low.
        const restoredVolume = isAndroid ? 1.0 : (typeof saved.volume === 'number' ? saved.volume : 1.0);

        set({
          currentTrack: matchedTrack,
          isPlaying: false,
          queue: restoredQueue,
          queueIndex: qIdx !== -1 ? qIdx : 0,
          currentTime: saved.positionSec || 0,
          duration: matchedTrack.duration,
          volume: restoredVolume,
          shuffle: restoredShuffle,
          repeat: restoredRepeat,
          playOnce: restoredPlayOnce,
          streamingQualityPreference: restoredQuality,
          bitPerfectMode: !!saved.bitPerfectMode,
        });
        hasRestoredUnloadedSession = true;
        lastPlaybackActivityAt = !Number.isNaN(savedTs) ? savedTs : Date.now();
        saveMiniPlayerSessionNow(lastPlaybackActivityAt);

        audioEngine.setVolume(restoredVolume);
        if (saved.bitPerfectMode) {
          audioEngine.setBitPerfectMode(true);
        }
      }
    } catch (e) {
      console.warn('Could not restore playback state from DB:', e);
    }
  },

  loadRecentHistory: async () => {
    try {
      // 1. Fetch from local SQLite backend
      const serverRecents = await apiClient.getRecentlyPlayed(30);
      const cleanServer = (serverRecents || []).filter(
        (t) => t && t.id && !t.id.startsWith('track-sample-')
      );
      if (cleanServer.length > 0) {
        set({ history: cleanServer });
        await idbService.saveRecentHistory(cleanServer);
        return;
      }

      // 2. Offline fallback to IndexedDB
      const cached = await idbService.getRecentHistory();
      if (cached && cached.length > 0) {
        const cleanCached = cached.filter(
          (t) => t && t.id && !t.id.startsWith('track-sample-')
        );
        set({ history: cleanCached });
      }
    } catch (e) {
      console.warn('[useAudioStore] Failed to load recent history:', e);
    }
  },
}));

// Listen for actual server response quality headers
audioEngine.onQualityHeadersDetected = (headers) => {
  const codec = (headers['x-audio-codec'] || '').toUpperCase();
  if (!codec) return;

  const tier = ((headers['x-audio-quality-tier'] || 'HIGH').toUpperCase()) as QualityTier;
  const bitDepthRaw = headers['x-audio-bit-depth'];
  const isLossless = headers['x-audio-lossless'] === 'true';
  const bitDepth =
    bitDepthRaw && bitDepthRaw !== 'null' && bitDepthRaw !== '0'
      ? parseInt(bitDepthRaw, 10)
      : isLossless
      ? 16
      : null;
  const sampleRate = parseInt(headers['x-audio-sample-rate'] || '44100', 10);
  const channels = parseInt(headers['x-audio-channels'] || '2', 10);
  const bitrate = parseInt(headers['x-audio-bitrate'] || (isLossless ? '1411' : '320'), 10);

  useAudioStore.getState().setActualDeliveredQuality({
    codec,
    container: (headers['x-audio-container'] || (isLossless ? 'FLAC' : 'M4A')).toUpperCase(),
    bitDepth,
    sampleRate,
    channels,
    bitrate,
    qualityTier: tier,
    isLossless,
    isGenuineLossless: isLossless,
    validationNotes: isLossless
      ? `GENUINE ${tier}: Verified ${codec} ${bitDepth ? `${bitDepth}-bit / ` : ''}${(sampleRate / 1000).toFixed(1)} kHz`
      : `Authentic source: ${codec} ${bitrate} kbps (${(sampleRate / 1000).toFixed(1)} kHz)`,
  });
};

// Bind native ExoPlayer & HTML5 audio engine callbacks to store state
let lastPeriodicSyncSec = 0;

audioEngine.onTimeUpdateCallback = (cur, dur, buffered, bufferedAhead) => {
  useAudioStore.getState().updateCurrentTime(cur);
  if (dur > 0 && !Number.isNaN(dur)) {
    const curDur = useAudioStore.getState().duration;
    if (Math.abs(curDur - dur) > 0.5) {
      useAudioStore.setState({ duration: dur });
    }
  }
  listeningEventService.onTimeUpdate(cur, dur);
  audioEventAdapter.notifyProgress(cur, dur);
  if (Math.abs(cur - lastPeriodicSyncSec) >= 5) {
    lastPeriodicSyncSec = cur;
    if (useAudioStore.getState().isPlaying) {
      lastPlaybackActivityAt = Date.now();
    }
    syncPlaybackToDB();
  }
};

audioEngine.onBufferingCallback = (isBuffering) => {
  useAudioStore.getState().setBuffering(isBuffering);
};

audioEngine.onPlayingChangedCallback = (isPlaying) => {
  useAudioStore.setState({ isPlaying });
  if (isPlaying) {
    useAudioStore.getState().setBuffering(false);
  }
  const { currentTrack, currentTime, duration } = useAudioStore.getState();
  if (currentTrack) {
    mediaControls.update({
      track: currentTrack,
      isPlaying,
      positionSec: currentTime,
      durationSec: duration || currentTrack.duration,
    });
  }
};

audioEngine.onEndedCallback = () => {
  playbackCoordinator.handleTrackEnded();
};

audioEngine.onCrossfadeTriggerCallback = () => {
  queueManager.advanceNextTrack('natural');
};

audioEngine.onMediaItemTransitionCallback = (event) => {
  playbackCoordinator.handleNativeTransition(event);
};

audioEngine.onMediaSessionActionCallback = (action, seekTime) => {
  playbackCoordinator.handleMediaSessionAction(action, seekTime);
};

audioEngine.onAudioRouteChangedCallback = (route) => {
  useAudioStore.getState().setActiveAudioRoute(route);
};

// Fallback: Bind HTML5 audio element events to state for desktop/web (guarded when ExoPlayer is active)
audioEngine.audio.addEventListener('timeupdate', () => {
  if (audioEngine.isUsingNativeExoPlayer()) return;
  const cur = audioEngine.audio.currentTime;
  const dur = audioEngine.audio.duration;
  useAudioStore.getState().updateCurrentTime(cur);
  listeningEventService.onTimeUpdate(cur, dur);
  if (Math.abs(cur - lastPeriodicSyncSec) >= 10) {
    lastPeriodicSyncSec = cur;
    syncPlaybackToDB();
  }
});

audioEngine.audio.addEventListener('durationchange', () => {
  if (audioEngine.isUsingNativeExoPlayer()) return;
  if (audioEngine.audio.duration && !Number.isNaN(audioEngine.audio.duration)) {
    useAudioStore.setState({ duration: audioEngine.audio.duration });
  }
});

audioEngine.audio.addEventListener('ended', () => {
  if (audioEngine.isUsingNativeExoPlayer()) return;
  const { sleepTimerAtEndOfSong, cancelSleepTimer, currentTrack } = useAudioStore.getState();
  if (currentTrack) {
    listeningEventService.onTrackEnded(currentTrack);
  }
  if (sleepTimerAtEndOfSong) {
    cancelSleepTimer();
    audioEngine.pause();
    useAudioStore.setState({ isPlaying: false });
  } else {
    playbackCoordinator.handleTrackEnded();
  }
});

// ---------------------------------------------------------------------------
// Queue Manager & Autoplay Engine Lifecycle Registration
// ---------------------------------------------------------------------------
queueManager.registerPlaybackDelegates(
  async (track, options) => {
    await useAudioStore.getState().executePlayTrackInternal(track, options);
  },
  () => {
    abandonNativeAudioFocus().catch(() => {});
    audioEngine.pause();
    useAudioStore.setState({ isPlaying: false });
  }
);

queueManager.subscribe((snapshot) => {
  useAudioStore.setState({
    currentTrack: snapshot.currentTrack,
    playbackContext: snapshot.playbackContext,
    userQueue: snapshot.userQueue,
    recommendationQueue: snapshot.recommendationQueue,
    queue: snapshot.effectiveQueue,
    queueIndex: snapshot.effectiveIndex,
    autoplay: snapshot.autoplay,
    repeat: snapshot.repeat,
    shuffle: snapshot.shuffle,
    playOnce: snapshot.playOnce,
    isTransitioning: snapshot.isTransitioning,
    isRadioActive: snapshot.isRadioActive,
    radioSeed: snapshot.radioSeed,
    isReplenishingRadio: snapshot.isReplenishingRadio,
    radioExhausted: snapshot.radioExhausted,
  });
});

audioEngine.audio.addEventListener('waiting', () => {
  if (audioEngine.isUsingNativeExoPlayer()) return;
  useAudioStore.getState().setBuffering(true);
});

audioEngine.audio.addEventListener('playing', () => {
  if (audioEngine.isUsingNativeExoPlayer()) return;
  useAudioStore.getState().setBuffering(false);
  useAudioStore.setState({ isPlaying: true });
});

audioEngine.audio.addEventListener('pause', () => {
  if (audioEngine.isUsingNativeExoPlayer()) return;
  useAudioStore.setState({ isPlaying: false });
});

audioEngine.audio.addEventListener('error', (e) => {
  if (audioEngine.isUsingNativeExoPlayer()) return;
  console.warn('HTML5 Audio encountered an error:', e);
  const current = useAudioStore.getState().currentTrack;
  if (current) {
    listeningEventService.onPlaybackError(current, e);
  }
  useAudioStore.getState().setBuffering(false);
  useAudioStore.setState({ isPlaying: false });
});

audioEngine.onPlaybackFailure = (track, error) => {
  console.warn('[useAudioStore] Audio playback failed on track:', track?.title, error);
  useAudioStore.getState().setBuffering(false);
  useAudioStore.setState({ isPlaying: false });
};

// ---------------------------------------------------------------------------
// Platform initialization — runs once at module load
// ---------------------------------------------------------------------------

// Register app lifecycle listeners (background/foreground + 6-hour mini-player reset check)
setBackgroundPlaybackCallbacks({
  onBackground: () => {
    const state = useAudioStore.getState();
    if (state.isPlaying) {
      lastPlaybackActivityAt = Date.now();
    }
    saveMiniPlayerSessionNow();
  },
  onForeground: () => {
    playbackCoordinator
      .reconcileWithNativePlayer()
      .then(() => {
        const state = useAudioStore.getState();
        if (
          !state.isPlaying &&
          state.currentTrack &&
          lastPlaybackActivityAt > 0 &&
          Date.now() - lastPlaybackActivityAt > MINI_PLAYER_SESSION_TTL_MS
        ) {
          clearMiniPlayerSession();
          hasRestoredUnloadedSession = false;
          useAudioStore.setState({
            currentTrack: null,
            isPlaying: false,
            currentTime: 0,
            duration: 0,
            queue: [],
            queueIndex: 0,
            playbackContext: null,
          });
        }
      })
      .catch(() => {});
  },
});
registerAppLifecycleListeners().catch(() => {});

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (useAudioStore.getState().isPlaying) {
      lastPlaybackActivityAt = Date.now();
    }
    saveMiniPlayerSessionNow();
  });
}

// Register deep link handler — navigate when aura:// links are opened
registerDeepLinkListeners().then(() => {
  addDeepLinkHandler((route) => {
    try {
      const { setActiveView, setSelectedPlaylistId, setSelectedArtistId, setSelectedAlbumId } =
        useUIStore.getState() as any;

      switch (route.type) {
        case 'track': {
          // Find track in queue and play it
          const { queue, playTrack } = useAudioStore.getState();
          const track = queue.find((t) => t.id === route.id);
          if (track) playTrack(track);
          break;
        }
        case 'playlist':
          setActiveView?.('playlist');
          setSelectedPlaylistId?.(route.id);
          break;
        case 'artist':
          setActiveView?.('artist');
          setSelectedArtistId?.(route.id);
          break;
        case 'album':
          setActiveView?.('album');
          setSelectedAlbumId?.(route.id);
          break;
      }
    } catch {}
  });
}).catch(() => {});

// Wire live data usage updates into useAudioStore
audioEngine.onQualityReportUpdated = (report) => {
  useAudioStore.getState().setDataUsageReport(report);
};

if (typeof window !== 'undefined') {
  (window as any).__auraOnFormatChanged = (fmt: any) => {
    try {
      useAudioStore.getState().setLiveStreamFormat(fmt);
    } catch (_) {}
  };
}
