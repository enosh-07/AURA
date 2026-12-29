import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  Sparkles,
  Shield,
  Edit3,
  Heart,
  ListMusic,
  Clock,
  Disc,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Download,
  Trash2,
  RotateCcw,
  Globe,
  Lock,
  Headphones,
  Music2,
  X,
  Plus,
  ExternalLink,
  RefreshCw,
  LogOut,
  Cloud,
} from 'lucide-react';
import { useProfileStore } from '../../stores/useProfileStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAnalyticsStore } from '../../stores/useAnalyticsStore';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { useUIStore } from '../../stores/useUIStore';

const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200',
  'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=200',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200',
];

const PRESET_BANNERS = [
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1200&q=80',
  'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&q=80',
  'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=1200&q=80',
  'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=1200&q=80',
];

const GENRE_OPTIONS = [
  'Film Score & OST',
  'Electronic',
  'Ambient',
  'Classical',
  'Jazz',
  'Rock',
  'Pop',
  'Hip-Hop',
  'Indie',
  'R&B',
  'Soul',
  'Synthwave',
  'Lo-Fi',
  'Acoustic',
];

export const ProfileView: React.FC = () => {
  const {
    profile,
    musicIdentity,
    isLoading,
    isSaving,
    error,
    successMessage,
    activeTab,
    editForm,
    loadProfile,
    setActiveTab,
    updateEditField,
    saveProfileChanges,
    checkUsername,
    refreshMusicIdentity,
    exportData,
    resetTelemetry,
    deleteAccount,
    clearFeedback,
  } = useProfileStore();

  const { user: authUser, isAuthenticated, isSyncingData, setAuthModalOpen, logout } = useAuthStore();
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const history = useAudioStore((state) => state.history);
  const playTrack = useAudioStore((state) => state.playTrack);
  const { allTracks, likedTracks, playlists, syncUserData } = useLibraryStore();
  const downloads = useDownloadStore((state) => state.downloads);
  const setActiveView = useUIStore((state) => state.setActiveView);

  // Live Real-Time Telemetry from AnalyticsStore
  const totalMinutes = useAnalyticsStore((state) => state.totalMinutes);
  const totalListens = useAnalyticsStore((state) => state.totalListens);
  const completedListens = useAnalyticsStore((state) => state.completedListens);
  const streakDays = useAnalyticsStore((state) => state.streakDays);
  const diversityPercent = useAnalyticsStore((state) => state.diversityPercent);
  const avgBpm = useAnalyticsStore((state) => state.avgBpm);
  const artistStats = useAnalyticsStore((state) => state.artistStats);
  const genreCounts = useAnalyticsStore((state) => state.genreCounts);
  const hourlyActivity = useAnalyticsStore((state) => state.hourlyActivity);
  const playCounts = useAnalyticsStore((state) => state.playCounts);
  const trackCatalog = useAnalyticsStore((state) => state.trackCatalog);
  const loadAnalyticsHistory = useAnalyticsStore((state) => state.loadHistory);

  const [usernameCheck, setUsernameCheck] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });
  const [newArtistInput, setNewArtistInput] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Hydrate live profile + real analytics whenever user session or library updates
  useEffect(() => {
    loadProfile(authUser?.id);
    loadAnalyticsHistory();
  }, [authUser?.id, history.length, likedTracks.length, loadProfile, loadAnalyticsHistory]);

  // Debounced username check
  useEffect(() => {
    if (!editForm.username || editForm.username === profile?.username) {
      setUsernameCheck({ checking: false, available: true });
      return;
    }

    setUsernameCheck({ checking: true });
    const timer = setTimeout(async () => {
      const res = await checkUsername(editForm.username);
      setUsernameCheck({ checking: false, available: res.available, reason: res.reason });
    }, 400);

    return () => clearTimeout(timer);
  }, [editForm.username, profile?.username, checkUsername]);

  const liveArtists = useMemo(
    () =>
      Object.values(artistStats)
        .filter((a) => a.plays > 0)
        .sort((a, b) => b.plays - a.plays)
        .slice(0, 5),
    [artistStats]
  );

  const liveTopTracks = useMemo(() => {
    const pool = Object.values(trackCatalog).length > 0 ? Object.values(trackCatalog) : history.length > 0 ? history : allTracks;
    return [...pool]
      .sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0))
      .slice(0, 5);
  }, [trackCatalog, history, allTracks, playCounts]);

  const liveGenres = useMemo(() => {
    const sorted = Object.entries(genreCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const total = sorted.reduce((s, [, c]) => s + c, 0) || 1;
    return sorted.map(([genre, count]) => ({
      genre,
      count,
      percentage: Math.round((count / total) * 100),
    }));
  }, [genreCounts]);

  const liveClock = useMemo(() => {
    const sum = (hrs: number[]) => hrs.reduce((s, h) => s + (hourlyActivity[h] || 0), 0);
    const m = sum([5, 6, 7, 8, 9, 10, 11]);
    const a = sum([12, 13, 14, 15, 16]);
    const e = sum([17, 18, 19, 20, 21]);
    const n = sum([22, 23, 0, 1, 2, 3, 4]);
    const total = m + a + e + n;
    if (total === 0 && musicIdentity?.listeningClock) {
      return musicIdentity.listeningClock;
    }
    const denom = total || 1;
    const morning = Math.round((m / denom) * 100);
    const afternoon = Math.round((a / denom) * 100);
    const evening = Math.round((e / denom) * 100);
    const night = Math.max(0, 100 - morning - afternoon - evening);
    const peak =
      m >= a && m >= e && m >= n
        ? 'Morning'
        : a >= m && a >= e && a >= n
        ? 'Afternoon'
        : n >= m && n >= a && n >= e
        ? 'Night Owl'
        : 'Evening';
    return { morning, afternoon, evening, night, peakPeriod: peak };
  }, [hourlyActivity, musicIdentity]);

  const displayName = authUser?.name || profile?.displayName || profile?.name || 'AURA Listener';
  const avatarSrc = authUser?.avatarUrl || profile?.avatarUrl;
  const listeningHours = (totalMinutes / 60).toFixed(1);
  const completionPct = totalListens > 0 ? Math.min(100, Math.round((completedListens / totalListens) * 100)) : 0;

  const handleExportJSON = async () => {
    try {
      const data = await exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aura_profile_${profile?.username || 'user'}_export.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export failed:', err);
    }
  };

  const toggleGenre = (genre: string) => {
    const current = [...editForm.favoriteGenres];
    const idx = current.indexOf(genre);
    if (idx > -1) {
      current.splice(idx, 1);
    } else if (current.length < 8) {
      current.push(genre);
    }
    updateEditField('favoriteGenres', current);
  };

  const handleAddArtist = () => {
    const val = newArtistInput.trim();
    if (val && !editForm.favoriteArtists.includes(val) && editForm.favoriteArtists.length < 10) {
      updateEditField('favoriteArtists', [...editForm.favoriteArtists, val]);
      setNewArtistInput('');
    }
  };

  const handleRemoveArtist = (artist: string) => {
    updateEditField(
      'favoriteArtists',
      editForm.favoriteArtists.filter((a) => a !== artist)
    );
  };

  if (isLoading && !profile) {
    return (
      <div className="w-full max-w-full min-w-0 flex flex-col items-center justify-center min-h-[420px] gap-3 text-slate-400">
        <Loader2 className="w-7 h-7 animate-spin text-[var(--aura-accent,#00e5ff)]" />
        <span className="text-xs font-mono tracking-wider uppercase">Synchronizing Profile...</span>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-5 pb-32 animate-in fade-in duration-300 max-w-6xl mx-auto">
      {/* Feedback Alerts */}
      {error && (
        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={clearFeedback} className="p-1 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button onClick={clearFeedback} className="p-1 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Account Sync Status Strip */}
      {!isAuthenticated ? (
        <div className="p-4 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--aura-accent,#00e5ff)]/10 border border-[var(--aura-accent,#00e5ff)]/25 flex items-center justify-center text-[var(--aura-accent,#00e5ff)] shrink-0">
              <Cloud className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-white">Local Guest Session</p>
              <p className="text-[11px] text-slate-400">
                Sign in with Email OTP or Google to retrieve & sync your liked songs and playlists across devices.
              </p>
            </div>
          </div>
          <button
            onClick={() => setAuthModalOpen(true, 'login')}
            className="px-4 py-2 rounded-xl bg-[var(--aura-accent,#00e5ff)] text-black font-bold text-xs hover:brightness-105 transition-all shrink-0 whitespace-nowrap"
          >
            Sign In / Sync Library
          </button>
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">
                Cloud Connected · {authUser?.email}
              </p>
              <p className="text-[10px] font-mono text-slate-400">
                {isSyncingData ? 'Syncing cloud database...' : 'Real-time likes & playlists active'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                syncUserData();
                loadAnalyticsHistory();
              }}
              className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingData ? 'animate-spin text-[var(--aura-accent,#00e5ff)]' : ''}`} />
              <span>Sync</span>
            </button>
            <button
              onClick={logout}
              className="px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-500/30 text-xs font-semibold text-slate-300 hover:text-rose-300 flex items-center gap-1.5 transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Executive Studio Profile Card */}
      <div className="rounded-2xl overflow-hidden bg-[#0e1017] border border-white/[0.08]">
        {/* Banner */}
        <div className="h-36 sm:h-48 w-full relative overflow-hidden bg-[#121520]">
          {profile?.bannerUrl ? (
            <img
              src={profile.bannerUrl}
              alt="Profile Banner"
              className="w-full h-full object-cover opacity-65"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#141824] via-[#0e1017] to-[#090a0f]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0e1017] via-[#0e1017]/30 to-transparent" />

          {/* Live Playback Badge when active */}
          {currentTrack && (
            <div className="absolute top-3 left-3 max-w-[65%] px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/10 flex items-center gap-2">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isPlaying ? 'bg-[var(--aura-accent,#00e5ff)] animate-pulse' : 'bg-slate-400'
                }`}
              />
              <span className="text-[10px] font-mono text-white truncate">
                {isPlaying ? 'Now Playing:' : 'Paused:'} {currentTrack.title}
              </span>
            </div>
          )}

          <button
            onClick={() => setActiveTab('edit')}
            className="absolute top-3 right-3 px-2.5 py-1.5 rounded-xl bg-black/60 hover:bg-black/80 backdrop-blur-md text-white/85 border border-white/10 text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Edit Cover</span>
          </button>
        </div>

        {/* Identity Body */}
        <div className="px-5 pb-5 pt-0 relative flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 -mt-12 sm:-mt-14">
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-4 min-w-0">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-[#161923] border-4 border-[#0e1017] shadow-xl shrink-0">
              {avatarSrc ? (
                <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[var(--aura-accent,#00e5ff)]">
                  <User className="w-9 h-9" />
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight truncate">
                  {displayName}
                </h1>
                <span className="text-[11px] font-mono text-[var(--aura-accent,#00e5ff)] bg-[var(--aura-accent,#00e5ff)]/10 px-2 py-0.5 rounded-md border border-[var(--aura-accent,#00e5ff)]/25">
                  @{profile?.username || 'listener'}
                </span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-md border flex items-center gap-1 font-mono ${
                    profile?.isPrivate
                      ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                      : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                  }`}
                >
                  {profile?.isPrivate ? <Lock className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                  <span>{profile?.isPrivate ? 'Private' : 'Public'}</span>
                </span>
              </div>

              <p className="text-xs text-slate-400 max-w-xl leading-relaxed mt-0.5">
                {profile?.bio || 'High-fidelity listener syncing collections and acoustic insights across devices.'}
              </p>

              {profile?.favoriteGenres && profile.favoriteGenres.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                  {profile.favoriteGenres.map((g) => (
                    <span
                      key={g}
                      className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] text-slate-300 border border-white/[0.06]"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              onClick={() => setActiveTab('edit')}
              className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-semibold flex items-center justify-center gap-2 border border-white/[0.08] transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
              <span>Edit Profile</span>
            </button>
            <button
              onClick={() => setActiveView('insights')}
              className="px-3.5 py-2 rounded-xl bg-[var(--aura-accent,#00e5ff)]/10 hover:bg-[var(--aura-accent,#00e5ff)]/20 text-[var(--aura-accent,#00e5ff)] border border-[var(--aura-accent,#00e5ff)]/25 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              title="Open Music DNA"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Music DNA</span>
            </button>
          </div>
        </div>

        {/* Real-Time KPI Hairline Strip */}
        <div className="grid grid-cols-5 divide-x divide-white/[0.06] border-t border-white/[0.06] bg-white/[0.01]">
          <div className="py-3 px-2 flex flex-col items-center">
            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Time</span>
            <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-white mt-0.5">
              {listeningHours}h
            </span>
          </div>
          <div className="py-3 px-2 flex flex-col items-center">
            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Liked</span>
            <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-rose-400 mt-0.5">
              {likedTracks.length}
            </span>
          </div>
          <div className="py-3 px-2 flex flex-col items-center">
            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Playlists</span>
            <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-[var(--aura-accent,#00e5ff)] mt-0.5">
              {playlists.length}
            </span>
          </div>
          <div className="py-3 px-2 flex flex-col items-center">
            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Offline</span>
            <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-400 mt-0.5">
              {downloads.length}
            </span>
          </div>
          <div className="py-3 px-2 flex flex-col items-center">
            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Streak</span>
            <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-400 mt-0.5">
              {streakDays || 1}d
            </span>
          </div>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="grid grid-cols-4 p-1 rounded-xl bg-[#0e1017] border border-white/[0.08] overflow-x-auto scrollbar-none">
        {(
          [
            { id: 'identity', label: 'Identity' },
            { id: 'highlights', label: 'Collection' },
            { id: 'edit', label: 'Edit Profile' },
            { id: 'privacy', label: 'Privacy' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                active ? 'bg-white text-black shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: REAL-TIME IDENTITY & TELEMETRY                                */}
      {/* ==================================================================== */}
      {activeTab === 'identity' && (
        <div className="flex flex-col gap-5 animate-in fade-in duration-200">
          {/* Real-Time Behavioral Summary */}
          <div className="p-5 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-[var(--aura-accent,#00e5ff)] block">
                  Real-Time Taste Signature
                </span>
                <h2 className="text-xl font-bold text-white tracking-tight mt-0.5">
                  {musicIdentity?.soundPersonality || 'Precision Studio Listener'}
                </h2>
              </div>
              <button
                onClick={() => {
                  refreshMusicIdentity();
                  loadAnalyticsHistory();
                }}
                className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 hover:text-white border border-white/[0.06] transition-colors"
                title="Refresh Live Identity"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.05]">
                <span className="text-[10px] font-mono text-slate-500 uppercase">Diversity</span>
                <p className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">{diversityPercent}%</p>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.05]">
                <span className="text-[10px] font-mono text-slate-500 uppercase">Avg Tempo</span>
                <p className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                  {avgBpm ? `${avgBpm}` : '—'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.05]">
                <span className="text-[10px] font-mono text-slate-500 uppercase">Completion</span>
                <p className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">{completionPct}%</p>
              </div>
            </div>
          </div>

          {/* Circadian Rhythm + Genres */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col justify-between gap-4">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-[var(--aura-accent,#00e5ff)] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Circadian Rhythm
                </span>
                <h3 className="text-base font-bold text-white mt-0.5">
                  Peak activity during {liveClock.peakPeriod}
                </h3>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: 'Morning', val: liveClock.morning, sub: '5–12h' },
                  { label: 'Afternoon', val: liveClock.afternoon, sub: '12–17h' },
                  { label: 'Evening', val: liveClock.evening, sub: '17–22h' },
                  { label: 'Night', val: liveClock.night, sub: '22–5h' },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`p-2.5 rounded-xl border text-center flex flex-col ${
                      liveClock.peakPeriod.toLowerCase().includes(item.label.toLowerCase())
                        ? 'bg-[var(--aura-accent,#00e5ff)]/10 border-[var(--aura-accent,#00e5ff)]/30 text-[var(--aura-accent,#00e5ff)]'
                        : 'bg-white/[0.02] border-white/[0.05] text-slate-400'
                    }`}
                  >
                    <span className="text-[10px] font-semibold uppercase">{item.label}</span>
                    <span className="text-lg font-bold font-mono tabular-nums text-white my-0.5">{item.val}%</span>
                    <span className="text-[9px] font-mono text-slate-500">{item.sub}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col gap-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-[var(--aura-accent,#00e5ff)] flex items-center gap-1.5">
                  <Disc className="w-3.5 h-3.5" /> Live Genres
                </span>
                <h3 className="text-base font-bold text-white mt-0.5">Top Frequency Split</h3>
              </div>

              {liveGenres.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  {liveGenres.map((g) => (
                    <div key={g.genre} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200 font-medium">{g.genre}</span>
                        <span className="text-slate-400 font-mono tabular-nums">{g.percentage}%</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                        <div
                          className="h-full bg-[var(--aura-accent,#00e5ff)] rounded-full"
                          style={{ width: `${g.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-slate-500">
                  Play tracks to populate real-time genre distribution.
                </div>
              )}
            </div>
          </div>

          {/* Live Top Artists & Top Tracks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-[#0e1017] border border-white/[0.08]">
              <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Live Top Artists
              </h3>
              {liveArtists.length > 0 ? (
                <div className="flex flex-col divide-y divide-white/[0.05]">
                  {liveArtists.map((art, idx) => (
                    <div key={art.name} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-xs font-mono text-slate-500 w-4">{idx + 1}</span>
                        <div className="w-9 h-9 rounded-full overflow-hidden bg-[#161923] border border-white/10 shrink-0 flex items-center justify-center">
                          {art.avatar ? (
                            <img src={art.avatar} alt={art.name} className="w-full h-full object-cover" />
                          ) : (
                            <User className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <span className="text-xs font-semibold text-white truncate">{art.name}</span>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[var(--aura-accent,#00e5ff)]">
                        {art.plays} plays
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-xs text-slate-500">Play tracks to rank your top artists.</p>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-[#0e1017] border border-white/[0.08]">
              <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                <Music2 className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Recent High Rotation
              </h3>
              {liveTopTracks.length > 0 ? (
                <div className="flex flex-col divide-y divide-white/[0.05]">
                  {liveTopTracks.map((trk, idx) => (
                    <div
                      key={trk.id}
                      onClick={() => playTrack(trk, liveTopTracks)}
                      className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.02] rounded-lg px-1 group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-xs font-mono text-slate-500 w-4">{idx + 1}</span>
                        <div className="w-9 h-9 rounded-lg overflow-hidden bg-[#161923] shrink-0 flex items-center justify-center">
                          {trk.artwork ? (
                            <img src={trk.artwork} alt={trk.title} className="w-full h-full object-cover" />
                          ) : (
                            <Music2 className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)]">
                            {trk.title}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">{trk.artist}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-mono tabular-nums text-slate-300">
                          {playCounts[trk.id] || 1}×
                        </span>
                        <Play className="w-3.5 h-3.5 text-slate-400 group-hover:text-[var(--aura-accent,#00e5ff)] fill-current" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-xs text-slate-500">No track telemetry logged yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: COLLECTION HIGHLIGHTS                                         */}
      {/* ==================================================================== */}
      {activeTab === 'highlights' && (
        <div className="flex flex-col gap-5 animate-in fade-in duration-200">
          <div className="p-5 rounded-2xl bg-[#0e1017] border border-white/[0.08]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-400 fill-current" />
                  <span>Liked Songs ({likedTracks.length})</span>
                </h3>
                <p className="text-xs text-slate-400">Synced with your cloud & local vault</p>
              </div>
              <button
                onClick={() => setActiveView('library', 'liked')}
                className="text-xs text-[var(--aura-accent,#00e5ff)] hover:underline flex items-center gap-1 font-medium"
              >
                <span>Open in Library</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>

            {likedTracks.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {likedTracks.slice(0, 6).map((track) => (
                  <div
                    key={track.id}
                    onClick={() => playTrack(track, likedTracks)}
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] cursor-pointer transition-all border border-white/[0.05] group"
                  >
                    <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#161923] shrink-0 relative">
                      {track.artwork ? (
                        <img src={track.artwork} alt={track.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-500">
                          <Music2 className="w-5 h-5" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[var(--aura-accent,#00e5ff)]">
                        <Play className="w-4 h-4 fill-current" />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{track.title}</p>
                      <p className="text-[10px] text-slate-400 truncate">{track.artist}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                No liked tracks yet. Tap the heart icon on any track to bookmark it.
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-[#0e1017] border border-white/[0.08]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <ListMusic className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
                  <span>Custom Playlists ({playlists.length})</span>
                </h3>
                <p className="text-xs text-slate-400">Personal mixes and imported sets</p>
              </div>
              <button
                onClick={() => setActiveView('library', 'playlists')}
                className="text-xs text-[var(--aura-accent,#00e5ff)] hover:underline flex items-center gap-1 font-medium"
              >
                <span>Manage</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>

            {playlists.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {playlists.slice(0, 4).map((pl) => (
                  <div
                    key={pl.id}
                    onClick={() => setActiveView('playlist', pl.id)}
                    className="p-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] cursor-pointer transition-all border border-white/[0.05] group flex flex-col gap-2"
                  >
                    <div className="aspect-square rounded-lg overflow-hidden bg-[#161923]">
                      {pl.coverUrl ? (
                        <img src={pl.coverUrl} alt={pl.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-500">
                          <ListMusic className="w-7 h-7" />
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white truncate">{pl.title}</p>
                      <p className="text-[10px] text-slate-400 font-mono">{pl.trackIds?.length || 0} tracks</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                No custom playlists yet. Create or import a playlist from Library.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: EDIT PROFILE                                                  */}
      {/* ==================================================================== */}
      {activeTab === 'edit' && (
        <div className="p-5 sm:p-6 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col gap-5 animate-in fade-in duration-200">
          <div>
            <h3 className="text-base font-bold text-white">Edit Profile Details</h3>
            <p className="text-xs text-slate-400">Customize your display name, handle, avatar, and soundscapes.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-300">Display Name</label>
              <input
                type="text"
                value={editForm.displayName}
                onChange={(e) => updateEditField('displayName', e.target.value)}
                maxLength={50}
                className="px-3.5 py-2.5 rounded-xl bg-[#131620] border border-white/[0.1] text-white text-xs focus:border-[var(--aura-accent,#00e5ff)] focus:outline-none"
                placeholder="Your listener name"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">Username</label>
                {usernameCheck.checking ? (
                  <span className="text-[10px] text-slate-400 font-mono">Checking...</span>
                ) : usernameCheck.available ? (
                  <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Available
                  </span>
                ) : (
                  <span className="text-[10px] text-rose-400 font-mono">
                    {usernameCheck.reason || 'Unavailable'}
                  </span>
                )}
              </div>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs text-slate-500 font-mono">@</span>
                <input
                  type="text"
                  value={editForm.username}
                  onChange={(e) => updateEditField('username', e.target.value)}
                  maxLength={30}
                  className="w-full pl-8 pr-4 py-2.5 rounded-xl bg-[#131620] border border-white/[0.1] text-white text-xs font-mono focus:border-[var(--aura-accent,#00e5ff)] focus:outline-none"
                  placeholder="username"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label className="text-xs font-semibold text-slate-300">Avatar Image URL</label>
              <input
                type="text"
                value={editForm.avatarUrl}
                onChange={(e) => updateEditField('avatarUrl', e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[#131620] border border-white/[0.1] text-white text-xs focus:border-[var(--aura-accent,#00e5ff)] focus:outline-none"
                placeholder="https://..."
              />
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] text-slate-500">Presets:</span>
                {PRESET_AVATARS.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => updateEditField('avatarUrl', url)}
                    className="w-7 h-7 rounded-lg overflow-hidden border border-white/10 hover:border-[var(--aura-accent,#00e5ff)]"
                  >
                    <img src={url} alt={`Preset ${idx}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label className="text-xs font-semibold text-slate-300">Cover Banner URL</label>
              <input
                type="text"
                value={editForm.bannerUrl}
                onChange={(e) => updateEditField('bannerUrl', e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[#131620] border border-white/[0.1] text-white text-xs focus:border-[var(--aura-accent,#00e5ff)] focus:outline-none"
                placeholder="https://..."
              />
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] text-slate-500">Banners:</span>
                {PRESET_BANNERS.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => updateEditField('bannerUrl', url)}
                    className="h-6 w-12 rounded-lg overflow-hidden border border-white/10 hover:border-[var(--aura-accent,#00e5ff)]"
                  >
                    <img src={url} alt={`Banner ${idx}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">Bio</label>
                <span className="text-[10px] text-slate-500 font-mono">{editForm.bio.length} / 300</span>
              </div>
              <textarea
                value={editForm.bio}
                onChange={(e) => updateEditField('bio', e.target.value)}
                maxLength={300}
                rows={3}
                className="px-3.5 py-2.5 rounded-xl bg-[#131620] border border-white/[0.1] text-white text-xs focus:border-[var(--aura-accent,#00e5ff)] focus:outline-none resize-none"
                placeholder="Write a short summary of your musical taste..."
              />
            </div>

            <div className="flex flex-col gap-2 md:col-span-2">
              <label className="text-xs font-semibold text-slate-300">Favorite Genres (Up to 8)</label>
              <div className="flex flex-wrap gap-1.5">
                {GENRE_OPTIONS.map((g) => {
                  const isSelected = editForm.favoriteGenres.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleGenre(g)}
                      className={`text-xs px-3 py-1.5 rounded-xl font-medium border transition-all ${
                        isSelected
                          ? 'bg-[var(--aura-accent,#00e5ff)] text-black border-[var(--aura-accent,#00e5ff)] font-bold'
                          : 'bg-white/[0.03] text-slate-300 border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 md:col-span-2">
              <label className="text-xs font-semibold text-slate-300">Favorite Artists</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newArtistInput}
                  onChange={(e) => setNewArtistInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddArtist();
                    }
                  }}
                  className="flex-1 px-3.5 py-2 rounded-xl bg-[#131620] border border-white/[0.1] text-white text-xs focus:border-[var(--aura-accent,#00e5ff)] focus:outline-none"
                  placeholder="e.g. Thaman S, Anirudh Ravichander, The Weeknd..."
                />
                <button
                  type="button"
                  onClick={handleAddArtist}
                  className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
              {editForm.favoriteArtists.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {editForm.favoriteArtists.map((art) => (
                    <span
                      key={art}
                      className="text-xs px-2.5 py-1 rounded-lg bg-white/[0.05] text-white border border-white/[0.08] flex items-center gap-1.5"
                    >
                      <span>{art}</span>
                      <button type="button" onClick={() => handleRemoveArtist(art)} className="text-slate-400 hover:text-white">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-white/[0.06] flex items-center justify-end gap-3">
            <button onClick={() => setActiveTab('identity')} className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white">
              Cancel
            </button>
            <button
              onClick={saveProfileChanges}
              disabled={isSaving || usernameCheck.available === false}
              className="px-5 py-2.5 rounded-xl bg-[var(--aura-accent,#00e5ff)] text-black font-bold text-xs flex items-center gap-2 disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{isSaving ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: PRIVACY & DATA SECURITY                                       */}
      {/* ==================================================================== */}
      {activeTab === 'privacy' && (
        <div className="p-5 sm:p-6 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col gap-5 animate-in fade-in duration-200">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              <span>Privacy & Data Sovereignty</span>
            </h3>
            <p className="text-xs text-slate-400">Control visibility, export your JSON archive, or clear local telemetry.</p>
          </div>

          <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-white">Private Profile Mode</p>
              <p className="text-[11px] text-slate-400">Hide insights and rotation data from external listeners.</p>
            </div>
            <button
              onClick={() => updateEditField('isPrivate', !editForm.isPrivate)}
              className={`w-11 h-6 rounded-full transition-colors relative p-1 shrink-0 ${
                editForm.isPrivate ? 'bg-[var(--aura-accent,#00e5ff)]' : 'bg-white/15'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-[#090a0f] transition-transform ${
                  editForm.isPrivate ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex flex-col gap-2.5">
            {[
              { key: 'showListeningActivity', label: 'Broadcast Live Listening Activity' },
              { key: 'showTopArtists', label: 'Display Top Artists on Public Profile' },
              { key: 'showTopTracks', label: 'Display Top Tracks on Public Profile' },
              { key: 'showLikedSongs', label: 'Display Liked Songs Counter' },
              { key: 'showPlaylists', label: 'Show Public Playlists' },
            ].map((item) => (
              <div
                key={item.key}
                className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.05] flex items-center justify-between"
              >
                <p className="text-xs font-medium text-white">{item.label}</p>
                <button
                  onClick={() =>
                    updateEditField('privacySettings', {
                      ...editForm.privacySettings,
                      [item.key]: !(editForm.privacySettings as any)[item.key],
                    })
                  }
                  className={`w-10 h-5 rounded-full transition-colors relative p-0.5 shrink-0 ${
                    (editForm.privacySettings as any)[item.key] ? 'bg-emerald-500' : 'bg-white/15'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white transition-transform ${
                      (editForm.privacySettings as any)[item.key] ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              onClick={saveProfileChanges}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Save Privacy Settings</span>
            </button>
          </div>

          <div className="pt-4 border-t border-white/[0.06] flex flex-col gap-3">
            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-white">Export JSON Archive</p>
                <p className="text-[11px] text-slate-400">Download your profile, likes, and playlist metadata.</p>
              </div>
              <button
                onClick={handleExportJSON}
                className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-medium flex items-center gap-1.5 border border-white/10 shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
                <span>Export</span>
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-amber-300">Reset Taste Telemetry</p>
                <p className="text-[11px] text-slate-400">Clear logged play events and rebuild recommendations fresh.</p>
              </div>
              <button
                onClick={() => setShowResetConfirm(true)}
                className="px-3.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/20 text-xs font-medium flex items-center gap-1.5 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-500/5 border border-rose-500/20 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-rose-400">Delete Account & Data</p>
                <p className="text-[11px] text-slate-400">Permanently erase cloud profile and credentials.</p>
              </div>
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 text-xs font-medium flex items-center gap-1.5 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialogs */}
      {showResetConfirm && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="p-6 rounded-2xl bg-[#0e1017] border border-white/10 max-w-md w-full flex flex-col gap-4">
            <h3 className="text-base font-bold text-white">Reset Listening Telemetry?</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              This clears your logged listening history and recommendation taste affinity weights.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowResetConfirm(false)} className="px-4 py-2 text-xs text-slate-400 hover:text-white">
                Cancel
              </button>
              <button
                onClick={async () => {
                  setShowResetConfirm(false);
                  await resetTelemetry();
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-semibold"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="p-6 rounded-2xl bg-[#0e1017] border border-rose-500/20 max-w-md w-full flex flex-col gap-4">
            <h3 className="text-base font-bold text-rose-400">Delete Account?</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              All cloud profiles, synced favorites, playlists, and telemetry will be permanently removed.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowDeleteConfirm(false)} className="px-4 py-2 text-xs text-slate-400 hover:text-white">
                Cancel
              </button>
              <button
                onClick={async () => {
                  setShowDeleteConfirm(false);
                  await deleteAccount();
                }}
                className="px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-semibold"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
