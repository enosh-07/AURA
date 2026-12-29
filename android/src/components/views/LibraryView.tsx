import React, { useState, useEffect, useMemo } from 'react';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { idbService } from '../../services/idbStorage';
import { Track } from '../../types/audio';
import { TrackRow } from '../common/TrackRow';
import { TrackArtwork } from '../common/TrackArtwork';
import { useFeatureFlag } from '../../services/featureFlags.service';
import { useIncrementalList } from '../../hooks/useIncrementalList';
import {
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
  TrendingUp,
  ChevronUp,
  ChevronDown,
  ArrowLeft,
  Disc,
  Users,
  Music2,
  Search,
  Loader2,
} from 'lucide-react';
import { PlaylistImportModal } from '../library/PlaylistImportModal';

type PrimaryTab = 'playlists' | 'songs' | 'albums' | 'artists';
type SubCollection = 'liked' | 'downloads' | 'recent' | 'local' | null;
type SortMode = 'recent' | 'alpha';

export const LibraryView: React.FC = () => {
  const allTracks = useLibraryStore((state) => state.allTracks);
  const localTracks = useLibraryStore((state) => state.localTracks);
  const likedSongIds = useLibraryStore((state) => state.likedSongIds);
  const storeLikedTracks = useLibraryStore((state) => state.likedTracks);
  const playlists = useLibraryStore((state) => state.playlists);
  const createPlaylist = useLibraryStore((state) => state.createPlaylist);

  const playTrack = useAudioStore((state) => state.playTrack);
  const audioHistory = useAudioStore((state) => state.history);
  const setActiveView = useUIStore((state) => state.setActiveView);
  const openAlbumView = useUIStore((state) => state.openAlbumView);
  const openArtistView = useUIStore((state) => state.openArtistView);
  const selectedLibraryTab = useUIStore((state) => state.selectedLibraryTab);

  const downloads = useDownloadStore((state) => state.downloads);
  const loadDownloads = useDownloadStore((state) => state.loadDownloads);
  const storageUsage = useDownloadStore((state) => state.storageUsage);
  const removeDownload = useDownloadStore((state) => state.removeDownload);
  const clearAllDownloads = useDownloadStore((state) => state.clearAllDownloads);
  const downloadBatch = useDownloadStore((state) => state.downloadBatch);
  const cancelBatchDownload = useDownloadStore((state) => state.cancelBatchDownload);
  const isBatchDownloading = useDownloadStore((state) => state.isBatchDownloading);
  const batchProgress = useDownloadStore((state) => state.batchProgress);
  const batchError = useDownloadStore((state) => state.batchError);
  const isDownloadedToAura = useDownloadStore((state) => state.isDownloadedToAura);

  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>('playlists');
  const [subCollection, setSubCollection] = useState<SubCollection>(null);
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [sortAsc, setSortAsc] = useState(false);
  const [playlistLayout, setPlaylistLayout] = useState<'grid' | 'list'>('grid');
  const [showStorageManager, setShowStorageManager] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [likedQuery, setLikedQuery] = useState('');
  const [likedSort, setLikedSort] = useState<'recent' | 'title' | 'artist'>('recent');

  const isTimelineEnabled = useFeatureFlag('playbackTimeline');

  useEffect(() => {
    loadDownloads();
  }, [loadDownloads]);

  useEffect(() => {
    if (!selectedLibraryTab) return;
    if (selectedLibraryTab === 'liked') {
      setSubCollection('liked');
    } else if (selectedLibraryTab === 'downloads') {
      setSubCollection('downloads');
    } else if (selectedLibraryTab === 'local') {
      setSubCollection('local');
    } else if (selectedLibraryTab === 'playlists') {
      setSubCollection(null);
      setPrimaryTab('playlists');
    }
  }, [selectedLibraryTab]);

  // Deduplicate liked tracks safely without altering persisted store state
  const likedTracks = useMemo(() => {
    const likedMap = new Map<string, Track>();
    for (const t of storeLikedTracks) likedMap.set(t.id, t);
    for (const t of allTracks) {
      if (likedSongIds.includes(t.id) && !likedMap.has(t.id)) {
        likedMap.set(t.id, t);
      }
    }
    return Array.from(likedMap.values()).filter((t) => likedSongIds.includes(t.id));
  }, [storeLikedTracks, allTracks, likedSongIds]);

  const downloadedTracks: Track[] = useMemo(
    () =>
      downloads
        .filter((d): d is typeof d & { track: Track } => d.status === 'complete' && !!d.track)
        .map((d) => d.track),
    [downloads]
  );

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

  // Combined saved library songs (Liked + Downloaded + Local)
  const savedSongs = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of likedTracks) map.set(t.id, t);
    for (const t of downloadedTracks) if (!map.has(t.id)) map.set(t.id, t);
    for (const t of localTracks) if (!map.has(t.id)) map.set(t.id, t);
    const list = Array.from(map.values());
    if (sortMode === 'alpha') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortAsc && sortMode === 'recent') {
      list.reverse();
    } else if (!sortAsc && sortMode === 'alpha') {
      list.reverse();
    }
    return list;
  }, [likedTracks, downloadedTracks, localTracks, sortMode, sortAsc]);

  const filteredLikedTracks = useMemo(() => {
    const q = likedQuery.trim().toLowerCase();
    const base = q
      ? likedTracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            (t.artist || '').toLowerCase().includes(q) ||
            (t.album || '').toLowerCase().includes(q)
        )
      : [...likedTracks];
    if (likedSort === 'title') {
      base.sort((a, b) => a.title.localeCompare(b.title));
    } else if (likedSort === 'artist') {
      base.sort((a, b) => (a.artist || '').localeCompare(b.artist || ''));
    }
    return base;
  }, [likedTracks, likedQuery, likedSort]);

  const areAllLikedDownloaded =
    likedTracks.length > 0 && likedTracks.every((t) => isDownloadedToAura(t.id));

  const savedSongsWindow = useIncrementalList(savedSongs, {
    initialCount: 40,
    stepCount: 40,
    resetKey: `${sortMode}_${String(sortAsc)}`,
  });

  const likedWindow = useIncrementalList(filteredLikedTracks, {
    initialCount: 40,
    stepCount: 40,
    resetKey: `${likedQuery}_${likedSort}`,
  });

  // Sorted playlists
  const sortedPlaylists = useMemo(() => {
    const copy = [...playlists];
    if (sortMode === 'alpha') {
      copy.sort((a, b) => a.title.localeCompare(b.title));
      if (!sortAsc) copy.reverse();
    } else if (sortAsc) {
      copy.reverse();
    }
    return copy;
  }, [playlists, sortMode, sortAsc]);

  // Albums derived cleanly from library tracks + history
  const libraryAlbums = useMemo(() => {
    const source = [...likedTracks, ...downloadedTracks, ...localTracks, ...recentTracks];
    const map = new Map<
      string,
      { id: string; title: string; artist: string; artwork: string; year?: number; genre?: string; count: number }
    >();
    for (const t of source) {
      const albTitle = (t.album || '').trim();
      if (!albTitle || albTitle.toLowerCase() === 'unknown album') continue;
      const key = albTitle.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.artwork && t.artwork) existing.artwork = t.artwork;
      } else {
        map.set(key, {
          id: t.albumId || `album_${encodeURIComponent(albTitle)}`,
          title: albTitle,
          artist: t.artist || 'Various Artists',
          artwork: t.artwork || '',
          year: t.year,
          genre: t.genre,
          count: 1,
        });
      }
    }
    const list = Array.from(map.values());
    if (sortMode === 'alpha') {
      list.sort((a, b) => a.title.localeCompare(b.title));
      if (!sortAsc) list.reverse();
    } else if (sortAsc) {
      list.reverse();
    }
    return list;
  }, [likedTracks, downloadedTracks, localTracks, recentTracks, sortMode, sortAsc]);

  // Artists derived cleanly from library tracks + history
  const libraryArtists = useMemo(() => {
    const source = [...likedTracks, ...recentTracks, ...downloadedTracks, ...localTracks];
    const map = new Map<string, { token: string; name: string; artwork: string; count: number }>();
    for (const t of source) {
      const primary = (t.artist || '').split(',')[0].trim();
      if (!primary || primary.toLowerCase() === 'unknown artist') continue;
      const key = primary.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.artwork && t.artwork) existing.artwork = t.artwork;
      } else {
        map.set(key, {
          token: t.artistId || `artist_${encodeURIComponent(primary)}__${encodeURIComponent(primary)}`,
          name: primary,
          artwork: t.artwork || '',
          count: 1,
        });
      }
    }
    const list = Array.from(map.values());
    if (sortMode === 'alpha') {
      list.sort((a, b) => a.name.localeCompare(b.name));
      if (!sortAsc) list.reverse();
    } else {
      list.sort((a, b) => b.count - a.count);
      if (sortAsc) list.reverse();
    }
    return list;
  }, [likedTracks, recentTracks, downloadedTracks, localTracks, sortMode, sortAsc]);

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

  const handlePlayTracks = (list: Track[], shuffle = false) => {
    if (list.length === 0) return;
    if (shuffle) {
      const shuffled = [...list].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled);
    } else {
      playTrack(list[0], list);
    }
  };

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

  const getPlaylistCover = (pl: (typeof playlists)[number]): string => {
    if (pl.coverUrl) return pl.coverUrl;
    for (const tid of pl.trackIds) {
      const match = likedTracks.find((t) => t.id === tid) || allTracks.find((t) => t.id === tid);
      if (match?.artwork) return match.artwork;
    }
    return '';
  };

  const primaryTabs: { id: PrimaryTab; label: string }[] = [
    { id: 'playlists', label: 'Playlists' },
    { id: 'songs', label: 'Songs' },
    { id: 'albums', label: 'Albums' },
    { id: 'artists', label: 'Artists' },
  ];

  const quickCollections: {
    id: Exclude<SubCollection, null>;
    label: string;
    count: number;
    icon: React.FC<{ className?: string }>;
    iconTint: string;
  }[] = [
    { id: 'liked', label: 'Liked', count: likedTracks.length, icon: Heart, iconTint: 'text-rose-400' },
    { id: 'downloads', label: 'Downloaded', count: downloadedTracks.length, icon: CheckCircle2, iconTint: 'text-emerald-400' },
    { id: 'recent', label: 'My Top Tracks', count: recentTracks.length, icon: TrendingUp, iconTint: 'text-[var(--aura-accent,#00e5ff)]' },
    { id: 'local', label: 'Local', count: localTracks.length, icon: FolderOpen, iconTint: 'text-amber-400' },
  ];

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-4 animate-in fade-in duration-300 pb-8">
      {/* Top Header: Bold "Library" + Compact Quick Icon Toolbar */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2.5 min-w-0">
          {subCollection && (
            <button
              type="button"
              onClick={() => setSubCollection(null)}
              className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-white shrink-0 active:scale-95 transition-all"
              aria-label="Back to Library"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight truncate">
            {subCollection === 'liked'
              ? 'Liked Songs'
              : subCollection === 'downloads'
              ? 'Downloaded'
              : subCollection === 'recent'
              ? 'My Top Tracks'
              : subCollection === 'local'
              ? 'Local Files'
              : 'Library'}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSubCollection(subCollection === 'recent' ? null : 'recent')}
            className={`w-9 h-9 rounded-full flex items-center justify-center border transition-all active:scale-95 ${
              subCollection === 'recent'
                ? 'bg-[var(--aura-accent,#00e5ff)]/20 border-[var(--aura-accent,#00e5ff)]/40 text-[var(--aura-accent,#00e5ff)]'
                : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.07] text-slate-300 hover:text-white'
            }`}
            title="Listening History"
          >
            <History className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setActiveView('insights')}
            className="w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-slate-300 hover:text-white transition-all active:scale-95"
            title="Music DNA Insights"
          >
            <TrendingUp className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className="w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-slate-300 hover:text-white transition-all active:scale-95"
            title="Import Playlist"
          >
            <ArrowDownToLine className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleCreatePlaylist}
            className="w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[var(--aura-accent,#00e5ff)] transition-all active:scale-95"
            title="New Playlist"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Primary Filter Pills (Playlists | Songs | Albums | Artists) */}
      <div className="w-full max-w-full min-w-0 grid grid-cols-4 gap-2">
        {primaryTabs.map((tab) => {
          const isSelected = !subCollection && primaryTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubCollection(null);
                setPrimaryTab(tab.id);
              }}
              className={`py-2 px-2 rounded-xl text-xs font-semibold text-center truncate border transition-all active:scale-95 ${
                isSelected
                  ? 'bg-[var(--aura-accent,#00e5ff)]/15 text-[var(--aura-accent,#00e5ff)] border-[var(--aura-accent,#00e5ff)]/45 shadow-[0_0_16px_rgba(var(--aura-accent-rgb,0,229,255),0.14)]'
                  : 'bg-[#13141c] hover:bg-[#191b25] text-slate-300 border-white/[0.06]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Main Library View (Playlists / Songs / Albums / Artists) */}
      {!subCollection && (
        <>
          {/* Compact Sort Pill + Direction Circle */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSortMode((prev) => (prev === 'recent' ? 'alpha' : 'recent'))}
                className="px-4 py-1.5 rounded-full bg-[#13141c] hover:bg-[#191b25] border border-white/[0.07] text-xs font-semibold text-slate-200 transition-all active:scale-95"
              >
                {sortMode === 'recent' ? 'Date added' : 'Title A–Z'}
              </button>
              <button
                type="button"
                onClick={() => setSortAsc((prev) => !prev)}
                className="w-8 h-8 rounded-full bg-[#13141c] hover:bg-[#191b25] border border-white/[0.07] flex items-center justify-center text-slate-300 hover:text-white transition-all active:scale-95"
                title={sortAsc ? 'Sort Ascending' : 'Sort Descending'}
              >
                {sortAsc ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            {primaryTab === 'playlists' && (
              <button
                type="button"
                onClick={() => setIsImportModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-teal-500/10 hover:bg-teal-500/20 border border-teal-400/25 text-[11px] font-semibold text-teal-300 transition-all active:scale-95"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>Import</span>
              </button>
            )}
          </div>

          {/* 2-Column Quick-Access Collection Pills (blended Ref-1 layout with AURA obsidian tint) */}
          {primaryTab === 'playlists' && (
            <div className="grid grid-cols-2 gap-2.5">
              {quickCollections.map((item) => {
                const Icon = item.icon;
                if (item.id === 'recent' && !isTimelineEnabled) return null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSubCollection(item.id)}
                    className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-2xl bg-[#13141c] hover:bg-[#191b26] border border-white/[0.07] hover:border-white/[0.15] text-left transition-all active:scale-[0.98] shadow-sm min-w-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${item.iconTint}`} />
                      <span className="text-xs sm:text-sm font-semibold text-white truncate">
                        {item.label}
                      </span>
                    </div>
                    {item.count > 0 && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/[0.06] text-slate-400 shrink-0">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Tab: Playlists (Ref-1 Circular Cover Grid blended with AURA + List toggle) */}
          {primaryTab === 'playlists' && (
            <div className="flex flex-col gap-3 pt-1">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white tracking-tight">Playlists</h2>
                <div className="inline-flex items-center p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => setPlaylistLayout('grid')}
                    className={`p-1.5 rounded-lg transition-all ${
                      playlistLayout === 'grid'
                        ? 'bg-white/[0.12] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                    title="Circular grid"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlaylistLayout('list')}
                    className={`p-1.5 rounded-lg transition-all ${
                      playlistLayout === 'list'
                        ? 'bg-white/[0.12] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                    title="Compact list"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {sortedPlaylists.length > 0 ? (
                playlistLayout === 'grid' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {sortedPlaylists.map((pl) => {
                      const cover = getPlaylistCover(pl);
                      return (
                        <div
                          key={pl.id}
                          onClick={() => setActiveView('playlist', pl.id)}
                          className="flex flex-col gap-2 cursor-pointer group active:scale-[0.98] transition-transform min-w-0"
                        >
                          <div className="relative aspect-square w-full rounded-full overflow-hidden bg-[#12131b] ring-1 ring-white/15 group-hover:ring-[var(--aura-accent,#00e5ff)]/55 shadow-[0_12px_28px_rgba(0,0,0,0.45)] transition-all">
                            <TrackArtwork
                              artworkUrl={cover}
                              title={pl.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <button
                              type="button"
                              onClick={(e) => handlePlayPlaylist(pl.id, e)}
                              className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--aura-accent,#00e5ff)] hover:text-black transition-all shadow-lg"
                              title="Play playlist"
                            >
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            </button>
                          </div>
                          <div className="px-1 min-w-0 text-center">
                            <h3 className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                              {pl.title}
                            </h3>
                            <p className="text-[11px] text-slate-400 font-mono truncate">
                              {pl.trackIds.length} song{pl.trackIds.length === 1 ? '' : 's'}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {sortedPlaylists.map((pl) => {
                      const cover = getPlaylistCover(pl);
                      return (
                        <div
                          key={pl.id}
                          onClick={() => setActiveView('playlist', pl.id)}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[#121319] hover:bg-[#181a24] border border-white/[0.07] cursor-pointer group active:scale-[0.99] transition-all"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 border border-white/15 bg-[#0c0d12]">
                              <TrackArtwork artworkUrl={cover} title={pl.title} className="w-full h-full object-cover" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-sm font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                                {pl.title}
                              </h3>
                              <p className="text-[11px] text-slate-400 font-mono truncate">
                                {pl.trackIds.length} song{pl.trackIds.length === 1 ? '' : 's'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handlePlayPlaylist(pl.id, e)}
                            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-[var(--aura-accent,#00e5ff)] hover:text-black text-slate-200 flex items-center justify-center shrink-0 transition-all"
                            title="Play Playlist"
                          >
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="p-7 rounded-3xl bg-[#12131b] border border-white/[0.07] text-center flex flex-col items-center gap-2">
                  <ListMusic className="w-9 h-9 text-slate-500 opacity-50" />
                  <h3 className="text-sm font-bold text-white">No playlists yet</h3>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Create a playlist or import directly from Spotify, YouTube, or Apple Music.
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={handleCreatePlaylist}
                      className="px-4 py-2 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black text-xs font-black active:scale-95 transition-all"
                    >
                      Create Playlist
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsImportModalOpen(true)}
                      className="px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-white text-xs font-semibold border border-white/10 active:scale-95 transition-all"
                    >
                      Import
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab: Songs (Saved / Liked / Offline unified list) */}
          {primaryTab === 'songs' && (
            <div className="flex flex-col gap-3">
              {savedSongs.length > 0 ? (
                <>
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-mono text-slate-400">
                      {savedSongs.length} saved song{savedSongs.length === 1 ? '' : 's'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handlePlayTracks(savedSongs, false)}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black text-xs font-extrabold active:scale-95 transition-all"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlayTracks(savedSongs, true)}
                        className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white border border-white/10 active:scale-95 transition-all"
                        title="Shuffle"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1 rounded-2xl bg-[#12131b] p-2 border border-white/[0.07]">
                    {savedSongsWindow.visibleItems.map((track, idx) => (
                      <div key={track.id} style={{ contentVisibility: 'auto', containIntrinsicSize: '64px' }}>
                        <TrackRow track={track} index={idx} playlistContext={savedSongs} />
                      </div>
                    ))}
                    {savedSongsWindow.hasMore && (
                      <div ref={savedSongsWindow.sentinelRef} className="py-2 flex justify-center">
                        <button
                          type="button"
                          onClick={savedSongsWindow.showMore}
                          className="px-4 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-slate-300 transition-colors"
                        >
                          Show more ({savedSongsWindow.remainingCount} remaining)
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="p-8 rounded-3xl bg-[#12131b] border border-white/[0.07] text-center flex flex-col items-center gap-2">
                  <Music2 className="w-9 h-9 text-slate-500 opacity-50" />
                  <h3 className="text-sm font-bold text-white">No saved songs yet</h3>
                  <p className="text-xs text-slate-400">Like or download any track to see it here.</p>
                </div>
              )}
            </div>
          )}

          {/* Tab: Albums */}
          {primaryTab === 'albums' && (
            <div className="flex flex-col gap-3">
              {libraryAlbums.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                  {libraryAlbums.map((alb) => (
                    <button
                      key={alb.id + alb.title}
                      type="button"
                      onClick={() =>
                        openAlbumView(alb.id, {
                          title: alb.title,
                          artist: alb.artist,
                          artwork: alb.artwork,
                          year: alb.year,
                          genre: alb.genre,
                        })
                      }
                      className="flex flex-col text-left p-2.5 rounded-2xl bg-[#12131b] hover:bg-[#191b26] border border-white/[0.07] hover:border-[var(--aura-accent,#00e5ff)]/40 transition-all active:scale-[0.98] group min-w-0"
                    >
                      <div className="aspect-square w-full rounded-xl overflow-hidden bg-[#0c0d12] mb-2 shadow-md">
                        <TrackArtwork
                          artworkUrl={alb.artwork}
                          title={alb.title}
                          artist={alb.artist}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <h3 className="text-xs font-bold text-white truncate w-full group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                        {alb.title}
                      </h3>
                      <p className="text-[11px] text-slate-400 truncate w-full mt-0.5">{alb.artist}</p>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-8 rounded-3xl bg-[#12131b] border border-white/[0.07] text-center flex flex-col items-center gap-2">
                  <Disc className="w-9 h-9 text-slate-500 opacity-50" />
                  <h3 className="text-sm font-bold text-white">No albums in library</h3>
                  <p className="text-xs text-slate-400">Albums from your liked or downloaded tracks appear here.</p>
                </div>
              )}
            </div>
          )}

          {/* Tab: Artists */}
          {primaryTab === 'artists' && (
            <div className="flex flex-col gap-3">
              {libraryArtists.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {libraryArtists.map((art) => (
                    <button
                      key={art.name}
                      type="button"
                      onClick={() => openArtistView(art.token)}
                      className="flex flex-col items-center text-center gap-2 group active:scale-[0.98] transition-transform min-w-0"
                    >
                      <div className="aspect-square w-full max-w-[148px] rounded-full overflow-hidden bg-[#12131b] ring-1 ring-white/15 group-hover:ring-[var(--aura-accent,#00e5ff)]/55 shadow-lg transition-all">
                        <TrackArtwork
                          artworkUrl={art.artwork}
                          title={art.name}
                          artist={art.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="min-w-0 w-full px-1">
                        <h3 className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                          {art.name}
                        </h3>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {art.count} track{art.count === 1 ? '' : 's'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-8 rounded-3xl bg-[#12131b] border border-white/[0.07] text-center flex flex-col items-center gap-2">
                  <Users className="w-9 h-9 text-slate-500 opacity-50" />
                  <h3 className="text-sm font-bold text-white">No artists yet</h3>
                  <p className="text-xs text-slate-400">Play or like songs to build your artist collection.</p>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Sub-collection: Liked Songs */}
      {subCollection === 'liked' && (
        <div className="w-full max-w-full min-w-0 flex flex-col gap-3">
          {likedTracks.length > 0 ? (
            <>
              <div className="flex flex-col gap-3 p-4 rounded-2xl bg-gradient-to-r from-rose-500/20 via-[#181a24] to-[#121319] border border-rose-500/30 shadow-lg">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-rose-500/20 flex items-center justify-center text-rose-400 border border-rose-500/30 shrink-0">
                      <Heart className="w-5 h-5 fill-current" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-white">{likedTracks.length} Liked Songs</h2>
                      <p className="text-[11px] text-slate-400 truncate">Synchronized favorites • Offline ready</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handlePlayTracks(filteredLikedTracks.length ? filteredLikedTracks : likedTracks, false)}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-black active:scale-95 transition-all shadow-md"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePlayTracks(filteredLikedTracks.length ? filteredLikedTracks : likedTracks, true)}
                      className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white active:scale-95 transition-all border border-white/10"
                      title="Shuffle"
                    >
                      <Shuffle className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadBatch(likedTracks, 'aura')}
                      disabled={isBatchDownloading}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all active:scale-95 disabled:opacity-50 ${
                        areAllLikedDownloaded
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-white/[0.07] hover:bg-white/[0.14] border-white/15 text-white'
                      }`}
                      title="Download all liked songs for offline listening"
                    >
                      {isBatchDownloading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-aura-cyan" />
                          <span className="font-mono">{batchProgress ? `${batchProgress.percent}%` : '...'}</span>
                        </>
                      ) : areAllLikedDownloaded ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <>
                          <ArrowDownToLine className="w-3.5 h-3.5 text-aura-cyan" />
                          <span>Save Offline</span>
                        </>
                      )}
                    </button>
                    {isBatchDownloading && (
                      <button
                        type="button"
                        onClick={() => cancelBatchDownload()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-bold active:scale-95"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                </div>

                {batchError && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-1.5">
                    {batchError}
                  </p>
                )}

                {/* Instant Filter + Sort Bar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={likedQuery}
                      onChange={(e) => setLikedQuery(e.target.value)}
                      placeholder="Filter liked songs, artists, albums..."
                      className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-black/35 border border-white/10 focus:border-aura-cyan/50 text-xs text-white placeholder-slate-500 outline-none"
                    />
                    {likedQuery && (
                      <button
                        type="button"
                        onClick={() => setLikedQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        aria-label="Clear filter"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {([
                      { id: 'recent', label: 'Recent' },
                      { id: 'title', label: 'A–Z' },
                      { id: 'artist', label: 'Artist' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLikedSort(opt.id)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-all ${
                          likedSort === opt.id
                            ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1 rounded-2xl bg-[#121319] p-2.5 border border-white/[0.08]">
                {likedWindow.visibleItems.length > 0 ? (
                  <>
                    {likedWindow.visibleItems.map((track, idx) => (
                      <div key={track.id} style={{ contentVisibility: 'auto', containIntrinsicSize: '64px' }}>
                        <TrackRow track={track} index={idx} playlistContext={filteredLikedTracks} />
                      </div>
                    ))}
                    {likedWindow.hasMore && (
                      <div ref={likedWindow.sentinelRef} className="py-2 flex justify-center">
                        <button
                          type="button"
                          onClick={likedWindow.showMore}
                          className="px-4 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-slate-300 transition-colors"
                        >
                          Load more ({likedWindow.remainingCount} remaining)
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="py-8 text-center text-xs text-slate-400">No liked songs match "{likedQuery}"</p>
                )}
              </div>
            </>
          ) : (
            <div className="p-8 rounded-3xl bg-[#121319] border border-white/[0.08] text-center flex flex-col items-center">
              <Heart className="w-10 h-10 text-rose-400/40 mb-2" />
              <h3 className="text-sm font-bold text-white">No liked songs yet</h3>
              <p className="text-xs text-slate-400 max-w-xs mt-1">
                Tap the heart on any track to save it to your favorites.
              </p>
              <button
                type="button"
                onClick={() => setActiveView('search')}
                className="mt-3 px-4 py-2 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black text-xs font-black active:scale-95 transition-all"
              >
                Discover Music
              </button>
            </div>
          )}
        </div>
      )}

      {/* Sub-collection: Offline Downloads */}
      {subCollection === 'downloads' && (
        <div className="w-full max-w-full min-w-0 flex flex-col gap-3">
          {downloadedTracks.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-emerald-500/20 via-[#181a24] to-[#121319] border border-emerald-500/30 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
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
                    {downloadedTracks.length} song{downloadedTracks.length === 1 ? '' : 's'} ready offline
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePlayTracks(downloadedTracks, false)}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500 text-black text-xs font-black active:scale-95 transition-all"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play All</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePlayTracks(downloadedTracks, true)}
                  className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white border border-white/10 active:scale-95"
                  title="Shuffle offline tracks"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowStorageManager(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-slate-200 active:scale-95"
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
                Download songs for offline playback anytime.
              </p>
            </div>
          )}

          {showStorageManager && (
            <div
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md animate-in fade-in duration-200 p-0 sm:p-4"
              onClick={() => setShowStorageManager(false)}
            >
              <div
                className="w-full sm:max-w-lg bg-[#0e0f15] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl flex flex-col gap-4 text-white max-h-[85vh] overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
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
                    type="button"
                    onClick={() => setShowStorageManager(false)}
                    className="p-1.5 text-slate-400 hover:text-white rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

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
                            type="button"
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

                <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between">
                  <button
                    type="button"
                    onClick={async () => {
                      await clearAllDownloads('aura');
                      setShowStorageManager(false);
                    }}
                    className="text-xs text-rose-400 hover:text-rose-300 font-semibold"
                  >
                    Clear All Offline Tracks
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStorageManager(false)}
                    className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-bold active:scale-95"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-collection: My Top Tracks / Playback Timeline */}
      {subCollection === 'recent' && (
        <div className="w-full max-w-full min-w-0 flex flex-col gap-4">
          {recentTracks.length > 0 ? (
            <>
              <div className="flex items-center justify-between p-4 rounded-2xl bg-gradient-to-r from-[var(--aura-accent,#00e5ff)]/20 via-[#181a24] to-[#121319] border border-[var(--aura-accent,#00e5ff)]/30 shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[var(--aura-accent,#00e5ff)]/20 border border-[var(--aura-accent,#00e5ff)]/30 flex items-center justify-center text-[var(--aura-accent,#00e5ff)]">
                    <History className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Playback Timeline</h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {recentTracks.length} track{recentTracks.length === 1 ? '' : 's'} played recently
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePlayTracks(recentTracks, false)}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black text-xs font-black active:scale-95"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="p-2 rounded-full bg-white/[0.05] hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 border border-white/10 active:scale-95"
                    title="Clear Listening History"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-5">
                {timelineGroups.map((group, gIdx) => (
                  <div key={group.label} className="flex flex-col gap-2">
                    <div className="flex items-center gap-2 px-1">
                      <div className="w-2 h-2 rounded-full bg-[var(--aura-accent,#00e5ff)]" />
                      <span className="text-xs font-bold text-[var(--aura-accent,#00e5ff)] uppercase tracking-wider">
                        {group.label}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">({group.tracks.length})</span>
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
                Songs you listen to will be organized here automatically.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Sub-collection: Local Imported Files */}
      {subCollection === 'local' && (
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
                type="button"
                onClick={() => setActiveView('studio')}
                className="mt-3 px-4 py-2 rounded-full bg-white text-black text-xs font-bold active:scale-95 transition-all"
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
