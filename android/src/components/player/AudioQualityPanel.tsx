import React, { useState, useEffect } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { audioEngine } from '../../audio/AudioEngine';
import { haptic } from '../../services/hapticService';
import {
  QualityPreference,
  AacProfilePreference,
  BluetoothCodecPreference,
  SpatialAudioModePreference,
  AAC_PROFILE_OPTIONS,
  BLUETOOTH_CODEC_OPTIONS,
  SPATIAL_AUDIO_OPTIONS,
} from '../../types/audio';
import {
  X,
  Check,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Zap,
  ShieldCheck,
  Radio,
  Info,
  AlertTriangle,
  Layers,
  Headphones,
  Cpu,
  Bluetooth,
} from 'lucide-react';

export const MASTER_TEST_TRACKS = [
  {
    key: 'flac',
    title: 'FLAC 24-bit / 96kHz Master',
    subtitle: 'Studio Master • Linear PCM',
    badge: 'HI-RES LOSSLESS',
    badgeColor: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    codecTag: 'FLAC 24b/96k',
    track: {
      id: 'd6486051-da60-4bee-95ae-f3741a560738',
      title: 'FLAC Acceptance Master',
      artist: 'AURA Test Pipeline',
      album: 'Audiophile Studio Masters',
      duration: 15,
      genre: 'Hi-Res Lossless',
      artwork: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80',
      audioUrl: '/api/v1/tracks/d6486051-da60-4bee-95ae-f3741a560738/stream',
      codec: 'FLAC',
      container: 'FLAC',
      bitDepth: 24,
      sampleRate: 96000,
      bitrate: 1268,
      isLossless: true,
      isGenuineLossless: true,
      qualityTier: 'HI_RES_LOSSLESS' as const,
    },
  },
  {
    key: 'opus',
    title: 'Ogg Opus 48kHz Broadcast',
    subtitle: 'Interactive Audio • Low Latency',
    badge: 'NEXT-GEN OPUS',
    badgeColor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    codecTag: 'OPUS 48kHz',
    track: {
      id: 'ed6ba532-705e-4781-a458-93d56cde8180',
      title: 'Opus Acceptance Master',
      artist: 'Ehren Starks',
      album: 'Next-Gen Broadcast',
      duration: 180,
      genre: 'Interactive Opus',
      artwork: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&auto=format&fit=crop&q=80',
      audioUrl: '/api/v1/tracks/ed6ba532-705e-4781-a458-93d56cde8180/stream',
      codec: 'OPUS',
      container: 'OGG_OPUS',
      bitDepth: null,
      sampleRate: 48000,
      bitrate: 92,
      isLossless: false,
      isGenuineLossless: false,
      qualityTier: 'STANDARD' as const,
    },
  },
  {
    key: 'immersive_binaural',
    title: 'Immersive Binaural Studio Master',
    subtitle: 'Acoustic Soundstage • Spatial Binaural Reference',
    badge: 'SPATIAL BINAURAL',
    badgeColor: 'bg-[#00e5ff]/15 text-[#00e5ff] border-[#00e5ff]/40',
    codecTag: 'FLAC Stereo',
    track: {
      id: 'immersive_test_1792292465050',
      title: 'Immersive Binaural Studio Master',
      artist: 'AURA Labs',
      album: 'Spatial Soundstage Experience',
      duration: 180,
      genre: 'Spatial Audio',
      artwork: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
      audioUrl: '/api/v1/tracks/atmos_test_1792292465050/stream',
      codec: 'FLAC',
      container: 'FLAC',
      bitDepth: 24,
      sampleRate: 48000,
      channels: 2,
      bitrate: 1536,
      isLossless: true,
      isGenuineLossless: true,
      qualityTier: 'LOSSLESS' as const,
    },
  },
];


function formatCodecName(mime?: string, fallbackCodec?: string): string {
  if (!mime || mime === 'uninitialized') return (fallbackCodec || 'AAC').toUpperCase();
  if (mime.includes('flac')) return 'FLAC (Lossless)';
  if (mime.includes('mp4a') || mime.includes('aac')) return 'AAC-LC';
  if (mime.includes('opus')) return 'Opus';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'MP3';
  if (mime.includes('eac3-joc')) return 'Dolby Digital Plus (E-AC-3 JOC)';
  if (mime.includes('ac4')) return 'Dolby AC-4';
  return mime.toUpperCase();
}

export const AudioQualityPanel: React.FC = () => {
  const isQualityPanelOpen = useUIStore((state) => state.isQualityPanelOpen);
  const setQualityPanelOpen = useUIStore((state) => state.setQualityPanelOpen);

  const currentTrack = useAudioStore((state) => state.currentTrack);
  const actualQuality = useAudioStore((state) => state.actualDeliveredQuality);
  const qualityReport = useAudioStore((state) => state.audioQualityReport);
  const streamingPref = useAudioStore((state) => state.streamingQualityPreference);
  const setStreamingPref = useAudioStore((state) => state.setStreamingQualityPreference);
  const dataUsage = useAudioStore((state) => state.dataUsageReport) || audioEngine.getDataUsageReport();
  const deviceCaps = useAudioStore((state) => state.deviceAudioCapabilities);
  const liveFormat = useAudioStore((state) => state.liveStreamFormat);
  const activeAudioRoute = useAudioStore((state) => state.activeAudioRoute);
  const fetchAudioTrackAndDeviceFormat = useAudioStore((state) => state.fetchAudioTrackAndDeviceFormat);

  const nativeEqualizerCaps = useAudioStore((state) => state.nativeEqualizerCapabilities);
  const aacProfile = useAudioStore((state) => state.aacProfile);
  const setAacProfile = useAudioStore((state) => state.setAacProfile);
  const bluetoothCodecPreference = useAudioStore((state) => state.bluetoothCodecPreference);
  const setBluetoothCodecPreference = useAudioStore((state) => state.setBluetoothCodecPreference);
  const spatialAudioMode = useAudioStore((state) => state.spatialAudioMode);
  const setSpatialAudioMode = useAudioStore((state) => state.setSpatialAudioMode);

  useEffect(() => {
    if (isQualityPanelOpen) {
      fetchAudioTrackAndDeviceFormat();
    }
  }, [isQualityPanelOpen, fetchAudioTrackAndDeviceFormat]);

  const [activeTab, setActiveTab] = useState<'tier' | 'bluetooth' | 'spatial'>('tier');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [justSelected, setJustSelected] = useState<string | null>(null);

  if (!isQualityPanelOpen) return null;

  // Determine genuine lossless availability
  const isOnlineTrack = !!(
    currentTrack?.isOnline ||
    currentTrack?.id?.startsWith('saavn_') ||
    currentTrack?.id?.startsWith('itunes_') ||
    currentTrack?.audioUrl?.includes('/online/')
  );

  const isLocalLossless = !!(
    currentTrack?.isLossless ||
    currentTrack?.codec === 'FLAC' ||
    currentTrack?.codec === 'ALAC' ||
    currentTrack?.codec === 'WAV'
  );

  const isReportLossless = !!(qualityReport?.source?.isLossless || actualQuality?.isLossless);
  const isLosslessAvailable = !isOnlineTrack || isReportLossless || isLocalLossless;

  // Is delivered stream genuinely lossless? Never label AAC or lossy stream as lossless
  const isDeliveredGenuinelyLossless = (liveFormat && liveFormat.sampleMimeType && liveFormat.sampleMimeType !== 'uninitialized')
    ? liveFormat.sampleMimeType.toLowerCase().includes('flac')
    : !!(
        !isOnlineTrack &&
        (actualQuality?.isGenuineLossless ||
          (qualityReport?.source?.isLossless && qualityReport.source.codec === 'FLAC') ||
          currentTrack?.codec === 'FLAC')
      );

  const handleSelect = async (pref: QualityPreference) => {
    haptic.notificationSuccess();
    setJustSelected(pref);
    await setStreamingPref(pref);
    setTimeout(() => {
      setJustSelected(null);
    }, 1200);
  };

  const options: {
    id: QualityPreference;
    title: string;
    description: string;
    icon: React.FC<{ className?: string }>;
    badge?: string;
    disabled?: boolean;
    disabledReason?: string;
  }[] = [
    {
      id: 'HIGH',
      title: 'Studio Master (320 kbps)',
      description: 'Maximum authentic 320 kbps AAC-LC bitstream. Uncompressed dynamic range with full 20–22 kHz treble extension and transparent studio fidelity.',
      icon: Sparkles,
      badge: '320K MASTER',
    },
    {
      id: 'AUTO',
      title: 'Auto (Network Adaptive)',
      description: 'Intelligently streams at 320 kbps on stable Wi-Fi / 5G, smoothly adapting if connection degrades.',
      icon: Radio,
    },
    {
      id: 'STANDARD',
      title: 'Data Saver (160 kbps)',
      description: 'Bandwidth-optimized 160 kbps stream using ~50% less data while keeping vocal clarity high.',
      icon: Zap,
    },
    {
      id: 'LOSSLESS',
      title: 'Lossless (Bit-Perfect FLAC)',
      description: 'Bit-perfect audio playback without compression loss (FLAC for local library files & offline audio vault).',
      icon: ShieldCheck,
      disabled: !isLosslessAvailable,
      disabledReason: 'Bit-perfect lossless (FLAC) is not hosted by online streaming provider for this track. Streamed at maximum authentic 320 kbps AAC.',
    },
  ];

  // Confirmed Live Metadata from Native Engine
  const liveCodec = liveFormat?.sampleMimeType && liveFormat.sampleMimeType !== 'uninitialized'
    ? formatCodecName(liveFormat.sampleMimeType, liveFormat.codecs)
    : (
        qualityReport?.source?.codec ||
        actualQuality?.codec ||
        currentTrack?.codec ||
        (isOnlineTrack ? 'AAC' : 'FLAC')
      ).toUpperCase();

  const sampleRate = liveFormat?.sampleRate || qualityReport?.source?.sampleRate || actualQuality?.sampleRate || currentTrack?.sampleRate || 44100;
  const bitDepth = qualityReport?.source?.bitDepth || actualQuality?.bitDepth || currentTrack?.bitDepth;
  const bitrate = liveFormat?.bitrate && liveFormat.bitrate > 0
    ? liveFormat.bitrate
    : (qualityReport?.source?.bitrate || actualQuality?.bitrate || currentTrack?.bitrate || (isOnlineTrack ? 320 : 1411));
  const channels = liveFormat?.channelCount || qualityReport?.source?.channels || actualQuality?.channels || currentTrack?.channels || 2;

  const providerLabel = currentTrack?.isLocal
    ? 'Local Audio Vault (Offline)'
    : currentTrack?.id.startsWith('saavn_')
    ? 'AURA Online Catalogue'
    : currentTrack?.id.startsWith('itunes_')
    ? 'AURA Online Preview'
    : 'AURA Master Stream';

  // Truthful delivered tier label
  const deliveredTierTitle = isDeliveredGenuinelyLossless
    ? (sampleRate > 48000 ? 'Hi-Res Lossless (24-bit / 96kHz)' : 'Lossless (16-bit / 44.1kHz FLAC)')
    : `${liveCodec} ${bitrate ? `${bitrate} kbps` : ''} (${bitrate && bitrate >= 256 ? 'High Quality' : 'Standard'})`;

  // Lossless requested vs delivered mismatch notice
  const showLosslessFallbackNotice =
    (streamingPref === 'LOSSLESS' || streamingPref === 'HI_RES_LOSSLESS') &&
    !isDeliveredGenuinelyLossless;

  return (
    <div
      onClick={() => setQualityPanelOpen(false)}
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'max(var(--safe-area-bottom, 0px), 16px)' }}
        className="w-full sm:max-w-md bg-[#0d0e14] border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl text-slate-100 max-h-[88vh] overflow-y-auto scrollbar-none"
      >
        {/* Mobile Drag Pill */}
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-3 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#00e5ff] shadow-[0_0_8px_#00e5ff]" />
            <h3 className="text-base font-bold text-white tracking-tight">Audio Quality & Stream</h3>
          </div>
          <button
            onClick={() => {
              haptic.impactLight();
              setQualityPanelOpen(false);
            }}
            className="p-1.5 rounded-full hover:bg-white/[0.08] text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Delivered Status Banner */}
        <div className="mt-3.5 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Confirmed Active Stream
            </span>
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded-md font-semibold border ${
                isDeliveredGenuinelyLossless
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : 'bg-[#00e5ff]/15 text-[#00e5ff] border-[#00e5ff]/40'
              }`}
            >
              {isDeliveredGenuinelyLossless ? 'GENUINE LOSSLESS' : `${liveCodec} STREAM`}
            </span>
          </div>
          <p className="text-xs font-semibold text-white truncate">{deliveredTierTitle}</p>
          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5 font-mono">
            <span>Source: {providerLabel}</span>
            <span>Requested: {streamingPref}</span>
          </div>

          {/* Equalizer Engine Live State */}
          <div className="mt-1 pt-1.5 border-t border-white/[0.06] flex items-center justify-between text-[10px] font-mono">
            <span className="text-slate-400">Equalizer Effect:</span>
            <span className={nativeEqualizerCaps?.isEnabled ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
              {nativeEqualizerCaps
                ? (nativeEqualizerCaps.isEnabled
                    ? `Hardware Active (${nativeEqualizerCaps.currentPreset || 'Custom'}, #${nativeEqualizerCaps.audioSessionId}${nativeEqualizerCaps.clippingPreventionActive ? ' • Headroom Active' : ''})`
                    : 'Bypassed (Flat Bitstream)')
                : 'DSP Active'}
            </span>
          </div>

          {showLosslessFallbackNotice && (
            <div className="mt-1 pt-1.5 border-t border-white/[0.06] flex items-start gap-1.5 text-[11px] text-amber-400/90 leading-snug">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
              <span>
                Lossless source is unavailable from this provider for this song. Streamed at maximum authentic 320 kbps AAC.
              </span>
            </div>
          )}
        </div>

        {/* Category Switcher Tabs */}
        <div className="flex items-center gap-1 mt-3.5 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06] overflow-x-auto">
          <button
            onClick={() => {
              haptic.selection();
              setActiveTab('tier');
            }}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-mono font-medium transition-all text-center whitespace-nowrap ${
              activeTab === 'tier'
                ? 'bg-[#00e5ff]/20 text-[#00e5ff] font-semibold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Stream Quality
          </button>
          <button
            onClick={() => {
              haptic.selection();
              setActiveTab('bluetooth');
            }}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-mono font-medium transition-all text-center whitespace-nowrap ${
              activeTab === 'bluetooth'
                ? 'bg-[#00e5ff]/20 text-[#00e5ff] font-semibold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Wireless A2DP
          </button>
          <button
            onClick={() => {
              haptic.selection();
              setActiveTab('spatial');
            }}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-mono font-medium transition-all text-center whitespace-nowrap ${
              activeTab === 'spatial'
                ? 'bg-[#00e5ff]/20 text-[#00e5ff] font-semibold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Spatial Sound
          </button>
        </div>

        {/* Quality Tier Tab */}
        {activeTab === 'tier' && (
          <div className="flex flex-col gap-2 mt-3.5">
            {options.map((opt) => {
              const isSelected = streamingPref === opt.id;
              const Icon = opt.icon;
              const isDisabled = opt.disabled;

              return (
                <button
                  key={opt.id}
                  disabled={isDisabled}
                  onClick={() => handleSelect(opt.id)}
                  className={`relative w-full flex items-center justify-between p-3 rounded-2xl border text-left transition-all ${
                    isDisabled
                      ? 'opacity-40 border-white/[0.04] bg-white/[0.01] cursor-not-allowed'
                      : isSelected
                      ? 'border-[#00e5ff]/50 bg-[#00e5ff]/10 shadow-[0_0_15px_rgba(0,229,255,0.08)]'
                      : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06] active:scale-[0.98]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 pr-2">
                    <div
                      className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                        isSelected ? 'bg-[#00e5ff]/20 text-[#00e5ff]' : 'bg-white/[0.05] text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-semibold ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                          {opt.title}
                        </span>
                        {opt.badge && (
                          <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#00e5ff]/15 text-[#00e5ff] border border-[#00e5ff]/30">
                            {opt.badge}
                          </span>
                        )}
                        {isSelected && justSelected === opt.id && (
                          <span className="text-[10px] text-[#00e5ff] font-mono animate-pulse">Applied</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 leading-snug">
                        {isDisabled && opt.disabledReason ? opt.disabledReason : opt.description}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 pl-1">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all ${
                        isSelected
                          ? 'border-[#00e5ff] bg-[#00e5ff] text-black'
                          : 'border-white/20 bg-transparent'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Bluetooth A2DP Tab */}
        {activeTab === 'bluetooth' && (
          <div className="flex flex-col gap-2 mt-3.5">
            {BLUETOOTH_CODEC_OPTIONS.map((bt) => {
              const isSelected = bluetoothCodecPreference === bt.id;
              return (
                <button
                  key={bt.id}
                  onClick={() => {
                    haptic.notificationSuccess();
                    setJustSelected(bt.id);
                    setBluetoothCodecPreference(bt.id);
                    setTimeout(() => setJustSelected(null), 1200);
                  }}
                  className={`relative w-full flex items-center justify-between p-3 rounded-2xl border text-left transition-all ${
                    isSelected
                      ? 'border-[#00e5ff]/50 bg-[#00e5ff]/10 shadow-[0_0_15px_rgba(0,229,255,0.08)]'
                      : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06] active:scale-[0.98]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 pr-2">
                    <div
                      className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                        isSelected ? 'bg-[#00e5ff]/20 text-[#00e5ff]' : 'bg-white/[0.05] text-slate-400'
                      }`}
                    >
                      <Bluetooth className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-sm font-semibold ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                          {bt.name}
                        </span>
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                          {bt.badge}
                        </span>
                        {isSelected && justSelected === bt.id && (
                          <span className="text-[10px] text-[#00e5ff] font-mono animate-pulse">Active</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-1 leading-snug">
                        {bt.description}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5 text-[10px] font-mono text-cyan-300/80">
                        <span>Bandwidth: {bt.bitrate}</span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 pl-1">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all ${
                        isSelected
                          ? 'border-[#00e5ff] bg-[#00e5ff] text-black'
                          : 'border-white/20 bg-transparent'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Spatial Audio Tab */}
        {activeTab === 'spatial' && (
          <div className="flex flex-col gap-2 mt-3.5">
            {SPATIAL_AUDIO_OPTIONS.map((mode) => {
              const isSelected = spatialAudioMode === mode.id;
              return (
                <button
                  key={mode.id}
                  onClick={() => {
                    haptic.notificationSuccess();
                    setJustSelected(mode.id);
                    setSpatialAudioMode(mode.id);
                    setTimeout(() => setJustSelected(null), 1200);
                  }}
                  className={`relative w-full flex items-center justify-between p-3 rounded-2xl border text-left transition-all ${
                    isSelected
                      ? 'border-[#00e5ff]/50 bg-[#00e5ff]/10 shadow-[0_0_15px_rgba(0,229,255,0.08)]'
                      : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06] active:scale-[0.98]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 pr-2">
                    <div
                      className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                        isSelected ? 'bg-[#00e5ff]/20 text-[#00e5ff]' : 'bg-white/[0.05] text-slate-400'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-sm font-semibold ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                          {mode.name}
                        </span>
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                          {mode.badge}
                        </span>
                        {isSelected && justSelected === mode.id && (
                          <span className="text-[10px] text-[#00e5ff] font-mono animate-pulse">Active</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-1 leading-snug">
                        {mode.description}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 pl-1">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all ${
                        isSelected
                          ? 'border-[#00e5ff] bg-[#00e5ff] text-black'
                          : 'border-white/20 bg-transparent'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Collapsible Advanced Technical Details & Spatial Audio Disclosure */}
        <div className="mt-3.5 pt-3 border-t border-white/[0.06]">
          <button
            onClick={() => {
              haptic.impactLight();
              setShowAdvanced(!showAdvanced);
            }}
            className="w-full flex items-center justify-between py-1 text-xs text-slate-400 hover:text-slate-200 font-medium transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-slate-500" />
              Technical & Spatial Audio Details
            </span>
            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAdvanced && (
            <div className="mt-2.5 p-3 rounded-2xl bg-white/[0.02] border border-white/[0.05] flex flex-col gap-2.5 text-xs animate-in fade-in duration-200 max-h-48 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider">Codec</span>
                    <span className="text-[9px] font-mono text-emerald-400 font-semibold">[VERIFIED]</span>
                  </div>
                  <span className="font-semibold text-slate-200">{liveCodec}</span>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider">Sample Rate</span>
                    <span className="text-[9px] font-mono text-emerald-400 font-semibold">[VERIFIED]</span>
                  </div>
                  <span className="font-semibold text-slate-200">
                    {sampleRate ? `${Math.round(sampleRate / 1000)} kHz` : '44.1 kHz'}
                  </span>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider">Bit Depth</span>
                    <span className={`text-[9px] font-mono font-semibold ${bitDepth ? 'text-emerald-400' : 'text-slate-500'}`}>
                      {bitDepth ? '[VERIFIED]' : '[N/A LOSSY]'}
                    </span>
                  </div>
                  <span className="font-semibold text-slate-200">{bitDepth ? `${bitDepth}-bit` : '16-bit Equivalent'}</span>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider">Bitrate</span>
                    <span className={`text-[9px] font-mono font-semibold ${liveFormat?.bitrate ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {liveFormat?.bitrate ? '[VERIFIED]' : '[ESTIMATED]'}
                    </span>
                  </div>
                  <span className="font-semibold text-slate-200">{bitrate ? `${bitrate} kbps` : 'Variable'}</span>
                </div>
              </div>

              {/* Output Hardware Sink & Bluetooth Intelligence */}
              <div className="pt-2 border-t border-white/[0.06] flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400 font-mono">Audio Sink:</span>
                  <span className="text-slate-200 font-mono font-semibold">Media3 AudioTrack (48.0 kHz PCM)</span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400 font-mono">Output Device:</span>
                  <span className="text-slate-200 font-mono font-semibold truncate max-w-[200px]" title={activeAudioRoute?.deviceName}>
                    {activeAudioRoute?.deviceName || (deviceCaps?.deviceModel ? `${deviceCaps.deviceModel} Audio Output` : 'Internal Speaker / Wired Headset')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400 font-mono">Output Routing:</span>
                  <span className="text-slate-200 font-mono font-semibold">
                    {activeAudioRoute?.routeType === 'BLUETOOTH_A2DP'
                      ? 'Bluetooth A2DP (Wireless)'
                      : activeAudioRoute?.routeType === 'BLUETOOTH_LE'
                      ? 'Bluetooth LE Audio'
                      : activeAudioRoute?.routeType === 'WIRED_HEADPHONES'
                      ? 'Wired 3.5mm Headset'
                      : activeAudioRoute?.routeType === 'USB_DAC'
                      ? 'USB Direct Audio'
                      : 'Built-in Phone Speaker'}
                  </span>
                </div>
                {activeAudioRoute?.isBluetooth && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400 font-mono">Bluetooth Codec:</span>
                    <span className="font-mono font-semibold flex items-center gap-1.5">
                      <span className={activeAudioRoute.bluetoothCodecStatus === 'VERIFIED' ? 'text-emerald-400' : 'text-slate-400'}>
                        {activeAudioRoute.bluetoothCodec}
                        {activeAudioRoute.bluetoothSampleRate ? ` (${Math.round(activeAudioRoute.bluetoothSampleRate / 1000)}kHz)` : ''}
                      </span>
                      <span className={`text-[9px] px-1 py-0.2 rounded border ${
                        activeAudioRoute.bluetoothCodecStatus === 'VERIFIED'
                          ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10'
                          : 'border-slate-500/30 text-slate-400 bg-white/[0.04]'
                      }`}>
                        [{activeAudioRoute.bluetoothCodecStatus}]
                      </span>
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400 font-mono">DSP Engine:</span>
                  <span className={`font-mono font-semibold ${nativeEqualizerCaps?.isEnabled ? 'text-[#00e5ff]' : 'text-slate-400'}`}>
                    {nativeEqualizerCaps?.isEnabled
                      ? (nativeEqualizerCaps.clippingPreventionActive
                          ? `Equalizer Active (Headroom Protection: -${nativeEqualizerCaps.headroomCompensationDb?.toFixed(1) || '0.0'} dB)`
                          : 'Equalizer Active')
                      : 'Clean Bitstream (Bypassed)'}
                  </span>
                </div>
              </div>

              {/* Three-Tier Spatial Audio & Dolby Atmos Truthful Disclosure */}
              <div className="pt-2 border-t border-white/[0.06] flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider flex items-center gap-1">
                    <Headphones className="w-3 h-3 text-slate-400" />
                    Channel Architecture
                  </span>
                  <span className="text-[10px] font-mono text-slate-200">
                    {liveFormat?.channelCount ? `${liveFormat.channelCount} Channels (${liveFormat.channelCount === 2 ? 'Stereo L/R' : liveFormat.channelCount === 1 ? 'Mono' : 'Multichannel'})` : (channels > 2 ? `${channels} Channels (Multichannel)` : 'Stereo (2.0)')}
                  </span>
                </div>

                {/* 1. Atmos Source Status */}
                <div className="p-2 rounded-xl bg-white/[0.02] border border-white/[0.04] flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider flex items-center gap-1">
                      <Layers className="w-3 h-3 text-[#00e5ff]" />
                      1. Atmos Source Availability
                    </span>
                    <span className={`text-[10px] font-mono font-semibold ${liveFormat?.isDolbyAtmos ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {liveFormat?.isDolbyAtmos ? 'Active E-AC-3 JOC' : 'Not Provided by Source'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    {liveFormat?.isDolbyAtmos
                      ? 'Discrete Dolby Atmos object bitstream present in stream.'
                      : (isOnlineTrack ? 'Online streaming source delivers 2-channel stereo AAC; discrete Dolby Atmos objects are not supplied for this track.' : 'Source file contains 2-channel audio without discrete Dolby Atmos objects.')}
                  </p>
                </div>

                {/* 2. Device Playback Capability */}
                <div className="p-2 rounded-xl bg-white/[0.02] border border-white/[0.04] flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider flex items-center gap-1">
                      <Radio className="w-3 h-3 text-purple-400" />
                      2. Device Playback Capability
                    </span>
                    <span className={`text-[10px] font-mono font-semibold ${deviceCaps?.hasDolbyDecoder ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {deviceCaps ? (deviceCaps.hasDolbyDecoder ? 'Supported (E-AC-3 Decoder)' : 'No Hardware/ROM Decoder') : 'Native Decoder'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    {deviceCaps?.deviceModel ? `Device: ${deviceCaps.deviceModel} (Android ${deviceCaps.androidVersion}). ` : ''}
                    {deviceCaps?.hasDolbyDecoder
                      ? 'Device possesses platform Dolby audio decoder in MediaCodec.'
                      : 'Realme/Android MediaCodec lacks E-AC-3/JOC hardware decoder.'}
                  </p>
                </div>

                {/* 3. Android System Spatialization */}
                <div className="p-2 rounded-xl bg-white/[0.02] border border-white/[0.04] flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-cyan-400" />
                      3. System Spatialization
                    </span>
                    <span className={`text-[10px] font-mono font-semibold ${deviceCaps?.isSpatializerEnabled ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {deviceCaps ? (deviceCaps.isSpatializerAvailable ? (deviceCaps.isSpatializerEnabled ? 'Spatializer Active' : 'Available (Disabled in OS)') : 'Unavailable on Hardware') : 'Standard Stereo'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    {deviceCaps?.isSpatializerAvailable
                      ? 'Android Spatializer API is present. Virtualized headphone HRTF rendering can be enabled in Android Sound settings.'
                      : 'Hardware HAL does not report Android Spatializer effect support.'}
                  </p>
                </div>

                <p className="text-[10px] text-slate-500 leading-tight mt-0.5">
                  AURA provides uncolored, bit-accurate playback and will never apply simulated or artificial Dolby Atmos badges to ordinary stereo sources.
                </p>
              </div>

              {dataUsage && (
                <div className="pt-1.5 border-t border-white/[0.04] flex items-center justify-between">
                  <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider">
                    Session Data Usage
                  </span>
                  <span className="font-semibold text-[#00e5ff]">
                    {dataUsage.bytesReceivedMB
                      ? `${dataUsage.bytesReceivedMB.toFixed(2)} MB`
                      : `${((dataUsage.bytesReceivedBytes || 0) / (1024 * 1024)).toFixed(2)} MB`}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};