import React, { useState, useEffect, useCallback } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { apiClient } from '../../services/apiClient';
import { queueManager } from '../../services/queueManager.service';
import { Album, Track } from '../../types/audio';
import { TrackRow } from '../common/TrackRow';
import { SectionHeader } from '../design-system';
import { TrackArtwork } from '../common/TrackArtwork';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { recommendationEventsService } from '../../services/recommendationEvents.service';
import {
  Play,
  Shuffle,
  Disc,
  Clock,
  ArrowLeft,
  Calendar,
  Music,
  Download,
  CheckCircle2,
  Loader2,
  AlertCircle,
  RefreshCw,
  ListPlus,
  Sparkles,
  Radio,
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

  const downloadBatch = useDownloadStore((state) => state.downloadBatch);
  const isBatchDownloading = useDownloadStore((state) => state.isBatchDownloading);
  const batchProgress = useDownloadStore((state) => state.batchProgress);
  const isDownloadedToAura = useDownloadStore((state) => state.isDownloadedToAura);

  const [album, setAlbum] = useState<Album | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [queueFeedback, setQueueFeedback] = useState<string | null>(null);

  const fetchAlbum = useCallback(async (albumId: string) => {
    setIsLoading(true);
    setHasError(false);
    setErrorMessage(null);

    try {
      // 1. Instantaneous optimistic loading from local library cache (offline resilient)
      const allLibraryTracks = useLibraryStore.getState().allTracks;
      const matchingLocalTracks = allLibraryTracks.filter(
        (t: Track) =>
          (t.albumId && t.albumId === albumId) ||
          (selectedAlbumMetadata?.title && t.album && t.album.toLowerCase() === selectedAlbumMetadata.title.toLowerCase())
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

        // If user is completely offline, early return since online fetching cannot succeed
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setIsLoading(false);
          return;
        }
      }

      // 2. Fetch full official album from online API
      let res = await apiClient.getOnlineAlbum(albumId);

      // 3. Fallback: If direct ID returned 0 or fewer tracks than expected, resolve by album metadata title
      const metaTitle = selectedAlbumMetadata?.title;
      if ((!res || !res.tracks || res.tracks.length < 5) && (metaTitle || albumId)) {
        try {
          const candidateQuery = metaTitle || albumId.replace(/^(saavn_album_|itunes_album_|album_)/, '').replace(/_/g, ' ');
          const resolvedByTitle = await apiClient.getOnlineAlbum(candidateQuery);
          if (resolvedByTitle && resolvedByTitle.tracks && resolvedByTitle.tracks.length > (res?.tracks?.length || 0)) {
            res = { ...resolvedByTitle, id: albumId };
          }
        } catch (titleFallbackErr) {
          console.warn('[AlbumView] Title fallback lookup failed:', titleFallbackErr);
        }

        // 3b. Try with core title without score/soundtrack noise words (e.g. "They Call Him OG" for "They Call Him OG (Original Background Score)")
        if (!res || !res.tracks || res.tracks.length < 5) {
          try {
            const rawTitle = metaTitle || albumId.replace(/^(saavn_album_|itunes_album_|album_)/, '').replace(/_/g, ' ');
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

      // 4. Secondary fallback: Search query if still missing tracks
      const fallbackQuery =
        metaTitle ||
        (albumId.includes('_') ? albumId.replace(/^(saavn_album_|itunes_album_|album_)/, '').replace(/_/g, ' ').trim() : '');
      const searchArtist = selectedAlbumMetadata?.artist || '';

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
            const resolvedTracks = albumTracks.length > (res?.tracks?.length || 0) ? albumTracks : (res?.tracks || searchRes.tracks);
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
        // Merge offline/downloaded properties from local library if available
        if (matchingLocalTracks.length > 0) {
          const localMap = new Map(matchingLocalTracks.map((lt: Track) => [lt.id, lt]));
          const merged = res.tracks.map((rt: Track) => {
            const local = localMap.get(rt.id);
            return local ? { ...rt, isLocal: local.isLocal, audioUrl: local.audioUrl || rt.audioUrl } : rt;
          });
          res.tracks = merged;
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
  }, [selectedAlbumMetadata]);

  useEffect(() => {
    if (!selectedAlbumId) return;

    // Reset state immediately on album change to prevent stale tracks from lingering
    setAlbum(null);
    fetchAlbum(selectedAlbumId);
  }, [selectedAlbumId, fetchAlbum]);

  // Merge known metadata with loaded album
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

  const displayArtwork =
    album?.artwork ||
    selectedAlbumMetadata?.artwork ||
    '';

  const displayYear = album?.year || selectedAlbumMetadata?.year || 2024;
  const displayGenre = album?.genre || selectedAlbumMetadata?.genre || 'Soundtrack';

  const tracks = album?.tracks || [];
  const areAllDownloaded = tracks.length > 0 && tracks.every((t) => isDownloadedToAura(t.id));

  // Compute accurate total duration from valid track durations
  const totalSeconds = tracks.reduce((acc, t) => {
    const dur = typeof t.duration === 'number' && t.duration > 0 ? t.duration : 210;
    return acc + dur;
  }, 0);
  const totalMinutes = Math.floor(totalSeconds / 60);

  const handlePlayAll = () => {
    if (tracks.length > 0) {
      recommendationEventsService.onAlbumOrArtistPlayed(album?.id || selectedAlbumId || 'album', displayTitle, 'album');
      playTrack(tracks[0], tracks, {
        context: {
          type: 'album',
          id: album?.id || selectedAlbumId || 'album',
          name: displayTitle,
          tracks,
        },
      });
    }
  };

  const handleShuffle = () => {
    if (tracks.length > 0) {
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled, {
        context: {
          type: 'album',
          id: album?.id || selectedAlbumId || 'album',
          name: `${displayTitle} (Shuffled)`,
          tracks: shuffled,
        },
      });
    }
  };

  const handleAddAllToQueue = () => {
    if (tracks.length === 0) return;
    tracks.forEach((t) => addToQueue(t));
    setQueueFeedback(`Added ${tracks.length} tracks to queue`);
    setTimeout(() => setQueueFeedback(null), 2500);
  };

  const handleStartRadio = () => {
    if (tracks.length > 0) {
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
    }
  };

    return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pb-36 animate-in fade-in duration-300 select-none max-w-4xl mx-auto">
      {/* Top Navigation Row */}
      <div className="flex items-center justify-between pt-2">
        <button
          onClick={() => setActiveView(previousView || 'search')}
          className="flex items-center gap-2 text-xs font-semibold text-aura-muted hover:text-white transition-colors py-1 px-2 -ml-2 rounded-lg hover:bg-white/5 active:scale-95"
        >
          <ArrowLeft className="w-4 h-4 text-aura-cyan" />
          <span>Back</span>
        </button>

        {queueFeedback && (
          <span className="text-xs font-mono font-semibold text-aura-cyan px-3 py-1 rounded-full bg-aura-cyan/15 border border-aura-cyan/30 animate-in fade-in duration-200">
            {queueFeedback}
          </span>
        )}
      </div>

      {/* Apple Music Centered Album Header */}
      <div className="flex flex-col items-center text-center gap-4 pt-2">
        {/* Prominent Square Album Artwork with Apple Music Drop Shadow */}
        <div className="relative w-52 h-52 sm:w-64 sm:h-64 rounded-2xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.6)] ring-1 ring-white/15 bg-aura-surface shrink-0 transition-transform duration-300 hover:scale-[1.02]">
          <TrackArtwork
            artworkUrl={displayArtwork}
            title={displayTitle}
            artist={displayArtist}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Album Information */}
        <div className="flex flex-col items-center gap-1.5 max-w-lg px-4">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight line-clamp-2">
            {displayTitle}
          </h1>

          {/* Clickable Artist Name */}
          <button
            onClick={() => {
              const artistToken =
                album?.artistId ||
                `artist_${encodeURIComponent(displayArtist)}__${encodeURIComponent(displayArtist)}`;
              openArtistView(artistToken);
            }}
            className="text-base sm:text-lg font-bold text-aura-cyan hover:underline transition-all"
            title={`View ${displayArtist}`}
          >
            {displayArtist}
          </button>

          {/* Subtitle / Genre & Year */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-slate-400 font-medium uppercase tracking-wider mt-0.5">
            <span>{displayGenre}</span>
            <span>•</span>
            <span>{displayYear}</span>
            {tracks.length > 0 && (
              <>
                <span>•</span>
                <span>{tracks.length} Songs, {totalMinutes} Min</span>
              </>
            )}
          </div>

          {/* Apple Music Style Audio Badges (Lossless / Hi-Res / Digital Master) */}
          <div className="flex items-center gap-2 mt-1">
            <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase bg-white/10 text-slate-300 border border-white/15">
              Lossless
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase bg-white/10 text-slate-300 border border-white/15">
              Apple Digital Master
            </span>
          </div>
        </div>

        {/* Apple Music Dual Action Buttons: [ Play ] and [ Shuffle ] */}
        <div className="w-full max-w-md flex items-center gap-3 px-2 mt-2">
          <button
            onClick={handlePlayAll}
            disabled={tracks.length === 0}
            className="flex-1 h-12 rounded-xl bg-white/15 hover:bg-white/25 active:bg-white/20 active:scale-[0.98] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-40 disabled:pointer-events-none"
          >
            <Play className="w-4 h-4 fill-current text-aura-cyan" />
            <span>Play</span>
          </button>

          <button
            onClick={handleShuffle}
            disabled={tracks.length === 0}
            className="flex-1 h-12 rounded-xl bg-white/15 hover:bg-white/25 active:bg-white/20 active:scale-[0.98] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-40 disabled:pointer-events-none"
          >
            <Shuffle className="w-4 h-4 text-aura-cyan" />
            <span>Shuffle</span>
          </button>
        </div>

        {/* Secondary Utility Controls: Queue, Radio, Batch Download */}
        <div className="flex items-center justify-center gap-2 mt-1 text-xs text-aura-muted">
          <button
            onClick={handleAddAllToQueue}
            disabled={tracks.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 active:scale-95 transition-all disabled:opacity-40"
            title="Add All to Queue"
          >
            <ListPlus className="w-3.5 h-3.5 text-aura-cyan" />
            <span>Queue</span>
          </button>

          <button
            onClick={handleStartRadio}
            disabled={tracks.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 active:scale-95 transition-all disabled:opacity-40"
            title="Start Album Radio"
          >
            <Radio className="w-3.5 h-3.5 text-aura-cyan" />
            <span>Radio</span>
          </button>

          <button
            onClick={() => downloadBatch(tracks, 'aura')}
            disabled={tracks.length === 0 || isBatchDownloading}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border active:scale-95 transition-all ${
              areAllDownloaded
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
            }`}
            title="Download Album"
          >
            {isBatchDownloading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-aura-cyan" />
                <span className="font-mono">{batchProgress ? `${batchProgress.percent}%` : 'Saving...'}</span>
              </>
            ) : areAllDownloaded ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Downloaded</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 text-aura-cyan" />
                <span>Download</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Track Listing Section */}
      <div className="flex flex-col gap-2 mt-2">
        {/* Loading State with Shimmer Skeletons */}
        {isLoading && tracks.length === 0 && (
          <div className="flex flex-col gap-1.5 bg-[#121319]/80 rounded-2xl p-2 border border-white/[0.06]">
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-[var(--aura-accent,#00e5ff)] font-mono animate-pulse">
              <Sparkles className="w-4 h-4 animate-spin" />
              <span>Retrieving studio album master tracklist...</span>
            </div>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-14 rounded-xl bg-white/[0.03] border border-white/[0.03] animate-pulse flex items-center px-4 gap-3"
              >
                <div className="w-5 h-4 bg-white/10 rounded" />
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

        {/* Error State with Retry Button */}
        {hasError && tracks.length === 0 && (
          <div className="flex flex-col items-center justify-center p-8 rounded-2xl bg-red-500/10 border border-red-500/20 text-center gap-3">
            <AlertCircle className="w-8 h-8 text-red-400" />
            <div>
              <p className="text-sm font-bold text-white">Failed to Load Album Tracks</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm">
                {errorMessage || 'The provider stream was unable to return tracks for this album.'}
              </p>
            </div>
            <button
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
          <div className="flex flex-col items-center justify-center p-12 rounded-2xl bg-[#121319]/80 border border-white/[0.06] text-center gap-2">
            <Disc className="w-8 h-8 text-slate-500 opacity-40" />
            <p className="text-sm font-semibold text-slate-300">No tracks available for this album.</p>
            <p className="text-xs text-slate-500">Please try searching for another soundtrack.</p>
          </div>
        )}

        {/* Resolved Tracklist Table */}
        {tracks.length > 0 && (
          <div className="flex flex-col divide-y divide-white/[0.04] bg-[#121319]/60 backdrop-blur-xl rounded-2xl border border-white/[0.06] overflow-hidden p-1 shadow-lg">
            {tracks.map((track, idx) => (
              <TrackRow key={track.id} track={track} index={idx} playlistContext={tracks} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
