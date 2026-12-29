import React, { useState, useEffect } from 'react';
import {
  Volume2,
  Sparkles,
  MoveHorizontal,
  Maximize2,
  Waves,
  SlidersHorizontal,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { CompressorSettings } from '../../types/audio';
import { audioEngine } from '../../audio/AudioEngine';

interface DspEffectsSectionProps {
  bassBoost: number;
  onBassBoostChange: (val: number) => void;
  treble: number;
  onTrebleChange: (val: number) => void;
  stereoPan: number;
  onStereoPanChange: (val: number) => void;
  stereoWidth: number;
  onStereoWidthChange: (val: number) => void;
  reverbLevel: number;
  onReverbLevelChange: (val: number) => void;
  reverbSize: number;
  onReverbSizeChange: (val: number) => void;
  compressor: CompressorSettings;
  onCompressorChange: (updates: Partial<CompressorSettings>) => void;
  limiterEnabled: boolean;
  onLimiterToggle: (val: boolean) => void;
  isBypassed?: boolean;
}

export const DspEffectsSection: React.FC<DspEffectsSectionProps> = ({
  bassBoost,
  onBassBoostChange,
  treble,
  onTrebleChange,
  stereoPan,
  onStereoPanChange,
  stereoWidth,
  onStereoWidthChange,
  reverbLevel,
  onReverbLevelChange,
  reverbSize,
  onReverbSizeChange,
  compressor,
  onCompressorChange,
  limiterEnabled,
  onLimiterToggle,
  isBypassed = false,
}) => {
  const [compressorExpanded, setCompressorExpanded] = useState(false);
  const [liveGainReduction, setLiveGainReduction] = useState(0);

  // Poll compressor gain reduction when enabled
  useEffect(() => {
    if (!compressor.enabled || isBypassed) {
      setLiveGainReduction(0);
      return;
    }

    const interval = setInterval(() => {
      const diag = audioEngine.getAudioDiagnostics();
      setLiveGainReduction(diag.compressorReductionDb);
    }, 100);

    return () => clearInterval(interval);
  }, [compressor.enabled, isBypassed]);

  return (
    <div className={`flex flex-col gap-4 ${isBypassed ? 'opacity-40 pointer-events-none' : ''}`}>
      {/* 4 Primary DSP Modules Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Module 1: Bass Boost */}
        <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5 font-mono">
              <Volume2 className="w-3.5 h-3.5 text-aura-cyan" /> Sub-Bass Punch
            </span>
            <span className="text-xs font-mono text-aura-cyan font-bold">
              +{bassBoost.toFixed(1)} dB
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            step={0.5}
            value={bassBoost}
            onChange={(e) => onBassBoostChange(parseFloat(e.target.value))}
            className="w-full accent-aura-cyan cursor-pointer"
          />
          <div className="flex justify-between text-[9px] font-mono text-zinc-500">
            <span>0 dB (Off)</span>
            <span>+6 dB</span>
            <span>+12 dB Max</span>
          </div>
        </div>

        {/* Module 2: Treble Air */}
        <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5 font-mono">
              <Sparkles className="w-3.5 h-3.5 text-aura-violet" /> Treble Air 12k
            </span>
            <span className="text-xs font-mono text-aura-violet font-bold">
              {treble > 0 ? `+${treble.toFixed(1)}` : treble.toFixed(1)} dB
            </span>
          </div>
          <input
            type="range"
            min={-12}
            max={12}
            step={0.5}
            value={treble}
            onChange={(e) => onTrebleChange(parseFloat(e.target.value))}
            className="w-full accent-aura-violet cursor-pointer"
          />
          <div className="flex justify-between text-[9px] font-mono text-zinc-500">
            <span>-12 dB Cut</span>
            <span>0 dB Flat</span>
            <span>+12 dB Air</span>
          </div>
        </div>

        {/* Module 3: Stereo Field (Pan & Mid-Side Width) */}
        <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5 font-mono">
              <MoveHorizontal className="w-3.5 h-3.5 text-aura-emerald" /> Stereo Balance
            </span>
            <span className="text-xs font-mono text-aura-emerald font-bold">
              {stereoPan === 0
                ? 'Center'
                : stereoPan < 0
                ? `L ${(Math.abs(stereoPan) * 100).toFixed(0)}%`
                : `R ${(stereoPan * 100).toFixed(0)}%`}
            </span>
          </div>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.05}
            value={stereoPan}
            onChange={(e) => onStereoPanChange(parseFloat(e.target.value))}
            className="w-full accent-aura-emerald cursor-pointer"
          />
          <div className="flex justify-between text-[9px] font-mono text-zinc-500">
            <span>100% Left</span>
            <span>Center</span>
            <span>100% Right</span>
          </div>
        </div>

        {/* Module 4: Spatial Mid-Side Width */}
        <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5 font-mono">
              <Maximize2 className="w-3.5 h-3.5 text-amber-400" /> Stereo Width
            </span>
            <span className="text-xs font-mono text-amber-400 font-bold">
              {Math.round(stereoWidth * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={2.0}
            step={0.05}
            value={stereoWidth}
            onChange={(e) => onStereoWidthChange(parseFloat(e.target.value))}
            className="w-full accent-amber-400 cursor-pointer"
          />
          <div className="flex justify-between text-[9px] font-mono text-zinc-500">
            <span>0% Mono</span>
            <span>100% Std</span>
            <span>200% Wide</span>
          </div>
        </div>
      </div>

      {/* Secondary Row: Acoustic Space (Reverb) & Dynamics / Limiter */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Acoustic Space Convolution Reverb */}
        <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Waves className="w-4 h-4 text-cyan-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Acoustic Space (Convolver DSP)
              </span>
            </div>
            <span className="text-xs font-mono text-cyan-400 font-bold">
              Wet {Math.round(reverbLevel * 100)}% / Dry {Math.round((1 - reverbLevel) * 100)}%
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Reverb Mix */}
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-[11px] font-mono text-zinc-400">
                <span>Wet / Dry Balance</span>
                <span className="text-cyan-400">{Math.round(reverbLevel * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.0}
                step={0.02}
                value={reverbLevel}
                onChange={(e) => onReverbLevelChange(parseFloat(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="flex justify-between text-[9px] font-mono text-zinc-600">
                <span>Dry Direct</span>
                <span>50% Blend</span>
                <span>100% Wet</span>
              </div>
            </div>

            {/* Room Decay Size */}
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-[11px] font-mono text-zinc-400">
                <span>Decay / Room Size</span>
                <span className="text-cyan-400">{reverbSize.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={5.0}
                step={0.1}
                value={reverbSize}
                onChange={(e) => onReverbSizeChange(parseFloat(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="flex justify-between text-[9px] font-mono text-zinc-600">
                <span>0.5s Studio</span>
                <span>2.0s Hall</span>
                <span>5.0s Cathedral</span>
              </div>
            </div>
          </div>
        </div>

        {/* Dynamics Section: Compressor & Peak Limiter */}
        <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-violet-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Studio Dynamics & Protection
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* Limiter Toggle */}
              <button
                onClick={() => onLimiterToggle(!limiterEnabled)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1.5 transition-all border ${
                  limiterEnabled
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                    : 'bg-zinc-800/40 text-zinc-500 border-zinc-700/30'
                }`}
                title="Brickwall peak limiter (-0.1 dBFS ceiling)"
              >
                <ShieldAlert className="w-3 h-3" />
                <span>LIMITER {limiterEnabled ? 'ON' : 'OFF'}</span>
              </button>

              {/* Compressor Toggle */}
              <button
                onClick={() => onCompressorChange({ enabled: !compressor.enabled })}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all border ${
                  compressor.enabled
                    ? 'bg-violet-500/15 text-violet-400 border-violet-500/40'
                    : 'bg-zinc-800/40 text-zinc-500 border-zinc-700/30'
                }`}
              >
                COMP {compressor.enabled ? 'ON' : 'OFF'}
              </button>

              <button
                onClick={() => setCompressorExpanded(!compressorExpanded)}
                className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white"
                title="Expand compressor settings"
              >
                {compressorExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Live Gain Reduction Strip */}
          <div className="flex items-center gap-2 bg-[#18181b] px-3 py-2 rounded-xl border border-white/5">
            <span className="text-[10px] font-mono text-zinc-400 whitespace-nowrap">
              Gain Reduction:
            </span>
            <div className="flex-1 h-2 bg-zinc-900 rounded-full overflow-hidden relative">
              <div
                className="h-full bg-gradient-to-r from-violet-500 to-amber-500 transition-all duration-75"
                style={{ width: `${Math.min(100, (liveGainReduction / 20) * 100)}%` }}
              />
            </div>
            <span className="text-[10px] font-mono text-amber-400 font-bold min-w-[45px] text-right">
              {liveGainReduction > 0.1 ? `-${liveGainReduction.toFixed(1)} dB` : '0.0 dB'}
            </span>
          </div>

          {/* Expanded Compressor Controls */}
          {compressorExpanded && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-white/5">
              {/* Threshold */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono text-zinc-400">Threshold</span>
                <span className="text-[10px] font-mono text-violet-400 font-bold">{compressor.threshold} dB</span>
                <input
                  type="range"
                  min={-60}
                  max={0}
                  step={1}
                  value={compressor.threshold}
                  onChange={(e) => onCompressorChange({ threshold: parseFloat(e.target.value) })}
                  className="w-full accent-violet-400 cursor-pointer"
                />
              </div>

              {/* Ratio */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono text-zinc-400">Ratio</span>
                <span className="text-[10px] font-mono text-violet-400 font-bold">{compressor.ratio}:1</span>
                <input
                  type="range"
                  min={1}
                  max={20}
                  step={0.5}
                  value={compressor.ratio}
                  onChange={(e) => onCompressorChange({ ratio: parseFloat(e.target.value) })}
                  className="w-full accent-violet-400 cursor-pointer"
                />
              </div>

              {/* Attack */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono text-zinc-400">Attack</span>
                <span className="text-[10px] font-mono text-violet-400 font-bold">
                  {Math.round(compressor.attack * 1000)}ms
                </span>
                <input
                  type="range"
                  min={0.001}
                  max={0.2}
                  step={0.005}
                  value={compressor.attack}
                  onChange={(e) => onCompressorChange({ attack: parseFloat(e.target.value) })}
                  className="w-full accent-violet-400 cursor-pointer"
                />
              </div>

              {/* Release */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono text-zinc-400">Release</span>
                <span className="text-[10px] font-mono text-violet-400 font-bold">
                  {Math.round(compressor.release * 1000)}ms
                </span>
                <input
                  type="range"
                  min={0.05}
                  max={1.0}
                  step={0.05}
                  value={compressor.release}
                  onChange={(e) => onCompressorChange({ release: parseFloat(e.target.value) })}
                  className="w-full accent-violet-400 cursor-pointer"
                />
              </div>

              {/* Makeup Gain */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono text-zinc-400">Makeup</span>
                <span className="text-[10px] font-mono text-emerald-400 font-bold">+{compressor.makeupGain} dB</span>
                <input
                  type="range"
                  min={0}
                  max={18}
                  step={0.5}
                  value={compressor.makeupGain}
                  onChange={(e) => onCompressorChange({ makeupGain: parseFloat(e.target.value) })}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
