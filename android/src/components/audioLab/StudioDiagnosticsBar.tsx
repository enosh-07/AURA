import React, { useState, useEffect } from 'react';
import { audioEngine, AudioDiagnostics } from '../../audio/AudioEngine';
import { useAudioStore } from '../../stores/useAudioStore';
import { Cpu, AlertTriangle, Radio } from 'lucide-react';

interface StudioDiagnosticsBarProps {
  isBypassed?: boolean;
}

export const StudioDiagnosticsBar: React.FC<StudioDiagnosticsBarProps> = ({ isBypassed = false }) => {
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const nativeEqualizerCaps = useAudioStore((state) => state.nativeEqualizerCapabilities);
  const [diag, setDiag] = useState<AudioDiagnostics>({
    peakL: 0,
    peakR: 0,
    peakDbfs: -60,
    peakDbFS: -60,
    rmsDbfs: -60,
    rmsDbFS: -60,
    isClipping: false,
    gainReductionDb: 0,
    compressorReductionDb: 0,
    sampleRate: 44100,
    activeDecoder: 'Direct HTML5 Audio Engine',
    dspActive: false,
  });

  useEffect(() => {
    const isPlaying = useAudioStore.getState().isPlaying;
    const intervalMs = isPlaying ? 250 : 800;
    const timer = setInterval(() => {
      const live = audioEngine.getAudioDiagnostics();
      setDiag(live);
    }, intervalMs);

    return () => clearInterval(timer);
  }, []);

  // Format dBFS helper
  const formatDb = (db: number) => {
    if (db === -Infinity || isNaN(db) || db < -90) return '-∞ dB';
    return `${db.toFixed(1)} dBFS`;
  };

  // Convert linear peak (0..1+) to percentage for VU meter bar (logarithmic scale)
  const peakToWidth = (linearPeak: number) => {
    if (linearPeak <= 0.0001) return 0;
    const db = 20 * Math.log10(linearPeak);
    // Range from -60 dB (0%) to 0 dB (100%)
    const pct = ((db + 60) / 60) * 100;
    return Math.max(0, Math.min(100, pct));
  };

  const dspStatus = audioEngine.getDSPStatus();
  const isHardwareEqActive = !!(nativeEqualizerCaps?.isEqualizerSupported && nativeEqualizerCaps?.isEnabled && !isBypassed);

  return (
    <div className="bg-[#0e0e10] border border-white/5 rounded-2xl p-4 flex flex-col gap-3 font-mono text-xs">
      {/* Top Diagnostics Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-3">
        {/* Left: Signal Pipeline & Active Decoder */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-aura-cyan">
            <Radio className="w-4 h-4 animate-pulse" />
            <span className="font-bold uppercase tracking-wider text-[11px]">Studio Telemetry</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/5 text-[10px] text-zinc-300 flex items-center gap-1">
              <Cpu className="w-3 h-3 text-aura-cyan" />
              {diag.activeDecoder}
            </span>

            {isHardwareEqActive ? (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] text-emerald-400">
                Hardware EQ #{nativeEqualizerCaps.audioSessionId} ({nativeEqualizerCaps.nativeBandCount || 5} Bands)
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/5 text-[10px] text-zinc-300">
                Output: {diag.sampleRate} Hz (24-bit WebAudio PCM)
              </span>
            )}

            {currentTrack?.bitDepth && (
              <span className="px-2 py-0.5 rounded-md bg-aura-cyan/10 border border-aura-cyan/20 text-[10px] text-aura-cyan">
                Source: {currentTrack.bitDepth}-bit / {currentTrack.sampleRate ? `${currentTrack.sampleRate / 1000}kHz` : 'Lossless'}
              </span>
            )}
          </div>
        </div>

        {/* Right: Master Status & Clip Indicator */}
        <div className="flex items-center gap-3">
          {/* DSP Active Badges */}
          <div className="hidden sm:flex items-center gap-1.5 text-[9px]">
            <span className={`px-1.5 py-0.5 rounded ${isHardwareEqActive || (dspStatus.eq && !isBypassed) ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' : 'bg-zinc-800 text-zinc-600'}`}>
              {isHardwareEqActive ? 'HW EQ' : 'EQ'}
            </span>
            <span className={`px-1.5 py-0.5 rounded ${dspStatus.spatial && !isBypassed ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-zinc-800 text-zinc-600'}`}>
              STEREO
            </span>
            <span className={`px-1.5 py-0.5 rounded ${dspStatus.reverb && !isBypassed ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'bg-zinc-800 text-zinc-600'}`}>
              REVERB
            </span>
            <span className={`px-1.5 py-0.5 rounded ${dspStatus.dynamics && !isBypassed ? 'bg-violet-500/20 text-violet-400 border border-violet-500/30' : 'bg-zinc-800 text-zinc-600'}`}>
              DYNAMICS
            </span>
          </div>

          {/* Clipping LED with 1.5s hold */}
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-all ${
              diag.isClipping
                ? 'bg-red-500/20 text-red-400 border-red-500/60 shadow-glow-red/40 animate-pulse'
                : 'bg-zinc-900 text-zinc-600 border-zinc-800'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span className="font-bold text-[10px]">
              {diag.isClipping ? 'PEAK CLIPPING' : 'HEADROOM OK'}
            </span>
          </div>
        </div>
      </div>

      {/* Stereo True Peak & RMS Meters */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
        {/* Left Channel Meter */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-zinc-400 w-4">L</span>
          <div className="flex-1 h-3 bg-zinc-900 rounded-md overflow-hidden relative p-0.5 border border-white/5">
            {/* Meter Scale Marks */}
            <div className="absolute inset-0 flex justify-between px-1 pointer-events-none opacity-20 text-[7px] text-white">
              <span>-60</span>
              <span>-24</span>
              <span>-12</span>
              <span>-6</span>
              <span>0</span>
            </div>
            <div
              className={`h-full rounded-sm transition-all duration-75 ${
                diag.peakL >= 0.99
                  ? 'bg-gradient-to-r from-emerald-500 via-yellow-400 to-red-500'
                  : 'bg-gradient-to-r from-cyan-500 to-emerald-400'
              }`}
              style={{ width: `${peakToWidth(diag.peakL)}%` }}
            />
          </div>
          <span className="text-[10px] text-zinc-400 w-16 text-right font-mono">
            {diag.peakL > 0.001 ? `${(20 * Math.log10(diag.peakL)).toFixed(1)} dB` : '-∞'}
          </span>
        </div>

        {/* Right Channel Meter */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-zinc-400 w-4">R</span>
          <div className="flex-1 h-3 bg-zinc-900 rounded-md overflow-hidden relative p-0.5 border border-white/5">
            {/* Meter Scale Marks */}
            <div className="absolute inset-0 flex justify-between px-1 pointer-events-none opacity-20 text-[7px] text-white">
              <span>-60</span>
              <span>-24</span>
              <span>-12</span>
              <span>-6</span>
              <span>0</span>
            </div>
            <div
              className={`h-full rounded-sm transition-all duration-75 ${
                diag.peakR >= 0.99
                  ? 'bg-gradient-to-r from-emerald-500 via-yellow-400 to-red-500'
                  : 'bg-gradient-to-r from-cyan-500 to-emerald-400'
              }`}
              style={{ width: `${peakToWidth(diag.peakR)}%` }}
            />
          </div>
          <span className="text-[10px] text-zinc-400 w-16 text-right font-mono">
            {diag.peakR > 0.001 ? `${(20 * Math.log10(diag.peakR)).toFixed(1)} dB` : '-∞'}
          </span>
        </div>
      </div>

      {/* RMS and Peak Numerical Values */}
      <div className="flex items-center justify-between text-[10px] text-zinc-500 pt-1">
        <div className="flex items-center gap-4">
          <span>
            True Peak: <span className="text-zinc-200 font-bold">{formatDb(diag.peakDbFS)}</span>
          </span>
          <span>
            RMS Power: <span className="text-zinc-200 font-bold">{formatDb(diag.rmsDbFS)}</span>
          </span>
        </div>
        <span className="text-zinc-600">
          Source vs Playback: Exact Decoded Audio Pipeline (Zero Upsampling Claims)
        </span>
      </div>
    </div>
  );
};
