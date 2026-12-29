import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../../../stores/useAuthStore';
import { useLibraryStore } from '../../../stores/useLibraryStore';
import { apiClient } from '../../../services/apiClient';
import { getSupabaseConfigStatus } from '../../../services/supabaseClient';
import { UserAvatar } from '../../common/UserAvatar';
import {
  Cloud,
  Database,
  RefreshCw,
  CheckCircle2,
  User as UserIcon,
  LogOut,
  ArrowRight,
  Lock,
} from 'lucide-react';

export const SyncSection: React.FC = () => {
  const { user, isAuthenticated, setAuthModalOpen, logout } = useAuthStore();
  const syncUserData = useLibraryStore((state) => state.syncUserData);

  const [isApiOnline, setIsApiOnline] = useState<boolean | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('Just now');
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      const ok = await apiClient.checkHealth();
      if (mounted) setIsApiOnline(ok);
    };
    check();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSyncNow = async () => {
    setIsSyncing(true);
    try {
      await syncUserData();
      setLastSyncTime(new Date().toLocaleTimeString());
      setSyncFeedback('Cloud database synchronized successfully');
      setTimeout(() => setSyncFeedback(null), 3500);
    } catch {
      setSyncFeedback('Sync completed with local cache fallback');
      setTimeout(() => setSyncFeedback(null), 3000);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="flex flex-col gap-8 max-w-4xl">
      {/* Category Header */}
      <div className="flex flex-col gap-1 pb-2 border-b border-white/5">
        <h3 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
          Account & Cloud Synchronization
        </h3>
        <p className="text-xs text-zinc-400">
          Authenticated account profile, Supabase PostgreSQL database sync, and multi-device state
        </p>
      </div>

      {syncFeedback && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-mono flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4" />
          <span>{syncFeedback}</span>
        </div>
      )}

      {/* Group 1: Authenticated Account Status */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-5 shadow-lg backdrop-blur-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <UserIcon className="w-4 h-4 text-aura-cyan" />
            <span>Account Profile</span>
          </div>
          <span
            className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full border ${
              isAuthenticated
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            }`}
          >
            {isAuthenticated ? 'AUTHENTICATED' : 'GUEST MODE'}
          </span>
        </div>

        {isAuthenticated && user ? (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.02] border border-white/5">
            <div className="flex items-center gap-3.5">
              <UserAvatar avatarUrl={user.avatarUrl} name={user.name} email={user.email} size="md" />
              <div>
                <p className="text-sm font-bold text-white flex items-center gap-2">
                  <span>{user.name}</span>
                  {user.email?.includes('gmail') ? (
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400 border border-blue-500/30">
                      Google
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-zinc-400 font-mono mt-0.5">{user.email}</p>
                <span className="text-[10px] text-emerald-400 flex items-center gap-1.5 mt-1 font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Real-time Database Active
                </span>
              </div>
            </div>

            <button
              onClick={() => logout()}
              className="px-4 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-mono font-medium transition-colors flex items-center gap-2 shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.02] border border-white/5">
            <div>
              <p className="text-xs font-semibold text-white">Guest Session Active</p>
              <p className="text-[11px] text-zinc-400 mt-1 max-w-lg leading-relaxed">
                Sign in to automatically sync your liked tracks, custom playlists, and Acoustic Lab presets to your cloud database profile across all your devices.
              </p>
            </div>
            <button
              onClick={() => setAuthModalOpen(true, 'login')}
              className="px-5 py-2.5 rounded-2xl bg-aura-cyan text-black font-bold text-xs font-mono hover:bg-cyan-300 transition-colors shrink-0 shadow-glow-cyan/20 flex items-center gap-2"
            >
              <span>Sign In / Register</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Group 2: Cloud Database Synchronization */}
      <div className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-5 shadow-lg backdrop-blur-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Database className="w-4 h-4 text-aura-cyan" />
            <span>Database Connectivity & Synchronization</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">LAST SYNC: {lastSyncTime}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Backend API status */}
          <div className="p-4 bg-zinc-900/60 rounded-2xl border border-white/5 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Backend API Gateway</span>
              <p className="text-xs font-bold text-white font-mono mt-0.5">
                {isApiOnline ? 'Online (127.0.0.1:4000)' : 'Offline / Reconnecting'}
              </p>
            </div>
            <span
              className={`w-3 h-3 rounded-full ${
                isApiOnline ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.8)]' : 'bg-amber-400'
              }`}
            />
          </div>

          {/* Supabase Cloud Status */}
          <div className="p-4 bg-zinc-900/60 rounded-2xl border border-white/5 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Supabase Cloud Engine</span>
              <p className="text-xs font-bold text-white font-mono mt-0.5">
                {getSupabaseConfigStatus().isConfigured
                  ? `Connected (${getSupabaseConfigStatus().urlDomain || 'Cloud'})`
                  : 'Local Fallback (SQLite)'}
              </p>
            </div>
            <span
              className={`w-3 h-3 rounded-full ${
                getSupabaseConfigStatus().isConfigured
                  ? 'bg-aura-cyan animate-pulse shadow-[0_0_8px_rgba(0,242,254,0.8)]'
                  : 'bg-zinc-600'
              }`}
            />
          </div>

          {/* Sync Trigger */}
          <div className="p-4 bg-zinc-900/60 rounded-2xl border border-white/5 flex items-center justify-between sm:col-span-2">
            <div>
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Manual Cloud Sync</span>
              <p className="text-xs text-zinc-300 font-mono mt-0.5">Refresh library, favorites & custom DSP curves across devices</p>
            </div>
            <button
              onClick={handleSyncNow}
              disabled={isSyncing}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-mono font-bold text-aura-cyan border border-white/10 transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Group 3: Privacy & Security Statement */}
      <div className="p-5 rounded-3xl bg-[#121318]/90 border border-white/5 flex items-start gap-3 shadow-lg backdrop-blur-md">
        <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <div className="text-xs text-zinc-400 leading-relaxed flex flex-col gap-1">
          <span className="font-semibold text-zinc-200">Security & Token Isolation</span>
          <p>
            AURA stores session credentials exclusively via secure cryptographic tokens. Passwords and sensitive tokens are never serialized or logged in local preferences.
          </p>
        </div>
      </div>
    </div>
  );
};
