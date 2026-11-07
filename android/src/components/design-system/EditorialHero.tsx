import React from 'react';
import { Play, Sparkles, Heart } from 'lucide-react';
import { Track } from '../../types/audio';
import { getOptimizedArtworkUrl } from '../../utils/artworkHelper';

export interface EditorialHeroProps {
  track: Track;
  eyebrow?: string;
  curatorNote?: string;
  onPlay: (track: Track) => void;
  onOpenDetails?: (track: Track) => void;
  isFavorite?: boolean;
  onToggleFavorite?: (track: Track) => void;
}

export const EditorialHero: React.FC<EditorialHeroProps> = ({
  track,
  eyebrow = 'FEATURED DISCOVERY',
  curatorNote = 'Handpicked recommendation matched to your acoustic taste profile.',
  onPlay,
  onOpenDetails,
  isFavorite = false,
  onToggleFavorite,
}) => {
  const artworkUrl = getOptimizedArtworkUrl(track.artworkUrl || track.artwork);

  return (
    <div className="relative w-full overflow-hidden rounded-3xl bg-[#11131a] border border-white/[0.08] shadow-[0_20px_50px_-15px_rgba(0,0,0,0.85)] group mb-6">
      {/* Background artwork with subtle zoom and heavy atmospheric blur */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        {artworkUrl ? (
          <img
            src={artworkUrl}
            alt={track.title}
            className="w-full h-full object-cover object-center scale-110 blur-xl opacity-35 brightness-75 transition-transform duration-1000 group-hover:scale-115"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-violet-900/40 via-[#10121a] to-cyan-950/40" />
        )}
        {/* Layered directional dark gradients for seamless text contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0c0d12] via-[#0c0d12]/85 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0c0d12]/95 via-[#0c0d12]/60 to-transparent" />
      </div>

      {/* Content Layer */}
      <div className="relative z-10 p-5 md:p-6 flex flex-col md:flex-row items-center gap-5">
        {/* Crisp foreground album art */}
        <div
          onClick={() => onOpenDetails?.(track)}
          className="relative shrink-0 w-36 h-36 sm:w-44 sm:h-44 rounded-2xl overflow-hidden shadow-[0_12px_32px_-8px_rgba(0,0,0,0.9)] border border-white/[0.12] cursor-pointer group/art"
        >
          {artworkUrl ? (
            <img
              src={artworkUrl}
              alt={track.title}
              className="w-full h-full object-cover transition-transform duration-500 group-hover/art:scale-105"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-violet-950/60 text-violet-400">
              <Sparkles className="w-10 h-10" />
            </div>
          )}
          <div className="absolute inset-0 bg-black/20 opacity-0 group-hover/art:opacity-100 transition-opacity flex items-center justify-center">
            <div className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center shadow-lg">
              <Play className="w-5 h-5 fill-black ml-0.5" />
            </div>
          </div>
        </div>

        {/* Text & Action Metadata */}
        <div className="flex-1 min-w-0 text-center md:text-left">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/20 border border-violet-500/30 text-[10px] font-bold tracking-widest text-violet-300 uppercase mb-2">
            <Sparkles className="w-3 h-3 text-cyan-400" />
            <span>{eyebrow}</span>
          </div>

          <h1
            onClick={() => onOpenDetails?.(track)}
            className="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug line-clamp-1 cursor-pointer hover:underline"
          >
            {track.title}
          </h1>

          <p className="text-sm font-medium text-slate-300 line-clamp-1 mt-0.5">
            {track.artist} {track.album ? `• ${track.album}` : ''}
          </p>

          <p className="text-xs text-slate-400 line-clamp-2 mt-2 font-normal leading-relaxed">
            {curatorNote}
          </p>

          {/* Action Row */}
          <div className="flex items-center justify-center md:justify-start gap-3 mt-4 pt-1">
            <button
              onClick={() => onPlay(track)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-black font-bold text-xs sm:text-sm hover:bg-slate-100 active:scale-95 transition-all shadow-lg"
            >
              <Play className="w-4 h-4 fill-black" />
              <span>Play Now</span>
            </button>

            {onToggleFavorite && (
              <button
                onClick={() => onToggleFavorite(track)}
                className={`p-2.5 rounded-full border transition-all active:scale-90 ${
                  isFavorite
                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                    : 'bg-white/[0.06] border-white/[0.12] text-slate-300 hover:text-white'
                }`}
                title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-400' : ''}`} />
              </button>
            )}

            {onOpenDetails && (
              <button
                onClick={() => onOpenDetails(track)}
                className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-slate-300 hover:text-white active:scale-95 transition-all"
              >
                Details
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
