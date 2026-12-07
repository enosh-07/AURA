import React, { useState, useEffect } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { UserAvatar } from '../common/UserAvatar';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Sliders,
  X,
  User as UserIcon,
  LogOut,
  Settings as SettingsIcon,
} from 'lucide-react';

import { useBackendDiagnosticsStore } from '../../stores/useBackendDiagnosticsStore';
import { BackendDiagnosticsModal } from '../common/BackendDiagnosticsModal';

export const Header: React.FC = () => {
  const searchQuery = useUIStore((state) => state.searchQuery);
  const setSearchQuery = useUIStore((state) => state.setSearchQuery);
  const setActiveView = useUIStore((state) => state.setActiveView);
  const activeView = useUIStore((state) => state.activeView);
  const previousView = useUIStore((state) => state.previousView);
  const setAudioLabOpen = useUIStore((state) => state.setAudioLabOpen);

  const { user, isAuthenticated, setAuthModalOpen, logout } = useAuthStore();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const backendStatus = useBackendDiagnosticsStore((s) => s.status);
  const backendLatency = useBackendDiagnosticsStore((s) => s.lastLatencyMs);
  const checkBackendHealth = useBackendDiagnosticsStore((s) => s.checkHealth);

  useEffect(() => {
    // Check backend health once on initial load rather than aggressive mobile battery polling
    checkBackendHealth();
  }, [checkBackendHealth]);

  const isNestedView =
    activeView === 'playlist' ||
    activeView === 'artist' ||
    activeView === 'album' ||
    activeView === 'profile' ||
    activeView === 'insights';

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (val.trim() && activeView !== 'search') {
      setActiveView('search');
    }
  };

  return (
    <>
      <header
        style={{ paddingTop: 'var(--safe-area-top, 0px)' }}
        className="w-full z-20 sticky top-0 px-3.5 sm:px-8 border-b border-white/[0.04] bg-[#07070a]/85 backdrop-blur-xl transition-all"
      >
        <div className="flex items-center justify-between w-full h-14">
          {/* Left: Brand Mark or Nested Back Button */}
          <div className="flex items-center gap-2">
            {isNestedView ? (
              <button
                onClick={() => setActiveView(previousView && previousView !== activeView ? previousView : 'home')}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 hover:text-white transition-all text-xs font-medium active:scale-95"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="capitalize">{activeView}</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center">
                  <span
                    className="w-2 h-2 rounded-full shadow-sm"
                    style={{
                      backgroundColor: 'var(--aura-accent, #00e5ff)',
                      boxShadow: '0 0 8px var(--aura-accent-glow, rgba(0, 229, 255, 0.6))',
                    }}
                  />
                </div>
                <span className="text-sm font-bold tracking-wider text-white">AURA</span>
              </div>
            )}

            {/* Desktop Back / Forward navigation */}
            <div className="hidden md:flex items-center gap-1.5 ml-3">
              <button
                onClick={() => setActiveView('home')}
                className="w-8 h-8 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] flex items-center justify-center text-slate-400 hover:text-white transition-all"
                title="Back to Home"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setActiveView('search')}
                className="w-8 h-8 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] flex items-center justify-center text-slate-400 hover:text-white transition-all"
                title="Search"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Desktop Search Bar */}
          <div className="hidden md:flex relative flex-1 max-w-sm mx-4 group">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 group-focus-within:text-white transition-colors" />
            <input
              type="text"
              placeholder="Search tracks, artists, albums..."
              value={searchQuery}
              onChange={handleSearchChange}
              className="w-full pl-9 pr-8 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded-full text-xs text-white placeholder:text-slate-500 focus:outline-none transition-all"
              style={{
                borderColor: 'var(--aura-border, rgba(255, 255, 255, 0.08))',
              }}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Right: Quick Audio Lab, Settings, and Profile */}
          <div className="flex items-center gap-2">
            {/* Backend telemetry status on desktop */}
            <button
              onClick={() => setShowDiagnostics(true)}
              className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border transition-all ${
                backendStatus === 'ready'
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  : 'bg-amber-500/10 border-amber-500/20 text-amber-300'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  backendStatus === 'ready' ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span>{backendStatus === 'ready' ? `${backendLatency ?? 0}ms` : 'Connecting...'}</span>
            </button>

            {/* Audio Lab EQ */}
            <button
              onClick={() => setAudioLabOpen(true)}
              className="w-8 h-8 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] flex items-center justify-center text-slate-300 hover:text-white transition-all active:scale-95"
              title="Audio Lab & Equalizer"
            >
              <Sliders className="w-3.5 h-3.5" style={{ color: 'var(--aura-accent, #00e5ff)' }} />
            </button>

            {/* Settings (hidden on mobile sub-pages to keep header spacious) */}
            <button
              onClick={() => setActiveView('settings')}
              className={`${isNestedView ? 'hidden md:flex' : 'flex'} w-8 h-8 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border items-center justify-center transition-all active:scale-95 ${
                activeView === 'settings'
                  ? ''
                  : 'border-white/[0.06] text-slate-300 hover:text-white'
              }`}
              style={
                activeView === 'settings'
                  ? {
                      color: 'var(--aura-accent, #00e5ff)',
                      borderColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.35)',
                      backgroundColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.12)',
                    }
                  : undefined
              }
              title="Settings"
            >
              <SettingsIcon className="w-3.5 h-3.5" />
            </button>

            {/* User Account */}
            <div className="relative">
              {isAuthenticated && user ? (
                <div>
                  <button
                    onClick={() => setShowProfileMenu((prev) => !prev)}
                    className="flex items-center gap-1.5 p-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-all"
                  >
                    <UserAvatar avatarUrl={user.avatarUrl} name={user.name} email={user.email} size="xs" />
                  </button>

                  {showProfileMenu && (
                    <div className="absolute right-0 mt-2 w-52 rounded-2xl bg-[#0e0f16] border border-white/10 p-2 shadow-2xl z-50 backdrop-blur-xl">
                      <div className="px-3 py-2 border-b border-white/[0.08] mb-1">
                        <p className="text-xs font-semibold text-white truncate">{user.name}</p>
                        <p className="text-[10px] text-slate-400 truncate">{user.email}</p>
                      </div>
                      <button
                        onClick={() => {
                          setActiveView('profile');
                          setShowProfileMenu(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs text-slate-200 hover:bg-white/[0.06] transition-colors"
                      >
                        <UserIcon className="w-3.5 h-3.5" style={{ color: 'var(--aura-accent, #00e5ff)' }} />
                        <span>Profile & Data</span>
                      </button>
                      <button
                        onClick={() => {
                          logout();
                          setShowProfileMenu(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs text-rose-400 hover:bg-rose-500/10 transition-colors mt-0.5"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => setAuthModalOpen(true, 'login')}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-slate-200 hover:text-white transition-all active:scale-95"
                >
                  <UserIcon className="w-3 h-3" style={{ color: 'var(--aura-accent, #00e5ff)' }} />
                  <span>Sign In</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <BackendDiagnosticsModal isOpen={showDiagnostics} onClose={() => setShowDiagnostics(false)} />
    </>
  );
};
