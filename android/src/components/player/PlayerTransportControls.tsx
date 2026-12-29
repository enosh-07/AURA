import React from 'react';
import { Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Repeat1 } from 'lucide-react';
import { ArtworkPresentationMode } from '../../stores/useSettingsStore';
import { haptic } from '../../services/hapticService';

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
    <div className="flex items-center justify-between px-1.5 sm:px-3 py-0.5 w-full select-none">
      {/* Shuffle Button */}
      <button
        onClick={() => {
          haptic.selection();
          onToggleShuffle();
        }}
        className={`w-10 h-10 rounded-full transition-all active:scale-90 flex flex-col items-center justify-center relative ${
          shuffle ? 'text-white' : 'text-white/40 hover:text-white/70'
        }`}
        title={shuffle ? 'Shuffle On' : 'Shuffle Off'}
        aria-label="Shuffle"
      >
        <Shuffle className="w-5.5 h-5.5 stroke-[2.2]" />
        {shuffle && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-white shadow-glow" />}
      </button>

      {/* Previous Track */}
      <button
        onClick={() => {
          haptic.impactLight();
          onPrevTrack();
        }}
        className="w-12 h-12 rounded-full text-white hover:text-white/80 active:scale-90 transition-transform flex items-center justify-center"
        title="Previous Track"
        aria-label="Previous"
      >
        <SkipBack
          className="w-8 h-8 sm:w-8.5 sm:h-8.5 fill-current stroke-none"
        />
      </button>

      {/* Large Central Play/Pause Button (High Contrast Crisp Style) */}
      <button
        onClick={() => {
          haptic.impactMedium();
          onTogglePlay();
        }}
        className="w-16 h-16 sm:w-17 sm:h-17 rounded-full flex items-center justify-center bg-white text-black active:scale-95 transition-all shadow-[0_8px_26px_rgba(0,0,0,0.5)] hover:bg-white/95"
        title={isPlaying ? 'Pause' : 'Play'}
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? (
          <Pause
            className="w-8 h-8 sm:w-8.5 sm:h-8.5 fill-current stroke-none"
          />
        ) : (
          <Play
            className="w-8 h-8 sm:w-8.5 sm:h-8.5 fill-current stroke-none ml-1"
          />
        )}
      </button>

      {/* Next Track */}
      <button
        onClick={() => {
          haptic.impactLight();
          onNextTrack();
        }}
        className="w-12 h-12 rounded-full text-white hover:text-white/80 active:scale-90 transition-transform flex items-center justify-center"
        title="Next Track"
        aria-label="Next"
      >
        <SkipForward
          className="w-8 h-8 sm:w-8.5 sm:h-8.5 fill-current stroke-none"
        />
      </button>

      {/* Repeat Button */}
      <button
        onClick={() => {
          haptic.selection();
          onCycleRepeat();
        }}
        className={`w-10 h-10 rounded-full transition-all active:scale-90 flex flex-col items-center justify-center relative ${
          repeat !== 'off' ? 'text-white' : 'text-white/40 hover:text-white/70'
        }`}
        title={`Repeat: ${repeat}`}
        aria-label="Repeat"
      >
        {repeat === 'one' ? (
          <Repeat1 className="w-5.5 h-5.5 stroke-[2.2]" />
        ) : (
          <Repeat className="w-5.5 h-5.5 stroke-[2.2]" />
        )}
        {repeat !== 'off' && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-white shadow-glow" />}
      </button>
    </div>
  );
};

