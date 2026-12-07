import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Sparkles,
  Music,
  Disc,
  Volume2,
} from 'lucide-react';
import { useAudioStore } from '../../stores/useAudioStore';
import { Track } from '../../types/audio';
import { ArtworkPalette } from '../../utils/paletteExtractor';
import { haptic } from '../../services/hapticService';

interface AmbientModeViewProps {
  currentTrack: Track;
  highResArtwork: string;
  palette: ArtworkPalette;
  onClose: () => void;
}

export const AmbientModeView: React.FC<AmbientModeViewProps> = ({
  currentTrack,
  highResArtwork,
  palette,
  onClose,
}) => {
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const togglePlay = useAudioStore((state) => state.togglePlay);
  const nextTrack = useAudioStore((state) => state.nextTrack);
  const prevTrack = useAudioStore((state) => state.prevTrack);
  const currentTime = useAudioStore((state) => state.currentTime);
  const duration = useAudioStore((state) => state.duration);
  const seek = useAudioStore((state) => state.seek);
  const lyricsState = useAudioStore((state) => state.lyricsState);

  const [showControls, setShowControls] = useState(true);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const lyricsContainerRef = useRef<HTMLDivElement | null>(null);

  // Auto-hide controls after 3.5 seconds of inactivity
  const resetControlsTimer = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      setShowControls(false);
    }, 3500);
  };

  useEffect(() => {
    resetControlsTimer();
    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [isPlaying]);

  // Handle user interaction to reset timer
  const handleUserActivity = () => {
    resetControlsTimer();
  };

  const lines = lyricsState.lines || [];
  const hasSync = lyricsState.hasSync && lines.length > 0;

  // Find active line index
  let activeIndex = -1;
  if (hasSync) {
    for (let i = 0; i < lines.length; i++) {
      if (currentTime >= lines[i].time) {
        activeIndex = i;
      } else {
        break;
      }
    }
  }

  // Smoothly center active line inside lyrics container
  useEffect(() => {
    if (activeIndex < 0) return;
    const container = lyricsContainerRef.current;
    const activeEl = activeLineRef.current;
    if (!container || !activeEl) return;

    const targetTop = activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeIndex]);

  const providerLabel =
    lyricsState.source === 'lrclib'
      ? 'Lyrics from LrcLib'
      : lyricsState.source === 'embedded'
      ? 'Embedded Track Lyrics'
      : lyricsState.source === 'database'
      ? 'Lyrics from AURA Cloud'
      : 'Synchronized Lyrics';

  const progressPercent = duration && duration > 0 ? (currentTime / duration) * 100 : 0;

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handleSliderSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    seek(ratio * (duration || 100));
  };

  return (
    <div
      onClick={handleUserActivity}
      onMouseMove={handleUserActivity}
      onTouchStart={handleUserActivity}
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden select-none animate-in fade-in duration-500"
      style={{
        background: `radial-gradient(circle at 40% 35%, ${palette.primary || '#8b5cf6'}2b 0%, ${palette.ambient || '#09090d'} 75%, #050508 100%)`,
      }}
    >
      {/* Dynamic Ambient Breathing Wash */}
      <div
        className={`absolute inset-0 pointer-events-none transition-opacity duration-1000 ${
          isPlaying ? 'opacity-85' : 'opacity-40'
        }`}
        style={{
          background: `radial-gradient(ellipse at 50% 45%, ${palette.primary || '#8b5cf6'}22 0%, transparent 70%)`,
          filter: 'blur(60px)',
        }}
      />

      {/* Floating Top Controls (Auto-fading) */}
      <div
        className={`relative z-20 flex items-center justify-between px-6 pt-6 transition-all duration-300 ${
          showControls ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4 pointer-events-none'
        }`}
        style={{ paddingTop: 'max(var(--safe-area-top, 0px), 16px)' }}
      >
        {/* Ambient Mode Badge */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/10 backdrop-blur-md">
          <Sparkles className="w-3.5 h-3.5 text-aura-cyan animate-pulse" />
          <span className="text-[11px] font-bold font-mono tracking-wider text-white uppercase">
            Ambient Mode
          </span>
        </div>

        {/* Exit Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            haptic.impactLight();
            onClose();
          }}
          className="w-10 h-10 rounded-full bg-white/[0.1] hover:bg-white/[0.2] active:scale-90 text-white flex items-center justify-center transition-all backdrop-blur-md shadow-lg"
          title="Exit Ambient Mode"
          aria-label="Exit Ambient Mode"
        >
          <X className="w-5 h-5 stroke-[2.2]" />
        </button>
      </div>

      {/* Main Ambient Stage: Adaptive Landscape & Portrait Split */}
      <div className="flex-1 w-full max-w-6xl mx-auto px-6 sm:px-10 flex flex-col md:flex-row items-center justify-center gap-8 md:gap-16 min-h-0 relative z-10 py-4">
        {/* Left Side: Artwork Hero with Soft Radiant Backlight */}
        <div className="w-full md:w-1/2 flex flex-col items-center justify-center shrink-0 max-w-sm md:max-w-md">
          <div className="relative group">
            {/* Ambient Halo Backlight */}
            <div
              className={`absolute -inset-4 rounded-3xl pointer-events-none transition-all duration-700 ease-out transform-gpu ${
                isPlaying ? 'opacity-80 scale-105' : 'opacity-25 scale-95'
              }`}
              style={{
                background: `radial-gradient(circle, ${palette.primary || '#8b5cf6'} 0%, transparent 70%)`,
                filter: 'blur(36px)',
              }}
            />

            {/* 1:1 Rounded Artwork Card */}
            <div
              onClick={(e) => {
                e.stopPropagation();
                haptic.impactMedium();
                togglePlay();
              }}
              className={`relative aspect-square w-64 sm:w-80 md:w-96 rounded-3xl overflow-hidden bg-black/40 border border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.8)] cursor-pointer transition-transform duration-500 ${
                isPlaying ? 'scale-100' : 'scale-[0.96] opacity-90'
              }`}
              title={isPlaying ? 'Click to Pause' : 'Click to Play'}
            >
              <img
                src={highResArtwork}
                alt={`${currentTrack.title} - ${currentTrack.artist}`}
                className="w-full h-full object-cover select-none"
              />

              {/* Pause/Play Subtle Overlay on Hover */}
              <div className="absolute inset-0 bg-black/20 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center">
                <div className="w-14 h-14 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white">
                  {isPlaying ? (
                    <Pause className="w-7 h-7 fill-current stroke-none" />
                  ) : (
                    <Play className="w-7 h-7 fill-current stroke-none ml-1" />
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Track Context Info (Visible on mobile or when controls are active) */}
          <div className="mt-5 text-center max-w-xs sm:max-w-sm">
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {currentTrack.title}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 truncate mt-1">
              {currentTrack.artist}
            </p>
          </div>
        </div>

        {/* Right Side: Flowing Synchronized Lyrics (Exactly as Image 1) */}
        <div className="w-full md:w-1/2 flex flex-col justify-center h-full min-h-0 max-h-[50vh] md:max-h-[75vh]">
          {/* Provider Attribution Header */}
          <div className="pb-3 text-center md:text-left select-none">
            <span className="text-[11px] sm:text-xs font-mono font-medium text-white/40 tracking-wider">
              {providerLabel}
            </span>
          </div>

          {/* Synchronized Flow Container */}
          {hasSync ? (
            <div
              ref={lyricsContainerRef}
              className="flex-1 overflow-y-auto no-scrollbar space-y-4 py-8 text-center md:text-left mask-radial-fade scroll-smooth select-none"
              style={{
                maskImage:
                  'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
              }}
            >
              {lines.map((line, idx) => {
                const isActive = idx === activeIndex;
                const isPast = idx < activeIndex;
                const isFuture = idx > activeIndex;

                return (
                  <div
                    key={`${line.time}_${idx}`}
                    ref={isActive ? activeLineRef : null}
                    onClick={(e) => {
                      e.stopPropagation();
                      haptic.selection();
                      seek(line.time);
                    }}
                    className={`transition-all duration-300 cursor-pointer py-1.5 ${
                      isActive
                        ? 'opacity-100 scale-[1.03] origin-center md:origin-left'
                        : isPast
                        ? 'opacity-40 hover:opacity-75 scale-95 origin-center md:origin-left'
                        : 'opacity-40 hover:opacity-75 scale-95 origin-center md:origin-left'
                    }`}
                  >
                    {/* Primary Lyric Text */}
                    <p
                      className={`tracking-normal leading-relaxed transition-colors ${
                        isActive
                          ? 'text-xl sm:text-2xl md:text-3xl font-bold text-white'
                          : 'text-lg sm:text-xl md:text-2xl font-medium text-zinc-300/80'
                      }`}
                    >
                      {line.text}
                    </p>

                    {/* Secondary Romanized / Translated Subline (if present, like Image 1) */}
                    {(line.translation || (line as any).romanized) && (
                      <p
                        className={`mt-1 font-normal leading-relaxed transition-all ${
                          isActive
                            ? 'text-sm sm:text-base md:text-lg text-zinc-300 font-medium'
                            : 'text-xs sm:text-sm text-zinc-500'
                        }`}
                      >
                        {line.translation || (line as any).romanized}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* Fallback when lyrics are loading or unavailable */
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center py-8">
              <Disc className="w-10 h-10 text-white/20 animate-spin" style={{ animationDuration: '8s' }} />
              <p className="text-sm font-medium text-white/60">
                {lyricsState.status === 'loading'
                  ? 'Tuning ambient lyric stream...'
                  : 'Pure Instrumental Experience'}
              </p>
              <p className="text-xs text-white/30 max-w-xs leading-relaxed">
                Enjoy the ambient soundstage and radiant lighting synchronized to the audio.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Floating Bottom Bar: Minimal Scrubber & Transport (Auto-fading) */}
      <div
        className={`relative z-20 w-full max-w-xl mx-auto px-6 pb-6 transition-all duration-300 ${
          showControls ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
        style={{ paddingBottom: 'max(var(--safe-area-bottom, 0px), 16px)' }}
      >
        {/* Sleek Minimal Scrubber Slider */}
        <div
          onClick={handleSliderSeek}
          className="w-full py-2 cursor-pointer group flex flex-col gap-1.5"
        >
          <div className="relative w-full h-1.5 rounded-full bg-white/20 overflow-visible">
            <div
              className="absolute left-0 top-0 bottom-0 bg-white rounded-full"
              style={{ width: `${progressPercent}%` }}
            />
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-md transition-transform group-hover:scale-125"
              style={{ left: `${progressPercent}%` }}
            />
          </div>
          <div className="flex justify-between items-center text-[10px] font-mono text-zinc-400 select-none">
            <span>{formatTime(currentTime)}</span>
            <span>-{formatTime(Math.max(0, (duration || 0) - currentTime))}</span>
          </div>
        </div>

        {/* Minimal Controls */}
        <div className="flex items-center justify-center gap-6 pt-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              haptic.impactLight();
              prevTrack();
            }}
            className="w-10 h-10 rounded-full text-white/70 hover:text-white flex items-center justify-center active:scale-90 transition-all"
            title="Previous"
          >
            <SkipBack className="w-5 h-5 fill-current stroke-none" />
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              haptic.impactMedium();
              togglePlay();
            }}
            className="w-13 h-13 rounded-full bg-white text-black flex items-center justify-center active:scale-95 transition-transform shadow-lg hover:bg-zinc-100"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-6 h-6 fill-current stroke-none" />
            ) : (
              <Play className="w-6 h-6 fill-current stroke-none ml-0.5" />
            )}
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              haptic.impactLight();
              nextTrack();
            }}
            className="w-10 h-10 rounded-full text-white/70 hover:text-white flex items-center justify-center active:scale-90 transition-all"
            title="Next"
          >
            <SkipForward className="w-5 h-5 fill-current stroke-none" />
          </button>
        </div>
      </div>
    </div>
  );
};
