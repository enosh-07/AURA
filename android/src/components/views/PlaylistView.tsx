import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { TrackRow } from '../common/TrackRow';
import { apiClient } from '../../services/apiClient';
import { Track } from '../../types/audio';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { useIncrementalList } from '../../hooks/useIncrementalList';
import {
  Play,
  Shuffle,
  Trash2,
  Edit2,
  Check,
  X,
  Disc,
  Clock,
  ArrowLeft,
  Plus,
  Sparkles,
  Download,
  CheckCircle2,
  Loader2,
} from 'lucide-react';

export const PlaylistView: React.FC = () => {
  const selectedPlaylistId = useUIStore((state) => state.selectedPlaylistId);
  const selectedPlaylistMetadata = useUIStore((state) => state.selectedPlaylistMetadata);
  const previousView = useUIStore((state) => state.previousView);
  const setActiveView = useUIStore((state) => state.setActiveView);

  const playlists = useLibraryStore((state) => state.playlists);
  const allTracks = useLibraryStore((state) => state.allTracks);
  const createPlaylist = useLibraryStore((state) => state.createPlaylist);
  const deletePlaylist = useLibraryStore((state) => state.deletePlaylist);
  const updatePlaylist = useLibraryStore((state) => state.updatePlaylist);
  const addTrackToPlaylist = useLibraryStore((state) => state.addTrackToPlaylist);
  const removeTrackFromPlaylist = useLibraryStore((state) => state.removeTrackFromPlaylist);

  const playTrack = useAudioStore((state) => state.playTrack);
  const toggleShuffle = useAudioStore((state) => state.toggleShuffle);

  const downloadBatch = useDownloadStore((state) => state.downloadBatch);
  const cancelBatchDownload = useDownloadStore((state) => state.cancelBatchDownload);
  const isBatchDownloading = useDownloadStore((state) => state.isBatchDownloading);
  const batchProgress = useDownloadStore((state) => state.batchProgress);
  const batchError = useDownloadStore((state) => state.batchError);
  const isDownloadedToAura = useDownloadStore((state) => state.isDownloadedToAura);

  const [isEditing, setIsEditing] = useState(false);
  const [editedTitle, setEditedTitle] = useState('');
  const [editedDesc, setEditedDesc] = useState('');
  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState(false);
  const [showStickyHeader, setShowStickyHeader] = useState(false);
  const [isSavingMix, setIsSavingMix] = useState(false);
  const heroRef = useRef<HTMLDivElement | null>(null);

  const savedPlaylist = playlists.find((p) => p.id === selectedPlaylistId);
  const playlist =
    savedPlaylist ||
    (selectedPlaylistMetadata && selectedPlaylistMetadata.id === selectedPlaylistId ? selectedPlaylistMetadata : undefined);
  const isEphemeralMix = !savedPlaylist && !!playlist;

  // Get tracks for this playlist
  const playlistTracks = playlist
    ? (playlist.trackIds
        .map((id) => allTracks.find((t) => t.id === id) || (playlist as any).tracks?.find((t: any) => t.id === id))
        .filter(Boolean) as typeof allTracks)
    : [];

  // Deduplicate distinct track artworks for 2x2 mosaic cover art
  const mosaicCovers = useMemo(() => {
    const unique: string[] = [];
    for (const t of playlistTracks) {
      if (t.artwork && !unique.includes(t.artwork)) {
        unique.push(t.artwork);
        if (unique.length >= 4) break;
      }
    }
    return unique;
  }, [playlistTracks]);

  const areAllDownloaded =
    playlistTracks.length > 0 && playlistTracks.every((t) => isDownloadedToAura(t.id));

  const totalDuration = playlistTracks.reduce((acc, t) => acc + t.duration, 0);
  const formatTotalTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    return `${mins} min ${seconds % 60} sec`;
  };

  const playlistWindow = useIncrementalList(playlistTracks, {
    initialCount: 40,
    stepCount: 40,
    resetKey: playlist?.id || '',
  });

  // Reveal compact sticky title header when hero scrolls out of view
  useEffect(() => {
    setShowStickyHeader(false);
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyHeader(!entry.isIntersecting);
      },
      { threshold: 0.08 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [playlist?.id]);

  // Fetch smart additions based on first track or discover mix
  useEffect(() => {
    if (!playlist) return;
    let isCancelled = false;

    const fetchRecs = async () => {
      setIsLoadingRecs(true);
      try {
        let recs: Track[] = [];
        if (playlistTracks.length > 0) {
          recs = await apiClient.getSimilarTracks(playlistTracks[0].id, 5);
        }
        if (recs.length === 0) {
          recs = await apiClient.getDiscoverMix();
        }

        // Filter out tracks already in playlist
        const existingIds = new Set(playlist.trackIds);
        const filtered = recs.filter((t) => !existingIds.has(t.id));

        if (!isCancelled) {
          setRecommendations(filtered.slice(0, 4));
        }
      } catch {
        // Ignore fallback
      } finally {
        if (!isCancelled) setIsLoadingRecs(false);
      }
    };

    fetchRecs();
    return () => {
      isCancelled = true;
    };
  }, [playlist?.id, playlistTracks.length]);

  if (!playlist) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-aura-muted gap-3">
        <Disc className="w-12 h-12 opacity-30 text-aura-cyan" />
        <p className="text-sm">Playlist not found</p>
        <button
          onClick={() => setActiveView('library')}
          className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs text-white"
        >
          Return to Library
        </button>
      </div>
    );
  }

  const handleStartEdit = () => {
    setEditedTitle(playlist.title);
    setEditedDesc(playlist.description || '');
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (editedTitle.trim()) {
      await updatePlaylist(playlist.id, {
        title: editedTitle.trim(),
        description: editedDesc.trim(),
      });
    }
    setIsEditing(false);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
  };

  const handlePlayAll = (shuffle = false) => {
    if (playlistTracks.length === 0) return;
    if (shuffle) toggleShuffle();
    playTrack(playlistTracks[0], playlistTracks, {
      context: {
        type: 'playlist',
        id: playlist.id,
        name: playlist.title,
        tracks: playlistTracks,
      },
    });
  };

  const handleDelete = async () => {
    if (window.confirm(`Delete playlist "${playlist.title}"?`)) {
      await deletePlaylist(playlist.id);
      setActiveView('library');
    }
  };

  const handleSaveMixToLibrary = async () => {
    if (!playlist || isSavingMix) return;
    setIsSavingMix(true);
    try {
      const created = await createPlaylist(
        playlist.title,
        playlist.description || 'Saved from Search',
        playlistTracks.map((t) => t.id),
        playlist.coverUrl || '',
        playlistTracks
      );
      if (created?.id) {
        setActiveView('playlist', created.id);
      }
    } finally {
      setIsSavingMix(false);
    }
  };

  const backTarget = previousView === 'search' ? 'search' : 'library';
  const backLabel = backTarget === 'search' ? 'Back to Search' : 'Back to Library';

  const sourceLabel = playlist.description?.toLowerCase().includes('spotify')
    ? 'Spotify Import'
    : playlist.description?.toLowerCase().includes('youtube')
    ? 'YouTube Import'
    : playlist.description?.toLowerCase().includes('apple')
    ? 'Apple Import'
    : playlist.description?.toLowerCase().includes('jiosaavn')
    ? 'JioSaavn Import'
    : 'Curated Playlist';

  const mosaicSlots =
    mosaicCovers.length >= 4
      ? mosaicCovers.slice(0, 4)
      : mosaicCovers.length >= 2
      ? [mosaicCovers[0], mosaicCovers[1], mosaicCovers[1], mosaicCovers[0]]
      : [];

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-5 sm:gap-7 pb-32 animate-in fade-in duration-300">
      {/* Sticky Compact Title Bar on Scroll */}
      {showStickyHeader && (
        <div className="sticky top-1 z-20 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-[#0b0d14]/90 backdrop-blur-2xl border border-white/[0.12] shadow-[0_12px_32px_rgba(0,0,0,0.75)] animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setActiveView(backTarget)}
              className="p-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white shrink-0 active:scale-95 transition-all"
              aria-label={backLabel}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            {playlist.coverUrl && (
              <img
                src={playlist.coverUrl}
                alt={playlist.title}
                className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/10"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{playlist.title}</p>
              <p className="text-[10px] text-aura-muted font-mono truncate">{playlistTracks.length} tracks</p>
            </div>
          </div>
          <button
            onClick={() => handlePlayAll(false)}
            disabled={playlistTracks.length === 0}
            className="w-9 h-9 rounded-full bg-gradient-to-r from-aura-cyan to-aura-violet text-aura-void flex items-center justify-center shadow-glow-cyan shrink-0 active:scale-90 disabled:opacity-40 transition-all"
            title="Play All"
          >
            <Play className="w-4 h-4 fill-current translate-x-0.5" />
          </button>
        </div>
      )}

      {/* Back button */}
      <button
        onClick={() => setActiveView(backTarget)}
        className="self-start inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-aura-muted hover:text-white transition-all active:scale-95"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>{backLabel}</span>
      </button>

      {/* Playlist Hero Header */}
      <div
        ref={heroRef}
        className="relative w-full max-w-full min-w-0 overflow-hidden flex flex-col md:flex-row items-center md:items-end gap-5 sm:gap-6 p-5 sm:p-6 rounded-3xl bg-gradient-to-b from-[#151722]/95 via-[#10121a]/95 to-[#0b0c11] border border-white/[0.1] shadow-2xl"
      >
        {/* Ambient artwork backdrop glow */}
        {playlist.coverUrl && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full opacity-25 blur-3xl"
            style={{ backgroundImage: `url(${playlist.coverUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
          />
        )}

        {/* 2x2 Mosaic Cover Art or Single Cover */}
        <div className="relative w-36 h-36 sm:w-48 sm:h-48 rounded-2xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.65)] shrink-0 bg-aura-surface border border-white/15 ring-1 ring-white/5">
          {mosaicSlots.length === 4 ? (
            <div className="w-full h-full grid grid-cols-2 grid-rows-2 gap-[1.5px] bg-black/80">
              {mosaicSlots.map((src, i) => (
                <img
                  key={`${src}-${i}`}
                  src={src}
                  alt={`${playlist.title} cover ${i + 1}`}
                  className="w-full h-full object-cover"
                />
              ))}
            </div>
          ) : (
            <img src={playlist.coverUrl} alt={playlist.title} className="w-full h-full object-cover" />
          )}
        </div>

        <div className="relative w-full md:w-auto flex-1 flex flex-col items-center md:items-start gap-2 min-w-0 text-center md:text-left">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-aura-cyan/10 border border-aura-cyan/25 text-[10px] uppercase font-mono tracking-widest text-aura-cyan font-bold">
            {sourceLabel}
          </span>

          {isEditing ? (
            <div className="w-full flex flex-col gap-2.5 max-w-lg">
              <input
                type="text"
                value={editedTitle}
                onChange={(e) => setEditedTitle(e.target.value)}
                placeholder="Playlist Title"
                className="w-full bg-aura-surface border border-aura-cyan/50 focus:border-aura-cyan rounded-xl px-3.5 py-2 text-lg sm:text-xl font-bold text-white outline-none"
                autoFocus
              />
              <input
                type="text"
                value={editedDesc}
                onChange={(e) => setEditedDesc(e.target.value)}
                placeholder="Add an optional description"
                className="w-full bg-aura-surface border border-aura-border focus:border-aura-cyan rounded-xl px-3 py-1.5 text-xs text-aura-muted outline-none"
              />
              <div className="flex items-center justify-center md:justify-start gap-2 pt-1">
                <button
                  onClick={handleSaveEdit}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-aura-cyan text-aura-void text-xs font-bold shadow-glow-cyan hover:scale-105 active:scale-95 transition-all"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save
                </button>
                <button
                  onClick={handleCancelEdit}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="w-full min-w-0">
              <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight break-words line-clamp-2">
                {playlist.title}
              </h1>
              <p className="text-xs sm:text-sm text-aura-muted line-clamp-2 mt-1">
                {playlist.description || 'Custom listening compilation'}
              </p>
            </div>
          )}

          {/* Interactive Chip Summary */}
          <div className="w-full flex flex-wrap items-center justify-center md:justify-start gap-1.5 pt-1">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-[10px] font-mono font-semibold text-slate-200">
              {playlistTracks.length} {playlistTracks.length === 1 ? 'track' : 'tracks'}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-[10px] font-mono text-slate-300">
              <Clock className="w-3 h-3 text-aura-cyan" />
              {formatTotalTime(totalDuration)}
            </span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/25 text-[10px] font-mono font-bold text-emerald-300">
              320k AAC
            </span>
          </div>

          {/* Actions: Play All, Shuffle, Download All, Edit, Delete */}
          <div className="w-full flex flex-wrap items-center justify-center md:justify-start gap-2.5 pt-2.5">
            <button
              onClick={() => handlePlayAll(false)}
              disabled={playlistTracks.length === 0}
              className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-aura-cyan to-aura-violet text-aura-void font-extrabold text-xs shadow-glow-cyan hover:scale-[1.02] active:scale-95 disabled:opacity-40 transition-all shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Play All</span>
            </button>

            <button
              onClick={() => handlePlayAll(true)}
              disabled={playlistTracks.length === 0}
              className="p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-aura-muted hover:text-white border border-white/[0.08] disabled:opacity-40 transition-colors shrink-0 active:scale-95"
              title="Shuffle Play"
            >
              <Shuffle className="w-4 h-4" />
            </button>

            {/* 1-Tap Offline Download All Button */}
            <button
              onClick={() => downloadBatch(playlistTracks, 'aura')}
              disabled={playlistTracks.length === 0 || isBatchDownloading}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl border text-xs font-semibold transition-all shrink-0 active:scale-95 ${
                areAllDownloaded
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.08] text-aura-muted hover:text-white'
              }`}
              title={areAllDownloaded ? 'All tracks downloaded for offline listening' : 'Download all tracks for offline listening'}
            >
              {isBatchDownloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-aura-cyan" />
                  <span className="font-mono">{batchProgress ? `${batchProgress.percent}%` : 'Saving...'}</span>
                </>
              ) : areAllDownloaded ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Downloaded</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-aura-cyan" />
                  <span>Download All</span>
                </>
              )}
            </button>

            {isBatchDownloading && (
              <button
                type="button"
                onClick={() => cancelBatchDownload()}
                className="flex items-center gap-1 px-3 py-2.5 rounded-2xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/35 text-rose-300 text-xs font-bold transition-all shrink-0 active:scale-95"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            )}

            {isEphemeralMix ? (
              <button
                onClick={handleSaveMixToLibrary}
                disabled={isSavingMix}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-aura-cyan/15 hover:bg-aura-cyan/25 text-aura-cyan border border-aura-cyan/30 text-xs font-bold transition-all shrink-0 active:scale-95 disabled:opacity-50"
                title="Save Mix to Your Library"
              >
                {isSavingMix ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>{isSavingMix ? 'Saving...' : 'Save to Library'}</span>
              </button>
            ) : (
              <>
                {!isEditing && (
                  <button
                    onClick={handleStartEdit}
                    className="p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-aura-muted hover:text-aura-cyan border border-white/[0.08] transition-colors shrink-0 active:scale-95"
                    title="Edit Playlist Details"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  onClick={handleDelete}
                  className="p-2.5 rounded-2xl bg-white/[0.06] hover:bg-red-500/20 text-aura-muted hover:text-red-400 border border-white/[0.08] transition-colors shrink-0 active:scale-95"
                  title="Delete Playlist"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Batch Error Notice (e.g. Wi-Fi Only Guard) */}
      {batchError && (
        <div className="px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
          {batchError}
        </div>
      )}

      {/* Playlist Track List */}
      <div className="flex flex-col gap-1 bg-aura-card/40 rounded-3xl p-3 border border-aura-border">
        {playlistTracks.length > 0 ? (
          <>
            {playlistWindow.visibleItems.map((track, idx) => (
              <div key={`${track.id}-${idx}`} style={{ contentVisibility: 'auto', containIntrinsicSize: '64px' }}>
                <TrackRow
                  track={track}
                  index={idx}
                  playlistContext={playlistTracks}
                  onRemoveFromPlaylist={() => removeTrackFromPlaylist(playlist.id, track.id)}
                />
              </div>
            ))}
            {playlistWindow.hasMore && (
              <div ref={playlistWindow.sentinelRef} className="py-2 flex justify-center">
                <button
                  type="button"
                  onClick={playlistWindow.showMore}
                  className="px-4 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-slate-300 transition-colors"
                >
                  Load more ({playlistWindow.remainingCount} remaining)
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="p-12 text-center text-aura-muted text-xs">
            This playlist has no tracks yet. Use "Add to Playlist" from any song row to curate it!
          </div>
        )}
      </div>

      {/* Recommended Sonic Additions */}
      {recommendations.length > 0 && (
        <div className="flex flex-col gap-3 p-5 rounded-3xl bg-aura-card/30 border border-aura-border/60">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-aura-cyan" />
              <h3 className="text-sm font-bold text-white">Recommended for this Playlist</h3>
            </div>
            <span className="text-[10px] text-aura-muted font-mono">Acoustic Proximity Matching</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            {recommendations.map((track) => (
              <div
                key={track.id}
                className="group flex items-center justify-between p-3 rounded-2xl bg-aura-surface/60 hover:bg-aura-surface border border-white/5 hover:border-aura-cyan/30 transition-all"
              >
                <div
                  className="flex items-center gap-3 min-w-0 cursor-pointer flex-1"
                  onClick={() => playTrack(track, recommendations)}
                >
                  <div className="w-10 h-10 rounded-xl overflow-hidden flex-shrink-0 bg-aura-void">
                    <img src={track.artwork} alt={track.title} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-white truncate group-hover:text-aura-cyan transition-colors">
                      {track.title}
                    </p>
                    <p className="text-[11px] text-aura-muted truncate">{track.artist}</p>
                  </div>
                </div>

                <button
                  onClick={() => addTrackToPlaylist(playlist.id, track.id)}
                  title="Add to Playlist"
                  className="p-2 ml-2 rounded-xl bg-white/5 hover:bg-aura-cyan hover:text-aura-void text-aura-muted transition-colors flex-shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
