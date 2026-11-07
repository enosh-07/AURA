import React from 'react';
import { Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Repeat1 } from 'lucide-react';
import { ArtworkPresentationMode } from '../../stores/useSettingsStore';

interface PlayerTransportControlsProps {
  isPlaying: boolean;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  artworkMode: ArtworkPresentationMode;
}

export const PlayerTransportControls: React.FC<PlayerTransportControlsProps> = ({
  isPlaying,
  shuffle,
  repeat,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onToggleShuffle,
  onCycleRepeat,
  artworkMode,
}) => {
  return (
    <div className="flex items-center justify-between px-1 sm:px-2 pt-0.5 pb-0.5 w-full select-none">
      {/* Shuffle Button */}
      <button
        onClick={onToggleShuffle}
        className={`p-2.5 rounded-full transition-all active:scale-90 flex flex-col items-center justify-center relative ${
          shuffle ? 'text-white' : 'text-white/40 hover:text-white/70'
        }`}
        title={shuffle ? 'Shuffle On' : 'Shuffle Off'}
        aria-label="Shuffle"
      >
        <Shuffle className="w-5 h-5 stroke-[2.2]" />
        {shuffle && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-white shadow-glow" />}
      </button>

      {/* Previous Track */}
      <button
        onClick={onPrevTrack}
        className="p-2.5 rounded-full text-white hover:text-white/80 active:scale-90 transition-transform"
        title="Previous Track"
        aria-label="Previous"
      >
        <SkipBack
          className={
            artworkMode === 'full'
              ? 'w-6 h-6 sm:w-7 sm:h-7 fill-current stroke-none'
              : 'w-7 h-7 sm:w-8 sm:h-8 fill-current stroke-none'
          }
        />
      </button>

      {/* Large Central Play/Pause Button (High Contrast Crisp Style) */}
      <button
        onClick={onTogglePlay}
        className={`${
          artworkMode === 'full'
            ? 'w-13 h-13 sm:w-14 sm:h-14'
            : artworkMode === 'compact'
            ? 'w-16 h-16 sm:w-17 sm:h-17'
            : 'w-15 h-15 sm:w-16 sm:h-16'
        } rounded-full flex items-center justify-center bg-white text-black active:scale-95 transition-all shadow-[0_8px_24px_rgba(0,0,0,0.45)] hover:bg-white/95`}
        title={isPlaying ? 'Pause' : 'Play'}
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? (
          <Pause
            className={
              artworkMode === 'full'
                ? 'w-6 h-6 sm:w-7 sm:h-7 fill-current stroke-none'
                : artworkMode === 'compact'
                ? 'w-8 h-8 sm:w-8.5 sm:h-8.5 fill-current stroke-none'
                : 'w-7 h-7 sm:w-8 sm:h-8 fill-current stroke-none'
            }
          />
        ) : (
          <Play
            className={`${
              artworkMode === 'full'
                ? 'w-6 h-6 sm:w-7 sm:h-7'
                : artworkMode === 'compact'
                ? 'w-8 h-8 sm:w-8.5 sm:h-8.5'
                : 'w-7 h-7 sm:w-8 sm:h-8'
            } fill-current stroke-none ml-1`}
          />
        )}
      </button>

      {/* Next Track */}
      <button
        onClick={onNextTrack}
        className="p-2.5 rounded-full text-white hover:text-white/80 active:scale-90 transition-transform"
        title="Next Track"
        aria-label="Next"
      >
        <SkipForward
          className={
            artworkMode === 'full'
              ? 'w-6 h-6 sm:w-7 sm:h-7 fill-current stroke-none'
              : 'w-7 h-7 sm:w-8 sm:h-8 fill-current stroke-none'
          }
        />
      </button>

      {/* Repeat Button */}
      <button
        onClick={onCycleRepeat}
        className={`p-2.5 rounded-full transition-all active:scale-90 flex flex-col items-center justify-center relative ${
          repeat !== 'off' ? 'text-white' : 'text-white/40 hover:text-white/70'
        }`}
        title={`Repeat: ${repeat}`}
        aria-label="Repeat"
      >
        {repeat === 'one' ? (
          <Repeat1 className="w-5 h-5 stroke-[2.2]" />
        ) : (
          <Repeat className="w-5 h-5 stroke-[2.2]" />
        )}
        {repeat !== 'off' && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-white shadow-glow" />}
      </button>
    </div>
  );
};

