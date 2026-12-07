import React, { useState, useEffect, useCallback } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { apiClient } from '../../services/apiClient';
import { Artist, Track, Album } from '../../types/audio';
import { TrackRow } from '../common/TrackRow';
import { SectionHeader } from '../design-system';
import {
  Play,
  Shuffle,
  BadgeCheck,
  Radio,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  Check,
  UserPlus,
  Disc,
  Music,
} from 'lucide-react';

export const ArtistView: React.FC = () => {
  const selectedArtistId = useUIStore((state) => state.selectedArtistId);
  const previousView = useUIStore((state) => state.previousView);
  const setActiveView = useUIStore((state) => state.setActiveView);
  const openAlbumView = useUIStore((state) => state.openAlbumView);

  const playTrack = useAudioStore((state) => state.playTrack);
  const startArtistRadio = useAudioStore((state) => state.startArtistRadio);

  const isArtistFollowed = useLibraryStore((state) => state.isArtistFollowed);
  const followArtist = useLibraryStore((state) => state.followArtist);
  const unfollowArtist = useLibraryStore((state) => state.unfollowArtist);

  const [artist, setArtist] = useState<Artist | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [showAllTopTracks, setShowAllTopTracks] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const fetchArtist = useCallback(async (id: string, forceRefresh = false) => {
    setIsLoading(true);
    setHasError(false);
    setAvatarFailed(false);

    try {
      if (forceRefresh) {
        apiClient.clearCache();
      }
      const res = await apiClient.getOnlineArtist(id);
      if (res) {
        setArtist(res);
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
        <div className="relative w-14 h-14 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-[var(--aura-accent,#00e5ff)]/30 animate-ping" />
          <div className="absolute inset-2 rounded-full border border-[var(--aura-accent,#00e5ff)]/60 animate-pulse" />
          <Radio className="w-6 h-6 text-[var(--aura-accent,#00e5ff)]" />
        </div>
        <p className="text-sm font-medium text-slate-300">Loading Artist Profile...</p>
      </div>
    );
  }

  if (hasError || !artist) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-4 p-6 text-center">
        <AlertCircle className="w-12 h-12 text-rose-400 opacity-70" />
        <h3 className="text-base font-bold text-white">Artist Profile Unavailable</h3>
        <p className="text-xs text-slate-400 max-w-sm">
          Could not load the catalog for this artist. Please verify your connection or try again.
        </p>
        <div className="flex items-center gap-3 mt-3">
          <button
            onClick={() => selectedArtistId && fetchArtist(selectedArtistId, true)}
            className="px-4 py-2.5 rounded-xl bg-[var(--aura-accent,#00e5ff)]/15 hover:bg-[var(--aura-accent,#00e5ff)]/25 text-[var(--aura-accent,#00e5ff)] border border-[var(--aura-accent,#00e5ff)]/30 text-xs font-bold flex items-center gap-2 active:scale-95 transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
          <button
            onClick={() => setActiveView('search')}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center gap-2 active:scale-95 transition-all"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Search
          </button>
        </div>
      </div>
    );
  }

  const topTracks = artist.topTracks || [];

  // Combine official full albums, film soundtracks, and other releases into one unified, clean collection
  const allAlbumsList = [
    ...(artist.albums || []),
    ...(artist.soundtracks || []),
    ...(artist.otherReleases || []),
  ];
  const seenAlbTitles = new Set<string>();
  const albums: Album[] = [];
  for (const alb of allAlbumsList) {
    if (!alb || !alb.title) continue;
    const cleanTitle = alb.title
      .toLowerCase()
      .replace(/\(from "[^"]*"\)/gi, '')
      .replace(/\(original motion picture soundtrack\)/gi, '')
      .replace(/[^a-z0-9]/g, '')
      .trim();
    if (!cleanTitle || seenAlbTitles.has(cleanTitle)) continue;
    seenAlbTitles.add(cleanTitle);
    albums.push(alb);
  }

  // Combine singles and EPs, deduplicating against albums
  const allSinglesList = [
    ...(artist.singles || []),
    ...(artist.eps || []),
  ];
  const seenSingleTitles = new Set<string>();
  const singles: Album[] = [];
  for (const s of allSinglesList) {
    if (!s || !s.title) continue;
    const cleanTitle = s.title
      .toLowerCase()
      .replace(/- single/gi, '')
      .replace(/[^a-z0-9]/g, '')
      .trim();
    if (!cleanTitle || seenSingleTitles.has(cleanTitle) || seenAlbTitles.has(cleanTitle)) continue;
    seenSingleTitles.add(cleanTitle);
    singles.push(s);
  }

  const displayedTopTracks = showAllTopTracks ? topTracks.slice(0, 10) : topTracks.slice(0, 5);
  const featuredTracks = artist.featured || [];
  const heroImageSrc =
    !avatarFailed && artist.avatar && !artist.avatar.includes('artist-default-')
      ? artist.avatar
      : topTracks[0]?.artwork || albums[0]?.artwork || '';
  const artistBackTarget = previousView && previousView !== 'artist' ? previousView : 'search';
  const artistBackLabel =
    artistBackTarget === 'album'
      ? 'Album'
      : artistBackTarget === 'home'
      ? 'Home'
      : artistBackTarget === 'library'
      ? 'Library'
      : artistBackTarget === 'playlist'
      ? 'Playlist'
      : 'Search';

  const handlePlayAll = () => {
    if (topTracks.length > 0) {
      playTrack(topTracks[0], topTracks);
    }
  };

  const handleShuffle = () => {
    if (topTracks.length > 0) {
      const shuffled = [...topTracks].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled);
    }
  };

  const handleStartRadio = () => {
    if (artist) {
      startArtistRadio(artist.id, artist.name);
    }
  };

  const isFollowed = isArtistFollowed(artist.id);

  // Real listener count (e.g. 4.2M listeners)
  const formattedListeners = (() => {
    const count = artist.monthlyListeners || (artist as any).fanCount;
    if (count && count > 1000) {
      if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M Monthly Listeners`;
      return `${Math.round(count / 1000)}K Monthly Listeners`;
    }
    return 'Verified Artist';
  })();

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pb-32 animate-in fade-in duration-300">
      {/* 1. CINEMATIC HERO BANNER (Spotify / Apple Music Design) */}
      <div className="relative -mx-3.5 sm:-mx-6 -mt-3.5 sm:-mt-6 overflow-hidden rounded-b-[2rem] sm:rounded-b-[2.5rem] bg-[#0c0d12] min-h-[280px] sm:min-h-[370px] flex flex-col justify-between p-4 sm:p-7 shadow-2xl border-b border-white/10">
        {/* Full-bleed background artist image or fallback monogram gradient */}
        <div className="absolute inset-0 w-full h-full">
          {heroImageSrc ? (
            <img
              src={heroImageSrc}
              alt={artist.name}
              onError={() => setAvatarFailed(true)}
              className="w-full h-full object-cover object-top filter brightness-[0.72] contrast-[1.08] scale-105"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#162032] via-[#111521] to-[#0a0b10] flex items-center justify-center">
              <span className="text-[7rem] font-black text-white/[0.06] select-none">
                {(artist.name || 'A').charAt(0).toUpperCase()}
              </span>
            </div>
          )}
          {/* Top dark gradient for status/nav bar readability */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/85 via-black/35 to-transparent h-32" />
          {/* Bottom vignette gradient seamlessly blending into app background */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0c0d12] via-[#0c0d12]/75 to-transparent" />
          {/* Subtle accent color aura glow */}
          <div className="absolute -bottom-16 -left-16 w-80 h-80 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 blur-[100px] pointer-events-none" />
        </div>

        {/* Top Floating Action Bar */}
        <div className="relative z-20 flex items-center justify-between">
          <button
            onClick={() => setActiveView(artistBackTarget)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-xl border border-white/15 text-xs font-semibold text-white transition-all active:scale-95 shadow-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{artistBackLabel}</span>
          </button>

          <button
            onClick={() => selectedArtistId && fetchArtist(selectedArtistId, true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-xl border border-white/15 text-xs font-semibold text-slate-300 hover:text-white transition-all active:scale-95 shadow-lg"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {/* Bottom Hero Content: Identity, Metrics & Floating Action Row */}
        <div className="relative z-20 flex flex-col gap-3 mt-auto pt-16">
          {/* Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            {artist.verified ? (
              <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--aura-accent,#00e5ff)]/20 backdrop-blur-md text-[var(--aura-accent,#00e5ff)] text-[11px] font-bold uppercase tracking-wider border border-[var(--aura-accent,#00e5ff)]/30 shadow-sm">
                <BadgeCheck className="w-3.5 h-3.5 fill-[var(--aura-accent,#00e5ff)]/20" />
                Verified Artist
              </span>
            ) : (
              <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-slate-300 text-[11px] font-semibold uppercase tracking-wider border border-white/15">
                Artist Profile
              </span>
            )}

            {artist.genre && (
              <span className="px-3 py-1 rounded-full bg-black/40 backdrop-blur-md text-slate-300 text-[11px] font-medium border border-white/10">
                {artist.genre}
              </span>
            )}
          </div>

          {/* Artist Name & Genuine Listeners */}
          <div className="flex flex-col gap-1">
            <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight drop-shadow-lg leading-tight">
              {artist.name}
            </h1>
            <div className="text-xs sm:text-sm text-slate-300 flex items-center gap-2 drop-shadow">
              <span className="font-semibold text-slate-200">{formattedListeners}</span>
              {albums.length > 0 && (
                <>
                  <span className="text-slate-500">•</span>
                  <span className="text-slate-300">{albums.length} Albums</span>
                </>
              )}
            </div>
          </div>

          {/* Apple Music Style Floating Action Buttons */}
          <div className="flex items-center gap-2.5 flex-wrap pt-2">
            <button
              onClick={handlePlayAll}
              disabled={topTracks.length === 0}
              className="flex items-center gap-2 px-6 py-3 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black font-extrabold text-xs sm:text-sm shadow-xl shadow-[var(--aura-accent-glow,rgba(0,229,255,0.4))] hover:scale-105 active:scale-95 transition-all disabled:opacity-50"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
              <span>Play</span>
            </button>

            <button
              onClick={handleShuffle}
              disabled={topTracks.length === 0}
              className="flex items-center gap-1.5 px-4 py-3 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-xl text-white border border-white/15 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-50"
              title="Shuffle"
            >
              <Shuffle className="w-3.5 h-3.5 text-slate-200" />
              <span>Shuffle</span>
            </button>

            <button
              onClick={handleStartRadio}
              className="flex items-center gap-1.5 px-4 py-3 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-xl text-white border border-white/15 text-xs font-bold transition-all active:scale-95 shadow-md"
              title="Start Artist Radio"
            >
              <Radio className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
              <span>Radio</span>
            </button>

            <button
              onClick={() => {
                if (!artist) return;
                if (isFollowed) {
                  unfollowArtist(artist.id);
                } else {
                  followArtist({
                    id: artist.id,
                    name: artist.name,
                    avatar: artist.avatar,
                  });
                }
              }}
              className={`flex items-center gap-1.5 px-4 py-3 rounded-full border text-xs font-bold backdrop-blur-xl transition-all active:scale-95 shadow-md ${
                isFollowed
                  ? 'bg-white/20 border-white/30 text-white'
                  : 'bg-black/40 hover:bg-black/60 border-white/15 text-slate-300 hover:text-white'
              }`}
            >
              {isFollowed ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
                  <span>Following</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Follow</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 2. POPULAR TRACKS (Top 5 / 10) */}
      {topTracks.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionHeader
            title="Popular"
            seeAllLabel={topTracks.length > 5 ? (showAllTopTracks ? 'Show Less' : 'Show More') : undefined}
            onSeeAll={topTracks.length > 5 ? () => setShowAllTopTracks(!showAllTopTracks) : undefined}
          />

          <div className="flex flex-col divide-y divide-white/[0.04] bg-[#121319]/60 backdrop-blur-xl rounded-2xl border border-white/[0.06] overflow-hidden p-1 shadow-lg">
            {displayedTopTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                playlistContext={topTracks}
              />
            ))}
          </div>
        </section>
      )}

      {/* 3. ALBUMS & SOUNDTRACKS GRID */}
      {albums.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
              <Disc className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
              <span>Albums & Soundtracks</span>
              <span className="text-xs font-normal text-slate-500">({albums.length})</span>
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            {albums.map((alb) => (
              <div
                key={alb.id}
                onClick={() => openAlbumView(alb.id, alb)}
                className="group p-3 rounded-2xl bg-[#121319] border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/40 cursor-pointer flex flex-col gap-2.5 relative shadow-md transition-all active:scale-[0.98]"
              >
                <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-[#0c0d12]">
                  <img
                    src={alb.artwork || artist.avatar || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300'}
                    alt={alb.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity backdrop-blur-[2px]">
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
                    <span>{alb.trackCount ? `${alb.trackCount} tracks` : 'Album'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. SINGLES & EPS GRID (if available) */}
      {singles.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
              <Music className="w-4 h-4 text-violet-400" />
              <span>Singles & EPs</span>
              <span className="text-xs font-normal text-slate-500">({singles.length})</span>
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            {singles.map((single) => (
              <div
                key={single.id}
                onClick={() => openAlbumView(single.id, single)}
                className="group p-3 rounded-2xl bg-[#121319] border border-white/[0.08] hover:border-violet-500/40 cursor-pointer flex flex-col gap-2.5 relative shadow-md transition-all active:scale-[0.98]"
              >
                <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-[#0c0d12]">
                  <img
                    src={single.artwork || artist.avatar || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300'}
                    alt={single.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity backdrop-blur-[2px]">
                    <div className="w-10 h-10 rounded-full bg-violet-400 text-black flex items-center justify-center shadow-lg">
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col min-w-0">
                  <h4 className="text-xs font-semibold text-white truncate group-hover:text-violet-300 transition-colors">
                    {single.title}
                  </h4>
                  <div className="flex items-center justify-between mt-1 text-[11px] text-slate-400">
                    <span>{single.year || 2024}</span>
                    <span>Single</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4b. FEATURED & COLLABORATIONS */}
      {featuredTracks.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionHeader title="Appears On & Features" />
          <div className="flex flex-col divide-y divide-white/[0.04] bg-[#121319]/60 backdrop-blur-xl rounded-2xl border border-white/[0.06] overflow-hidden p-1 shadow-lg">
            {featuredTracks.slice(0, 6).map((track, idx) => (
              <TrackRow
                key={`${track.id}-feat-${idx}`}
                track={track}
                index={idx}
                playlistContext={featuredTracks}
              />
            ))}
          </div>
        </section>
      )}

      {/* 5. ABOUT CARD */}
      <section className="flex flex-col gap-2.5">
        <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider">About</h3>
        <div className="p-5 rounded-2xl bg-[#121319]/80 border border-white/[0.08] flex flex-col sm:flex-row items-start sm:items-center gap-4">
          {heroImageSrc ? (
            <img
              src={heroImageSrc}
              alt={artist.name}
              onError={() => setAvatarFailed(true)}
              className="w-16 h-16 rounded-full object-cover border-2 border-white/10 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-white/[0.06] border-2 border-white/10 flex items-center justify-center text-xl font-black text-white shrink-0">
              {(artist.name || 'A').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <h4 className="text-base font-bold text-white">{artist.name}</h4>
              {artist.verified && <BadgeCheck className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {artist.bio || `${artist.name} is a verified artist in AURA. Discover and stream their highest fidelity 320 kbps bit-perfect master tracks, soundtracks, and albums.`}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
