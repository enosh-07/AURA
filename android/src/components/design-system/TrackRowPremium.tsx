import React from 'react';
import { Play, Heart, MoreVertical } from 'lucide-react';
import { Track } from '../../types/audio';
import { getOptimizedArtworkUrl } from '../../utils/artworkHelper';

export interface TrackRowPremiumProps {
  track: Track;
  index?: number;
  isCurrentTrack?: boolean;
  isPlaying?: boolean;
  isFavorite?: boolean;
  onPlay: (track: Track) => void;
  onToggleFavorite?: (track: Track) => void;
  onOpenOptions?: (track: Track) => void;
  showArtwork?: boolean;
  showIndex?: boolean;
  className?: string;
}

export const TrackRowPremium: React.FC<TrackRowPremiumProps> = ({
  track,
  index,
  isCurrentTrack = false,
  isPlaying = false,
  isFavorite = false,
  onPlay,
  onToggleFavorite,
  onOpenOptions,
  showArtwork = true,
  showIndex = false,
  className = '',
}) => {
  const artworkUrl = getOptimizedArtworkUrl(track.artworkUrl || track.artwork);

  const formatDuration = (seconds?: number): string => {
    if (!seconds || isNaN(seconds) || seconds <= 0) return '--:--';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div
      onClick={() => onPlay(track)}
      className={`group flex items-center justify-between p-2.5 rounded-xl transition-all duration-150 cursor-pointer select-none active:scale-[0.99] ${
        isCurrentTrack
          ? 'bg-violet-500/10 border border-violet-500/25 shadow-sm'
          : 'hover:bg-white/[0.04] border border-transparent'
      } ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1 pr-2">
        {/* Track Index or Playing Animation */}
        {showIndex && (
          <div className="w-5 text-center shrink-0">
            {isCurrentTrack && isPlaying ? (
              <div className="aura-playing-bars justify-center">
                <span className="aura-playing-bar" />
                <span className="aura-playing-bar" />
                <span className="aura-playing-bar" />
              </div>
            ) : (
              <span
                className={`text-xs font-semibold ${
                  isCurrentTrack ? 'text-violet-400 font-bold' : 'text-slate-500'
                }`}
              >
                {index !== undefined ? index + 1 : ''}
              </span>
            )}
          </div>
        )}

        {/* Artwork Thumbnail */}
        {showArtwork && (
          <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-[#161720] border border-white/[0.08] shadow-sm">
            {artworkUrl ? (
              <img
                src={artworkUrl}
                alt={track.title}
                className="w-full h-full object-cover"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-violet-950/40 text-violet-400">
                <Play className="w-4 h-4 fill-violet-400" />
              </div>
            )}
            {isCurrentTrack && isPlaying && !showIndex && (
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                <div className="aura-playing-bars">
                  <span className="aura-playing-bar" />
                  <span className="aura-playing-bar" />
                  <span className="aura-playing-bar" />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Title, Artist, and Badges */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h4
              className={`text-sm font-semibold truncate leading-tight ${
                isCurrentTrack ? 'text-violet-300 font-bold' : 'text-white'
              }`}
            >
              {track.title}
            </h4>
            {track.isLossless && (
              <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30 uppercase tracking-tighter shrink-0">
                FLAC
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 truncate mt-0.5 font-normal">
            {track.artist}
            {track.album ? ` • ${track.album}` : ''}
          </p>
        </div>
      </div>

      {/* Right Actions: Duration, Favorite, More */}
      <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
        <span className="text-xs font-medium text-slate-500 mr-1 hidden sm:inline-block">
          {formatDuration(track.duration)}
        </span>

        {onToggleFavorite && (
          <button
            onClick={() => onToggleFavorite(track)}
            className={`p-1.5 rounded-full transition-colors active:scale-90 ${
              isFavorite
                ? 'text-rose-400'
                : 'text-slate-500 hover:text-slate-300 opacity-60 hover:opacity-100'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-400' : ''}`} />
          </button>
        )}

        {onOpenOptions && (
          <button
            onClick={() => onOpenOptions(track)}
            className="p-1.5 text-slate-500 hover:text-white rounded-full hover:bg-white/[0.08] active:scale-90 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
