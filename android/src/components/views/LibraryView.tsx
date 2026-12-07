import React, { useState, useEffect, useMemo } from 'react';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { idbService } from '../../services/idbStorage';
import { Track } from '../../types/audio';
import { TrackRow } from '../common/TrackRow';
import { SectionHeader, EmptyState } from '../design-system';
import { useFeatureFlag } from '../../services/featureFlags.service';
import {
  Library,
  Heart,
  ListMusic,
  FolderOpen,
  Plus,
  Play,
  Shuffle,
  Download,
  HardDrive,
  Trash2,
  WifiOff,
  CheckCircle2,
  X,
  Clock,
  History,
  ArrowDownToLine,
  LayoutGrid,
  List,
} from 'lucide-react';
import { PlaylistImportModal } from '../library/PlaylistImportModal';

export const LibraryView: React.FC = () => {
  const allTracks = useLibraryStore((state) => state.allTracks);
  const localTracks = useLibraryStore((state) => state.localTracks);
  const likedSongIds = useLibraryStore((state) => state.likedSongIds);
  const storeLikedTracks = useLibraryStore((state) => state.likedTracks);
  const playlists = useLibraryStore((state) => state.playlists);
  const createPlaylist = useLibraryStore((state) => state.createPlaylist);

  const playTrack = useAudioStore((state) => state.playTrack);
  const setActiveView = useUIStore((state) => state.setActiveView);
  const selectedLibraryTab = useUIStore((state) => state.selectedLibraryTab);

  const downloads = useDownloadStore((state) => state.downloads);
  const loadDownloads = useDownloadStore((state) => state.loadDownloads);
  const storageUsage = useDownloadStore((state) => state.storageUsage);
  const removeDownload = useDownloadStore((state) => state.removeDownload);
  const clearAllDownloads = useDownloadStore((state) => state.clearAllDownloads);

  const [activeTab, setActiveTab] = useState<'playlists' | 'liked' | 'downloads' | 'recent' | 'local'>('playlists');
  const [playlistLayout, setPlaylistLayout] = useState<'grid' | 'list'>('grid');
  const [showStorageManager, setShowStorageManager] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  useEffect(() => {
    loadDownloads();
  }, [loadDownloads]);

  useEffect(() => {
    if (selectedLibraryTab) {
      if (selectedLibraryTab === 'liked') setActiveTab('liked');
      else if (selectedLibraryTab === 'playlists') setActiveTab('playlists');
      else if (selectedLibraryTab === 'local') setActiveTab('local');
    }
  }, [selectedLibraryTab]);

  // Deduplicate liked tracks
  const likedTracksMap = new Map<string, Track>();
  for (const t of storeLikedTracks) likedTracksMap.set(t.id, t);
  for (const t of allTracks) {
    if (likedSongIds.includes(t.id) && !likedTracksMap.has(t.id)) {
      likedTracksMap.set(t.id, t);
    }
  }
  const likedTracks = Array.from(likedTracksMap.values()).filter((t) => likedSongIds.includes(t.id));

  // Downloaded tracks
  const downloadedTracks: Track[] = downloads
    .filter((d): d is typeof d & { track: Track } => d.status === 'complete' && !!d.track)
    .map((d) => d.track);

  // Playback Timeline (derived from persistent audio history)
  const audioHistory = useAudioStore((state) => state.history);
  const recentTracks: Track[] = useMemo(() => {
    const source = audioHistory && audioHistory.length > 0 ? audioHistory : allTracks.slice(0, 20);
    return source.filter((t) => t && t.id && !t.id.startsWith('track-sample-'));
  }, [audioHistory, allTracks]);

  const timelineGroups = useMemo(() => {
    if (recentTracks.length === 0) return [];
    return [
      { label: 'Just Now', tracks: recentTracks.slice(0, 4) },
      { label: 'Earlier Today', tracks: recentTracks.slice(4, 10) },
      { label: 'Yesterday', tracks: recentTracks.slice(10, 18) },
      { label: 'Earlier This Week', tracks: recentTracks.slice(18, 30) },
    ].filter((g) => g.tracks.length > 0);
  }, [recentTracks]);

  const handleClearHistory = async () => {
    try {
      await idbService.saveRecentHistory([]);
      useAudioStore.setState({ history: [] });
    } catch {}
  };

  const handleCreatePlaylist = async () => {
    const pl = await createPlaylist('My Playlist', 'Created in Library');
    setActiveView('playlist', pl.id);
  };

  const handlePlayLikedAll = (shuffle = false) => {
    if (likedTracks.length === 0) return;
    if (shuffle) {
      const shuffled = [...likedTracks].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled);
    } else {
      playTrack(likedTracks[0], likedTracks);
    }
  };

  const isTimelineEnabled = useFeatureFlag('playbackTimeline');

  const tabs: {
    id: 'playlists' | 'liked' | 'downloads' | 'recent' | 'local';
    label: string;
    count: number;
    dot: string;
    activeClass: string;
  }[] = [
    { id: 'playlists', label: 'Playlists', count: playlists.length, dot: 'bg-cyan-400', activeClass: 'bg-[var(--aura-accent,#00e5ff)] text-black shadow-[0_0_15px_rgba(0,229,255,0.3)] font-black' },
    { id: 'liked', label: 'Liked Songs', count: likedTracks.length, dot: 'bg-rose-400', activeClass: 'bg-rose-500 text-white shadow-[0_0_15px_rgba(244,63,94,0.35)] font-black' },
    { id: 'downloads', label: 'Offline Downloads', count: downloadedTracks.length, dot: 'bg-emerald-400', activeClass: 'bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.3)] font-black' },
    ...(isTimelineEnabled ? [{ id: 'recent' as const, label: 'Playback Timeline', count: recentTracks.length, dot: 'bg-violet-400', activeClass: 'bg-violet-500 text-white shadow-[0_0_15px_rgba(139,92,246,0.35)] font-black' }] : []),
    { id: 'local', label: 'Local Files', count: localTracks.length, dot: 'bg-amber-400', activeClass: 'bg-amber-400 text-black shadow-[0_0_15px_rgba(251,191,36,0.3)] font-black' },
  ];

  const handlePlayPlaylist = (plId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const pl = playlists.find((p) => p.id === plId);
    if (!pl) return;
    const tracks = pl.trackIds
      .map((id) => allTracks.find((t) => t.id === id) || (pl as any).tracks?.find((t: any) => t.id === id))
      .filter(Boolean) as Track[];
    if (tracks.length > 0) {
      playTrack(tracks[0], tracks, {
        context: { type: 'playlist', id: pl.id, name: pl.title, tracks },
      });
    } else {
      setActiveView('playlist', pl.id);
    }
  };

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-5 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-white tracking-tight">Your Library</h1>
          <p className="text-xs text-slate-400 mt-0.5 truncate">Manage playlists, favorites, and offline tracks</p>
        </div>

        <button
          onClick={handleCreatePlaylist}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-white shrink-0 active:scale-95 transition-all"
        >
          <Plus className="w-4 h-4 text-[#00e5ff]" />
          <span>New Playlist</span>
        </button>
      </div>

      {/* Color-Tinted Filter Chips Bar */}
      <div className="w-full max-w-full min-w-0 flex gap-2 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-95 ${
                isSelected
                  ? tab.activeClass
                  : 'bg-white/[0.05] hover:bg-white/[0.09] text-slate-300 border border-white/[0.06]'
              }`}
            >
              {!isSelected && <span className={`w-1.5 h-1.5 rounded-full ${tab.dot}`} />}
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                    isSelected ? 'bg-black/20 font-bold' : 'bg-white/[0.05] text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Playlists */}
      {activeTab === 'playlists' && (
        <div className="w-full max-w-full min-w-0 flex flex-col gap-4">
          {/* Single Fixed Flagship Import Entry Card */}
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className="relative w-full overflow-hidden p-4 rounded-2xl bg-gradient-to-r from-[#131724] via-[#10141f] to-[#0d1018] border border-white/[0.1] hover:border-teal-400/50 text-left flex items-center justify-between gap-3.5 active:scale-[0.99] transition-all shadow-[0_12px_32px_rgba(0,0,0,0.45)] group"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full bg-teal-500/15 blur-2xl group-hover:bg-teal-400/25 transition-colors"
            />
            <div className="relative flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-400/25 to-cyan-500/10 text-teal-300 flex items-center justify-center shrink-0 border border-teal-400/35 shadow-inner group-hover:scale-105 transition-transform">
                <ArrowDownToLine className="w-5 h-5 text-teal-300" />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-white tracking-tight group-hover:text-teal-300 transition-colors">
                    Import Playlist
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-300 text-[9px] font-mono font-bold uppercase tracking-wider border border-teal-400/25">
                    320k Lossless Ready
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                  Spotify · YouTube · Apple Music · JioSaavn · Text
                </p>
              </div>
            </div>
            <span className="relative px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 text-black text-xs font-extrabold shrink-0 shadow-md shadow-teal-500/20 group-hover:brightness-110 transition-all">
              Transfer
            </span>
          </button>

          {playlists.length > 0 ? (
            <div className="flex flex-col gap-3.5 w-full min-w-0">
              {/* Featured Latest / Pinned Playlist Strip */}
              <div
                onClick={() => setActiveView('playlist', playlists[0].id)}
                className="relative overflow-hidden flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-gradient-to-r from-[#171a26] via-[#12141e] to-[#0d0f16] border border-white/[0.1] hover:border-[var(--aura-accent,#00e5ff)]/40 cursor-pointer group active:scale-[0.99] transition-all shadow-lg"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#0c0d12] shrink-0 border border-white/15 shadow-md">
                    <img
                      src={playlists[0].coverUrl}
                      alt={playlists[0].title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex px-2 py-0.5 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 border border-[var(--aura-accent,#00e5ff)]/30 text-[9px] font-mono font-bold uppercase tracking-wider text-[var(--aura-accent,#00e5ff)]">
                      Latest Playlist
                    </span>
                    <h3 className="text-sm font-bold text-white truncate mt-1 group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                      {playlists[0].title}
                    </h3>
                    <p className="text-[11px] text-slate-400 font-mono truncate">
                      {playlists[0].trackIds.length} tracks
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handlePlayPlaylist(playlists[0].id, e)}
                  className="w-10 h-10 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(0,229,255,0.35)] hover:scale-105 active:scale-90 transition-all"
                  title="Play Playlist"
                >
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </button>
              </div>

              {/* Section Subheader with Grid / List View Switcher */}
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono">
                  All Playlists ({playlists.length})
                </span>
                <div className="inline-flex items-center p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setPlaylistLayout('grid')}
                    className={`p-1.5 rounded-lg transition-all ${
                      playlistLayout === 'grid'
                        ? 'bg-white/[0.12] text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                    title="Grid view"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlaylistLayout('list')}
                    className={`p-1.5 rounded-lg transition-all ${
                      playlistLayout === 'list'
                        ? 'bg-white/[0.12] text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                    title="Compact list view"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {playlistLayout === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 w-full min-w-0">
                  {playlists.map((pl) => (
                    <div
                      key={pl.id}
                      onClick={() => setActiveView('playlist', pl.id)}
                      className="flex flex-col p-2.5 rounded-2xl bg-[#121319] hover:bg-[#181a24] border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/35 cursor-pointer group active:scale-[0.98] transition-all shadow-md"
                    >
                      <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-[#0c0d12] mb-2 shadow-md">
                        <img
                          src={pl.coverUrl}
                          alt={pl.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <div className="w-10 h-10 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shadow-lg shadow-[0_0_15px_rgba(0,229,255,0.4)]">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </div>
                        </div>
                      </div>
                      <h3 className="text-xs font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                        {pl.title}
                      </h3>
                      <p className="text-[10px] text-slate-400 mt-0.5">{pl.trackIds.length} tracks</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-2 w-full min-w-0">
                  {playlists.map((pl) => (
                    <div
                      key={pl.id}
                      onClick={() => setActiveView('playlist', pl.id)}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[#121319] hover:bg-[#181a24] border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/35 cursor-pointer group active:scale-[0.99] transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={pl.coverUrl}
                          alt={pl.title}
                          className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-xs font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                            {pl.title}
                          </h3>
                          <p className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                            {pl.trackIds.length} tracks
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handlePlayPlaylist(pl.id, e)}
                        className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-[var(--aura-accent,#00e5ff)] hover:text-black text-slate-200 flex items-center justify-center shrink-0 transition-all"
                        title="Play Playlist"
                      >
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="p-8 rounded-3xl bg-[#121319] border border-white/[0.08] text-center flex flex-col items-center">
              <ListMusic className="w-10 h-10 text-slate-500 mb-2 opacity-40" />
              <h3 className="text-sm font-bold text-white">No playlists yet</h3>
              <p className="text-xs text-slate-400 max-w-xs mt-1">
                Create a custom playlist or use Import Playlist above to bring in tracks.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                <button
                  onClick={handleCreatePlaylist}
                  className="px-4 py-2 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black text-xs font-black active:scale-95 transition-all shadow-[0_0_15px_rgba(0,229,255,0.35)]"
                >
                  Create Playlist
                </button>
                <button
                  onClick={() => setActiveView('search')}
                  className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-semibold active:scale-95 transition-all border border-white/10"
                >
                  Explore Catalog
                </button>
              </div>

              {allTracks.length > 0 && (
                <div className="flex flex-col gap-2 mt-6 pt-5 border-t border-white/[0.08] w-full text-left">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                    Popular Tracks to Add
                  </span>
                  <div className="flex flex-col gap-1 rounded-2xl bg-white/[0.02] p-2 border border-white/[0.05]">
                    {allTracks.slice(0, 3).map((track, idx) => (
                      <TrackRow key={track.id} track={track} index={idx} playlistContext={allTracks} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Liked Songs */}
      {activeTab === 'liked' && (
        <div className="w-full max-w-full min-w-0 flex flex-col gap-3">
          {likedTracks.length > 0 ? (
            <>
              {/* Liked Hero Bar */}
              <div className="flex items-center justify-between p-4 rounded-2xl bg-gradient-to-r from-rose-500/20 via-[#181a24] to-[#121319] border border-rose-500/30 shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-rose-500/20 flex items-center justify-center text-rose-400 border border-rose-500/30 shadow-sm">
                    <Heart className="w-5 h-5 fill-current" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">{likedTracks.length} Liked Songs</h2>
                    <p className="text-[11px] text-slate-400">Offline synchronized favorites</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handlePlayLikedAll(false)}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-black active:scale-95 transition-all shadow-md"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play</span>
                  </button>
                  <button
                    onClick={() => handlePlayLikedAll(true)}
                    className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white active:scale-95 transition-all border border-white/10"
                    title="Shuffle"
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Tracks List */}
              <div className="flex flex-col gap-1 rounded-2xl bg-[#121319] p-2.5 border border-white/[0.08]">
                {likedTracks.map((track, idx) => (
                  <TrackRow key={track.id} track={track} index={idx} playlistContext={likedTracks} />
                ))}
              </div>
            </>
          ) : (
            <div className="p-8 rounded-3xl bg-[#121319] border border-white/[0.08] text-center flex flex-col items-center">
              <Heart className="w-10 h-10 text-rose-400/40 mb-2" />
              <h3 className="text-sm font-bold text-white">No liked songs yet</h3>
              <p className="text-xs text-slate-400 max-w-xs mt-1">
                Tap the heart on any track to save it to your personal favorites.
              </p>
              <button
                onClick={() => setActiveView('search')}
                className="mt-3 px-4 py-2 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black text-xs font-black active:scale-95 transition-all shadow-[0_0_15px_rgba(0,229,255,0.35)]"
              >
                Discover Music
              </button>

              {allTracks.length > 0 && (
                <div className="flex flex-col gap-2 mt-6 pt-5 border-t border-white/[0.08] w-full text-left">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                    Trending Right Now
                  </span>
                  <div className="flex flex-col gap-1 rounded-2xl bg-white/[0.02] p-2 border border-white/[0.05]">
                    {allTracks.slice(0, 3).map((track, idx) => (
                      <TrackRow key={track.id} track={track} index={idx} playlistContext={allTracks} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Offline Downloads */}
      {activeTab === 'downloads' && (
        <div className="w-full max-w-full min-w-0 flex flex-col gap-3">
          {/* Storage & Quick Play Controls */}
          {downloadedTracks.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-emerald-500/20 via-[#181a24] to-[#121319] border border-emerald-500/30 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 shadow-sm">
                  <WifiOff className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">Offline Downloads</h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-semibold border border-emerald-500/25">
                      {storageUsage.formattedSize}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {downloadedTracks.length} song{downloadedTracks.length === 1 ? '' : 's'} available in airplane mode
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => playTrack(downloadedTracks[0], downloadedTracks)}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500 text-black text-xs font-black active:scale-95 transition-all shadow-md"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play All</span>
                </button>
                <button
                  onClick={() => {
                    const shuffled = [...downloadedTracks].sort(() => Math.random() - 0.5);
                    playTrack(shuffled[0], shuffled);
                  }}
                  className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white transition-colors border border-white/10 active:scale-95"
                  title="Shuffle offline tracks"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setShowStorageManager(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-slate-200 transition-colors active:scale-95"
                >
                  <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Manage</span>
                </button>
              </div>
            </div>
          )}

          {downloadedTracks.length > 0 ? (
            <div className="flex flex-col gap-1 rounded-2xl bg-[#121319] p-2.5 border border-white/[0.08]">
              {downloadedTracks.map((track, idx) => (
                <TrackRow key={track.id} track={track} index={idx} playlistContext={downloadedTracks} />
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-3xl bg-[#121319] border border-white/[0.08] text-center flex flex-col items-center">
              <Download className="w-10 h-10 text-slate-500 mb-2 opacity-40" />
              <h3 className="text-sm font-bold text-white">No downloaded tracks</h3>
              <p className="text-xs text-slate-400 max-w-xs mt-1">
                Download songs for offline listening without an internet connection.
              </p>
            </div>
          )}

          {/* Storage Management Screen Modal */}
          {showStorageManager && (
            <div
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md animate-in fade-in duration-200 p-0 sm:p-4"
              onClick={() => setShowStorageManager(false)}
            >
              <div
                className="w-full sm:max-w-lg bg-[#0e0f15] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl flex flex-col gap-4 text-white max-h-[85vh] overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-cyan-950/40 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                      <HardDrive className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white">Storage Management</h3>
                      <p className="text-xs text-slate-400 font-mono">
                        {storageUsage.formattedSize} used across {downloads.filter((d) => d.status === 'complete').length} items
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowStorageManager(false)}
                    className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Per-Track Deletion List */}
                <div className="flex-1 overflow-y-auto flex flex-col gap-2 max-h-[50vh] pr-1">
                  {downloads.filter((d) => d.status === 'complete').length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">No downloaded items.</div>
                  ) : (
                    downloads
                      .filter((d) => d.status === 'complete')
                      .map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.05]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {d.artwork ? (
                              <img src={d.artwork} alt={d.trackTitle} className="w-10 h-10 rounded-lg object-cover" />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-slate-500">
                                <Download className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <h4 className="text-xs font-bold text-white truncate">{d.trackTitle}</h4>
                              <p className="text-[11px] text-slate-400 truncate">{d.trackArtist}</p>
                              <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono mt-0.5">
                                <span>{(d.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB</span>
                                <span>•</span>
                                <span className="uppercase">{d.destination}</span>
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={() => removeDownload(d.trackId, d.destination)}
                            className="p-2 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                            title="Delete file"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                  )}
                </div>

                {/* Footer Controls */}
                <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between">
                  <button
                    onClick={async () => {
                      await clearAllDownloads('aura');
                      setShowStorageManager(false);
                    }}
                    className="text-xs text-rose-400 hover:text-rose-300 font-semibold transition-colors"
                  >
                    Clear All Offline Tracks
                  </button>
                  <button
                    onClick={() => setShowStorageManager(false)}
                    className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-bold active:scale-95 transition-all"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Playback Timeline */}
      {activeTab === 'recent' && (
        <div className="w-full max-w-full min-w-0 flex flex-col gap-4">
          {recentTracks.length > 0 ? (
            <>
              {/* Timeline Header Bar */}
              <div className="flex items-center justify-between p-4 rounded-2xl bg-gradient-to-r from-[var(--aura-accent,#00e5ff)]/20 via-[#181a24] to-[#121319] border border-[var(--aura-accent,#00e5ff)]/30 shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[var(--aura-accent,#00e5ff)]/20 border border-[var(--aura-accent,#00e5ff)]/30 flex items-center justify-center text-[var(--aura-accent,#00e5ff)] shadow-sm">
                    <History className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Playback Timeline</h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {recentTracks.length} song{recentTracks.length === 1 ? '' : 's'} recorded in listening chronology
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => playTrack(recentTracks[0], recentTracks)}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black text-xs font-black active:scale-95 transition-all shadow-md shadow-[0_0_12px_rgba(0,229,255,0.3)]"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play Timeline</span>
                  </button>
                  <button
                    onClick={handleClearHistory}
                    className="p-2 rounded-full bg-white/[0.05] hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 transition-colors border border-white/10 active:scale-95"
                    title="Clear Listening History"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Chronological Timeline Groups */}
              <div className="flex flex-col gap-5">
                {timelineGroups.map((group, gIdx) => (
                  <div key={group.label} className="flex flex-col gap-2">
                    <div className="flex items-center gap-2 px-1">
                      <div className="w-2 h-2 rounded-full bg-[var(--aura-accent,#00e5ff)] animate-pulse" />
                      <span className="text-xs font-bold text-[var(--aura-accent,#00e5ff)] uppercase tracking-wider">
                        {group.label}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        ({group.tracks.length})
                      </span>
                    </div>

                    <div className="flex flex-col gap-1 rounded-2xl bg-[#121319] p-2.5 border border-white/[0.08]">
                      {group.tracks.map((track, idx) => (
                        <TrackRow
                          key={`${track.id}_${gIdx}_${idx}`}
                          track={track}
                          index={idx}
                          playlistContext={recentTracks}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="p-8 rounded-3xl bg-[#121319] border border-white/[0.08] text-center flex flex-col items-center">
              <Clock className="w-10 h-10 text-slate-500 mb-2 opacity-40" />
              <h3 className="text-sm font-bold text-white">Playback Timeline is Empty</h3>
              <p className="text-xs text-slate-400 max-w-xs mt-1">
                Songs you listen to will automatically be organized here in chronological order.
              </p>
              <button
                onClick={() => setActiveView('search')}
                className="mt-3 px-4 py-2 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black text-xs font-black active:scale-95 transition-all shadow-[0_0_15px_rgba(0,229,255,0.35)]"
              >
                Discover Music
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 5: Local Imported Files */}
      {activeTab === 'local' && (
        <div className="w-full max-w-full min-w-0 flex flex-col gap-3">
          {localTracks.length > 0 ? (
            <div className="flex flex-col gap-1 rounded-2xl bg-[#121319] p-2.5 border border-white/[0.08]">
              {localTracks.map((track, idx) => (
                <TrackRow key={track.id} track={track} index={idx} playlistContext={localTracks} />
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-3xl bg-[#121319] border border-white/[0.08] text-center flex flex-col items-center">
              <FolderOpen className="w-10 h-10 text-slate-500 mb-2 opacity-40" />
              <h3 className="text-sm font-bold text-white">No local files found</h3>
              <p className="text-xs text-slate-400 max-w-xs mt-1">
                Import local audio files (FLAC, MP3, WAV) from your device into AURA.
              </p>
              <button
                onClick={() => setActiveView('studio')}
                className="mt-3 px-4 py-2 rounded-full bg-white text-black text-xs font-bold active:scale-95 transition-all shadow-md"
              >
                Open Studio Importer
              </button>
            </div>
          )}
        </div>
      )}

      {/* Playlist Import Modal */}
      <PlaylistImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={(newId) => {
          setIsImportModalOpen(false);
          setActiveView('playlist', newId);
        }}
      />
    </div>
  );
};
