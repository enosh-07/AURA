import React from 'react';
import { useSettingsStore, ThemePreset, ThemeMode } from '../../../stores/useSettingsStore';
import { THEME_PRESETS } from '../../../services/themeService';
import { VisualizerMode } from '../../../types/audio';
import {
  Palette,
  Eye,
  Check,
  Sparkles,
  Disc,
  Activity,
  Layers,
  Sun,
  Waves,
  Moon,
  Sparkle,
  Smartphone,
  BarChart2,
  Sliders,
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
    <div className="flex flex-col gap-8 max-w-4xl">
      {/* Category Header */}
      <div className="flex flex-col gap-1 pb-2 border-b border-white/5">
        <h3 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
          Appearance & Visual Styling
        </h3>
        <p className="text-xs text-zinc-400">
          Personalize ambient color reactions, luxury dark presets, mobile dynamic island, and visualizers
        </p>
      </div>

      {/* Group 1: Theme Engine Mode */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-4 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Palette className="w-4 h-4 text-aura-cyan" />
            <span>Theme Engine Mode</span>
          </div>
          <p className="text-xs text-zinc-400">
            Choose whether AURA automatically tints according to active album artwork or maintains a curated palette.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Dynamic Artwork Mode */}
          <div
            onClick={() => updateAppearance({ themeMode: 'dynamic' })}
            className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col gap-2 ${
              themeMode === 'dynamic'
                ? 'bg-aura-cyan/10 border-aura-cyan/40 shadow-glow-cyan/10 ring-1 ring-aura-cyan/20'
                : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold font-mono ${themeMode === 'dynamic' ? 'text-aura-cyan' : 'text-zinc-200'}`}>
                Dynamic Artwork Reactive
              </span>
              {themeMode === 'dynamic' && <Check className="w-4 h-4 text-aura-cyan" />}
            </div>
            <span className="text-[11px] text-zinc-400 leading-snug">
              Extracts dynamic glowing tones directly from the current song's album art in real time.
            </span>
          </div>

          {/* Fixed Preset Mode */}
          <div
            onClick={() => updateAppearance({ themeMode: 'preset' })}
            className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col gap-2 ${
              themeMode === 'preset'
                ? 'bg-aura-cyan/10 border-aura-cyan/40 shadow-glow-cyan/10 ring-1 ring-aura-cyan/20'
                : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold font-mono ${themeMode === 'preset' ? 'text-aura-cyan' : 'text-zinc-200'}`}>
                Curated Luxury Presets
              </span>
              {themeMode === 'preset' && <Check className="w-4 h-4 text-aura-cyan" />}
            </div>
            <span className="text-[11px] text-zinc-400 leading-snug">
              Locks in consistent dark atmospheric palettes with fixed accent lighting across all views.
            </span>
          </div>
        </div>
      </div>

      {/* Group 2: Curated Theme Presets */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-4 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
              <Layers className="w-4 h-4 text-aura-cyan" />
              <span>Theme Presets</span>
            </div>
            {themeMode === 'dynamic' && (
              <span className="text-[10px] font-mono text-zinc-500">
                Fallback when artwork is unavailable
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400">
            Select your preferred atmospheric base theme and accent coloration.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {presetsList.map(({ id, icon: Icon, colorDot }) => {
            const preset = THEME_PRESETS[id];
            const isSelected = activePreset === id;
            return (
              <div
                key={id}
                onClick={() => updateAppearance({ activePreset: id, themeMode: 'preset' })}
                className={`p-4 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                  isSelected && themeMode === 'preset'
                    ? 'bg-white/[0.06] border-aura-cyan/60 shadow-glow-cyan/10 ring-1 ring-aura-cyan/20'
                    : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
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
                    className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all ${
                      isSelected && themeMode === 'preset'
                        ? 'border-aura-cyan bg-aura-cyan text-black'
                        : 'border-white/20 bg-transparent'
                    }`}
                  >
                    {isSelected && themeMode === 'preset' && <Check className="w-3 h-3 stroke-[3]" />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Group 3: Dynamic Island & Mobile Notch Capsule */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-5 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
              <Smartphone className="w-4 h-4 text-aura-cyan" />
              <span>Dynamic Island Mobile Capsule</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-zinc-400">
              NOTCH HUD
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            Interactive floating status capsule hugging the top camera punch-hole with live artwork and visualizer bars.
          </p>
        </div>

        {/* Master Toggle */}
        <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-white">Enable Dynamic Island</span>
            <span className="text-[11px] text-zinc-400">
              Show live floating playback capsule at top of screen
            </span>
          </div>
          <button
            onClick={() => updateAppearance({ dynamicIslandEnabled: !appearance.dynamicIslandEnabled })}
            className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
              appearance.dynamicIslandEnabled !== false ? 'bg-aura-cyan' : 'bg-zinc-800'
            }`}
          >
            <div
              className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                appearance.dynamicIslandEnabled !== false ? 'translate-x-5.5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {appearance.dynamicIslandEnabled !== false && (
          <div className="flex flex-col gap-4 pt-1 animate-in fade-in">
            {/* Notch Alignment */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-zinc-300 font-mono">Camera Notch Alignment</span>
              <div className="grid grid-cols-3 gap-2">
                {(['center', 'left', 'right'] as const).map((pos) => {
                  const isSelected = (appearance.dynamicIslandPosition || 'center') === pos;
                  return (
                    <button
                      key={pos}
                      onClick={() => updateAppearance({ dynamicIslandPosition: pos })}
                      className={`p-3 rounded-xl border text-xs font-mono capitalize transition-all flex items-center justify-center gap-1.5 ${
                        isSelected
                          ? 'bg-aura-cyan/15 border-aura-cyan text-white font-bold'
                          : 'bg-white/[0.02] border-white/5 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <span>{pos}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-aura-cyan" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Auto-Expand */}
            <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold text-white">Auto-Expand on Song Change</span>
                <span className="text-[11px] text-zinc-400">
                  Briefly unfolds the capsule for 3.5 seconds to preview new track details, then smoothly collapses back.
                </span>
              </div>
              <button
                onClick={() => updateAppearance({ dynamicIslandAutoExpand: !appearance.dynamicIslandAutoExpand })}
                className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                  appearance.dynamicIslandAutoExpand !== false ? 'bg-aura-cyan' : 'bg-zinc-800'
                }`}
              >
                <div
                  className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                    appearance.dynamicIslandAutoExpand !== false ? 'translate-x-5.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Group 4: 60 FPS Audio Visualizer Engine */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-5 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span>Real-Time Audio Visualizer</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              60 FPS GPU CANVAS
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            Configure visualizer rendering style and physics amplitude in the fullscreen player.
          </p>
        </div>

        {/* Visualizer Shapes */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {visualizerModes.map((mode) => {
            const isSelected = appearance.visualizerMode === mode.id;
            return (
              <button
                key={mode.id}
                onClick={() => updateAppearance({ visualizerMode: mode.id })}
                className={`p-3 rounded-2xl border text-xs font-mono transition-all text-left flex items-center justify-between ${
                  isSelected
                    ? 'bg-emerald-500/15 border-emerald-500 text-white font-bold shadow-sm'
                    : 'bg-white/[0.02] border-white/5 text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <span className="truncate">{mode.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />}
              </button>
            );
          })}
        </div>

        {/* Intensity Slider */}
        <div className="flex flex-col gap-2 p-4 rounded-2xl bg-white/[0.02] border border-white/5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-zinc-300">Motion Amplitude & Sensitivity:</span>
            <span className="text-emerald-400 font-bold">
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
            className="w-full accent-emerald-400 bg-zinc-800 rounded-lg h-2 cursor-pointer"
          />
        </div>
      </div>

      {/* Group 5: Visual Effects & Motion Accessibility */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-4 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Sparkles className="w-4 h-4 text-aura-violet" />
            <span>Atmospheric Lighting & Accessibility</span>
          </div>
        </div>

        <div className="flex flex-col gap-3 pt-1">
          {/* Animated Ambient Gradients */}
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-white">Animated Ambient Gradients</span>
              <span className="text-[11px] text-zinc-400">
                Smooth drifting radial glow behind album art.
              </span>
            </div>
            <button
              onClick={() => updateAppearance({ liveVisualEffects: !appearance.liveVisualEffects })}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                appearance.liveVisualEffects ? 'bg-aura-cyan' : 'bg-zinc-800'
              }`}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                  appearance.liveVisualEffects ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Now Playing Ambient Backdrop */}
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-white">Now Playing Ambient Backdrop</span>
              <span className="text-[11px] text-zinc-400">
                Tints player background with current artwork palette. Disable for solid obsidian black.
              </span>
            </div>
            <button
              onClick={() => updateAppearance({ dynamicArtworkBg: !appearance.dynamicArtworkBg })}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                appearance.dynamicArtworkBg ? 'bg-aura-cyan' : 'bg-zinc-800'
              }`}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                  appearance.dynamicArtworkBg ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Reduced Motion */}
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-amber-400" />
                <span>Reduced Motion Accessibility</span>
              </span>
              <span className="text-[11px] text-zinc-400">
                Minimizes animations, transitions, and spectrum movements for motion sensitivity.
              </span>
            </div>
            <button
              onClick={() => updateAppearance({ reducedMotion: !appearance.reducedMotion })}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                appearance.reducedMotion ? 'bg-aura-cyan' : 'bg-zinc-800'
              }`}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                  appearance.reducedMotion ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* OLED True Black Mode (Flagship Deep Contrast) */}
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-zinc-300" />
                <span>OLED True Black Mode</span>
              </span>
              <span className="text-[11px] text-zinc-400">
                Enforces 0-nit absolute pitch black backgrounds (#000000) for OLED panels, saving battery and maximizing dynamic contrast.
              </span>
            </div>
            <button
              onClick={() => updateAppearance({ oledMode: !appearance.oledMode })}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                appearance.oledMode ? 'bg-aura-cyan' : 'bg-zinc-800'
              }`}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                  appearance.oledMode ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
