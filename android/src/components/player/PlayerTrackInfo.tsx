import React from 'react';
import { Heart, MoreHorizontal } from 'lucide-react';
import { Track } from '../../types/audio';
import { ArtworkPresentationMode } from '../../stores/useSettingsStore';

interface PlayerTrackInfoProps {
  currentTrack: Track;
  isLiked: boolean;
  onToggleLike: (track: Track) => void;
  onOpenMoreMenu: () => void;
  onOpenArtistView: (artistToken: string) => void;
  artworkMode: ArtworkPresentationMode;
}

export const PlayerTrackInfo: React.FC<PlayerTrackInfoProps> = ({
  currentTrack,
  isLiked,
  onToggleLike,
  onOpenMoreMenu,
  onOpenArtistView,
  artworkMode,
}) => {
  const handleArtistClick = () => {
    const artistToken =
      currentTrack.artistId ||
      `artist_${encodeURIComponent(currentTrack.artist)}__${encodeURIComponent(currentTrack.artist)}`;
    onOpenArtistView(artistToken);
  };

  return (
    <div className="flex items-center justify-between gap-3 pt-0.5 w-full select-none">
      <div className="flex-1 min-w-0 pr-1">
        <h1
          className={`font-bold text-white tracking-tight leading-snug truncate transition-all duration-300 ${
            artworkMode === 'full'
              ? 'text-[18px] sm:text-[20px]'
              : artworkMode === 'compact'
              ? 'text-[22px] sm:text-[24px]'
              : 'text-[20px] sm:text-[22px]'
          }`}
          title={currentTrack.title}
        >
          {currentTrack.title}
        </h1>
        <p
          onClick={handleArtistClick}
          className={`font-medium text-white/60 hover:text-white/85 transition-colors truncate mt-0.5 cursor-pointer active:opacity-60 ${
            artworkMode === 'full'
              ? 'text-[13px] sm:text-[14px]'
              : artworkMode === 'compact'
              ? 'text-[15px] sm:text-[16px]'
              : 'text-[14px] sm:text-[15px]'
          }`}
        >
          {currentTrack.artist}
        </p>
        {artworkMode === 'compact' && currentTrack.album && (
          <p className="text-[11px] sm:text-[12px] text-white/40 truncate mt-0.5 font-normal">
            {currentTrack.album}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {/* Favourite / Like Button with Natural Touch Feedback */}
        <button
          onClick={() => onToggleLike(currentTrack)}
          className="w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white active:scale-125 transition-transform"
          title={isLiked ? 'Remove from Liked' : 'Like'}
          aria-label="Favorite"
        >
          <Heart
            className="w-5 h-5 transition-colors"
            style={{
              fill: isLiked ? '#ef4444' : 'none',
              color: isLiked ? '#ef4444' : 'currentColor',
            }}
          />
        </button>

        {/* More Options Button */}
        <button
          onClick={onOpenMoreMenu}
          className="w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white active:scale-90 transition-transform"
          title="More Options"
          aria-label="More options"
        >
          <MoreHorizontal className="w-5 h-5 stroke-[2]" />
        </button>
      </div>
    </div>
  );
};

