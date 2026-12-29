import React from 'react';
import { Heart, MoreHorizontal, Sparkles } from 'lucide-react';
import { Track } from '../../types/audio';
import { ArtworkPresentationMode } from '../../stores/useSettingsStore';
import { useTrackPresentation } from '../../hooks/useTrackPresentation';
import { haptic } from '../../services/hapticService';
import { harmonicIntelligenceService } from '../../services/harmonicIntelligence.service';

interface PlayerTrackInfoProps {
  currentTrack: Track;
  isLiked: boolean;
  onToggleLike: (track: Track) => void;
  onOpenMoreMenu: () => void;
  onOpenArtistView: (artistToken: string) => void;
  artworkMode: ArtworkPresentationMode;
  onOpenQualityPanel?: () => void;
}

export const PlayerTrackInfo: React.FC<PlayerTrackInfoProps> = ({
  currentTrack,
  isLiked,
  onToggleLike,
  onOpenMoreMenu,
  onOpenArtistView,
  artworkMode,
  onOpenQualityPanel,
}) => {
  const { qualityBadgeLabel, artistToken } = useTrackPresentation();
  const harmonicInfo = harmonicIntelligenceService.getTrackHarmonicInfo(currentTrack);

  const handleArtistClick = () => {
    haptic.selection();
    onOpenArtistView(artistToken);
  };

  return (
    <div className="flex items-center justify-between gap-3 w-full select-none">
      <div className="flex-1 min-w-0 pr-1">
        <h1
          className={`font-bold text-white tracking-tight leading-tight truncate transition-all duration-300 ${
            artworkMode === 'edge'
              ? 'text-[22px] sm:text-[24px]'
              : artworkMode === 'full'
              ? 'text-[19px] sm:text-[21px]'
              : artworkMode === 'compact'
              ? 'text-[22px] sm:text-[24px]'
              : 'text-[21px] sm:text-[23px]'
          }`}
          title={currentTrack.title}
        >
          {currentTrack.title}
        </h1>
        <div className="flex items-center gap-2 mt-1">
          <p
            onClick={handleArtistClick}
            className={`font-medium text-white/65 hover:text-white/90 transition-colors truncate cursor-pointer active:opacity-60 ${
              artworkMode === 'full'
                ? 'text-[14px] sm:text-[15px]'
                : artworkMode === 'compact'
                ? 'text-[15px] sm:text-[16px]'
                : 'text-[15px] sm:text-[16px]'
            }`}
          >
            {currentTrack.artist}
          </p>
          {harmonicInfo && (
            <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[10px] font-mono text-[var(--aura-accent,#00e5ff)]/90 tracking-wide">
              {harmonicInfo.bpm} BPM • {harmonicInfo.camelotKey}
            </span>
          )}
        </div>
        {artworkMode === 'compact' && currentTrack.album && (
          <p className="text-[11px] sm:text-[12px] text-white/40 truncate mt-0.5 font-normal">
            {currentTrack.album}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {/* Favourite / Like Button with Natural Touch Feedback */}
        <button
          onClick={() => {
            haptic.impactLight();
            onToggleLike(currentTrack);
          }}
          className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] active:scale-125 flex items-center justify-center text-white/80 hover:text-white transition-all shadow-sm"
          title={isLiked ? 'Remove from Liked' : 'Like'}
          aria-label="Favorite"
        >
          <Heart
            className="w-4.5 h-4.5 transition-colors"
            style={{
              fill: isLiked ? '#ef4444' : 'none',
              color: isLiked ? '#ef4444' : 'currentColor',
            }}
          />
        </button>

        {/* More Options Button */}
        <button
          onClick={() => {
            haptic.selection();
            onOpenMoreMenu();
          }}
          className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] active:scale-90 flex items-center justify-center text-white/80 hover:text-white transition-all shadow-sm"
          title="More Options"
          aria-label="More options"
        >
          <MoreHorizontal className="w-4.5 h-4.5 stroke-[2]" />
        </button>
      </div>
    </div>
  );
};

