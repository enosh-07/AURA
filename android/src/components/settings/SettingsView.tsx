import React, { useState, useEffect } from 'react';
import { useSettingsStore, SettingsCategory } from '../../stores/useSettingsStore';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useAudioLabStore } from '../../stores/useAudioLabStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { GeneralSection } from './categories/GeneralSection';
import { AudioQualitySection } from './categories/AudioQualitySection';
import { DspSection } from './categories/DspSection';
import { AppearanceSection } from './categories/AppearanceSection';
import { LibrarySection } from './categories/LibrarySection';
import { SyncSection } from './categories/SyncSection';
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
  ChevronLeft,
  Search,
  Sparkles,
  Check,
  X,
} from 'lucide-react';

interface CategoryTab {
  id: SettingsCategory;
  label: string;
  icon: any;
  desc: string;
  group: 'Audio & Sound' | 'Look & Feel' | 'Library & Data' | 'System & Tools';
}

const CATEGORIES: CategoryTab[] = [
  {
    id: 'audio',
    label: 'Quality',
    icon: Radio,
    desc: 'Auto (network speed), 90, 160, 320 kbps & crossfade',
    group: 'Audio & Sound',
  },
  {
    id: 'dsp',
    label: 'Fidelity & DSP Studio',
    icon: Sliders,
    desc: '5-Band EQ, bass boost, stereo width & clean mode',
    group: 'Audio & Sound',
  },
  {
    id: 'appearance',
    label: 'Appearance & Themes',
    icon: Palette,
    desc: 'Dynamic artwork colors, dark presets & visualizers',
    group: 'Look & Feel',
  },
  {
    id: 'general',
    label: 'General & Automation',
    icon: SettingsIcon,
    desc: 'Startup screen, continuous autoplay & languages',
    group: 'Look & Feel',
  },
  {
    id: 'library',
    label: 'Library & Local Storage',
    icon: FolderOpen,
    desc: 'Local file indexing, storage stats & codecs',
    group: 'Library & Data',
  },
  {
    id: 'sync',
    label: 'Account & Cloud Sync',
    icon: Cloud,
    desc: 'Supabase real-time sync, profile & tokens',
    group: 'Library & Data',
  },
  {
    id: 'diagnostics',
    label: 'Diagnostics & Developer',
    icon: Activity,
    desc: 'Engine telemetry, acceptance tests & feature flags',
    group: 'System & Tools',
  },
];

export const SettingsView: React.FC = () => {
  const activeCategory = useSettingsStore((state) => state.activeCategory);
  const setActiveCategory = useSettingsStore((state) => state.setActiveCategory);
  const targetSettingsCategory = useUIStore((state) => state.targetSettingsCategory);

  // Live status for quick badge display
  const qualityPreference = useAudioStore((s) => s.streamingQualityPreference);
  const isBitPerfect = useAudioStore((s) => s.bitPerfectMode);
  const playbackMode = useAudioLabStore((s) => s.playbackMode);
  const themeMode = useSettingsStore((s) => s.appearance.themeMode);
  const activePreset = useSettingsStore((s) => s.appearance.activePreset);
  const defaultView = useSettingsStore((s) => s.general.defaultLandingView);
  const localCount = useLibraryStore((s) => s.localTracks.length);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  // Mobile navigation state: overview list vs active detail category
  const [mobileShowingDetail, setMobileShowingDetail] = useState<boolean>(() => {
    return Boolean(targetSettingsCategory);
  });
  const [searchQuery, setSearchQuery] = useState('');

  // If a target category was requested (e.g. from Audio Quality badge in player), open it directly
  useEffect(() => {
    if (targetSettingsCategory) {
      const match = CATEGORIES.find((c) => c.id === targetSettingsCategory);
      if (match) {
        setActiveCategory(match.id);
        setMobileShowingDetail(true);
      }
    }
  }, [targetSettingsCategory, setActiveCategory]);

  const getStatusBadge = (id: SettingsCategory) => {
    switch (id) {
      case 'audio':
        return qualityPreference === 'LOW'
          ? '90 KBPS'
          : qualityPreference === 'STANDARD'
          ? '160 KBPS'
          : qualityPreference === 'HIGH' || qualityPreference === 'LOSSLESS' || qualityPreference === 'HI_RES_LOSSLESS'
          ? '320 KBPS'
          : 'AUTO';
      case 'dsp':
        return isBitPerfect || playbackMode === 'clean' ? 'Bit-Perfect' : 'Enhanced';
      case 'appearance':
        return themeMode === 'dynamic' ? 'Dynamic' : activePreset || 'Preset';
      case 'general':
        return defaultView ? defaultView.toUpperCase() : 'HOME';
      case 'library':
        return `${localCount} Files`;
      case 'sync':
        return isAuthenticated ? 'Signed In' : 'Guest';
      case 'diagnostics':
        return 'Online';
      case 'shortcuts':
        return 'Desktop';
      default:
        return '';
    }
  };

  const handleSelectCategory = (id: SettingsCategory) => {
    setActiveCategory(id);
    setMobileShowingDetail(true);
  };

  const filteredCategories = CATEGORIES.filter(
    (c) =>
      c.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.desc.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.group.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const groups: ('Audio & Sound' | 'Look & Feel' | 'Library & Data' | 'System & Tools')[] = [
    'Audio & Sound',
    'Look & Feel',
    'Library & Data',
    'System & Tools',
  ];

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
      case 'diagnostics':
        return <DiagnosticsSection />;
      default:
        return <AudioQualitySection />;
    }
  };

  const currentCategoryMeta = CATEGORIES.find((c) => c.id === activeCategory) || CATEGORIES[0];
  const CurrentIcon = currentCategoryMeta.icon;

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 animate-in fade-in duration-200 pb-20">
      {/* Top Banner Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div className="flex items-center gap-3.5">
          <div
            className="w-11 h-11 rounded-2xl border flex items-center justify-center transition-all shadow-md shrink-0"
            style={{
              backgroundColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.15)',
              borderColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.3)',
              color: 'var(--aura-accent, #00e5ff)',
            }}
          >
            <SettingsIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
              <span>AURA Settings</span>
              <span
                className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full border hidden sm:inline-block"
                style={{
                  backgroundColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.12)',
                  borderColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.3)',
                  color: 'var(--aura-accent, #00e5ff)',
                }}
              >
                PRO AUDIO ENGINE
              </span>
            </h1>
            <p className="text-xs text-zinc-400 font-mono mt-0.5">
              Studio audio fidelity, atmospheric themes, and playback preferences
            </p>
          </div>
        </div>
      </div>

      {/* Mobile Overview View: Clean Grouped iOS/Spotify Style List */}
      <div className="md:hidden flex flex-col gap-6">
        {mobileShowingDetail ? (
          /* Mobile Category Detail Header with Prominent Back Button */
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#121318]/90 border border-white/5 backdrop-blur-md">
              <button
                onClick={() => setMobileShowingDetail(false)}
                className="flex items-center gap-2 text-xs font-mono font-bold text-aura-cyan hover:text-white transition-colors py-1 px-2 rounded-xl bg-white/[0.04]"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>All Settings</span>
              </button>

              <div className="flex items-center gap-2 text-xs font-mono text-zinc-300 font-bold truncate">
                <CurrentIcon className="w-4 h-4 text-aura-cyan" />
                <span className="truncate">{currentCategoryMeta.label}</span>
              </div>
            </div>

            {/* Category Content on Mobile */}
            <main className="w-full">
              {renderActiveCategory()}
            </main>
          </div>
        ) : (
          /* Mobile Hub Menu */
          <div className="flex flex-col gap-6">
            {/* Quick Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search settings (quality, equalizer, themes)..."
                className="w-full pl-11 pr-10 py-3 bg-[#121318]/90 border border-white/10 rounded-2xl text-xs text-white placeholder:text-zinc-500 font-mono outline-none focus:border-aura-cyan/40 shadow-lg"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Grouped Category Cards */}
            {groups.map((group) => {
              const items = filteredCategories.filter((c) => c.group === group);
              if (items.length === 0) return null;

              return (
                <div key={group} className="flex flex-col gap-2.5">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400 px-2">
                    {group}
                  </span>

                  <div className="bg-[#121318]/90 border border-white/5 rounded-3xl divide-y divide-white/5 overflow-hidden shadow-lg backdrop-blur-md">
                    {items.map((cat) => {
                      const Icon = cat.icon;
                      const badge = getStatusBadge(cat.id);
                      return (
                        <div
                          key={cat.id}
                          onClick={() => handleSelectCategory(cat.id)}
                          className="p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.03] active:bg-white/[0.05] transition-colors"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div className="w-10 h-10 rounded-2xl bg-white/[0.04] border border-white/5 flex items-center justify-center text-aura-cyan shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="flex flex-col min-w-0">
                              <span className="text-xs font-bold text-white font-mono truncate">
                                {cat.label}
                              </span>
                              <span className="text-[11px] text-zinc-400 truncate mt-0.5">
                                {cat.desc}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {badge && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-zinc-300 border border-white/5">
                                {badge}
                              </span>
                            )}
                            <ChevronRight className="w-4 h-4 text-zinc-500" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop & Tablet Split View (Screens md and up) */}
      <div className="hidden md:flex gap-8 items-start">
        {/* Left Category Navigation Sidebar */}
        <aside className="w-72 shrink-0 flex flex-col gap-4">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings..."
              className="w-full pl-10 pr-9 py-2.5 bg-[#121318]/90 border border-white/10 rounded-2xl text-xs text-white placeholder:text-zinc-500 font-mono outline-none focus:border-aura-cyan/40 shadow-sm"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Grouped Nav List */}
          <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-3 flex flex-col gap-4 shadow-xl backdrop-blur-md">
            {groups.map((group) => {
              const items = filteredCategories.filter((c) => c.group === group);
              if (items.length === 0) return null;

              return (
                <div key={group} className="flex flex-col gap-1.5">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-500 px-3 py-1">
                    {group}
                  </span>

                  {items.map((cat) => {
                    const Icon = cat.icon;
                    const isSelected = activeCategory === cat.id;
                    const badge = getStatusBadge(cat.id);

                    return (
                      <button
                        key={cat.id}
                        onClick={() => setActiveCategory(cat.id)}
                        className={`w-full flex items-center justify-between p-3 rounded-2xl transition-all text-left ${
                          isSelected
                            ? 'bg-aura-cyan/15 border border-aura-cyan/40 text-white font-bold shadow-glow-cyan/10'
                            : 'text-zinc-400 hover:text-white hover:bg-white/[0.04] border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon
                            className="w-4 h-4 shrink-0"
                            style={{ color: isSelected ? 'var(--aura-accent, #00e5ff)' : undefined }}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-mono truncate">{cat.label}</p>
                            <p className="text-[10px] text-zinc-500 truncate font-sans font-normal">{cat.desc}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 pl-1">
                          {badge && (
                            <span
                              className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full border ${
                                isSelected
                                  ? 'bg-aura-cyan/20 text-aura-cyan border-aura-cyan/30'
                                  : 'bg-white/5 text-zinc-400 border-white/5'
                              }`}
                            >
                              {badge}
                            </span>
                          )}
                          {isSelected && (
                            <ChevronRight className="w-3.5 h-3.5 text-aura-cyan" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Main Category Content Area (Desktop) */}
        <main className="flex-1 w-full min-w-0 p-1">
          {renderActiveCategory()}
        </main>
      </div>
    </div>
  );
};
