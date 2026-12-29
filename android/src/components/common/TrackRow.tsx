import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Track } from '../../types/audio';
import { TrackArtwork } from './TrackArtwork';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useUIStore } from '../../stores/useUIStore';
import { haptic } from '../../services/hapticService';
import {
  Play,
  Pause,
  Heart,
  MoreVertical,
  Plus,
  ListPlus,
  Trash2,
  Music,
  UploadCloud,
  Users,
  Share2,
  Download,
  Radio,
} from 'lucide-react';
import { shareContent, createTrackShareUrl } from '../../platform';
import { useCapability } from '../../hooks/usePlatform';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { trackIntelligenceService } from '../../services/trackIntelligence.service';

interface TrackRowProps {
  track: Track;
  index: number;
  playlistContext?: Track[];
  onRemoveFromPlaylist?: () => void;
  rank?: number;
  streamCount?: string;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  playlistContext,
  onRemoveFromPlaylist,
  rank,
  streamCount,
}) => {
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const playTrack = useAudioStore((state) => state.playTrack);
  const togglePlay = useAudioStore((state) => state.togglePlay);
  const playNext = useAudioStore((state) => state.playNext);
  const addToQueue = useAudioStore((state) => state.addToQueue);
  const startTrackRadio = useAudioStore((state) => state.startTrackRadio);

  const openArtistView = useUIStore((state) => state.openArtistView);
  const isLiked = useLibraryStore((state) => state.isLiked(track.id));
  const toggleLike = useLibraryStore((state) => state.toggleLike);
  const playlists = useLibraryStore((state) => state.playlists);
  const addTrackToPlaylist = useLibraryStore((state) => state.addTrackToPlaylist);
  const createPlaylist = useLibraryStore((state) => state.createPlaylist);
  const uploadTrackToCloud = useLibraryStore((state) => state.uploadTrackToCloud);
  const openDownloadModal = useDownloadStore((state) => state.openDownloadModal);
  const isDownloaded = useDownloadStore((state) => state.isDownloadedToAura(track.id));

  const canShare = useCapability('nativeShare');
  const [shareSuccess, setShareSuccess] = useState(false);

  const [showMenu, setShowMenu] = useState(false);
  const [showPlaylistSubmenu, setShowPlaylistSubmenu] = useState(false);

  // Touch Swipe Gesture State (Swipe Right: Queue | Swipe Left: Like)
  const [swipeOffset, setSwipeOffset] = useState(0);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const isSwipingHorizontalRef = useRef<boolean | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
    isSwipingHorizontalRef.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const deltaX = e.touches[0].clientX - touchStartXRef.current;
    const deltaY = e.touches[0].clientY - touchStartYRef.current;

    if (isSwipingHorizontalRef.current === null) {
      if (Math.abs(deltaX) > 8 && Math.abs(deltaX) > Math.abs(deltaY)) {
        isSwipingHorizontalRef.current = true;
      } else if (Math.abs(deltaY) > 8) {
        isSwipingHorizontalRef.current = false;
      }
    }

    if (isSwipingHorizontalRef.current) {
      const damped = Math.sign(deltaX) * Math.min(80, Math.pow(Math.abs(deltaX), 0.85) * 2.2);
      setSwipeOffset(damped);
    }
  };

  const handleTouchEnd = () => {
    if (isSwipingHorizontalRef.current) {
      if (swipeOffset > 50) {
        haptic.impactMedium();
        addToQueue(track);
      } else if (swipeOffset < -50) {
        haptic.impactMedium();
        toggleLike(track);
      }
    }
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    isSwipingHorizontalRef.current = null;
    setSwipeOffset(0);
  };

  const isCurrent = !!currentTrack && (
    currentTrack.id === track.id ||
    (!!currentTrack.canonical_track_id && currentTrack.canonical_track_id === track.canonical_track_id) ||
    trackIntelligenceService.areTracksEquivalent(currentTrack, track)
  );

  const handlePlayClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCurrent) {
      togglePlay();
    } else {
      playTrack(track, playlistContext);
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div
      className="relative overflow-hidden rounded-2xl select-none"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Revealed Swipe Background Actions */}
      {swipeOffset > 8 && (
        <div className="absolute inset-y-0 left-0 w-28 bg-cyan-500/20 text-cyan-300 flex items-center px-4 gap-2 font-bold text-xs rounded-l-2xl">
          <ListPlus className="w-4 h-4" />
          <span>Queue</span>
        </div>
      )}
      {swipeOffset < -8 && (
        <div className="absolute inset-y-0 right-0 w-28 bg-rose-500/20 text-rose-300 flex items-center justify-end px-4 gap-2 font-bold text-xs rounded-r-2xl">
          <span>Like</span>
          <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
        </div>
      )}

      <div
        onClick={handlePlayClick}
        style={{
          transform: `translateX(${swipeOffset}px)`,
          transition: swipeOffset === 0 ? 'transform 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275)' : 'none',
        }}
        className={`group relative flex items-center justify-between px-3 py-2 rounded-2xl cursor-pointer transition-colors ${
          isCurrent
            ? 'bg-aura-cyan/15 border border-aura-cyan/30 text-white'
            : 'hover:bg-white/5 border border-transparent text-slate-300'
        }`}
      >
      {/* Left: Index / Play Icon + Artwork + Title/Artist */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-7 flex items-center justify-center text-xs font-mono text-aura-muted shrink-0">
          {isCurrent && isPlaying ? (
            <div className="flex items-end gap-[2.5px] h-3.5">
              <span className="w-[2.5px] bg-aura-cyan rounded-full eq-bar-1" />
              <span className="w-[2.5px] bg-aura-cyan rounded-full eq-bar-2" />
              <span className="w-[2.5px] bg-aura-cyan rounded-full eq-bar-3" />
            </div>
          ) : rank !== undefined ? (
            <div className="flex items-center justify-center">
              <span className="group-hover:hidden">
                {rank === 1 ? (
                  <span className="inline-flex items-center justify-center min-w-[22px] px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-400 to-yellow-500 text-black font-black text-[10px] shadow-sm">
                    #1
                  </span>
                ) : rank === 2 ? (
                  <span className="inline-flex items-center justify-center min-w-[22px] px-1.5 py-0.5 rounded-md bg-gradient-to-r from-slate-200 to-slate-400 text-black font-black text-[10px] shadow-sm">
                    #2
                  </span>
                ) : rank === 3 ? (
                  <span className="inline-flex items-center justify-center min-w-[22px] px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-700 to-amber-800 text-white font-black text-[10px] shadow-sm">
                    #3
                  </span>
                ) : (
                  <span className="inline-flex items-center justify-center min-w-[22px] px-1 py-0.5 rounded-md bg-white/[0.08] text-slate-300 font-bold text-[10px] border border-white/10">
                    #{rank}
                  </span>
                )}
              </span>
              <Play className="w-3.5 h-3.5 hidden group-hover:block fill-current text-aura-cyan" />
            </div>
          ) : (
            <>
              <span className="group-hover:hidden">{index + 1}</span>
              <Play className="w-3.5 h-3.5 hidden group-hover:block fill-current text-aura-cyan" />
            </>
          )}
        </div>

        <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-aura-surface flex-shrink-0">
          <TrackArtwork
            artworkUrl={track.artwork}
            title={track.title}
            artist={track.artist}
            accentColor={track.accentColor}
          />
        </div>

        <div className="flex flex-col min-w-0 flex-1 pr-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`text-sm font-semibold leading-snug line-clamp-2 break-words ${
                isCurrent ? 'text-aura-cyan' : 'text-white/95 group-hover:text-white'
              }`}
              title={track.title}
            >
              {track.title}
            </span>
            {rank !== undefined && (
              <span className="shrink-0 px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 text-[9px] font-bold font-mono border border-cyan-500/20">
                LOSSLESS
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 text-xs text-aura-muted min-w-0 mt-0.5">
            <span
              onClick={(e) => {
                e.stopPropagation();
                const primary = track.artist ? track.artist.split(/(?:,\s*|\s+(?:feat\.|ft\.|&|with|vs\.|and)\s+)/i)[0].trim() : 'Unknown';
                const artistToken = `artist_${encodeURIComponent(primary)}__${encodeURIComponent(primary)}`;
                openArtistView(artistToken);
              }}
              className="hover:text-aura-cyan hover:underline transition-colors truncate cursor-pointer z-10 self-start"
            >
              {track.artist}
            </span>
            {track.duration > 0 && (
              <span className="text-[10px] text-slate-500 font-mono shrink-0">
                • {formatDuration(track.duration)}
              </span>
            )}
            {streamCount && (
              <>
                <span className="text-[10px] opacity-40">•</span>
                <span className="text-[10px] font-mono text-slate-400 shrink-0">{streamCount}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Center: Album & Genre Pill (Desktop/Wide) */}
      <div className="hidden lg:flex items-center gap-3 flex-1 max-w-xs text-xs text-aura-muted">
        <span className="truncate flex-1">{track.album}</span>
        <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/5 text-[10px] uppercase font-mono">
          {track.genre}
        </span>
        {track.qualityTier === 'HI_RES_LOSSLESS' ? (
          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            HI-RES
          </span>
        ) : track.isLossless || track.qualityTier === 'LOSSLESS' ? (
          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-aura-cyan/15 text-aura-cyan border border-aura-cyan/30">
            LOSSLESS
          </span>
        ) : track.codec ? (
          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono text-slate-400 bg-white/5 border border-white/10">
            {track.codec}
          </span>
        ) : null}
      </div>

      {/* Right: Only Like + 3-dots Menu for maximum song title width */}
      <div className="flex items-center gap-0.5 shrink-0 ml-1" onClick={(e) => e.stopPropagation()}>
        {/* Like Button: fast 1-tap favoriting */}
        <button
          onClick={() => toggleLike(track)}
          className={`p-2 rounded-xl transition-all active:scale-90 ${
            isLiked ? 'text-rose-500' : 'text-slate-400 hover:text-white'
          }`}
          title={isLiked ? 'Remove from Liked' : 'Like Song'}
          aria-label={isLiked ? 'Liked' : 'Like'}
        >
          <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
        </button>

        {/* More Actions 3-dots Menu */}
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(!showMenu);
            }}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors active:scale-95"
            aria-label="More track options"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {showMenu &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  setShowPlaylistSubmenu(false);
                }}
                className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full sm:max-w-sm bg-[#121216] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-4 pb-[calc(var(--safe-area-bottom,0px)+1.25rem)] sm:pb-4 shadow-2xl flex flex-col gap-1.5 text-sm max-h-[82vh] overflow-y-auto"
                >
                  {/* Drag Handle on Mobile */}
                  <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-2 sm:hidden" />

                  {/* Menu Track Info Header */}
                  <div className="flex items-center gap-3 px-2 pb-3 mb-1 border-b border-white/[0.08]">
                    <div className="w-11 h-11 rounded-xl overflow-hidden bg-[#1a1a20] shrink-0">
                      <TrackArtwork
                        artworkUrl={track.artwork}
                        title={track.title}
                        artist={track.artist}
                        accentColor={track.accentColor}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="text-sm font-bold text-white truncate">{track.title}</span>
                      <span className="text-xs text-zinc-400 truncate">
                        {track.artist} · {formatDuration(track.duration)}
                      </span>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.07] text-zinc-300 font-semibold uppercase shrink-0">
                      {track.codec || 'AAC'} 320k
                    </span>
                  </div>

                  {/* Like toggle inside menu */}
                  <button
                    type="button"
                    onClick={() => {
                      toggleLike(track);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] text-left text-zinc-100"
                  >
                    <Heart className={`w-4 h-4 ${isLiked ? 'text-rose-500 fill-current' : 'text-zinc-400'}`} />
                    <span>{isLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</span>
                  </button>

                  {/* Download inside menu */}
                  <button
                    type="button"
                    onClick={() => {
                      openDownloadModal(track);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] text-left text-zinc-100"
                  >
                    <Download className={`w-4 h-4 ${isDownloaded ? 'text-emerald-400' : 'text-[#f4c2c2]'}`} />
                    <span>{isDownloaded ? 'Downloaded (Offline Ready)' : 'Download Track...'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const primary = track.artist
                        ? track.artist.split(/(?:,\s*|\s+(?:feat\.|ft\.|&|with|vs\.|and)\s+)/i)[0].trim()
                        : 'Unknown';
                      const artistToken = `artist_${encodeURIComponent(primary)}__${encodeURIComponent(primary)}`;
                      openArtistView(artistToken);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] text-left text-zinc-100"
                  >
                    <Users className="w-4 h-4 text-zinc-400" />
                    <span>View Artist Profile</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playNext(track);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] text-left text-zinc-100"
                  >
                    <Plus className="w-4 h-4 text-zinc-400" />
                    <span>Play Next</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      addToQueue(track);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] text-left text-zinc-100"
                  >
                    <ListPlus className="w-4 h-4 text-zinc-400" />
                    <span>Add to Queue</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      startTrackRadio(track);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] text-left text-zinc-100"
                  >
                    <Radio className="w-4 h-4 text-[#f4c2c2]" />
                    <span>Start Song Radio</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setShowMenu(false);
                      const shareUrl = createTrackShareUrl(track.id).url;
                      const ok = await shareContent({
                        title: track.title,
                        text: `Listen to "${track.title}" by ${track.artist} on AURA`,
                        url: shareUrl,
                      });
                      if (ok) {
                        setShareSuccess(true);
                        setTimeout(() => setShareSuccess(false), 2000);
                      }
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] text-left text-zinc-100"
                  >
                    <Share2 className="w-4 h-4 text-zinc-400" />
                    <span>{canShare ? 'Share Track' : 'Copy Share Link'}</span>
                  </button>

                  {track.isLocal && (
                    <button
                      type="button"
                      onClick={async () => {
                        setShowMenu(false);
                        await uploadTrackToCloud(track.id);
                      }}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] text-left text-[#f4c2c2] font-medium"
                    >
                      <UploadCloud className="w-4 h-4" />
                      <span>Sync to Cloud</span>
                    </button>
                  )}

                  {/* Add to Playlist trigger */}
                  <button
                    type="button"
                    onClick={() => setShowPlaylistSubmenu(!showPlaylistSubmenu)}
                    className="flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] text-left text-zinc-100"
                  >
                    <span className="flex items-center gap-3">
                      <Music className="w-4 h-4 text-zinc-400" />
                      <span>Add to Playlist</span>
                    </span>
                  </button>

                  {showPlaylistSubmenu && (
                    <div className="pl-4 py-1.5 flex flex-col gap-1 border-t border-white/[0.06] max-h-40 overflow-y-auto">
                      <button
                        type="button"
                        onClick={async () => {
                          const name = window.prompt('Enter new playlist title:', track.title + ' Mix');
                          if (name && name.trim()) {
                            const newPl = await createPlaylist(name.trim(), 'Created from track menu', [track.id]);
                            await addTrackToPlaylist(newPl.id, track.id, track);
                            setShowMenu(false);
                            setShowPlaylistSubmenu(false);
                          }
                        }}
                        className="flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/10 text-left text-[#f4c2c2] text-xs font-semibold truncate"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>New Playlist</span>
                      </button>
                      {playlists.map((pl) => (
                        <button
                          type="button"
                          key={pl.id}
                          onClick={() => {
                            addTrackToPlaylist(pl.id, track.id, track);
                            setShowMenu(false);
                            setShowPlaylistSubmenu(false);
                          }}
                          className="px-2.5 py-2 rounded-lg hover:bg-white/10 text-left text-zinc-300 hover:text-white truncate text-xs"
                        >
                          {pl.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {onRemoveFromPlaylist && (
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveFromPlaylist();
                        setShowMenu(false);
                      }}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-rose-500/15 text-rose-400 text-left border-t border-white/[0.06] mt-1"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Remove from Playlist</span>
                    </button>
                  )}
                </div>
              </div>,
              document.body
            )}
        </div>
      </div>
    </div>
  </div>
  );
};
