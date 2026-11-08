import React, { useEffect, useState } from 'react';
import {
  User,
  Sparkles,
  Shield,
  Edit3,
  Heart,
  ListMusic,
  Clock,
  Flame,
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
  Compass,
  Headphones,
  Music2,
  Calendar,
  X,
  Plus,
  ExternalLink,
} from 'lucide-react';
import { useProfileStore } from '../../stores/useProfileStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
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
  'Lossless Audio',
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
  'Soundtrack',
  'Synthwave',
  'Folk',
  'Acoustic',
];

export const ProfileView: React.FC = () => {
  const {
    profile,
    musicIdentity,
    stats,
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

  const { user: authUser, isAuthenticated, setAuthModalOpen } = useAuthStore();
  const playTrack = useAudioStore((state) => state.playTrack);
  const { allTracks, likedTracks, playlists } = useLibraryStore();
  const setActiveView = useUIStore((state) => state.setActiveView);

  const [usernameCheck, setUsernameCheck] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });
  const [newArtistInput, setNewArtistInput] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  useEffect(() => {
    loadProfile(authUser?.id);
  }, [authUser?.id, loadProfile]);

  // Username live debounce check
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



  // Export JSON handler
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
    } else {
      if (current.length < 8) current.push(genre);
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
      <div className="flex flex-col items-center justify-center min-h-[500px] gap-3 text-aura-muted">
        <Loader2 className="w-8 h-8 animate-spin text-[#f3c5a6]" />
        <span className="text-sm font-mono tracking-wider">Loading Sonic Identity...</span>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pb-28 animate-in fade-in duration-300 max-w-6xl mx-auto">
      {/* Feedback Alerts */}
      {error && (
        <div className="flex items-center justify-between p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-300 text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={clearFeedback} className="p-1 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="flex items-center justify-between p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button onClick={clearFeedback} className="p-1 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Guest Mode Notice */}
      {!isAuthenticated && (
        <div className="p-4 rounded-2xl bg-[#1c1612] border border-[#f3c5a6]/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#f3c5a6]/10 flex items-center justify-center text-[#f3c5a6]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#fbf6f1]">Local Session (Guest Profile)</p>
              <p className="text-[11px] text-[#8f867e]">
                Sign in to persist your music identity, cloud-sync taste preferences, and unlock social features.
              </p>
            </div>
          </div>
          <button
            onClick={() => setAuthModalOpen(true, 'login')}
            className="px-4 py-2 rounded-xl bg-[#f3c5a6] text-[#141210] font-semibold text-xs hover:bg-[#ebd0be] transition-colors"
          >
            Sign In / Register
          </button>
        </div>
      )}

      {/* Hero Header Card */}
      <div className="rounded-3xl overflow-hidden bg-[#141210] border border-white/[0.08] shadow-2xl relative">
        {/* Banner */}
        <div className="h-44 sm:h-56 w-full relative overflow-hidden bg-[#1f1b17]">
          {profile?.bannerUrl ? (
            <img
              src={profile.bannerUrl}
              alt="Profile Banner"
              className="w-full h-full object-cover opacity-75"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-r from-[#201814] via-[#141210] to-[#251e18]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#141210] via-transparent to-black/30" />

          {/* Quick Edit Banner Trigger */}
          <button
            onClick={() => setActiveTab('edit')}
            className="absolute top-4 right-4 px-3 py-1.5 rounded-xl bg-black/50 hover:bg-black/75 backdrop-blur-md text-white/80 hover:text-white border border-white/10 text-xs font-medium flex items-center gap-1.5 transition-all"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Customize Cover</span>
          </button>
        </div>

        {/* Profile Identity Bar */}
        <div className="px-6 pb-6 pt-0 relative flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 -mt-16 sm:-mt-20">
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-5">
            {/* Avatar */}
            <div className="relative group">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden bg-[#24201c] border-4 border-[#141210] shadow-2xl flex-shrink-0">
                {profile?.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#f3c5a6]">
                    <User className="w-10 h-10" />
                  </div>
                )}
              </div>
              <button
                onClick={() => setActiveTab('edit')}
                className="absolute inset-0 rounded-2xl bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-medium"
              >
                Change
              </button>
            </div>

            {/* Names & Bio */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-black text-[#fbf6f1] tracking-tight">
                  {profile?.displayName || profile?.name || 'AURA Listener'}
                </h1>
                <span className="text-xs font-mono text-[#f3c5a6] bg-[#f3c5a6]/10 px-2.5 py-0.5 rounded-full border border-[#f3c5a6]/20">
                  @{profile?.username || 'listener'}
                </span>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full border flex items-center gap-1 font-mono ${
                    profile?.isPrivate
                      ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                      : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                  }`}
                >
                  {profile?.isPrivate ? <Lock className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                  <span>{profile?.isPrivate ? 'Private' : 'Public Profile'}</span>
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#b5aba1] max-w-xl leading-relaxed mt-1">
                {profile?.bio || 'Audiophile exploring soundscapes and master audio on AURA.'}
              </p>

              {/* Favorite Genre Tags */}
              {profile?.favoriteGenres && profile.favoriteGenres.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap mt-2">
                  {profile.favoriteGenres.map((g) => (
                    <span
                      key={g}
                      className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-md bg-white/[0.04] text-[#d6cbc2] border border-white/[0.06]"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              onClick={() => setActiveTab('edit')}
              className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-semibold flex items-center justify-center gap-2 border border-white/[0.08] transition-all"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#f3c5a6]" />
              <span>Edit Profile</span>
            </button>
            <button
              onClick={() => setActiveTab('privacy')}
              className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-[#8f867e] hover:text-white border border-white/[0.06] text-xs transition-colors"
              title="Privacy & Data Settings"
            >
              <Shield className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI Stats Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-[#141210] border border-white/[0.06] flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between text-[#8f867e]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Listening</span>
            <Clock className="w-4 h-4 text-[#f3c5a6]" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-black text-white">{stats?.totalListeningHours || 0}</span>
            <span className="text-xs text-[#8f867e] ml-1 font-mono">hours</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#141210] border border-white/[0.06] flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between text-[#8f867e]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Favorites</span>
            <Heart className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-black text-white">{stats?.likedSongsCount || 0}</span>
            <span className="text-xs text-[#8f867e] ml-1 font-mono">liked</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#141210] border border-white/[0.06] flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between text-[#8f867e]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Playlists</span>
            <ListMusic className="w-4 h-4 text-aura-cyan" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-black text-white">{stats?.playlistsCount || 0}</span>
            <span className="text-xs text-[#8f867e] ml-1 font-mono">curated</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#141210] border border-white/[0.06] flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between text-[#8f867e]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Sonic Streak</span>
            <Flame className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-black text-white">{stats?.streakDays || 1}</span>
            <span className="text-xs text-[#8f867e] ml-1 font-mono">days</span>
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 p-4 rounded-2xl bg-[#141210] border border-white/[0.06] flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between text-[#8f867e]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Top Taste</span>
            <Disc className="w-4 h-4 text-purple-400" />
          </div>
          <div className="mt-2 truncate">
            <span className="text-base font-bold text-white truncate block">
              {stats?.favoriteGenre || 'Lossless'}
            </span>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-2 border-b border-white/[0.06] pb-1 overflow-x-auto scrollbar-none">
        <button
          onClick={() => setActiveTab('identity')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium text-xs transition-all ${
            activeTab === 'identity'
              ? 'bg-[#251e1a] text-[#f3c5a6] font-semibold shadow-inner'
              : 'text-[#8f867e] hover:text-white hover:bg-white/[0.03]'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Music Identity</span>
        </button>

        <button
          onClick={() => setActiveTab('highlights')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium text-xs transition-all ${
            activeTab === 'highlights'
              ? 'bg-[#251e1a] text-[#f3c5a6] font-semibold shadow-inner'
              : 'text-[#8f867e] hover:text-white hover:bg-white/[0.03]'
          }`}
        >
          <Music2 className="w-4 h-4" />
          <span>Library Highlights</span>
        </button>

        <button
          onClick={() => setActiveTab('edit')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium text-xs transition-all ${
            activeTab === 'edit'
              ? 'bg-[#251e1a] text-[#f3c5a6] font-semibold shadow-inner'
              : 'text-[#8f867e] hover:text-white hover:bg-white/[0.03]'
          }`}
        >
          <Edit3 className="w-4 h-4" />
          <span>Edit Profile</span>
        </button>

        <button
          onClick={() => setActiveTab('privacy')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium text-xs transition-all ${
            activeTab === 'privacy'
              ? 'bg-[#251e1a] text-[#f3c5a6] font-semibold shadow-inner'
              : 'text-[#8f867e] hover:text-white hover:bg-white/[0.03]'
          }`}
        >
          <Shield className="w-4 h-4" />
          <span>Privacy & Security</span>
        </button>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: MUSIC IDENTITY                                               */}
      {/* ==================================================================== */}
      {activeTab === 'identity' && (
        <div className="flex flex-col gap-6 animate-in fade-in duration-200">
          {/* Personality Card */}
          <div className="p-6 rounded-3xl bg-gradient-to-br from-[#1c1612] via-[#141210] to-[#1a1715] border border-[#f3c5a6]/20 relative overflow-hidden shadow-xl">
            <div className="absolute top-0 right-0 w-80 h-80 rounded-full blur-3xl bg-[#f3c5a6]/5 pointer-events-none" />

            <div className="flex items-center justify-between mb-4">
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#f3c5a6] font-bold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Auditory Personality Archetype
              </span>
              <button
                onClick={refreshMusicIdentity}
                className="p-1 rounded-lg hover:bg-white/5 text-[#8f867e] hover:text-[#f3c5a6] text-xs flex items-center gap-1"
                title="Recompute taste identity"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="text-[10px] font-mono">Refresh</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  {musicIdentity?.soundPersonality || 'Audiophile Explorer'}
                </h2>
                <p className="text-xs sm:text-sm text-[#b5aba1] max-w-2xl mt-1 leading-relaxed">
                  {musicIdentity?.soundPersonalityDescription ||
                    'Your listening signature is driven by curiosity, high acoustic fidelity, and nuanced melodic structures.'}
                </p>
              </div>

              {/* Trait Pills */}
              <div className="flex flex-wrap gap-1.5 sm:justify-end">
                {(musicIdentity?.soundPersonalityTraits || ['High Fidelity', 'Acoustic Seeker']).map((t) => (
                  <span
                    key={t}
                    className="text-xs font-semibold px-3 py-1 rounded-xl bg-[#f3c5a6]/10 text-[#f3c5a6] border border-[#f3c5a6]/20 shadow-sm"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>

            {/* Discovery vs Devotee Ratio Meter */}
            <div className="mt-6 pt-4 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#8f867e]">
                <Compass className="w-4 h-4 text-[#f3c5a6]" />
                <span>Exploration Index:</span>
                <span className="text-white font-mono font-bold">
                  {Math.round((musicIdentity?.discoveryRatio || 0.5) * 100)}% Explorer
                </span>
                <span className="text-white/40">/</span>
                <span className="text-white font-mono">
                  {100 - Math.round((musicIdentity?.discoveryRatio || 0.5) * 100)}% Devotee
                </span>
              </div>

              <div className="w-full sm:w-64 h-2 rounded-full bg-white/[0.06] overflow-hidden flex">
                <div
                  className="h-full bg-gradient-to-r from-[#f3c5a6] to-[#d4a373] rounded-full transition-all duration-500"
                  style={{ width: `${Math.round((musicIdentity?.discoveryRatio || 0.5) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Grid: Circadian Rhythm & Genre Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Listening Clock / Circadian Rhythm */}
            <div className="p-6 rounded-3xl bg-[#141210] border border-white/[0.06] flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-widest text-aura-cyan font-bold flex items-center gap-1.5 mb-1">
                  <Clock className="w-3.5 h-3.5" /> Circadian Rhythm
                </span>
                <h3 className="text-lg font-bold text-white">When You Listen</h3>
                <p className="text-xs text-[#8f867e] mt-0.5">
                  Your peak acoustic immersion occurs during{' '}
                  <strong className="text-[#f3c5a6]">
                    {musicIdentity?.listeningClock?.peakPeriod || 'Evening'}
                  </strong>{' '}
                  hours.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-2 mt-6">
                {[
                  { label: 'Morning', val: musicIdentity?.listeningClock?.morning || 15, sub: '5am - 12pm' },
                  { label: 'Afternoon', val: musicIdentity?.listeningClock?.afternoon || 25, sub: '12pm - 5pm' },
                  { label: 'Evening', val: musicIdentity?.listeningClock?.evening || 40, sub: '5pm - 10pm' },
                  { label: 'Night Owl', val: musicIdentity?.listeningClock?.night || 20, sub: '10pm - 5am' },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`p-3 rounded-2xl border text-center flex flex-col justify-between ${
                      musicIdentity?.listeningClock?.peakPeriod === item.label
                        ? 'bg-[#f3c5a6]/10 border-[#f3c5a6]/30 text-[#f3c5a6]'
                        : 'bg-white/[0.02] border-white/[0.04] text-[#8f867e]'
                    }`}
                  >
                    <span className="text-[10px] font-semibold uppercase">{item.label}</span>
                    <span className="text-xl font-black text-white my-1">{item.val}%</span>
                    <span className="text-[9px] text-[#6e665f] font-mono">{item.sub}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Genres Breakdown */}
            <div className="p-6 rounded-3xl bg-[#141210] border border-white/[0.06] flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-widest text-aura-violet font-bold flex items-center gap-1.5 mb-1">
                  <Disc className="w-3.5 h-3.5" /> Frequency Spectrum
                </span>
                <h3 className="text-lg font-bold text-white">Top Genre Distribution</h3>
                <p className="text-xs text-[#8f867e] mt-0.5">
                  Proportion of time devoted to your favorite acoustic territories.
                </p>
              </div>

              <div className="flex flex-col gap-3 mt-4">
                {musicIdentity?.topGenres && musicIdentity.topGenres.length > 0 ? (
                  musicIdentity.topGenres.map((g) => (
                    <div key={g.genre} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs font-medium">
                        <span className="text-white">{g.genre}</span>
                        <span className="text-[#8f867e] font-mono">{g.percentage}%</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#f3c5a6] to-[#c48d6c] rounded-full"
                          style={{ width: `${g.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="py-6 text-center text-xs text-[#8f867e]">
                    Start listening to tracks to record your genre profile.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Grid: Top Artists & Top Tracks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top Artists */}
            <div className="p-6 rounded-3xl bg-[#141210] border border-white/[0.06]">
              <span className="text-[11px] font-mono uppercase tracking-widest text-emerald-400 font-bold flex items-center gap-1.5 mb-1">
                <Headphones className="w-3.5 h-3.5" /> Signature Soundmakers
              </span>
              <h3 className="text-lg font-bold text-white mb-4">Most Listened Artists</h3>

              <div className="flex flex-col gap-2">
                {musicIdentity?.topArtists && musicIdentity.topArtists.length > 0 ? (
                  musicIdentity.topArtists.map((art, idx) => (
                    <div
                      key={art.artist}
                      className="flex items-center justify-between p-2.5 rounded-2xl hover:bg-white/[0.04] transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-5 text-center text-xs font-mono font-bold text-[#6e665f]">
                          {idx + 1}
                        </span>
                        <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#24201c] flex-shrink-0 border border-white/[0.06]">
                          {art.avatarUrl ? (
                            <img src={art.avatarUrl} alt={art.artist} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#8f867e]">
                              <User className="w-4 h-4" />
                            </div>
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-white">{art.artist}</p>
                          <p className="text-[10px] text-[#8f867e] font-mono">
                            {Math.round(art.durationSeconds / 60)} minutes listened
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-[#f3c5a6] font-semibold bg-[#f3c5a6]/10 px-2 py-0.5 rounded-lg">
                        {art.playCount} plays
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="py-8 text-center text-xs text-[#8f867e]">
                    No artist history logged yet. Play tracks to populate your top artists.
                  </div>
                )}
              </div>
            </div>

            {/* Top Tracks */}
            <div className="p-6 rounded-3xl bg-[#141210] border border-white/[0.06]">
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#f3c5a6] font-bold flex items-center gap-1.5 mb-1">
                <Music2 className="w-3.5 h-3.5" /> High Rotation
              </span>
              <h3 className="text-lg font-bold text-white mb-4">Your Most-Played Tracks</h3>

              <div className="flex flex-col gap-2">
                {musicIdentity?.topTracks && musicIdentity.topTracks.length > 0 ? (
                  musicIdentity.topTracks.map((trk, idx) => {
                    const matchedTrack = allTracks.find((t) => t.id === trk.trackId);
                    return (
                      <div
                        key={trk.trackId}
                        className="flex items-center justify-between p-2 rounded-2xl hover:bg-white/[0.04] transition-colors group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-center text-xs font-mono font-bold text-[#6e665f]">
                            {idx + 1}
                          </span>
                          <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#24201c] flex-shrink-0 relative">
                            {trk.artworkUrl ? (
                              <img src={trk.artworkUrl} alt={trk.title} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#8f867e]">
                                <Music2 className="w-4 h-4" />
                              </div>
                            )}
                            {matchedTrack && (
                              <button
                                onClick={() => playTrack(matchedTrack)}
                                className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[#f3c5a6]"
                              >
                                <Play className="w-4 h-4 fill-current" />
                              </button>
                            )}
                          </div>
                          <div className="min-w-0 pr-2">
                            <p className="text-xs font-semibold text-white truncate">{trk.title}</p>
                            <p className="text-[10px] text-[#8f867e] truncate">{trk.artist}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                            {Math.round(trk.completionRate * 100)}% finished
                          </span>
                          <span className="text-xs font-mono text-[#f3c5a6] font-semibold bg-[#f3c5a6]/10 px-2 py-0.5 rounded-lg">
                            {trk.playCount} plays
                          </span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="py-8 text-center text-xs text-[#8f867e]">
                    No track telemetry recorded yet.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: LIBRARY HIGHLIGHTS                                           */}
      {/* ==================================================================== */}
      {activeTab === 'highlights' && (
        <div className="flex flex-col gap-6 animate-in fade-in duration-200">
          {/* Liked Songs Preview */}
          <div className="p-6 rounded-3xl bg-[#141210] border border-white/[0.06]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-400 fill-current" />
                  <span>Liked Songs</span>
                </h3>
                <p className="text-xs text-[#8f867e]">
                  {likedTracks.length} tracks permanently bookmarked in your collection
                </p>
              </div>
              <button
                onClick={() => setActiveView('library', 'liked')}
                className="text-xs text-[#f3c5a6] hover:underline flex items-center gap-1 font-medium"
              >
                <span>View All</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>

            {likedTracks.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {likedTracks.slice(0, 6).map((track) => (
                  <div
                    key={track.id}
                    onClick={() => playTrack(track)}
                    className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.02] hover:bg-white/[0.06] cursor-pointer transition-all border border-white/[0.04] group"
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#24201c] flex-shrink-0 relative">
                      {track.artwork ? (
                        <img src={track.artwork} alt={track.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#8f867e]">
                          <Music2 className="w-5 h-5" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[#f3c5a6]">
                        <Play className="w-4 h-4 fill-current" />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{track.title}</p>
                      <p className="text-[10px] text-[#8f867e] truncate">{track.artist}</p>
                      <span className="text-[9px] font-mono text-[#f3c5a6]">{track.codec || 'MP3'}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-[#8f867e]">
                No liked tracks yet. Tap the heart on any track to save it to your profile.
              </div>
            )}
          </div>

          {/* User Playlists */}
          <div className="p-6 rounded-3xl bg-[#141210] border border-white/[0.06]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <ListMusic className="w-4 h-4 text-aura-cyan" />
                  <span>Curated Playlists</span>
                </h3>
                <p className="text-xs text-[#8f867e]">{playlists.length} custom playlists created</p>
              </div>
              <button
                onClick={() => setActiveView('library', 'playlists')}
                className="text-xs text-[#f3c5a6] hover:underline flex items-center gap-1 font-medium"
              >
                <span>Manage Playlists</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>

            {playlists.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {playlists.slice(0, 4).map((pl) => (
                  <div
                    key={pl.id}
                    onClick={() => setActiveView('playlist', pl.id)}
                    className="p-3 rounded-2xl bg-white/[0.02] hover:bg-white/[0.06] cursor-pointer transition-all border border-white/[0.04] group flex flex-col gap-2.5"
                  >
                    <div className="aspect-square rounded-xl overflow-hidden bg-[#24201c] relative">
                      {pl.coverUrl ? (
                        <img src={pl.coverUrl} alt={pl.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#8f867e]">
                          <ListMusic className="w-8 h-8" />
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white truncate">{pl.title}</p>
                      <p className="text-[10px] text-[#8f867e] font-mono">{pl.trackIds?.length || 0} tracks</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-[#8f867e]">
                No playlists created yet. Create playlists from the sidebar.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: EDIT PROFILE                                                 */}
      {/* ==================================================================== */}
      {activeTab === 'edit' && (
        <div className="p-6 rounded-3xl bg-[#141210] border border-white/[0.06] flex flex-col gap-6 animate-in fade-in duration-200">
          <div>
            <h3 className="text-lg font-bold text-white">Edit Profile Details</h3>
            <p className="text-xs text-[#8f867e]">
              Manage your public persona, handles, and musical affinities.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Display Name */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-[#b5aba1]">Display Name</label>
              <input
                type="text"
                value={editForm.displayName}
                onChange={(e) => updateEditField('displayName', e.target.value)}
                maxLength={50}
                className="px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs focus:border-[#f3c5a6] focus:outline-none"
                placeholder="Your listener name"
              />
            </div>

            {/* Username */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#b5aba1]">Unique Username</label>
                {usernameCheck.checking ? (
                  <span className="text-[10px] text-[#8f867e] font-mono">Checking...</span>
                ) : usernameCheck.available ? (
                  <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Available
                  </span>
                ) : (
                  <span className="text-[10px] text-red-400 font-mono">
                    {usernameCheck.reason || 'Unavailable'}
                  </span>
                )}
              </div>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs text-[#8f867e] font-mono">@</span>
                <input
                  type="text"
                  value={editForm.username}
                  onChange={(e) => updateEditField('username', e.target.value)}
                  maxLength={30}
                  className="w-full pl-8 pr-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs font-mono focus:border-[#f3c5a6] focus:outline-none"
                  placeholder="username"
                />
              </div>
            </div>

            {/* Avatar URL */}
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label className="text-xs font-semibold text-[#b5aba1]">Avatar Picture URL</label>
              <input
                type="text"
                value={editForm.avatarUrl}
                onChange={(e) => updateEditField('avatarUrl', e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs focus:border-[#f3c5a6] focus:outline-none"
                placeholder="https://..."
              />
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] text-[#8f867e]">Quick Presets:</span>
                {PRESET_AVATARS.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => updateEditField('avatarUrl', url)}
                    className="w-6 h-6 rounded-lg overflow-hidden border border-white/10 hover:border-[#f3c5a6]"
                  >
                    <img src={url} alt={`Preset ${idx}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            {/* Banner URL */}
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label className="text-xs font-semibold text-[#b5aba1]">Cover Banner URL</label>
              <input
                type="text"
                value={editForm.bannerUrl}
                onChange={(e) => updateEditField('bannerUrl', e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs focus:border-[#f3c5a6] focus:outline-none"
                placeholder="https://..."
              />
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] text-[#8f867e]">Preset Banners:</span>
                {PRESET_BANNERS.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => updateEditField('bannerUrl', url)}
                    className="h-6 w-12 rounded-lg overflow-hidden border border-white/10 hover:border-[#f3c5a6]"
                  >
                    <img src={url} alt={`Banner ${idx}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            {/* Bio */}
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#b5aba1]">Bio</label>
                <span className="text-[10px] text-[#8f867e] font-mono">
                  {editForm.bio.length} / 300
                </span>
              </div>
              <textarea
                value={editForm.bio}
                onChange={(e) => updateEditField('bio', e.target.value)}
                maxLength={300}
                rows={3}
                className="px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs focus:border-[#f3c5a6] focus:outline-none resize-none"
                placeholder="Write a short summary of your musical passion and preferred listening setups..."
              />
            </div>

            {/* Favorite Genres Picker */}
            <div className="flex flex-col gap-2 md:col-span-2">
              <label className="text-xs font-semibold text-[#b5aba1]">
                Favorite Soundscapes & Genres (Select up to 8)
              </label>
              <div className="flex flex-wrap gap-2">
                {GENRE_OPTIONS.map((g) => {
                  const isSelected = editForm.favoriteGenres.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleGenre(g)}
                      className={`text-xs px-3 py-1.5 rounded-xl font-medium border transition-all ${
                        isSelected
                          ? 'bg-[#f3c5a6] text-[#141210] border-[#f3c5a6] font-semibold'
                          : 'bg-white/[0.03] text-[#b5aba1] border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Favorite Artists Input Tags */}
            <div className="flex flex-col gap-2 md:col-span-2">
              <label className="text-xs font-semibold text-[#b5aba1]">
                Favorite Artists & Producers
              </label>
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
                  className="flex-1 px-4 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs focus:border-[#f3c5a6] focus:outline-none"
                  placeholder="e.g. Nils Frahm, Daft Punk, Max Richter..."
                />
                <button
                  type="button"
                  onClick={handleAddArtist}
                  className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>

              {editForm.favoriteArtists.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {editForm.favoriteArtists.map((art) => (
                    <span
                      key={art}
                      className="text-xs px-2.5 py-1 rounded-xl bg-[#251e1a] text-[#f3c5a6] border border-[#f3c5a6]/20 flex items-center gap-1.5"
                    >
                      <span>{art}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveArtist(art)}
                        className="hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Save Button */}
          <div className="pt-4 border-t border-white/[0.06] flex items-center justify-end gap-3">
            <button
              onClick={() => setActiveTab('identity')}
              className="px-4 py-2.5 rounded-xl text-xs text-[#8f867e] hover:text-white"
            >
              Cancel
            </button>
            <button
              onClick={saveProfileChanges}
              disabled={isSaving || (usernameCheck.available === false)}
              className="px-6 py-2.5 rounded-xl bg-[#f3c5a6] hover:bg-[#ebd0be] text-[#141210] font-semibold text-xs flex items-center gap-2 shadow-lg disabled:opacity-50 transition-all"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{isSaving ? 'Saving Changes...' : 'Save Profile'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: PRIVACY & DATA SECURITY                                      */}
      {/* ==================================================================== */}
      {activeTab === 'privacy' && (
        <div className="p-6 rounded-3xl bg-[#141210] border border-white/[0.06] flex flex-col gap-6 animate-in fade-in duration-200">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Shield className="w-5 h-5 text-emerald-400" />
              <span>Privacy & Security Center</span>
            </h3>
            <p className="text-xs text-[#8f867e]">
              Manage who can view your profile, export your listening data, or reset telemetry.
            </p>
          </div>

          {/* Profile Visibility Toggle */}
          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.04] flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-white">Private Profile Mode</p>
              <p className="text-[11px] text-[#8f867e]">
                When enabled, your profile, listening insights, and top tracks are hidden from other listeners.
              </p>
            </div>
            <button
              onClick={() => updateEditField('isPrivate', !editForm.isPrivate)}
              className={`w-12 h-6 rounded-full transition-colors relative p-1 ${
                editForm.isPrivate ? 'bg-[#f3c5a6]' : 'bg-white/10'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-[#141210] transition-transform ${
                  editForm.isPrivate ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Granular Visibility Settings */}
          <div className="flex flex-col gap-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#b5aba1]">
              Granular Visibility Preferences
            </h4>

            {[
              {
                key: 'showListeningActivity',
                label: 'Broadcast Live Listening Activity',
                desc: 'Permits connected social rooms to see what track you are currently immersed in.',
              },
              {
                key: 'showTopArtists',
                label: 'Display Top Artists on Public Profile',
                desc: 'Permits visitors to see your top listened artist roster.',
              },
              {
                key: 'showTopTracks',
                label: 'Display Top Tracks on Public Profile',
                desc: 'Permits visitors to browse your high rotation tracks.',
              },
              {
                key: 'showLikedSongs',
                label: 'Display Liked Songs Counter',
                desc: 'Shares the count of tracks in your favorite library.',
              },
              {
                key: 'showPlaylists',
                label: 'Show Public Playlists',
                desc: 'Exposes playlists marked public to your profile visitors.',
              },
            ].map((item) => (
              <div
                key={item.key}
                className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.04] flex items-center justify-between"
              >
                <div>
                  <p className="text-xs font-medium text-white">{item.label}</p>
                  <p className="text-[10px] text-[#8f867e]">{item.desc}</p>
                </div>
                <button
                  onClick={() =>
                    updateEditField('privacySettings', {
                      ...editForm.privacySettings,
                      [item.key]: !(editForm.privacySettings as any)[item.key],
                    })
                  }
                  className={`w-10 h-5 rounded-full transition-colors relative p-0.5 ${
                    (editForm.privacySettings as any)[item.key] ? 'bg-emerald-500' : 'bg-white/10'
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

          {/* Save Privacy Settings Action */}
          <div className="flex justify-end">
            <button
              onClick={saveProfileChanges}
              disabled={isSaving}
              className="px-5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Save Privacy Preferences</span>
            </button>
          </div>

          {/* Data Export & Account Scrubber */}
          <div className="pt-6 border-t border-white/[0.06] flex flex-col gap-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#b5aba1]">
              Data Sovereignty & Lifecycle
            </h4>

            {/* Export JSON */}
            <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.04] flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-white">Export Your Music Data</p>
                <p className="text-[11px] text-[#8f867e]">
                  Download a complete JSON export of your profile, music identity, liked song IDs, and curated playlists.
                </p>
              </div>
              <button
                onClick={handleExportJSON}
                className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-medium flex items-center gap-2 border border-white/10 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#f3c5a6]" />
                <span>Export JSON</span>
              </button>
            </div>

            {/* Reset Telemetry */}
            <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-amber-300">Reset Taste Telemetry</p>
                <p className="text-[11px] text-[#8f867e]">
                  Clears logged listening events and resets recommendation taste weighting to start fresh.
                </p>
              </div>
              <button
                onClick={() => setShowResetConfirm(true)}
                className="px-4 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/20 text-xs font-medium flex items-center gap-2 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Telemetry</span>
              </button>
            </div>

            {/* Delete Account */}
            <div className="p-4 rounded-2xl bg-red-500/5 border border-red-500/20 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-red-400">Delete Account & Scrub Data</p>
                <p className="text-[11px] text-[#8f867e]">
                  Permanently deletes your cloud profile, listening telemetry, and account credentials.
                </p>
              </div>
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="px-4 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-xs font-medium flex items-center gap-2 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Account</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modals */}
      {showResetConfirm && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="p-6 rounded-3xl bg-[#141210] border border-white/10 max-w-md w-full flex flex-col gap-4">
            <h3 className="text-base font-bold text-white">Reset Listening Telemetry?</h3>
            <p className="text-xs text-[#8f867e] leading-relaxed">
              This will clear your logged listening sessions, reset your Sound Personality calculation, and restart recommendation affinity learning from scratch.
            </p>
            <div className="flex justify-end gap-2 mt-2">
              <button
                onClick={() => setShowResetConfirm(false)}
                className="px-4 py-2 rounded-xl text-xs text-[#8f867e] hover:text-white"
              >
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
          <div className="p-6 rounded-3xl bg-[#141210] border border-red-500/20 max-w-md w-full flex flex-col gap-4">
            <h3 className="text-base font-bold text-red-400">Permanently Delete Account?</h3>
            <p className="text-xs text-[#8f867e] leading-relaxed">
              This action cannot be undone. All cloud profiles, preferences, saved playlists, and telemetry will be scrubbed from the database.
            </p>
            <div className="flex justify-end gap-2 mt-2">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-xl text-xs text-[#8f867e] hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  setShowDeleteConfirm(false);
                  await deleteAccount();
                }}
                className="px-4 py-2 rounded-xl bg-red-500 text-white text-xs font-semibold"
              >
                Scrub All Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
