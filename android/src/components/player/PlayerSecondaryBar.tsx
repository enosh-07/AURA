import React from 'react';
import { Mic2, ListMusic, Sliders, Cast } from 'lucide-react';
import { ArtworkPresentationMode } from '../../stores/useSettingsStore';

interface PlayerSecondaryBarProps {
  onScrollToLyrics: () => void;
  onOpenQualityPanel: () => void;
  onOpenAudioLab: () => void;
  onOpenQueueDrawer: () => void;
  onOpenDevicePicker: () => void;
  qualityLabel: string;
  hasLyrics?: boolean;
  artworkMode: ArtworkPresentationMode;
}

export const PlayerSecondaryBar: React.FC<PlayerSecondaryBarProps> = ({
  onScrollToLyrics,
  onOpenQualityPanel,
  onOpenAudioLab,
  onOpenQueueDrawer,
  onOpenDevicePicker,
  qualityLabel,
  hasLyrics = false,
  artworkMode,
}) => {
  return (
    <div
      className={`flex items-center justify-between px-5 sm:px-6 w-full select-none transition-all duration-300 ${
        artworkMode === 'full' ? 'pt-0 pb-0.5' : artworkMode === 'compact' ? 'pt-1 pb-1' : 'pt-0.5 pb-0.5'
      }`}
    >
      {/* 1. Lyrics Shortcut (Scrolls seamlessly down to Section B) */}
      <button
        onClick={onScrollToLyrics}
        className={`w-9 h-9 rounded-full flex items-center justify-center active:scale-90 transition-all relative ${
          hasLyrics ? 'text-aura-cyan hover:text-white' : 'text-white/50 hover:text-white'
        }`}
        title="Scroll down to Live Lyrics"
        aria-label="Lyrics"
      >
        <Mic2 className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2]" />
        {hasLyrics && (
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-aura-cyan shadow-[0_0_8px_rgba(0,229,255,0.8)]" />
        )}
      </button>

      {/* 2. Audio Lab (10-Band EQ) Shortcut */}
      <button
        onClick={onOpenAudioLab}
        className="w-9 h-9 rounded-full flex items-center justify-center text-white/50 hover:text-white active:scale-90 transition-all"
        title="Audio Lab & Equalizer"
        aria-label="Equalizer"
      >
        <Sliders className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2]" />
      </button>

      {/* 3. Truthful Audio Quality Understated Pill */}
      <button
        onClick={onOpenQualityPanel}
        className="px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] active:scale-95 text-[10px] sm:text-[11px] font-semibold text-white/70 tracking-wider font-mono uppercase transition-all border border-white/10 shadow-sm"
        title="Streaming Quality & Settings"
        aria-label="Audio Quality"
      >
        <span>{qualityLabel}</span>
      </button>

      {/* 4. Output Device */}
      <button
        onClick={onOpenDevicePicker}
        className="w-9 h-9 rounded-full flex items-center justify-center text-white/50 hover:text-white active:scale-90 transition-all"
        title="Output Device"
        aria-label="Output Device"
      >
        <Cast className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2]" />
      </button>

      {/* 5. Playback Queue Drawer */}
      <button
        onClick={onOpenQueueDrawer}
        className="w-9 h-9 rounded-full flex items-center justify-center text-white/50 hover:text-white active:scale-90 transition-all"
        title="Playback Queue"
        aria-label="Queue"
      >
        <ListMusic className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2]" />
      </button>
    </div>
  );
};

