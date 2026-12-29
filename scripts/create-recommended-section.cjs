const fs = require('fs');

const content = `import React, { useState, useEffect } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { apiClient } from '../../services/apiClient';
import { Track } from '../../types/audio';
import { TrackArtwork } from '../common/TrackArtwork';
import {
  Sparkles,
  Play,
  Pause,
  ListPlus,
  RefreshCw,
  Music2,
  Check,
  Disc,
} from 'lucide-react';

interface RecommendedTracksSectionProps {
  onTrackSelect?: (track: Track) => void;
  className?: string;
  isCompact?: boolean;
}

export const RecommendedTracksSection: React.FC<RecommendedTracksSectionProps> = ({
  onTrackSelect,
  className = '',
  isCompact = false,
}) => {
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const playTrack = useAudioStore((state) => state.playTrack);
  const togglePlay = useAudioStore((state) => state.togglePlay);
  const addToQueue = useAudioStore((state) => state.addToQueue);

  const [recommendedTracks, setRecommendedTracks] = useState<Track[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [addedTrackId, setAddedTrackId] = useState<string | null>(null);

  const fetchRecommendations = async () => {
    if (!currentTrack) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const recs = await apiClient.getSimilarTracks(currentTrack.id, 8, currentTrack);
      setRecommendedTracks(recs);
    } catch (err) {
      console.warn('[RecommendedTracksSection] Error fetching similar tracks:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRecommendations();
  }, [currentTrack?.id]);

  const handlePlayRecommended = (track: Track, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (currentTrack?.id === track.id) {
      togglePlay();
    } else {
      if (onTrackSelect) {
        onTrackSelect(track);
      } else {
        playTrack(track, recommendedTracks);
      }
    }
  };

  const handleAddToQueue = (track: Track, e: React.MouseEvent) => {
    e.stopPropagation();
    addToQueue(track);
    setAddedTrackId(track.id);
    setTimeout(() => {
      setAddedTrackId(null);
    }, 1800);
  };

  const formatDuration = (sec?: number) => {
    if (!sec || isNaN(sec) || sec <= 0) return '3:20';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return \`\${m}:\${s.toString().padStart(2, '0')}\`;
  };

  return (
    <div className={\`w-full flex flex-col gap-3 select-none animate-in fade-in duration-300 \${className}\`}>
      {/* Header Banner */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
            style={{
              backgroundColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.15)',
              color: 'var(--aura-accent, #00e5ff)',
            }}
          >
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="flex flex-col min-w-0">
            <h2 className="text-sm font-bold text-white tracking-tight flex items-center gap-1.5">
              <span>Recommended Songs</span>
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {currentTrack ? \`Based on "\${currentTrack.title}"\` : 'Personalized for your taste'}
            </p>
          </div>
        </div>

        <button
          onClick={fetchRecommendations}
          disabled={isLoading}
          className="p-1.5 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white transition-all active:scale-90 disabled:opacity-50"
          title="Refresh Recommendations"
        >
          <RefreshCw className={\`w-3.5 h-3.5 \${isLoading ? 'animate-spin text-[var(--aura-accent,#00e5ff)]' : ''}\`} />
        </button>
      </div>

      {/* 1. Loading Skeleton */}
      {isLoading && recommendedTracks.length === 0 && (
        <div className="flex flex-col gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-14 rounded-2xl bg-white/[0.03] border border-white/[0.04] animate-pulse flex items-center px-3 gap-3"
            >
              <div className="w-10 h-10 rounded-xl bg-white/10 shrink-0" />
              <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                <div className="w-36 h-3 bg-white/10 rounded" />
                <div className="w-24 h-2 bg-white/5 rounded" />
              </div>
              <div className="w-8 h-8 rounded-full bg-white/5 shrink-0" />
            </div>
          ))}
        </div>
      )}

      {/* 2. Empty Fallback */}
      {!isLoading && recommendedTracks.length === 0 && (
        <div className="flex flex-col items-center justify-center p-8 rounded-2xl bg-white/[0.02] border border-white/[0.05] text-center gap-2">
          <Disc className="w-8 h-8 text-slate-500 opacity-60" />
          <p className="text-xs font-semibold text-slate-300">Finding more matches...</p>
          <p className="text-[10px] text-slate-400">Play more songs to build your sonic recommendation graph.</p>
        </div>
      )}

      {/* 3. Recommended Tracks List */}
      {recommendedTracks.length > 0 && (
        <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[420px] scrollbar-none pr-0.5">
          {recommendedTracks.map((track, idx) => {
            const isThisTrackActive = currentTrack?.id === track.id;
            const isJustAdded = addedTrackId === track.id;

            return (
              <div
                key={track.id}
                onClick={(e) => handlePlayRecommended(track, e)}
                className={\`group relative flex items-center justify-between p-2 rounded-2xl cursor-pointer transition-all border \${
                  isThisTrackActive
                    ? 'bg-[var(--aura-accent-glow,rgba(0,229,255,0.15))] border-[var(--aura-accent,#00e5ff)]/40 shadow-sm'
                    : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.04] hover:border-white/10'
                }\`}
              >
                {/* Left: Artwork + Title/Artist */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-[#141520] shrink-0 border border-white/10 shadow-sm">
                    <TrackArtwork
                      artworkUrl={track.artwork}
                      title={track.title}
                      artist={track.artist}
                      accentColor={track.accentColor}
                      className="w-full h-full object-cover select-none"
                    />

                    {/* Play/Pause Hover/Active Indicator */}
                    <div
                      className={\`absolute inset-0 bg-black/40 flex items-center justify-center transition-opacity \${
                        isThisTrackActive && isPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }\`}
                    >
                      {isThisTrackActive && isPlaying ? (
                        <Pause className="w-4 h-4 fill-white text-white" />
                      ) : (
                        <Play className="w-4 h-4 fill-white text-white ml-0.5" />
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col min-w-0 flex-1">
                    <span
                      className={\`text-xs font-semibold truncate leading-tight \${
                        isThisTrackActive ? 'text-[var(--aura-accent,#00e5ff)]' : 'text-white group-hover:text-white'
                      }\`}
                    >
                      {track.title}
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[11px] text-slate-400 truncate leading-tight">
                        {track.artist}
                      </span>
                      {track.isLossless || track.codec === 'FLAC' ? (
                        <span className="px-1 py-0.2 rounded text-[8px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/25 shrink-0">
                          LOSSLESS
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Right: Quick Actions */}
                <div className="flex items-center gap-1 shrink-0 ml-2" onClick={(e) => e.stopPropagation()}>
                  <span className="text-[10px] font-mono text-slate-400 hidden sm:inline mr-1">
                    {formatDuration(track.duration)}
                  </span>

                  {/* Add to Queue Button */}
                  <button
                    onClick={(e) => handleAddToQueue(track, e)}
                    className={\`p-2 rounded-xl transition-all active:scale-90 \${
                      isJustAdded
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                        : 'hover:bg-white/10 text-slate-400 hover:text-white'
                    }\`}
                    title={isJustAdded ? 'Added to Queue' : 'Add to Queue'}
                  >
                    {isJustAdded ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <ListPlus className="w-4 h-4" />
                    )}
                  </button>

                  {/* 1-Tap Play Button */}
                  <button
                    onClick={(e) => handlePlayRecommended(track, e)}
                    className="p-2 rounded-xl hover:bg-white/10 text-slate-300 hover:text-[var(--aura-accent,#00e5ff)] transition-all active:scale-90"
                    title="Play Track"
                  >
                    <Play className="w-4 h-4 fill-current stroke-none" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
`;

fs.writeFileSync('C:/Users/benos/Desktop/AURA-Mobile/src/components/player/RecommendedTracksSection.tsx', content, 'utf8');
console.log('Created RecommendedTracksSection.tsx');
