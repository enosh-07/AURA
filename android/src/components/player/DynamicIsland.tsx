import React, { useState, useEffect, useRef } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { useTrackPresentation } from '../../hooks/useTrackPresentation';
import { haptic } from '../../services/hapticService';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Maximize2,
  ChevronUp,
  Sliders,
  Sparkles,
  Shuffle,
  Repeat,
  Repeat1,
} from 'lucide-react';

export const DynamicIsland: React.FC = () => {
  // Store subscriptions (all hooks called at the very top before any return statements)
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const currentTime = useAudioStore((s) => s.currentTime);
  const duration = useAudioStore((s) => s.duration);
  const togglePlay = useAudioStore((s) => s.togglePlay);
  const nextTrack = useAudioStore((s) => s.nextTrack);
  const prevTrack = useAudioStore((s) => s.prevTrack);
  const shuffle = useAudioStore((s) => s.shuffle);
  const toggleShuffle = useAudioStore((s) => s.toggleShuffle);
  const repeat = useAudioStore((s) => s.repeat);
  const cycleRepeat = useAudioStore((s) => s.cycleRepeat);
  const seek = useAudioStore((s) => s.seek);

  const isFullscreenPlayerOpen = useUIStore((s) => s.isFullscreenPlayerOpen);
  const setFullscreenPlayerOpen = useUIStore((s) => s.setFullscreenPlayerOpen);
  const setAudioLabOpen = useUIStore((s) => s.setAudioLabOpen);
  const setQualityPanelOpen = useUIStore((s) => s.setQualityPanelOpen);

  const appearance = useSettingsStore((s) => s.appearance);
  const dynamicIslandEnabled = appearance?.dynamicIslandEnabled ?? true;
  const dynamicIslandPosition = appearance?.dynamicIslandPosition ?? 'center';
  const dynamicIslandAutoExpand = appearance?.dynamicIslandAutoExpand ?? true;

  // Unified Presentation Hook
  const presentation = useTrackPresentation();

  // Local state
  const [isExpanded, setIsExpanded] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubValue, setScrubValue] = useState(0);

  const islandRef = useRef<HTMLDivElement>(null);
  const autoExpandTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastTrackIdRef = useRef<string | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const lastScrubTickSec = useRef<number>(-1);

  // Auto-expand brief HUD on track change
  useEffect(() => {
    if (!currentTrack || !dynamicIslandAutoExpand) return;

    if (lastTrackIdRef.current && lastTrackIdRef.current !== currentTrack.id) {
      setIsExpanded(true);
      haptic.impactLight();
      if (autoExpandTimerRef.current) clearTimeout(autoExpandTimerRef.current);
      autoExpandTimerRef.current = setTimeout(() => {
        setIsExpanded(false);
      }, 3500);
    }
    lastTrackIdRef.current = currentTrack.id;

    return () => {
      if (autoExpandTimerRef.current) clearTimeout(autoExpandTimerRef.current);
    };
  }, [currentTrack?.id, dynamicIslandAutoExpand]);

  // Click outside listener to collapse
  useEffect(() => {
    if (!isExpanded) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (islandRef.current && !islandRef.current.contains(e.target as Node)) {
        setIsExpanded(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isExpanded]);

  // Handle swipe up to dismiss expanded island
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const deltaY = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartYRef.current = null;

    if (deltaY < -20 && isExpanded) {
      // Swiped up -> collapse
      haptic.impactLight();
      setIsExpanded(false);
    } else if (deltaY > 20 && !isExpanded) {
      // Swiped down -> expand
      haptic.impactMedium();
      setIsExpanded(true);
    }
  };

  // Format time (mm:ss)
  const formatTime = (seconds: number) => {
    if (isNaN(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Do not render if disabled, no track playing, or user is in Fullscreen Player
  if (!dynamicIslandEnabled || !currentTrack || isFullscreenPlayerOpen) {
    return null;
  }

  const artworkSrc = presentation.artworkUrl;
  const currentProgress = duration > 0 ? (isScrubbing ? scrubValue : (currentTime / duration) * 100) : 0;

  // Horizontal position alignment class
  const positionClass =
    dynamicIslandPosition === 'left'
      ? 'left-4'
      : dynamicIslandPosition === 'right'
      ? 'right-4'
      : 'left-1/2 -translate-x-1/2';

  return (
    <aside
      ref={islandRef}
      role="region"
      aria-label="Now Playing Dynamic Island"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={{
        // Sit directly on the mobile status bar / punch hole camera region
        top: 'max(calc(var(--safe-area-top, 0px) * 0.18 + 5px), 6px)',
      }}
      className={`fixed ${positionClass} z-[48] select-none transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isExpanded
          ? 'w-[calc(100vw-24px)] max-w-[364px] bg-[#000000]/95 border border-white/15 rounded-[30px] p-3.5 sm:p-4 shadow-[0_12px_48px_rgba(0,0,0,0.92)] backdrop-blur-3xl'
          : 'w-auto min-w-[190px] max-w-[230px] h-[34px] bg-[#000000]/95 border border-white/15 rounded-full px-2.5 py-1 flex items-center justify-between shadow-[0_4px_24px_rgba(0,0,0,0.85)] backdrop-blur-2xl cursor-pointer active:scale-95 hover:border-white/25'
      }`}
    >
      {/* =====================================================================
          STATE 1: COMPACT CAPSULE (PILL)
          ===================================================================== */}
      {!isExpanded ? (
        <div
          onClick={() => {
            haptic.impactLight();
            setIsExpanded(true);
          }}
          className="w-full h-full flex items-center justify-between gap-2 overflow-hidden"
          title="Tap to expand Dynamic Island capsule"
        >
          {/* Left: Spinning Vinyl Thumbnail */}
          <div className="relative shrink-0 w-5 h-5 rounded-full overflow-hidden border border-white/20 shadow-sm flex items-center justify-center bg-zinc-900">
            <img
              src={artworkSrc}
              alt=""
              className={`w-full h-full object-cover rounded-full ${isPlaying ? 'animate-spin' : ''}`}
              style={{
                animationDuration: '8s',
                animationTimingFunction: 'linear',
                animationIterationCount: 'infinite',
                animationPlayState: isPlaying ? 'running' : 'paused',
              }}
            />
            {/* Center vinyl center hole */}
            <span className="absolute w-1.5 h-1.5 rounded-full bg-black border border-white/40 pointer-events-none" />
          </div>

          {/* Center: Track Title & Codec Pill */}
          <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-hidden">
            <span className="text-[11px] font-bold text-white tracking-tight truncate leading-none">
              {currentTrack.title}
            </span>
            <span className="text-[9px] font-mono text-[#00e5ff] font-bold px-1 py-0.2 rounded bg-[#00e5ff]/15 shrink-0">
              {presentation.codec}
            </span>
          </div>

          {/* Right: Dynamic Animated Sound Equalizer Waves */}
          <div className="flex items-center gap-[2.5px] shrink-0 pr-0.5" title={isPlaying ? 'Playing' : 'Paused'}>
            <span
              className={`w-[2.5px] rounded-full bg-gradient-to-t from-[#00e5ff] to-[#8000ff] transition-all ${
                isPlaying ? 'animate-pulse h-3.5' : 'h-1.5 opacity-40'
              }`}
              style={{ animationDuration: '650ms' }}
            />
            <span
              className={`w-[2.5px] rounded-full bg-gradient-to-t from-[#00e5ff] to-[#8000ff] transition-all ${
                isPlaying ? 'animate-pulse h-2' : 'h-1 opacity-40'
              }`}
              style={{ animationDuration: '450ms', animationDelay: '150ms' }}
            />
            <span
              className={`w-[2.5px] rounded-full bg-gradient-to-t from-[#00e5ff] to-[#8000ff] transition-all ${
                isPlaying ? 'animate-pulse h-4' : 'h-2 opacity-40'
              }`}
              style={{ animationDuration: '800ms', animationDelay: '300ms' }}
            />
          </div>
        </div>
      ) : (
        /* =====================================================================
           STATE 2: EXPANDED INTERACTIVE HUD CAPSULE
           ===================================================================== */
        <div className="w-full flex flex-col gap-2.5 animate-in fade-in zoom-in-95 duration-200">
          {/* Top Row: Artwork, Meta, and Action Controls */}
          <div className="flex items-center justify-between gap-3">
            {/* Artwork with Direct Fullscreen Tap */}
            <div
              onClick={() => {
                haptic.impactHeavy();
                setIsExpanded(false);
                setFullscreenPlayerOpen(true);
              }}
              className="relative shrink-0 w-11 h-11 rounded-2xl overflow-hidden border border-white/15 cursor-pointer shadow-md group"
              title="Tap to open Fullscreen Player"
            >
              <img src={artworkSrc} alt={currentTrack.title} className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <Maximize2 className="w-3.5 h-3.5 text-white" />
              </div>
            </div>

            {/* Song Title, Artist & Quality Badge */}
            <div
              onClick={() => {
                haptic.impactHeavy();
                setIsExpanded(false);
                setFullscreenPlayerOpen(true);
              }}
              className="min-w-0 flex-1 flex flex-col cursor-pointer"
            >
              <h4 className="text-sm font-bold text-white tracking-tight truncate leading-tight">
                {currentTrack.title}
              </h4>
              <p className="text-xs text-white/60 truncate leading-tight mt-0.5">
                {currentTrack.artist}
              </p>
              <div className="flex items-center gap-1.5 mt-1">
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    haptic.selection();
                    setIsExpanded(false);
                    setQualityPanelOpen(true);
                  }}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md bg-[#00e5ff]/15 border border-[#00e5ff]/35 text-[9px] font-bold font-mono text-[#00e5ff] uppercase tracking-wider hover:bg-[#00e5ff]/25 transition-colors"
                  title="Open Audio Quality Settings"
                >
                  <Sparkles className="w-2 h-2 shrink-0" />
                  <span>{presentation.qualityBadgeLabel}</span>
                </span>
              </div>
            </div>

            {/* Utility Shortcuts: Equalizer & Collapse */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => {
                  haptic.selection();
                  setIsExpanded(false);
                  setAudioLabOpen(true);
                }}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/60 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] active:scale-90 transition-all"
                title="Audio Lab & Equalizer"
                aria-label="Equalizer"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  haptic.impactLight();
                  setIsExpanded(false);
                }}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/60 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] active:scale-90 transition-all"
                title="Collapse to compact capsule"
                aria-label="Collapse"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Middle Row: Scrubber / Progress Bar */}
          <div className="flex flex-col gap-1 px-0.5">
            <div className="relative w-full h-2 flex items-center group cursor-pointer">
              <div className="absolute inset-x-0 h-1 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#00e5ff] to-[#8000ff] rounded-full transition-all duration-100"
                  style={{ width: `${currentProgress}%` }}
                />
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="0.1"
                value={currentProgress}
                onTouchStart={() => {
                  haptic.selection();
                }}
                onChange={(e) => {
                  setIsScrubbing(true);
                  const val = parseFloat(e.target.value);
                  setScrubValue(val);
                  if (duration > 0) {
                    const sec = Math.floor((val / 100) * duration);
                    if (sec !== lastScrubTickSec.current) {
                      lastScrubTickSec.current = sec;
                      haptic.tick();
                    }
                  }
                }}
                onMouseUp={() => {
                  if (duration > 0) {
                    seek((scrubValue / 100) * duration);
                    haptic.impactLight();
                  }
                  setIsScrubbing(false);
                }}
                onTouchEnd={() => {
                  if (duration > 0) {
                    seek((scrubValue / 100) * duration);
                    haptic.impactLight();
                  }
                  setIsScrubbing(false);
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                aria-label="Seek track position"
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-white/50 px-0.5">
              <span>{formatTime(currentTime)}</span>
              <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
            </div>
          </div>

          {/* Bottom Row: Playback Transport Controls */}
          <div className="flex items-center justify-between pt-0.5 px-2">
            {/* Shuffle */}
            <button
              onClick={() => {
                haptic.impactLight();
                toggleShuffle();
              }}
              className={`p-1.5 rounded-full transition-colors ${
                shuffle ? 'text-[#00e5ff]' : 'text-white/40 hover:text-white'
              }`}
              title="Shuffle"
              aria-label="Shuffle"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>

            {/* Previous Track */}
            <button
              onClick={() => {
                haptic.impactLight();
                prevTrack();
              }}
              className="p-1.5 rounded-full text-white/70 hover:text-white active:scale-90 transition-all"
              title="Previous Track"
              aria-label="Previous Track"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            {/* Play / Pause Primary Button */}
            <button
              onClick={() => {
                haptic.impactMedium();
                togglePlay();
              }}
              className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center active:scale-90 transition-all shadow-[0_0_16px_rgba(0,229,255,0.45)] hover:scale-105"
              title={isPlaying ? 'Pause' : 'Play'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current text-black" />
              ) : (
                <Play className="w-4 h-4 fill-current text-black ml-0.5" />
              )}
            </button>

            {/* Next Track */}
            <button
              onClick={() => {
                haptic.impactLight();
                nextTrack();
              }}
              className="p-1.5 rounded-full text-white/70 hover:text-white active:scale-90 transition-all"
              title="Next Track"
              aria-label="Next Track"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            {/* Repeat */}
            <button
              onClick={() => {
                haptic.impactLight();
                cycleRepeat();
              }}
              className={`p-1.5 rounded-full transition-colors ${
                repeat !== 'off' ? 'text-[#00e5ff]' : 'text-white/40 hover:text-white'
              }`}
              title={`Repeat: ${repeat}`}
              aria-label={`Repeat: ${repeat}`}
            >
              {repeat === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
