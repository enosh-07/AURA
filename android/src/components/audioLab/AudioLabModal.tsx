import React, { useState, useEffect } from 'react';
import {
  useAudioLabStore,
  SIMPLE_PRESETS,
  IntensityLevel,
  DEFAULT_PARAMETRIC_NODES,
} from '../../stores/useAudioLabStore';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import {
  Sliders,
  X,
  Power,
  RotateCcw,
  Sparkles,
  Volume2,
  Mic2,
  Disc3,
  Layers,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  Check,
  SlidersHorizontal,
  Bookmark,
  Trash2,
  Edit2,
  Plus,
} from 'lucide-react';
import { GraphicEQSliders } from './GraphicEQSliders';
import { StudioDiagnosticsBar } from './StudioDiagnosticsBar';
import { SpectrumAnalyzerScreen } from './SpectrumAnalyzerScreen';
import { ParametricNodeControls } from './ParametricNodeControls';
import { DspEffectsSection } from './DspEffectsSection';

export const AudioLabModal: React.FC = () => {
  const isAudioLabOpen = useUIStore((state) => state.isAudioLabOpen);
  const setAudioLabOpen = useUIStore((state) => state.setAudioLabOpen);
  const currentTrack = useAudioStore((state) => state.currentTrack);

  const settings = useAudioLabStore((state) => state.settings);
  const isSimpleMode = useAudioLabStore((state) => state.isSimpleMode);
  const intensity = useAudioLabStore((state) => state.intensity);
  const customPresets = useAudioLabStore((state) => state.customPresets);
  const activeSlot = useAudioLabStore((state) => state.abState.activeSlot);
  const nativeStatus = useAudioLabStore((state) => state.nativeStatus);
  const refreshNativeStatus = useAudioLabStore((state) => state.refreshNativeStatus);

  // Store actions
  const setIsSimpleMode = useAudioLabStore((state) => state.setIsSimpleMode);
  const setIntensity = useAudioLabStore((state) => state.setIntensity);
  const applySimplePreset = useAudioLabStore((state) => state.applySimplePreset);
  const resetToOriginal = useAudioLabStore((state) => state.resetToOriginal);
  const toggleMaster = useAudioLabStore((state) => state.toggleMaster);

  // Advanced mode actions
  const setBandGain = useAudioLabStore((state) => state.setBandGain);
  const setBassBoost = useAudioLabStore((state) => state.setBassBoost);
  const setMidrange = useAudioLabStore((state) => state.setMidrange);
  const setTreble = useAudioLabStore((state) => state.setTreble);
  const setPreampGain = useAudioLabStore((state) => state.setPreampGain);
  const setLimiterEnabled = useAudioLabStore((state) => state.setLimiterEnabled);
  const setEqMode = useAudioLabStore((state) => state.setEqMode);
  const setParametricNode = useAudioLabStore((state) => state.setParametricNode);
  const toggleAB = useAudioLabStore((state) => state.toggleAB);
  const copyCurrentToB = useAudioLabStore((state) => state.copyCurrentToB);
  const saveCustomPreset = useAudioLabStore((state) => state.saveCustomPreset);
  const renameCustomPreset = useAudioLabStore((state) => state.renameCustomPreset);
  const deleteCustomPreset = useAudioLabStore((state) => state.deleteCustomPreset);

  const [selectedParametricNodeIdx, setSelectedParametricNodeIdx] = useState(0);
  const [newPresetName, setNewPresetName] = useState('');
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [editingPresetName, setEditingPresetName] = useState<string | null>(null);
  const [editInputValue, setEditInputValue] = useState('');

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

  useEffect(() => {
    if (isAudioLabOpen) {
      refreshNativeStatus?.();
    }
  }, [isAudioLabOpen, refreshNativeStatus]);

  if (!isAudioLabOpen) return null;

  const activePresetName = settings.preset || 'Original';
  const isMasterEnabled = !settings.isBypassed;

  // Icon mapping for Simple Presets
  const getPresetIcon = (id: string) => {
    switch (id) {
      case 'original':
        return <RotateCcw className="w-5 h-5" />;
      case 'aura-signature':
        return <Sparkles className="w-5 h-5 text-aura-cyan" />;
      case 'deep-bass':
        return <Volume2 className="w-5 h-5 text-emerald-400" />;
      case 'vocal-clarity':
        return <Mic2 className="w-5 h-5 text-amber-400" />;
      case 'instrument-detail':
        return <Disc3 className="w-5 h-5 text-purple-400" />;
      case 'immersive':
        return <Layers className="w-5 h-5 text-[#00e5ff]" />;
      default:
        return <Sliders className="w-5 h-5" />;
    }
  };

  const handleSavePresetSubmit = async () => {
    if (newPresetName.trim()) {
      await saveCustomPreset(newPresetName.trim());
      setNewPresetName('');
      setShowSaveDialog(false);
    }
  };

  const handleRenameSubmit = async (oldName: string) => {
    if (editInputValue.trim()) {
      await renameCustomPreset(oldName, editInputValue.trim());
      setEditingPresetName(null);
      setEditInputValue('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-xl animate-in fade-in duration-200 select-none"
      onClick={() => setAudioLabOpen(false)}
    >
      <div
        className="relative w-full max-w-2xl min-w-0 max-h-[92vh] overflow-y-auto overflow-x-hidden bg-[#0c0d12] border border-white/10 rounded-3xl p-4 sm:p-6 shadow-2xl flex flex-col gap-4 text-white scrollbar-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ============================================================ */}
        {/* HEADER: Title, Mode Toggle, Master Enable/Bypass, Close       */}
        {/* ============================================================ */}
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#00e5ff]/20 to-purple-500/20 border border-[#00e5ff]/30 flex items-center justify-center text-[#00e5ff] shadow-[0_0_15px_rgba(0,229,255,0.15)]">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">Equalizer & Audio Lab</h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-300">
                  {isSimpleMode ? 'Simple' : 'Advanced Studio'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {currentTrack ? `${currentTrack.title} — ${currentTrack.artist}` : 'Audio Fidelity Engine'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Master EQ Power Toggle */}
            <button
              onClick={() => toggleMaster()}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                isMasterEnabled
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                  : 'bg-white/5 text-slate-400 border-white/10 hover:text-white'
              }`}
              title={isMasterEnabled ? 'Equalizer is active' : 'Equalizer is bypassed'}
            >
              <Power className={`w-3.5 h-3.5 ${isMasterEnabled ? 'text-emerald-400' : 'text-slate-500'}`} />
              <span>{isMasterEnabled ? 'EQ On' : 'Bypassed'}</span>
            </button>

            {/* Mode Switcher Button */}
            <button
              onClick={() => setIsSimpleMode(!isSimpleMode)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white text-xs font-semibold border border-white/10 transition-all active:scale-95"
              title={isSimpleMode ? 'Switch to Advanced Mode' : 'Switch to Simple Mode'}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#00e5ff]" />
              <span className="hidden sm:inline">{isSimpleMode ? 'Advanced' : 'Simple'}</span>
            </button>

            {/* Close Button */}
            <button
              onClick={() => setAudioLabOpen(false)}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Hardware DSP Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-[11px] font-mono">
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${isMasterEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
            <span className={isMasterEnabled ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
              {isMasterEnabled
                ? `Hardware DSP Active • ExoPlayer Session #${nativeStatus?.audioSessionId || 101}`
                : 'Bit-Perfect Bypass • Direct Clean Stream'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {(nativeStatus?.spatialBinauralActive || activePresetName === 'Immersive') && isMasterEnabled && (
              <span className="px-2 py-0.5 rounded-md bg-[#00e5ff]/15 border border-[#00e5ff]/30 text-[#00e5ff] text-[10px] font-bold">
                Binaural 3D Spatial
              </span>
            )}
            {nativeStatus?.clippingPreventionActive && isMasterEnabled && (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px]">
                Headroom Safe (-{nativeStatus.headroomCompensationDb.toFixed(1)}dB)
              </span>
            )}
            <span className="px-2 py-0.5 rounded-md bg-white/5 text-slate-300 text-[10px]">
              {isMasterEnabled ? `Intensity: ${intensity.toUpperCase()}` : 'BYPASS'}
            </span>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 1. SIMPLE MODE (DEFAULT)                                     */}
        {/* ============================================================ */}
        {isSimpleMode ? (
          <div className="flex flex-col gap-4 animate-in fade-in duration-200">
            {/* Presets Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {SIMPLE_PRESETS.map((preset) => {
                const isActive = activePresetName.toLowerCase() === preset.name.toLowerCase();

                return (
                  <button
                    key={preset.id}
                    onClick={() => applySimplePreset(preset.name)}
                    className={`relative flex flex-col p-3 rounded-2xl border text-left transition-all active:scale-[0.98] ${
                      isActive
                        ? 'bg-[var(--aura-accent,#00e5ff)]/10 border-[var(--aura-accent,#00e5ff)]/50 shadow-[0_0_20px_rgba(0,229,255,0.15)]'
                        : 'bg-[#121319] border-white/[0.08] hover:bg-[#181a24] hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1.5">
                      <div
                        className={`p-2 rounded-xl ${
                          isActive ? 'bg-[#00e5ff]/20 text-[#00e5ff]' : 'bg-white/5 text-slate-400'
                        }`}
                      >
                        {getPresetIcon(preset.id)}
                      </div>
                      <span
                        className={`text-[9px] font-mono px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${
                          isActive
                            ? 'bg-[#00e5ff]/20 text-[#00e5ff]'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        {preset.badge}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <h4 className={`text-sm font-bold truncate ${isActive ? 'text-white' : 'text-slate-200'}`}>
                        {preset.name}
                      </h4>
                      {isActive && <Check className="w-3.5 h-3.5 text-[#00e5ff] shrink-0" />}
                    </div>

                    <p className="text-[11px] text-slate-400 line-clamp-2 mt-1 leading-snug">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Intensity Control */}
            <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-white">Preset Intensity</span>
                  <p className="text-[10px] text-slate-400">
                    Adjusts the depth and strength of the active preset curve
                  </p>
                </div>
                <span className="text-[11px] font-mono uppercase text-[#00e5ff] font-bold">
                  {intensity}
                </span>
              </div>

              {/* Segmented Intensity Selector */}
              <div className="grid grid-cols-3 gap-1.5 bg-black/40 p-1 rounded-xl border border-white/5">
                {(['low', 'balanced', 'high'] as IntensityLevel[]).map((level) => {
                  const isSelected = intensity === level;
                  const label =
                    level === 'low'
                      ? 'Low (50%)'
                      : level === 'balanced'
                      ? 'Balanced (100%)'
                      : 'High (140%)';

                  return (
                    <button
                      key={level}
                      onClick={() => setIntensity(level)}
                      className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        isSelected
                          ? 'bg-[#00e5ff] text-black font-bold shadow-[0_0_12px_rgba(0,229,255,0.3)]'
                          : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Utility Row */}
            <div className="flex items-center justify-between pt-1">
              <button
                onClick={resetToOriginal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-medium border border-white/10 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                <span>Reset to Original</span>
              </button>

              <button
                onClick={() => setIsSimpleMode(false)}
                className="flex items-center gap-1 text-xs text-[#00e5ff] hover:underline font-medium"
              >
                <span>Switch to 10-Band Graphic EQ</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          /* ============================================================ */
          /* 2. ADVANCED MODE (AUDIOPHILE / 10-BAND EQ / PREAMP)          */
          /* ============================================================ */
          <div className="flex flex-col gap-4 animate-in fade-in duration-200">
            {/* Back to Simple Mode Pill & Mode Options */}
            <div className="flex items-center justify-between">
              <button
                onClick={() => setIsSimpleMode(true)}
                className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-medium border border-white/10 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5 text-[#00e5ff]" />
                <span>Back to Simple Mode</span>
              </button>

              {/* A/B Comparison Toggle */}
              <div className="flex items-center gap-1 bg-black/40 p-0.5 rounded-xl border border-white/10 text-xs font-mono">
                <button
                  onClick={toggleAB}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                    activeSlot === 'A' ? 'bg-[#00e5ff] text-black' : 'text-slate-400'
                  }`}
                >
                  Slot A
                </button>
                <button
                  onClick={toggleAB}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                    activeSlot === 'B' ? 'bg-[#00e5ff] text-black' : 'text-slate-400'
                  }`}
                >
                  Slot B
                </button>
                <button
                  onClick={copyCurrentToB}
                  className="px-2 py-1 text-[10px] text-slate-400 hover:text-white"
                  title="Copy current curve to Slot B"
                >
                  Copy A→B
                </button>
              </div>
            </div>

            {/* 10-Band Graphic EQ Sliders */}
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

            {/* Macro Controls: Bass, Midrange, Treble */}
            <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-3">
              <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Macro Tone Controls
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Bass Boost */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">Bass Boost</span>
                    <span className="font-mono text-[#00e5ff]">+{settings.bassBoost.toFixed(1)} dB</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={0.5}
                    value={settings.bassBoost}
                    onChange={(e) => setBassBoost(parseFloat(e.target.value))}
                    className="w-full accent-[#00e5ff] cursor-pointer"
                  />
                </div>

                {/* Midrange Presence */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">Midrange</span>
                    <span className="font-mono text-[#00e5ff]">
                      {(settings.midrange ?? 0) > 0 ? `+${(settings.midrange ?? 0).toFixed(1)}` : (settings.midrange ?? 0).toFixed(1)} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={settings.midrange ?? 0}
                    onChange={(e) => setMidrange(parseFloat(e.target.value))}
                    className="w-full accent-[#00e5ff] cursor-pointer"
                  />
                </div>

                {/* Treble Air */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">Treble</span>
                    <span className="font-mono text-[#00e5ff]">
                      {settings.treble > 0 ? `+${settings.treble.toFixed(1)}` : settings.treble.toFixed(1)} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={settings.treble}
                    onChange={(e) => setTreble(parseFloat(e.target.value))}
                    className="w-full accent-[#00e5ff] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Preamp & Clipping Protection */}
            <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                    Preamp & Clipping Protection
                  </span>
                  <p className="text-[10px] text-slate-400">
                    Controls digital headroom and prevents inter-sample peak distortion
                  </p>
                </div>
                {/* Limiter Toggle */}
                <button
                  onClick={() => setLimiterEnabled(!settings.limiterEnabled)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-semibold transition-all border ${
                    settings.limiterEnabled !== false
                      ? 'bg-[#00e5ff]/15 text-[#00e5ff] border-[#00e5ff]/40 shadow-sm'
                      : 'bg-white/5 text-slate-400 border-white/10'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{settings.limiterEnabled !== false ? 'Limiter Active' : 'Limiter Off'}</span>
                </button>
              </div>

              {/* Preamp Slider */}
              <div className="flex flex-col gap-1.5 pt-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Preamp Gain</span>
                  <span className="font-mono text-[#00e5ff]">
                    {(settings.preampGain ?? 0) > 0
                      ? `+${(settings.preampGain ?? 0).toFixed(1)}`
                      : (settings.preampGain ?? 0).toFixed(1)}{' '}
                    dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={settings.preampGain ?? 0}
                  onChange={(e) => setPreampGain(parseFloat(e.target.value))}
                  className="w-full accent-[#00e5ff] cursor-pointer"
                />
              </div>
            </div>

            {/* Custom User Presets Section */}
            <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                  Custom User Presets
                </span>
                <button
                  onClick={() => setShowSaveDialog(!showSaveDialog)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00e5ff]/15 text-[#00e5ff] text-xs font-semibold hover:bg-[#00e5ff]/25 transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Current Curve</span>
                </button>
              </div>

              {/* Save Input Modal */}
              {showSaveDialog && (
                <div className="flex items-center gap-2 p-2 rounded-xl bg-black/60 border border-[#00e5ff]/30 animate-in fade-in duration-150">
                  <input
                    type="text"
                    placeholder="Enter preset name..."
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    className="flex-1 bg-transparent text-xs text-white placeholder-slate-500 outline-none px-2"
                  />
                  <button
                    onClick={handleSavePresetSubmit}
                    className="px-3 py-1 rounded-lg bg-[#00e5ff] text-black text-xs font-bold hover:bg-[#00e5ff]/90"
                  >
                    Save
                  </button>
                  <button
                    onClick={() => setShowSaveDialog(false)}
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Custom Presets List */}
              {customPresets.length === 0 ? (
                <p className="text-[11px] text-slate-500 italic">No custom presets saved yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {customPresets.map((preset) => {
                    const isEditing = editingPresetName === preset.name;
                    const isCurrent = settings.preset === preset.name;

                    if (isEditing) {
                      return (
                        <div
                          key={preset.name}
                          className="flex items-center gap-1.5 p-1 rounded-xl bg-black/80 border border-white/20"
                        >
                          <input
                            type="text"
                            value={editInputValue}
                            onChange={(e) => setEditInputValue(e.target.value)}
                            className="bg-transparent text-xs text-white outline-none px-1.5 w-24"
                          />
                          <button
                            onClick={() => handleRenameSubmit(preset.name)}
                            className="text-emerald-400 hover:text-emerald-300 p-0.5"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingPresetName(null)}
                            className="text-slate-400 hover:text-white p-0.5"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={preset.name}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs transition-all ${
                          isCurrent
                            ? 'bg-[#00e5ff]/15 border-[#00e5ff]/40 text-white font-bold'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <button
                          onClick={() => useAudioLabStore.getState().applyPreset(preset.name)}
                          className="truncate max-w-[120px]"
                        >
                          {preset.name}
                        </button>
                        <button
                          onClick={() => {
                            setEditingPresetName(preset.name);
                            setEditInputValue(preset.name);
                          }}
                          className="text-slate-400 hover:text-white p-0.5"
                          title="Rename preset"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => deleteCustomPreset(preset.id, preset.name)}
                          className="text-slate-400 hover:text-rose-400 p-0.5"
                          title="Delete preset"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Diagnostics Telemetry Bar */}
            <StudioDiagnosticsBar isBypassed={settings.isBypassed} />
          </div>
        )}
      </div>
    </div>
  );
};
