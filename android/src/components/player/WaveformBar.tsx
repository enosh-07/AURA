import React, { useState, useRef, useEffect } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { haptic } from '../../services/hapticService';

export const WaveformBar: React.FC<{
  showTime?: boolean;
  className?: string;
  accentColor?: string;
  alwaysShowThumb?: boolean;
  variant?: 'default' | 'minimal';
}> = ({
  showTime = true,
  className = '',
  accentColor,
  alwaysShowThumb = false,
  variant = 'default',
}) => {
  const currentTime = useAudioStore((state) => state.currentTime);
  const duration = useAudioStore((state) => state.duration);
  const seek = useAudioStore((state) => state.seek);
  const isBuffering = useAudioStore((state) => state.isBuffering);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [optimisticSeekTime, setOptimisticSeekTime] = useState<number | null>(null);
  const [showRemaining, setShowRemaining] = useState(true);
  const optimisticTimerRef = useRef<any>(null);

  useEffect(() => {
    if (optimisticSeekTime !== null && Math.abs(currentTime - optimisticSeekTime) < 1.0) {
      setOptimisticSeekTime(null);
    }
  }, [currentTime, optimisticSeekTime]);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const lastScrubSecRef = useRef<number>(-1);

  const formatTime = (secs: number) => {
    if (Number.isNaN(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const formatRemainingTime = (secs: number) => {
    if (Number.isNaN(secs) || secs < 0) return '-0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `-${m}:${s.toString().padStart(2, '0')}`;
  };

  const effectiveTime = isScrubbing && scrubTime !== null ? scrubTime : (optimisticSeekTime !== null ? optimisticSeekTime : currentTime);
  const percent = duration > 0 ? Math.min(100, Math.max(0, (effectiveTime / duration) * 100)) : 0;
  const remainingSecs = Math.max(0, duration - effectiveTime);

  const getPositionFromEvent = (clientX: number) => {
    if (!barRef.current || duration <= 0) return 0;
    const rect = barRef.current.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return pos * duration;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    setIsScrubbing(true);
    haptic.selection();
    const time = getPositionFromEvent(e.touches[0].clientX);
    lastScrubSecRef.current = Math.floor(time);
    setScrubTime(time);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    const time = getPositionFromEvent(e.touches[0].clientX);
    setScrubTime(time);
    const sec = Math.floor(time);
    if (sec !== lastScrubSecRef.current) {
      lastScrubSecRef.current = sec;
      haptic.tick();
    }
  };

  const lastTouchEndRef = useRef(0);

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    lastTouchEndRef.current = Date.now();
    if (isScrubbing && scrubTime !== null) {
      const target = scrubTime;
      seek(target);
      haptic.impactLight();
      setOptimisticSeekTime(target);
      if (optimisticTimerRef.current) clearTimeout(optimisticTimerRef.current);
      optimisticTimerRef.current = setTimeout(() => {
        setOptimisticSeekTime(null);
      }, 700);
    }
    setIsScrubbing(false);
    setScrubTime(null);
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Discard synthetic mouse click triggered by touch release within 400ms
    if (Date.now() - lastTouchEndRef.current < 400) return;
    if (!barRef.current || duration <= 0) return;
    const time = getPositionFromEvent(e.clientX);
    seek(time);
    haptic.impactLight();
    setOptimisticSeekTime(time);
    if (optimisticTimerRef.current) clearTimeout(optimisticTimerRef.current);
    optimisticTimerRef.current = setTimeout(() => {
      setOptimisticSeekTime(null);
    }, 700);
  };

  const isMinimal = variant === 'minimal';

  return (
    <div className={`flex flex-col gap-1.5 w-full select-none ${className}`}>
      {/* Slider Track */}
      <div
        ref={barRef}
        onClick={handleClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative h-5 w-full flex items-center cursor-pointer group touch-none"
      >
        {/* Inactive Track */}
        <div
          className={`w-full rounded-full overflow-hidden transition-all duration-150 ${
            isMinimal
              ? 'h-[3.5px] bg-white/20 group-hover:h-[4.5px] group-active:h-[4.5px]'
              : 'h-1 bg-white/[0.12] group-hover:h-1.5 group-active:h-1.5'
          }`}
        >
          {/* Active Fill */}
          <div
            className="h-full rounded-full transition-all duration-75 relative"
            style={{
              width: `${percent}%`,
              background: isMinimal
                ? (accentColor || 'rgba(255, 255, 255, 0.95)')
                : (accentColor
                  ? `linear-gradient(90deg, ${accentColor}, #a855f7)`
                  : 'linear-gradient(90deg, var(--aura-accent, #00e5ff), var(--aura-accent-secondary, #38bdf8))'),
            }}
          >
            {isBuffering && <div className="absolute inset-0 bg-white/40 animate-pulse" />}
          </div>
        </div>

        {/* Thumb */}
        <div
          className={`absolute rounded-full -translate-x-1/2 pointer-events-none transition-transform duration-150 ${
            isMinimal
              ? `w-3 h-3 bg-white shadow-[0_1px_4px_rgba(0,0,0,0.5)] ${
                  isScrubbing ? 'scale-125' : alwaysShowThumb ? 'scale-100' : 'scale-0 group-hover:scale-100 group-active:scale-100'
                }`
              : `w-3.5 h-3.5 ${
                  isScrubbing ? 'scale-125' : alwaysShowThumb ? 'scale-100' : 'scale-0 group-hover:scale-100 group-active:scale-100'
                }`
          }`}
          style={{
            left: `${percent}%`,
            backgroundColor: isMinimal ? 'white' : (accentColor || 'white'),
            boxShadow: isMinimal
              ? '0 1px 4px rgba(0,0,0,0.5)'
              : (accentColor ? `0 0 12px ${accentColor}` : '0 0 12px var(--aura-accent-glow, rgba(0, 229, 255, 0.5))'),
          }}
        />
      </div>

      {/* Timestamps */}
      {showTime && (
        <div className={`flex justify-between items-center px-0.5 ${
          isMinimal ? 'text-[12px] font-medium text-white/50 tracking-normal tabular-nums' : 'text-xs font-mono text-slate-400'
        }`}>
          <span>{formatTime(effectiveTime)}</span>
          {isBuffering ? (
            <span
              className="text-[10px] uppercase tracking-wider animate-pulse font-sans font-medium"
              style={{ color: accentColor || 'var(--aura-accent, #00e5ff)' }}
            >
              Buffering...
            </span>
          ) : (
            <span
              onClick={(e) => {
                e.stopPropagation();
                haptic.selection();
                setShowRemaining(!showRemaining);
              }}
              className="cursor-pointer active:opacity-60 transition-opacity"
              title="Tap to toggle remaining / total time"
            >
              {showRemaining ? formatRemainingTime(remainingSecs) : formatTime(duration)}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
