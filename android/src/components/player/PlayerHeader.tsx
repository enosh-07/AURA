import React from 'react';
import { ChevronDown, Cast, Share2, Check, Maximize2, Minimize2, Square, Maximize, Sparkles } from 'lucide-react';
import { Track } from '../../types/audio';
import { ArtworkPresentationMode } from '../../stores/useSettingsStore';

interface PlayerHeaderProps {
  onMinimize: () => void;
  playbackContext?: { type?: string; name?: string } | null;
  currentTrack: Track;
  isRadioActive?: boolean;
  artworkMode: ArtworkPresentationMode;
  onOpenArtworkSheet: () => void;
  onOpenDevicePicker: () => void;
  onShare: () => void;
  copied: boolean;
  onOpenAmbientMode?: () => void;
  onTouchStart?: (e: React.TouchEvent) => void;
  onTouchEnd?: (e: React.TouchEvent) => void;
}

export const PlayerHeader: React.FC<PlayerHeaderProps> = ({
  onMinimize,
  playbackContext,
  currentTrack,
  isRadioActive = false,
  artworkMode,
  onOpenArtworkSheet,
  onOpenDevicePicker,
  onShare,
  copied,
  onOpenAmbientMode,
  onTouchStart,
  onTouchEnd,
}) => {
  const contextSubtitle =
    playbackContext?.name || currentTrack.album || (isRadioActive ? 'Infinite Radio' : 'AURA Master Audio');
  const contextHeader = playbackContext?.name
    ? `PLAYING FROM ${playbackContext.type?.toUpperCase() || 'COLLECTION'}`
    : currentTrack.album
    ? 'PLAYING FROM ALBUM'
    : 'NOW PLAYING';

  return (
    <header
      style={{ paddingTop: 'max(var(--safe-area-top, 0px), 10px)' }}
      className="relative z-20 flex flex-col items-center w-full px-5 pb-1 shrink-0 select-none"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Subtle Top Pull-Down Grabber Pill */}
      <div
        className="w-8 h-1 rounded-full bg-white/25 mb-1.5 cursor-pointer active:opacity-60 transition-opacity"
        onClick={onMinimize}
        title="Pull down to minimize"
        aria-label="Pull down to minimize"
      />

      <div className="flex items-center justify-between w-full">
        {/* Minimal Back / Collapse Button */}
        <button
          onClick={onMinimize}
          className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] active:scale-90 flex items-center justify-center text-white/80 hover:text-white transition-all shadow-sm"
          title="Minimize Player"
          aria-label="Collapse player"
        >
          <ChevronDown className="w-5 h-5 stroke-[2.2]" />
        </button>

        {/* Centred Context Heading & Track Context with Graceful Truncation */}
        <div className="flex flex-col items-center text-center max-w-[50vw] sm:max-w-[55vw] truncate px-2">
          <span className="text-[10px] font-semibold tracking-[0.2em] text-white/50 uppercase truncate">
            {contextHeader}
          </span>
          <span className="text-[12px] font-medium text-white/90 truncate mt-0.5">
            {contextSubtitle}
          </span>
        </div>

        {/* Right Action Buttons: Ambient Mode + Artwork Mode + Share Song */}
        <div className="flex items-center gap-1.5">
          {onOpenAmbientMode && (
            <button
              onClick={onOpenAmbientMode}
              className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] active:scale-90 flex items-center justify-center text-aura-cyan hover:text-white transition-all shadow-sm"
              title="Ambient Mode (Flowing Lyrics)"
              aria-label="Ambient Mode"
            >
              <Sparkles className="w-4 h-4 stroke-[2]" />
            </button>
          )}

          <button
            onClick={onOpenArtworkSheet}
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] active:scale-90 flex items-center justify-center text-white/80 hover:text-white transition-all shadow-sm"
            title={`Artwork Layout: ${artworkMode.toUpperCase()}`}
            aria-label="Artwork Size"
          >
            {artworkMode === 'edge' ? (
              <Maximize className="w-4 h-4 stroke-[2]" />
            ) : artworkMode === 'compact' ? (
              <Minimize2 className="w-4 h-4 stroke-[2]" />
            ) : artworkMode === 'full' ? (
              <Maximize2 className="w-4 h-4 stroke-[2]" />
            ) : (
              <Square className="w-4 h-4 stroke-[2]" />
            )}
          </button>

          <button
            onClick={onShare}
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] active:scale-90 flex items-center justify-center text-white/80 hover:text-white transition-all shadow-sm"
            title="Share Song"
            aria-label="Share song"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};

