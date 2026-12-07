import React, { useState, useEffect, useMemo } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useRecommendationStore } from '../../stores/useRecommendationStore';
import { recommendationEngine } from '../../services/recommendationEngine';
import { apiClient, PersonalizedHomeData } from '../../services/apiClient';
import { Track } from '../../types/audio';
import { TrackArtwork } from '../common/TrackArtwork';
import { resolveTrackLanguage } from '../../utils/languageHelper';
import { classifyTrackMood, TrackMood } from '../../utils/moodHelper';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { releaseRadarService, ReleaseRadarItem } from '../../services/releaseRadar.service';
import { useFeatureFlag } from '../../services/featureFlags.service';
import { trackIntelligenceService } from '../../services/trackIntelligence.service';
import { SectionHeader } from '../design-system/SectionHeader';
import { EditorialHero } from '../design-system/EditorialHero';
import {
  Play,
  Pause,
  Sparkles,
  ChevronRight,
  RefreshCw,
  Clock,
  Compass,
  User,
  Languages,
  Heart,
  Zap,
  Coffee,
  CloudRain,
  Flame,
  Radio,
  Bell,
  Disc3,
  TrendingUp,
  UserPlus,
  Check,
  Globe,
  Music2,
  Moon,
  Sun,
} from 'lucide-react';

export const HomeView: React.FC = () => {
  const playTrack = useAudioStore((state) => state.playTrack);
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);

  // Real-time dynamic playback history directly subscribed to audio store
  const rawHistory = useAudioStore((state) => state.history);
  const recentlyPlayed: Track[] = useMemo(() => {
    return (rawHistory || []).filter(
      (t) => t && t.id && !t.id.startsWith('track-sample-')
    );
  }, [rawHistory]);

  const setActiveView = useUIStore((state) => state.setActiveView);
  const { user } = useAuthStore();

  const {
    sections,
    hybridSections,
    discoveryFeedSections,
    activeFeedGroup,
    setFeedGroup,
    loadMoreSectionTracks,
    topLanguages,
    dominantLanguage,
    hasHistory,
    isComputing,
    initialize: initRecs,
    recomputeRecommendations,
    onRecommendationSelected,
  } = useRecommendationStore();

  const [homeData, setHomeData] = useState<PersonalizedHomeData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedMood, setSelectedMood] = useState<string>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');
  const [vibeTab, setVibeTab] = useState<'mood' | 'language'>('mood');

  // Real-time seed track recommendations when a song is playing
  const [listeningRecommendations, setListeningRecommendations] = useState<Track[]>([]);

  // Artist Release Radar
  const isRadarEnabled = useFeatureFlag('artistReleaseRadar');
  const followedArtists = useLibraryStore((state) => state.followedArtists);
  const followArtist = useLibraryStore((state) => state.followArtist);
  const unfollowArtist = useLibraryStore((state) => state.unfollowArtist);
  const isArtistFollowed = useLibraryStore((state) => state.isArtistFollowed);
  const [radarItems, setRadarItems] = useState<ReleaseRadarItem[]>([]);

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
      .catch(() => {});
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
      .getSimilarTracks(currentTrack.id, 8, currentTrack)
      .then((recs) => {
        if (!isCancelled) {
          const cleanRecs = (recs || []).filter(
            (t) => t && t.id && !t.id.startsWith('track-sample-')
          );
          setListeningRecommendations(cleanRecs);
        }
      })
      .catch(() => {});

    return () => {
      isCancelled = true;
    };
  }, [currentTrack?.id]);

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
    await Promise.all([
      loadFeed(),
      recomputeRecommendations('manual_refresh'),
      useAudioStore.getState().loadRecentHistory(),
    ]);
    setIsRefreshing(false);
  };

  // Determine friendly time-of-day greeting
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  // 1. Made for You & Discover Weekly hybrid experiences
  const hybridMadeForYou = useMemo(() => {
    return hybridSections.find((s) => s.surface === 'home_made_for_you');
  }, [hybridSections]);

  const discoverWeeklySection = useMemo(() => {
    return hybridSections.find((s) => s.surface === 'home_discover_weekly');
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

  // 2. Across Languages section
  const acrossLanguagesSection = useMemo(() => {
    return sections.find(
      (s) => s.type === 'across_languages' || s.id === 'sec_across_languages'
    );
  }, [sections]);

  const acrossLanguagesTracks: Track[] = useMemo(() => {
    const raw = (acrossLanguagesSection?.tracks || []).filter(
      (t) => t && t.id && !t.id.startsWith('track-sample-')
    );
    if (selectedLanguage === 'all') return raw;
    return raw.filter((t) => resolveTrackLanguage(t) === selectedLanguage);
  }, [acrossLanguagesSection, selectedLanguage]);

  // 3. Mood Mix section
  const moodMixSection = useMemo(() => {
    return sections.find((s) => s.type === 'mood_mix' || s.id === 'sec_mood_mix');
  }, [sections]);

  const moodMixTracks: Track[] = useMemo(() => {
    const raw = (moodMixSection?.tracks || []).filter(
      (t) => t && t.id && !t.id.startsWith('track-sample-')
    );
    if (selectedMood === 'all') return raw;
    return raw.filter((t) => classifyTrackMood(t) === selectedMood);
  }, [moodMixSection, selectedMood]);

  // 4. Discover Artists section
  const discoverArtistsSection = useMemo(() => {
    return sections.find(
      (s) => s.type === 'discover_artists' || s.id === 'sec_discover_artists'
    );
  }, [sections]);

  const discoverArtistsTracks: Track[] = useMemo(() => {
    return (discoverArtistsSection?.tracks || []).filter(
      (t) => t && t.id && !t.id.startsWith('track-sample-')
    );
  }, [discoverArtistsSection]);

  // 5. Trending Music section
  const trendingSection = useMemo(() => {
    return sections.find((s) => s.type === 'trending' || s.id === 'sec_trending');
  }, [sections]);

  const trendingTracks: Track[] = useMemo(() => {
    if (trendingSection && trendingSection.tracks.length > 0) {
      return trendingSection.tracks.filter(
        (t) => t && t.id && !t.id.startsWith('track-sample-')
      );
    }
    return (homeData?.trending || []).filter(
      (t) => t && t.id && !t.id.startsWith('track-sample-')
    );
  }, [trendingSection, homeData?.trending]);

  // 6. Dynamic Daily Mixes computed from candidate catalog tracks
  const isDailyMixEnabled = useFeatureFlag('dailyMixIntelligence');
  const dailyMixes = useMemo(() => {
    if (!isDailyMixEnabled) return [];
    const allCandidates = [
      ...madeForYouTracks,
      ...(acrossLanguagesSection?.tracks || []),
      ...(moodMixSection?.tracks || []),
      ...trendingTracks,
    ].filter((t, idx, arr) => arr.findIndex((x) => x.id === t.id) === idx);

    if (allCandidates.length < 3) return [];

    const computed = recommendationEngine.generateDailyMixes(allCandidates);
    const iconMap: Record<string, React.FC<{ className?: string }>> = {
      energy: Zap,
      chill: Coffee,
      romantic: Heart,
      discovery: Languages,
    };
    const gradientMap: Record<string, string> = {
      energy: 'from-amber-500/25 via-orange-600/15 to-[#141520]',
      chill: 'from-emerald-500/25 via-teal-600/15 to-[#141520]',
      romantic: 'from-rose-500/25 via-pink-600/15 to-[#141520]',
      discovery: 'from-[#00e5ff]/25 via-purple-600/15 to-[#141520]',
    };

    return computed.map((m) => ({
      ...m,
      gradient: gradientMap[m.category] || 'from-cyan-500/25 via-blue-600/15 to-[#141520]',
      icon: iconMap[m.category] || Sparkles,
    }));
  }, [isDailyMixEnabled, madeForYouTracks, acrossLanguagesSection, moodMixSection, trendingTracks]);

  // 7. Contextual Acoustic Mood based on real-time hour of day (Feature 6 Bento Grid)
  const acousticMoodContext = useMemo(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) {
      return {
        label: 'Morning Awakening',
        subtitle: 'Acoustic calm & fresh morning momentum',
        icon: Coffee,
        color: 'text-amber-400',
        bgGlow: 'rgba(251, 191, 36, 0.14)',
        moodKey: 'calm',
      };
    } else if (hour >= 12 && hour < 17) {
      return {
        label: 'High Energy Flow',
        subtitle: 'Dynamic beats & upbeat focus',
        icon: Zap,
        color: 'text-cyan-400',
        bgGlow: 'rgba(6, 182, 212, 0.14)',
        moodKey: 'energetic',
      };
    } else if (hour >= 17 && hour < 22) {
      return {
        label: 'Sunset Lounge',
        subtitle: 'Atmospheric warmth & mellow grooves',
        icon: Sun,
        color: 'text-orange-400',
        bgGlow: 'rgba(251, 146, 60, 0.14)',
        moodKey: 'happy',
      };
    } else {
      return {
        label: 'Midnight Deep Drift',
        subtitle: 'Subtle ambient depths & late-night resonance',
        icon: Moon,
        color: 'text-purple-400',
        bgGlow: 'rgba(192, 132, 252, 0.14)',
        moodKey: 'chill',
      };
    }
  }, []);

  const heroDailyMix = useMemo(() => {
    if (dailyMixes.length > 0) return dailyMixes[0];
    const candidateTracks = madeForYouTracks.length > 0 ? madeForYouTracks : trendingTracks;
    return {
      id: 'daily_mix_default',
      title: 'Daily Discovery Flow',
      category: 'discovery' as const,
      subtitle: dominantLanguage
        ? `Personalized mix tailored to ${dominantLanguage} & global favorites`
        : 'Curated daily flow tailored to your listening signature',
      accentColor: '#00e5ff',
      tracks: candidateTracks,
      gradient: 'from-[#00e5ff]/25 via-purple-600/15 to-[#141520]',
      icon: Sparkles,
    };
  }, [dailyMixes, madeForYouTracks, trendingTracks, dominantLanguage]);

  const resumeCandidate = useMemo(() => {
    return currentTrack || recentlyPlayed[0] || heroDailyMix.tracks[0] || null;
  }, [currentTrack, recentlyPlayed, heroDailyMix.tracks]);

  const latestRadarItem = useMemo(() => {
    return radarItems.length > 0 ? radarItems[0] : null;
  }, [radarItems]);

  // Helper renderer for standard horizontal track row
  const renderTrackCard = (
    track: Track,
    queueList: Track[],
    badge?: string,
    explanation?: string,
    onSelect?: () => void
  ) => {
    const isCurrent = !!currentTrack && (
      currentTrack.id === track.id ||
      (!!currentTrack.canonical_track_id && currentTrack.canonical_track_id === track.canonical_track_id) ||
      trackIntelligenceService.areTracksEquivalent(currentTrack, track)
    );
    return (
      <div
        key={track.id}
        onClick={() => {
          if (onSelect) onSelect();
          playTrack(track, queueList);
        }}
        className="w-32 sm:w-36 flex flex-col shrink-0 cursor-pointer group active:scale-[0.97] transition-transform"
      >
        <div className={`relative aspect-square rounded-2xl overflow-hidden mb-2 transition-all duration-300 ${
          isCurrent
            ? 'border border-[var(--aura-accent,#00e5ff)]/50 shadow-[0_0_16px_-4px_rgba(var(--aura-accent-rgb,0,229,255),0.5)]'
            : 'border border-white/[0.06] bg-[#141520] shadow-md group-hover:shadow-lg group-hover:border-white/[0.12]'
        }`}>
          <TrackArtwork
            artworkUrl={track.artwork}
            title={track.title}
            artist={track.artist}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />

          {/* Currently playing overlay with waveform bars */}
          {isCurrent && isPlaying && (
            <div className="absolute inset-0 bg-black/45 backdrop-blur-[1px] flex items-center justify-center z-10">
              <div className="aura-playing-bars">
                <span className="aura-playing-bar" />
                <span className="aura-playing-bar" />
                <span className="aura-playing-bar" />
              </div>
            </div>
          )}

          {/* Optional badge (Language or Mood) */}
          {badge && (
            <div className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/10 text-[9px] font-bold text-white tracking-widest uppercase">
              {badge}
            </div>
          )}

          {/* Play/Pause Button overlay — hides when playing bars are shown */}
          {!(isCurrent && isPlaying) && (
            <div
              className={`absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shadow-lg transition-all ${
                isCurrent
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 group-hover:opacity-100 group-hover:scale-100 scale-90'
              }`}
            >
              <Play className="w-3.5 h-3.5 fill-current translate-x-0.5 stroke-[2]" />
            </div>
          )}
        </div>

        <span className={`text-xs font-semibold truncate transition-colors ${isCurrent ? 'text-[var(--aura-accent,#00e5ff)]' : 'text-white'}`}>
          {track.title}
        </span>
        <span className="text-[11px] text-slate-400 truncate mt-0.5">{track.artist}</span>
        {explanation && (
          <span className="text-[10px] text-[var(--aura-accent,#00e5ff)] truncate mt-0.5 font-medium flex items-center gap-1">
            <Sparkles className="w-2.5 h-2.5 shrink-0" />
            <span className="truncate">{explanation}</span>
          </span>
        )}
      </div>
    );
  };

  const getGroupIcon = (group: string) => {
    switch (group) {
      case 'personalized':
        return <Sparkles className="w-4 h-4" />;
      case 'discovery':
        return <Compass className="w-4 h-4" />;
      case 'trends':
        return <Flame className="w-4 h-4" />;
      case 'releases':
        return <Bell className="w-4 h-4" />;
      case 'classics':
        return <Disc3 className="w-4 h-4" />;
      default:
        return <Music2 className="w-4 h-4" />;
    }
  };

  // Skeleton placeholders during initial load
  if (isLoading && sections.length === 0) {
    return (
      <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pt-2">
        {/* Premium gradient greeting skeleton */}
        <div className="h-16 w-full rounded-2xl bg-gradient-to-r from-white/[0.04] to-transparent border border-white/[0.04] animate-pulse" />
        <div className="w-full max-w-full min-w-0 flex flex-col gap-3">
          <div className="h-5 w-40 bg-white/[0.05] rounded-lg animate-pulse" />
          <div className="w-full max-w-full min-w-0 flex gap-3 overflow-hidden">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="w-32 shrink-0 flex flex-col gap-2">
                <div className="w-full aspect-square rounded-2xl bg-white/[0.05] animate-pulse" />
                <div className="h-3 w-24 bg-white/[0.04] rounded animate-pulse" />
                <div className="h-2.5 w-16 bg-white/[0.03] rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>
        <div className="h-44 rounded-3xl bg-white/[0.03] border border-white/[0.05] animate-pulse" />
        <div className="w-full max-w-full min-w-0 flex flex-col gap-3">
          <div className="h-5 w-36 bg-white/[0.04] rounded-lg animate-pulse" />
          <div className="grid grid-cols-2 gap-3 w-full min-w-0">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-white/[0.03] border border-white/[0.04] animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 animate-in fade-in duration-300 pb-10">
      {/* ─── Premium Greeting & Header Bar ─── */}
      <div className="relative flex items-center justify-between pt-2 pb-1">
        {/* Subtle ambient glow behind greeting */}
        <div className="absolute -top-3 -left-6 w-48 h-16 rounded-full bg-[var(--aura-accent,#00e5ff)]/[0.04] blur-2xl pointer-events-none" />
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">
            {getGreeting()}{user?.name ? `, ${user.name.split(' ')[0]}` : ''} 👋
          </h1>
          <p className="text-xs text-slate-400 mt-0.5 font-medium">
            {dominantLanguage
              ? `Personalized to ${dominantLanguage} · global hits · real-time`
              : 'Multi-language catalogue · real-time discovery'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Music DNA / Insights Direct Shortcut */}
          <button
            onClick={() => setActiveView('insights')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--aura-accent,#00e5ff)]/10 hover:bg-[var(--aura-accent,#00e5ff)]/20 border border-[var(--aura-accent,#00e5ff)]/25 text-xs font-bold text-[var(--aura-accent,#00e5ff)] active:scale-95 transition-all shadow-sm"
            title="View Listening Insights & Music DNA"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Music DNA</span>
          </button>

          <button
            onClick={handleRefresh}
            className={`p-2 rounded-full hover:bg-white/[0.08] text-slate-400 hover:text-white transition-all active:scale-95 ${
              isRefreshing || isComputing ? 'animate-spin text-[var(--aura-accent,#00e5ff)]' : ''
            }`}
            title="Refresh Feed"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ─── FEATURE 6: VISIONOS GLASS BENTO GRID SHOWCASE ─── */}
      <section className="w-full max-w-full min-w-0">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 w-full">
          {/* Tile 1: Daily Mix 1 Mosaic Hero (Span 7 on sm, full on mobile) */}
          <div
            onClick={() => {
              if (heroDailyMix.tracks.length > 0) {
                playTrack(heroDailyMix.tracks[0], heroDailyMix.tracks);
              }
            }}
            className="sm:col-span-7 relative group overflow-hidden rounded-3xl p-5 border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/40 bg-gradient-to-br from-white/[0.04] to-white/[0.01] backdrop-blur-xl shadow-xl cursor-pointer active:scale-[0.98] transition-all duration-300 flex flex-col justify-between min-h-[170px]"
            style={{
              background: `radial-gradient(circle at 10% 20%, rgba(var(--aura-accent-rgb, 0, 229, 255), 0.15) 0%, transparent 75%), rgba(255, 255, 255, 0.02)`,
            }}
          >
            {/* Top metadata */}
            <div className="flex items-start justify-between gap-3 z-10">
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="flex h-2 w-2 rounded-full bg-[var(--aura-accent,#00e5ff)] animate-pulse" />
                  <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--aura-accent,#00e5ff)] font-mono">
                    DAILY MIX 1 • ADAPTIVE FLOW
                  </span>
                </div>
                <h3 className="text-lg font-black text-white tracking-tight leading-snug group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors line-clamp-1">
                  {heroDailyMix.title}
                </h3>
                <p className="text-xs text-zinc-400 line-clamp-1">
                  {heroDailyMix.subtitle}
                </p>
              </div>

              {/* 1-Tap Floating Play Button */}
              <div className="w-11 h-11 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shrink-0 shadow-lg shadow-[var(--aura-accent,#00e5ff)]/30 group-hover:scale-105 transition-transform">
                <Play className="w-5 h-5 fill-current translate-x-0.5" />
              </div>
            </div>

            {/* Bottom: 4-Artwork Mosaic preview row */}
            <div className="flex items-center justify-between pt-3 z-10 border-t border-white/5">
              <div className="flex items-center -space-x-2.5 overflow-hidden">
                {heroDailyMix.tracks.slice(0, 4).map((trk, i) => (
                  <div
                    key={trk.id || i}
                    className="w-8 h-8 rounded-full border-2 border-[#0e0f15] overflow-hidden shadow-md shrink-0 bg-zinc-800"
                  >
                    <TrackArtwork
                      artworkUrl={trk.artwork}
                      title={trk.title}
                      artist={trk.artist}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
              <span className="text-[11px] font-semibold text-zinc-400 font-mono">
                {heroDailyMix.tracks.length} curated tracks
              </span>
            </div>
          </div>

          {/* Tile 2: Jump Back In / Quick Resume (Span 5 on sm, full on mobile) */}
          <div
            onClick={() => {
              if (resumeCandidate) {
                if (currentTrack?.id === resumeCandidate.id) {
                  useAudioStore.getState().togglePlay();
                } else {
                  playTrack(resumeCandidate, recentlyPlayed.length > 0 ? recentlyPlayed : [resumeCandidate]);
                }
              }
            }}
            className="sm:col-span-5 relative group overflow-hidden rounded-3xl p-5 border border-white/[0.08] hover:border-white/20 bg-gradient-to-br from-white/[0.03] to-white/[0.01] backdrop-blur-xl shadow-xl cursor-pointer active:scale-[0.98] transition-all duration-300 flex flex-col justify-between min-h-[170px]"
          >
            <div className="flex items-center justify-between gap-2 z-10">
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-zinc-400" />
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400 font-mono">
                  JUMP BACK IN
                </span>
              </div>
              {currentTrack && isPlaying && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 border border-[var(--aura-accent,#00e5ff)]/30 text-[9px] font-extrabold text-[var(--aura-accent,#00e5ff)] font-mono uppercase tracking-wider">
                  PLAYING
                </span>
              )}
            </div>

            {resumeCandidate ? (
              <div className="flex items-center gap-3.5 my-auto z-10">
                <div className="relative w-14 h-14 rounded-2xl overflow-hidden shrink-0 border border-white/10 shadow-lg">
                  <TrackArtwork
                    artworkUrl={resumeCandidate.artwork}
                    title={resumeCandidate.title}
                    artist={resumeCandidate.artist}
                    className="w-full h-full object-cover"
                  />
                  {currentTrack?.id === resumeCandidate.id && isPlaying && (
                    <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center">
                      <div className="aura-playing-bars">
                        <span className="aura-playing-bar" />
                        <span className="aura-playing-bar" />
                        <span className="aura-playing-bar" />
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-sm font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                    {resumeCandidate.title}
                  </span>
                  <span className="text-xs text-zinc-400 truncate mt-0.5">
                    {resumeCandidate.artist}
                  </span>
                </div>
                <div className="w-9 h-9 rounded-full bg-white/10 group-hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors">
                  {currentTrack?.id === resumeCandidate.id && isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current translate-x-0.5" />
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 my-auto z-10 text-zinc-500 text-xs">
                <span>Play a track to enable quick resume</span>
              </div>
            )}

            <div className="flex items-center justify-between z-10 border-t border-white/5 pt-2 text-[10px] text-zinc-500 font-mono">
              <span>{resumeCandidate?.codec || 'AUTO CODEC'}</span>
              <span>{resumeCandidate?.bitrate || 'LOSSLESS'}</span>
            </div>
          </div>

          {/* Tile 3: Acoustic Mood (Span 6 on sm, full on mobile) */}
          <div
            onClick={() => {
              setSelectedMood(acousticMoodContext.moodKey);
              if (moodMixTracks.length > 0) {
                playTrack(moodMixTracks[0], moodMixTracks);
              }
            }}
            className="sm:col-span-6 relative group overflow-hidden rounded-3xl p-4.5 border border-white/[0.08] hover:border-white/20 bg-white/[0.02] backdrop-blur-xl shadow-xl cursor-pointer active:scale-[0.98] transition-all duration-300 flex items-center justify-between gap-4"
            style={{
              background: `radial-gradient(circle at 10% 50%, ${acousticMoodContext.bgGlow} 0%, transparent 70%), rgba(255, 255, 255, 0.02)`,
            }}
          >
            <div className="flex items-center gap-3.5 min-w-0 z-10">
              <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center shrink-0 shadow-inner">
                <acousticMoodContext.icon className={`w-6 h-6 ${acousticMoodContext.color}`} />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400 font-mono">
                    ACOUSTIC VIBE
                  </span>
                </div>
                <h4 className="text-sm font-bold text-white truncate mt-0.5">
                  {acousticMoodContext.label}
                </h4>
                <p className="text-[11px] text-zinc-400 truncate">
                  {acousticMoodContext.subtitle}
                </p>
              </div>
            </div>

            <div className="w-8 h-8 rounded-full bg-white/10 group-hover:bg-white/20 flex items-center justify-center shrink-0 text-white transition-colors">
              <ChevronRight className="w-4 h-4" />
            </div>
          </div>

          {/* Tile 4: Release Radar / Artist Pulse (Span 6 on sm, full on mobile) */}
          <div
            onClick={() => {
              if (latestRadarItem?.track) {
                playTrack(latestRadarItem.track, [latestRadarItem.track]);
              } else {
                setActiveView('search');
              }
            }}
            className="sm:col-span-6 relative group overflow-hidden rounded-3xl p-4.5 border border-white/[0.08] hover:border-white/20 bg-white/[0.02] backdrop-blur-xl shadow-xl cursor-pointer active:scale-[0.98] transition-all duration-300 flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0 z-10">
              <div className="w-12 h-12 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center shrink-0 shadow-inner">
                <Radio className="w-6 h-6 text-purple-400" />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-extrabold uppercase tracking-widest text-purple-400 font-mono">
                    {latestRadarItem ? 'NEW RELEASE DROP' : 'RELEASE RADAR'}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-white truncate mt-0.5">
                  {latestRadarItem ? latestRadarItem.artist : 'Followed Artists Radar'}
                </h4>
                <p className="text-[11px] text-zinc-400 truncate">
                  {latestRadarItem
                    ? `${latestRadarItem.title} (${latestRadarItem.releaseType})`
                    : 'Track fresh album & single drops in real time'}
                </p>
              </div>
            </div>

            <div className="w-8 h-8 rounded-full bg-white/10 group-hover:bg-white/20 flex items-center justify-center shrink-0 text-white transition-colors">
              <ChevronRight className="w-4 h-4" />
            </div>
          </div>
        </div>
      </section>

      {/* ─── SECTION 1: RECENTLY PLAYED ─── */}
      <section className="w-full max-w-full min-w-0 flex flex-col gap-3">
        <SectionHeader
          title="Recently Played"
          subtitle={recentlyPlayed.length > 0 ? `${recentlyPlayed.length} track${recentlyPlayed.length === 1 ? '' : 's'} in history` : undefined}
          rightAction={
            <div className="flex items-center justify-center w-7 h-7 rounded-xl bg-[var(--aura-accent,#00e5ff)]/10 border border-[var(--aura-accent,#00e5ff)]/20">
              <Clock className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
            </div>
          }
        />

        {recentlyPlayed.length > 0 ? (
          <div className="w-full max-w-full min-w-0 flex gap-3 overflow-x-auto pb-2 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
            {recentlyPlayed.slice(0, 15).map((track) => renderTrackCard(track, recentlyPlayed))}
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-white/[0.025] to-transparent border border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--aura-accent,#00e5ff)]/[0.07] border border-[var(--aura-accent,#00e5ff)]/20 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-[var(--aura-accent,#00e5ff)]/70" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-200">No listening history yet</p>
                <p className="text-xs text-slate-500 mt-0.5">Your recently played tracks will appear here.</p>
              </div>
            </div>
            <button
              onClick={() => setActiveView('search')}
              className="px-3.5 py-2 rounded-full bg-[var(--aura-accent,#00e5ff)]/10 hover:bg-[var(--aura-accent,#00e5ff)]/20 border border-[var(--aura-accent,#00e5ff)]/25 text-[var(--aura-accent,#00e5ff)] text-xs font-bold active:scale-95 transition-all"
            >
              Explore
            </button>
          </div>
        )}
      </section>

      {/* ─── ENTERPRISE MUSIC DISCOVERY & TREND INTELLIGENCE FEED ─── */}
      {discoveryFeedSections.length > 0 && (
        <div className="w-full max-w-full min-w-0 flex flex-col gap-5 pt-1">
          {/* Discovery Group Category Switcher */}
          <div className="w-full max-w-full min-w-0 flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-3.5 px-3.5 aura-horizontal-carousel">
            {[
              { id: 'all', label: 'All Discovery' },
              { id: 'personalized', label: 'For You' },
              { id: 'trends', label: 'Charts & Trends' },
              { id: 'discovery', label: 'Explore & Deep Cuts' },
              { id: 'releases', label: 'New Drops' },
              { id: 'classics', label: 'Classics' },
            ].map((tab) => {
              const isActive = activeFeedGroup === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setFeedGroup(tab.id as any)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-all active:scale-95 ${
                    isActive
                      ? 'bg-[#00e5ff] text-black font-bold shadow-md shadow-[#00e5ff]/20'
                      : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white border border-white/[0.06]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Render Independently Generated Discovery Sections */}
          {discoveryFeedSections
            .filter((sec) => activeFeedGroup === 'all' || sec.group === activeFeedGroup)
            .map((sec) => (
              <section key={sec.id} className="w-full max-w-full min-w-0 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0 text-[#00e5ff]">
                      {getGroupIcon(sec.group)}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-white tracking-tight truncate">{sec.title}</h2>
                        {sec.badge && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#00e5ff]/15 text-[#00e5ff] font-semibold tracking-wide uppercase border border-[#00e5ff]/30 shrink-0">
                            {sec.badge}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-400 truncate">{sec.subtitle}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (sec.tracks.length > 0) {
                        playTrack(sec.tracks[0], sec.tracks, {
                          context: {
                            type: 'playlist',
                            name: sec.title,
                            id: sec.id,
                            tracks: sec.tracks,
                          },
                        });
                      }
                    }}
                    className="text-xs font-semibold text-[#00e5ff] hover:underline flex items-center gap-1 shrink-0"
                  >
                    <span>Play All</span>
                    <Play className="w-3 h-3 fill-current ml-0.5" />
                  </button>
                </div>

                <div className="w-full max-w-full min-w-0 flex gap-3 overflow-x-auto pb-2 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
                  {sec.tracks.map((track) => renderTrackCard(track, sec.tracks))}
                  {sec.has_more && (
                    <button
                      onClick={() => loadMoreSectionTracks(sec.id)}
                      className="w-28 sm:w-32 flex flex-col items-center justify-center shrink-0 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.08] text-xs font-semibold text-[#00e5ff] gap-2 active:scale-95 transition-all p-4"
                    >
                      <div className="w-8 h-8 rounded-full bg-[#00e5ff]/15 flex items-center justify-center text-[#00e5ff]">
                        <ChevronRight className="w-4 h-4" />
                      </div>
                      <span>Load More</span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {sec.tracks.length} tracks
                      </span>
                    </button>
                  )}
                </div>
              </section>
            ))}
        </div>
      )}

      {/* ─── EDITORIAL HERO: FEATURED MADE FOR YOU TRACK ─── */}
      {madeForYouTracks.length > 0 && (() => {
        const heroTrack = madeForYouTracks[0];
        const heroCand = hybridMadeForYou?.candidate_metadata?.find((c) => c.track.id === heroTrack.id);
        return (
          <EditorialHero
            track={heroTrack}
            eyebrow={currentTrack ? 'NOW PLAYING INSPIRATION' : 'MADE FOR YOU'}
            curatorNote={
              heroCand?.explanation?.display_text ||
              (currentTrack
                ? `Inspired by "${currentTrack.title}" · tuned to your audio profile`
                : madeForYouSection?.subtitle || 'Curated for your unique taste, listening history & artist affinity')
            }
            onPlay={(t) => {
              if (hybridMadeForYou) onRecommendationSelected(t, hybridMadeForYou);
              playTrack(t, madeForYouTracks);
            }}
            isFavorite={useLibraryStore.getState().isLiked(heroTrack.id)}
            onToggleFavorite={(t) => useLibraryStore.getState().toggleLike(t)}
          />
        );
      })()}

      {/* ─── SECTION 2: MADE FOR YOU SHELF ─── */}
      {madeForYouTracks.length > 1 && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3 px-4 py-4 rounded-3xl bg-gradient-to-br from-[var(--aura-accent,#00e5ff)]/[0.07] via-purple-500/[0.04] to-transparent border border-[var(--aura-accent,#00e5ff)]/[0.15] shadow-[0_0_28px_-8px_rgba(var(--aura-accent-rgb,0,229,255),0.12)]">
          <SectionHeader
            title="Made for You"
            subtitle={
              isComputing ? 'Personalising…' :
              currentTrack ? `Inspired by "${currentTrack.title}"` :
              hasHistory ? 'Tuned to your listening history & artist affinity' :
              'Curated mix from top catalog discoveries'
            }
            badge={isComputing ? 'Updating' : 'AI Picks'}
            badgeColor="cyan"
            rightAction={
              <button
                onClick={() => {
                  useAudioStore.getState().setFullPlayerTab('recommended');
                  useUIStore.getState().setFullscreenPlayerOpen(true);
                }}
                className="flex items-center gap-0.5 text-xs font-bold text-[var(--aura-accent,#00e5ff)] hover:underline active:scale-95 transition-all"
              >
                <span>Explore</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            }
          />

          <div className="w-full max-w-full min-w-0 flex gap-3 overflow-x-auto pb-1 -mx-2 px-2 scrollbar-none aura-horizontal-carousel">
            {madeForYouTracks.slice(1, 13).map((track) => {
              const cand = hybridMadeForYou?.candidate_metadata?.find((c) => c.track.id === track.id);
              return renderTrackCard(
                track,
                madeForYouTracks,
                undefined,
                cand?.explanation?.display_text,
                () => {
                  if (hybridMadeForYou) onRecommendationSelected(track, hybridMadeForYou);
                }
              );
            })}
          </div>
        </section>
      )}

      {/* ─── SECTION 2b: DISCOVER WEEKLY ─── */}
      {discoverWeeklySection && discoverWeeklySection.tracks.length > 0 && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3 px-4 py-4 rounded-3xl bg-gradient-to-br from-emerald-500/[0.09] via-teal-500/[0.04] to-transparent border border-emerald-500/[0.18] shadow-[0_0_28px_-8px_rgba(16,185,129,0.12)]">
          <SectionHeader
            title="Discover Weekly"
            subtitle={discoverWeeklySection.subtitle || 'Your weekly mixtape of fresh sounds & undiscovered artists'}
            badge="Discovery"
            badgeColor="cyan"
            rightAction={
              <button
                onClick={() => {
                  if (discoverWeeklySection.tracks.length > 0) {
                    playTrack(discoverWeeklySection.tracks[0], discoverWeeklySection.tracks, {
                      context: {
                        type: 'playlist',
                        name: 'Discover Weekly',
                        id: 'discover_weekly',
                        tracks: discoverWeeklySection.tracks,
                      },
                    });
                  }
                }}
                className="flex items-center gap-1 text-xs font-bold text-emerald-400 hover:underline active:scale-95"
              >
                <span>Play All</span>
                <Play className="w-3 h-3 fill-current" />
              </button>
            }
          />

          <div className="w-full max-w-full min-w-0 flex gap-3 overflow-x-auto pb-1 -mx-2 px-2 scrollbar-none aura-horizontal-carousel">
            {discoverWeeklySection.tracks.slice(0, 15).map((track) => {
              const cand = discoverWeeklySection.candidate_metadata?.find((c) => c.track.id === track.id);
              return renderTrackCard(
                track,
                discoverWeeklySection.tracks,
                'Discovery',
                cand?.explanation?.display_text || 'Fresh Artist Pick',
                () => onRecommendationSelected(track, discoverWeeklySection)
              );
            })}
          </div>
        </section>
      )}

      {/* ─── AURA RADAR: MUSIC DISCOVERY & RELEASE DROPS ─── */}
      {isRadarEnabled && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3 px-4 py-4 rounded-3xl bg-gradient-to-br from-[#00e5ff]/[0.06] via-purple-600/[0.04] to-transparent border border-white/[0.08] shadow-lg">
          <SectionHeader
            title="AURA Radar"
            subtitle={
              followedArtists.length > 0
                ? `Tracking fresh drops from ${followedArtists.length} followed ${followedArtists.length === 1 ? 'artist' : 'artists'}`
                : 'Music discovery radar · rising artists · new drops · regional trends'
            }
            badge="Live Radar"
            badgeColor="cyan"
            rightAction={
              <div className="flex items-center justify-center w-7 h-7 rounded-xl bg-[var(--aura-accent,#00e5ff)]/15 border border-[var(--aura-accent,#00e5ff)]/30">
                <Radio className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)] animate-pulse" />
              </div>
            }
          />

          {radarItems.length > 0 ? (
            <div className="w-full max-w-full min-w-0 flex gap-3 overflow-x-auto pb-2 -mx-2 px-2 scrollbar-none aura-horizontal-carousel">
              {radarItems.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    if (item.track) {
                      playTrack(item.track, [item.track]);
                    } else if (item.album) {
                      useUIStore.getState().openAlbumView(item.album.id, item.album);
                    }
                  }}
                  className="w-32 sm:w-36 flex flex-col shrink-0 cursor-pointer group active:scale-95 transition-transform"
                >
                  <div className="relative aspect-square rounded-2xl overflow-hidden bg-[#141520] border border-white/[0.08] shadow-md mb-2 group-hover:border-[var(--aura-accent,#00e5ff)]/30 transition-colors">
                    <TrackArtwork
                      artworkUrl={item.artwork}
                      title={item.title}
                      artist={item.artist}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md border border-white/10 text-[9px] font-semibold text-[var(--aura-accent,#00e5ff)] uppercase tracking-wider">
                      {item.releaseType}
                    </div>
                    <div className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-white group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors truncate">{item.title}</span>
                  <span className="text-[11px] text-slate-400 truncate mt-0.5">{item.artist}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-[#121319] border border-white/[0.08] flex flex-col gap-3 shadow-md">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <span>AURA Discovery Radar</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 text-[var(--aura-accent,#00e5ff)] font-mono">
                      Active
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Track the latest singles and albums from verified artists as soon as they drop.
                  </p>
                </div>
                <button
                  onClick={() => setActiveView('search')}
                  className="px-3 py-1.5 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 hover:bg-[var(--aura-accent,#00e5ff)]/25 text-[var(--aura-accent,#00e5ff)] border border-[var(--aura-accent,#00e5ff)]/30 text-xs font-semibold shrink-0 active:scale-95 transition-all"
                >
                  Explore Artists
                </button>
              </div>

              {/* Quick 1-tap artist follow pills */}
              <div className="w-full max-w-full min-w-0 flex gap-2 overflow-x-auto pb-1 scrollbar-none pt-1 aura-horizontal-carousel">
                {[
                  { id: 'art_ar_rahman', name: 'A.R. Rahman', avatar: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100' },
                  { id: 'art_anirudh', name: 'Anirudh Ravichander', avatar: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=100' },
                  { id: 'art_daft_punk', name: 'Daft Punk', avatar: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=100' },
                  { id: 'art_the_weeknd', name: 'The Weeknd', avatar: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=100' },
                ].map((art) => {
                  const followed = isArtistFollowed(art.id);
                  return (
                    <button
                      key={art.id}
                      onClick={() => {
                        if (followed) {
                          unfollowArtist(art.id);
                        } else {
                          followArtist({ id: art.id, name: art.name, avatar: art.avatar });
                        }
                      }}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium shrink-0 transition-all active:scale-95 ${
                        followed
                          ? 'bg-[var(--aura-accent,#00e5ff)]/20 text-[var(--aura-accent,#00e5ff)] border-[var(--aura-accent,#00e5ff)]/40 shadow-sm'
                          : 'bg-white/[0.04] text-slate-300 border-white/[0.08] hover:bg-white/[0.08]'
                      }`}
                    >
                      {followed ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
                          <span>{art.name}</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
                          <span>+ {art.name}</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ─── SECTION 3: DAILY MIXES ─── */}
      {dailyMixes.length > 0 && (
        <section className="flex flex-col gap-3">
          <SectionHeader
            title="Daily Mixes"
            subtitle="Recurring mood-based soundtracks from your catalogue"
            rightAction={
              <div className="flex items-center justify-center w-7 h-7 rounded-xl bg-[var(--aura-accent,#00e5ff)]/10 border border-[var(--aura-accent,#00e5ff)]/20">
                <Disc3 className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
              </div>
            }
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {dailyMixes.map((mix) => {
              const IconComp = mix.icon;
              return (
                <div
                  key={mix.id}
                  onClick={() =>
                    playTrack(mix.tracks[0], mix.tracks, {
                      context: {
                        type: 'playlist',
                        name: `${mix.title} • ${mix.subtitle}`,
                        id: mix.id,
                        tracks: mix.tracks,
                      },
                    })
                  }
                  className={`p-3.5 rounded-2xl bg-gradient-to-br ${mix.gradient} border border-white/[0.08] hover:border-white/20 cursor-pointer group active:scale-[0.98] transition-all flex flex-col justify-between min-h-[120px] shadow-md`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-black font-bold shadow-md"
                      style={{ backgroundColor: mix.accentColor }}
                    >
                      <IconComp className="w-4 h-4 fill-current stroke-[2]" />
                    </div>
                    <div className="w-7 h-7 rounded-full bg-white/10 group-hover:bg-[#00e5ff] group-hover:text-black flex items-center justify-center transition-all opacity-80 group-hover:opacity-100">
                      <Play className="w-3 h-3 fill-current ml-0.5" />
                    </div>
                  </div>

                  <div className="flex flex-col mt-3">
                    <span className="text-xs font-bold text-white tracking-tight">{mix.title}</span>
                    <span className="text-[10px] text-slate-300 truncate mt-0.5">{mix.subtitle}</span>
                    <span className="text-[9px] text-slate-400 font-mono mt-1">
                      {mix.tracks.length} tracks
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ─── UNIFIED SECTION: EXPLORE BY VIBE & LANGUAGE ─── */}
      <section className="w-full max-w-full min-w-0 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-7 h-7 rounded-xl bg-[var(--aura-accent,#00e5ff)]/10 border border-[var(--aura-accent,#00e5ff)]/20">
              {vibeTab === 'mood' ? (
                <Heart className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Languages className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-white tracking-tight">
                {vibeTab === 'mood' ? 'Explore by Vibe' : 'Across Languages'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {vibeTab === 'mood'
                  ? 'Romantic · Energetic · Chill · Emotional · Focus'
                  : `${dominantLanguage ? `${dominantLanguage} & ` : ''}Telugu · Tamil · Hindi · English & more`}
              </p>
            </div>
          </div>

          {/* Quick Segment Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
            <button
              onClick={() => setVibeTab('mood')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                vibeTab === 'mood'
                  ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-bold shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Vibes
            </button>
            <button
              onClick={() => setVibeTab('language')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                vibeTab === 'language'
                  ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-bold shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Languages
            </button>
          </div>
        </div>

        {/* Dynamic Filter Pills */}
        {vibeTab === 'language' ? (
          <div className="w-full max-w-full min-w-0 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-3.5 px-3.5 aura-horizontal-carousel">
            {[
              { id: 'all', label: 'All Languages' },
              { id: 'Telugu', label: 'Telugu' },
              { id: 'Tamil', label: 'Tamil' },
              { id: 'Hindi', label: 'Hindi' },
              { id: 'Malayalam', label: 'Malayalam' },
              { id: 'Kannada', label: 'Kannada' },
              { id: 'Punjabi', label: 'Punjabi' },
              { id: 'English', label: 'English' },
            ].map((lang) => {
              const isActive = selectedLanguage === lang.id;
              return (
                <button
                  key={lang.id}
                  onClick={() => setSelectedLanguage(lang.id)}
                  className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition-all active:scale-95 ${
                    isActive
                      ? 'bg-[#00e5ff] text-black font-semibold shadow-sm shadow-[#00e5ff]/20'
                      : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white border border-white/[0.05]'
                  }`}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="w-full max-w-full min-w-0 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-3.5 px-3.5 aura-horizontal-carousel">
            {[
              { id: 'all', label: 'All Moods', icon: Sparkles },
              { id: 'romantic', label: 'Romantic', icon: Heart },
              { id: 'energetic', label: 'Energetic', icon: Zap },
              { id: 'chill', label: 'Chill', icon: Coffee },
              { id: 'emotional', label: 'Emotional', icon: CloudRain },
              { id: 'focus', label: 'Focus', icon: Compass },
            ].map((m) => {
              const IconComponent = m.icon;
              const isActive = selectedMood === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => setSelectedMood(m.id)}
                  className={`flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium shrink-0 transition-all active:scale-95 ${
                    isActive
                      ? 'bg-[#00e5ff] text-black font-semibold shadow-sm shadow-[#00e5ff]/20'
                      : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white border border-white/[0.05]'
                  }`}
                >
                  <IconComponent className="w-3 h-3" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Dynamic Track Cards Carousel */}
        <div className="w-full max-w-full min-w-0 flex gap-3 overflow-x-auto pb-2 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
          {vibeTab === 'language' ? (
            acrossLanguagesTracks.length > 0 ? (
              acrossLanguagesTracks.slice(0, 14).map((track) => {
                const lang = resolveTrackLanguage(track);
                const badge = lang !== 'unknown' ? lang : undefined;
                return renderTrackCard(track, acrossLanguagesTracks, badge);
              })
            ) : (
              <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.04] text-xs text-slate-400 w-full text-center">
                No tracks currently found in {selectedLanguage}.
              </div>
            )
          ) : (
            moodMixTracks.length > 0 ? (
              moodMixTracks.slice(0, 14).map((track) => {
                const mood = classifyTrackMood(track);
                return renderTrackCard(track, moodMixTracks, mood || undefined);
              })
            ) : (
              <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.04] text-xs text-slate-400 w-full text-center">
                No tracks currently match the {selectedMood} mood. Showing all vibes soon!
              </div>
            )
          )}
        </div>
      </section>

      {/* ─── SECTION 6: DISCOVER ARTISTS ─── */}
      {discoverArtistsTracks.length > 0 && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3">
          <SectionHeader
            title="Discover Artists"
            subtitle={discoverArtistsSection?.subtitle || 'Distinct voices and related composers from your catalogue'}
            rightAction={
              <div className="flex items-center justify-center w-7 h-7 rounded-xl bg-violet-500/10 border border-violet-500/20">
                <User className="w-3.5 h-3.5 text-violet-400" />
              </div>
            }
          />

          <div className="w-full max-w-full min-w-0 flex gap-3 overflow-x-auto pb-2 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
            {discoverArtistsTracks.slice(0, 12).map((track) => renderTrackCard(track, discoverArtistsTracks))}
          </div>
        </section>
      )}

      {/* ─── SECTION 7: TRENDING MUSIC ─── */}
      {trendingTracks.length > 0 && (
        <section className="w-full max-w-full min-w-0 flex flex-col gap-3">
          <SectionHeader
            title="Trending Music"
            subtitle={trendingSection?.subtitle || 'Popular global chart-toppers & fresh catalogue releases'}
            badge="Live"
            badgeColor="amber"
            rightAction={
              <div className="flex items-center justify-center w-7 h-7 rounded-xl bg-amber-500/10 border border-amber-500/20">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
              </div>
            }
          />

          <div className="w-full max-w-full min-w-0 flex gap-3 overflow-x-auto pb-2 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
            {trendingTracks.slice(0, 14).map((track) => renderTrackCard(track, trendingTracks))}
          </div>
        </section>
      )}
    </div>
  );
};
