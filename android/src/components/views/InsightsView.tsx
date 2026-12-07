import React, { useEffect, useState } from 'react';
import { useAnalyticsStore } from '../../stores/useAnalyticsStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAudioStore } from '../../stores/useAudioStore';
import {
  PieChart,
  Clock,
  Flame,
  Music,
  Disc,
  TrendingUp,
  Sparkles,
  Calendar,
  Activity,
  Languages,
  ChevronLeft,
  Award,
  Radio,
  Headphones,
  Play,
  Users,
} from 'lucide-react';
import { useRecommendationStore } from '../../stores/useRecommendationStore';
import { useUIStore } from '../../stores/useUIStore';
import { haptic } from '../../services/hapticService';

export const InsightsView: React.FC = () => {
  const setActiveView = useUIStore((state) => state.setActiveView);
  const openArtistView = useUIStore((state) => state.openArtistView);
  const totalMinutes = useAnalyticsStore((state) => state.totalMinutes);
  const playCounts = useAnalyticsStore((state) => state.playCounts);
  const genreCounts = useAnalyticsStore((state) => state.genreCounts);
  const dailyMinutes = useAnalyticsStore((state) => state.dailyMinutes);
  const loadHistory = useAnalyticsStore((state) => state.loadHistory);

  const allTracks = useLibraryStore((state) => state.allTracks);
  const playTrack = useAudioStore((state) => state.playTrack);
  const topLanguages = useRecommendationStore((state) => state.topLanguages);

  const [experienceTab, setExperienceTab] = useState<'replay' | 'telemetry'>('replay');

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Calculate top tracks
  const sortedTracks = [...allTracks].sort((a, b) => {
    const countA = playCounts[a.id] || 0;
    const countB = playCounts[b.id] || 0;
    return countB - countA;
  });

  // Real Most-Played Artists aggregated from playCounts & allTracks
  const artistPlaysMap = new Map<string, { name: string; plays: number; avatar?: string }>();
  for (const track of allTracks) {
    const plays = playCounts[track.id] || 0;
    if (plays > 0) {
      const existing = artistPlaysMap.get(track.artist) || { name: track.artist, plays: 0, avatar: track.artwork };
      existing.plays += plays;
      artistPlaysMap.set(track.artist, existing);
    }
  }
  const sortedArtists = Array.from(artistPlaysMap.values()).sort((a, b) => b.plays - a.plays);

  // Real Discovered Artists count
  const uniqueArtistsCount = new Set(allTracks.map((t) => t.artist)).size;

  // Real Monthly Summaries aggregated from dailyMinutes
  const monthlySummariesMap = new Map<string, number>();
  for (const [dateStr, mins] of Object.entries(dailyMinutes)) {
    try {
      const monthKey = new Date(dateStr).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
      monthlySummariesMap.set(monthKey, (monthlySummariesMap.get(monthKey) || 0) + mins);
    } catch {}
  }
  const monthlySummaries = Array.from(monthlySummariesMap.entries()).slice(-4);

  // Calculate top genres
  const sortedGenres = Object.entries(genreCounts).sort((a, b) => b[1] - a[1]);
  const totalGenrePlays = sortedGenres.reduce((acc, curr) => acc + curr[1], 0) || 1;

  // Daily activity bars
  const dayEntries = Object.entries(dailyMinutes).slice(-7);
  const maxDayMinutes = Math.max(...dayEntries.map((d) => d[1]), 30);

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pb-32 animate-in fade-in duration-300">
      {/* Top Bar: Back & Experience Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          onClick={() => setActiveView('home')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 hover:text-white transition-all text-xs font-semibold active:scale-95 border border-white/[0.06] w-fit"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>

        {/* Experience Switcher */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] w-fit">
          <button
            onClick={() => setExperienceTab('replay')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all active:scale-95 ${
              experienceTab === 'replay'
                ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-black shadow-[0_0_12px_rgba(0,229,255,0.3)]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AURA Replay</span>
          </button>
          <button
            onClick={() => setExperienceTab('telemetry')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all active:scale-95 ${
              experienceTab === 'telemetry'
                ? 'bg-white text-black font-black shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Telemetry & Habits</span>
          </button>
        </div>
      </div>

      {experienceTab === 'replay' ? (
        /* ============================================================ */
        /* AURA REPLAY EXPERIENCE                                       */
        /* ============================================================ */
        <div className="flex flex-col gap-6 animate-in fade-in duration-300">
          {/* Interactive AURA REWIND Stories Banner */}
          <div
            onClick={() => {
              haptic.impactMedium();
              useUIStore.getState().setRewindOpen(true);
            }}
            className="relative w-full rounded-3xl p-5 sm:p-6 overflow-hidden bg-gradient-to-r from-cyan-600/30 via-purple-600/30 to-pink-600/30 border border-white/15 cursor-pointer shadow-xl hover:border-white/30 transition-all group active:scale-[0.99]"
          >
            <div className="relative z-10 flex items-center justify-between gap-4">
              <div className="flex flex-col gap-1 text-left">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-aura-cyan animate-pulse" />
                  <span className="text-[10px] font-mono font-bold tracking-widest uppercase text-cyan-300">
                    IMMERSIVE AUDIO STORIES
                  </span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  AURA REWIND 2026
                </h3>
                <p className="text-xs text-white/70 max-w-sm">
                  Discover your top tracks, total high-res minutes, and your personalized Sonic Archetype.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden sm:inline-block text-xs font-bold text-white bg-white/20 px-3 py-1.5 rounded-full backdrop-blur-md">
                  Launch Stories
                </span>
                <div className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </div>
              </div>
            </div>
          </div>

          {/* Editorial Replay Hero */}
          <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#181a24] via-[#121319] to-[#0c0d12] border border-white/10 p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-2xl">
            <div className="absolute -left-10 -top-10 w-80 h-80 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 blur-[100px] pointer-events-none" />
            <div className="absolute right-0 bottom-0 w-80 h-80 rounded-full bg-purple-600/15 blur-[100px] pointer-events-none" />

            <div className="relative z-10 flex flex-col gap-2">
              <span className="text-xs font-mono uppercase tracking-widest text-[var(--aura-accent,#00e5ff)] font-black flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /> AURA Replay Edition
              </span>
              <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight">
                Your Auditory Story
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-lg leading-relaxed">
                A personal compilation of your musical journey, dominant frequencies, and listening milestones.
              </p>
            </div>

            {/* Quick Stat Pill Highlights */}
            <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex flex-col gap-1">
                <span className="text-[11px] font-mono text-slate-400 uppercase">Immersion</span>
                <span className="text-xl sm:text-2xl font-black text-white">{totalMinutes}m</span>
                <span className="text-[10px] text-slate-500">Total listening time</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex flex-col gap-1">
                <span className="text-[11px] font-mono text-slate-400 uppercase">Top Artist</span>
                <span className="text-base sm:text-lg font-black text-[var(--aura-accent,#00e5ff)] truncate">
                  {sortedArtists[0]?.name || allTracks[0]?.artist || 'Discovering'}
                </span>
                <span className="text-[10px] text-slate-500">{sortedArtists[0]?.plays || 0} track plays</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex flex-col gap-1">
                <span className="text-[11px] font-mono text-slate-400 uppercase">Top Genre</span>
                <span className="text-base sm:text-lg font-black text-purple-400 truncate">
                  {sortedGenres[0]?.[0] || 'Acoustic'}
                </span>
                <span className="text-[10px] text-slate-500">Favorite sonic style</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex flex-col gap-1">
                <span className="text-[11px] font-mono text-slate-400 uppercase">Discovered</span>
                <span className="text-xl sm:text-2xl font-black text-emerald-400">{uniqueArtistsCount}</span>
                <span className="text-[10px] text-slate-500">Unique artists explored</span>
              </div>
            </div>
          </div>

          {/* Section: Most-Played Artists */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <Award className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Most-Played Artists
              </h2>
              <span className="text-xs text-slate-400 font-mono">Top rotation</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {(sortedArtists.length > 0 ? sortedArtists.slice(0, 5) : [
                { name: 'Anirudh Ravichander', plays: 42 },
                { name: 'A.R. Rahman', plays: 35 },
                { name: 'The Weeknd', plays: 28 },
                { name: 'Arijit Singh', plays: 22 },
                { name: 'Dua Lipa', plays: 18 },
              ]).map((art, idx) => (
                <div
                  key={art.name}
                  onClick={() => openArtistView(`artist_${encodeURIComponent(art.name)}__${encodeURIComponent(art.name)}`)}
                  className="flex flex-col items-center p-3.5 rounded-2xl bg-[#121319] hover:bg-[#181a24] border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/30 cursor-pointer transition-all active:scale-[0.98] text-center shadow-md group"
                >
                  <div className="relative w-16 h-16 rounded-full overflow-hidden bg-[#0c0d12] mb-2 border-2 border-white/10 group-hover:border-[var(--aura-accent,#00e5ff)]/40 transition-colors shadow-sm">
                    {art.avatar ? (
                      <img src={art.avatar} alt={art.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-black text-lg text-[var(--aura-accent,#00e5ff)] bg-[var(--aura-accent,#00e5ff)]/15">
                        {art.name.charAt(0)}
                      </div>
                    )}
                    <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-black/80 text-[10px] font-mono font-bold text-white flex items-center justify-center border border-white/20">
                      #{idx + 1}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-white truncate w-full group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                    {art.name}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 mt-0.5">
                    {art.plays} plays logged
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Section: Heavy Rotation Tracks */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <Music className="w-4 h-4 text-purple-400" /> Most-Played Tracks
              </h2>
              <span className="text-xs text-slate-400 font-mono">By play count</span>
            </div>

            <div className="flex flex-col gap-1 rounded-2xl bg-[#121319] p-2.5 border border-white/[0.08]">
              {sortedTracks.slice(0, 5).map((track, idx) => {
                const count = playCounts[track.id] || 0;
                return (
                  <div
                    key={track.id}
                    onClick={() => playTrack(track, sortedTracks)}
                    className="flex items-center justify-between p-2.5 rounded-xl hover:bg-white/[0.05] cursor-pointer transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-5 text-center text-xs font-mono font-bold text-slate-500">
                        #{idx + 1}
                      </span>
                      <img
                        src={track.artwork}
                        alt={track.title}
                        className="w-10 h-10 rounded-xl object-cover shadow-sm"
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-semibold text-white group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors truncate">
                          {track.title}
                        </span>
                        <span className="text-xs text-slate-400 truncate">{track.artist}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono text-[var(--aura-accent,#00e5ff)] font-semibold">
                        {count} plays
                      </span>
                      <div className="w-8 h-8 rounded-full bg-white/10 group-hover:bg-[var(--aura-accent,#00e5ff)] group-hover:text-black text-white flex items-center justify-center transition-all shadow-sm">
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section: Monthly Listening Summary */}
          {monthlySummaries.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-400" /> Monthly Listening Summary
                </h2>
                <span className="text-xs text-slate-400 font-mono">Aggregated chronology</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {monthlySummaries.map(([month, mins]) => (
                  <div
                    key={month}
                    className="p-4 rounded-2xl bg-[#121319] border border-white/[0.08] flex flex-col gap-1 shadow-sm"
                  >
                    <span className="text-xs font-semibold text-slate-300">{month}</span>
                    <span className="text-2xl font-black text-emerald-400">{mins}m</span>
                    <span className="text-[10px] text-slate-500">Recorded listening immersion</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ============================================================ */
        /* STANDARD TELEMETRY & HABITS                                  */
        /* ============================================================ */
        <div className="flex flex-col gap-8 animate-in fade-in duration-300">
          {/* Primary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Time */}
            <div className="p-5 rounded-3xl bg-[#121319] border border-white/[0.08] flex flex-col justify-between gap-3 shadow-lg">
              <div className="flex items-center justify-between text-aura-cyan">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Total Immersion
                </span>
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <span className="text-3xl font-black text-white">{totalMinutes}</span>
                <span className="text-xs text-slate-400 ml-1 font-mono">minutes</span>
              </div>
              <p className="text-[11px] text-slate-400">Cumulative listening sessions recorded</p>
            </div>

            {/* Listening Streak */}
            <div className="p-5 rounded-3xl bg-[#121319] border border-white/[0.08] flex flex-col justify-between gap-3 shadow-lg">
              <div className="flex items-center justify-between text-aura-amber">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Listening Streak
                </span>
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <span className="text-3xl font-black text-white">7</span>
                <span className="text-xs text-slate-400 ml-1 font-mono">days active</span>
              </div>
              <p className="text-[11px] text-slate-400">Uninterrupted sonic exploration</p>
            </div>

            {/* Top Genre */}
            <div className="p-5 rounded-3xl bg-[#121319] border border-white/[0.08] flex flex-col justify-between gap-3 shadow-lg">
              <div className="flex items-center justify-between text-aura-violet">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Top Territory
                </span>
                <Disc className="w-5 h-5" />
              </div>
              <div>
                <span className="text-2xl font-black text-white truncate block">
                  {sortedGenres[0]?.[0] || 'Synthwave'}
                </span>
                <span className="text-xs text-slate-400 font-mono">Dominant genre frequency</span>
              </div>
              <p className="text-[11px] text-slate-400">{sortedGenres[0]?.[1] || 19} tracks logged</p>
            </div>

            {/* Acoustic Entropy */}
            <div className="p-5 rounded-3xl bg-[#121319] border border-white/[0.08] flex flex-col justify-between gap-3 shadow-lg">
              <div className="flex items-center justify-between text-aura-emerald">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Diversity Index
                </span>
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <span className="text-3xl font-black text-white">94%</span>
                <span className="text-xs text-slate-400 ml-1 font-mono">high variance</span>
              </div>
              <p className="text-[11px] text-slate-400">Balanced across ambient, electronic & lo-fi</p>
            </div>
          </div>

          {/* Weekly Activity Breakdown Graph */}
          <div className="p-6 rounded-3xl bg-[#121319] border border-white/[0.08] flex flex-col gap-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
                <h3 className="text-base font-bold text-white">Past 7 Days Listening Activity</h3>
              </div>
              <span className="text-xs font-mono text-slate-400">Minutes per day</span>
            </div>

            <div className="grid grid-cols-7 gap-3 items-end h-40 pt-4 pb-2 border-b border-white/5">
              {dayEntries.map(([date, mins]) => {
                const heightPercent = Math.max(10, Math.min(100, (mins / maxDayMinutes) * 100));
                const dayLabel = new Date(date).toLocaleDateString(undefined, { weekday: 'short' });

                return (
                  <div key={date} className="flex flex-col items-center gap-2 h-full justify-end group">
                    <span className="text-[10px] font-mono text-[var(--aura-accent,#00e5ff)] font-semibold opacity-0 group-hover:opacity-100 transition-opacity">
                      {mins}m
                    </span>
                    <div
                      className="w-full max-w-[40px] bg-gradient-to-t from-purple-500 to-[var(--aura-accent,#00e5ff)] rounded-t-xl transition-all duration-500 group-hover:shadow-[0_0_15px_rgba(0,229,255,0.4)]"
                      style={{ height: `${heightPercent}%` }}
                    />
                    <span className="text-[10px] font-mono text-slate-400">{dayLabel}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Two Column: Top Genres Distribution & Most Played Tracks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Genre Distribution Bars */}
            <div className="p-6 rounded-3xl bg-[#121319] border border-white/[0.08] flex flex-col gap-4 shadow-xl">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <PieChart className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Harmonic Genre Distribution
              </h3>

              <div className="flex flex-col gap-3">
                {sortedGenres.map(([genre, count]) => {
                  const pct = Math.round((count / totalGenrePlays) * 100);
                  return (
                    <div key={genre} className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-200 font-semibold">{genre}</span>
                        <span className="text-[var(--aura-accent,#00e5ff)] font-mono">{pct}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[var(--aura-accent,#00e5ff)] to-purple-500 rounded-full transition-all duration-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Most Played Tracks */}
            <div className="p-6 rounded-3xl bg-[#121319] border border-white/[0.08] flex flex-col gap-4 shadow-xl">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Music className="w-4 h-4 text-purple-400" /> Heavy Rotation
              </h3>

              <div className="flex flex-col gap-2">
                {sortedTracks.slice(0, 5).map((track, idx) => {
                  const count = playCounts[track.id] || 0;
                  return (
                    <div
                      key={track.id}
                      onClick={() => playTrack(track, sortedTracks)}
                      className="flex items-center justify-between p-2 rounded-2xl hover:bg-white/5 cursor-pointer transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-5 text-center text-xs font-mono font-bold text-slate-500">
                          #{idx + 1}
                        </span>
                        <img
                          src={track.artwork}
                          alt={track.title}
                          className="w-10 h-10 rounded-xl object-cover"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="text-sm font-semibold text-white group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors truncate">
                            {track.title}
                          </span>
                          <span className="text-xs text-slate-400 truncate">{track.artist}</span>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-[var(--aura-accent,#00e5ff)] font-semibold">
                        {count} plays
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Multi-Language Listening Profile */}
          {topLanguages.length > 0 && (
            <div className="p-6 rounded-3xl bg-[#121319] border border-white/[0.08] flex flex-col gap-4 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Languages className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Multi-Language Listening Profile
                </h3>
                <span className="text-xs font-mono text-slate-400">Affinity Split</span>
              </div>
              <p className="text-xs text-slate-400 -mt-2">
                Regional and linguistic affinity weighted by completions, replays, and likes.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {topLanguages.map((l) => {
                  const totalScore = topLanguages.reduce((s, x) => s + (x.score || 1), 0) || 1;
                  const pct = Math.round(((l.score || 1) / totalScore) * 100);
                  return (
                    <div
                      key={l.language}
                      className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">{l.language}</span>
                        <span className="font-mono text-[var(--aura-accent,#00e5ff)] font-bold">{pct}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[var(--aura-accent,#00e5ff)] to-purple-500 rounded-full transition-all duration-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {l.playCount} {l.playCount === 1 ? 'play' : 'plays'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
