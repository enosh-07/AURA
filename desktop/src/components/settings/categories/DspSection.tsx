import React, { useState } from 'react';
import { useAudioLabStore, EQ_PRESETS } from '../../../stores/useAudioLabStore';
import { useAudioStore } from '../../../stores/useAudioStore';
import { useUIStore } from '../../../stores/useUIStore';
import { audioEngine } from '../../../audio/AudioEngine';
import {
  Sliders,
  Power,
  RotateCcw,
  Sparkles,
  Volume2,
  MoveHorizontal,
  Maximize2,
  ExternalLink,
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
  const setStereoPan = useAudioLabStore((state) => state.setStereoPan);
  const setStereoWidth = useAudioLabStore((state) => state.setStereoWidth);
  const applyPreset = useAudioLabStore((state) => state.applyPreset);
  const resetToFlat = useAudioLabStore((state) => state.resetToFlat);

  const setBitPerfectMode = useAudioStore((state) => state.setBitPerfectMode);
  const setAudioLabOpen = useUIStore((state) => state.setAudioLabOpen);

  const [confirmReset, setConfirmReset] = useState(false);

  const isClean = playbackMode === 'clean' || settings.isBypassed;
  const dspStatus = audioEngine.getDSPStatus();

  const handleSelectMode = (mode: 'clean' | 'enhanced') => {
    setPlaybackMode(mode);
    setBitPerfectMode(mode === 'clean');
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header with Mode Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
            Playback Fidelity & DSP Processing
          </h3>
          <p className="text-xs text-zinc-400 font-mono mt-0.5">
            Switch between pure uncolored bitstream reproduction and calibrated 64-bit studio enhancement
          </p>
        </div>

        {/* Master Clean / Enhanced Toggle */}
        <button
          onClick={toggleBypass}
          className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold transition-all border shrink-0 ${
            isClean
              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40 shadow-glow-cyan/10'
              : 'bg-aura-cyan/15 text-aura-cyan border-aura-cyan/40 shadow-glow-cyan/20'
          }`}
          title="Toggle between Clean / Original and Enhanced mode"
        >
          <Power className="w-3.5 h-3.5" />
          <span>{isClean ? 'CLEAN / ORIGINAL' : 'ENHANCED STUDIO'}</span>
        </button>
      </div>

      {/* Primary Mode Selector: Clean / Original vs Enhanced Studio */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Clean / Original Mode Card */}
        <div
          onClick={() => handleSelectMode('clean')}
          className={`p-5 rounded-2xl border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between gap-4 ${
            isClean
              ? 'bg-emerald-950/20 border-emerald-500/50 shadow-lg ring-1 ring-emerald-500/30'
              : 'bg-[#101012] border-white/5 hover:border-white/20 hover:bg-white/[0.02]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                  isClean ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-white/5 text-zinc-400'
                }`}
              >
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Clean / Original Mode</span>
                  {isClean && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                </h4>
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                  Bit-Perfect Pass-Through
                </span>
              </div>
            </div>
            <span
              className={`text-[9px] font-mono px-2 py-0.5 rounded-full border ${
                isClean
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-white/5 text-zinc-500 border-white/10'
              }`}
            >
              {isClean ? 'ACTIVE' : 'STANDBY'}
            </span>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Completely bypasses all 10-band equalization, parametric nodes, bass boost, treble air, stereo widening, convolution reverb, and dynamic compression. Delivers byte-accurate, uncolored PCM directly to the output device at unity gain.
          </p>

          <div className="flex items-center gap-3 pt-1 border-t border-white/5 text-[10px] font-mono text-zinc-500">
            <span>0 ms Latency</span>
            <span>•</span>
            <span>No Phase Shift</span>
            <span>•</span>
            <span>Unity Master Volume</span>
          </div>
        </div>

        {/* Enhanced Studio Mode Card */}
        <div
          onClick={() => handleSelectMode('enhanced')}
          className={`p-5 rounded-2xl border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between gap-4 ${
            !isClean
              ? 'bg-aura-cyan/10 border-aura-cyan/50 shadow-lg ring-1 ring-aura-cyan/30'
              : 'bg-[#101012] border-white/5 hover:border-white/20 hover:bg-white/[0.02]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                  !isClean ? 'bg-aura-cyan/20 text-aura-cyan border border-aura-cyan/40' : 'bg-white/5 text-zinc-400'
                }`}
              >
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Enhanced Mode</span>
                  {!isClean && <Check className="w-3.5 h-3.5 text-aura-cyan" />}
                </h4>
                <span className="text-[10px] font-mono uppercase tracking-wider text-aura-cyan font-bold">
                  Acoustic Laboratory 2.0
                </span>
              </div>
            </div>
            <span
              className={`text-[9px] font-mono px-2 py-0.5 rounded-full border ${
                !isClean
                  ? 'bg-aura-cyan/20 text-aura-cyan border-aura-cyan/40'
                  : 'bg-white/5 text-zinc-500 border-white/10'
              }`}
            >
              {!isClean ? 'ACTIVE' : 'STANDBY'}
            </span>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Routes audio through the multi-stage 64-bit Web Audio studio graph. Enables precision 10-band graphic & 5-band parametric filters, harmonic low-frequency warmth, stereo soundstage expansion, and peak limiting protection.
          </p>

          <div className="flex items-center gap-3 pt-1 border-t border-white/5 text-[10px] font-mono text-zinc-500">
            <span>64-bit Processing</span>
            <span>•</span>
            <span>Calibrated Presets</span>
            <span>•</span>
            <span>Brickwall Limiter</span>
          </div>
        </div>
      </div>

      {/* Group 1: Full Acoustic Laboratory 2.0 Studio Banner */}
      <div className="p-4 bg-gradient-to-r from-aura-cyan/15 via-zinc-900 to-aura-violet/15 border border-aura-cyan/30 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-aura-cyan/20 border border-aura-cyan/40 flex items-center justify-center text-aura-cyan shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2 font-mono">
              Acoustic Laboratory 2.0 DSP Studio
              <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-aura-cyan/20 text-aura-cyan font-bold border border-aura-cyan/30">
                Full Studio
              </span>
            </h4>
            <p className="text-xs text-zinc-400 mt-0.5">
              Launch the full studio modal with interactive parametric curves, 10-band precision faders, and convolution reverb.
            </p>
          </div>
        </div>

        <button
          onClick={() => setAudioLabOpen(true)}
          className="px-4 py-2 rounded-xl bg-aura-cyan text-black font-bold text-xs font-mono flex items-center gap-2 hover:bg-cyan-300 transition-colors shrink-0 shadow-glow-cyan/20"
        >
          <span>Open Full Studio</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Group 2: Equalizer Presets Quick Selector */}
      <div className={`bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3 transition-opacity ${isClean ? 'opacity-50' : 'opacity-100'}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Sparkles className="w-4 h-4 text-aura-cyan" />
            <span>Equalizer Preset Profiles</span>
          </div>
          <span className="text-xs font-mono text-aura-cyan font-bold">
            Active: {settings.preset}
          </span>
        </div>
        {isClean && (
          <p className="text-[11px] text-amber-400 font-mono">
            * Currently in Clean Mode. Selecting a preset will switch to Enhanced Mode.
          </p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
          {EQ_PRESETS.map((preset) => {
            const isSelected = !isClean && settings.preset === preset.name;
            return (
              <button
                key={preset.name}
                onClick={() => {
                  if (isClean) handleSelectMode('enhanced');
                  applyPreset(preset.name);
                }}
                className={`p-2.5 rounded-xl border text-left transition-all flex flex-col gap-0.5 ${
                  isSelected
                    ? 'bg-aura-cyan/15 text-aura-cyan border-aura-cyan/50 font-bold shadow-glow-cyan/20'
                    : 'bg-white/[0.02] text-zinc-300 border-white/5 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <span className="text-xs font-mono truncate">{preset.name}</span>
                <span className="text-[10px] text-zinc-500 font-sans truncate">{preset.category}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Group 3: Quick Harmonic & Spatial Controls */}
      <div className={`bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-4 transition-opacity ${isClean ? 'opacity-50' : 'opacity-100'}`}>
        <div className="flex items-center justify-between border-b border-white/5 pb-3">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Volume2 className="w-4 h-4 text-aura-emerald" />
            <span>Harmonic & Spatial Modifiers</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">REAL-TIME WEB AUDIO BIQUAD FILTERS</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Bass Boost */}
          <div className="flex flex-col gap-1.5 p-3 bg-zinc-900/50 rounded-xl border border-white/5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-300 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-aura-cyan" /> Sub-Bass Punch
              </span>
              <span className="text-aura-cyan font-bold">+{settings.bassBoost.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              step={0.5}
              value={settings.bassBoost}
              onChange={(e) => {
                if (isClean) handleSelectMode('enhanced');
                setBassBoost(parseFloat(e.target.value));
              }}
              className="w-full accent-aura-cyan cursor-pointer"
            />
          </div>

          {/* Treble Air */}
          <div className="flex flex-col gap-1.5 p-3 bg-zinc-900/50 rounded-xl border border-white/5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-aura-violet" /> Treble Air 12k
              </span>
              <span className="text-aura-violet font-bold">
                {settings.treble > 0 ? `+${settings.treble.toFixed(1)}` : settings.treble.toFixed(1)} dB
              </span>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={settings.treble}
              onChange={(e) => {
                if (isClean) handleSelectMode('enhanced');
                setTreble(parseFloat(e.target.value));
              }}
              className="w-full accent-aura-violet cursor-pointer"
            />
          </div>

          {/* Stereo Balance */}
          <div className="flex flex-col gap-1.5 p-3 bg-zinc-900/50 rounded-xl border border-white/5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-300 flex items-center gap-1.5">
                <MoveHorizontal className="w-3.5 h-3.5 text-aura-emerald" /> Stereo Pan
              </span>
              <span className="text-aura-emerald font-bold">
                {settings.stereoPan === 0
                  ? 'Center'
                  : settings.stereoPan < 0
                  ? `${Math.abs(Math.round(settings.stereoPan * 100))}% L`
                  : `${Math.round(settings.stereoPan * 100)}% R`}
              </span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={settings.stereoPan}
              onChange={(e) => {
                if (isClean) handleSelectMode('enhanced');
                setStereoPan(parseFloat(e.target.value));
              }}
              className="w-full accent-emerald-400 cursor-pointer"
            />
          </div>

          {/* Stereo Width */}
          <div className="flex flex-col gap-1.5 p-3 bg-zinc-900/50 rounded-xl border border-white/5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-300 flex items-center gap-1.5">
                <Maximize2 className="w-3.5 h-3.5 text-amber-400" /> Soundstage Width
              </span>
              <span className="text-amber-400 font-bold">
                {Math.round((settings.stereoWidth ?? 1.0) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2.0}
              step={0.05}
              value={settings.stereoWidth ?? 1.0}
              onChange={(e) => {
                if (isClean) handleSelectMode('enhanced');
                setStereoWidth(parseFloat(e.target.value));
              }}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Group 4: Reset Controls */}
      <div className="flex items-center justify-between p-4 bg-zinc-900/30 rounded-2xl border border-white/5">
        <div>
          <h4 className="text-xs font-bold text-white font-mono">Reset Acoustic Parameters</h4>
          <p className="text-[11px] text-zinc-500">Restore all frequency bands and soundstage modifiers to flat reference.</p>
        </div>

        {confirmReset ? (
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                resetToFlat();
                setConfirmReset(false);
              }}
              className="px-3 py-1.5 bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-mono font-bold hover:bg-red-500/30 transition-colors"
            >
              Confirm Reset
            </button>
            <button
              onClick={() => setConfirmReset(false)}
              className="px-3 py-1.5 bg-zinc-800 text-zinc-400 rounded-xl text-xs font-mono hover:text-white"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmReset(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white rounded-xl text-xs font-mono transition-colors border border-white/5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Flat Reference</span>
          </button>
        )}
      </div>
    </div>
  );
};
