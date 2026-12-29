import React, { useEffect, useMemo, useState } from 'react';
import { useAnalyticsStore } from '../../stores/useAnalyticsStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { useRecommendationStore } from '../../stores/useRecommendationStore';
import { useUIStore } from '../../stores/useUIStore';
import { haptic } from '../../services/hapticService';
import { shareContent } from '../../platform';
import { Track } from '../../types/audio';
import {
  Activity,
  Award,
  BarChart3,
  Check,
  ChevronRight,
  Clock,
  Disc,
  Flame,
  Gauge,
  Languages,
  ListPlus,
  Music,
  Play,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react';

type DnaTab = 'overview' | 'rankings' | 'telemetry';

interface RadarAxis {
  label: string;
  value: number; // 0..100
}

const SonicRadarSvg: React.FC<{ axes: RadarAxis[] }> = ({ axes }) => {
  const cx = 110;
  const cy = 110;
  const maxR = 72;
  const n = axes.length;

  const pointAt = (index: number, ratio: number): [number, number] => {
    const angle = (Math.PI * 2 * index) / n - Math.PI / 2;
    return [cx + Math.cos(angle) * maxR * ratio, cy + Math.sin(angle) * maxR * ratio];
  };

  const ringLevels = [0.25, 0.5, 0.75, 1];
  const dataPoints = axes.map((a, i) => pointAt(i, Math.max(0.14, Math.min(1, a.value / 100))));
  const polygonStr = dataPoints.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

  return (
    <svg viewBox="0 0 220 220" className="w-full max-w-[210px] h-auto mx-auto select-none">
      {/* Concentric reference polygons */}
      {ringLevels.map((lvl) => {
        const pts = axes
          .map((_, i) => pointAt(i, lvl))
          .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
          .join(' ');
        return (
          <polygon
            key={lvl}
            points={pts}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={lvl === 1 ? '1.1' : '0.8'}
          />
        );
      })}

      {/* Radial spoke lines */}
      {axes.map((_, i) => {
        const [x, y] = pointAt(i, 1);
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={x}
            y2={y}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="0.8"
          />
        );
      })}

      {/* Data polygon */}
      <polygon
        points={polygonStr}
        fill="rgba(var(--aura-accent-rgb, 0, 229, 255), 0.16)"
        stroke="var(--aura-accent, #00e5ff)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />

      {/* Vertices & outer labels */}
      {axes.map((axis, i) => {
        const [dx, dy] = dataPoints[i];
        const [lx, ly] = pointAt(i, 1.24);
        const anchor = Math.abs(lx - cx) < 10 ? 'middle' : lx > cx ? 'start' : 'end';
        return (
          <g key={axis.label}>
            <circle
              cx={dx}
              cy={dy}
              r="3.2"
              fill="var(--aura-accent, #00e5ff)"
              stroke="#090a0f"
              strokeWidth="1.2"
            />
            <text
              x={lx}
              y={ly + 3}
              textAnchor={anchor}
              fill="rgba(226,232,240,0.78)"
              fontSize="9"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
              fontWeight="600"
            >
              {axis.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export const InsightsView: React.FC = () => {
  const openArtistView = useUIStore((state) => state.openArtistView);
  const setActiveView = useUIStore((state) => state.setActiveView);

  const totalMinutes = useAnalyticsStore((state) => state.totalMinutes);
  const totalListens = useAnalyticsStore((state) => state.totalListens);
  const completedListens = useAnalyticsStore((state) => state.completedListens);
  const skipCount = useAnalyticsStore((state) => state.skipCount);
  const replayCount = useAnalyticsStore((state) => state.replayCount);
  const streakDays = useAnalyticsStore((state) => state.streakDays);
  const diversityPercent = useAnalyticsStore((state) => state.diversityPercent);
  const avgBpm = useAnalyticsStore((state) => state.avgBpm);
  const bpmSummary = useAnalyticsStore((state) => state.bpmSummary);
  const dominantMood = useAnalyticsStore((state) => state.dominantMood);
  const hourlyActivity = useAnalyticsStore((state) => state.hourlyActivity);
  const playCounts = useAnalyticsStore((state) => state.playCounts);
  const genreCounts = useAnalyticsStore((state) => state.genreCounts);
  const artistStats = useAnalyticsStore((state) => state.artistStats);
  const dailyMinutes = useAnalyticsStore((state) => state.dailyMinutes);
  const trackCatalog = useAnalyticsStore((state) => state.trackCatalog);
  const loadHistory = useAnalyticsStore((state) => state.loadHistory);

  const allTracks = useLibraryStore((state) => state.allTracks);
  const likedTracks = useLibraryStore((state) => state.likedTracks);
  const createPlaylist = useLibraryStore((state) => state.createPlaylist);
  const addTrackToPlaylist = useLibraryStore((state) => state.addTrackToPlaylist);
  const downloads = useDownloadStore((state) => state.downloads);
  const history = useAudioStore((state) => state.history);
  const playTrack = useAudioStore((state) => state.playTrack);
  const topLanguages = useRecommendationStore((state) => state.topLanguages);

  const [activeTab, setActiveTab] = useState<DnaTab>('overview');
  const [savedMixSuccess, setSavedMixSuccess] = useState(false);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, history.length, likedTracks.length]);

  const activeTrackPool = useMemo(() => {
    const catalogList = Object.values(trackCatalog);
    return catalogList.length > 0 ? catalogList : history.length > 0 ? history : allTracks;
  }, [trackCatalog, history, allTracks]);

  const sortedTracks = useMemo(() => {
    return [...activeTrackPool].sort((a, b) => {
      const countA = playCounts[a.id] || 0;
      const countB = playCounts[b.id] || 0;
      if (countB !== countA) return countB - countA;
      const histIdxA = history.findIndex((h) => h.id === a.id);
      const histIdxB = history.findIndex((h) => h.id === b.id);
      if (histIdxA !== -1 && histIdxB !== -1) return histIdxA - histIdxB;
      if (histIdxA !== -1) return -1;
      if (histIdxB !== -1) return 1;
      return 0;
    });
  }, [activeTrackPool, playCounts, history]);

  const displayedArtists = useMemo(() => {
    return Object.values(artistStats)
      .filter((a) => a.plays > 0)
      .sort((a, b) => b.plays - a.plays || b.completed - a.completed)
      .slice(0, 8);
  }, [artistStats]);

  const totalArtistPlays = useMemo(
    () => displayedArtists.reduce((sum, a) => sum + a.plays, 0) || 1,
    [displayedArtists]
  );

  const uniqueArtistsCount = useMemo(
    () =>
      new Set(
        [...Object.keys(artistStats), ...history.map((t) => t.artist), ...likedTracks.map((t) => t.artist)].filter(
          Boolean
        )
      ).size,
    [artistStats, history, likedTracks]
  );

  const sortedGenres = useMemo(
    () => Object.entries(genreCounts).sort((a, b) => b[1] - a[1]),
    [genreCounts]
  );
  const totalGenrePlays = useMemo(
    () => sortedGenres.reduce((acc, curr) => acc + curr[1], 0) || 1,
    [sortedGenres]
  );

  const topArtist = displayedArtists[0];
  const signatureTrack: Track | undefined = sortedTracks[0];
  const topGenreLabel = sortedGenres[0]?.[0] || (topLanguages[0] ? `${topLanguages[0].language} Music` : 'Discovering');
  const topGenrePlaysCount = sortedGenres[0]?.[1] || totalListens;
  const completionRate = totalListens > 0 ? Math.min(100, Math.round((completedListens / totalListens) * 100)) : 0;

  const archetype = useMemo(() => {
    if (avgBpm && avgBpm >= 118) {
      return {
        title: 'Kinetic Groove Chaser',
        summary: `Driven by high-energy ${avgBpm} BPM rhythms and punchy hooks.`,
      };
    }
    if (completedListens >= 8 && completionRate >= 55) {
      return {
        title: 'Deep Album Immersionist',
        summary: 'Prefers full dynamic arrangements with minimal mid-track skipping.',
      };
    }
    if (diversityPercent >= 65) {
      return {
        title: 'Eclectic Sound Explorer',
        summary: 'Spans languages, soundtracks, and genres with high rotational breadth.',
      };
    }
    if (downloads.length >= 10) {
      return {
        title: 'Curated Library Archivist',
        summary: 'Builds an offline-ready personal rotation centered on high-fidelity favourites.',
      };
    }
    return {
      title: 'Precision Listener',
      summary: 'Your profile calibrates live across every track, artist, and session you play.',
    };
  }, [avgBpm, completedListens, completionRate, diversityPercent, downloads.length]);

  // 5-axis Sonic DNA Radar metrics (all 0..100 from real user metrics)
  const radarAxes: RadarAxis[] = useMemo(() => {
    const tempoScore = avgBpm ? Math.min(100, Math.max(20, Math.round(((avgBpm - 60) / 100) * 100))) : 55;
    const depthScore = totalListens > 0 ? Math.max(22, completionRate || Math.min(85, Math.round((totalMinutes / Math.max(1, totalListens * 3)) * 100))) : 25;
    const replayScore =
      totalListens > 0
        ? Math.min(100, Math.max(20, Math.round(((replayCount * 3 + likedTracks.length) / Math.max(4, totalListens)) * 85)))
        : 20;
    const curationScore = Math.min(100, Math.max(18, Math.round(((likedTracks.length + downloads.length) / 35) * 100)));
    return [
      { label: 'Diversity', value: diversityPercent || 20 },
      { label: 'Tempo', value: tempoScore },
      { label: 'Depth', value: depthScore },
      { label: 'Replay', value: replayScore },
      { label: 'Curation', value: curationScore },
    ];
  }, [avgBpm, completionRate, diversityPercent, downloads.length, likedTracks.length, replayCount, totalListens, totalMinutes]);

  // 4 Time-of-Day windows computed from 24h listening bins
  const timeWindows = useMemo(() => {
    const sumRange = (hrs: number[]) => hrs.reduce((s, h) => s + (hourlyActivity[h] || 0), 0);
    const windows = [
      { label: 'Morning', span: '05–11h', count: sumRange([5, 6, 7, 8, 9, 10, 11]) },
      { label: 'Afternoon', span: '12–16h', count: sumRange([12, 13, 14, 15, 16]) },
      { label: 'Evening', span: '17–21h', count: sumRange([17, 18, 19, 20, 21]) },
      { label: 'Late Night', span: '22–04h', count: sumRange([22, 23, 0, 1, 2, 3, 4]) },
    ];
    const peak = Math.max(...windows.map((w) => w.count), 1);
    return windows.map((w) => ({ ...w, pct: Math.round((w.count / peak) * 100) }));
  }, [hourlyActivity]);

  const peakHour = useMemo(() => {
    let bestHour = 0;
    let bestVal = -1;
    hourlyActivity.forEach((v, idx) => {
      if (v > bestVal) {
        bestVal = v;
        bestHour = idx;
      }
    });
    if (bestVal <= 0) return null;
    return `${String(bestHour).padStart(2, '0')}:00`;
  }, [hourlyActivity]);

  const dayEntries = useMemo(
    () => Object.entries(dailyMinutes).sort(([a], [b]) => a.localeCompare(b)).slice(-7),
    [dailyMinutes]
  );
  const maxDayMinutes = useMemo(() => Math.max(...dayEntries.map((d) => d[1]), 10), [dayEntries]);
  const maxHourly = useMemo(() => Math.max(...hourlyActivity, 1), [hourlyActivity]);

  const handlePlayDnaMix = () => {
    const mix = sortedTracks.slice(0, 20);
    if (mix.length === 0) return;
    haptic.impactMedium();
    playTrack(mix[0], mix);
  };

  const handleSaveDnaPlaylist = async () => {
    const mix = sortedTracks.slice(0, 20);
    if (mix.length === 0 || savedMixSuccess) return;
    haptic.notificationSuccess();
    const pl = await createPlaylist(
      `Music DNA • ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
      `${archetype.title} • Generated from your top ${mix.length} plays`
    );
    for (const trk of mix) {
      await addTrackToPlaylist(pl.id, trk.id);
    }
    setSavedMixSuccess(true);
    setTimeout(() => setSavedMixSuccess(false), 3000);
  };

  const handleShareDna = async () => {
    haptic.impactLight();
    const topArtStr = topArtist ? `${topArtist.name} (${topArtist.plays} plays)` : 'Discovering';
    const topTrkStr = signatureTrack ? `${signatureTrack.title} — ${signatureTrack.artist}` : 'Building rotation';
    await shareContent({
      title: 'My AURA Music DNA',
      text: `AURA Music DNA: ${archetype.title} | ${totalMinutes} mins listened | Top Artist: ${topArtStr} | Top Track: ${topTrkStr}${avgBpm ? ` | Avg ${avgBpm} BPM` : ''}`,
    });
  };

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-5 pb-32 animate-in fade-in duration-300">
      {/* Studio Segmented Navigation + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-3 p-1 rounded-xl bg-[#101218] border border-white/[0.08] w-full sm:w-auto">
          {(
            [
              { id: 'overview', label: 'Overview', icon: Activity },
              { id: 'rankings', label: 'Rankings', icon: Award },
              { id: 'telemetry', label: 'Telemetry', icon: BarChart3 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  haptic.selection();
                  setActiveTab(tab.id);
                }}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all active:scale-95 whitespace-nowrap ${
                  active
                    ? 'bg-white text-black shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Action Strip */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={handlePlayDnaMix}
            disabled={sortedTracks.length === 0}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--aura-accent,#00e5ff)] text-black font-bold text-xs shadow-sm active:scale-95 transition-all disabled:opacity-40 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Play Top Mix</span>
          </button>

          <button
            onClick={handleSaveDnaPlaylist}
            disabled={sortedTracks.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#12141c] hover:bg-[#191c27] border border-white/[0.1] text-xs font-semibold text-slate-200 active:scale-95 transition-all disabled:opacity-40 whitespace-nowrap"
            title="Save your top tracks as a playlist"
          >
            {savedMixSuccess ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">Saved</span>
              </>
            ) : (
              <>
                <ListPlus className="w-3.5 h-3.5 text-slate-300" />
                <span>Save Mix</span>
              </>
            )}
          </button>

          <button
            onClick={handleShareDna}
            className="p-2 rounded-xl bg-[#12141c] hover:bg-[#191c27] border border-white/[0.1] text-slate-300 hover:text-white active:scale-95 transition-all"
            aria-label="Share Music DNA"
            title="Share Music DNA"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: OVERVIEW (IDENTITY + SONIC RADAR + SIGNATURE HIGHLIGHTS)   */}
      {/* ================================================================= */}
      {activeTab === 'overview' && (
        <div className="flex flex-col gap-4 animate-in fade-in duration-200">
          {/* Executive Profile Card */}
          <section className="rounded-2xl bg-[#0e1017] border border-white/[0.08] overflow-hidden">
            <div className="p-5 sm:p-6 flex flex-col gap-3 border-b border-white/[0.06]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.18em] text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--aura-accent,#00e5ff)]" />
                  Music DNA • Live Analytics
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] text-slate-300">
                  {dominantMood ? `${dominantMood} Focus` : topGenreLabel}
                </span>
              </div>

              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {archetype.title}
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                  {archetype.summary}
                </p>
              </div>
            </div>

            {/* Clean 4-Column Tabular Hairline Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06]">
              <div className="p-4 flex flex-col gap-0.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Time Listened</span>
                <span className="text-xl font-bold font-mono tabular-nums text-white">{totalMinutes}m</span>
                <span className="text-[11px] text-slate-400">{(totalMinutes / 60).toFixed(1)} hrs total</span>
              </div>
              <div className="p-4 flex flex-col gap-0.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Track Plays</span>
                <span className="text-xl font-bold font-mono tabular-nums text-white">{totalListens}</span>
                <span className="text-[11px] text-slate-400">{likedTracks.length} liked tracks</span>
              </div>
              <div className="p-4 flex flex-col gap-0.5 border-r border-white/[0.06] sm:border-r-0">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Artists</span>
                <span className="text-xl font-bold font-mono tabular-nums text-white">{uniqueArtistsCount}</span>
                <span className="text-[11px] text-slate-400">{diversityPercent}% diversity</span>
              </div>
              <div className="p-4 flex flex-col gap-0.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Active Streak</span>
                <span className="text-xl font-bold font-mono tabular-nums text-[var(--aura-accent,#00e5ff)]">
                  {streakDays}d
                </span>
                <span className="text-[11px] text-slate-400">
                  {avgBpm ? `${avgBpm} BPM avg` : `${downloads.length} offline`}
                </span>
              </div>
            </div>
          </section>

          {/* Acoustic Fingerprint Radar + Metrics Grid */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 rounded-2xl bg-[#0e1017] border border-white/[0.08] p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white tracking-tight">Acoustic Profile</h2>
                  <p className="text-[11px] text-slate-400">5-axis behavioral & tonal fingerprint</p>
                </div>
                <span className="text-[10px] font-mono text-[var(--aura-accent,#00e5ff)] bg-[var(--aura-accent,#00e5ff)]/10 border border-[var(--aura-accent,#00e5ff)]/25 px-2 py-0.5 rounded-md">
                  LIVE VECTOR
                </span>
              </div>

              <SonicRadarSvg axes={radarAxes} />

              <div className="grid grid-cols-5 gap-1.5 pt-2 border-t border-white/[0.06] text-center">
                {radarAxes.map((a) => (
                  <div key={a.label} className="flex flex-col">
                    <span className="text-xs font-bold font-mono tabular-nums text-white">{a.value}</span>
                    <span className="text-[9px] text-slate-500 uppercase tracking-wide">{a.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Column: Top Artist + Signature Track + Replay Entry */}
            <div className="lg:col-span-6 flex flex-col gap-4">
              {/* Top Artist Spotlight */}
              <div
                onClick={() =>
                  topArtist &&
                  openArtistView(`artist_${encodeURIComponent(topArtist.name)}__${encodeURIComponent(topArtist.name)}`)
                }
                className="rounded-2xl bg-[#0e1017] border border-white/[0.08] hover:border-white/20 p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#151822] border border-white/10 shrink-0 flex items-center justify-center">
                    {topArtist?.avatar ? (
                      <img src={topArtist.avatar} alt={topArtist.name} className="w-full h-full object-cover" />
                    ) : (
                      <Users className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                      #1 Top Artist
                    </span>
                    <h3 className="text-base font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                      {topArtist?.name || 'No plays recorded yet'}
                    </h3>
                    <span className="text-xs font-mono text-slate-400">
                      {topArtist ? `${topArtist.plays} plays • ${Math.round((topArtist.plays / totalArtistPlays) * 100)}% of rotation` : 'Play tracks to rank artists'}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-white shrink-0" />
              </div>

              {/* #1 Track Card */}
              <div
                onClick={() => signatureTrack && playTrack(signatureTrack, sortedTracks)}
                className="rounded-2xl bg-[#0e1017] border border-white/[0.08] hover:border-white/20 p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#151822] border border-white/10 shrink-0 flex items-center justify-center">
                    {signatureTrack?.artwork ? (
                      <img src={signatureTrack.artwork} alt={signatureTrack.title} className="w-full h-full object-cover" />
                    ) : (
                      <Music className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                      Signature Track
                    </span>
                    <h3 className="text-base font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                      {signatureTrack?.title || 'No tracks in rotation'}
                    </h3>
                    <span className="text-xs text-slate-400 truncate block">
                      {signatureTrack
                        ? `${signatureTrack.artist} • ${playCounts[signatureTrack.id] || 1} plays`
                        : 'Search or browse to listen'}
                    </span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-full bg-white/[0.08] group-hover:bg-[var(--aura-accent,#00e5ff)] group-hover:text-black text-white flex items-center justify-center shrink-0 transition-colors">
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </div>
              </div>

              {/* Editorial Minimalist Story Recap Trigger */}
              <button
                onClick={() => {
                  haptic.impactMedium();
                  useUIStore.getState().setRewindOpen(true);
                }}
                className="rounded-2xl bg-[#121520] hover:bg-[#161a28] border border-white/[0.08] p-4 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[var(--aura-accent,#00e5ff)]/10 border border-[var(--aura-accent,#00e5ff)]/25 flex items-center justify-center text-[var(--aura-accent,#00e5ff)] shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-white block">Launch AURA Rewind Story</span>
                    <span className="text-[11px] text-slate-400 truncate block">
                      Interactive slide recap of your real rotation & hours
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-white shrink-0" />
              </button>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: RANKINGS (ARTIST SHARE LEADERBOARD + TOP TRACKS)           */}
      {/* ================================================================= */}
      {activeTab === 'rankings' && (
        <div className="flex flex-col gap-5 animate-in fade-in duration-200">
          {/* Top Artists Leaderboard */}
          <section className="rounded-2xl bg-[#0e1017] border border-white/[0.08] p-4 sm:p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-white tracking-tight">Artist Rotation Share</h2>
                <p className="text-[11px] text-slate-400">Weighted by logged plays and track completions</p>
              </div>
              <span className="text-[11px] font-mono text-slate-400">{displayedArtists.length} ranked</span>
            </div>

            {displayedArtists.length > 0 ? (
              <div className="flex flex-col divide-y divide-white/[0.06]">
                {displayedArtists.map((art, idx) => {
                  const sharePct = Math.round((art.plays / totalArtistPlays) * 100);
                  return (
                    <div
                      key={art.name}
                      onClick={() => openArtistView(`artist_${encodeURIComponent(art.name)}__${encodeURIComponent(art.name)}`)}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.02] rounded-xl px-1.5 transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="w-6 text-xs font-mono font-bold text-slate-500 tabular-nums shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="w-11 h-11 rounded-full overflow-hidden bg-[#151822] border border-white/10 shrink-0 flex items-center justify-center">
                          {art.avatar ? (
                            <img src={art.avatar} alt={art.name} className="w-full h-full object-cover" />
                          ) : (
                            <span className="font-bold text-sm text-slate-300">{art.name.charAt(0)}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                              {art.name}
                            </span>
                            <span className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
                              {art.plays} {art.plays === 1 ? 'play' : 'plays'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-1.5">
                            <div className="flex-1 h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[var(--aura-accent,#00e5ff)] transition-all duration-500"
                                style={{ width: `${Math.max(6, sharePct)}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-mono tabular-nums text-slate-500 w-8 text-right">
                              {sharePct}%
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">
                No artist telemetry yet. Play tracks to populate your rotation breakdown.
              </div>
            )}
          </section>

          {/* Heavy Rotation Track Chart */}
          <section className="rounded-2xl bg-[#0e1017] border border-white/[0.08] p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-white tracking-tight">Heavy Rotation</h2>
                <p className="text-[11px] text-slate-400">Top played tracks across your sessions</p>
              </div>
              <button
                onClick={() => setActiveView('library')}
                className="text-[11px] font-mono text-[var(--aura-accent,#00e5ff)] hover:underline"
              >
                Library →
              </button>
            </div>

            {sortedTracks.length > 0 ? (
              <div className="flex flex-col divide-y divide-white/[0.05]">
                {sortedTracks.slice(0, 10).map((track, idx) => {
                  const count = playCounts[track.id] || 1;
                  return (
                    <div
                      key={track.id}
                      onClick={() => playTrack(track, sortedTracks)}
                      className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.03] rounded-xl px-1.5 transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-xs font-mono font-bold text-slate-500 tabular-nums shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#151822] border border-white/10 shrink-0 flex items-center justify-center">
                          {track.artwork ? (
                            <img src={track.artwork} alt={track.title} className="w-full h-full object-cover" />
                          ) : (
                            <Music className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-sm font-semibold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                            {track.title}
                          </span>
                          <span className="text-xs text-slate-400 truncate">
                            {track.artist}
                            {track.bpm ? ` • ${track.bpm} BPM` : ''}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-xs font-mono tabular-nums text-slate-300">{count}×</span>
                        <div className="w-8 h-8 rounded-full bg-white/[0.06] group-hover:bg-[var(--aura-accent,#00e5ff)] group-hover:text-black text-white flex items-center justify-center transition-colors">
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">No track plays recorded yet.</div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: TELEMETRY (STUDIO CLOCK, 7-DAY HISTOGRAM, GENRE & LANG)    */}
      {/* ================================================================= */}
      {activeTab === 'telemetry' && (
        <div className="flex flex-col gap-5 animate-in fade-in duration-200">
          {/* Precision KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col gap-1">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[10px] font-mono uppercase tracking-wider">Streak</span>
                <Flame className="w-4 h-4 text-amber-400" />
              </div>
              <span className="text-2xl font-bold font-mono tabular-nums text-white">
                {streakDays} {streakDays === 1 ? 'day' : 'days'}
              </span>
              <span className="text-[11px] text-slate-500">{totalMinutes}m cumulative</span>
            </div>

            <div className="p-4 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col gap-1">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[10px] font-mono uppercase tracking-wider">Tempo Window</span>
                <Gauge className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
              </div>
              <span className="text-2xl font-bold font-mono tabular-nums text-white">
                {bpmSummary ? `${bpmSummary.avg} BPM` : '—'}
              </span>
              <span className="text-[11px] text-slate-500">
                {bpmSummary ? `Range ${bpmSummary.min}–${bpmSummary.max} BPM` : 'Collecting track tempo'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col gap-1">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[10px] font-mono uppercase tracking-wider">Completion</span>
                <Disc className="w-4 h-4 text-emerald-400" />
              </div>
              <span className="text-2xl font-bold font-mono tabular-nums text-white">{completionRate}%</span>
              <span className="text-[11px] text-slate-500">
                {completedListens} full • {skipCount} skips
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#0e1017] border border-white/[0.08] flex flex-col gap-1">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[10px] font-mono uppercase tracking-wider">Top Territory</span>
                <Music className="w-4 h-4 text-slate-300" />
              </div>
              <span className="text-lg font-bold text-white truncate">{topGenreLabel}</span>
              <span className="text-[11px] text-slate-500">{topGenrePlaysCount} logged plays</span>
            </div>
          </div>

          {/* 24-Hour Time-of-Day Listening Clock */}
          <section className="rounded-2xl bg-[#0e1017] border border-white/[0.08] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
                <div>
                  <h3 className="text-sm font-bold text-white">Circadian Listening Rhythm</h3>
                  <p className="text-[11px] text-slate-400">24-hour distribution of active sessions</p>
                </div>
              </div>
              {peakHour && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] text-slate-300">
                  Peak {peakHour}
                </span>
              )}
            </div>

            {/* 24-bar hourly waveform */}
            <div className="flex items-end gap-1 h-16 pt-2 border-b border-white/[0.06] pb-1.5">
              {hourlyActivity.map((count, hour) => {
                const hPct = count > 0 ? Math.max(18, Math.round((count / maxHourly) * 100)) : 8;
                return (
                  <div
                    key={hour}
                    title={`${String(hour).padStart(2, '0')}:00 — ${count} plays`}
                    className={`flex-1 rounded-t-sm transition-all ${
                      count > 0 ? 'bg-[var(--aura-accent,#00e5ff)]' : 'bg-white/[0.07]'
                    }`}
                    style={{ height: `${hPct}%` }}
                  />
                );
              })}
            </div>
            <div className="flex justify-between text-[9px] font-mono text-slate-500 -mt-2">
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>23:00</span>
            </div>

            {/* 4 Daypart summaries */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              {timeWindows.map((w) => (
                <div key={w.label} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{w.label}</span>
                    <span className="text-[10px] font-mono text-slate-500">{w.span}</span>
                  </div>
                  <div className="w-full h-1 rounded-full bg-white/[0.08] overflow-hidden mt-1">
                    <div
                      className="h-full bg-[var(--aura-accent,#00e5ff)] rounded-full"
                      style={{ width: `${Math.max(4, w.pct)}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">{w.count} plays</span>
                </div>
              ))}
            </div>
          </section>

          {/* Past 7 Days Listening Time */}
          <section className="rounded-2xl bg-[#0e1017] border border-white/[0.08] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">7-Day Listening Activity</h3>
              <span className="text-[11px] font-mono text-slate-400">Minutes / day</span>
            </div>

            <div className="grid grid-cols-7 gap-2.5 items-end h-36 pt-4 pb-2 border-b border-white/[0.06]">
              {dayEntries.map(([date, mins]) => {
                const heightPercent = mins > 0 ? Math.max(14, Math.min(100, (mins / maxDayMinutes) * 100)) : 6;
                const dayLabel = new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' });
                return (
                  <div key={date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[10px] font-mono tabular-nums text-slate-400">
                      {mins > 0 ? `${mins}m` : ''}
                    </span>
                    <div
                      className={`w-full max-w-[36px] rounded-t-lg transition-all duration-500 ${
                        mins > 0 ? 'bg-[var(--aura-accent,#00e5ff)]' : 'bg-white/[0.08]'
                      }`}
                      style={{ height: `${heightPercent}%` }}
                    />
                    <span className="text-[10px] font-mono text-slate-400">{dayLabel}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Genre & Language Affinity Split */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-2xl bg-[#0e1017] border border-white/[0.08] p-5 flex flex-col gap-3.5">
              <h3 className="text-sm font-bold text-white">Genre & Territory Split</h3>
              {sortedGenres.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {sortedGenres.slice(0, 6).map(([genre, count]) => {
                    const pct = Math.round((count / totalGenrePlays) * 100);
                    return (
                      <div key={genre} className="flex flex-col gap-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-200 font-medium truncate pr-2">{genre}</span>
                          <span className="font-mono tabular-nums text-slate-400">{pct}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full bg-[var(--aura-accent,#00e5ff)] rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <span className="text-xs text-slate-500">Collecting genre telemetry...</span>
              )}
            </section>

            <section className="rounded-2xl bg-[#0e1017] border border-white/[0.08] p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Languages className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Language DNA
                </h3>
                <span className="text-[10px] font-mono text-slate-500">Weighted</span>
              </div>
              {topLanguages.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {topLanguages.map((l) => {
                    const totalScore = topLanguages.reduce((s, x) => s + (x.score || 1), 0) || 1;
                    const pct = Math.round(((l.score || 1) / totalScore) * 100);
                    return (
                      <div key={l.language} className="flex flex-col gap-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-200 font-medium">{l.language}</span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {pct}% ({l.playCount})
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full bg-[var(--aura-accent,#00e5ff)] rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <span className="text-xs text-slate-500">Play tracks across languages to populate affinity.</span>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
