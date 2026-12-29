import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { useRecommendationStore } from '../../stores/useRecommendationStore';
import { apiClient, PersonalizedHomeData } from '../../services/apiClient';
import { Track } from '../../types/audio';
import { TrackArtwork } from '../common/TrackArtwork';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { releaseRadarService, ReleaseRadarItem } from '../../services/releaseRadar.service';
import { useFeatureFlag } from '../../services/featureFlags.service';
import { trackIntelligenceService } from '../../services/trackIntelligence.service';
import {
  extractWeightedTasteSeeds,
  selectVisuallyDiverseTracks,
  shuffleWithSeedBias,
} from '../../utils/homePersonalization';
import { extractArtworkPalette } from '../../utils/paletteExtractor';
import { haptic } from '../../services/hapticService';
import {
  Play,
  Pause,
  RefreshCw,
  TrendingUp,
  ChevronRight,
  Heart,
  Shuffle,
} from 'lucide-react';

function getTimeMoodLabel(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Morning Pulse';
  if (hr < 17) return 'Afternoon Drive';
  if (hr < 21) return 'Evening Session';
  return 'Late Night Rotation';
}

export const HomeView: React.FC = () => {
  const playTrack = useAudioStore((state) => state.playTrack);
  const togglePlay = useAudioStore((state) => state.togglePlay);
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);

  const rawHistory = useAudioStore((state) => state.history);
  const recentlyPlayed: Track[] = useMemo(() => {
    return (rawHistory || []).filter(
      (t) => t && t.id && !t.id.startsWith('track-sample-')
    );
  }, [rawHistory]);

  const setActiveView = useUIStore((state) => state.setActiveView);
  const likedTracks = useLibraryStore((state) => state.likedTracks);
  const likedSongIds = useLibraryStore((state) => state.likedSongIds);
  const toggleLike = useLibraryStore((state) => state.toggleLike);
  const followedArtists = useLibraryStore((state) => state.followedArtists);

  const {
    sections,
    hybridSections,
    isComputing,
    initialize: initRecs,
    recomputeRecommendations,
    onRecommendationSelected,
  } = useRecommendationStore();

  const [homeData, setHomeData] = useState<PersonalizedHomeData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [livePersonalPicks, setLivePersonalPicks] = useState<Track[]>([]);
  const [ambientRgb, setAmbientRgb] = useState<[number, number, number]>([250, 36, 60]);
  const [heartedId, setHeartedId] = useState<string | null>(null);

  const [listeningRecommendations, setListeningRecommendations] = useState<Track[]>([]);
  const isRadarEnabled = useFeatureFlag('artistReleaseRadar');
  const [radarItems, setRadarItems] = useState<ReleaseRadarItem[]>([]);
  const picksFetchSeqRef = useRef(0);

  useEffect(() => {
    if (!isRadarEnabled || followedArtists.length === 0) {
      setRadarItems([]);
      return;
    }
    let isCancelled = false;
    releaseRadarService
      .getReleaseRadar(followedArtists)
      .then((items) => {
        if (!isCancelled) setRadarItems(items);
      })
      .catch(() => { });
    return () => {
      isCancelled = true;
    };
  }, [isRadarEnabled, followedArtists]);

  useEffect(() => {
    initRecs();
  }, [initRecs]);

  useEffect(() => {
    if (!currentTrack) {
      setListeningRecommendations([]);
      return;
    }
    let isCancelled = false;
    apiClient
      .getSimilarTracks(currentTrack.id, 14, currentTrack)
      .then((recs) => {
        if (!isCancelled) {
          const cleanRecs = (recs || []).filter(
            (t) => t && t.id && !t.id.startsWith('track-sample-')
          );
          setListeningRecommendations(cleanRecs);
        }
      })
      .catch(() => { });

    return () => {
      isCancelled = true;
    };
  }, [currentTrack?.id]);

  // Dynamically fetch fresh rotating Top Picks tailored to the user's liked songs, followed artists, and history
  const hasLikedOrHistory = likedTracks.length > 0 || recentlyPlayed.length > 0 || followedArtists.length > 0;
  useEffect(() => {
    if (!hasLikedOrHistory) return;

    let cancelled = false;
    const seq = ++picksFetchSeqRef.current;

    const loadDynamicPicks = async () => {
      try {
        const { seedArtists, seedTracks } = extractWeightedTasteSeeds({
          likedTracks,
          history: recentlyPlayed,
          followedArtists,
          currentTrack,
        });

        const requests: Array<Promise<Track[]>> = [];
        for (const artist of seedArtists.slice(0, 3)) {
          requests.push(
            apiClient
              .searchOnline(artist, 12)
              .then((res) => (Array.isArray(res) ? res : []))
              .catch(() => [])
          );
        }
        for (const seedTr of seedTracks.slice(0, 2)) {
          requests.push(
            apiClient
              .getSimilarTracks(seedTr.id, 10, seedTr)
              .then((res) => (Array.isArray(res) ? res : []))
              .catch(() => [])
          );
        }

        const batches = await Promise.all(requests);
        if (cancelled || seq !== picksFetchSeqRef.current) return;

        // Round-robin interleave shuffled batches so every card represents a different artist/mood
        const shuffledBatches = batches.map((b) => shuffleWithSeedBias(b));
        const interleaved: Track[] = [];
        const maxLen = shuffledBatches.reduce((m, b) => Math.max(m, b.length), 0);
        for (let i = 0; i < maxLen; i++) {
          for (const batch of shuffledBatches) {
            if (batch[i]) interleaved.push(batch[i]);
          }
        }

        // Mix in rotated liked favorites so offline/instant tracks also stay represented
        const rotatedLikes = shuffleWithSeedBias(likedTracks);
        const recentExcludeIds = new Set(recentlyPlayed.slice(0, 3).map((t) => t.id));
        const diverse = selectVisuallyDiverseTracks([...interleaved, ...rotatedLikes], 8, {
          maxPerArtwork: 1,
          maxPerAlbum: 1,
          maxPerArtist: 1,
          excludeIds: recentExcludeIds,
        });

        if (diverse.length > 0) {
          setLivePersonalPicks(diverse);
        }
      } catch (err) {
        console.warn('[HomeView] Dynamic Top Picks load failed:', err);
      }
    };

    loadDynamicPicks();
    return () => {
      cancelled = true;
    };
  }, [likedTracks.length, followedArtists.length, hasLikedOrHistory, refreshNonce]);

  const loadFeed = async () => {
    try {
      const data = await apiClient.getPersonalizedHome();
      setHomeData(data);
    } catch (err) {
      console.warn('Could not load personalized feed:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadFeed();
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setRefreshNonce((n) => n + 1);
    await Promise.all([
      loadFeed(),
      recomputeRecommendations('manual_refresh'),
      useAudioStore.getState().loadRecentHistory(),
    ]);
    setIsRefreshing(false);
  };

  const hybridMadeForYou = useMemo(() => {
    return hybridSections.find((s) => s.surface === 'home_made_for_you');
  }, [hybridSections]);

  const madeForYouSection = useMemo(() => {
    return (
      sections.find((s) => s.type === 'made_for_you' || s.id === 'sec_made_for_you') ||
      sections.find((s) => s.type === 'similar_seed') ||
      sections.find((s) => s.type === 'continue_exploring')
    );
  }, [sections]);

  const madeForYouTracks: Track[] = useMemo(() => {
    if (listeningRecommendations.length > 0) {
      return listeningRecommendations;
    }
    if (hybridMadeForYou && hybridMadeForYou.tracks.length > 0) {
      return hybridMadeForYou.tracks.filter(
        (t) => t && t.id && !t.id.startsWith('track-sample-')
      );
    }
    if (madeForYouSection && madeForYouSection.tracks.length > 0) {
      return madeForYouSection.tracks.filter(
        (t) => t && t.id && !t.id.startsWith('track-sample-')
      );
    }
    return (homeData?.trending || []).filter(
      (t) => t && t.id && !t.id.startsWith('track-sample-')
    );
  }, [listeningRecommendations, hybridMadeForYou, madeForYouSection, homeData?.trending]);

  const trendingSection = useMemo(() => {
    return sections.find((s) => s.type === 'trending' || s.id === 'sec_trending');
  }, [sections]);

  const trendingTracks: Track[] = useMemo(() => {
    const raw = (trendingSection && trendingSection.tracks.length > 0)
      ? trendingSection.tracks
      : (homeData?.trending || []);
    const madeIds = new Set(livePersonalPicks.map((t) => t.id));
    const filtered = raw.filter(
      (t) => t && t.id && !t.id.startsWith('track-sample-') && !madeIds.has(t.id)
    );
    const pool = filtered.length >= 4 ? filtered : raw.filter((t) => t && t.id && !t.id.startsWith('track-sample-'));
    // Prevent identical compilation posters stacking together in Top Charts
    return selectVisuallyDiverseTracks(pool, 12, { maxPerArtwork: 1, maxPerAlbum: 2, maxPerArtist: 2 });
  }, [trendingSection, homeData?.trending, livePersonalPicks]);

  // "Top Picks for You": strictly 1 unique poster per card, driven by live user preferences (zero static presets)
  const topPickTracks = useMemo(() => {
    const recentExcludeIds = new Set(recentlyPlayed.slice(0, 3).map((t) => t.id));
    if (livePersonalPicks.length >= 4) {
      return selectVisuallyDiverseTracks(livePersonalPicks, 6, {
        maxPerArtwork: 1,
        maxPerAlbum: 1,
        maxPerArtist: 1,
      });
    }
    // Temporary initial pool while live seeds resolve (rotated across likes + history + recs, unique covers only)
    const fallbackPool = shuffleWithSeedBias([
      ...likedTracks,
      ...madeForYouTracks,
      ...trendingTracks,
    ]);
    const diverse = selectVisuallyDiverseTracks(fallbackPool, 6, {
      maxPerArtwork: 1,
      maxPerAlbum: 1,
      maxPerArtist: 1,
      excludeIds: recentExcludeIds,
    });
    return diverse.length > 0
      ? diverse
      : selectVisuallyDiverseTracks([...madeForYouTracks, ...trendingTracks], 6, {
        maxPerArtwork: 1,
        maxPerAlbum: 1,
        maxPerArtist: 1,
      });
  }, [livePersonalPicks, likedTracks, madeForYouTracks, trendingTracks, recentlyPlayed, refreshNonce]);

  // "Stations for You / More Like" with unique poster diversity
  const discoveryTracks = useMemo(() => {
    const topIds = new Set(topPickTracks.map((t) => t.id));
    const pool = [...listeningRecommendations, ...madeForYouTracks, ...shuffleWithSeedBias(likedTracks)];
    return selectVisuallyDiverseTracks(pool, 12, {
      maxPerArtwork: 1,
      maxPerAlbum: 1,
      maxPerArtist: 2,
      excludeIds: topIds,
    });
  }, [listeningRecommendations, madeForYouTracks, likedTracks, topPickTracks]);

  const topChartColumns = useMemo(() => {
    const cols: Array<{ tracks: Track[]; startRank: number }> = [];
    const list = trendingTracks.slice(0, 12);
    for (let i = 0; i < list.length; i += 3) {
      cols.push({ tracks: list.slice(i, i + 3), startRank: i + 1 });
    }
    return cols;
  }, [trendingTracks]);

  const isTrackActive = (track: Track) =>
    !!currentTrack &&
    (currentTrack.id === track.id ||
      (!!currentTrack.canonical_track_id && currentTrack.canonical_track_id === track.canonical_track_id) ||
      trackIntelligenceService.areTracksEquivalent(currentTrack, track));

  const renderAppleSquareCard = (track: Track, queueList: Track[], onSelect?: () => void) => {
    const active = isTrackActive(track);
    return (
      <div
        key={track.id}
        onClick={() => {
          onSelect?.();
          if (active) {
            togglePlay();
          } else {
            playTrack(track, queueList);
          }
        }}
        className="w-[148px] sm:w-[162px] flex flex-col shrink-0 cursor-pointer group active:scale-[0.97] transition-transform"
      >
        <div className="relative aspect-square rounded-xl overflow-hidden mb-2 bg-[#141418] border border-white/[0.06] shadow-md">
          <TrackArtwork
            artworkUrl={track.artwork}
            title={track.title}
            artist={track.artist}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />

          {active && isPlaying && (
            <div className="absolute inset-0 bg-black/45 backdrop-blur-[1px] flex items-center justify-center z-10">
              <div className="aura-playing-bars">
                <span className="aura-playing-bar" />
                <span className="aura-playing-bar" />
                <span className="aura-playing-bar" />
              </div>
            </div>
          )}

          {!(active && isPlaying) && (
            <div
              className={`absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-black/75 backdrop-blur-md text-white flex items-center justify-center shadow-lg border border-white/15 transition-all ${active ? 'opacity-100 scale-100' : 'opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100'
                }`}
            >
              <Play className="w-3.5 h-3.5 fill-current translate-x-0.5" />
            </div>
          )}
        </div>

        <span className={`text-[13px] font-semibold truncate leading-snug ${active ? 'text-[#fa243c]' : 'text-white'}`}>
          {track.title}
        </span>
        <span className="text-xs text-zinc-400 truncate mt-0.5">{track.artist}</span>
      </div>
    );
  };

  const ambientArtwork = currentTrack?.artwork || topPickTracks[0]?.artwork || recentlyPlayed[0]?.artwork;
  useEffect(() => {
    if (!ambientArtwork) return;
    let cancelled = false;
    extractArtworkPalette(ambientArtwork, currentTrack?.accentColor || '#fa243c')
      .then((pal) => {
        if (!cancelled && pal?.accentRgb) {
          setAmbientRgb(pal.accentRgb);
        }
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [ambientArtwork, currentTrack?.accentColor]);

  if (isLoading && sections.length === 0 && livePersonalPicks.length === 0) {
    return (
      <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pt-2">
        <div className="h-9 w-36 rounded-xl bg-white/[0.05] animate-pulse" />
        <div className="flex gap-3.5 overflow-hidden">
          <div className="w-[238px] h-[300px] shrink-0 rounded-[20px] bg-[#141418] animate-pulse" />
          <div className="w-[238px] h-[300px] shrink-0 rounded-[20px] bg-[#141418] animate-pulse" />
        </div>
        <div className="flex gap-3.5 overflow-hidden">
          {[1, 2, 3].map((i) => (
            <div key={i} className="w-[148px] h-[148px] shrink-0 rounded-xl bg-[#141418] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const [r, g, b] = ambientRgb;

  return (
    <div className="relative w-full max-w-full min-w-0 flex flex-col gap-7 animate-in fade-in duration-300 pb-12">
      {/* Subtle Adaptive Artwork Top Glow */}
      <div
        className="pointer-events-none absolute -top-6 -left-6 -right-6 h-52 opacity-30 blur-3xl transition-colors duration-700 -z-10"
        style={{
          background: `radial-gradient(ellipse at 25% 0%, rgba(${r}, ${g}, ${b}, 0.5) 0%, transparent 72%)`,
        }}
      />

      {/* ─── Apple Music Large Bold Header ─── */}
      <div className="flex items-end justify-between pt-2">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400">
            {getTimeMoodLabel()}
          </span>
          <h1 className="text-[32px] font-extrabold text-white tracking-tight leading-none">
            Home
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setActiveView('insights')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-white active:scale-95 transition-all whitespace-nowrap"
            title="Music DNA"
          >
            <TrendingUp className="w-3.5 h-3.5 text-[#fa243c]" />
            <span>Music DNA</span>
          </button>

          <button
            onClick={handleRefresh}
            className={`w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white transition-all active:scale-95 ${isRefreshing || isComputing ? 'animate-spin text-[#fa243c]' : ''
              }`}
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ─── SECTION 1: TOP PICKS FOR YOU (100% Dynamic Taste-Driven Posters, Unique Artworks) ─── */}
      {topPickTracks.length > 0 && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[20px] font-bold text-white tracking-tight leading-tight">
              Top Picks for You
            </h2>
            <button
              type="button"
              onClick={() => {
                haptic.impactMedium().catch(() => { });
                const shuffled = shuffleWithSeedBias(topPickTracks);
                if (shuffled.length > 0) {
                  playTrack(shuffled[0], shuffled);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-white active:scale-95 transition-all shrink-0"
              title="Shuffle Top Picks"
            >
              <Shuffle className="w-3 h-3 text-[#fa243c]" />
              <span>Shuffle Vibe</span>
            </button>
          </div>

          <div className="w-full max-w-full min-w-0 flex gap-3.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel snap-x snap-mandatory">
            {topPickTracks.map((track) => {
              const active = isTrackActive(track);
              const liked = likedSongIds.includes(track.id);
              const isPopping = heartedId === track.id;
              const primaryArtist = trackIntelligenceService.extractArtists(track.artist).primary || track.artist;
              return (
                <div
                  key={`pick_${track.id}`}
                  onClick={() => {
                    if (active) {
                      togglePlay();
                    } else {
                      playTrack(track, topPickTracks);
                      if (hybridMadeForYou) {
                        onRecommendationSelected(track, hybridMadeForYou);
                      }
                    }
                  }}
                  className={`relative w-[236px] sm:w-[254px] h-[298px] shrink-0 rounded-[20px] overflow-hidden border bg-[#141418] shadow-xl cursor-pointer group active:scale-[0.98] transition-all snap-start flex flex-col justify-between ${active
                    ? 'border-[#fa243c]/60 ring-1 ring-[#fa243c]/40 shadow-[0_12px_32px_-8px_rgba(250,36,60,0.35)]'
                    : 'border-white/[0.08]'
                    }`}
                >
                  <div className="absolute inset-0">
                    <TrackArtwork
                      artworkUrl={track.artwork}
                      title={track.title}
                      artist={track.artist}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>

                  {/* Top Context Pill + Quick Heart Pill */}
                  <div className="relative z-10 p-3.5 flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-[10px] font-bold uppercase tracking-wider text-white/90 truncate">
                      For Your {primaryArtist} Vibe
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        haptic.selection().catch(() => { });
                        toggleLike(track);
                        if (!liked) {
                          setHeartedId(track.id);
                          setTimeout(() => setHeartedId((cur) => (cur === track.id ? null : cur)), 450);
                        }
                      }}
                      aria-label={liked ? 'Remove from Liked Songs' : 'Like song'}
                      className={`w-8 h-8 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center shrink-0 transition-transform active:scale-90 ${isPopping ? 'scale-125' : ''
                        }`}
                    >
                      <Heart
                        className={`w-3.5 h-3.5 transition-colors ${liked ? 'text-[#fa243c] fill-[#fa243c]' : 'text-white/85'
                          }`}
                      />
                    </button>
                  </div>

                  {/* Frosted Bottom Caption Area */}
                  <div className="relative z-10 p-4 pt-12 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex items-end justify-between gap-2.5">
                    <div className="flex flex-col min-w-0">
                      <span className="text-[11px] font-medium text-white/75 truncate">
                        {track.album && track.album !== 'Single' ? track.album : 'Recommended Track'}
                      </span>
                      <span className="text-base font-bold text-white truncate mt-0.5">
                        {track.title}
                      </span>
                      <span className="text-xs text-white/70 truncate mt-0.5">
                        {track.artist}
                      </span>
                    </div>

                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-md transition-transform ${active ? 'bg-[#fa243c] text-white' : 'bg-white/90 text-black'
                        }`}
                    >
                      {active && isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ─── SECTION 2: RECENTLY PLAYED (Apple Music Square Cards) ─── */}
      {recentlyPlayed.length > 0 && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3">
          <button
            onClick={() => setActiveView('library')}
            className="flex items-center gap-1 text-left group w-fit"
          >
            <h2 className="text-[20px] font-bold text-white tracking-tight">Recently Played</h2>
            <ChevronRight className="w-5 h-5 text-zinc-500 group-hover:text-white transition-colors mt-0.5" />
          </button>

          <div className="w-full max-w-full min-w-0 flex gap-3.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
            {recentlyPlayed.slice(0, 12).map((track) => renderAppleSquareCard(track, recentlyPlayed))}
          </div>
        </section>
      )}

      {/* ─── SECTION 3: MORE LIKE / HEAVY ROTATION ─── */}
      {discoveryTracks.length > 0 && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[20px] font-bold text-white tracking-tight truncate pr-2">
              {currentTrack ? `More Like ${currentTrack.title}` : 'Stations for You'}
            </h2>
          </div>

          <div className="w-full max-w-full min-w-0 flex gap-3.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
            {discoveryTracks.slice(0, 12).map((track) =>
              renderAppleSquareCard(track, discoveryTracks, () => {
                if (hybridMadeForYou) onRecommendationSelected(track, hybridMadeForYou);
              })
            )}
          </div>
        </section>
      )}

      {/* ─── SECTION 4: TOP CHARTS (Apple Music 3-Row Numbered Carousel) ─── */}
      {topChartColumns.length > 0 && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[20px] font-bold text-white tracking-tight">Top Charts</h2>
            <button
              onClick={() => {
                if (trendingTracks.length > 0) {
                  playTrack(trendingTracks[0], trendingTracks);
                }
              }}
              className="text-xs font-semibold text-[#fa243c] hover:opacity-80 active:scale-95 transition-all"
            >
              Play All
            </button>
          </div>

          <div className="w-full max-w-full min-w-0 flex gap-4 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel snap-x snap-mandatory">
            {topChartColumns.map((col, colIdx) => (
              <div
                key={`chart_col_${colIdx}`}
                className="w-[84vw] sm:w-[350px] shrink-0 flex flex-col divide-y divide-white/[0.06] snap-start"
              >
                {col.tracks.map((track, rowIdx) => {
                  const active = isTrackActive(track);
                  const rank = col.startRank + rowIdx;
                  return (
                    <div
                      key={`chart_${track.id}`}
                      onClick={() => {
                        if (active) {
                          togglePlay();
                        } else {
                          playTrack(track, trendingTracks);
                        }
                      }}
                      className="flex items-center justify-between gap-3 py-2.5 cursor-pointer group active:scale-[0.99] transition-transform"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-[#141418] shrink-0 border border-white/[0.06]">
                          <TrackArtwork
                            artworkUrl={track.artwork}
                            title={track.title}
                            artist={track.artist}
                            className="w-full h-full object-cover"
                          />
                          {active && isPlaying && (
                            <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                              <div className="aura-playing-bars">
                                <span className="aura-playing-bar" />
                                <span className="aura-playing-bar" />
                                <span className="aura-playing-bar" />
                              </div>
                            </div>
                          )}
                        </div>
                        <span className="w-4 text-xs font-bold text-zinc-400 tabular-nums shrink-0 text-center">
                          {rank}
                        </span>
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className={`text-[14px] font-semibold truncate ${active ? 'text-[#fa243c]' : 'text-white'}`}>
                            {track.title}
                          </span>
                          <span className="text-xs text-zinc-400 truncate mt-0.5">{track.artist}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (active) {
                            togglePlay();
                          } else {
                            playTrack(track, trendingTracks);
                          }
                        }}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 group-hover:text-white shrink-0"
                        title={active && isPlaying ? 'Pause' : 'Play'}
                      >
                        {active && isPlaying ? (
                          <Pause className="w-4 h-4 fill-current text-[#fa243c]" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ─── SECTION 5: NEW RELEASES (From Artists You Follow) ─── */}
      {isRadarEnabled && radarItems.length > 0 && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3">
          <h2 className="text-[20px] font-bold text-white tracking-tight">New Releases</h2>

          <div className="w-full max-w-full min-w-0 flex gap-3.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
            {radarItems.slice(0, 10).map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  if (item.track) {
                    playTrack(item.track, [item.track]);
                  } else if (item.album) {
                    useUIStore.getState().openAlbumView(item.album.id, item.album);
                  }
                }}
                className="w-[148px] sm:w-[162px] flex flex-col shrink-0 cursor-pointer group active:scale-95 transition-transform"
              >
                <div className="relative aspect-square rounded-xl overflow-hidden bg-[#141418] border border-white/[0.06] shadow-md mb-2">
                  <TrackArtwork
                    artworkUrl={item.artwork}
                    title={item.title}
                    artist={item.artist}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <span className="text-[13px] font-semibold text-white truncate">{item.title}</span>
                <span className="text-xs text-zinc-400 truncate mt-0.5">
                  {item.releaseType} · {item.artist}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
