import React, { useState, useEffect } from 'react';
import { Heart, MoreHorizontal, Disc, ChevronDown, Sparkles } from 'lucide-react';
import { Track } from '../../types/audio';
import { generateAuraPlaceholder } from '../../utils/artworkHelper';
import { useAudioStore } from '../../stores/useAudioStore';
import { useTrackPresentation } from '../../hooks/useTrackPresentation';
import { haptic } from '../../services/hapticService';

interface CompactIntegratedCardProps {
  currentTrack: Track;
  isPlaying: boolean;
  highResArtwork: string;
  palettePrimary: string;
  isLiked: boolean;
  onToggleLike: (track: Track) => void;
  onOpenMoreMenu: () => void;
  onOpenArtistView: (artistToken: string) => void;
  onScrollToLyrics: () => void;
  onOpenQualityPanel?: () => void;
}

export const CompactIntegratedCard: React.FC<CompactIntegratedCardProps> = ({
  currentTrack,
  isPlaying,
  highResArtwork,
  palettePrimary,
  isLiked,
  onToggleLike,
  onOpenMoreMenu,
  onOpenArtistView,
  onScrollToLyrics,
  onOpenQualityPanel,
}) => {
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const currentTime = useAudioStore((state) => state.currentTime);
  const lyricsState = useAudioStore((state) => state.lyricsState);
  const { qualityBadgeLabel, artistToken } = useTrackPresentation();

  useEffect(() => {
    setIsImageLoaded(false);
  }, [currentTrack.id, currentTrack.artwork]);

  const handleArtistClick = () => {
    haptic.selection();
    onOpenArtistView(artistToken);
  };

  // Find current synced lyric snippet line
  const lines = lyricsState.lines || [];
  const currentMode = lyricsState.lyricsMode || 'translated';
  let currentSnippetLine = '';
  let nextSnippetLine = '';

  if (lyricsState.hasSync && lines.length > 0) {
    for (let i = 0; i < lines.length; i++) {
      if (currentTime >= lines[i].time) {
        if (currentMode === 'translated') {
          currentSnippetLine = lines[i].translation || lines[i].text;
          nextSnippetLine = lines[i + 1]?.translation || lines[i + 1]?.text || '';
        } else {
          currentSnippetLine = lines[i].text;
          nextSnippetLine = lines[i + 1]?.text || '';
        }
      } else {
        break;
      }
    }
  }

  return (
    <div className="w-full flex flex-col gap-3 px-2 select-none">
      {/* 1. Integrated Horizontal Header Card: Artwork + Track Details Side-by-Side */}
      <div className="w-full p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center gap-3.5 shadow-lg backdrop-blur-md">
        {/* Compact 1:1 Square Artwork Card */}
        <div
          className={`relative w-24 h-24 sm:w-28 sm:h-28 aspect-square rounded-xl overflow-hidden bg-black/50 border border-white/10 shrink-0 flex items-center justify-center transition-all duration-300 ${
            isPlaying ? 'shadow-[0_8px_20px_rgba(0,0,0,0.6)]' : 'shadow-md opacity-90'
          }`}
        >
          {!isImageLoaded && (
            <div className="absolute inset-0 bg-white/[0.03] animate-pulse flex items-center justify-center pointer-events-none">
              <Disc className="w-8 h-8 text-white/10 animate-spin" style={{ animationDuration: '6s' }} />
            </div>
          )}

          <img
            key={currentTrack.id}
            src={highResArtwork}
            alt={`${currentTrack.title} - ${currentTrack.artist}`}
            onLoad={() => setIsImageLoaded(true)}
            className={`w-full h-full object-contain object-center select-none transition-opacity duration-300 ${
              isImageLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = generateAuraPlaceholder(
                currentTrack.title,
                currentTrack.artist,
                palettePrimary || '#8b5cf6'
              );
              setIsImageLoaded(true);
            }}
          />
        </div>

        {/* Track Title, Artist, and Action Buttons */}
        <div className="flex-1 min-w-0 flex flex-col justify-between h-full py-0.5">
          <div>
            <h1
              className="text-[19px] sm:text-[21px] font-bold text-white tracking-tight leading-snug truncate"
              title={currentTrack.title}
            >
              {currentTrack.title}
            </h1>
            <p
              onClick={handleArtistClick}
              className="text-[13px] sm:text-[14px] font-medium text-white/60 hover:text-white/85 transition-colors truncate mt-0.5 cursor-pointer active:opacity-60"
            >
              {currentTrack.artist}
            </p>
            {currentTrack.album && (
              <p className="text-[11px] text-white/40 truncate mt-0.5 font-normal">
                {currentTrack.album}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              onClick={() => {
                haptic.selection();
                onOpenQualityPanel?.();
              }}
              className="flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-aura-cyan/15 hover:bg-aura-cyan/25 border border-aura-cyan/30 text-aura-cyan text-[9px] font-bold tracking-wider font-mono uppercase transition-all active:scale-95 shadow-sm"
              title="Tap to change Audio Quality & AAC Profiles"
              aria-label="Audio Quality Settings"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>{qualityBadgeLabel}</span>
            </button>

            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  haptic.impactLight();
                  onToggleLike(currentTrack);
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white active:scale-125 transition-transform"
                title={isLiked ? 'Remove from Liked' : 'Like'}
                aria-label="Favorite"
              >
                <Heart
                  className="w-4 h-4 transition-colors"
                  style={{
                    fill: isLiked ? '#ef4444' : 'none',
                    color: isLiked ? '#ef4444' : 'currentColor',
                  }}
                />
              </button>

              <button
                onClick={() => {
                  haptic.selection();
                  onOpenMoreMenu();
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white active:scale-90 transition-transform"
                title="More Options"
                aria-label="More options"
              >
                <MoreHorizontal className="w-4 h-4 stroke-[2]" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Compact Mode Bonus: Live Synchronized Lyrics Preview Snippet Card */}
      <div
        onClick={onScrollToLyrics}
        className="w-full p-3 rounded-2xl bg-gradient-to-r from-white/[0.05] to-white/[0.02] border border-white/10 hover:border-white/20 active:scale-[0.99] transition-all cursor-pointer shadow-md group"
      >
        <div className="flex items-center justify-between pb-1.5 border-b border-white/5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-aura-cyan" />
            <span className="text-[10px] font-bold tracking-wider text-white/80 uppercase font-mono">
              Live Lyrics Preview
            </span>
          </div>
          <span className="text-[10px] text-white/40 group-hover:text-white/70 flex items-center gap-0.5 font-medium">
            Full Lyrics <ChevronDown className="w-3 h-3" />
          </span>
        </div>

        <div className="pt-2 min-h-[46px] flex flex-col justify-center">
          {currentSnippetLine ? (
            <>
              <p className="text-sm font-bold text-aura-cyan tracking-tight truncate">
                {currentSnippetLine}
              </p>
              {nextSnippetLine && (
                <p className="text-xs text-white/40 truncate mt-0.5">
                  {nextSnippetLine}
                </p>
              )}
            </>
          ) : lyricsState.status === 'loading' ? (
            <p className="text-xs text-white/50 italic animate-pulse">Synchronizing lyrics...</p>
          ) : lyricsState.isInstrumental ? (
            <p className="text-xs text-white/50 italic">Instrumental playback</p>
          ) : (
            <p className="text-xs text-white/50 italic">Tap to explore synchronized lyrics ↓</p>
          )}
        </div>
      </div>
    </div>
  );
};

