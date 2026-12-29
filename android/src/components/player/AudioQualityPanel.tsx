import React, { useEffect, useState } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { audioEngine } from '../../audio/AudioEngine';
import { haptic } from '../../services/hapticService';
import {
  QualityPreference,
  STREAM_QUALITY_PARAMETERS,
  getStreamQualityParameters,
} from '../../types/audio';
import { X, Check, Gauge, ShieldCheck, Radio, Zap, Sparkles } from 'lucide-react';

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

function formatShortCodec(mime?: string, fallback?: string): string {
  if (!mime || mime === 'uninitialized') return (fallback || 'AAC').toUpperCase();
  if (mime.includes('flac')) return 'FLAC';
  if (mime.includes('mp4a') || mime.includes('aac')) return 'AAC';
  if (mime.includes('opus')) return 'Opus';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'MP3';
  return mime.toUpperCase();
}

export const AudioQualityPanel: React.FC = () => {
  const isQualityPanelOpen = useUIStore((state) => state.isQualityPanelOpen);
  const setQualityPanelOpen = useUIStore((state) => state.setQualityPanelOpen);

  const currentTrack = useAudioStore((state) => state.currentTrack);
  const streamingPref = useAudioStore((state) => state.streamingQualityPreference);
  const setStreamingPref = useAudioStore((state) => state.setStreamingQualityPreference);
  const liveFormat = useAudioStore((state) => state.liveStreamFormat);
  const deviceCaps = useAudioStore((state) => state.deviceAudioCapabilities);
  const nativeEqualizerCaps = useAudioStore((state) => state.nativeEqualizerCapabilities);
  const spatialAudioMode = useAudioStore((state) => state.spatialAudioMode);
  const setSpatialAudioMode = useAudioStore((state) => state.setSpatialAudioMode);
  const fetchAudioTrackAndDeviceFormat = useAudioStore((state) => state.fetchAudioTrackAndDeviceFormat);

  const [justSelected, setJustSelected] = useState<string | null>(null);

  useEffect(() => {
    if (isQualityPanelOpen) {
      fetchAudioTrackAndDeviceFormat();
    }
  }, [isQualityPanelOpen, fetchAudioTrackAndDeviceFormat]);

  if (!isQualityPanelOpen) return null;

  const netInfo = audioEngine.getNetworkSpeedInfo();
  const autoTarget = STREAM_QUALITY_PARAMETERS[netInfo.recommendedTier];
  const activeParams =
    streamingPref === 'AUTO' ? autoTarget : getStreamQualityParameters(streamingPref);

  // Show Spatial toggle if either Android Spatializer HAL OR Native Binaural Virtualizer is supported
  const hasHardwareSpatializer = !!(
    deviceCaps?.isSpatializerAvailable && deviceCaps?.canSpatializeMusic
  );
  const isSpatialWorking = !!(
    hasHardwareSpatializer || nativeEqualizerCaps?.isVirtualizerSupported
  );

  const handleSelect = async (pref: QualityPreference) => {
    haptic.notificationSuccess();
    setJustSelected(pref);
    await setStreamingPref(pref);
    setTimeout(() => {
      setJustSelected(null);
    }, 1000);
  };

  // Strict order: Auto -> 320 kbps -> 160 kbps -> 90 kbps
  const options: {
    id: QualityPreference;
    title: string;
    subtitle: string;
    tag: string;
    icon: React.FC<{ className?: string }>;
    selected: boolean;
  }[] = [
    {
      id: 'AUTO',
      title: 'Auto',
      subtitle: `Adjusts to network speed (${autoTarget.label})`,
      tag: 'ADAPTIVE',
      icon: Gauge,
      selected: streamingPref === 'AUTO',
    },
    {
      id: 'HIGH',
      title: '320 kbps',
      subtitle: 'High · Best audio clarity',
      tag: 'HIGH',
      icon: ShieldCheck,
      selected:
        streamingPref === 'HIGH' ||
        streamingPref === 'LOSSLESS' ||
        streamingPref === 'HI_RES_LOSSLESS',
    },
    {
      id: 'STANDARD',
      title: '160 kbps',
      subtitle: 'Medium · Balanced streaming',
      tag: 'MEDIUM',
      icon: Radio,
      selected: streamingPref === 'STANDARD',
    },
    {
      id: 'LOW',
      title: '90 kbps',
      subtitle: 'Low · Data saver',
      tag: 'LOW',
      icon: Zap,
      selected: streamingPref === 'LOW',
    },
  ];

  const liveCodec = formatShortCodec(liveFormat?.sampleMimeType, currentTrack?.codec);
  const liveKbps =
    liveFormat?.bitrate && liveFormat.bitrate > 0
      ? liveFormat.bitrate
      : activeParams.bitrateKbps;
  const liveKhz = liveFormat?.sampleRate
    ? Math.round((liveFormat.sampleRate / 1000) * 10) / 10
    : 44.1;

  return (
    <div
      onClick={() => setQualityPanelOpen(false)}
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'max(var(--safe-area-bottom, 0px), 16px)' }}
        className="w-full sm:max-w-md bg-[#0d0e14] border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl text-slate-100 max-h-[85vh] overflow-y-auto scrollbar-none"
      >
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-3 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: 'var(--aura-accent, #00e5ff)',
                boxShadow: '0 0 8px var(--aura-accent, #00e5ff)',
              }}
            />
            <h3 className="text-base font-bold text-white tracking-tight">Audio Quality</h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.06] text-slate-200 border border-white/10 truncate">
              {streamingPref === 'AUTO' ? `Auto · ${activeParams.label}` : activeParams.label}
            </span>
          </div>
          <button
            onClick={() => {
              haptic.impactLight();
              setQualityPanelOpen(false);
            }}
            className="p-1.5 rounded-full hover:bg-white/[0.08] text-slate-400 hover:text-white transition-colors shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Minimal Live Stream Line */}
        {currentTrack && (
          <div className="mt-3 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-slate-300">
            <span className="text-slate-400">Live stream</span>
            <span className="font-semibold text-white">
              {liveKbps} kbps {liveCodec} · {liveKhz} kHz
            </span>
          </div>
        )}

        {/* Quality Selector: Auto, 320 kbps, 160 kbps, 90 kbps */}
        <div className="flex flex-col gap-2 mt-3">
          {options.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                onClick={() => handleSelect(opt.id)}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl border text-left transition-all ${
                  opt.selected
                    ? 'border-[var(--aura-accent,#00e5ff)]/50 bg-[var(--aura-accent,#00e5ff)]/10'
                    : 'border-white/[0.06] bg-white/[0.025] hover:bg-white/[0.05] active:scale-[0.99]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 pr-2">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      opt.selected
                        ? 'bg-[var(--aura-accent,#00e5ff)]/20 text-[var(--aura-accent,#00e5ff)]'
                        : 'bg-white/[0.05] text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{opt.title}</span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-white/[0.07] text-slate-300">
                        {opt.tag}
                      </span>
                      {opt.selected && justSelected === opt.id && (
                        <span className="text-[10px] font-mono text-[var(--aura-accent,#00e5ff)]">
                          Applied
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">{opt.subtitle}</p>
                  </div>
                </div>

                <div
                  className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center border transition-all ${
                    opt.selected
                      ? 'border-[var(--aura-accent,#00e5ff)] bg-[var(--aura-accent,#00e5ff)] text-black'
                      : 'border-white/20 bg-transparent'
                  }`}
                >
                  {opt.selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </div>
              </button>
            );
          })}
        </div>

        {/* Spatial Sound: shown ONLY if device hardware Spatializer is supported and working */}
        {isSpatialWorking && (
          <div className="mt-3 pt-3 border-t border-white/[0.06]">
            <button
              onClick={() => {
                haptic.notificationSuccess();
                setSpatialAudioMode(
                  spatialAudioMode === 'dolby_atmos_binaural' ? 'stereo' : 'dolby_atmos_binaural'
                );
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.07] hover:bg-white/[0.06] transition-all"
            >
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
                <div className="text-left">
                  <div className="text-xs font-semibold text-white">Spatial Sound</div>
                  <div className="text-[10px] text-slate-400">
                    {hasHardwareSpatializer ? 'Hardware Spatializer' : '3D Binaural Soundstage'}
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-full ${
                  spatialAudioMode === 'dolby_atmos_binaural'
                    ? 'bg-[var(--aura-accent,#00e5ff)] text-black'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                {spatialAudioMode === 'dolby_atmos_binaural' ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
