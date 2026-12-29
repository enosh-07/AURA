import React, { useState, useEffect } from 'react';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import {
  getAppPermissionsStatus,
  requestAppPermission,
  triggerPermissionsSetupModal,
} from '../../../services/permissionsService';
import { AppPermissionsStatus } from '../../../platform/nativeBackend';
import {
  Monitor,
  Globe,
  Bell,
  Play,
  RotateCcw,
  Check,
  Compass,
  Library,
  Music2,
  Search,
  Sparkles,
  ShieldCheck,
  FolderOpen,
  BatteryCharging,
  Bluetooth,
} from 'lucide-react';

export const GeneralSection: React.FC = () => {
  const general = useSettingsStore((state) => state.general);
  const updateGeneral = useSettingsStore((state) => state.updateGeneral);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [permStatus, setPermStatus] = useState<AppPermissionsStatus | null>(null);

  useEffect(() => {
    getAppPermissionsStatus().then(setPermStatus).catch(() => {});
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const languages = ['All', 'English', 'Tamil', 'Hindi', 'Telugu', 'Punjabi', 'Malayalam'];

  const landingViews: {
    id: 'home' | 'library' | 'studio' | 'search';
    label: string;
    desc: string;
    icon: any;
  }[] = [
    {
      id: 'home',
      label: 'Home Feed',
      desc: 'Trending charts, personalized daily mixes, and recommendations',
      icon: Compass,
    },
    {
      id: 'library',
      label: 'Your Library',
      desc: 'Saved playlists, favorite tracks, and downloaded albums',
      icon: Library,
    },
    {
      id: 'studio',
      label: 'Audio Studio',
      desc: 'Local file imports, FLAC & Opus studio library management',
      icon: Music2,
    },
    {
      id: 'search',
      label: 'Search & Explore',
      desc: 'Instant search bar, mood discovery, and catalog exploration',
      icon: Search,
    },
  ];

  return (
    <div className="flex flex-col gap-8 max-w-4xl">
      {/* Category Header */}
      <div className="flex flex-col gap-1 pb-2 border-b border-white/5">
        <h3 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
          General Preferences
        </h3>
        <p className="text-xs text-zinc-400">
          Configure default startup destination, playback automation, and music discovery language
        </p>
      </div>

      {toastMessage && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-mono flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Group 1: Startup & Default Landing Screen */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-4 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Monitor className="w-4 h-4 text-aura-cyan" />
            <span>Default Startup Screen</span>
          </div>
          <p className="text-xs text-zinc-400">
            Select which screen AURA opens immediately when the application launches.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {landingViews.map((view) => {
            const isSelected = general.defaultLandingView === view.id;
            const Icon = view.icon;
            return (
              <div
                key={view.id}
                onClick={() => {
                  updateGeneral({ defaultLandingView: view.id });
                  showToast(`Default startup screen set to ${view.label}`);
                }}
                className={`p-4 rounded-2xl border cursor-pointer transition-all flex items-start gap-3.5 ${
                  isSelected
                    ? 'bg-aura-cyan/10 border-aura-cyan/40 shadow-glow-cyan/10 ring-1 ring-aura-cyan/20'
                    : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05] hover:border-white/10'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    isSelected ? 'bg-aura-cyan/20 text-aura-cyan' : 'bg-white/5 text-zinc-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-bold font-mono ${isSelected ? 'text-aura-cyan' : 'text-zinc-200'}`}>
                      {view.label}
                    </span>
                    {isSelected && <Check className="w-4 h-4 text-aura-cyan" />}
                  </div>
                  <span className="text-[11px] text-zinc-400 leading-snug">{view.desc}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Group 2: Playback Automation */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-5 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Play className="w-4 h-4 text-emerald-400" />
            <span>Playback Automation & Continuation</span>
          </div>
          <p className="text-xs text-zinc-400">
            Automate continuous music flow and playback resumption between listening sessions.
          </p>
        </div>

        <div className="flex flex-col gap-4 pt-1">
          {/* Continuous Autoplay */}
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-white/10 transition-colors">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-white flex items-center gap-2">
                <span>Continuous Autoplay</span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  SMART QUEUE
                </span>
              </span>
              <span className="text-[11px] text-zinc-400 max-w-lg leading-relaxed">
                When an album or playlist completes, automatically keep the music playing with harmonically matched tracks from the catalog.
              </span>
            </div>
            <button
              onClick={() => {
                const nextVal = general.autoplay === undefined ? false : !general.autoplay;
                updateGeneral({ autoplay: nextVal });
                import('../../../stores/useAudioStore').then(({ useAudioStore }) => {
                  useAudioStore.getState().setAutoplay(nextVal);
                }).catch(() => {});
                showToast(`Autoplay ${nextVal ? 'enabled' : 'disabled'}`);
              }}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                general.autoplay !== false ? 'bg-aura-cyan' : 'bg-zinc-800'
              }`}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                  general.autoplay !== false ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Auto Resume */}
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-white/10 transition-colors">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-white">Auto-Resume Playback on Launch</span>
              <span className="text-[11px] text-zinc-400 max-w-lg leading-relaxed">
                Remember your exact playing track and timestamp so you can pick up right where you left off when reopening AURA.
              </span>
            </div>
            <button
              onClick={() => {
                updateGeneral({ autoResumePlayback: !general.autoResumePlayback });
                showToast(`Auto-resume ${!general.autoResumePlayback ? 'enabled' : 'disabled'}`);
              }}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                general.autoResumePlayback ? 'bg-aura-cyan' : 'bg-zinc-800'
              }`}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                  general.autoResumePlayback ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Notifications */}
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-white/10 transition-colors">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-aura-violet" />
                <span>Track Change Notifications</span>
              </span>
              <span className="text-[11px] text-zinc-400 max-w-lg leading-relaxed">
                Display lightweight system notifications with track title, artist, and cover art when songs advance in the background.
              </span>
            </div>
            <button
              onClick={() => {
                updateGeneral({ showNotifications: !general.showNotifications });
                showToast(`Notifications ${!general.showNotifications ? 'enabled' : 'disabled'}`);
              }}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                general.showNotifications ? 'bg-aura-cyan' : 'bg-zinc-800'
              }`}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-black transition-transform shadow-md ${
                  general.showNotifications ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Group 3: Regional Language Filter */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-4 shadow-lg backdrop-blur-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Globe className="w-4 h-4 text-aura-cyan" />
            <span>Music Discovery Language</span>
          </div>
          <p className="text-xs text-zinc-400">
            Prioritize trending releases, top charts, and curated playlists in your preferred language.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {languages.map((lang) => {
            const isSelected = general.language === lang;
            return (
              <button
                key={lang}
                onClick={() => {
                  updateGeneral({ language: lang });
                  showToast(`Catalog language set to ${lang}`);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-mono font-medium transition-all border ${
                  isSelected
                    ? 'bg-aura-cyan text-black font-bold border-aura-cyan shadow-glow-cyan/20 scale-[1.02]'
                    : 'bg-white/[0.03] text-zinc-400 border-white/5 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {lang}
              </button>
            );
          })}
        </div>
      </div>

      {/* Group 4: Android Permissions & Background Battery */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-4 shadow-lg backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
              <ShieldCheck className="w-4 h-4 text-aura-cyan" />
              <span>App Permissions &amp; Background Battery</span>
            </div>
            <p className="text-xs text-zinc-400">
              Manage storage access, lock-screen notifications, Bluetooth headsets, and unrestricted battery.
            </p>
          </div>
          <button
            type="button"
            onClick={() => triggerPermissionsSetupModal()}
            className="px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs font-semibold text-white shrink-0 transition-all active:scale-95"
          >
            Setup Wizard
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            { key: 'storage' as const, label: 'Music & Storage', granted: permStatus?.storage ?? true, icon: FolderOpen },
            { key: 'notifications' as const, label: 'Notifications', granted: permStatus?.notifications ?? true, icon: Bell },
            { key: 'battery' as const, label: 'Unrestricted Battery', granted: permStatus?.batteryUnrestricted ?? true, icon: BatteryCharging },
            { key: 'bluetooth' as const, label: 'Bluetooth Audio', granted: permStatus?.bluetooth ?? true, icon: Bluetooth },
          ].map((row) => {
            const Icon = row.icon;
            return (
              <div
                key={row.key}
                className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 text-zinc-300 shrink-0" />
                  <span className="text-xs font-semibold text-zinc-100 truncate">{row.label}</span>
                </div>
                {row.granted ? (
                  <span className="text-[11px] font-bold text-emerald-400 shrink-0">Allowed</span>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await requestAppPermission(row.key);
                      setPermStatus(res.status);
                      showToast(res.granted ? `${row.label} granted` : `Grant ${row.label} in Android Settings`);
                    }}
                    className="px-2.5 py-1 rounded-full bg-white text-black text-[11px] font-bold shrink-0"
                  >
                    Allow
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
