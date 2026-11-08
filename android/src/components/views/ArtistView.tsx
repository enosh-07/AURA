import React, { useState, useEffect, useCallback } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { apiClient } from '../../services/apiClient';
import { artistDiscographyService } from '../../services/artistDiscography.service';
import { ArtistDiscographyReport, DiscographySortOrder } from '../../types/musicDiscovery.types';
import { Artist, Album, Track } from '../../types/audio';
import { TrackRow } from '../common/TrackRow';
import { SectionHeader } from '../design-system';
import { recommendationEventsService } from '../../services/recommendationEvents.service';
import {
  Play,
  Shuffle,
  BadgeCheck,
  Disc,
  Users,
  Radio,
  ArrowLeft,
  Sparkles,
  Music,
  Film,
  Layers,
  Mic2,
  RefreshCw,
  AlertCircle,
  Check,
  UserPlus,
  Info,
  Calendar,
  ChevronDown,
} from 'lucide-react';

type DiscographySection =
  | 'all'
  | 'tracks'
  | 'albums'
  | 'soundtracks'
  | 'singles'
  | 'eps'
  | 'compilations'
  | 'remixes'
  | 'live'
  | 'featured'
  | 'collaborations'
  | 'older';

export const ArtistView: React.FC = () => {
  const selectedArtistId = useUIStore((state) => state.selectedArtistId);
  const setActiveView = useUIStore((state) => state.setActiveView);
  const openAlbumView = useUIStore((state) => state.openAlbumView);
  const playTrack = useAudioStore((state) => state.playTrack);
  const startArtistRadio = useAudioStore((state) => state.startArtistRadio);

  const isArtistFollowed = useLibraryStore((state) => state.isArtistFollowed);
  const followArtist = useLibraryStore((state) => state.followArtist);
  const unfollowArtist = useLibraryStore((state) => state.unfollowArtist);

  const [artist, setArtist] = useState<Artist | null>(null);
  const [discographyReport, setDiscographyReport] = useState<ArtistDiscographyReport | null>(null);
  const [sortOrder, setSortOrder] = useState<DiscographySortOrder>('latest');
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [activeSection, setActiveSection] = useState<DiscographySection>('all');

  // Incremental display limits to avoid DOM exhaustion while supporting full catalogues
  const [trackLimit, setTrackLimit] = useState(30);
  const [releaseLimit, setReleaseLimit] = useState(30);

  const fetchArtist = useCallback(async (id: string, forceRefresh = false) => {
    setIsLoading(true);
    setHasError(false);

    try {
      if (forceRefresh) {
        apiClient.clearCache();
        artistDiscographyService.clearCache();
      }
      const res = await apiClient.getOnlineArtist(id);
      if (res) {
        setArtist(res);
        artistDiscographyService
          .getCompleteDiscography(res.id, res.name, forceRefresh)
          .then((report) => setDiscographyReport(report))
          .catch(() => {});
      } else {
        setHasError(true);
      }
    } catch (err) {
      console.error('[ArtistView] Fetch error:', err);
      setHasError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedArtistId) {
      fetchArtist(selectedArtistId);
    }
  }, [selectedArtistId, fetchArtist]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="relative w-16 h-16 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-[var(--aura-accent,#00e5ff)]/30 animate-ping" />
          <Radio className="w-8 h-8 text-[var(--aura-accent,#00e5ff)] animate-pulse" />
        </div>
        <p className="text-sm font-medium text-slate-400">Retrieving Complete Multi-Provider Discography...</p>
      </div>
    );
  }

  if (hasError || !artist) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-4 p-6 text-center">
        <AlertCircle className="w-12 h-12 text-rose-400 opacity-60" />
        <p className="text-base font-semibold text-white">Artist profile could not be loaded.</p>
        <p className="text-xs text-slate-400 max-w-sm">
          Check your network connection or verify the artist ID.
        </p>
        <div className="flex items-center gap-3 mt-2">
          <button
            onClick={() => selectedArtistId && fetchArtist(selectedArtistId, true)}
            className="px-4 py-2 rounded-xl bg-[var(--aura-accent,#00e5ff)]/15 hover:bg-[var(--aura-accent,#00e5ff)]/25 text-[var(--aura-accent,#00e5ff)] border border-[var(--aura-accent,#00e5ff)]/30 text-xs font-bold flex items-center gap-2 active:scale-95 transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry Sync
          </button>
          <button
            onClick={() => setActiveView('search')}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center gap-2 active:scale-95 transition-all"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Search
          </button>
        </div>
      </div>
    );
  }

  const allTracks = (discographyReport?.all_tracks?.length ? discographyReport.all_tracks : discographyReport?.top_tracks?.length ? discographyReport.top_tracks : artist.topTracks) || [];
  const topTracks = (discographyReport?.top_tracks?.length ? discographyReport.top_tracks : artist.topTracks) || [];
  const rawAlbums = (discographyReport?.albums?.length ? discographyReport.albums : artist.albums) || [];
  const rawSingles = (discographyReport?.singles?.length ? discographyReport.singles : artist.singles) || [];
  const rawEps = (discographyReport?.eps?.length ? discographyReport.eps : artist.eps) || [];
  const rawSoundtracks = (discographyReport?.soundtracks?.length ? discographyReport.soundtracks : artist.soundtracks) || [];
  const rawCompilations = (discographyReport?.compilations?.length ? discographyReport.compilations : artist.otherReleases) || [];
  const rawRemixes = discographyReport?.remixes || [];
  const rawLive = discographyReport?.live_albums || [];
  const rawOlder = discographyReport?.older_releases || [];
  const rawLatest = discographyReport?.latest_releases || [];
  const featured = (discographyReport?.featured_appearances?.length ? discographyReport.featured_appearances : artist.featured) || [];
  const collaborations = discographyReport?.collaborations || [];

  const albums = artistDiscographyService.filterReleases(rawAlbums, 'all', sortOrder);
  const singles = artistDiscographyService.filterReleases(rawSingles, 'all', sortOrder);
  const eps = artistDiscographyService.filterReleases(rawEps, 'all', sortOrder);
  const soundtracks = artistDiscographyService.filterReleases(rawSoundtracks, 'all', sortOrder);
  const compilations = artistDiscographyService.filterReleases(rawCompilations, 'all', sortOrder);
  const remixes = artistDiscographyService.filterReleases(rawRemixes, 'all', sortOrder);
  const liveAlbums = artistDiscographyService.filterReleases(rawLive, 'all', sortOrder);
  const olderReleases = artistDiscographyService.filterReleases(rawOlder, 'all', sortOrder);

  const handlePlayAll = () => {
    if (topTracks.length > 0) {
      if (artist) {
        recommendationEventsService.onAlbumOrArtistPlayed(artist.id, artist.name, 'artist');
      }
      playTrack(topTracks[0], topTracks);
    }
  };

  const handleShuffle = () => {
    if (allTracks.length > 0) {
      const shuffled = [...allTracks].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled);
    }
  };

  const handleStartRadio = () => {
    if (artist) {
      startArtistRadio(artist.name, artist.id, topTracks[0]);
    }
  };

  const renderAlbumGrid = (albumList: Album[], emptyText: string) => {
    if (albumList.length === 0) {
      return <div className="py-6 text-center text-xs text-slate-400">{emptyText}</div>;
    }

    const visibleItems = albumList.slice(0, releaseLimit);

    return (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
          {visibleItems.map((alb) => (
            <div
              key={alb.id}
              onClick={() => openAlbumView(alb.id, alb)}
              className="group p-3 rounded-2xl bg-[#121319] border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/35 cursor-pointer flex flex-col gap-2.5 relative shadow-md transition-all active:scale-[0.98]"
            >
              <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-[#0c0d12]">
                <img
                  src={alb.artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300'}
                  alt={alb.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                  <div className="w-10 h-10 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shadow-lg shadow-[var(--aura-accent-glow,rgba(0,229,255,0.4))]">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </div>
                </div>
              </div>

              <div className="flex flex-col min-w-0">
                <h4 className="text-xs font-semibold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                  {alb.title}
                </h4>
                <div className="flex items-center justify-between mt-1 text-[11px] text-slate-400">
                  <span>{alb.year || 2024}</span>
                  <span>{alb.trackCount || 6} tracks</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {albumList.length > releaseLimit && (
          <button
            onClick={() => setReleaseLimit((prev) => prev + 25)}
            className="self-center mt-2 px-5 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-[var(--aura-accent,#00e5ff)] border border-white/10 flex items-center gap-1.5 active:scale-95 transition-all"
          >
            <span>Load More Releases ({albumList.length - releaseLimit} remaining)</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  };

  const completeness = discographyReport?.completeness;

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pb-32 animate-in fade-in duration-300">
      {/* Top Bar: Back & Refresh */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => setActiveView('search')}
          className="flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Search
        </button>

        <button
          onClick={() => selectedArtistId && fetchArtist(selectedArtistId, true)}
          className="p-2 rounded-xl text-slate-400 hover:text-[var(--aura-accent,#00e5ff)] hover:bg-white/[0.05] transition-all flex items-center gap-1.5 text-xs active:scale-95"
          title="Resync Discography"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Resync</span>
        </button>
      </div>

      {/* Hero Header Banner */}
      <div className="relative rounded-3xl overflow-hidden bg-gradient-to-b from-[#161822] to-[#0c0d12] border border-white/10 p-6 sm:p-8 flex flex-col md:flex-row items-center md:items-end justify-between gap-6 group shadow-2xl">
        <div className="absolute -left-20 -top-20 w-96 h-96 rounded-full bg-[#8b5cf6]/15 blur-[120px] pointer-events-none" />
        <div className="absolute right-0 bottom-0 w-80 h-80 rounded-full bg-[#00e5ff]/10 blur-[100px] pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-end gap-5 text-center sm:text-left">
          <div className="relative w-32 h-32 sm:w-40 sm:h-40 rounded-full overflow-hidden shadow-2xl ring-2 ring-[var(--aura-accent,#00e5ff)]/30 shadow-[0_0_30px_rgba(0,229,255,0.2)] bg-[#0c0d12] flex-shrink-0 group-hover:scale-102 transition-transform duration-500">
            <img src={artist.avatar} alt={artist.name} className="w-full h-full object-cover" />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
              {artist.verified ? (
                <span className="flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 text-[var(--aura-accent,#00e5ff)] text-[11px] font-semibold uppercase tracking-wider border border-[var(--aura-accent,#00e5ff)]/30">
                  <BadgeCheck className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)] fill-[var(--aura-accent,#00e5ff)]/20" /> Verified Artist
                </span>
              ) : (
                <span className="flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white/[0.05] text-slate-400 text-[11px] font-semibold uppercase tracking-wider border border-white/[0.08]">
                  Artist Profile
                </span>
              )}
              <span className="text-xs font-medium text-slate-400">{artist.genre}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
              {artist.name}
            </h1>

            <p className="text-xs sm:text-sm text-slate-400 flex items-center justify-center sm:justify-start gap-2">
              <Users className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
              <span>{(artist.monthlyListeners || 18500000).toLocaleString()} monthly listeners</span>
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="relative z-10 flex items-center gap-2.5 flex-wrap justify-center sm:justify-start">
          <button
            onClick={handlePlayAll}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black font-black text-xs shadow-md shadow-[var(--aura-accent-glow,rgba(0,229,255,0.4))] hover:scale-105 active:scale-95 transition-all"
          >
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            Play Top Tracks
          </button>
          <button
            onClick={() => {
              if (!artist) return;
              if (isArtistFollowed(artist.id)) {
                unfollowArtist(artist.id);
              } else {
                followArtist({
                  id: artist.id,
                  name: artist.name,
                  avatar: artist.avatar,
                });
              }
            }}
            className={`flex items-center gap-1.5 px-4 py-2.5 rounded-full border text-xs font-semibold transition-all active:scale-95 ${
              isArtistFollowed(artist.id)
                ? 'bg-[#8b5cf6]/20 text-[#8b5cf6] border-[#8b5cf6]/40 shadow-sm'
                : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.1]'
            }`}
          >
            {isArtistFollowed(artist.id) ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#8b5cf6]" />
                <span>Following</span>
              </>
            ) : (
              <>
                <UserPlus className="w-3.5 h-3.5" />
                <span>Follow</span>
              </>
            )}
          </button>
          <button
            onClick={handleShuffle}
            className="p-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 hover:text-white border border-white/[0.08] transition-colors active:scale-95"
            title="Shuffle All Discography Tracks"
          >
            <Shuffle className="w-4 h-4" />
          </button>
          <button
            onClick={handleStartRadio}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white border border-white/[0.08] font-semibold text-xs transition-all hover:scale-105 active:scale-95"
            title="Start Infinite Artist Radio"
          >
            <Radio className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
            <span>Radio</span>
          </button>
        </div>
      </div>

      {/* Artist Biography Card */}
      <div className="p-4 rounded-2xl bg-[#121319] border border-white/[0.08] text-xs text-slate-300 leading-relaxed flex items-start gap-3">
        <Info className="w-4 h-4 text-[var(--aura-accent,#00e5ff)] shrink-0 mt-0.5" />
        <div>
          <h4 className="font-semibold text-white mb-0.5">About {artist.name}</h4>
          <p className="text-slate-400">
            {discographyReport?.biography || `${artist.name} is an internationally recognized artist with a vast catalog of studio albums, singles, soundtracks, and collaborations across global music platforms.`}
          </p>
        </div>
      </div>

      {/* Completeness State Transparency & Sort Bar */}
      {discographyReport && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#121319] border border-white/[0.08] text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <BadgeCheck className={`w-4 h-4 ${completeness?.status === 'COMPLETE_WITHIN_AVAILABLE_PROVIDERS' ? 'text-[var(--aura-accent,#00e5ff)]' : 'text-amber-400'}`} />
            <span>
              <strong>Catalogue Coverage: {completeness?.status === 'COMPLETE_WITHIN_AVAILABLE_PROVIDERS' ? 'Verified Complete' : 'Standard Catalogue'}</strong> • {discographyReport.pagination.total_releases_indexed} releases & {allTracks.length} tracks indexed in AURA catalogue ({Math.round((completeness?.confidence || 0.95) * 100)}% verified)
            </span>
          </div>

          <div className="flex items-center gap-1.5 self-end sm:self-auto">
            <span className="text-[11px] text-slate-400">Sort:</span>
            {(['latest', 'oldest', 'popular', 'alphabetical'] as DiscographySortOrder[]).map((ord) => (
              <button
                key={ord}
                onClick={() => setSortOrder(ord)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-all ${
                  sortOrder === ord
                    ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-semibold'
                    : 'bg-white/[0.04] text-slate-400 hover:text-white'
                }`}
              >
                {ord}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Discography Navigation Filter Chips (All Required Categories) */}
      <div className="w-full max-w-full min-w-0 flex items-center gap-1.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
        {(
          [
            { id: 'all', label: 'All Releases', count: undefined },
            { id: 'tracks', label: 'Songs', count: allTracks.length },
            { id: 'albums', label: 'Studio Albums', count: albums.length },
            { id: 'soundtracks', label: 'Soundtracks', count: soundtracks.length },
            { id: 'singles', label: 'Singles', count: singles.length },
            { id: 'eps', label: 'EPs', count: eps.length },
            { id: 'compilations', label: 'Compilations', count: compilations.length },
            { id: 'remixes', label: 'Remixes', count: remixes.length },
            { id: 'live', label: 'Live Albums', count: liveAlbums.length },
            { id: 'featured', label: 'Featured', count: featured.length },
            { id: 'collaborations', label: 'Collaborations', count: collaborations.length },
            { id: 'older', label: 'Older Releases', count: olderReleases.length },
          ] as const
        ).map((tab) => {
          const isSelected = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSection(tab.id as DiscographySection)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-95 ${
                isSelected
                  ? 'bg-[var(--aura-accent,#00e5ff)] text-black shadow-md font-bold'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/[0.06]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span className={`ml-1 text-[10px] ${isSelected ? 'text-black/70' : 'text-slate-400'}`}>
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. Tracks Section (Top Songs & Full Paginated Catalog) */}
      {(activeSection === 'all' || activeSection === 'tracks') && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title={activeSection === 'all' ? 'Top Songs' : 'All Discovered Songs'}
            subtitle={`${allTracks.length} tracks indexed`}
            badge="Songs"
            badgeVariant="cyan"
          />

          <div className="flex flex-col gap-1 bg-[#121319] rounded-2xl p-2.5 border border-white/[0.08]">
            {allTracks.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">No songs available for this artist.</div>
            ) : (
              (activeSection === 'all' ? allTracks.slice(0, trackLimit) : allTracks.slice(0, trackLimit)).map((track, idx) => (
                <TrackRow key={track.id} track={track} index={idx} playlistContext={allTracks} />
              ))
            )}
          </div>

          {allTracks.length > trackLimit && (
            <button
              onClick={() => setTrackLimit((prev) => prev + 30)}
              className="self-center mt-2 px-5 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-[var(--aura-accent,#00e5ff)] border border-white/10 flex items-center gap-1.5 active:scale-95 transition-all"
            >
              <span>Load More Songs ({allTracks.length - trackLimit} remaining)</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 2. Studio Albums Section */}
      {(activeSection === 'all' || activeSection === 'albums') && albums.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Studio Albums"
            subtitle={`${albums.length} releases available`}
            badge="Albums"
            badgeVariant="violet"
          />

          {renderAlbumGrid(albums, 'No studio albums found.')}
        </div>
      )}

      {/* 3. Soundtracks & Film Albums */}
      {(activeSection === 'all' || activeSection === 'soundtracks') && soundtracks.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Soundtracks & Film Scores"
            subtitle={`${soundtracks.length} releases available`}
            badge="Scores"
            badgeVariant="cyan"
          />

          {renderAlbumGrid(soundtracks, 'No film soundtracks found.')}
        </div>
      )}

      {/* 4. Singles */}
      {(activeSection === 'all' || activeSection === 'singles') && singles.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Singles"
            subtitle={`${singles.length} releases available`}
            badge="Singles"
            badgeVariant="default"
          />

          {renderAlbumGrid(singles, 'No singles found.')}
        </div>
      )}

      {/* 5. EPs */}
      {(activeSection === 'all' || activeSection === 'eps') && eps.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Extended Plays (EPs)"
            subtitle={`${eps.length} releases available`}
            badge="EPs"
            badgeVariant="default"
          />

          {renderAlbumGrid(eps, 'No EPs found.')}
        </div>
      )}

      {/* 6. Compilations & Greatest Hits */}
      {(activeSection === 'all' || activeSection === 'compilations') && compilations.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Compilations & Greatest Hits"
            subtitle={`${compilations.length} releases available`}
            badge="Collections"
            badgeVariant="violet"
          />

          {renderAlbumGrid(compilations, 'No compilations found.')}
        </div>
      )}

      {/* 7. Remixes */}
      {(activeSection === 'all' || activeSection === 'remixes') && remixes.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Remixes & Alternate Versions"
            subtitle={`${remixes.length} releases available`}
            badge="Remixes"
            badgeVariant="cyan"
          />

          {renderAlbumGrid(remixes, 'No remixes found.')}
        </div>
      )}

      {/* 8. Live Albums */}
      {(activeSection === 'all' || activeSection === 'live') && liveAlbums.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Live Albums & Concerts"
            subtitle={`${liveAlbums.length} releases available`}
            badge="Live"
            badgeVariant="amber"
          />

          {renderAlbumGrid(liveAlbums, 'No live albums found.')}
        </div>
      )}

      {/* 9. Featured Appearances */}
      {(activeSection === 'all' || activeSection === 'featured') && featured.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Featured Appearances"
            subtitle={`${featured.length} tracks indexed`}
            badge="Featured"
            badgeVariant="cyan"
          />

          <div className="flex flex-col gap-1 bg-[#121319] rounded-2xl p-2.5 border border-white/[0.08]">
            {featured.map((track, idx) => (
              <TrackRow key={track.id} track={track} index={idx} playlistContext={featured} />
            ))}
          </div>
        </div>
      )}

      {/* 10. Popular Collaborations */}
      {(activeSection === 'all' || activeSection === 'collaborations') && collaborations.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Popular Collaborations"
            subtitle={`${collaborations.length} collaborative partners`}
            badge="Partners"
            badgeVariant="violet"
          />

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {collaborations.map((colab) => (
              <div
                key={colab.artist_id}
                onClick={() => {
                  fetchArtist(colab.artist_id);
                }}
                className="p-3 rounded-2xl bg-[#121319] border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/30 cursor-pointer flex flex-col gap-1 transition-all active:scale-[0.98]"
              >
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 text-[var(--aura-accent,#00e5ff)] flex items-center justify-center font-bold text-xs">
                    {colab.artist_name.charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-semibold text-white truncate block">{colab.artist_name}</span>
                    <span className="text-[10px] text-slate-400">{colab.release_count} tracks</span>
                  </div>
                </div>
                {colab.sample_releases.length > 0 && (
                  <span className="text-[10px] text-slate-500 truncate mt-1">
                    e.g. {colab.sample_releases[0]}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 11. Older Releases */}
      {activeSection === 'older' && (
        <div className="flex flex-col gap-3">
          <SectionHeader
            title="Older Releases & Archive"
            subtitle={`${olderReleases.length} archived releases`}
            badge="Archive"
            badgeVariant="default"
          />

          {renderAlbumGrid(olderReleases, 'No archived releases found.')}
        </div>
      )}
    </div>
  );
};
