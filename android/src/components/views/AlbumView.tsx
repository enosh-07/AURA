import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { apiClient } from '../../services/apiClient';
import { queueManager } from '../../services/queueManager.service';
import { Album, Track } from '../../types/audio';
import { TrackRow } from '../common/TrackRow';
import { TrackArtwork } from '../common/TrackArtwork';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { recommendationEventsService } from '../../services/recommendationEvents.service';
import { shareContent } from '../../platform';
import {
  Play,
  Shuffle,
  Disc,
  ArrowLeft,
  Download,
  CheckCircle2,
  Loader2,
  AlertCircle,
  RefreshCw,
  ListPlus,
  Sparkles,
  Radio,
  Heart,
  Share2,
  X,
} from 'lucide-react';

export const AlbumView: React.FC = () => {
  const selectedAlbumId = useUIStore((state) => state.selectedAlbumId);
  const selectedAlbumMetadata = useUIStore((state) => state.selectedAlbumMetadata);
  const previousView = useUIStore((state) => state.previousView);
  const setActiveView = useUIStore((state) => state.setActiveView);
  const openArtistView = useUIStore((state) => state.openArtistView);
  const playTrack = useAudioStore((state) => state.playTrack);
  const addToQueue = useAudioStore((state) => state.addToQueue);
  const startAlbumRadio = useAudioStore((state) => state.startAlbumRadio);

  const likedSongIds = useLibraryStore((state) => state.likedSongIds);
  const toggleLike = useLibraryStore((state) => state.toggleLike);

  const downloadBatch = useDownloadStore((state) => state.downloadBatch);
  const cancelBatchDownload = useDownloadStore((state) => state.cancelBatchDownload);
  const isBatchDownloading = useDownloadStore((state) => state.isBatchDownloading);
  const batchProgress = useDownloadStore((state) => state.batchProgress);
  const batchError = useDownloadStore((state) => state.batchError);
  const isDownloadedToAura = useDownloadStore((state) => state.isDownloadedToAura);

  const [album, setAlbum] = useState<Album | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [queueFeedback, setQueueFeedback] = useState<string | null>(null);
  const [showFullAbout, setShowFullAbout] = useState(false);

  const fetchAlbum = useCallback(
    async (albumId: string) => {
      setIsLoading(true);
      setHasError(false);
      setErrorMessage(null);

      try {
        // 1. Optimistic local cache match (offline resilient)
        const allLibraryTracks = useLibraryStore.getState().allTracks;
        const matchingLocalTracks = allLibraryTracks.filter(
          (t: Track) =>
            (t.albumId && t.albumId === albumId) ||
            (selectedAlbumMetadata?.title &&
              t.album &&
              t.album.toLowerCase() === selectedAlbumMetadata.title.toLowerCase())
        );
        if (matchingLocalTracks.length > 0) {
          setAlbum({
            id: albumId,
            title: selectedAlbumMetadata?.title || matchingLocalTracks[0].album || 'Local Album',
            artist: selectedAlbumMetadata?.artist || matchingLocalTracks[0].artist || 'Local Artist',
            artwork: selectedAlbumMetadata?.artwork || matchingLocalTracks[0].artwork || '',
            year: selectedAlbumMetadata?.year || matchingLocalTracks[0].year || 2024,
            genre: selectedAlbumMetadata?.genre || matchingLocalTracks[0].genre || 'Local',
            trackCount: matchingLocalTracks.length,
            trackIds: matchingLocalTracks.map((t: Track) => t.id),
            tracks: matchingLocalTracks,
          });

          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setIsLoading(false);
            return;
          }
        }

        // 2. Fetch full album from online API
        let res = await apiClient.getOnlineAlbum(albumId);

        // 3. Fallback by title
        const metaTitle = selectedAlbumMetadata?.title;
        if ((!res || !res.tracks || res.tracks.length < 5) && (metaTitle || albumId)) {
          try {
            const candidateQuery =
              metaTitle || albumId.replace(/^(saavn_album_|itunes_album_|album_)/, '').replace(/_/g, ' ');
            const resolvedByTitle = await apiClient.getOnlineAlbum(candidateQuery);
            if (resolvedByTitle && resolvedByTitle.tracks && resolvedByTitle.tracks.length > (res?.tracks?.length || 0)) {
              res = { ...resolvedByTitle, id: albumId };
            }
          } catch (titleFallbackErr) {
            console.warn('[AlbumView] Title fallback lookup failed:', titleFallbackErr);
          }

          if (!res || !res.tracks || res.tracks.length < 5) {
            try {
              const rawTitle =
                metaTitle || albumId.replace(/^(saavn_album_|itunes_album_|album_)/, '').replace(/_/g, ' ');
              const coreTitle = rawTitle
                .replace(/\s*\([^)]*(?:score|soundtrack|ost|bgm|motion\s*picture|original)[^)]*\)/gi, '')
                .replace(/\b(original\s+background\s+score|background\s+score|original\s+score|soundtrack|ost|bgm)\b/gi, '')
                .trim();
              if (coreTitle && coreTitle.toLowerCase() !== rawTitle.toLowerCase()) {
                const resolvedByCore = await apiClient.getOnlineAlbum(coreTitle);
                if (resolvedByCore && resolvedByCore.tracks && resolvedByCore.tracks.length > (res?.tracks?.length || 0)) {
                  res = {
                    ...resolvedByCore,
                    id: albumId,
                    title: metaTitle || resolvedByCore.title,
                    artwork: selectedAlbumMetadata?.artwork || resolvedByCore.artwork,
                  };
                }
              }
            } catch (coreFallbackErr) {
              console.warn('[AlbumView] Core title fallback lookup failed:', coreFallbackErr);
            }
          }
        }

        // 4. Secondary fallback search
        const fallbackQuery =
          metaTitle ||
          (albumId.includes('_') ? albumId.replace(/^(saavn_album_|itunes_album_|album_)/, '').replace(/_/g, ' ').trim() : '');

        if ((!res || !res.tracks || res.tracks.length < 5) && fallbackQuery) {
          try {
            const rawQ = fallbackQuery
              .replace(/\s*\([^)]*(?:score|soundtrack|ost|bgm|motion\s*picture|original)[^)]*\)/gi, '')
              .replace(/\b(original\s+background\s+score|background\s+score|original\s+score|soundtrack|ost|bgm)\b/gi, '')
              .trim();
            const queryToSearch = rawQ || fallbackQuery;
            const searchRes = await apiClient.searchOnlineCatalog(queryToSearch, undefined, 50);
            if (searchRes && searchRes.tracks && searchRes.tracks.length > (res?.tracks?.length || 0)) {
              const normTitle = fallbackQuery.toLowerCase().replace(/[^a-z0-9]/g, '');
              const normRawQ = queryToSearch.toLowerCase().replace(/[^a-z0-9]/g, '');
              const albumTracks = searchRes.tracks.filter((t: Track) => {
                const normTrackAlb = (t.album || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                return normTrackAlb.includes(normTitle) || normTitle.includes(normTrackAlb) || normTrackAlb.includes(normRawQ);
              });
              const resolvedTracks =
                albumTracks.length > (res?.tracks?.length || 0) ? albumTracks : res?.tracks || searchRes.tracks;
              if (resolvedTracks.length > (res?.tracks?.length || 0)) {
                res = {
                  id: albumId,
                  title: selectedAlbumMetadata?.title || resolvedTracks[0]?.album || fallbackQuery,
                  artist: selectedAlbumMetadata?.artist || resolvedTracks[0]?.artist || 'Soundtrack',
                  artwork: selectedAlbumMetadata?.artwork || resolvedTracks[0]?.artwork || '',
                  year: selectedAlbumMetadata?.year || resolvedTracks[0]?.year || 2024,
                  genre: selectedAlbumMetadata?.genre || resolvedTracks[0]?.genre || 'Soundtrack',
                  trackCount: resolvedTracks.length,
                  trackIds: resolvedTracks.map((t: Track) => t.id),
                  tracks: resolvedTracks,
                };
              }
            }
          } catch (searchFallbackErr) {
            console.warn('[AlbumView] Title search fallback failed:', searchFallbackErr);
          }
        }

        if (res && res.tracks && res.tracks.length > 0) {
          if (matchingLocalTracks.length > 0) {
            const localMap = new Map(matchingLocalTracks.map((lt: Track) => [lt.id, lt]));
            res.tracks = res.tracks.map((rt: Track) => {
              const local = localMap.get(rt.id);
              return local ? { ...rt, isLocal: local.isLocal, audioUrl: local.audioUrl || rt.audioUrl } : rt;
            });
          }
          setAlbum(res);
          queueManager.updateContextTracksIfActive(albumId, res.tracks);
        } else if (matchingLocalTracks.length === 0) {
          setHasError(true);
          setErrorMessage('Unable to load album tracks from audio providers.');
        }
      } catch (err: any) {
        console.error('[AlbumView] Fetch error:', err);
        setHasError(true);
        setErrorMessage(err?.message || 'Network error while retrieving album tracklist.');
      } finally {
        setIsLoading(false);
      }
    },
    [selectedAlbumMetadata]
  );

  useEffect(() => {
    if (!selectedAlbumId) return;
    setAlbum(null);
    setShowFullAbout(false);
    fetchAlbum(selectedAlbumId);
  }, [selectedAlbumId, fetchAlbum]);

  const displayTitle =
    album?.title && !album.title.match(/^\d+$/)
      ? album.title
      : selectedAlbumMetadata?.title && !selectedAlbumMetadata.title.match(/^\d+$/)
      ? selectedAlbumMetadata.title
      : album?.title || 'Featured Album';

  const displayArtist =
    album?.artist && album.artist !== 'Soundtrack'
      ? album.artist
      : selectedAlbumMetadata?.artist && selectedAlbumMetadata.artist !== 'Soundtrack'
      ? selectedAlbumMetadata.artist
      : album?.artist || 'Featured Artist';

  const displayArtwork = album?.artwork || selectedAlbumMetadata?.artwork || '';
  const displayYear = album?.year || selectedAlbumMetadata?.year || 2024;
  const displayGenre = album?.genre || selectedAlbumMetadata?.genre || 'Soundtrack';

  const tracks = useMemo(() => album?.tracks || [], [album?.tracks]);
  const areAllDownloaded = tracks.length > 0 && tracks.every((t) => isDownloadedToAura(t.id));
  const areAllLiked = tracks.length > 0 && tracks.every((t) => likedSongIds.includes(t.id));

  const totalSeconds = tracks.reduce((acc, t) => {
    const dur = typeof t.duration === 'number' && t.duration > 0 ? t.duration : 210;
    return acc + dur;
  }, 0);
  const totalMinutes = Math.max(1, Math.floor(totalSeconds / 60));

  const aboutCopy = useMemo(() => {
    const countLabel = tracks.length > 0 ? `${tracks.length} tracks (${totalMinutes}m)` : 'soundtrack collection';
    return `${displayTitle} is an album by ${displayArtist}, released in ${displayYear}. This ${displayGenre.toLowerCase()} release features ${countLabel} streamed with adaptive 320 kbps clarity in AURA.`;
  }, [displayTitle, displayArtist, displayYear, displayGenre, tracks.length, totalMinutes]);

  const handlePlayAll = () => {
    if (tracks.length === 0) return;
    recommendationEventsService.onAlbumOrArtistPlayed(album?.id || selectedAlbumId || 'album', displayTitle, 'album');
    playTrack(tracks[0], tracks, {
      context: {
        type: 'album',
        id: album?.id || selectedAlbumId || 'album',
        name: displayTitle,
        tracks,
      },
    });
  };

  const handleShuffle = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0], shuffled, {
      context: {
        type: 'album',
        id: album?.id || selectedAlbumId || 'album',
        name: `${displayTitle} (Shuffled)`,
        tracks: shuffled,
      },
    });
  };

  const handleToggleAlbumLike = async () => {
    if (tracks.length === 0) return;
    const shouldLikeAll = !areAllLiked;
    for (const track of tracks) {
      const isLiked = likedSongIds.includes(track.id);
      if (shouldLikeAll && !isLiked) {
        await toggleLike(track);
      } else if (!shouldLikeAll && isLiked) {
        await toggleLike(track);
      }
    }
    setQueueFeedback(shouldLikeAll ? 'Saved album tracks to Liked' : 'Removed album tracks from Liked');
    setTimeout(() => setQueueFeedback(null), 2200);
  };

  const handleAddAllToQueue = () => {
    if (tracks.length === 0) return;
    tracks.forEach((t) => addToQueue(t));
    setQueueFeedback(`Added ${tracks.length} tracks to queue`);
    setTimeout(() => setQueueFeedback(null), 2400);
  };

  const handleStartRadio = () => {
    if (tracks.length === 0) return;
    const albumData = album || {
      id: selectedAlbumId || 'album',
      title: displayTitle,
      artist: displayArtist,
      artwork: displayArtwork,
      year: displayYear,
      genre: displayGenre,
      tracks,
    };
    startAlbumRadio(albumData, tracks[0]);
  };

  const handleShareAlbum = async () => {
    try {
      await shareContent({
        title: displayTitle,
        text: `Listen to ${displayTitle} by ${displayArtist} on AURA`,
      });
    } catch {}
  };

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col pb-36 animate-in fade-in duration-300 select-none max-w-4xl mx-auto">
      {/* Full-Bleed Hero Banner with Smooth Obsidian Fade (blended Ref 2 into AURA) */}
      <div className="relative -mx-3.5 sm:mx-0 -mt-2 sm:rounded-3xl overflow-hidden bg-[#0a0b10]">
        <div className="relative w-full aspect-[4/3] sm:aspect-[16/9] max-h-[380px] overflow-hidden">
          <TrackArtwork
            artworkUrl={displayArtwork}
            title={displayTitle}
            artist={displayArtist}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/15 to-[#07070a]" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#07070a] via-[#07070a]/80 to-transparent" />
        </div>

        {/* Floating Top Navigation & Quick Actions */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20">
          <button
            type="button"
            onClick={() => setActiveView(previousView || 'search')}
            className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center justify-center active:scale-90 transition-all"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-1 bg-black/45 backdrop-blur-md border border-white/15 rounded-full p-1">
            <button
              type="button"
              onClick={handleShareAlbum}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white flex items-center justify-center active:scale-90 transition-all"
              title="Share Album"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleAddAllToQueue}
              disabled={tracks.length === 0}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white flex items-center justify-center active:scale-90 transition-all disabled:opacity-40"
              title="Add All to Queue"
            >
              <ListPlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleStartRadio}
              disabled={tracks.length === 0}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white flex items-center justify-center active:scale-90 transition-all disabled:opacity-40"
              title="Start Album Radio"
            >
              <Radio className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Centered Title, Artist Pill, Metadata & Transport Bar */}
      <div className="-mt-10 relative z-10 flex flex-col items-center text-center px-3">
        <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-tight line-clamp-2 max-w-lg">
          {displayTitle}
        </h1>

        <button
          type="button"
          onClick={() => {
            const artistToken =
              album?.artistId ||
              `artist_${encodeURIComponent(displayArtist)}__${encodeURIComponent(displayArtist)}`;
            openArtistView(artistToken);
          }}
          className="inline-flex items-center gap-2 mt-2 px-3 py-1 rounded-full hover:bg-white/[0.06] transition-colors group"
          title={`View ${displayArtist}`}
        >
          <div className="w-5 h-5 rounded-full overflow-hidden border border-white/20 shrink-0 bg-[#14151e]">
            <TrackArtwork
              artworkUrl={displayArtwork}
              title={displayArtist}
              artist={displayArtist}
              className="w-full h-full object-cover"
            />
          </div>
          <span className="text-sm font-bold text-white group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors truncate max-w-[240px]">
            {displayArtist}
          </span>
        </button>

        <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-slate-400 font-medium mt-1.5">
          <span>Album</span>
          <span>•</span>
          <span>{displayYear}</span>
          {tracks.length > 0 && (
            <>
              <span>•</span>
              <span>{tracks.length} Track{tracks.length === 1 ? '' : 's'}</span>
              <span>•</span>
              <span>{totalMinutes}m</span>
            </>
          )}
        </div>

        {/* Centered 3-Button Action Cluster: [Like] [Play Pill] [Shuffle] */}
        <div className="flex items-center justify-center gap-4 mt-5">
          <button
            type="button"
            onClick={handleToggleAlbumLike}
            disabled={tracks.length === 0}
            className={`w-11 h-11 rounded-full border flex items-center justify-center transition-all active:scale-90 disabled:opacity-40 ${
              areAllLiked
                ? 'bg-rose-500/20 border-rose-500/45 text-rose-400'
                : 'bg-white/[0.07] hover:bg-white/[0.12] border-white/10 text-white'
            }`}
            title={areAllLiked ? 'Remove album tracks from Liked' : 'Save album tracks to Liked'}
          >
            <Heart className={`w-5 h-5 ${areAllLiked ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handlePlayAll}
            disabled={tracks.length === 0}
            className="h-11 px-8 rounded-full bg-[var(--aura-accent,#00e5ff)] hover:brightness-110 active:scale-95 text-black font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(var(--aura-accent-rgb,0,229,255),0.3)] transition-all disabled:opacity-40 disabled:pointer-events-none"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Play</span>
          </button>

          <button
            type="button"
            onClick={handleShuffle}
            disabled={tracks.length === 0}
            className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white flex items-center justify-center active:scale-90 transition-all disabled:opacity-40 disabled:pointer-events-none"
            title="Shuffle Album"
          >
            <Shuffle className="w-4 h-4" />
          </button>
        </div>

        {/* Subtle Download & Toast Row */}
        <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
          <button
            type="button"
            onClick={() => downloadBatch(tracks, 'aura')}
            disabled={tracks.length === 0 || isBatchDownloading}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border transition-all active:scale-95 disabled:opacity-40 ${
              areAllDownloaded
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-slate-300'
            }`}
          >
            {isBatchDownloading ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-[var(--aura-accent,#00e5ff)]" />
                <span className="font-mono">{batchProgress ? `${batchProgress.percent}%` : 'Saving...'}</span>
              </>
            ) : areAllDownloaded ? (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                <span>Downloaded</span>
              </>
            ) : (
              <>
                <Download className="w-3 h-3 text-[var(--aura-accent,#00e5ff)]" />
                <span>Download Album</span>
              </>
            )}
          </button>

          {isBatchDownloading && (
            <button
              type="button"
              onClick={() => cancelBatchDownload()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/35 text-rose-300 transition-all active:scale-95"
              title="Cancel batch download"
            >
              <X className="w-3 h-3" />
              <span>Cancel</span>
            </button>
          )}

          {batchError && (
            <span className="text-[11px] text-amber-300 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30">
              {batchError}
            </span>
          )}

          {queueFeedback && (
            <span className="text-[11px] font-mono font-semibold text-[var(--aura-accent,#00e5ff)] px-3 py-1 rounded-full bg-[var(--aura-accent,#00e5ff)]/10 border border-[var(--aura-accent,#00e5ff)]/30">
              {queueFeedback}
            </span>
          )}
        </div>
      </div>

      {/* Compact "About" Summary (Ref 2 style) */}
      <div className="mt-6 px-1 flex flex-col gap-1.5">
        <h2 className="text-sm font-bold text-white tracking-tight">About</h2>
        <p className={`text-xs text-slate-400 leading-relaxed ${showFullAbout ? '' : 'line-clamp-2'}`}>
          {aboutCopy}
        </p>
        <button
          type="button"
          onClick={() => setShowFullAbout((prev) => !prev)}
          className="self-start px-3 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-[11px] font-semibold text-slate-200 transition-colors mt-0.5"
        >
          {showFullAbout ? 'Less' : 'More'}
        </button>
      </div>

      {/* Songs Section */}
      <div className="flex flex-col gap-2.5 mt-5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-base font-bold text-white tracking-tight">Songs</h2>
          {tracks.length > 0 && (
            <span className="text-[11px] font-mono text-slate-400">
              {tracks.length} track{tracks.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {/* Loading State */}
        {isLoading && tracks.length === 0 && (
          <div className="flex flex-col gap-1.5 bg-[#121319]/80 rounded-2xl p-2 border border-white/[0.06]">
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-[var(--aura-accent,#00e5ff)] font-mono animate-pulse">
              <Sparkles className="w-4 h-4 animate-spin" />
              <span>Loading album tracks...</span>
            </div>
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-14 rounded-xl bg-white/[0.03] border border-white/[0.03] animate-pulse flex items-center px-4 gap-3"
              >
                <div className="w-10 h-10 rounded-lg bg-white/10" />
                <div className="flex-1 flex flex-col gap-1.5">
                  <div className="w-36 h-3 bg-white/10 rounded" />
                  <div className="w-20 h-2 bg-white/5 rounded" />
                </div>
                <div className="w-8 h-3 bg-white/10 rounded" />
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {hasError && tracks.length === 0 && (
          <div className="flex flex-col items-center justify-center p-8 rounded-2xl bg-red-500/10 border border-red-500/20 text-center gap-3">
            <AlertCircle className="w-8 h-8 text-red-400" />
            <div>
              <p className="text-sm font-bold text-white">Failed to Load Album Tracks</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm">
                {errorMessage || 'Unable to load tracks for this album right now.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => selectedAlbumId && fetchAlbum(selectedAlbumId)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold active:scale-95 transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Try Again</span>
            </button>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !hasError && tracks.length === 0 && (
          <div className="flex flex-col items-center justify-center p-10 rounded-2xl bg-[#121319]/80 border border-white/[0.06] text-center gap-2">
            <Disc className="w-8 h-8 text-slate-500 opacity-40" />
            <p className="text-sm font-semibold text-slate-300">No tracks available for this album.</p>
          </div>
        )}

        {/* Tracklist Rows */}
        {tracks.length > 0 && (
          <div className="flex flex-col divide-y divide-white/[0.04] bg-[#101118]/75 rounded-2xl border border-white/[0.06] overflow-hidden p-1 shadow-lg">
            {tracks.map((track, idx) => (
              <TrackRow key={track.id} track={track} index={idx} playlistContext={tracks} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
