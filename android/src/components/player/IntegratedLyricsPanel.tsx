import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  Languages,
  AlertCircle,
  RefreshCw,
  Music,
  Sparkles,
  BadgeCheck,
  Zap,
} from 'lucide-react';
import { useAudioStore } from '../../stores/useAudioStore';
import { Track, LyricsMode } from '../../types/audio';
import { computeLyricLineProgress } from '../../utils/lyricsProgress';

interface IntegratedLyricsPanelProps {
  currentTrack: Track;
  onScrollToPlayer: () => void;
  isLyricsVisible?: boolean;
}

export const IntegratedLyricsPanel: React.FC<IntegratedLyricsPanelProps> = ({
  currentTrack,
  onScrollToPlayer,
  isLyricsVisible = false,
}) => {
  const currentTime = useAudioStore((state) => state.currentTime);
  const seek = useAudioStore((state) => state.seek);
  const lyricsState = useAudioStore((state) => state.lyricsState);
  const setLyricsMode = useAudioStore((state) => state.setLyricsMode);
  const retryTranslation = useAudioStore((state) => state.retryTranslation);

  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // User-driven follow-lyrics state: when user manually scrolls, auto-scroll pauses
  const [isAutoFollowEnabled, setIsAutoFollowEnabled] = useState(true);

  // Guard against stale previous song lyrics
  const isTrackMismatch = !!(currentTrack && lyricsState.trackId && lyricsState.trackId !== currentTrack.id);

  // Automatically fetch lyrics if not loaded for current track
  useEffect(() => {
    if (currentTrack && (!lyricsState.trackId || lyricsState.trackId !== currentTrack.id)) {
      setIsAutoFollowEnabled(true);
      useAudioStore.getState().fetchLyricsForTrack(currentTrack).catch(() => {});
    }
  }, [currentTrack.id]);

  const lines = lyricsState.lines || [];
  const hasSync = lyricsState.hasSync && lines.length > 0;
  const currentMode: LyricsMode = lyricsState.lyricsMode || 'translated';
  const provenance = lyricsState.translationProvenance;
  const isEnglishOriginal = provenance?.sourceLanguage === 'English' || lyricsState.translationStatus === 'not_needed';

  // Determine active line index based on current playback time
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

  // Smooth scroll active line into center ONLY inside the lyrics container
  // CRITICAL FIX: NEVER call activeLineRef.current.scrollIntoView(), as that scrolls
  // the parent fullscreen container and pulls the entire page away from the music player!
  useEffect(() => {
    if (!isLyricsVisible || !isAutoFollowEnabled || activeIndex < 0) return;
    const container = containerRef.current;
    const activeEl = activeLineRef.current;
    if (!container || !activeEl) return;

    const targetTop = activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeIndex, isLyricsVisible, isAutoFollowEnabled]);

  const handleResumeFollow = () => {
    setIsAutoFollowEnabled(true);
    const container = containerRef.current;
    const activeEl = activeLineRef.current;
    if (container && activeEl) {
      const targetTop = activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: 'smooth',
      });
    }
  };

  const handleLineTap = (time: number) => {
    setIsAutoFollowEnabled(true);
    seek(time);
  };

  const handleRetry = () => {
    useAudioStore.getState().fetchLyricsForTrack(currentTrack, { forceRefresh: true });
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-3 select-none">
      {/* 1. Header Bar: "Lyrics" title, Language Provenance & "Back to Player" button */}
      <div className="flex items-center justify-between pb-2 border-b border-white/10 px-1">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-aura-cyan shadow-[0_0_10px_rgba(0,229,255,0.8)]" />
          <h2 className="text-base font-bold text-white tracking-wide uppercase font-mono">
            Lyrics
          </h2>
          {provenance?.cached && (
            <span className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-semibold">
              <Zap className="w-2.5 h-2.5" />
              <span>Cached</span>
            </span>
          )}
        </div>

        {/* Return to Player Shortcut */}
        <button
          onClick={onScrollToPlayer}
          className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.14] active:scale-95 text-xs font-semibold text-white/80 hover:text-white transition-all border border-white/10 shadow-sm"
          title="Scroll back to Now Playing player"
        >
          <ChevronUp className="w-3.5 h-3.5" />
          <span>Player</span>
        </button>
      </div>

      {/* 2. Language Mode Switcher Bar */}
      {(hasSync || lyricsState.plainLyrics) && !isEnglishOriginal && (
        <div className="flex flex-col gap-2 p-2 rounded-2xl bg-black/40 border border-white/[0.08]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 px-1 text-[11px] text-white/70">
              <Languages className="w-3.5 h-3.5 text-aura-cyan" />
              <span className="font-semibold text-white/90">
                {provenance?.sourceLanguage || 'Detected Language'}
              </span>
              <span className="text-white/40">→</span>
              <span className="text-aura-cyan font-semibold">English</span>
            </div>

            <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-xl border border-white/5">
              {(
                [
                  { id: 'translated', label: 'English' },
                  { id: 'original', label: 'Original' },
                  { id: 'dual', label: 'Dual' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  onClick={() => setLyricsMode(mode.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all active:scale-95 ${
                    currentMode === mode.id
                      ? 'bg-aura-cyan text-black font-bold shadow-[0_0_12px_rgba(0,229,255,0.4)]'
                      : 'text-white/60 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          {/* Translation Status Alerts */}
          {lyricsState.translationStatus === 'translating' && (
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-aura-cyan/10 border border-aura-cyan/20 text-aura-cyan text-[11px] font-medium animate-pulse">
              <Sparkles className="w-3 h-3 animate-spin" />
              <span>Translating non-English lyrics to English...</span>
            </div>
          )}

          {lyricsState.translationStatus === 'unavailable' && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px]">
              <span className="truncate">English translation currently unavailable</span>
              <button
                onClick={retryTranslation}
                className="underline hover:text-white font-semibold shrink-0"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. Lyrics Body Card */}
      <div
        ref={containerRef}
        onTouchStart={() => setIsAutoFollowEnabled(false)}
        onWheel={() => setIsAutoFollowEnabled(false)}
        className="w-full min-h-[420px] max-h-[600px] overflow-y-auto rounded-3xl bg-[#0d0e15]/95 border border-white/10 p-5 sm:p-6 shadow-2xl flex flex-col scroll-smooth scrollbar-none relative"
      >
        {/* Loading State */}
        {(lyricsState.status === 'loading' || isTrackMismatch) && (
          <div className="flex flex-col items-center justify-center my-auto py-12 gap-3 text-center">
            <div className="w-12 h-12 rounded-2xl bg-aura-cyan/15 border border-aura-cyan/30 flex items-center justify-center text-aura-cyan shadow-glow-cyan animate-pulse">
              <Sparkles className="w-6 h-6 animate-spin" />
            </div>
            <p className="text-sm font-bold text-white">Synchronizing Live Lyrics</p>
            <p className="text-xs text-white/50">Retrieving timestamped lyrics & translations...</p>
          </div>
        )}

        {/* Instrumental State */}
        {lyricsState.isInstrumental && (
          <div className="flex flex-col items-center justify-center my-auto py-12 gap-3 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/60">
              <Music className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-white">Instrumental Track</p>
            <p className="text-xs text-white/50">Enjoy the pure instrumental frequencies</p>
          </div>
        )}

        {/* Synchronized Lines */}
        {hasSync && !isTrackMismatch && (
          <div className="flex flex-col gap-4 py-4">
            {lines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPast = idx < activeIndex;

              let primaryText = line.text;
              let secondaryText: string | null = null;

              if (currentMode === 'translated') {
                primaryText = line.translation || line.text;
              } else if (currentMode === 'dual') {
                if (line.translation && line.translation !== line.text) {
                  primaryText = line.translation;
                  secondaryText = line.text;
                } else {
                  primaryText = line.text;
                }
              }

              const nextLineTime = idx + 1 < lines.length ? lines[idx + 1]?.time : undefined;
              const lineProgress = isActive
                ? computeLyricLineProgress(currentTime, line.time, nextLineTime)
                : 0;
              const sweepPct = Math.round(lineProgress * 100);

              return (
                <div
                  key={idx}
                  ref={isActive ? activeLineRef : null}
                  onClick={() => handleLineTap(line.time)}
                  className="flex flex-col text-left cursor-pointer select-none py-1.5 px-2 rounded-xl transition-colors duration-200 hover:bg-white/[0.04]"
                  title={`Seek to ${Math.floor(line.time / 60)}:${Math.floor(line.time % 60)
                    .toString()
                    .padStart(2, '0')}`}
                >
                  <p
                    style={
                      isActive
                        ? {
                            backgroundImage: `linear-gradient(90deg, #ffffff ${sweepPct}%, rgba(255,255,255,0.44) ${Math.min(100, sweepPct + 10)}%)`,
                            WebkitBackgroundClip: 'text',
                            color: 'transparent',
                          }
                        : undefined
                    }
                    className={`tracking-normal leading-relaxed transition-colors duration-200 ${
                      isActive
                        ? 'text-[19px] sm:text-[21px] font-bold'
                        : isPast
                        ? 'text-slate-300/70 text-[16px] sm:text-[17px] font-medium'
                        : 'text-slate-300/80 text-[16px] sm:text-[17px] font-medium'
                    }`}
                  >
                    {primaryText || '♪'}
                  </p>

                  {currentMode === 'dual' && secondaryText && (
                    <p
                      className={`mt-1 text-xs sm:text-sm font-normal tracking-normal ${
                        isActive ? 'text-slate-300' : 'text-slate-400/75'
                      }`}
                    >
                      {secondaryText}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Plain Text Lyrics */}
        {!hasSync && !lyricsState.isInstrumental && lyricsState.status !== 'loading' && (lyricsState.plainLyrics || currentTrack.plainLyrics) && (
          <div className="flex flex-col gap-3 py-4 text-left">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] text-white/50 w-fit">
              <AlertCircle className="w-3 h-3 text-aura-amber" />
              <span>Plain text lyrics • Timestamps unavailable</span>
            </span>
            <p className="text-white/90 whitespace-pre-line leading-loose text-base font-medium pt-2">
              {currentMode === 'translated' && lyricsState.plainTranslation
                ? lyricsState.plainTranslation
                : lyricsState.plainLyrics || currentTrack.plainLyrics}
            </p>
          </div>
        )}

        {/* Error / Missing States */}
        {lyricsState.status === 'error' && (
          <div className="flex flex-col items-center justify-center my-auto py-12 gap-3 text-center">
            <AlertCircle className="w-8 h-8 text-rose-400" />
            <p className="text-sm font-bold text-white">Unable to Load Lyrics</p>
            <p className="text-xs text-white/50">{lyricsState.error || 'Connection or service error'}</p>
            <button
              onClick={handleRetry}
              className="mt-2 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold active:scale-95 transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Search</span>
            </button>
          </div>
        )}

        {lyricsState.status === 'not_found' && !hasSync && (
          <div className="flex flex-col items-center justify-center my-auto py-12 gap-3 text-center">
            <Music className="w-8 h-8 text-white/20" />
            <p className="text-sm font-bold text-white">No Verified Lyrics Found</p>
            <p className="text-xs text-white/50">No timestamped lyrics currently available for this track.</p>
            <button
              onClick={handleRetry}
              className="mt-2 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold active:scale-95 transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Search Again</span>
            </button>
          </div>
        )}
      </div>

      {/* Floating Follow-Lyrics Action Badge (shown when user manually scrolls away from active line) */}
      {!isAutoFollowEnabled && hasSync && activeIndex >= 0 && (
        <div className="flex justify-center -mt-2">
          <button
            onClick={handleResumeFollow}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-aura-cyan text-black text-xs font-bold shadow-[0_4px_16px_rgba(0,240,255,0.4)] active:scale-95 transition-all"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Follow Live Lyrics</span>
          </button>
        </div>
      )}

      {/* 4. Provenance & Attribution Footer */}
      {provenance && (
        <div className="px-3 py-1 flex items-center justify-between text-[10px] text-white/40">
          <div className="flex items-center gap-1">
            <BadgeCheck className="w-3 h-3 text-aura-cyan" />
            <span>
              {provenance.provider === 'original_source'
                ? 'Synced Lyrics • Original'
                : provenance.provider === 'AURA_Universal_Neural_Lyrics_Engine_v2'
                ? 'Synced Lyrics • Neural Translate'
                : `${provenance.provider} • Verified Stream`}
            </span>
          </div>
          <span>AURA Sound</span>
        </div>
      )}
    </div>
  );
};
