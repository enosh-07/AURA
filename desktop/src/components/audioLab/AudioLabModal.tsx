import React, { useState, useEffect } from 'react';
import { useAudioLabStore, DEFAULT_PARAMETRIC_NODES } from '../../stores/useAudioLabStore';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import {
  Sliders,
  X,
  Power,
  Music,
  Activity,
  Layers,
  Cloud,
} from 'lucide-react';
import { SpectrumAnalyzerScreen } from './SpectrumAnalyzerScreen';
import { ParametricNodeControls } from './ParametricNodeControls';
import { GraphicEQSliders } from './GraphicEQSliders';
import { DspEffectsSection } from './DspEffectsSection';
import { StudioDiagnosticsBar } from './StudioDiagnosticsBar';
import { PresetManagerBar } from './PresetManagerBar';

export const AudioLabModal: React.FC = () => {
  const isAudioLabOpen = useUIStore((state) => state.isAudioLabOpen);
  const setAudioLabOpen = useUIStore((state) => state.setAudioLabOpen);
  const currentTrack = useAudioStore((state) => state.currentTrack);

  const settings = useAudioLabStore((state) => state.settings);
  const customPresets = useAudioLabStore((state) => state.customPresets);
  const activeSlot = useAudioLabStore((state) => state.abState.activeSlot);

  // Store actions
  const setEqMode = useAudioLabStore((state) => state.setEqMode);
  const setBandGain = useAudioLabStore((state) => state.setBandGain);
  const setParametricNode = useAudioLabStore((state) => state.setParametricNode);
  const setBassBoost = useAudioLabStore((state) => state.setBassBoost);
  const setTreble = useAudioLabStore((state) => state.setTreble);
  const setStereoPan = useAudioLabStore((state) => state.setStereoPan);
  const setStereoWidth = useAudioLabStore((state) => state.setStereoWidth);
  const setReverbLevel = useAudioLabStore((state) => state.setReverbLevel);
  const setReverbSize = useAudioLabStore((state) => state.setReverbSize);
  const setCompressor = useAudioLabStore((state) => state.setCompressor);
  const setLimiterEnabled = useAudioLabStore((state) => state.setLimiterEnabled);
  const toggleBypass = useAudioLabStore((state) => state.toggleBypass);
  const toggleAB = useAudioLabStore((state) => state.toggleAB);
  const copyCurrentToB = useAudioLabStore((state) => state.copyCurrentToB);
  const applyPreset = useAudioLabStore((state) => state.applyPreset);
  const resetToFlat = useAudioLabStore((state) => state.resetToFlat);
  const loadCloudPresets = useAudioLabStore((state) => state.loadCloudPresets);
  const saveCustomPreset = useAudioLabStore((state) => state.saveCustomPreset);
  const deleteCustomPreset = useAudioLabStore((state) => state.deleteCustomPreset);

  const [selectedParametricNodeIdx, setSelectedParametricNodeIdx] = useState(0);

  useEffect(() => {
    if (isAudioLabOpen) {
      loadCloudPresets();
    }
  }, [isAudioLabOpen, loadCloudPresets]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isAudioLabOpen) {
        setAudioLabOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAudioLabOpen, setAudioLabOpen]);

  if (!isAudioLabOpen) return null;

  const currentEqMode = settings.eqMode || 'graphic';
  const currentParametricNodes = settings.parametricNodes || DEFAULT_PARAMETRIC_NODES;
  const currentCompressor = settings.compressor || {
    enabled: false,
    threshold: -20,
    ratio: 3.0,
    attack: 0.015,
    release: 0.25,
    knee: 10,
    makeupGain: 0,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-xl animate-in fade-in duration-200"
      onClick={() => setAudioLabOpen(false)}
    >
      <div
        className="relative w-full max-w-6xl max-h-[94vh] overflow-y-auto bg-[#0a0a0c] border border-white/10 rounded-3xl p-4 sm:p-6 shadow-2xl flex flex-col gap-5 text-white scrollbar-thin select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ============================================================ */}
        {/* TOP BAR: Studio Brand, Current Track, EQ Mode, Master Bypass */}
        {/* ============================================================ */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          {/* Brand & Studio Title */}
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-aura-cyan/25 to-aura-violet/20 border border-aura-cyan/40 flex items-center justify-center text-aura-cyan shadow-glow-cyan/20">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white flex items-center gap-2">
                  AURA Acoustic Laboratory
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-gradient-to-r from-aura-cyan/20 to-aura-violet/20 text-aura-cyan border border-aura-cyan/30">
                    DSP Studio 2.0
                  </span>
                </h2>
                <span className="hidden md:flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-zinc-400 border border-white/5">
                  <Cloud className="w-3 h-3 text-aura-cyan" /> Cloud Synced
                </span>
              </div>
              <p className="text-xs text-zinc-400 font-mono mt-0.5">
                Precision 64-bit Audio DSP Architecture • Real-Time Spectrum & Dynamics
              </p>
            </div>
          </div>

          {/* Current Track Info */}
          {currentTrack && (
            <div className="hidden lg:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/[0.03] border border-white/5 max-w-xs truncate">
              <Music className="w-4 h-4 text-aura-cyan flex-shrink-0" />
              <div className="truncate text-left">
                <div className="text-xs font-semibold text-white truncate">{currentTrack.title}</div>
                <div className="text-[10px] text-zinc-400 truncate font-mono">
                  {currentTrack.artist} {currentTrack.codec ? `• ${currentTrack.codec.toUpperCase()}` : ''}
                </div>
              </div>
            </div>
          )}

          {/* Header Action Controls */}
          <div className="flex items-center gap-2.5">
            {/* EQ Mode Switcher */}
            <div className="flex items-center rounded-xl bg-zinc-900 border border-white/10 p-0.5">
              <button
                onClick={() => setEqMode('parametric')}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-medium flex items-center gap-1.5 transition-all ${
                  currentEqMode === 'parametric'
                    ? 'bg-aura-cyan text-black font-bold shadow-glow-cyan/30'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Parametric EQ with draggable frequency nodes"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Parametric</span>
              </button>
              <button
                onClick={() => setEqMode('graphic')}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-medium flex items-center gap-1.5 transition-all ${
                  currentEqMode === 'graphic'
                    ? 'bg-aura-cyan text-black font-bold shadow-glow-cyan/30'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="10-Band Graphic Equalizer Faders"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>10-Band EQ</span>
              </button>
            </div>

            {/* Master DSP Bypass */}
            <button
              onClick={toggleBypass}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all border ${
                !settings.isBypassed
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40 shadow-glow-cyan/10'
                  : 'bg-red-500/15 text-red-400 border-red-500/40 shadow-glow-red/20'
              }`}
              title={settings.isBypassed ? 'DSP is bypassed (flat audio)' : 'DSP processing active'}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{settings.isBypassed ? 'DSP BYPASS' : 'DSP ACTIVE'}</span>
            </button>

            {/* Close Studio Button */}
            <button
              onClick={() => setAudioLabOpen(false)}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
              title="Close Acoustic Laboratory"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ============================================================ */}
        {/* PRESET MANAGER BAR: Presets, Categories, A/B Audition, Save */}
        {/* ============================================================ */}
        <PresetManagerBar
          currentPresetName={settings.preset}
          customPresets={customPresets}
          activeSlot={activeSlot}
          onApplyPreset={applyPreset}
          onToggleAB={toggleAB}
          onCopyToB={copyCurrentToB}
          onResetToFlat={resetToFlat}
          onSaveCustomPreset={saveCustomPreset}
          onDeleteCustomPreset={deleteCustomPreset}
          isBypassed={settings.isBypassed}
        />

        {/* ============================================================ */}
        {/* SPECTRUM ANALYZER & FREQUENCY RESPONSE GRAPH */}
        {/* ============================================================ */}
        <div className="flex flex-col gap-2">
          <SpectrumAnalyzerScreen
            eqMode={currentEqMode}
            parametricNodes={currentParametricNodes}
            onUpdateParametricNode={setParametricNode}
            selectedNodeIndex={selectedParametricNodeIdx}
            onSelectNodeIndex={setSelectedParametricNodeIdx}
            isBypassed={settings.isBypassed}
          />
        </div>

        {/* ============================================================ */}
        {/* EQUALIZER CONTROLS: Parametric Nodes Strip OR 10-Band Sliders */}
        {/* ============================================================ */}
        {currentEqMode === 'parametric' ? (
          <ParametricNodeControls
            nodes={currentParametricNodes}
            selectedIndex={selectedParametricNodeIdx}
            onSelectIndex={setSelectedParametricNodeIdx}
            onUpdateNode={setParametricNode}
          />
        ) : (
          <GraphicEQSliders
            bands={settings.bands}
            onBandChange={setBandGain}
            onResetBands={() => {
              for (let i = 0; i < 10; i++) {
                setBandGain(i, 0);
              }
            }}
            isBypassed={settings.isBypassed}
          />
        )}

        {/* ============================================================ */}
        {/* DSP EFFECTS & DYNAMICS (Bass, Treble, Pan, Width, Reverb, Comp) */}
        {/* ============================================================ */}
        <DspEffectsSection
          bassBoost={settings.bassBoost}
          onBassBoostChange={setBassBoost}
          treble={settings.treble}
          onTrebleChange={setTreble}
          stereoPan={settings.stereoPan}
          onStereoPanChange={setStereoPan}
          stereoWidth={settings.stereoWidth ?? 1.0}
          onStereoWidthChange={setStereoWidth}
          reverbLevel={settings.reverbLevel}
          onReverbLevelChange={setReverbLevel}
          reverbSize={settings.reverbSize ?? 1.5}
          onReverbSizeChange={setReverbSize}
          compressor={currentCompressor}
          onCompressorChange={setCompressor}
          limiterEnabled={settings.limiterEnabled ?? true}
          onLimiterToggle={setLimiterEnabled}
          isBypassed={settings.isBypassed}
        />

        {/* ============================================================ */}
        {/* STUDIO DIAGNOSTICS & TELEMETRY (Peak, RMS, Clipping, Decoder) */}
        {/* ============================================================ */}
        <StudioDiagnosticsBar isBypassed={settings.isBypassed} />
      </div>
    </div>
  );
};
