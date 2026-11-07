const fs = require('fs');

const content = `import React, { useRef, useState, useEffect } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useUIStore } from '../../stores/useUIStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { shareContent } from '../../platform';
import { WaveformBar } from './WaveformBar';
import { LyricsView } from '../lyrics/LyricsView';
import { TrackArtwork } from '../common/TrackArtwork';
import { RecommendedTracksSection } from './RecommendedTracksSection';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { extractArtworkPalette, ArtworkPalette } from '../../utils/paletteExtractor';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Sliders,
  Mic2,
  ListMusic,
  ChevronDown,
  Share2,
  Check,
  Radio,
  Disc3,
  Sparkles,
  ChevronRight,
} from 'lucide-react';

export const FullscreenPlayer: React.FC = () => {
  const isFullscreenPlayerOpen = useUIStore((state) => state.isFullscreenPlayerOpen);
  const setFullscreenPlayerOpen = useUIStore((state) => state.setFullscreenPlayerOpen);
  const fullPlayerTab = useAudioStore((state) => state.fullPlayerTab);
  const setFullPlayerTab = useAudioStore((state) => state.setFullPlayerTab);
  const setAudioLabOpen = useUIStore((state) => state.setAudioLabOpen);
  const setQueueDrawerOpen = useUIStore((state) => state.setQueueDrawerOpen);
  const setQualityPanelOpen = useUIStore((state) => state.setQualityPanelOpen);
  const openArtistView = useUIStore((state) => state.openArtistView);

  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const playbackContext = useAudioStore((state) => state.playbackContext);
  const actualDeliveredQuality = useAudioStore((state) => state.actualDeliveredQuality);
  const togglePlay = useAudioStore((state) => state.togglePlay);
  const nextTrack = useAudioStore((state) => state.nextTrack);
  const prevTrack = useAudioStore((state) => state.prevTrack);
  const shuffle = useAudioStore((state) => state.shuffle);
  const toggleShuffle = useAudioStore((state) => state.toggleShuffle);
  const repeat = useAudioStore((state) => state.repeat);
  const cycleRepeat = useAudioStore((state) => state.cycleRepeat);
  const playOnce = useAudioStore((state) => state.playOnce);
  const togglePlayOnce = useAudioStore((state) => state.togglePlayOnce);

  const appearance = useSettingsStore((state) => state.appearance);
  const liveVisualEffects = appearance.liveVisualEffects !== false && !appearance.reducedMotion;
  const dynamicArtworkBg = appearance.dynamicArtworkBg !== false;

  const isLiked = useLibraryStore((state) => (currentTrack ? state.isLiked(currentTrack.id) : false));
  const toggleLike = useLibraryStore((state) => state.toggleLike);

  const [copied, setCopied] = useState(false);
  const [palette, setPalette] = useState<ArtworkPalette>({
    primary: '#00e5ff',
    secondary: '#0284c7',
    ambient: '#07070a',
    glow: 'radial-gradient(circle at 50% 30%, rgba(0, 229, 255, 0.22) 0%, rgba(7, 7, 10, 0.96) 75%)',
    accentRgb: [0, 229, 255],
  });

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    if (!currentTrack) return;
    let isCancelled = false;

    extractArtworkPalette(currentTrack.artwork, currentTrack.accentColor || '#00e5ff')
      .then((extracted) => {
        if (!isCancelled) {
          setPalette(extracted);
        }
      })
      .catch(() => {});

    return () => {
      isCancelled = true;
    };
  }, [currentTrack?.artwork, currentTrack?.id, currentTrack?.accentColor]);

  if (!isFullscreenPlayerOpen || !currentTrack) return null;

  const handleMinimize = () => {
    setFullscreenPlayerOpen(false);
  };

  const handleShare = async () => {
    const success = await shareContent({
      title: currentTrack.title,
      text: \`Listening to "\${currentTrack.title}" by \${currentTrack.artist} on AURA\`,
      url: \`https://aura.app/track/\${encodeURIComponent(currentTrack.id)}?title=\${encodeURIComponent(
        currentTrack.title
      )}&artist=\${encodeURIComponent(currentTrack.artist)}\`,
    });
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Header swipe-down-to-minimize
  const headerTouchStartY = useRef<number | null>(null);
  const handleHeaderTouchStart = (e: React.TouchEvent) => {
    headerTouchStartY.current = e.touches[0].clientY;
  };
  const handleHeaderTouchEnd = (e: React.TouchEvent) => {
    if (headerTouchStartY.current === null) return;
    const deltaY = e.changedTouches[0].clientY - headerTouchStartY.current;
    headerTouchStartY.current = null;
    if (deltaY > 35) {
      handleMinimize();
    }
  };

  // Touch gesture handling
  const handleCardTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, [role="slider"], input, .touch-none')) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleCardTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);

    // Horizontal Swipe (Next/Previous Track)
    if (absX > 50 && absX > absY * 1.3) {
      if (deltaX < -50) {
        nextTrack();
      } else if (deltaX > 50) {
        prevTrack();
      }
      return;
    }

    // Vertical Swipe (Artwork / Lyrics Tab Switch & Minimize)
    if (absY > 60 && absY > absX * 1.3) {
      if (deltaY < -60) {
        if (fullPlayerTab === 'artwork') {
          setFullPlayerTab('live-lyrics');
        }
      } else if (deltaY > 60) {
        if (fullPlayerTab === 'live-lyrics' || fullPlayerTab === 'recommended') {
          setFullPlayerTab('artwork');
        } else {
          handleMinimize();
        }
      }
    }
  };

  // Determine truthful quality label
  const qualityLabel = actualDeliveredQuality?.isGenuineLossless
    ? 'GENUINE LOSSLESS'
    : actualDeliveredQuality?.isLossless
    ? 'LOSSLESS'
    : actualDeliveredQuality?.qualityTier === 'HI_RES_LOSSLESS'
    ? 'HI-RES'
    : actualDeliveredQuality?.qualityTier === 'HIGH'
    ? 'HIGH QUALITY'
    : currentTrack.codec === 'FLAC'
    ? 'LOSSLESS'
    : 'AUTO';

  return (
    <ErrorBoundary fallbackTitle="Player Encountered an Issue" onReset={handleMinimize}>
      <div
        className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden animate-in fade-in duration-300 select-none transition-colors duration-700"
        style={{
          backgroundColor: 'var(--aura-bg, #07070a)',
          backgroundImage: \`radial-gradient(circle at 50% 28%, \${palette.primary}26 0%, rgba(13, 14, 22, 0.96) 62%, #07070a 100%)\`,
        }}
      >
        {/* Dynamic Ambient Glow Layer */}
        {dynamicArtworkBg && (
          <>
            <div
              className="absolute inset-0 pointer-events-none transition-all duration-1000 ease-out"
              style={{ background: palette.glow, opacity: 0.92 }}
            />
            <div
              className={\`absolute top-1/4 left-1/2 -translate-x-1/2 w-[360px] h-[360px] rounded-full blur-[140px] pointer-events-none transition-all duration-1000 opacity-30 \${
                liveVisualEffects ? 'aura-live-gradient' : ''
              }\`}
              style={{ backgroundColor: palette.primary }}
            />
          </>
        )}

        {/* Top Header */}
        <header
          style={{ paddingTop: 'max(var(--safe-area-top, 0px), 12px)' }}
          className="relative z-20 flex flex-col px-5 pb-2 shrink-0"
          onTouchStart={handleHeaderTouchStart}
          onTouchEnd={handleHeaderTouchEnd}
        >
          {/* Swipe drag indicator */}
          <div
            onClick={handleMinimize}
            className="w-10 h-1 bg-white/20 hover:bg-white/40 active:bg-white/60 rounded-full mx-auto mb-3 cursor-pointer transition-colors"
            title="Swipe down to minimize"
          />

          <div className="flex items-center justify-between w-full">
            {/* Minimize button */}
            <button
              onClick={handleMinimize}
              className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.1] active:scale-90 flex items-center justify-center text-slate-300 hover:text-white transition-all border border-white/[0.06]"
              title="Minimize"
            >
              <ChevronDown className="w-5 h-5" />
            </button>

            {/* Context header */}
            <div className="flex flex-col items-center max-w-[200px] truncate text-center">
              <span className="text-[10px] font-mono tracking-widest uppercase text-slate-400">Playing From</span>
              <span className="text-xs font-semibold text-slate-200 truncate mt-0.5">
                {playbackContext?.name || currentTrack.album || 'AURA Music'}
              </span>
            </div>

            {/* Quality Indicator Pill */}
            <button
              onClick={() => setQualityPanelOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[10px] font-mono font-bold transition-all active:scale-95 shadow-sm"
              style={{ color: 'var(--aura-accent, #00e5ff)' }}
              title="Streaming Quality & Settings"
            >
              <Radio className="w-3 h-3 animate-pulse" style={{ color: 'var(--aura-accent, #00e5ff)' }} />
              <span>{qualityLabel}</span>
            </button>
          </div>
        </header>

        {/* Main Content: Artwork Stage / Lyrics View / Recommended Section */}
        <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 min-h-0 py-2">
          {fullPlayerTab === 'artwork' ? (
            <div
              onTouchStart={handleCardTouchStart}
              onTouchEnd={handleCardTouchEnd}
              className="w-full flex flex-col items-center justify-center my-auto"
            >
              {/* Immersive Album Artwork with Smooth Ambient Lighting */}
              <div className="relative group flex items-center justify-center w-full max-w-[320px]">
                <div
                  className={\`absolute inset-2 rounded-3xl opacity-45 blur-2xl transition-all duration-1000 pointer-events-none scale-105 \${
                    liveVisualEffects ? 'aura-live-gradient' : ''
                  }\`}
                  style={{ backgroundColor: palette.primary }}
                />

                <div
                  className={\`relative w-[76vw] max-w-[320px] aspect-square rounded-3xl overflow-hidden shadow-2xl border border-white/10 bg-[#12131a] transition-transform duration-500 ease-out cursor-pointer \${
                    isPlaying ? 'scale-100' : 'scale-[0.96]'
                  }\`}
                  onClick={() => setFullPlayerTab('live-lyrics')}
                  title="Tap to view Live Lyrics"
                >
                  <TrackArtwork
                    artworkUrl={currentTrack.artwork}
                    title={currentTrack.title}
                    artist={currentTrack.artist}
                    accentColor={palette.primary}
                    className="w-full h-full object-cover select-none"
                  />
                </div>
              </div>

              {/* Chic Jump-to-Recommended Pill */}
              <button
                onClick={() => setFullPlayerTab('recommended')}
                className="mt-4 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-slate-300 hover:text-white transition-all shadow-sm active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--aura-accent, #00e5ff)' }} />
                <span>Recommended Songs</span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          ) : fullPlayerTab === 'live-lyrics' ? (
            <div className="w-full h-full flex flex-col min-h-0 animate-in fade-in duration-200">
              <LyricsView isEmbedded />
            </div>
          ) : (
            <div className="w-full h-full flex flex-col min-h-0 animate-in fade-in duration-200 overflow-y-auto px-1 pt-1 pb-1 scrollbar-none">
              <RecommendedTracksSection />
            </div>
          )}
        </main>

        {/* Bottom Controls Area */}
        <footer
          style={{ paddingBottom: 'max(var(--safe-area-bottom, 0px), 20px)' }}
          className="relative z-20 w-full max-w-md mx-auto px-6 flex flex-col gap-3 shrink-0"
        >
          {/* Track Title, Artist, & Actions Row */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex-1 min-w-0 pr-2">
              <h1 className="text-xl font-bold text-white tracking-tight leading-snug truncate" title={currentTrack.title}>
                {currentTrack.title}
              </h1>
              <p
                onClick={() => {
                  const artistToken =
                    currentTrack.artistId ||
                    \`artist_\${encodeURIComponent(currentTrack.artist)}__\${encodeURIComponent(currentTrack.artist)}\`;
                  handleMinimize();
                  openArtistView(artistToken);
                }}
                className="text-sm font-medium text-slate-400 hover:text-[var(--aura-accent,#00e5ff)] transition-colors truncate mt-0.5 cursor-pointer"
              >
                {currentTrack.artist}
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* Share */}
              <button
                onClick={handleShare}
                className="p-2.5 rounded-full hover:bg-white/[0.08] text-slate-400 hover:text-white transition-all active:scale-90"
                title="Share"
              >
                {copied ? <Check className="w-5 h-5 text-emerald-400" /> : <Share2 className="w-5 h-5" />}
              </button>

              {/* Favorite / Like */}
              <button
                onClick={() => toggleLike(currentTrack)}
                className="p-2.5 rounded-full hover:bg-white/[0.08] transition-all active:scale-90 text-slate-400 hover:text-white"
                style={{ color: isLiked ? 'var(--aura-accent, #00e5ff)' : undefined }}
                title={isLiked ? 'Remove from Liked' : 'Like'}
              >
                <Heart
                  className="w-6 h-6 transition-colors"
                  style={{
                    fill: isLiked ? 'currentColor' : 'none',
                    color: isLiked ? 'var(--aura-accent, #00e5ff)' : undefined,
                  }}
                />
              </button>
            </div>
          </div>

          {/* Dynamic Scrubber Timeline */}
          <WaveformBar showTime={true} />

          {/* Primary Playback Controls */}
          <div className="flex items-center justify-between px-2 pt-1 pb-2">
            {/* Shuffle */}
            <button
              onClick={toggleShuffle}
              className="p-2.5 rounded-full transition-all active:scale-90 text-slate-400 hover:text-white"
              style={{ color: shuffle ? 'var(--aura-accent, #00e5ff)' : undefined }}
              title={shuffle ? 'Shuffle On' : 'Shuffle Off'}
            >
              <Shuffle className="w-5 h-5" />
            </button>

            {/* Previous */}
            <button
              onClick={prevTrack}
              className="p-3 rounded-full text-slate-300 hover:text-white active:scale-90 transition-all"
              title="Previous"
            >
              <SkipBack className="w-6 h-6 fill-current" />
            </button>

            {/* Play / Pause - Prominent Button with Theme Ambient Glow */}
            <button
              onClick={togglePlay}
              className="p-4 rounded-full text-black hover:scale-105 active:scale-95 transition-all shadow-xl relative"
              style={{
                backgroundColor: 'var(--aura-accent, #00e5ff)',
                boxShadow: '0 0 28px var(--aura-accent-glow, rgba(0, 229, 255, 0.45))',
              }}
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-current stroke-none" />
              ) : (
                <Play className="w-7 h-7 fill-current stroke-none ml-0.5" />
              )}
            </button>

            {/* Next */}
            <button
              onClick={nextTrack}
              className="p-3 rounded-full text-slate-300 hover:text-white active:scale-90 transition-all"
              title="Next"
            >
              <SkipForward className="w-6 h-6 fill-current" />
            </button>

            {/* Repeat */}
            <button
              onClick={cycleRepeat}
              className="p-2.5 rounded-full transition-all active:scale-90 text-slate-400 hover:text-white"
              style={{ color: repeat !== 'off' ? 'var(--aura-accent, #00e5ff)' : undefined }}
              title={\`Repeat: \${repeat}\`}
            >
              {repeat === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
            </button>
          </div>

          {/* Discreet Bottom Utilities: Lyrics, Recommended, Play Once, Queue, Audio Lab */}
          <div className="flex items-center justify-between pt-1 border-t border-white/[0.06] overflow-x-auto scrollbar-none gap-1">
            <button
              onClick={() => setFullPlayerTab(fullPlayerTab === 'live-lyrics' ? 'artwork' : 'live-lyrics')}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] transition-all active:scale-95 shrink-0"
              style={{ color: fullPlayerTab === 'live-lyrics' ? 'var(--aura-accent, #00e5ff)' : undefined }}
            >
              <Mic2 className="w-4 h-4" />
              <span>Lyrics</span>
            </button>

            {/* Recommended Songs Tab */}
            <button
              onClick={() => setFullPlayerTab(fullPlayerTab === 'recommended' ? 'artwork' : 'recommended')}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] transition-all active:scale-95 shrink-0"
              style={{ color: fullPlayerTab === 'recommended' ? 'var(--aura-accent, #00e5ff)' : undefined }}
            >
              <Sparkles className="w-4 h-4" />
              <span>Recommended</span>
            </button>

            {/* Play Once Mode Toggle */}
            <button
              onClick={togglePlayOnce}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95 shrink-0"
              style={{
                color: playOnce ? 'var(--aura-accent, #00e5ff)' : 'rgba(148, 163, 184, 0.7)',
                backgroundColor: playOnce ? 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.1)' : 'transparent',
              }}
              title={playOnce ? 'Play Once: ON (Halts after this track)' : 'Play Once: OFF'}
            >
              <Disc3 className={\`w-4 h-4 \${playOnce ? 'animate-spin-slow' : ''}\`} />
              <span>Play Once {playOnce ? 'ON' : 'OFF'}</span>
            </button>

            <button
              onClick={() => setQueueDrawerOpen(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] transition-all active:scale-95 shrink-0"
            >
              <ListMusic className="w-4 h-4" />
              <span>Queue</span>
            </button>

            <button
              onClick={() => setAudioLabOpen(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] transition-all active:scale-95 shrink-0"
            >
              <Sliders className="w-4 h-4" />
              <span>Equalizer</span>
            </button>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
};
`;

fs.writeFileSync('C:/Users/benos/Desktop/AURA-Mobile/src/components/player/FullscreenPlayer.tsx', content, 'utf8');
console.log('Successfully updated FullscreenPlayer.tsx');
