import React from 'react';
import { useSettingsStore, ThemePreset, ThemeMode } from '../../../stores/useSettingsStore';
import { THEME_PRESETS } from '../../../services/themeService';
import { VisualizerMode } from '../../../types/audio';
import {
  Palette,
  Eye,
  Sliders,
  Check,
  Sparkles,
  Disc,
  Activity,
  Layers,
  Flame,
  Sun,
  Waves,
  Moon,
  Sparkle,
} from 'lucide-react';

export const AppearanceSection: React.FC = () => {
  const appearance = useSettingsStore((state) => state.appearance);
  const updateAppearance = useSettingsStore((state) => state.updateAppearance);

  const themeMode: ThemeMode = appearance.themeMode || 'dynamic';
  const activePreset: ThemePreset = appearance.activePreset || 'amoled-black';

  const presetsList: { id: ThemePreset; icon: any; colorDot: string }[] = [
    { id: 'amoled-black', icon: Moon, colorDot: '#ffffff' },
    { id: 'midnight-purple', icon: Sparkles, colorDot: '#c084fc' },
    { id: 'ocean-blue', icon: Waves, colorDot: '#38bdf8' },
    { id: 'emerald', icon: Sparkle, colorDot: '#34d399' },
    { id: 'sunset', icon: Sun, colorDot: '#fb923c' },
  ];

  const visualizerModes: { id: VisualizerMode; label: string }[] = [
    { id: 'bars', label: 'Frequency Bars' },
    { id: 'waveform', label: 'Oscilloscope Wave' },
    { id: 'circular', label: 'Circular Radial' },
    { id: 'particles', label: 'Ambient Dust' },
    { id: 'fluid', label: 'Fluid Dynamics' },
    { id: 'pulse', label: 'Aura Pulse' },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
          Appearance & Live Themes
        </h3>
        <p className="text-xs text-zinc-400 font-mono mt-0.5">
          Dynamic artwork-reactive coloring, curated dark presets, and live ambient lighting
        </p>
      </div>

      {/* Group 1: Theme Mode Selection */}
      <div className="bg-[#0e0f15] border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <Palette className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
          <span>Theme Engine Mode</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          {/* Dynamic Artwork Mode */}
          <div
            onClick={() => updateAppearance({ themeMode: 'dynamic' })}
            className={`p-3.5 rounded-xl border cursor-pointer transition-all flex flex-col gap-1.5 ${
              themeMode === 'dynamic'
                ? 'bg-[var(--aura-accent,#00e5ff)]/10 border-[var(--aura-accent,#00e5ff)]/50 shadow-[0_0_15px_rgba(var(--aura-accent-rgb,0,229,255),0.12)]'
                : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold font-mono ${themeMode === 'dynamic' ? 'text-[var(--aura-accent,#00e5ff)]' : 'text-zinc-200'}`}>
                Dynamic Artwork
              </span>
              {themeMode === 'dynamic' && <Check className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />}
            </div>
            <span className="text-[11px] text-zinc-400 leading-tight">
              Extracts dominant colors from the current album cover in real time for an immersive fluid experience.
            </span>
          </div>

          {/* Fixed Preset Mode */}
          <div
            onClick={() => updateAppearance({ themeMode: 'preset' })}
            className={`p-3.5 rounded-xl border cursor-pointer transition-all flex flex-col gap-1.5 ${
              themeMode === 'preset'
                ? 'bg-[var(--aura-accent,#00e5ff)]/10 border-[var(--aura-accent,#00e5ff)]/50 shadow-[0_0_15px_rgba(var(--aura-accent-rgb,0,229,255),0.12)]'
                : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold font-mono ${themeMode === 'preset' ? 'text-[var(--aura-accent,#00e5ff)]' : 'text-zinc-200'}`}>
                Curated Presets
              </span>
              {themeMode === 'preset' && <Check className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />}
            </div>
            <span className="text-[11px] text-zinc-400 leading-tight">
              Choose from 5 hand-crafted luxury themes with constant atmospheric tones across all screens.
            </span>
          </div>
        </div>
      </div>

      {/* Group 2: Curated Theme Presets */}
      <div className="bg-[#0e0f15] border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Layers className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
            <span>Theme Presets</span>
          </div>
          {themeMode === 'dynamic' && (
            <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider">
              Used as fallback when artwork is unavailable
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {presetsList.map(({ id, icon: Icon, colorDot }) => {
            const preset = THEME_PRESETS[id];
            const isSelected = activePreset === id;
            return (
              <div
                key={id}
                onClick={() => updateAppearance({ activePreset: id, themeMode: 'preset' })}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                  isSelected && themeMode === 'preset'
                    ? 'bg-white/[0.06] border-[var(--aura-accent,#00e5ff)]/60 shadow-[0_0_15px_rgba(var(--aura-accent-rgb,0,229,255),0.12)]'
                    : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/10 shadow-inner"
                    style={{ background: preset.previewGradient }}
                  >
                    <Icon className="w-4 h-4 text-white" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: colorDot }} />
                      <span className="text-xs font-bold text-white truncate font-mono">
                        {preset.name}
                      </span>
                    </div>
                    <span className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {preset.description}
                    </span>
                  </div>
                </div>

                <div className="shrink-0 pl-1">
                  <div
                    className={`w-4 h-4 rounded-full flex items-center justify-center border transition-all ${
                      isSelected && themeMode === 'preset'
                        ? 'border-[var(--aura-accent,#00e5ff)] bg-[var(--aura-accent,#00e5ff)] text-black'
                        : 'border-white/20 bg-transparent'
                    }`}
                  >
                    {isSelected && themeMode === 'preset' && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Group 3: Live Visual Effects & Performance */}
      <div className="bg-[#0e0f15] border border-white/10 rounded-2xl p-4 flex flex-col gap-4">
        {/* Animated Live Gradients Toggle */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
              <span>Animated Ambient Gradients</span>
            </span>
            <span className="text-[11px] text-zinc-400">
              Subtle drifting radial glow behind album art. Automatically pauses in battery saver or reduced-motion mode.
            </span>
          </div>
          <button
            onClick={() => updateAppearance({ liveVisualEffects: !appearance.liveVisualEffects })}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
              appearance.liveVisualEffects ? 'bg-[var(--aura-accent,#00e5ff)]' : 'bg-zinc-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-black transition-transform ${
                appearance.liveVisualEffects ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Dynamic Artwork Background in Now Playing */}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Disc className="w-4 h-4 text-emerald-400" />
              <span>Now Playing Ambient Backdrop</span>
            </span>
            <span className="text-[11px] text-zinc-400">
              Tints the Now Playing background with the track palette. Disable for solid obsidian black.
            </span>
          </div>
          <button
            onClick={() => updateAppearance({ dynamicArtworkBg: !appearance.dynamicArtworkBg })}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
              appearance.dynamicArtworkBg ? 'bg-[var(--aura-accent,#00e5ff)]' : 'bg-zinc-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-black transition-transform ${
                appearance.dynamicArtworkBg ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Reduced Motion Toggle */}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-amber-400" />
              <span>Reduced Motion Accessibility</span>
            </span>
            <span className="text-[11px] text-zinc-400">
              Minimizes animations, transitions, and spectrum movements for battery saving or motion sensitivity.
            </span>
          </div>
          <button
            onClick={() => updateAppearance({ reducedMotion: !appearance.reducedMotion })}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
              appearance.reducedMotion ? 'bg-[var(--aura-accent,#00e5ff)]' : 'bg-zinc-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-black transition-transform ${
                appearance.reducedMotion ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Group 4: Spectrum Visualizer Options */}
      <div className="bg-[#0e0f15] border border-white/10 rounded-2xl p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-white/5 pb-3">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Activity className="w-4 h-4 text-emerald-400" />
            <span>Audio Visualizer Engine</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">60 FPS WEB AUDIO CANVAS</span>
        </div>

        {/* Mode Selector */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-zinc-300">Visualizer Shape</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
            {visualizerModes.map((mode) => {
              const isSelected = appearance.visualizerMode === mode.id;
              return (
                <button
                  key={mode.id}
                  onClick={() => updateAppearance({ visualizerMode: mode.id })}
                  className={`p-2.5 rounded-xl border text-xs font-mono transition-all text-left flex items-center justify-between ${
                    isSelected
                      ? 'bg-[var(--aura-accent,#00e5ff)]/15 border-[var(--aura-accent,#00e5ff)] text-white font-bold'
                      : 'bg-white/[0.02] border-white/5 text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="truncate">{mode.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)] shrink-0 ml-1" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Intensity Slider */}
        <div className="flex flex-col gap-2 pt-2 border-t border-white/5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-300">Motion Amplitude</span>
            <span className="text-xs font-mono text-[var(--aura-accent,#00e5ff)] font-bold">
              {Math.round((appearance.visualizerIntensity || 1.0) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min="0.2"
            max="2.0"
            step="0.1"
            value={appearance.visualizerIntensity || 1.0}
            onChange={(e) => updateAppearance({ visualizerIntensity: parseFloat(e.target.value) })}
            className="w-full accent-[var(--aura-accent,#00e5ff)] bg-zinc-800 rounded-lg h-1.5 cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
};
