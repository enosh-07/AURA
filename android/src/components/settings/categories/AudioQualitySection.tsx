import React, { useState, useEffect } from 'react';
import { useAudioStore } from '../../../stores/useAudioStore';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import { audioEngine, AudioDiagnostics } from '../../../audio/AudioEngine';
import {
  QualityPreference,
  STREAM_QUALITY_PARAMETERS,
  getStreamQualityParameters,
  SPATIAL_AUDIO_OPTIONS,
  SpatialAudioModePreference,
} from '../../../types/audio';
import { MASTER_TEST_TRACKS } from '../../player/AudioQualityPanel';
import {
  Radio,
  Cpu,
  Layers,
  Sparkles,
  ShieldCheck,
  Play,
  Info,
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Volume2,
  SlidersHorizontal,
} from 'lucide-react';

export const AudioQualitySection: React.FC = () => {
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const actualDeliveredQuality = useAudioStore((state) => state.actualDeliveredQuality);
  const qualityPreference = useAudioStore((state) => state.streamingQualityPreference);
  const setQualityPreference = useAudioStore((state) => state.setStreamingQualityPreference);
  const isBitPerfect = useAudioStore((state) => state.bitPerfectMode);
  const setBitPerfectMode = useAudioStore((state) => state.setBitPerfectMode);
  const loudnessNorm = useSettingsStore((state) => state.playback.loudnessNormalization);
  const updatePlayback = useSettingsStore((state) => state.updatePlayback);
  const spatialAudioMode = useAudioStore((state) => state.spatialAudioMode);
  const setSpatialAudioMode = useAudioStore((state) => state.setSpatialAudioMode);
  const deviceCaps = useAudioStore((state) => state.deviceAudioCapabilities);
  const nativeEqualizerCaps = useAudioStore((state) => state.nativeEqualizerCapabilities);
  const fetchAudioTrackAndDeviceFormat = useAudioStore((state) => state.fetchAudioTrackAndDeviceFormat);
  const playTrack = useAudioStore((state) => state.playTrack);
  const isSpatialWorking = !!(
    nativeEqualizerCaps?.isVirtualizerSupported ||
    (deviceCaps?.isSpatializerAvailable && deviceCaps?.canSpatializeMusic)
  );

  useEffect(() => {
    fetchAudioTrackAndDeviceFormat();
  }, [fetchAudioTrackAndDeviceFormat]);

  const [showTechnicalInspector, setShowTechnicalInspector] = useState(false);
  const [diag, setDiag] = useState<AudioDiagnostics>(audioEngine.getAudioDiagnostics());
  const [crossfadeVal, setCrossfadeVal] = useState(audioEngine.getCrossfadeDuration());

  useEffect(() => {
    if (!showTechnicalInspector) return;
    setDiag(audioEngine.getAudioDiagnostics());
    const timer = setInterval(() => {
      setDiag(audioEngine.getAudioDiagnostics());
    }, 400);
    return () => clearInterval(timer);
  }, [showTechnicalInspector]);

  const netInfo = audioEngine.getNetworkSpeedInfo();
  const activeTierParams =
    qualityPreference === 'AUTO'
      ? STREAM_QUALITY_PARAMETERS[netInfo.recommendedTier]
      : getStreamQualityParameters(qualityPreference);

  const qualityTiers: {
    id: QualityPreference;
    label: string;
    badge: string;
    desc: string;
    rate: string;
    specs: string;
    matches?: (q: QualityPreference) => boolean;
  }[] = [
    {
      id: 'AUTO',
      label: 'Auto',
      badge: 'ADAPTIVE',
      rate: `Active: ${STREAM_QUALITY_PARAMETERS[netInfo.recommendedTier].label}`,
      specs: netInfo.downlinkMbps !== null ? `${netInfo.downlinkMbps.toFixed(1)} Mbps` : 'Network adaptive',
      desc: 'Automatically switches between 320, 160, and 90 kbps based on network speed.',
      matches: (q) => q === 'AUTO',
    },
    {
      id: 'HIGH',
      label: '320 kbps',
      badge: 'HIGH',
      rate: '40,000 B/s • ~2.40 MB/min',
      specs: '44.1 / 48 kHz Stereo',
      desc: 'High quality full-spectrum stereo without disturbing your Equalizer.',
      matches: (q) => q === 'HIGH' || q === 'LOSSLESS' || q === 'HI_RES_LOSSLESS',
    },
    {
      id: 'STANDARD',
      label: '160 kbps',
      badge: 'MEDIUM',
      rate: '20,000 B/s • ~1.20 MB/min',
      specs: '44.1 / 48 kHz Stereo',
      desc: 'Medium balanced stereo stream for daily cellular listening.',
      matches: (q) => q === 'STANDARD',
    },
    {
      id: 'LOW',
      label: '90 kbps',
      badge: 'LOW',
      rate: '11,250 B/s • ~0.67 MB/min',
      specs: 'Data saver',
      desc: 'Low bandwidth stream for slow connections and data savings.',
      matches: (q) => q === 'LOW',
    },
  ];

  const handleCrossfadeChange = (val: number) => {
    setCrossfadeVal(val);
    audioEngine.setCrossfadeDuration(val);
    useSettingsStore.getState().updatePlayback({ crossfadeDuration: val });
  };

  return (
    <div className="flex flex-col gap-8 max-w-4xl">
      {/* Category Header */}
      <div className="flex flex-col gap-1 pb-2 border-b border-white/5">
        <h3 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
          Quality & Playback Engine
        </h3>
        <p className="text-xs text-zinc-400">
          Select Auto (network speed) or exact 90 kbps, 160 kbps, and 320 kbps quality parameters
        </p>
      </div>

      {/* Group 1: Quality Selection */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-4 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
              <Layers className="w-4 h-4 text-aura-cyan" />
              <span>Quality</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-aura-cyan/15 text-aura-cyan border border-aura-cyan/30">
              {qualityPreference === 'AUTO'
                ? `AUTO • ${activeTierParams.label.toUpperCase()}`
                : `${activeTierParams.label.toUpperCase()} • ${activeTierParams.qualityLevel.toUpperCase()}`}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            Pure uncolored bitrates with exact byte-rate and frequency specs. User Equalizer stays completely independent.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {qualityTiers.map((tier) => {
            const isSelected = tier.matches ? tier.matches(qualityPreference) : qualityPreference === tier.id;
            return (
              <div
                key={tier.id}
                onClick={() => setQualityPreference(tier.id)}
                className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between gap-2.5 ${
                  isSelected
                    ? 'bg-aura-cyan/10 border-aura-cyan/40 shadow-glow-cyan/10 ring-1 ring-aura-cyan/20'
                    : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05] hover:border-white/10'
                }`}
              >
                <div className="flex flex-col gap-1">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <span className={`text-sm font-bold font-mono leading-snug ${isSelected ? 'text-aura-cyan' : 'text-zinc-200'}`}>
                      {tier.label}
                    </span>
                    <span className="self-start sm:self-auto text-[9px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-zinc-400 border border-white/5 shrink-0 whitespace-nowrap">
                      {tier.badge}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400 leading-snug">{tier.desc}</span>
                  <span className="text-[10px] font-mono text-cyan-300/80">{tier.specs}</span>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[10px] font-mono">
                  <span className="text-zinc-500">{tier.rate}</span>
                  {isSelected && (
                    <span className="text-aura-cyan font-bold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 stroke-[3]" /> Active
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

      </div>

      {/* Group 2: Transitions & DJ Crossfade Engine */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-5 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
              <Radio className="w-4 h-4 text-purple-400" />
              <span>Playback Transitions & Crossfade</span>
            </div>
            <span className="text-[10px] font-mono text-purple-300 font-bold px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30">
              {crossfadeVal === 0 ? '0s (GAPLESS)' : `${crossfadeVal}s CROSSFADE`}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            Eliminate gaps between tracks for continuous concert recordings, or smoothly blend upcoming tracks with dynamic DJ crossfading.
          </p>
        </div>

        <div className="flex flex-col gap-4 p-4 rounded-2xl bg-white/[0.02] border border-white/5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-zinc-300">Transition Curve:</span>
            <span className="text-purple-300 font-bold">
              {crossfadeVal === 0
                ? '0.0s (Pure Gapless - 0ms silence)'
                : `${crossfadeVal}.0 seconds (Smooth DJ Overlap)`}
            </span>
          </div>

          <input
            type="range"
            min="0"
            max="12"
            step="1"
            value={crossfadeVal}
            onChange={(e) => handleCrossfadeChange(parseInt(e.target.value, 10))}
            className="w-full accent-purple-400 cursor-pointer h-2 bg-zinc-800 rounded-lg"
          />

          {/* Preset Buttons */}
          <div className="grid grid-cols-4 gap-2 pt-1">
            {[
              { val: 0, label: '0s (Gapless)' },
              { val: 3, label: '3s (Quick)' },
              { val: 6, label: '6s (Smooth)' },
              { val: 12, label: '12s (Club)' },
            ].map((p) => (
              <button
                key={p.val}
                onClick={() => handleCrossfadeChange(p.val)}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-mono transition-all border ${
                  crossfadeVal === p.val
                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/50 font-bold'
                    : 'bg-white/[0.02] text-zinc-400 border-white/5 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Loudness Normalization (-14 LUFS) */}
          <div className="flex items-center justify-between gap-4 pt-3 mt-1 border-t border-white/5">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
                <Volume2 className="w-3.5 h-3.5 text-aura-cyan" />
                <span>Loudness Normalization (-14 LUFS)</span>
              </div>
              <span className="text-[11px] text-zinc-400">
                Balances quieter tracks and boosts medium listening levels without clipping
              </span>
            </div>
            <button
              onClick={() => updatePlayback({ loudnessNormalization: !loudnessNorm })}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                loudnessNorm ? 'bg-aura-cyan' : 'bg-zinc-800'
              }`}
              aria-label="Toggle Loudness Normalization"
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                  loudnessNorm ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Group 3: Clean / Original Playback Mode (Bit-Perfect Direct) */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-4 shadow-lg backdrop-blur-md">
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Clean / Original Mode (Bit-Perfect)</span>
              {isBitPerfect && (
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  BITSTREAM DIRECT
                </span>
              )}
            </div>
            <span className="text-[11px] text-zinc-400 max-w-xl leading-relaxed">
              Bypasses all equalizer stages, bass enhancement, stereo widening, and dynamic compression. Delivers byte-identical uncolored PCM data directly to your DAC or output hardware at unity volume.
            </span>
          </div>

          <button
            onClick={() => setBitPerfectMode(!isBitPerfect)}
            className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
              isBitPerfect ? 'bg-emerald-500' : 'bg-zinc-800'
            }`}
          >
            <div
              className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                isBitPerfect ? 'translate-x-5.5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Group 4: Spatial Audio Soundstage (shown only when OS hardware Spatializer is supported) */}
      {isSpatialWorking && (
        <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-5 shadow-lg backdrop-blur-md">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
                <Cpu className="w-4 h-4 text-aura-cyan" />
                <span>Spatial Soundstage</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-aura-cyan/15 text-aura-cyan border border-aura-cyan/30">
                {spatialAudioMode === 'dolby_atmos_binaural' ? '3D BINAURAL' : 'DIRECT STEREO'}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Hardware Spatializer is supported on this device.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 animate-in fade-in">
            {SPATIAL_AUDIO_OPTIONS.map((mode) => {
              const isSelected = spatialAudioMode === mode.id;
              return (
                <div
                  key={mode.id}
                  onClick={() => setSpatialAudioMode(mode.id as SpatialAudioModePreference)}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between gap-2.5 ${
                    isSelected
                      ? 'bg-cyan-500/10 border-cyan-500/40 shadow-glow-cyan/10 ring-1 ring-cyan-500/20'
                      : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <span className={`text-xs font-bold font-mono leading-snug ${isSelected ? 'text-cyan-300' : 'text-zinc-200'}`}>
                        {mode.name}
                      </span>
                      <span className="self-start sm:self-auto text-[9px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-zinc-400 shrink-0 whitespace-nowrap">
                        {mode.badge}
                      </span>
                    </div>
                    <span className="text-[11px] text-zinc-400 leading-snug">{mode.description}</span>
                  </div>
                  <div className="flex items-center justify-end pt-2 border-t border-white/5 text-[10px] font-mono text-cyan-300">
                    {isSelected && (
                      <span className="font-bold flex items-center gap-1">
                        <Check className="w-3.5 h-3.5 stroke-[3]" /> Active
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Group 5: Collapsible Diagnostics & Verification Tools */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl overflow-hidden shadow-lg backdrop-blur-md">
        <button
          onClick={() => setShowTechnicalInspector(!showTechnicalInspector)}
          className="w-full p-5 sm:p-6 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Hardware Pipeline Inspector & Master Tracks
              </span>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Real-time signal decoding stats, 1-click test tracks, and provider specifications
              </p>
            </div>
          </div>
          {showTechnicalInspector ? (
            <ChevronUp className="w-5 h-5 text-zinc-400" />
          ) : (
            <ChevronDown className="w-5 h-5 text-zinc-400" />
          )}
        </button>

        {showTechnicalInspector && (
          <div className="p-5 sm:p-6 pt-0 border-t border-white/5 flex flex-col gap-6 animate-in fade-in">
            {/* Live Playback Telemetry */}
            <div className="flex flex-col gap-3 pt-4">
              <span className="text-xs font-mono font-bold text-zinc-300 uppercase">
                Active Signal Telemetry
              </span>

              {currentTrack ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col gap-1">
                    <span className="text-[9px] font-mono text-zinc-500 uppercase">Codec</span>
                    <span className="text-xs font-bold text-white font-mono truncate">
                      {actualDeliveredQuality?.codec || currentTrack.codec || 'Direct Stream'}
                    </span>
                  </div>
                  <div className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col gap-1">
                    <span className="text-[9px] font-mono text-zinc-500 uppercase">Resolution</span>
                    <span className="text-xs font-bold text-white font-mono truncate">
                      {actualDeliveredQuality?.sampleRate ? `${Math.round(actualDeliveredQuality.sampleRate / 1000)} kHz` : 'Standard'}
                    </span>
                  </div>
                  <div className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col gap-1">
                    <span className="text-[9px] font-mono text-zinc-500 uppercase">Decoder</span>
                    <span className="text-xs font-bold text-emerald-400 font-mono truncate">
                      {diag.activeDecoder}
                    </span>
                  </div>
                  <div className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col gap-1">
                    <span className="text-[9px] font-mono text-zinc-500 uppercase">Hardware Clock</span>
                    <span className="text-xs font-bold text-white font-mono truncate">
                      {diag.sampleRate} Hz
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-zinc-900/40 rounded-xl border border-white/5 text-center text-xs text-zinc-500 font-mono">
                  No track currently playing. Play any song to inspect live hardware decoding.
                </div>
              )}
            </div>

            {/* Test Tracks */}
            <div className="flex flex-col gap-3">
              <span className="text-xs font-mono font-bold text-zinc-300 uppercase">
                Master Acceptance Verification Tracks
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {MASTER_TEST_TRACKS.map((item: any) => (
                  <div
                    key={item.key}
                    className="p-3.5 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border inline-block mb-1.5 ${item.badgeColor}`}>
                        {item.badge}
                      </span>
                      <p className="text-xs font-bold text-white truncate">{item.title}</p>
                      <p className="text-[10px] text-zinc-400 truncate mt-0.5">{item.subtitle}</p>
                    </div>

                    <button
                      onClick={() => playTrack(item.track as any)}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-mono font-semibold text-white transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 text-aura-cyan fill-current" />
                      <span>Audition Master</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Truth in Audio Policy */}
            <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 flex items-start gap-3">
              <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <div className="text-[11px] text-zinc-400 leading-relaxed flex flex-col gap-1">
                <span className="font-semibold text-zinc-200">Strict Truth-in-Audio Architecture</span>
                <p>
                  High-fidelity catalog distribution delivers up to 320 kbps AAC audio in an MP4/M4A container. AURA decodes and renders these streams faithfully at their native resolution without transcoding or simulated lossless claims.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
