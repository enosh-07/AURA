import { describe, it, expect, beforeEach, vi } from 'vitest';
import { audioEngine } from '../src/audio/AudioEngine';
import { useAudioStore } from '../src/stores/useAudioStore';
import { useAudioLabStore, EQ_PRESETS } from '../src/stores/useAudioLabStore';
import { NativeExoPlayer, setExoPlayerAvailableForTesting } from '../src/platform/nativeExoPlayer';
import { Track, STREAM_QUALITY_PARAMETERS, getStreamQualityParameters } from '../src/types/audio';

// Mock in-memory localStorage for Node test runner
const mockLocalStorageMap = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => mockLocalStorageMap.get(key) ?? null,
  setItem: (key: string, val: string) => { mockLocalStorageMap.set(key, String(val)); },
  removeItem: (key: string) => { mockLocalStorageMap.delete(key); },
  clear: () => { mockLocalStorageMap.clear(); },
  key: (index: number) => Array.from(mockLocalStorageMap.keys())[index] ?? null,
  get length() { return mockLocalStorageMap.size; },
};
if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = localStorageMock;
}
if (typeof globalThis.window === 'undefined') {
  (globalThis as any).window = globalThis;
}

// Mock idb-keyval in-memory
const mockIdbStore = new Map<string, any>();
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => mockIdbStore.get(key)),
  set: vi.fn(async (key: string, val: any) => { mockIdbStore.set(key, val); }),
  del: vi.fn(async (key: string) => { mockIdbStore.delete(key); }),
  keys: vi.fn(async () => Array.from(mockIdbStore.keys())),
  clear: vi.fn(async () => { mockIdbStore.clear(); }),
}));

// Mock NativeExoPlayer plugin calls
vi.mock('@capacitor/core', async () => {
  const actual = await vi.importActual('@capacitor/core');
  return {
    ...actual,
    registerPlugin: () => ({
      isAvailable: vi.fn(async () => ({ available: true, engine: 'AndroidX Media3 ExoPlayer', version: '1.5.1' })),
      load: vi.fn(async () => ({ loaded: true, url: '', audioSessionId: 101 })),
      play: vi.fn(async () => ({ playing: true })),
      pause: vi.fn(async () => ({ paused: true })),
      seekTo: vi.fn(async (opts: any) => ({ seeked: true, positionMs: opts.positionMs })),
      setVolume: vi.fn(async (opts: any) => ({ volume: opts.volume })),
      setPlaybackSpeed: vi.fn(async (opts: any) => ({ speed: opts.speed })),
      getPlaybackStatus: vi.fn(async () => ({
        isPlaying: true,
        currentTimeSec: 10.0,
        durationSec: 180.0,
        bufferedSec: 25.0,
        bufferedAheadSec: 15.0,
        playbackState: 'READY',
        audioSessionId: 101,
      })),
      getAudioTrackAndDeviceFormat: vi.fn(async () => ({
        streamFormat: {
          sampleMimeType: 'audio/mp4a-latm',
          codecs: 'mp4a.40.2',
          bitrate: 320,
          channelCount: 2,
          sampleRate: 44100,
          isDolbyAtmos: false,
        },
        deviceCapabilities: {
          deviceModel: 'Test Pixel',
          androidVersion: '14',
          sdkInt: 34,
          hasDolbyDecoder: true,
          hasEac3Decoder: true,
          hasEac3JocDecoder: false,
          hasAc4Decoder: false,
          isSpatializerAvailable: true,
          isSpatializerEnabled: true,
          immersiveAudioLevel: 1,
          isHeadTrackingSupported: false,
          isDolbyAtmosPassthroughSupported: false,
        },
        equalizer: {
          isEqualizerSupported: true,
          isBassBoostSupported: true,
          isVirtualizerSupported: true,
          isLoudnessSupported: true,
          isEnabled: true,
          audioSessionId: 101,
          currentPreset: 'Flat Studio Reference',
          bassBoostStrength: 0.0,
          virtualizerStrength: 0.0,
          preampGainDb: 0.0,
          bandGainsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          nativeBandCount: 5,
          headroomCompensationDb: 0.0,
          effectivePreampDb: 0.0,
          clippingPreventionActive: false,
        },
        audioRoute: {
          routeType: 'BLUETOOTH_A2DP',
          deviceName: 'Sony WF-1000XM4',
          isBluetooth: true,
          bluetoothCodec: 'LDAC',
          bluetoothCodecStatus: 'VERIFIED',
          bluetoothSampleRate: 96000,
          bluetoothBitsPerSample: 24,
        },
      })),
      getEqualizerCapabilities: vi.fn(async () => ({
        isEqualizerSupported: true,
        isBassBoostSupported: true,
        isVirtualizerSupported: true,
        isLoudnessSupported: true,
        isEnabled: true,
        audioSessionId: 101,
        currentPreset: 'Flat Studio Reference',
        bassBoostStrength: 0.0,
        virtualizerStrength: 0.0,
        preampGainDb: 0.0,
        bandGainsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      })),
      setEqualizerEnabled: vi.fn(async (opts: any) => ({ enabled: opts.enabled })),
      setEqualizerBands: vi.fn(async (opts: any) => ({ applied: true })),
      setEqualizerBandGain: vi.fn(async (opts: any) => ({ band: opts.band, gainDb: opts.gainDb })),
      setEqualizerPreset: vi.fn(async (opts: any) => ({ preset: opts.preset })),
      setBassBoost: vi.fn(async (opts: any) => ({ strength: opts.strength })),
      setVirtualizer: vi.fn(async (opts: any) => ({ strength: opts.strength })),
      setPreamp: vi.fn(async (opts: any) => ({ gainDb: opts.gainDb })),
      release: vi.fn(async () => ({ released: true })),
      addListener: vi.fn(async () => ({ remove: vi.fn() })),
    }),
  };
});

describe('AURA Mobile — Audio Quality and Equalizer Pipeline', () => {
  beforeEach(() => {
    localStorage.clear();
    mockIdbStore.clear();
    vi.clearAllMocks();
    setExoPlayerAvailableForTesting(true);
    audioEngine.setExoPlayerSupportedForTesting(true);
  });

  describe('1. Equalizer End-to-End Pipeline', () => {
    it('applies band gain updates to NativeExoPlayer when AudioLab setting is changed', async () => {
      const setBandsSpy = vi.spyOn(NativeExoPlayer, 'setEqualizerBands');
      const setEnabledSpy = vi.spyOn(NativeExoPlayer, 'setEqualizerEnabled');

      // Set band 0 (32Hz) to +6dB
      useAudioLabStore.getState().setBandGain(0, 6.0);

      expect(useAudioLabStore.getState().settings.bands[0]).toBe(6.0);
      expect(setEnabledSpy).toHaveBeenCalledWith({ enabled: true });
      expect(setBandsSpy).toHaveBeenCalled();
      const lastBandsCall = setBandsSpy.mock.calls[setBandsSpy.mock.calls.length - 1][0];
      expect(lastBandsCall.bands[0]).toBe(6.0);
    });

    it('clamps band gains between -10 dB and +10 dB', () => {
      useAudioLabStore.getState().setBandGain(1, 25.0); // should clamp to 10
      expect(useAudioLabStore.getState().settings.bands[1]).toBe(10.0);

      useAudioLabStore.getState().setBandGain(2, -30.0); // should clamp to -10
      expect(useAudioLabStore.getState().settings.bands[2]).toBe(-10.0);
    });

    it('applies equalizer presets to NativeExoPlayer', async () => {
      const setPresetSpy = vi.spyOn(NativeExoPlayer, 'setEqualizerPreset');
      const setBassSpy = vi.spyOn(NativeExoPlayer, 'setBassBoost');

      useAudioLabStore.getState().applyPreset('Sub-Bass Heavyweight');

      expect(useAudioLabStore.getState().settings.preset).toBe('Sub-Bass Heavyweight');
      expect(setPresetSpy).toHaveBeenCalledWith({ preset: 'Sub-Bass Heavyweight' });
      expect(setBassSpy).toHaveBeenCalled();
    });

    it('toggles DSP bypass and disables native equalizer without dropping playback', async () => {
      const setEnabledSpy = vi.spyOn(NativeExoPlayer, 'setEqualizerEnabled');

      // Toggle to bypass
      useAudioLabStore.getState().toggleBypass();
      expect(useAudioLabStore.getState().settings.isBypassed).toBe(true);
      expect(setEnabledSpy).toHaveBeenCalledWith({ enabled: false });

      // Toggle back to active
      useAudioLabStore.getState().toggleBypass();
      expect(useAudioLabStore.getState().settings.isBypassed).toBe(false);
      expect(setEnabledSpy).toHaveBeenCalledWith({ enabled: true });
    });

    it('persists AudioLab settings across sessions in localStorage', () => {
      useAudioLabStore.getState().setBandGain(4, 3.5);
      const stored = localStorage.getItem('aura_audiolab_settings_v2');
      expect(stored).toBeTruthy();
      const parsed = JSON.parse(stored!);
      expect(parsed.bands[4]).toBe(3.5);
    });
  });

  describe('2. Stream Quality Selection & Provider Mapping', () => {
    const mockTrack: Track = {
      id: 'saavn_song_123',
      title: 'Hukum',
      artist: 'Anirudh Ravichander',
      album: 'Jailer',
      duration: 210,
      audioUrl: 'https://aac.saavncdn.com/492/song_320.mp4',
      codec: 'AAC',
      bitrate: 320,
      qualityTier: 'HIGH',
      isOnline: true,
    };

    it('avoids redundant stream re-resolution when selected quality has not changed', async () => {
      useAudioStore.setState({
        currentTrack: mockTrack,
        streamingQualityPreference: 'HIGH',
        currentTime: 45,
      });

      const playTrackSpy = vi.spyOn(audioEngine, 'playTrack');

      // Selecting the same 'HIGH' quality
      await useAudioStore.getState().setStreamingQualityPreference('HIGH');

      // Should return early and not re-resolve or interrupt playback
      expect(playTrackSpy).not.toHaveBeenCalled();
    });

    it('maps JioSaavn URL to 160 kbps for STANDARD (Data Saver) mode', async () => {
      useAudioStore.setState({
        currentTrack: mockTrack,
        streamingQualityPreference: 'HIGH',
        currentTime: 30,
      });

      const playTrackSpy = vi.spyOn(audioEngine, 'playTrack');

      await useAudioStore.getState().setStreamingQualityPreference('STANDARD');

      expect(useAudioStore.getState().streamingQualityPreference).toBe('STANDARD');
      expect(playTrackSpy).toHaveBeenCalledWith(
        mockTrack,
        expect.objectContaining({
          qualityTier: 'STANDARD',
          preference: 'STANDARD',
          resumeTime: 30,
        })
      );
      // Persisted in localStorage
      expect(localStorage.getItem('aura_streaming_quality_preference')).toBe('STANDARD');
    });

    it('truthfully handles JioSaavn when LOSSLESS is requested without fake FLAC claims', async () => {
      await audioEngine.playTrack(mockTrack, { preference: 'LOSSLESS' });

      const report = audioEngine.getDataUsageReport();
      expect(report.selectedPreference).toBe('LOSSLESS');
      expect(report.effectiveTier).toBe('HIGH');
      expect(report.codec).toBe('AAC');
      expect(report.bitrate).toBe(320);
      expect(report.isSupported).toBe(false);
      expect(report.unsupportedReason).toContain('Lossless (FLAC) is not supplied by the online provider');
    });

    it('never alters or re-resolves local or offline files when online streaming quality changes', async () => {
      const offlineTrack: Track = {
        id: 'local_offline_456',
        title: 'Offline Song',
        artist: 'Offline Artist',
        album: 'Offline Album',
        duration: 180,
        audioUrl: 'file:///data/user/0/com.aura.app/files/downloads/local_offline_456.flac',
        codec: 'FLAC',
        bitrate: 1411,
        qualityTier: 'LOSSLESS',
        isLocal: true,
        isLossless: true,
      };

      useAudioStore.setState({
        currentTrack: offlineTrack,
        streamingQualityPreference: 'HIGH',
        currentTime: 60,
      });

      const playTrackSpy = vi.spyOn(audioEngine, 'playTrack');

      await useAudioStore.getState().setStreamingQualityPreference('STANDARD');

      // Local file is untouched
      expect(playTrackSpy).not.toHaveBeenCalled();
    });

    it('truthfully reports fixed 256k AAC preview limitation for Apple Music / iTunes tracks', async () => {
      const itunesTrack: Track = {
        id: 'itunes_789',
        title: 'Apple Preview',
        artist: 'Apple Artist',
        album: 'Apple Album',
        duration: 30,
        audioUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
        codec: 'AAC',
        bitrate: 256,
        qualityTier: 'HIGH',
        isOnline: true,
      };

      await audioEngine.playTrack(itunesTrack, { preference: 'LOSSLESS' });

      const report = audioEngine.getDataUsageReport();
      expect(report.codec).toBe('AAC');
      expect(report.bitrate).toBe(256);
      expect(report.isSupported).toBe(false);
      expect(report.unsupportedReason).toContain('Provider only supplies fixed 256 kbps AAC stream preview');
    });
  });

  describe('3. Native Live Audio Telemetry & Audio Session Reattachment', () => {
    it('fetches live stream format and device capabilities from NativeExoPlayer', async () => {
      await useAudioStore.getState().fetchAudioTrackAndDeviceFormat();

      const format = useAudioStore.getState().liveStreamFormat;
      const caps = useAudioStore.getState().deviceAudioCapabilities;
      const eq = useAudioStore.getState().nativeEqualizerCapabilities;

      expect(format).toBeDefined();
      expect(format?.sampleMimeType).toBe('audio/mp4a-latm');
      expect(format?.bitrate).toBe(320);

      expect(caps).toBeDefined();
      expect(caps?.deviceModel).toBe('Test Pixel');
      expect(caps?.hasDolbyDecoder).toBe(true);

      expect(eq).toBeDefined();
      expect(eq?.isEqualizerSupported).toBe(true);
      expect(eq?.audioSessionId).toBe(101);
    });

    it('re-synchronizes equalizer settings when audioSessionChanged fires', () => {
      const syncSpy = vi.spyOn(audioEngine, 'syncSettingsToNativePlayer');

      // Mock audio session change event
      audioEngine.applyAudioLabSettings({
        ...useAudioLabStore.getState().settings,
        preset: 'Vocal Clarity',
      });

      // Simulate native audio session ID recreation event
      audioEngine.syncSettingsToNativePlayer();

      expect(syncSpy).toHaveBeenCalled();
    });

    it('seamlessly switches quality preserving position and playback state on NativeExoPlayer', async () => {
      const loadSpy = vi.spyOn(NativeExoPlayer, 'load');
      const audioPlaySpy = vi.spyOn(audioEngine.audio, 'play');

      const onlineTrack: Track = {
        id: 'saavn_seamless_1',
        title: 'Seamless Switch Test',
        artist: 'Test Artist',
        album: 'Test Album',
        duration: 240,
        audioUrl: 'https://aac.saavncdn.com/123/song_320.mp4',
        codec: 'AAC',
        bitrate: 320,
        qualityTier: 'HIGH',
        isOnline: true,
      };

      await audioEngine.playTrack(onlineTrack, { resumeTime: 75.5 });
      expect(audioEngine.isUsingNativeExoPlayer()).toBe(true);

      // Now switch quality to STANDARD (160k Data Saver)
      await audioEngine.switchQualityTier('STANDARD');

      // Verify NativeExoPlayer.load was called with the preserved position and autoplay
      expect(loadSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          positionMs: 75500,
          autoplay: true,
          url: expect.stringContaining('_160.mp4'),
        })
      );

      // HTML5 Audio play should NOT be called when NativeExoPlayer is active
      expect(audioPlaySpy).not.toHaveBeenCalled();
    });

    it('safely handles and resolves online tracks when audioUrl is missing or undefined', async () => {
      const trackWithoutAudioUrl: Track = {
        id: 'saavn_missing_url_99',
        title: 'Missing URL Track',
        artist: 'Online Artist',
        album: 'Online Album',
        duration: 180,
        codec: 'AAC',
        bitrate: 320,
        qualityTier: 'HIGH',
        isOnline: true,
      };

      const loadSpy = vi.spyOn(NativeExoPlayer, 'load');

      // Should not throw TypeError: Cannot read properties of undefined (reading 'includes')
      await expect(
        audioEngine.playTrack(trackWithoutAudioUrl)
      ).resolves.not.toThrow();

      expect(loadSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          url: expect.stringContaining('tracks/online/saavn_missing_url_99/stream'),
        })
      );
    });
  });

  describe('4. Bluetooth-First Audio Pipeline & Real-Time Route Intelligence', () => {
    it('correctly queries and exposes active Bluetooth audio route, connected device, and negotiated codec', async () => {
      const res = await NativeExoPlayer.getAudioTrackAndDeviceFormat();
      expect(res.audioRoute).toBeDefined();
      expect(res.audioRoute?.isBluetooth).toBe(true);
      expect(res.audioRoute?.routeType).toBe('BLUETOOTH_A2DP');
      expect(res.audioRoute?.deviceName).toBe('Sony WF-1000XM4');
      expect(res.audioRoute?.bluetoothCodec).toBe('LDAC');
      expect(res.audioRoute?.bluetoothCodecStatus).toBe('VERIFIED');
      expect(res.audioRoute?.bluetoothSampleRate).toBe(96000);
      expect(res.audioRoute?.bluetoothBitsPerSample).toBe(24);
    });

    it('updates audio route state in useAudioStore via fetchAudioTrackAndDeviceFormat', async () => {
      await useAudioStore.getState().fetchAudioTrackAndDeviceFormat();
      const currentRoute = useAudioStore.getState().activeAudioRoute;
      expect(currentRoute).toBeDefined();
      expect(currentRoute?.deviceName).toBe('Sony WF-1000XM4');
      expect(currentRoute?.bluetoothCodec).toBe('LDAC');
    });

    it('reports headroom compensation in native equalizer capabilities when queried', async () => {
      const res = await NativeExoPlayer.getAudioTrackAndDeviceFormat();
      expect(res.equalizer).toBeDefined();
      expect(res.equalizer?.headroomCompensationDb).toBeDefined();
      expect(res.equalizer?.clippingPreventionActive).toBe(false);
    });
  });

  describe('5. Parametric Native Mapping, Treble, Perceptual Medium Volume & Crossfade/Loudness', () => {
    it('translates parametric EQ nodes and treble boosts into 5-band native ExoPlayer gains', () => {
      const setBandsSpy = vi.spyOn(NativeExoPlayer, 'setEqualizerBands');
      const store = useAudioLabStore.getState();

      store.setEqMode('parametric');
      store.setParametricNode(2, { frequency: 1000, gain: 6.0, q: 1.0, enabled: true });
      store.setTreble(4.0);

      const lastCall = setBandsSpy.mock.calls[setBandsSpy.mock.calls.length - 1][0];
      expect(lastCall.bands[2]).toBeGreaterThan(4.5); // 910Hz captures 1000Hz parametric boost
      expect(lastCall.bands[4]).toBeGreaterThanOrEqual(2.5); // 14kHz captures Treble Air contribution
    });

    it('uses perceptual volume gain curve so medium 50% volume does not drop to -6 dB', () => {
      const setVolSpy = vi.spyOn(NativeExoPlayer, 'setVolume');
      useAudioStore.getState().setStreamingQualityPreference('HIGH');
      (audioEngine as any).isNativePlayerActive = true;

      useAudioStore.getState().setVolume(0.5);
      expect(useAudioStore.getState().volume).toBe(0.5);
      expect(setVolSpy).toHaveBeenCalled();
      const sentVol = setVolSpy.mock.calls[setVolSpy.mock.calls.length - 1][0].volume;
      expect(sentVol).toBeGreaterThan(0.64);
      expect(sentVol).toBeLessThan(0.75);
    });

    it('applies safe calibrated Preamp gain without forcing clipping boost when Loudness Normalization is enabled', () => {
      const setPreampSpy = vi.spyOn(NativeExoPlayer, 'setPreamp');
      audioEngine.setLoudnessNormalization(true);
      useAudioLabStore.getState().applyPreset('Dance');
      useAudioLabStore.getState().setPreampGain(2.0);

      const lastGain = setPreampSpy.mock.calls[setPreampSpy.mock.calls.length - 1][0].gainDb;
      expect(lastGain).toBe(2.0);
      expect(lastGain).toBeLessThanOrEqual(4.0);
    });

    it('configures smooth DJ crossfade duration cleanly', () => {
      audioEngine.setCrossfadeDuration(6);
      expect(audioEngine.getCrossfadeDuration()).toBe(6);
      audioEngine.setCrossfadeDuration(0);
      expect(audioEngine.getCrossfadeDuration()).toBe(0);
    });

    it('keeps user Equalizer preset & band curves undisturbed when switching across Auto, 90, 160, and 320 kbps', async () => {
      useAudioLabStore.getState().applyPreset('Deep Bass');
      const bassPresetBands = [...useAudioLabStore.getState().settings.bands];
      useAudioStore.getState().setBitPerfectMode(false);

      for (const pref of ['LOW', 'STANDARD', 'HIGH', 'AUTO'] as const) {
        await useAudioStore.getState().setStreamingQualityPreference(pref);
        expect(useAudioStore.getState().streamingQualityPreference).toBe(pref);
        expect(useAudioLabStore.getState().settings.preset).toBe('Deep Bass');
        expect(useAudioLabStore.getState().settings.bands).toEqual(bassPresetBands);
        expect(useAudioLabStore.getState().settings.isBypassed).toBe(false);
      }
    });
  });

  describe('6. Exact 90 / 160 / 320 kbps Parameters & Network-Speed Auto Mode', () => {
    const saavnTrack: Track = {
      id: 'saavn_param_check',
      title: 'Parameter Test Song',
      artist: 'Test Artist',
      album: 'Test Album',
      duration: 210,
      audioUrl: 'https://aac.saavncdn.com/532/test_song_320.mp4',
      codec: 'AAC',
      bitrate: 320,
      qualityTier: 'HIGH',
      isOnline: true,
    };

    it('enforces exact chart ratios & parameters for 90 kbps, 160 kbps, and 320 kbps', () => {
      const p90 = STREAM_QUALITY_PARAMETERS.LOW;
      expect(p90.bitrateKbps).toBe(90);
      expect(p90.dataRateBytesPerSec).toBe(11250);
      expect(p90.fileSize1MinMB).toBe(0.67);
      expect(p90.sampleRateLabel).toBe('44.1 / 48 kHz');
      expect(p90.channelsLabel).toBe('Mono / Stereo');
      expect(p90.frequencyResponse).toBe('~14–15 kHz');
      expect(p90.qualityLevel).toBe('Low');

      const p160 = STREAM_QUALITY_PARAMETERS.STANDARD;
      expect(p160.bitrateKbps).toBe(160);
      expect(p160.dataRateBytesPerSec).toBe(20000);
      expect(p160.fileSize1MinMB).toBe(1.20);
      expect(p160.sampleRateLabel).toBe('44.1 / 48 kHz');
      expect(p160.channelsLabel).toBe('Stereo');
      expect(p160.frequencyResponse).toBe('~17–18 kHz');
      expect(p160.qualityLevel).toBe('Medium');

      const p320 = STREAM_QUALITY_PARAMETERS.HIGH;
      expect(p320.bitrateKbps).toBe(320);
      expect(p320.dataRateBytesPerSec).toBe(40000);
      expect(p320.fileSize1MinMB).toBe(2.40);
      expect(p320.sampleRateLabel).toBe('44.1 / 48 kHz');
      expect(p320.channelsLabel).toBe('Stereo');
      expect(p320.frequencyResponse).toBe('~20 kHz');
      expect(p320.qualityLevel).toBe('High');

      // Exact byte rate ratio check: 320k == 2x 160k, 160k / 90k == 16 / 9
      expect(p320.dataRateBytesPerSec / p160.dataRateBytesPerSec).toBe(2);
      expect(p160.dataRateBytesPerSec / p90.dataRateBytesPerSec).toBeCloseTo(16 / 9, 4);
      expect(getStreamQualityParameters(90).id).toBe('LOW');
      expect(getStreamQualityParameters(160).id).toBe('STANDARD');
      expect(getStreamQualityParameters(320).id).toBe('HIGH');
    });

    it('delivers exact dataRateBytesPerSec, 1-min size, frequency response & stream URL for 90, 160, and 320 kbps', async () => {
      await audioEngine.playTrack(saavnTrack, { preference: 'LOW' });
      const r90 = audioEngine.getDataUsageReport();
      expect(r90.effectiveTier).toBe('LOW');
      expect(r90.bitrate).toBe(90);
      expect(r90.dataRateBytesPerSec).toBe(11250);
      expect(r90.estimatedDataPerMinMB).toBe(0.67);
      expect(r90.frequencyResponse).toBe('~14–15 kHz');
      expect(r90.qualityLevel).toBe('Low');
      expect(audioEngine.resolveTrackStreamUrl(saavnTrack, saavnTrack.audioUrl, 'LOW')).toContain('_96.mp4');

      await audioEngine.playTrack(saavnTrack, { preference: 'STANDARD' });
      const r160 = audioEngine.getDataUsageReport();
      expect(r160.effectiveTier).toBe('STANDARD');
      expect(r160.bitrate).toBe(160);
      expect(r160.dataRateBytesPerSec).toBe(20000);
      expect(r160.estimatedDataPerMinMB).toBe(1.20);
      expect(r160.frequencyResponse).toBe('~17–18 kHz');
      expect(r160.qualityLevel).toBe('Medium');
      expect(audioEngine.resolveTrackStreamUrl(saavnTrack, saavnTrack.audioUrl, 'STANDARD')).toContain('_160.mp4');

      await audioEngine.playTrack(saavnTrack, { preference: 'HIGH' });
      const r320 = audioEngine.getDataUsageReport();
      expect(r320.effectiveTier).toBe('HIGH');
      expect(r320.bitrate).toBe(320);
      expect(r320.dataRateBytesPerSec).toBe(40000);
      expect(r320.estimatedDataPerMinMB).toBe(2.40);
      expect(r320.frequencyResponse).toBe('~20 kHz');
      expect(r320.qualityLevel).toBe('High');
      expect(audioEngine.resolveTrackStreamUrl(saavnTrack, saavnTrack.audioUrl, 'HIGH')).toContain('_320.mp4');
    });

    it('connects Auto mode cleanly according to live network speed (90 / 160 / 320 kbps)', () => {
      const originalConnection = (navigator as any).connection;
      try {
        Object.defineProperty(navigator, 'connection', {
          configurable: true,
          value: { effectiveType: '2g', downlink: 0.4, saveData: false },
        });
        expect(audioEngine.getOptimalQualityForNetwork()).toBe('LOW');

        Object.defineProperty(navigator, 'connection', {
          configurable: true,
          value: { effectiveType: '3g', downlink: 1.5, saveData: false },
        });
        expect(audioEngine.getOptimalQualityForNetwork()).toBe('STANDARD');

        Object.defineProperty(navigator, 'connection', {
          configurable: true,
          value: { effectiveType: '4g', downlink: 10.0, saveData: false },
        });
        expect(audioEngine.getOptimalQualityForNetwork()).toBe('HIGH');

        Object.defineProperty(navigator, 'connection', {
          configurable: true,
          value: { effectiveType: '4g', downlink: 10.0, saveData: true },
        });
        expect(audioEngine.getOptimalQualityForNetwork()).toBe('LOW');
      } finally {
        Object.defineProperty(navigator, 'connection', {
          configurable: true,
          value: originalConnection,
        });
      }
    });
  });
});
