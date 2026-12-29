import React, { useEffect } from 'react';
import {
  useAudioLabStore,
  EQ_PRESETS,
} from '../../stores/useAudioLabStore';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import {
  Sliders,
  X,
  Power,
  RotateCcw,
  Check,
  Activity,
} from 'lucide-react';
import { GraphicEQSliders } from './GraphicEQSliders';
import { haptic } from '../../services/hapticService';

export const AudioLabModal: React.FC = () => {
  const isAudioLabOpen = useUIStore((state) => state.isAudioLabOpen);
  const setAudioLabOpen = useUIStore((state) => state.setAudioLabOpen);
  const currentTrack = useAudioStore((state) => state.currentTrack);

  const settings = useAudioLabStore((state) => state.settings);
  const nativeStatus = useAudioLabStore((state) => state.nativeStatus);
  const refreshNativeStatus = useAudioLabStore((state) => state.refreshNativeStatus);

  // Store actions
  const setBandGain = useAudioLabStore((state) => state.setBandGain);
  const setBassBoost = useAudioLabStore((state) => state.setBassBoost);
  const setPreampGain = useAudioLabStore((state) => state.setPreampGain);
  const applyPreset = useAudioLabStore((state) => state.applyPreset);
  const resetToFlat = useAudioLabStore((state) => state.resetToFlat);
  const toggleMaster = useAudioLabStore((state) => state.toggleMaster);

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

  const isMasterEnabled = !settings.isBypassed;
  const activePresetName = settings.preset || 'Normal';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-xl animate-in fade-in duration-200 select-none"
      onClick={() => setAudioLabOpen(false)}
    >
      <div
        className="relative w-full max-w-2xl min-w-0 max-h-[92vh] overflow-y-auto overflow-x-hidden bg-[#0c0d14] border border-white/10 rounded-3xl p-4 sm:p-6 shadow-2xl flex flex-col gap-4 text-white scrollbar-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ============================================================ */}
        {/* 1. HEADER: Title, Power Switch, Close Button                */}
        {/* ============================================================ */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-2xl bg-[var(--aura-accent,#00e5ff)]/15 border border-[var(--aura-accent,#00e5ff)]/30 flex items-center justify-center text-[var(--aura-accent,#00e5ff)] shadow-[0_0_15px_rgba(0,229,255,0.15)]">
              <Sliders className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <h2 className="text-sm sm:text-lg font-black text-white tracking-tight truncate">Equalizer</h2>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-300 whitespace-nowrap shrink-0">
                  5-Band ±10dB
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {currentTrack ? `${currentTrack.title} — ${currentTrack.artist}` : 'Hardware DSP Calibration'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Master Power Toggle Button */}
            <button
              onClick={() => {
                toggleMaster();
                haptic.impactLight();
              }}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border shrink-0 whitespace-nowrap ${
                isMasterEnabled
                  ? 'bg-[var(--aura-accent,#00e5ff)] text-black border-[var(--aura-accent,#00e5ff)] shadow-[0_0_15px_rgba(0,229,255,0.3)]'
                  : 'bg-white/5 text-slate-400 border-white/10 hover:text-white'
              }`}
              title={isMasterEnabled ? 'Equalizer is ON' : 'Equalizer is BYPASSED'}
            >
              <Power className={`w-3.5 h-3.5 ${isMasterEnabled ? 'text-black stroke-[2.5]' : 'text-slate-400'}`} />
              <span>{isMasterEnabled ? 'ON' : 'OFF'}</span>
            </button>

            {/* Close Button */}
            <button
              onClick={() => {
                setAudioLabOpen(false);
                haptic.selection();
              }}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 2. HARDWARE EQUALIZER: Curve & 5 Tactile Faders              */}
        {/* ============================================================ */}
        <GraphicEQSliders
          bands={settings.bands}
          onBandChange={setBandGain}
          onResetBands={() => {
            resetToFlat();
            haptic.impactMedium();
          }}
          isBypassed={!isMasterEnabled}
        />

        {/* ============================================================ */}
        {/* 3. PRESETS SELECTION                                        */}
        {/* ============================================================ */}
        <div className="flex flex-col gap-2.5 pt-1">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="font-bold text-white uppercase tracking-wider text-[11px]">
              Sound Presets
            </span>
            <span className="text-[10px] text-[var(--aura-accent,#00e5ff)] font-semibold">
              {activePresetName}
            </span>
          </div>

          {/* Grid of Sound Presets */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {EQ_PRESETS.map((preset) => {
              const isActive = activePresetName.toLowerCase() === preset.name.toLowerCase();

              return (
                <button
                  key={preset.name}
                  onClick={() => {
                    applyPreset(preset.name);
                    haptic.selection();
                  }}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all border ${
                    isActive
                      ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-bold border-[var(--aura-accent,#00e5ff)] shadow-[0_0_12px_rgba(0,229,255,0.25)]'
                      : 'bg-[#13151f] text-slate-300 border-white/[0.08] hover:border-white/20 hover:text-white active:scale-95'
                  }`}
                >
                  <span className="truncate">{preset.name}</span>
                  {isActive && <Check className="w-3.5 h-3.5 shrink-0 ml-1 text-black stroke-[2.5]" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* ============================================================ */}
        {/* 3b. HARDWARE BASS BOOST & PREAMP GAIN                        */}
        {/* ============================================================ */}
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 ${!isMasterEnabled ? 'opacity-40 pointer-events-none' : ''}`}>
          <div className="p-3.5 rounded-2xl bg-[#13151f] border border-white/[0.08] flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-slate-300 font-semibold">Bass Boost</span>
              <span className="text-[var(--aura-accent,#00e5ff)] font-bold">+{(settings.bassBoost || 0).toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min="0"
              max="12"
              step="0.5"
              value={settings.bassBoost || 0}
              onChange={(e) => setBassBoost(parseFloat(e.target.value))}
              className="w-full accent-[var(--aura-accent,#00e5ff)] bg-zinc-800 rounded-lg h-1.5 cursor-pointer"
            />
          </div>
          <div className="p-3.5 rounded-2xl bg-[#13151f] border border-white/[0.08] flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-slate-300 font-semibold">Preamp / Output Gain</span>
              <span className="text-[var(--aura-accent,#00e5ff)] font-bold">
                {(settings.preampGain || 0) > 0 ? `+${(settings.preampGain || 0).toFixed(1)}` : (settings.preampGain || 0).toFixed(1)} dB
              </span>
            </div>
            <input
              type="range"
              min="-6"
              max="4"
              step="0.5"
              value={Math.max(-6, Math.min(4, settings.preampGain || 0))}
              onChange={(e) => setPreampGain(parseFloat(e.target.value))}
              className="w-full accent-[var(--aura-accent,#00e5ff)] bg-zinc-800 rounded-lg h-1.5 cursor-pointer"
            />
          </div>
        </div>

        {/* ============================================================ */}
        {/* 4. FOOTER STATUS BAR: Reset to Flat & Hardware Telemetry    */}
        {/* ============================================================ */}
        <div className="flex items-center justify-between pt-2 border-t border-white/[0.08] text-xs font-mono">
          <button
            onClick={() => {
              resetToFlat();
              haptic.impactMedium();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 active:scale-95 transition-all text-xs font-medium"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
            <span>Reset to Flat (0 dB)</span>
          </button>

          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className={`w-2 h-2 rounded-full ${isMasterEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
            <span>
              {isMasterEnabled
                ? `Hardware DSP • ExoPlayer #${nativeStatus?.audioSessionId || 101}`
                : 'Bypass (Clean Bitstream)'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
