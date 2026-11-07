import React, { useEffect, useRef } from 'react';
import { ChevronUp, Languages, AlertCircle, RefreshCw, Music, Sparkles, BadgeCheck } from 'lucide-react';
import { useAudioStore } from '../../stores/useAudioStore';
import { Track, LyricsMode } from '../../types/audio';

interface IntegratedLyricsPanelProps {
  currentTrack: Track;
  onScrollToPlayer: () => void;
}

export const IntegratedLyricsPanel: React.FC<IntegratedLyricsPanelProps> = ({
  currentTrack,
  onScrollToPlayer,
}) => {
  const currentTime = useAudioStore((state) => state.currentTime);
  const seek = useAudioStore((state) => state.seek);
  const lyricsState = useAudioStore((state) => state.lyricsState);
  const setLyricsMode = useAudioStore((state) => state.setLyricsMode);

  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Guard against stale previous song lyrics
  const isTrackMismatch = !!(currentTrack && lyricsState.trackId && lyricsState.trackId !== currentTrack.id);

  // Automatically fetch lyrics if not loaded for current track
  useEffect(() => {
    if (currentTrack && (!lyricsState.trackId || lyricsState.trackId !== currentTrack.id)) {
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

  // Smooth scroll active line into center
  useEffect(() => {
    if (activeLineRef.current && containerRef.current && activeIndex >= 0) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex]);

  const handleRetry = () => {
    useAudioStore.getState().fetchLyricsForTrack(currentTrack, { forceRefresh: true });
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-4 select-none">
      {/* 1. Header Bar: "Lyrics" title, Language Switcher & "Back to Player" button */}
      <div className="flex items-center justify-between pb-2 border-b border-white/10 px-1">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-aura-cyan shadow-[0_0_10px_rgba(0,229,255,0.8)]" />
          <h2 className="text-base font-bold text-white tracking-wide uppercase font-mono">
            Lyrics
          </h2>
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
        <div className="flex items-center justify-between gap-2 p-1.5 rounded-xl bg-black/40 border border-white/[0.08]">
          <div className="flex items-center gap-1.5 px-2 text-[11px] text-white/60">
            <Languages className="w-3.5 h-3.5 text-aura-cyan" />
            <span className="capitalize">{provenance?.sourceLanguage || 'Original'}</span>
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'original', label: 'Original' },
                { id: 'translated', label: 'English' },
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
      )}

      {/* 3. Lyrics Body Card */}
      <div
        ref={containerRef}
        className="w-full min-h-[420px] max-h-[620px] overflow-y-auto rounded-3xl bg-[#0f1017]/90 border border-white/10 p-5 sm:p-6 shadow-2xl backdrop-blur-2xl flex flex-col scroll-smooth scrollbar-none [mask-image:linear-gradient(to_bottom,transparent_0%,black_8%,black_92%,transparent_100%)]"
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
          <div className="flex flex-col gap-5 py-6">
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

              return (
                <div
                  key={idx}
                  ref={isActive ? activeLineRef : null}
                  onClick={() => seek(line.time)}
                  className={`flex flex-col text-left transition-all duration-300 cursor-pointer select-none rounded-xl p-2 ${
                    isActive
                      ? 'scale-[1.02] bg-white/[0.06] shadow-sm'
                      : isPast
                      ? 'opacity-40 hover:opacity-75'
                      : 'opacity-25 hover:opacity-60'
                  }`}
                  title={`Seek to ${Math.floor(line.time / 60)}:${Math.floor(line.time % 60)
                    .toString()
                    .padStart(2, '0')}`}
                >
                  <p
                    className={`font-bold tracking-tight transition-colors leading-relaxed ${
                      isActive
                        ? 'text-aura-cyan text-[19px] sm:text-[21px] font-black drop-shadow-[0_0_15px_rgba(0,229,255,0.5)]'
                        : isPast
                        ? 'text-slate-300 text-[16px] sm:text-[17px]'
                        : 'text-slate-500 text-[16px] sm:text-[17px]'
                    }`}
                  >
                    {primaryText || '♪'}
                  </p>

                  {currentMode === 'dual' && secondaryText && (
                    <p
                      className={`mt-0.5 text-xs sm:text-sm font-medium tracking-normal ${
                        isActive ? 'text-purple-300' : 'text-purple-400/40'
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

      {/* 4. Provenance & Attribution Footer */}
      {provenance && (
        <div className="px-3 py-1 flex items-center justify-between text-[10px] text-white/40">
          <div className="flex items-center gap-1">
            <BadgeCheck className="w-3 h-3 text-aura-cyan" />
            <span>{provenance.provider} • Verified Audio Stream</span>
          </div>
          <span>AURA Sound</span>
        </div>
      )}
    </div>
  );
};
