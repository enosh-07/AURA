import React, { useEffect } from 'react';
import { useSettingsStore, SettingsCategory } from '../../stores/useSettingsStore';
import { useUIStore } from '../../stores/useUIStore';
import { GeneralSection } from './categories/GeneralSection';
import { AudioQualitySection } from './categories/AudioQualitySection';
import { DspSection } from './categories/DspSection';
import { AppearanceSection } from './categories/AppearanceSection';
import { LibrarySection } from './categories/LibrarySection';
import { SyncSection } from './categories/SyncSection';
import { ShortcutsSection } from './categories/ShortcutsSection';
import { DiagnosticsSection } from './categories/DiagnosticsSection';
import {
  Sliders,
  Settings as SettingsIcon,
  Radio,
  Palette,
  FolderOpen,
  Cloud,
  Keyboard,
  Activity,
  ChevronRight,
} from 'lucide-react';

interface CategoryTab {
  id: SettingsCategory;
  label: string;
  icon: any;
  desc: string;
}

const CATEGORIES: CategoryTab[] = [
  { id: 'appearance', label: 'Appearance & Themes', icon: Palette, desc: 'Live themes, presets & animations' },
  { id: 'general', label: 'General', icon: SettingsIcon, desc: 'Startup, playback & language' },
  { id: 'audio', label: 'Audio & Quality', icon: Radio, desc: 'Bit-perfect, FLAC, Opus & codecs' },
  { id: 'dsp', label: 'Playback & DSP', icon: Sliders, desc: 'Equalizer, spatial width & studio' },
  { id: 'library', label: 'Library & Local Music', icon: FolderOpen, desc: 'Folders, rescan & storage' },
  { id: 'sync', label: 'Services & Cloud Sync', icon: Cloud, desc: 'Database, account & real-time sync' },
  { id: 'shortcuts', label: 'Keyboard Shortcuts', icon: Keyboard, desc: 'Hotkeys & global controls' },
  { id: 'diagnostics', label: 'Diagnostics & About', icon: Activity, desc: 'Acceptance tests & engine telemetry' },
];

export const SettingsView: React.FC = () => {
  const activeCategory = useSettingsStore((state) => state.activeCategory);
  const setActiveCategory = useSettingsStore((state) => state.setActiveCategory);
  const targetSettingsCategory = useUIStore((state) => state.targetSettingsCategory);

  // If a target category was requested (e.g. from Audio Quality badge), switch to it
  useEffect(() => {
    if (targetSettingsCategory) {
      const match = CATEGORIES.find((c) => c.id === targetSettingsCategory);
      if (match) {
        setActiveCategory(match.id);
      }
    }
  }, [targetSettingsCategory, setActiveCategory]);

  const renderActiveCategory = () => {
    switch (activeCategory) {
      case 'appearance':
        return <AppearanceSection />;
      case 'general':
        return <GeneralSection />;
      case 'audio':
        return <AudioQualitySection />;
      case 'dsp':
        return <DspSection />;
      case 'library':
        return <LibrarySection />;
      case 'sync':
        return <SyncSection />;
      case 'shortcuts':
        return <ShortcutsSection />;
      case 'diagnostics':
        return <DiagnosticsSection />;
      default:
        return <AppearanceSection />;
    }
  };

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 animate-in fade-in duration-200 pb-16">
      {/* Top Banner Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/5 pb-4">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-2xl border flex items-center justify-center transition-all shadow-md"
            style={{
              backgroundColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.15)',
              borderColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.3)',
              color: 'var(--aura-accent, #00e5ff)',
            }}
          >
            <SettingsIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
              AURA Settings
              <span
                className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full border"
                style={{
                  backgroundColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.12)',
                  borderColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.3)',
                  color: 'var(--aura-accent, #00e5ff)',
                }}
              >
                Live Themes Enabled
              </span>
            </h1>
            <p className="text-xs text-zinc-400 font-mono mt-0.5">
              Personalize visual themes, audio fidelity, DSP studio, and system preferences
            </p>
          </div>
        </div>
      </div>

      {/* Main Settings Studio Grid */}
      <div className="flex flex-col md:flex-row gap-6 items-start">
        {/* Left Category Navigation Sidebar (Desktop) */}
        <aside className="hidden md:flex flex-col gap-1.5 w-64 shrink-0 bg-[#0e0e11] border border-white/5 rounded-2xl p-2 select-none">
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 px-3 py-1.5 font-bold">
            Categories
          </span>

          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isSelected = activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`w-full flex items-center justify-between p-3 rounded-xl transition-all text-left ${
                  isSelected
                    ? 'border font-bold'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.04] border border-transparent'
                }`}
                style={
                  isSelected
                    ? {
                        backgroundColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.15)',
                        borderColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.4)',
                        color: 'var(--aura-accent, #00e5ff)',
                      }
                    : undefined
                }
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" style={{ color: isSelected ? 'var(--aura-accent, #00e5ff)' : undefined }} />
                  <div className="min-w-0">
                    <p className="text-xs font-mono truncate">{cat.label}</p>
                    <p className="text-[10px] text-zinc-500 truncate font-sans font-normal">{cat.desc}</p>
                  </div>
                </div>
                {isSelected && <ChevronRight className="w-3.5 h-3.5 shrink-0 ml-1" style={{ color: 'var(--aura-accent, #00e5ff)' }} />}
              </button>
            );
          })}
        </aside>

        {/* Mobile / Narrow Screen Horizontal Category Carousel */}
        <div
          className="md:hidden w-full flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none select-none touch-pan-x"
          style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x' }}
        >
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isSelected = activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono whitespace-nowrap transition-all border shrink-0 ${
                  isSelected
                    ? 'font-bold'
                    : 'bg-[#101012] text-zinc-400 border-white/5 hover:text-white hover:bg-white/5'
                }`}
                style={
                  isSelected
                    ? {
                        backgroundColor: 'var(--aura-accent, #00e5ff)',
                        borderColor: 'var(--aura-accent, #00e5ff)',
                        color: '#000',
                        boxShadow: '0 0 14px var(--aura-accent-glow, rgba(0, 229, 255, 0.4))',
                      }
                    : undefined
                }
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Content Area */}
        <main
          className="flex-1 w-full min-w-0 rounded-3xl p-5 sm:p-7 shadow-2xl border transition-colors duration-500"
          style={{
            backgroundColor: 'var(--aura-surface, #0e0e11)',
            borderColor: 'var(--aura-border, rgba(255, 255, 255, 0.08))',
          }}
        >
          {renderActiveCategory()}
        </main>
      </div>
    </div>
  );
};
