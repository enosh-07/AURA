import React from 'react';
import { Mic2, ListMusic, Sliders, Cast, Sparkles } from 'lucide-react';
import { ArtworkPresentationMode } from '../../stores/useSettingsStore';
import { haptic } from '../../services/hapticService';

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
    <div className="flex items-center justify-between px-2 sm:px-4 w-full select-none pt-1">
      {/* 1. Lyrics Shortcut (Scrolls seamlessly down to Section B) */}
      <button
        onClick={() => {
          haptic.selection();
          onScrollToLyrics();
        }}
        className={`w-9 h-9 rounded-full flex items-center justify-center active:scale-90 transition-all relative ${
          hasLyrics ? 'text-aura-cyan hover:text-white bg-aura-cyan/10' : 'text-white/50 hover:text-white hover:bg-white/[0.06]'
        }`}
        title="Scroll down to Live Lyrics"
        aria-label="Lyrics"
      >
        <Mic2 className="w-4 h-4 sm:w-4.5 sm:h-4.5 stroke-[2]" />
        {hasLyrics && (
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-aura-cyan shadow-[0_0_8px_rgba(0,229,255,0.8)] animate-pulse" />
        )}
      </button>

      {/* 2. Audio Lab (5-Band EQ) Shortcut */}
      <button
        onClick={() => {
          haptic.selection();
          onOpenAudioLab();
        }}
        className="w-9 h-9 rounded-full flex items-center justify-center text-white/50 hover:text-white hover:bg-white/[0.06] active:scale-90 transition-all"
        title="Audio Lab & Equalizer"
        aria-label="Equalizer"
      >
        <Sliders className="w-4 h-4 sm:w-4.5 sm:h-4.5 stroke-[2]" />
      </button>

      {/* 3. Quality Feature Pill (Auto / 90 / 160 / 320 kbps) */}
      <button
        onClick={() => {
          haptic.selection();
          onOpenQualityPanel();
        }}
        className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-[10.5px] font-bold text-aura-cyan tracking-wider font-mono uppercase transition-all border border-aura-cyan/30 shadow-sm"
        title="Quality"
        aria-label="Quality"
      >
        <Sparkles className="w-3 h-3 text-aura-cyan shrink-0" />
        <span>Quality • {qualityLabel}</span>
      </button>

      {/* 4. Output Device */}
      <button
        onClick={() => {
          haptic.selection();
          onOpenDevicePicker();
        }}
        className="w-9 h-9 rounded-full flex items-center justify-center text-white/50 hover:text-white hover:bg-white/[0.06] active:scale-90 transition-all"
        title="Output Device"
        aria-label="Output Device"
      >
        <Cast className="w-4 h-4 sm:w-4.5 sm:h-4.5 stroke-[2]" />
      </button>

      {/* 5. Playback Queue Drawer */}
      <button
        onClick={() => {
          haptic.selection();
          onOpenQueueDrawer();
        }}
        className="w-9 h-9 rounded-full flex items-center justify-center text-white/50 hover:text-white hover:bg-white/[0.06] active:scale-90 transition-all"
        title="Playback Queue"
        aria-label="Queue"
      >
        <ListMusic className="w-4 h-4 sm:w-4.5 sm:h-4.5 stroke-[2]" />
      </button>
    </div>
  );
};

