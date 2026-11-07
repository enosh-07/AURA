import React, { useState, useEffect } from 'react';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { TrackRow } from '../common/TrackRow';
import { Track } from '../../types/audio';
import {
  Library,
  Heart,
  ListMusic,
  FolderOpen,
  Plus,
  Play,
  Shuffle,
  Music,
  Disc,
  Sparkles,
  Radio,
  Download,
} from 'lucide-react';

export const LibraryView: React.FC = () => {
  const allTracks = useLibraryStore((state) => state.allTracks);
  const localTracks = useLibraryStore((state) => state.localTracks);
  const likedSongIds = useLibraryStore((state) => state.likedSongIds);
  const storeLikedTracks = useLibraryStore((state) => state.likedTracks);
  const playlists = useLibraryStore((state) => state.playlists);
  const createPlaylist = useLibraryStore((state) => state.createPlaylist);

  const playTrack = useAudioStore((state) => state.playTrack);
  const toggleShuffle = useAudioStore((state) => state.toggleShuffle);
  const setActiveView = useUIStore((state) => state.setActiveView);
  const selectedLibraryTab = useUIStore((state) => state.selectedLibraryTab);

  const [activeTab, setActiveTab] = useState<'all' | 'lossless' | 'liked' | 'playlists' | 'local'>('all');

  useEffect(() => {
    if (selectedLibraryTab && ['all', 'lossless', 'liked', 'playlists', 'local'].includes(selectedLibraryTab)) {
      setActiveTab(selectedLibraryTab as any);
    }
  }, [selectedLibraryTab]);

  // Combine storeLikedTracks with any matching tracks in allTracks, deduplicated
  const likedTracksMap = new Map<string, Track>();
  for (const t of storeLikedTracks) likedTracksMap.set(t.id, t);
  for (const t of allTracks) {
    if (likedSongIds.includes(t.id) && !likedTracksMap.has(t.id)) {
      likedTracksMap.set(t.id, t);
    }
  }
  const likedTracks = Array.from(likedTracksMap.values()).filter((t) => likedSongIds.includes(t.id));

  const losslessVaultTracks = allTracks.filter(
    (t) =>
      t.codec === 'FLAC' ||
      t.codec === 'OPUS' ||
      t.codec === 'E-AC-3 JOC' ||
      t.isLossless ||
      t.qualityTier === 'HI_RES_LOSSLESS' ||
      t.title.toLowerCase().includes('atmos') ||
      t.title.toLowerCase().includes('flac') ||
      t.title.toLowerCase().includes('opus')
  );

  const handleCreatePlaylist = async () => {
    const pl = await createPlaylist('Untitled Playlist', 'Created in Library');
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

  const currentDisplayTracks =
    activeTab === 'lossless'
      ? losslessVaultTracks
      : activeTab === 'liked'
      ? likedTracks
      : activeTab === 'local'
      ? localTracks
      : allTracks;

  return (
    <div className="flex flex-col gap-6 pb-32 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight">Audio Collection</h1>
          <p className="text-xs text-aura-muted mt-1">
            Your personal catalog, custom compilations, and liked frequencies.
          </p>
        </div>

        <button
          onClick={handleCreatePlaylist}
          className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-aura-cyan to-aura-violet text-aura-void text-xs font-bold shadow-glow-cyan/20 hover:scale-105 transition-transform"
        >
          <Plus className="w-4 h-4" />
          Create Playlist
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          onClick={() => setActiveTab('all')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'all'
              ? 'bg-aura-cyan text-aura-void font-bold shadow-glow-cyan/20'
              : 'bg-white/5 hover:bg-white/10 text-slate-300'
          }`}
        >
          <Music className="w-3.5 h-3.5" />
          All Songs ({allTracks.length})
        </button>

        <button
          onClick={() => setActiveTab('lossless')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'lossless'
              ? 'bg-amber-500 text-black font-bold shadow-glow-amber/20'
              : 'bg-white/5 hover:bg-white/10 text-amber-300 border border-amber-500/30'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          Master Lossless Vault ({losslessVaultTracks.length})
        </button>

        <button
          onClick={() => setActiveTab('liked')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'liked'
              ? 'bg-aura-crimson text-white font-bold'
              : 'bg-white/5 hover:bg-white/10 text-slate-300'
          }`}
        >
          <Heart className="w-3.5 h-3.5 fill-current" />
          Liked ({likedTracks.length})
        </button>

        <button
          onClick={() => setActiveTab('playlists')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'playlists'
              ? 'bg-aura-violet text-white font-bold'
              : 'bg-white/5 hover:bg-white/10 text-slate-300'
          }`}
        >
          <ListMusic className="w-3.5 h-3.5" />
          Playlists ({playlists.length})
        </button>

        <button
          onClick={() => setActiveTab('local')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'local'
              ? 'bg-aura-amber text-aura-void font-bold'
              : 'bg-white/5 hover:bg-white/10 text-slate-300'
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Imported Files ({localTracks.length})
        </button>
      </div>

      {activeTab === 'liked' && likedTracks.length > 0 && (
        <div className="flex items-center justify-between p-4 rounded-2xl bg-gradient-to-r from-aura-crimson/15 via-purple-500/10 to-transparent border border-aura-crimson/30">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-aura-crimson to-rose-400 flex items-center justify-center text-white shadow-lg shadow-aura-crimson/30">
              <Heart className="w-6 h-6 fill-current" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Liked Songs</h2>
              <p className="text-xs text-aura-muted">
                {likedTracks.length} favorite {likedTracks.length === 1 ? 'track' : 'tracks'} stored locally and synced
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handlePlayLikedAll(false)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-aura-void text-xs font-bold hover:scale-105 transition-transform shadow-md"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play All
            </button>
            <button
              onClick={() => handlePlayLikedAll(true)}
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors"
              title="Shuffle Liked Songs"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Content based on Tab */}
      {activeTab === 'playlists' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {playlists.map((pl) => (
            <div
              key={pl.id}
              onClick={() => setActiveView('playlist', pl.id)}
              className="p-4 rounded-3xl bg-aura-card hover:bg-aura-surface border border-aura-border hover:border-aura-violet/40 transition-all cursor-pointer group flex flex-col gap-3 shadow-lg"
            >
              <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-aura-surface">
                <img
                  src={pl.coverUrl}
                  alt={pl.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                  <div className="w-12 h-12 rounded-full bg-aura-cyan text-aura-void flex items-center justify-center shadow-lg">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </div>
                </div>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white group-hover:text-aura-cyan transition-colors truncate">
                  {pl.title}
                </h3>
                <p className="text-xs text-aura-muted mt-0.5">{pl.trackIds.length} tracks</p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-1 bg-aura-card/40 rounded-3xl p-3 border border-aura-border">
          {currentDisplayTracks.length > 0 ? (
            currentDisplayTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                playlistContext={currentDisplayTracks}
              />
            ))
          ) : (
            <div className="flex flex-col items-center justify-center p-14 text-center text-aura-muted gap-3">
              {activeTab === 'liked' ? (
                <>
                  <div className="w-16 h-16 rounded-full bg-aura-crimson/10 flex items-center justify-center text-aura-crimson border border-aura-crimson/20 mb-1">
                    <Heart className="w-8 h-8" />
                  </div>
                  <h3 className="text-base font-bold text-white">Songs you like will appear here</h3>
                  <p className="text-xs text-aura-muted max-w-sm">
                    Tap the heart icon on any song card, search result, album track, or player to add it to your favorites with offline persistence.
                  </p>
                  <button
                    onClick={() => setActiveView('search')}
                    className="mt-2 px-4 py-2 rounded-xl bg-gradient-to-r from-aura-cyan to-aura-violet text-aura-void text-xs font-bold hover:scale-105 transition-transform"
                  >
                    Explore & Find Music
                  </button>
                </>
              ) : activeTab === 'local' ? (
                <>
                  <FolderOpen className="w-10 h-10 opacity-30 text-amber-400" />
                  <p className="text-sm font-semibold text-slate-300">No imported audio files found</p>
                  <button
                    onClick={() => setActiveView('studio')}
                    className="px-4 py-2 rounded-xl bg-aura-cyan text-aura-void text-xs font-bold"
                  >
                    Go to Local Music Studio
                  </button>
                </>
              ) : (
                <>
                  <Library className="w-10 h-10 opacity-30 text-aura-cyan" />
                  <p className="text-sm font-semibold text-slate-300">Your library is empty</p>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
