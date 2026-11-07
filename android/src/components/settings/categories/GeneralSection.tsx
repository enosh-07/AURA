import React, { useState } from 'react';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import { useUIStore, MainView } from '../../../stores/useUIStore';
import {
  Sliders,
  Monitor,
  Globe,
  Bell,
  RotateCcw,
  Check,
  Play,
  ShieldAlert,
  Sparkles,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { featureFlags, FEATURE_FLAG_REGISTRY, FeatureFlagKey } from '../../../services/featureFlags.service';

export const GeneralSection: React.FC = () => {
  const general = useSettingsStore((state) => state.general);
  const updateGeneral = useSettingsStore((state) => state.updateGeneral);
  const resetAllSettings = useSettingsStore((state) => state.resetAllSettings);

  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [flags, setFlags] = useState(() => featureFlags.getAllFlags());

  const handleToggleFlag = (key: FeatureFlagKey) => {
    const updated = featureFlags.toggle(key);
    setFlags({ ...featureFlags.getAllFlags() });
    setResetMessage(`${FEATURE_FLAG_REGISTRY[key].name}: ${updated ? 'Enabled' : 'Disabled'}`);
    setTimeout(() => setResetMessage(null), 2500);
  };

  const languages = ['All', 'English', 'Tamil', 'Hindi', 'Telugu', 'Punjabi', 'Malayalam'];

  const landingViews: { id: 'home' | 'library' | 'studio' | 'search'; label: string; desc: string }[] = [
    { id: 'home', label: 'Home Feed', desc: 'Trending music, quick mixes, and recommended tracks' },
    { id: 'library', label: 'Your Library', desc: 'Saved playlists, liked songs, and curated mixes' },
    { id: 'studio', label: 'FLAC & Opus Studio', desc: 'Local music imports, lossless audio management' },
    { id: 'search', label: 'Search & Explore', desc: 'Search bar and mood categorization' },
  ];

  const handleReset = () => {
    resetAllSettings();
    setShowResetConfirm(false);
    setResetMessage('All settings reset to default reference');
    setTimeout(() => setResetMessage(null), 3000);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
          General Preferences
        </h3>
        <p className="text-xs text-zinc-400 font-mono mt-0.5">
          Startup views, playback resumption, notifications, and language settings
        </p>
      </div>

      {resetMessage && (
        <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-mono flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4" />
          <span>{resetMessage}</span>
        </div>
      )}

      {/* Group 1: Startup & Default Landing Screen */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <Monitor className="w-4 h-4 text-aura-cyan" />
          <span>Startup Screen</span>
        </div>
        <p className="text-xs text-zinc-400">
          Choose which screen AURA opens when launching the desktop app.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {landingViews.map((view) => {
            const isSelected = general.defaultLandingView === view.id;
            return (
              <div
                key={view.id}
                onClick={() => updateGeneral({ defaultLandingView: view.id })}
                className={`p-3 rounded-xl border cursor-pointer transition-all flex flex-col gap-1 ${
                  isSelected
                    ? 'bg-aura-cyan/10 border-aura-cyan/40 shadow-glow-cyan/10'
                    : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold font-mono ${isSelected ? 'text-aura-cyan' : 'text-zinc-200'}`}>
                    {view.label}
                  </span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-aura-cyan" />}
                </div>
                <span className="text-[11px] text-zinc-500 leading-tight">{view.desc}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Group 2: Playback Behavior */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-4">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <Play className="w-4 h-4 text-aura-emerald" />
          <span>Playback Automation</span>
        </div>

        {/* Continuous Autoplay & Smart Recommendations Toggle */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-white">Continuous Autoplay & Smart Continuation</span>
            <span className="text-[11px] text-zinc-400">
              Automatically keep the music playing with harmonically matched tracks from the current artist and catalog when an album or queue ends
            </span>
          </div>
          <button
            onClick={() => {
              const nextVal = general.autoplay === undefined ? false : !general.autoplay;
              updateGeneral({ autoplay: nextVal });
              import('../../../stores/useAudioStore').then(({ useAudioStore }) => {
                useAudioStore.getState().setAutoplay(nextVal);
              }).catch(() => {});
            }}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
              general.autoplay !== false ? 'bg-aura-cyan' : 'bg-zinc-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-black transition-transform ${
                general.autoplay !== false ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Auto Resume Toggle */}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-white">Auto-Resume Playback on Launch</span>
            <span className="text-[11px] text-zinc-400">
              Automatically resume the last active track at its saved timestamp when opening AURA
            </span>
          </div>
          <button
            onClick={() => updateGeneral({ autoResumePlayback: !general.autoResumePlayback })}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
              general.autoResumePlayback ? 'bg-aura-cyan' : 'bg-zinc-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-black transition-transform ${
                general.autoResumePlayback ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Notification Toast Toggle */}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5 text-aura-violet" />
              <span>Desktop Notifications</span>
            </span>
            <span className="text-[11px] text-zinc-400">
              Display system notifications on track changes and cloud sync events
            </span>
          </div>
          <button
            onClick={() => updateGeneral({ showNotifications: !general.showNotifications })}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
              general.showNotifications ? 'bg-aura-cyan' : 'bg-zinc-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-black transition-transform ${
                general.showNotifications ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Group 3: Regional Language Filter */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <Globe className="w-4 h-4 text-aura-cyan" />
          <span>Catalog Language Preference</span>
        </div>
        <p className="text-xs text-zinc-400">
          Filter online discoveries, charts, and recommendations by your preferred language.
        </p>

        <div className="flex flex-wrap gap-2 pt-1">
          {languages.map((lang) => {
            const isSelected = general.language === lang;
            return (
              <button
                key={lang}
                onClick={() => updateGeneral({ language: lang })}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-all border ${
                  isSelected
                    ? 'bg-aura-cyan text-black font-bold border-aura-cyan shadow-glow-cyan/20'
                    : 'bg-white/[0.03] text-zinc-400 border-white/5 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {lang}
              </button>
            );
          })}
        </div>
      </div>

      {/* Group 3.5: AURA Core Features (12 Coordinated Features) */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Sparkles className="w-4 h-4 text-aura-cyan" />
            <span>AURA Core Features (12 Active)</span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-aura-cyan/15 text-aura-cyan border border-aura-cyan/30">
            {Object.values(flags).filter(Boolean).length} / 12 Enabled
          </span>
        </div>
        <p className="text-xs text-zinc-400">
          Inspect and toggle individual system features. All 12 features are coordinated and safely decoupled.
        </p>

        <div className="flex flex-col gap-2 pt-1">
          {Object.entries(FEATURE_FLAG_REGISTRY).map(([rawKey, meta]) => {
            const key = rawKey as FeatureFlagKey;
            const isEnabled = flags[key];
            return (
              <div
                key={key}
                onClick={() => handleToggleFlag(key)}
                className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                  isEnabled
                    ? 'bg-white/[0.03] border-white/10 hover:border-aura-cyan/40'
                    : 'bg-white/[0.01] border-white/5 opacity-60'
                }`}
              >
                <div className="flex flex-col min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white">{meta.name}</span>
                    <span className="text-[9px] uppercase font-mono px-1.5 py-0.2 rounded bg-white/5 text-zinc-400 border border-white/5">
                      {meta.category}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                    {meta.description}
                  </span>
                </div>

                <div className="shrink-0">
                  {isEnabled ? (
                    <ToggleRight className="w-6 h-6 text-aura-cyan" />
                  ) : (
                    <ToggleLeft className="w-6 h-6 text-zinc-600" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Group 4: Reset Settings */}
      <div className="bg-[#101012] border border-red-500/20 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-red-400 uppercase tracking-wider font-mono">
          <ShieldAlert className="w-4 h-4" />
          <span>Reset All Preferences</span>
        </div>
        <p className="text-xs text-zinc-400">
          Restore all application settings, theme accents, startup views, and visualizer settings back to their factory studio defaults. (Saved playlists and liked tracks are preserved).
        </p>

        {!showResetConfirm ? (
          <div>
            <button
              onClick={() => setShowResetConfirm(true)}
              className="px-3.5 py-1.5 rounded-xl bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20 text-xs font-mono font-semibold transition-colors flex items-center gap-2"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Preferences</span>
            </button>
          </div>
        ) : (
          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-3 animate-in fade-in">
            <span className="text-xs text-red-300 font-mono">
              Are you sure you want to reset all preferences to default?
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleReset}
                className="px-3 py-1 rounded-lg bg-red-500 text-black font-bold text-xs font-mono hover:bg-red-400 transition-colors"
              >
                Yes, Reset
              </button>
              <button
                onClick={() => setShowResetConfirm(false)}
                className="px-3 py-1 rounded-lg bg-white/10 text-zinc-300 text-xs font-mono hover:bg-white/20 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
