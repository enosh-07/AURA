import React, { useState } from 'react';
import { useAudioLabStore, EQ_PRESETS } from '../../../stores/useAudioLabStore';
import { useAudioStore } from '../../../stores/useAudioStore';
import { useUIStore } from '../../../stores/useUIStore';
import {
  Sliders,
  Power,
  RotateCcw,
  Sparkles,
  Volume2,
  Maximize2,
  ShieldCheck,
  Check,
  Activity,
  Zap,
} from 'lucide-react';

export const DspSection: React.FC = () => {
  const settings = useAudioLabStore((state) => state.settings);
  const playbackMode = useAudioLabStore((state) => state.playbackMode);
  const setPlaybackMode = useAudioLabStore((state) => state.setPlaybackMode);
  const toggleBypass = useAudioLabStore((state) => state.toggleBypass);
  const setBassBoost = useAudioLabStore((state) => state.setBassBoost);
  const setTreble = useAudioLabStore((state) => state.setTreble);
  const setStereoWidth = useAudioLabStore((state) => state.setStereoWidth);
  const applyPreset = useAudioLabStore((state) => state.applyPreset);
  const resetToFlat = useAudioLabStore((state) => state.resetToFlat);

  const setBitPerfectMode = useAudioStore((state) => state.setBitPerfectMode);
  const setAudioLabOpen = useUIStore((state) => state.setAudioLabOpen);

  const [confirmReset, setConfirmReset] = useState(false);

  const isClean = playbackMode === 'clean' || settings.isBypassed;

  const handleSelectMode = (mode: 'clean' | 'enhanced') => {
    setPlaybackMode(mode);
    setBitPerfectMode(mode === 'clean');
  };

  return (
    <div className="flex flex-col gap-8 max-w-4xl">
      {/* Category Header */}
      <div className="flex flex-col gap-1 pb-2 border-b border-white/5">
        <h3 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
          Fidelity & DSP Studio
        </h3>
        <p className="text-xs text-zinc-400">
          Switch between bit-perfect uncolored pass-through and calibrated studio audio enhancement
        </p>
      </div>

      {/* Primary Mode Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Clean / Original Mode Card */}
        <div
          onClick={() => handleSelectMode('clean')}
          className={`p-5 rounded-3xl border transition-all cursor-pointer flex flex-col justify-between gap-4 ${
            isClean
              ? 'bg-emerald-950/20 border-emerald-500/50 shadow-lg ring-1 ring-emerald-500/30'
              : 'bg-[#121318]/90 border-white/5 hover:border-white/10 hover:bg-white/[0.02]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-colors ${
                  isClean ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-white/5 text-zinc-400'
                }`}
              >
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Clean / Original</span>
                  {isClean && <Check className="w-4 h-4 text-emerald-400" />}
                </h4>
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                  Bit-Perfect Direct
                </span>
              </div>
            </div>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Completely bypasses all equalization and DSP stages. Delivers unaltered bit-identical master audio directly to output hardware.
          </p>
        </div>

        {/* Enhanced Studio Card */}
        <div
          onClick={() => handleSelectMode('enhanced')}
          className={`p-5 rounded-3xl border transition-all cursor-pointer flex flex-col justify-between gap-4 ${
            !isClean
              ? 'bg-aura-cyan/10 border-aura-cyan/50 shadow-lg ring-1 ring-aura-cyan/30'
              : 'bg-[#121318]/90 border-white/5 hover:border-white/10 hover:bg-white/[0.02]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-colors ${
                  !isClean ? 'bg-aura-cyan/20 text-aura-cyan border border-aura-cyan/40' : 'bg-white/5 text-zinc-400'
                }`}
              >
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Enhanced Studio</span>
                  {!isClean && <Check className="w-4 h-4 text-aura-cyan" />}
                </h4>
                <span className="text-[10px] font-mono uppercase tracking-wider text-aura-cyan font-bold">
                  Active DSP Processing
                </span>
              </div>
            </div>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Engages 5-band graphic equalization, parametric resonance shaping, bass enhancement, and 3D stereo soundstage width.
          </p>
        </div>
      </div>

      {/* Hero Acoustic Lab Launcher */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-aura-cyan/10 via-purple-500/10 to-transparent border border-aura-cyan/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-aura-cyan/15 border border-aura-cyan/30 text-aura-cyan flex items-center justify-center shrink-0">
            <Sliders className="w-6 h-6" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white">Full Acoustic Lab 2.0 Studio</h4>
            <p className="text-xs text-zinc-400 mt-0.5">
              Access the interactive 5-band EQ curve, parametric filters, and convolution reverb room simulator
            </p>
          </div>
        </div>

        <button
          onClick={() => setAudioLabOpen(true)}
          className="px-5 py-2.5 rounded-2xl bg-aura-cyan text-black font-mono font-bold text-xs flex items-center gap-2 shrink-0 hover:bg-aura-cyan/90 transition-all shadow-glow-cyan/20"
        >
          <Maximize2 className="w-4 h-4" />
          <span>Launch Studio</span>
        </button>
      </div>

      {/* Quick Tone Sliders */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-5 shadow-lg backdrop-blur-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Zap className="w-4 h-4 text-aura-cyan" />
            <span>Quick Studio Tone Controls</span>
          </div>
          <button
            onClick={resetToFlat}
            className="text-[11px] font-mono text-zinc-400 hover:text-white flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Flat</span>
          </button>
        </div>

        <div className="flex flex-col gap-5 pt-1">
          {/* Bass Boost */}
          <div className="flex flex-col gap-2 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-300">Bass Dynamic Boost:</span>
              <span className="text-aura-cyan font-bold">{settings.bassBoost.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min="0"
              max="12"
              step="0.5"
              value={settings.bassBoost}
              onChange={(e) => setBassBoost(parseFloat(e.target.value))}
              disabled={isClean}
              className="w-full accent-aura-cyan bg-zinc-800 rounded-lg h-2 cursor-pointer disabled:opacity-40"
            />
          </div>

          {/* Treble Boost */}
          <div className="flex flex-col gap-2 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-300">Treble Sparkle:</span>
              <span className="text-aura-cyan font-bold">{settings.treble.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min="-6"
              max="10"
              step="0.5"
              value={settings.treble}
              onChange={(e) => setTreble(parseFloat(e.target.value))}
              disabled={isClean}
              className="w-full accent-aura-cyan bg-zinc-800 rounded-lg h-2 cursor-pointer disabled:opacity-40"
            />
          </div>

          {/* Stereo Soundstage Width */}
          <div className="flex flex-col gap-2 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-300">Soundstage Width:</span>
              <span className="text-purple-300 font-bold">{Math.round((settings.stereoWidth ?? 1.0) * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.5"
              max="2.0"
              step="0.05"
              value={settings.stereoWidth ?? 1.0}
              onChange={(e) => setStereoWidth(parseFloat(e.target.value))}
              disabled={isClean}
              className="w-full accent-purple-400 bg-zinc-800 rounded-lg h-2 cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
