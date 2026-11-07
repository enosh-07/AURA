import React from 'react';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import { useUIStore } from '../../../stores/useUIStore';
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
} from 'lucide-react';

export const AppearanceSection: React.FC = () => {
  const appearance = useSettingsStore((state) => state.appearance);
  const updateAppearance = useSettingsStore((state) => state.updateAppearance);

  const accentColors: { hex: string; name: string }[] = [
    { hex: '#00f2fe', name: 'AURA Cyan' },
    { hex: '#f3c5a6', name: 'Warm Amber' },
    { hex: '#a855f7', name: 'Electric Violet' },
    { hex: '#10b981', name: 'Emerald Wave' },
    { hex: '#f43f5e', name: 'Rose Sunset' },
  ];

  const themes: { id: 'midnight' | 'charcoal' | 'obsidian'; label: string; desc: string }[] = [
    { id: 'midnight', label: 'Midnight Void', desc: 'Deep black with luminous neon accents' },
    { id: 'charcoal', label: 'Charcoal Studio', desc: 'Balanced neutral dark tones for studio monitoring' },
    { id: 'obsidian', label: 'Obsidian Pure', desc: 'True pitch-black surfaces tailored for OLED displays' },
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
          Appearance & Visual Styling
        </h3>
        <p className="text-xs text-zinc-400 font-mono mt-0.5">
          Themes, dynamic artwork ambient lighting, accent colors, and audio visualizers
        </p>
      </div>

      {/* Group 1: Theme Presets */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <Palette className="w-4 h-4 text-aura-cyan" />
          <span>Desktop Studio Theme</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          {themes.map((theme) => {
            const isSelected = appearance.theme === theme.id;
            return (
              <div
                key={theme.id}
                onClick={() => updateAppearance({ theme: theme.id })}
                className={`p-3 rounded-xl border cursor-pointer transition-all flex flex-col gap-1 ${
                  isSelected
                    ? 'bg-aura-cyan/10 border-aura-cyan/40 shadow-glow-cyan/10'
                    : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold font-mono ${isSelected ? 'text-aura-cyan' : 'text-zinc-200'}`}>
                    {theme.label}
                  </span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-aura-cyan" />}
                </div>
                <span className="text-[11px] text-zinc-500 leading-tight">{theme.desc}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Group 2: Accent Color Selection */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <Sparkles className="w-4 h-4 text-aura-cyan" />
          <span>Accent Color Palette</span>
        </div>
        <p className="text-xs text-zinc-400">
          Personalize the signature highlight color across sliders, buttons, and badges.
        </p>

        <div className="flex flex-wrap gap-3 pt-1">
          {accentColors.map((color) => {
            const isSelected = appearance.accentColor === color.hex;
            return (
              <button
                key={color.hex}
                onClick={() => updateAppearance({ accentColor: color.hex })}
                className={`flex items-center gap-2.5 px-3.5 py-2 rounded-xl border transition-all ${
                  isSelected
                    ? 'bg-white/10 border-white/30 text-white font-bold shadow-lg'
                    : 'bg-white/[0.02] border-white/5 text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <span
                  className="w-4 h-4 rounded-full border border-white/20 shrink-0"
                  style={{
                    backgroundColor: color.hex,
                    boxShadow: isSelected ? `0 0 10px ${color.hex}` : 'none',
                  }}
                />
                <span className="text-xs font-mono">{color.name}</span>
                {isSelected && <Check className="w-3.5 h-3.5 ml-1 text-white" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Group 3: Dynamic Artwork Background in Now Playing */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Disc className="w-4 h-4 text-aura-cyan" />
              <span>Dynamic Artwork Ambient Lighting</span>
            </span>
            <span className="text-[11px] text-zinc-400">
              Derives real-time ambient radial backdrops from album covers in the Now Playing screen.
            </span>
          </div>
          <button
            onClick={() => updateAppearance({ dynamicArtworkBg: !appearance.dynamicArtworkBg })}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
              appearance.dynamicArtworkBg ? 'bg-aura-cyan' : 'bg-zinc-800'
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
              Minimizes particle animations and simplifies spectrum movements for low latency or sensitivity.
            </span>
          </div>
          <button
            onClick={() => updateAppearance({ reducedMotion: !appearance.reducedMotion })}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
              appearance.reducedMotion ? 'bg-aura-cyan' : 'bg-zinc-800'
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
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-white/5 pb-3">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Activity className="w-4 h-4 text-aura-emerald" />
            <span>Audio Visualizer Engine</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">60 FPS WEB AUDIO CANVAS</span>
        </div>

        {/* Mode Selector */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-zinc-300">Visualizer Shape</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {visualizerModes.map((mode) => {
              const isSelected = appearance.visualizerMode === mode.id;
              return (
                <button
                  key={mode.id}
                  onClick={() => updateAppearance({ visualizerMode: mode.id })}
                  className={`py-2 px-3 rounded-xl border text-xs font-mono transition-all ${
                    isSelected
                      ? 'bg-aura-cyan/15 text-aura-cyan border-aura-cyan/40 font-bold shadow-glow-cyan/20'
                      : 'bg-white/[0.02] text-zinc-400 border-white/5 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Intensity Slider */}
        <div className="flex flex-col gap-1.5 pt-2">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-zinc-300">Visualization Amplitude</span>
            <span className="text-aura-cyan font-bold">{appearance.visualizerIntensity.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={appearance.visualizerIntensity}
            onChange={(e) => updateAppearance({ visualizerIntensity: parseFloat(e.target.value) })}
            className="w-full accent-aura-cyan cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
};
