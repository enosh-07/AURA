import React, { useEffect, useRef } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useUIStore } from '../../stores/useUIStore';
import { LyricsMode } from '../../types/audio';
import { computeLyricLineProgress } from '../../utils/lyricsProgress';
import {
  Mic2,
  X,
  Music,
  Sparkles,
  AlertCircle,
  RefreshCw,
  Languages,
  BadgeCheck,
  Check,
} from 'lucide-react';

export const LyricsView: React.FC<{ isEmbedded?: boolean }> = ({ isEmbedded = false }) => {
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const currentTime = useAudioStore((state) => state.currentTime);
  const seek = useAudioStore((state) => state.seek);
  const lyricsState = useAudioStore((state) => state.lyricsState);
  const setLyricsMode = useAudioStore((state) => state.setLyricsMode);
  const isLyricsOpen = useUIStore((state) => state.isLyricsOpen);
  const setLyricsOpen = useUIStore((state) => state.setLyricsOpen);

  // Guard against stale previous song lyrics
  const isTrackMismatch = !!(currentTrack && lyricsState.trackId && lyricsState.trackId !== currentTrack.id);

  useEffect(() => {
    if (currentTrack && (!lyricsState.trackId || lyricsState.trackId !== currentTrack.id)) {
      useAudioStore.getState().fetchLyricsForTrack(currentTrack).catch(() => {});
    }
  }, [currentTrack?.id]);

  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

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

  if (!isEmbedded && !isLyricsOpen) return null;

  const handleRetry = () => {
    if (currentTrack) {
      useAudioStore.getState().fetchLyricsForTrack(currentTrack, { forceRefresh: true });
    }
  };

  const renderLyricsBody = () => {
    // 1. Loading State
    if (lyricsState.status === 'loading' || isTrackMismatch) {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-4 my-auto">
          <div className="w-12 h-12 rounded-2xl bg-aura-cyan/15 border border-aura-cyan/30 flex items-center justify-center text-aura-cyan shadow-glow-cyan animate-pulse">
            <Sparkles className="w-6 h-6 animate-spin" />
          </div>
          <div>
            <p className="text-sm font-bold text-white tracking-wide">Synchronizing Live Lyrics</p>
            <p className="text-xs text-aura-muted mt-1">
              Retrieving timestamps & universal English translation...
            </p>
          </div>
        </div>
      );
    }

    // 2. Instrumental State
    if (lyricsState.isInstrumental || lyricsState.status === 'instrumental') {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-4 my-auto">
          <div className="w-12 h-12 rounded-2xl bg-aura-cyan/15 border border-aura-cyan/30 flex items-center justify-center text-aura-cyan">
            <Music className="w-6 h-6 opacity-80" />
          </div>
          <div>
            <p className="text-sm font-bold text-white">Instrumental Track</p>
            <p className="text-xs text-aura-muted mt-0.5">Enjoy the pure instrumental frequencies</p>
          </div>
        </div>
      );
    }

    // 3. Real Live Synchronized Lyrics with 3 Modes (Original, English, Dual)
    if (hasSync) {
      return (
        <div className="w-full flex flex-col items-center gap-3.5 sm:gap-4 py-4">
          {lines.map((line, idx) => {
            const isActive = idx === activeIndex;
            const isPast = idx < activeIndex;

            // Choose display text based on active mode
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
                onClick={() => seek(line.time)}
                title={`Seek to ${Math.floor(line.time / 60)}:${Math.floor(line.time % 60).toString().padStart(2, '0')}`}
                className="flex flex-col items-center text-center transition-colors duration-200 cursor-pointer max-w-2xl select-none px-4 py-1.5 rounded-xl hover:bg-white/[0.04]"
              >
                {/* Primary Lyric Line */}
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
                  className={`text-center tracking-normal leading-relaxed transition-colors ${
                    isActive
                      ? 'text-lg sm:text-xl font-bold'
                      : isPast
                      ? 'text-slate-300/70 text-sm sm:text-base font-medium'
                      : 'text-slate-300/80 text-sm sm:text-base font-medium'
                  }`}
                >
                  {primaryText || '♪'}
                </p>

                {/* Secondary Lyric Line (Dual Mode) */}
                {currentMode === 'dual' && secondaryText && (
                  <p
                    className={`mt-1 text-center text-xs sm:text-sm font-normal tracking-normal transition-colors ${
                      isActive
                        ? 'text-slate-300'
                        : 'text-slate-400/75'
                    }`}
                  >
                    {secondaryText}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    // 4. Plain (Non-Synchronized) Lyrics
    const plainText =
      currentMode === 'translated'
        ? lyricsState.plainTranslation || lyricsState.plainLyrics || currentTrack?.plainLyrics
        : lyricsState.plainLyrics || currentTrack?.plainLyrics;

    if (plainText) {
      return (
        <div className="flex flex-col items-center gap-3 py-4 max-w-xl text-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] sm:text-xs font-mono text-aura-muted">
            <AlertCircle className="w-3 h-3 text-aura-amber" />
            <span>Synchronized timestamps unavailable • Plain text</span>
          </span>

          {currentMode === 'dual' && lyricsState.plainTranslation ? (
            <div className="flex flex-col gap-4 text-left px-4">
              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10">
                <span className="text-[10px] font-bold uppercase text-aura-cyan tracking-wider block mb-1">
                  English Translation
                </span>
                <p className="text-white whitespace-pre-line leading-relaxed text-sm sm:text-base">
                  {lyricsState.plainTranslation}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
                <span className="text-[10px] font-bold uppercase text-[#c084fc] tracking-wider block mb-1">
                  Original ({provenance?.sourceLanguage || 'Original'})
                </span>
                <p className="text-slate-300 whitespace-pre-line leading-relaxed text-sm sm:text-base">
                  {lyricsState.plainLyrics}
                </p>
              </div>
            </div>
          ) : (
            <div className="text-slate-200 whitespace-pre-line leading-relaxed text-sm sm:text-base font-medium px-4">
              {plainText}
            </div>
          )}
        </div>
      );
    }

    // 5. Error State
    if (lyricsState.status === 'error') {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-3 text-aura-muted my-auto text-center px-4 py-6">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white/90">Unable to Fetch Lyrics</p>
            <p className="text-xs text-aura-muted mt-1 max-w-xs">{lyricsState.error || 'Connection or service error'}</p>
          </div>
          <button
            onClick={handleRetry}
            className="mt-2 flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold active:scale-95 transition-all border border-white/10 shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Search</span>
          </button>
        </div>
      );
    }

    // 6. Missing / Not Found State
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-aura-muted my-auto text-center px-4 py-6">
        <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-slate-400">
          <Music className="w-6 h-6 opacity-40 text-aura-cyan" />
        </div>
        <div>
          <p className="text-sm font-semibold text-white/90">No Verified Lyrics Found</p>
          <p className="text-xs text-aura-muted mt-1 max-w-xs">
            {currentTrack ? `No verified timestamped lyrics for "${currentTrack.title}"` : 'Enjoy the audio stream'}
          </p>
        </div>
        <button
          onClick={handleRetry}
          className="mt-2 flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white text-xs font-medium active:scale-95 transition-all border border-white/10"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Search Again</span>
        </button>
      </div>
    );
  };

  const content = (
    <div className="flex flex-col h-full w-full">
      {/* Top Header if not embedded */}
      {!isEmbedded && (
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-aura-cyan/20 border border-aura-cyan/30 flex items-center justify-center text-aura-cyan shadow-glow-cyan/20 shrink-0">
              <Mic2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-white truncate">Live Lyrics & Translation</h2>
              <p className="text-xs text-aura-muted truncate">
                {currentTrack ? `${currentTrack.title} — ${currentTrack.artist}` : 'No track playing'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setLyricsOpen(false)}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-aura-muted hover:text-white transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Language Mode Selector Bar (Experience B: Original, English Translation, Dual) */}
      {(hasSync || lyricsState.plainLyrics) && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 px-4 sm:px-6 py-2.5 bg-black/40 border-b border-white/[0.06]">
          {/* Source Language Tag */}
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Languages className="w-3.5 h-3.5 text-aura-cyan" />
            {isEnglishOriginal ? (
              <span className="font-medium text-slate-400">
                Original Language: <strong className="text-white">English</strong>
              </span>
            ) : (
              <span className="font-medium text-slate-400">
                Original: <strong className="text-[#c084fc]">{provenance?.sourceLanguage || 'Non-English'}</strong> → <strong className="text-[var(--aura-accent,#00e5ff)]">English</strong>
              </span>
            )}
          </div>

          {/* 3-Way Mode Switcher (Disabled if already English) */}
          {!isEnglishOriginal && (
            <div className="flex items-center bg-white/[0.04] p-1 rounded-xl border border-white/[0.08]">
              {(
                [
                  { id: 'original', label: 'Original' },
                  { id: 'translated', label: 'English' },
                  { id: 'dual', label: 'Dual (Orig + Eng)' },
                ] as const
              ).map((mode) => {
                const isSelected = currentMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    onClick={() => setLyricsMode(mode.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all active:scale-95 ${
                      isSelected
                        ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-black shadow-[0_0_15px_rgba(0,229,255,0.35)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Lyrics Scrollable Container with Ambient Vertical Fade */}
      <div
        ref={containerRef}
        className="flex-1 w-full overflow-y-auto px-4 py-16 sm:py-24 flex flex-col items-center scroll-smooth scrollbar-none [mask-image:linear-gradient(to_bottom,transparent_0%,black_12%,black_88%,transparent_100%)]"
      >
        {renderLyricsBody()}
      </div>

      {/* Provenance & Synchronization Footer */}
      {provenance && (
        <div className="px-4 py-2 border-t border-white/[0.06] bg-black/30 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5">
            <BadgeCheck className="w-3.5 h-3.5 text-aura-cyan" />
            <span>
              {provenance.isSynchronized ? 'Synchronized Timestamps' : 'Unsynchronized'} • {provenance.provider}
            </span>
          </div>

          <span className="text-[10px] text-slate-500 font-mono">
            {provenance.isMachineGenerated ? 'Meaning-Preserving Translation' : 'Verified Translation'}
          </span>
        </div>
      )}
    </div>
  );

  if (isEmbedded) {
    return <div className="h-full w-full flex flex-col">{content}</div>;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xl animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-3xl h-[85vh] bg-aura-card border border-aura-border rounded-3xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {content}
      </div>
    </div>
  );
};
