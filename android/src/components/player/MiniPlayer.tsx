import React, { useRef } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useUIStore } from '../../stores/useUIStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { useFeatureFlag } from '../../services/featureFlags.service';
import { TrackArtwork } from '../common/TrackArtwork';
import { Play, Pause, SkipForward, Heart } from 'lucide-react';

export const MiniPlayer: React.FC = () => {
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const togglePlay = useAudioStore((state) => state.togglePlay);
  const nextTrack = useAudioStore((state) => state.nextTrack);
  const prevTrack = useAudioStore((state) => state.prevTrack);
  const currentTime = useAudioStore((state) => state.currentTime);
  const duration = useAudioStore((state) => state.duration);
  const actualQuality = useAudioStore((state) => state.actualDeliveredQuality);

  const isLiked = useLibraryStore((state) => (currentTrack ? state.isLiked(currentTrack.id) : false));
  const toggleLike = useLibraryStore((state) => state.toggleLike);

  const setFullscreenPlayerOpen = useUIStore((state) => state.setFullscreenPlayerOpen);
  const isFullscreenPlayerOpen = useUIStore((state) => state.isFullscreenPlayerOpen);

  const gestures = useSettingsStore((state) => state.gestures);
  const isGesturePlayerEnabled = useFeatureFlag('gesturePlayer') && (gestures?.enabled !== false);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  if (!currentTrack || isFullscreenPlayerOpen) return null;

  const percent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const sensitivity = gestures?.sensitivity || 'medium';
  const thresholdX = sensitivity === 'high' ? 35 : sensitivity === 'low' ? 75 : 50;
  const thresholdY = sensitivity === 'high' ? -25 : sensitivity === 'low' ? -55 : -35;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isGesturePlayerEnabled) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, [role="slider"], input')) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!isGesturePlayerEnabled || touchStartX.current === null || touchStartY.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);

    // 1. Horizontal swipe: left = next, right = prev
    if (absX > thresholdX && absX > absY * 1.3) {
      if (deltaX < -thresholdX) {
        nextTrack();
      } else if (deltaX > thresholdX) {
        prevTrack();
      }
      return;
    }

    // 2. Vertical swipe up to expand full player
    if (deltaY < thresholdY && absY > absX * 1.2) {
      setFullscreenPlayerOpen(true);
      return;
    }
  };

  const qualityBadge = actualQuality?.isLossless
    ? 'LOSSLESS'
    : actualQuality?.qualityTier === 'HIGH'
    ? 'HQ'
    : currentTrack.codec === 'FLAC'
    ? 'LOSSLESS'
    : null;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onClick={() => setFullscreenPlayerOpen(true)}
      style={{
        backgroundColor: 'rgba(12, 13, 18, 0.96)',
        borderColor: isPlaying ? 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.2)' : 'rgba(255, 255, 255, 0.08)',
        boxShadow: isPlaying ? '0 12px 32px -8px rgba(0, 0, 0, 0.8), 0 0 20px -5px rgba(var(--aura-accent-rgb, 0, 229, 255), 0.12)' : '0 12px 30px -10px rgba(0, 0, 0, 0.75)',
      }}
      className="fixed bottom-[calc(var(--mobile-nav-height,3.5rem)+var(--safe-area-bottom,0px)+0.375rem)] md:bottom-0 left-2 right-2 md:left-0 md:right-0 z-30 md:z-40 rounded-2xl md:rounded-none backdrop-blur-2xl border md:border-t md:border-x-0 md:border-b-0 px-3 py-2.5 select-none transition-all cursor-pointer overflow-hidden active:scale-[0.995]"
    >
      {/* Top Track Progress Bar with Accent Shimmer */}
      <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-white/[0.08]">
        <div
          className="h-full transition-all duration-200"
          style={{
            width: `${percent}%`,
            background: 'linear-gradient(90deg, var(--aura-accent, #00e5ff), #8b5cf6)',
          }}
        />
      </div>

      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        {/* Left: Thumbnail & Track Metadata */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className={`relative w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-[#121319] border transition-all duration-300 shadow-sm ${
            isPlaying ? 'border-[var(--aura-accent,#00e5ff)]/40 shadow-[0_0_12px_rgba(0,229,255,0.2)]' : 'border-white/10'
          }`}>
            <TrackArtwork
              artworkUrl={currentTrack.artwork}
              title={currentTrack.title}
              artist={currentTrack.artist}
              accentColor={currentTrack.accentColor}
              className={`w-full h-full object-cover transition-transform duration-500 ${
                isPlaying ? 'scale-105' : ''
              }`}
            />
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className={`text-sm font-semibold truncate leading-tight transition-colors ${
                isPlaying ? 'text-white' : 'text-slate-200'
              }`}>
                {currentTrack.title}
              </span>
              {isPlaying && (
                <div className="flex items-end gap-[2px] h-3 shrink-0 px-0.5">
                  <span className="w-[2px] h-2.5 bg-[var(--aura-accent,#00e5ff)] rounded-full animate-[eqBarPulse_0.8s_ease-in-out_infinite]" />
                  <span className="w-[2px] h-3 bg-[var(--aura-accent,#00e5ff)] rounded-full animate-[eqBarPulse_0.8s_ease-in-out_0.2s_infinite]" />
                  <span className="w-[2px] h-1.5 bg-[var(--aura-accent,#00e5ff)] rounded-full animate-[eqBarPulse_0.8s_ease-in-out_0.4s_infinite]" />
                </div>
              )}
              {qualityBadge && (
                <span
                  className="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold shrink-0"
                  style={{
                    backgroundColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.15)',
                    color: 'var(--aura-accent, #00e5ff)',
                    border: '1px solid rgba(var(--aura-accent-rgb, 0, 229, 255), 0.25)',
                  }}
                >
                  {qualityBadge}
                </span>
              )}
            </div>
            <span className="text-xs text-slate-400 truncate mt-0.5 leading-tight">
              {currentTrack.artist}
            </span>
          </div>
        </div>

        {/* Right: Tactile Touch Controls */}
        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          {/* Like */}
          <button
            onClick={() => toggleLike(currentTrack)}
            className={`p-2 rounded-full hover:bg-white/[0.08] transition-all active:scale-90 ${
              isLiked ? '' : 'text-slate-400 hover:text-white'
            }`}
            style={isLiked ? { color: 'var(--aura-accent, #00e5ff)' } : undefined}
            title={isLiked ? 'Remove Like' : 'Like'}
          >
            <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
          </button>

          {/* Play / Pause */}
          <button
            onClick={togglePlay}
            className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:bg-slate-100 transition-all active:scale-90 shadow-md ml-0.5"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current stroke-[2]" />
            ) : (
              <Play className="w-4 h-4 fill-current translate-x-0.5 stroke-[2]" />
            )}
          </button>

          {/* Next Track */}
          <button
            onClick={nextTrack}
            className="p-2 rounded-full text-slate-300 hover:text-white hover:bg-white/[0.08] transition-all active:scale-90"
            title="Next Track"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>
        </div>
      </div>
    </div>
  );
};
