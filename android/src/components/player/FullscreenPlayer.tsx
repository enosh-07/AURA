import React, { useRef, useState, useEffect } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useUIStore } from '../../stores/useUIStore';
import { useSettingsStore, ArtworkPresentationMode } from '../../stores/useSettingsStore';
import { useDeviceStore } from '../../stores/useDeviceStore';
import { shareContent } from '../../platform';
import { WaveformBar } from './WaveformBar';
import { PlayerHeader } from './PlayerHeader';
import { PlayerArtwork } from './PlayerArtwork';
import { PlayerTrackInfo } from './PlayerTrackInfo';
import { PlayerTransportControls } from './PlayerTransportControls';
import { PlayerSecondaryBar } from './PlayerSecondaryBar';
import { CompactIntegratedCard } from './CompactIntegratedCard';
import { IntegratedLyricsPanel } from './IntegratedLyricsPanel';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { extractArtworkPalette, ArtworkPalette } from '../../utils/paletteExtractor';
import { getOptimizedArtworkUrl, generateAuraPlaceholder } from '../../utils/artworkHelper';
import { useFeatureFlag } from '../../services/featureFlags.service';
import {
  X,
  Disc,
  Sliders,
  Moon,
  Waves,
  Radio,
  Share2,
  Check,
  Minimize2,
  Square,
  Maximize2,
  ChevronDown,
} from 'lucide-react';

export const FullscreenPlayer: React.FC = () => {
  const isFullscreenPlayerOpen = useUIStore((state) => state.isFullscreenPlayerOpen);
  const setFullscreenPlayerOpen = useUIStore((state) => state.setFullscreenPlayerOpen);
  const setAudioLabOpen = useUIStore((state) => state.setAudioLabOpen);
  const setQueueDrawerOpen = useUIStore((state) => state.setQueueDrawerOpen);
  const setQualityPanelOpen = useUIStore((state) => state.setQualityPanelOpen);
  const openArtistView = useUIStore((state) => state.openArtistView);
  const openAlbumView = useUIStore((state) => state.openAlbumView);
  const setSleepTimerOpen = useUIStore((state) => state.setSleepTimerOpen);
  const setDevicePickerOpen = useDeviceStore((state) => state.setDevicePickerOpen);

  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const playbackContext = useAudioStore((state) => state.playbackContext);
  const actualDeliveredQuality = useAudioStore((state) => state.actualDeliveredQuality);
  const sleepTimerRemaining = useAudioStore((state) => state.sleepTimerRemaining);
  const sleepTimerAtEndOfSong = useAudioStore((state) => state.sleepTimerAtEndOfSong);
  const togglePlay = useAudioStore((state) => state.togglePlay);
  const nextTrack = useAudioStore((state) => state.nextTrack);
  const prevTrack = useAudioStore((state) => state.prevTrack);
  const shuffle = useAudioStore((state) => state.shuffle);
  const toggleShuffle = useAudioStore((state) => state.toggleShuffle);
  const repeat = useAudioStore((state) => state.repeat);
  const cycleRepeat = useAudioStore((state) => state.cycleRepeat);
  const isRadioActive = useAudioStore((state) => state.isRadioActive);
  const startCurrentListeningRadio = useAudioStore((state) => state.startCurrentListeningRadio);
  const stopRadio = useAudioStore((state) => state.stopRadio);
  const lyricsState = useAudioStore((state) => state.lyricsState);

  const appearance = useSettingsStore((state) => state.appearance);
  const isLiked = useLibraryStore((state) => (currentTrack ? state.isLiked(currentTrack.id) : false));
  const toggleLike = useLibraryStore((state) => state.toggleLike);

  // Gesture preferences & audio seeking hooks
  const gestures = useSettingsStore((state) => state.gestures);
  const isGesturePlayerEnabled = useFeatureFlag('gesturePlayer') && (gestures?.enabled !== false);
  const currentTime = useAudioStore((state) => state.currentTime);
  const duration = useAudioStore((state) => state.duration);
  const seek = useAudioStore((state) => state.seek);

  const [copied, setCopied] = useState(false);
  const [isAtmosphereActive, setIsAtmosphereActive] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isArtworkSheetOpen, setIsArtworkSheetOpen] = useState(false);
  const [seekIndicator, setSeekIndicator] = useState<{ direction: 'forward' | 'backward'; timestamp: number } | null>(null);
  const [palette, setPalette] = useState<ArtworkPalette>({
    primary: '#8b5cf6',
    secondary: '#a855f7',
    ambient: '#09090d',
    glow: 'radial-gradient(circle at 50% 28%, rgba(139, 92, 246, 0.2) 0%, #08080c 85%)',
    accentRgb: [139, 92, 246],
  });

  const artworkMode = useSettingsStore((state) => state.appearance.nowPlayingArtworkMode || 'balanced');
  const setNowPlayingArtworkMode = useSettingsStore((state) => state.setNowPlayingArtworkMode);

  // Scroll navigation references and visibility tracking for Section A (Music Player) and Section B (Lyrics Panel)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const playerSectionRef = useRef<HTMLDivElement | null>(null);
  const lyricsSectionRef = useRef<HTMLDivElement | null>(null);
  const [isLyricsSectionVisible, setIsLyricsSectionVisible] = useState(false);

  // Dynamically calculate responsive artwork size (Adapts to Compact, Balanced, or Full mode)
  const [artworkSize, setArtworkSize] = useState<number>(() => {
    if (typeof window === 'undefined') return 270;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mode = useSettingsStore.getState().appearance.nowPlayingArtworkMode || 'balanced';
    const targetW =
      mode === 'full'
        ? Math.min(vw * 0.92, 420)
        : mode === 'compact'
        ? Math.min(vw * 0.50, 210)
        : Math.min(vw * 0.72, 320);
    const overhead = mode === 'full' ? 236 : mode === 'compact' ? 304 : 278;
    const targetH = Math.max(120, vh - overhead);
    return Math.floor(Math.min(targetW, targetH));
  });

  useEffect(() => {
    const calculateArtworkDimensions = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // Extract current safe area insets (status bar and navigation bar)
      const rootStyle = getComputedStyle(document.documentElement);
      const safeTop = parseFloat(rootStyle.getPropertyValue('--safe-area-top')) || 0;
      const safeBottom = parseFloat(rootStyle.getPropertyValue('--safe-area-bottom')) || 0;

      let targetWidthRatio = 0.72;
      let maxWidth = 320;
      let nonArtworkOverhead = 278; // px

      if (artworkMode === 'full') {
        targetWidthRatio = 0.92;
        maxWidth = 420;
        nonArtworkOverhead = 236; // compact footer spacing allows taller art
      } else if (artworkMode === 'compact') {
        targetWidthRatio = 0.50;
        maxWidth = 210;
        nonArtworkOverhead = 304; // extra room for song details and controls
      } else {
        targetWidthRatio = 0.72;
        maxWidth = 320;
        nonArtworkOverhead = 278;
      }

      const targetWidth = Math.min(vw * targetWidthRatio, maxWidth);
      const totalOverhead = nonArtworkOverhead + safeTop + safeBottom;
      const availableHeight = Math.max(120, vh - totalOverhead);

      const optimalSize = Math.floor(Math.min(targetWidth, availableHeight));
      const minCap = artworkMode === 'compact' ? 120 : artworkMode === 'full' ? 160 : 140;
      setArtworkSize(Math.max(minCap, Math.min(maxWidth, optimalSize)));
    };

    calculateArtworkDimensions();
    window.addEventListener('resize', calculateArtworkDimensions);
    window.addEventListener('orientationchange', calculateArtworkDimensions);

    return () => {
      window.removeEventListener('resize', calculateArtworkDimensions);
      window.removeEventListener('orientationchange', calculateArtworkDimensions);
    };
  }, [artworkMode]);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const headerTouchStartY = useRef<number | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const lastTapPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (!seekIndicator) return;
    const timer = setTimeout(() => {
      setSeekIndicator(null);
    }, 650);
    return () => clearTimeout(timer);
  }, [seekIndicator]);

  useEffect(() => {
    if (!currentTrack) return;
    let isCancelled = false;

    extractArtworkPalette(currentTrack.artwork, currentTrack.accentColor || '#8b5cf6')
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

  // Always open Now Playing focused on Section A (Music Player) and reset scroll on track change
  useEffect(() => {
    if (isFullscreenPlayerOpen && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
      setIsLyricsSectionVisible(false);
    }
  }, [isFullscreenPlayerOpen, currentTrack?.id]);

  if (!isFullscreenPlayerOpen || !currentTrack) return null;

  const handleMinimize = () => {
    setFullscreenPlayerOpen(false);
    setIsMoreMenuOpen(false);
    setIsArtworkSheetOpen(false);
  };

  const handleContainerScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const threshold = (playerSectionRef.current?.clientHeight || target.clientHeight) * 0.45;
    const isVisible = target.scrollTop >= threshold;
    if (isVisible !== isLyricsSectionVisible) {
      setIsLyricsSectionVisible(isVisible);
    }
  };

  const scrollToLyrics = () => {
    setIsLyricsSectionVisible(true);
    lyricsSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const scrollToPlayer = () => {
    setIsLyricsSectionVisible(false);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleShare = async () => {
    const success = await shareContent({
      title: currentTrack.title,
      text: `Listening to "${currentTrack.title}" by ${currentTrack.artist} on AURA`,
      url: `https://aura.app/track/${encodeURIComponent(currentTrack.id)}?title=${encodeURIComponent(
        currentTrack.title
      )}&artist=${encodeURIComponent(currentTrack.artist)}`,
    });
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Header swipe-down-to-minimize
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

  // Touch gesture handling: Horizontal swipe (next/prev track) & double-tap seek
  const sensitivity = gestures?.sensitivity || 'medium';
  const thresholdX = sensitivity === 'high' ? 30 : sensitivity === 'low' ? 80 : 50;

  const handleGestureTouchStart = (e: React.TouchEvent) => {
    if (!isGesturePlayerEnabled) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, [role="slider"], input, .touch-none')) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleGestureTouchEnd = (e: React.TouchEvent) => {
    if (!isGesturePlayerEnabled) return;
    if (touchStartX.current === null || touchStartY.current === null) return;
    const clientX = e.changedTouches[0].clientX;
    const clientY = e.changedTouches[0].clientY;
    const deltaX = clientX - touchStartX.current;
    const deltaY = clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);

    // 1. Horizontal Swipe (Next/Previous Track)
    if (absX > thresholdX && absX > absY * 1.3) {
      if (deltaX < -thresholdX) {
        nextTrack();
      } else if (deltaX > thresholdX) {
        prevTrack();
      }
      return;
    }

    // 2. Double-tap detection for seeking (+10s forward on right side, -10s backward on left side)
    if (gestures?.doubleTapSeek !== false && absX < 15 && absY < 15) {
      const now = Date.now();
      const timeDiff = now - lastTapTimeRef.current;
      const dist = Math.hypot(clientX - lastTapPosRef.current.x, clientY - lastTapPosRef.current.y);

      if (timeDiff < 320 && dist < 45) {
        const cardTarget = e.currentTarget as HTMLElement;
        const rect = cardTarget.getBoundingClientRect();
        const relativeX = clientX - rect.left;
        const isRightHalf = relativeX > rect.width / 2;

        if (isRightHalf) {
          seek(Math.min(duration || 1000, currentTime + 10));
          setSeekIndicator({ direction: 'forward', timestamp: now });
        } else {
          seek(Math.max(0, currentTime - 10));
          setSeekIndicator({ direction: 'backward', timestamp: now });
        }
        lastTapTimeRef.current = 0;
        return;
      } else {
        lastTapTimeRef.current = now;
        lastTapPosRef.current = { x: clientX, y: clientY };
      }
    }
  };

  // Determine truthful quality label for shortcut badge
  const qualityLabel = actualDeliveredQuality?.isGenuineLossless
    ? 'LOSSLESS'
    : actualDeliveredQuality?.isLossless
    ? 'LOSSLESS'
    : actualDeliveredQuality?.qualityTier === 'HI_RES_LOSSLESS'
    ? 'HI-RES'
    : actualDeliveredQuality?.qualityTier === 'HIGH'
    ? '320k'
    : currentTrack.codec === 'FLAC'
    ? 'LOSSLESS'
    : 'AUTO';

  // High-resolution artwork URL with fallback to procedural SVG
  const highResArtwork =
    getOptimizedArtworkUrl(currentTrack.artwork) ||
    generateAuraPlaceholder(currentTrack.title, currentTrack.artist, palette.primary || '#8b5cf6');

  const hasLyrics = Boolean(lyricsState.hasSync || lyricsState.lines?.length || lyricsState.plainLyrics);

  return (
    <ErrorBoundary fallbackTitle="Player Encountered an Issue" isOverlay onReset={handleMinimize}>
      <div className="fixed inset-0 z-50 flex flex-col overflow-hidden animate-in fade-in duration-300 select-none bg-[#08080c] text-white">
        {/* =========================================================================
            LAYER 1: ADAPTIVE BACKGROUND (APPLE MUSIC AMBIENT CANVAS)
            Subtle artwork-derived ambient wash blending smoothly into dark charcoal
            ========================================================================= */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
          <div
            className="absolute inset-0 transition-all duration-1000"
            style={{
              background: `radial-gradient(circle at 50% 28%, ${palette.primary || '#8b5cf6'}26 0%, rgba(12, 13, 18, 0.88) 55%, #08080c 100%)`,
            }}
          />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#08080c] via-[#08080c]/80 to-transparent" />
        </div>

        {/* =========================================================================
            LAYER 2: UNIFIED VERTICAL SCROLL CONTAINER
            Connects Section A (Music Player) and Section B (Integrated Lyrics Panel)
            in one continuous, fluid mobile scrolling experience.
            ========================================================================= */}
        <div
          ref={scrollContainerRef}
          onScroll={handleContainerScroll}
          className="relative z-20 flex-1 w-full h-full overflow-y-auto overflow-x-hidden scroll-smooth scrollbar-none"
        >
          {/* =======================================================================
              SECTION A: THE MUSIC PLAYER (FULL VIEWPORT HEIGHT)
              ======================================================================= */}
          <section
            ref={playerSectionRef}
            className="min-h-full w-full flex flex-col justify-between shrink-0"
            onTouchStart={handleGestureTouchStart}
            onTouchEnd={handleGestureTouchEnd}
          >
            {/* 1. TOP HEADER */}
            <PlayerHeader
              onMinimize={handleMinimize}
              playbackContext={playbackContext}
              currentTrack={currentTrack}
              isRadioActive={isRadioActive}
              artworkMode={artworkMode}
              onOpenArtworkSheet={() => setIsArtworkSheetOpen(true)}
              onOpenDevicePicker={() => setDevicePickerOpen(true)}
              onShare={handleShare}
              copied={copied}
              onTouchStart={handleHeaderTouchStart}
              onTouchEnd={handleHeaderTouchEnd}
            />

            {/* 2. MIDDLE REGION: ADAPTED TO THE THREE DISTINCT COMPOSITIONS */}
            <main className="flex-1 flex flex-col items-center justify-center px-4 min-h-0 w-full max-w-md mx-auto my-auto py-1 sm:py-2">
              {artworkMode === 'compact' ? (
                /* Composition 3 - COMPACT: Integrated Horizontal Card + Live Lyrics Snippet */
                <CompactIntegratedCard
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  highResArtwork={highResArtwork}
                  palettePrimary={palette.primary || '#8b5cf6'}
                  isLiked={isLiked}
                  onToggleLike={toggleLike}
                  onOpenMoreMenu={() => setIsMoreMenuOpen(true)}
                  onOpenArtistView={(artistToken) => {
                    handleMinimize();
                    openArtistView(artistToken);
                  }}
                  onScrollToLyrics={scrollToLyrics}
                />
              ) : (
                /* Composition 1 & 2 - FULL & BALANCED: Centred Square Hero Artwork + Track Info */
                <div className="w-full flex flex-col items-center justify-center gap-2 sm:gap-3">
                  <PlayerArtwork
                    currentTrack={currentTrack}
                    artworkSize={artworkSize}
                    artworkMode={artworkMode}
                    isPlaying={isPlaying}
                    highResArtwork={highResArtwork}
                    palettePrimary={palette.primary || '#8b5cf6'}
                    seekIndicator={seekIndicator}
                    isAtmosphereActive={isAtmosphereActive}
                    reducedMotion={appearance.reducedMotion}
                    currentTime={currentTime}
                  />

                  <div className="w-full px-2 sm:px-3">
                    <PlayerTrackInfo
                      currentTrack={currentTrack}
                      isLiked={isLiked}
                      onToggleLike={toggleLike}
                      onOpenMoreMenu={() => setIsMoreMenuOpen(true)}
                      onOpenArtistView={(artistToken) => {
                        handleMinimize();
                        openArtistView(artistToken);
                      }}
                      artworkMode={artworkMode}
                    />
                  </div>
                </div>
              )}
            </main>

            {/* 3. LOWER REGION: PROGRESS, TRANSPORT CONTROLS & SECONDARY SHORTCUTS */}
            <footer
              style={{ paddingBottom: 'max(var(--safe-area-bottom, 0px), 12px)' }}
              className={`w-full max-w-md mx-auto px-6 flex flex-col shrink-0 transition-all duration-300 ${
                artworkMode === 'full'
                  ? 'gap-0.5 sm:gap-1'
                  : artworkMode === 'compact'
                  ? 'gap-1.5 sm:gap-2'
                  : 'gap-1 sm:gap-1.5'
              }`}
            >
              {/* Waveform Seek Slider */}
              <WaveformBar
                showTime={true}
                variant="minimal"
                alwaysShowThumb={true}
                className={artworkMode === 'full' ? 'my-0 sm:my-0.5' : 'my-0.5 sm:my-1'}
              />

              {/* Primary Transport Controls */}
              <PlayerTransportControls
                isPlaying={isPlaying}
                shuffle={shuffle}
                repeat={repeat}
                onTogglePlay={togglePlay}
                onPrevTrack={prevTrack}
                onNextTrack={nextTrack}
                onToggleShuffle={toggleShuffle}
                onCycleRepeat={cycleRepeat}
                artworkMode={artworkMode}
              />

              {/* Secondary Shortcuts Bar */}
              <PlayerSecondaryBar
                onScrollToLyrics={scrollToLyrics}
                onOpenQualityPanel={() => setQualityPanelOpen(true)}
                onOpenAudioLab={() => setAudioLabOpen(true)}
                onOpenQueueDrawer={() => setQueueDrawerOpen(true)}
                onOpenDevicePicker={() => setDevicePickerOpen(true)}
                qualityLabel={qualityLabel}
                hasLyrics={hasLyrics}
                artworkMode={artworkMode}
              />

              {/* Subtle Scroll Down Prompt for Lyrics */}
              <div
                onClick={scrollToLyrics}
                className="flex items-center justify-center gap-1 pt-1 cursor-pointer opacity-35 hover:opacity-75 transition-opacity"
                title="Scroll down for live synchronized lyrics"
              >
                <span className="text-[9px] font-semibold tracking-widest uppercase font-mono">
                  Lyrics
                </span>
                <ChevronDown className="w-3 h-3 animate-bounce" />
              </div>
            </footer>
          </section>

          {/* =======================================================================
              SECTION B: INTEGRATED LYRICS PANEL (CONTINUATION OF NOW PLAYING)
              ======================================================================= */}
          <section
            ref={lyricsSectionRef}
            className="min-h-full w-full flex flex-col justify-start px-4 sm:px-6 pt-4 pb-16 shrink-0"
          >
            <IntegratedLyricsPanel
              currentTrack={currentTrack}
              onScrollToPlayer={scrollToPlayer}
              isLyricsVisible={isLyricsSectionVisible}
            />
          </section>
        </div>

        {/* =========================================================================
            MORE OPTIONS MODAL OVERLAY (APPLE SHEET STYLE)
            ========================================================================= */}
        {isMoreMenuOpen && (
          <div
            onClick={() => setIsMoreMenuOpen(false)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#13141c]/95 border-t border-white/15 rounded-t-3xl p-6 flex flex-col gap-3 shadow-2xl backdrop-blur-2xl animate-in slide-in-from-bottom duration-250"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <img
                    src={highResArtwork}
                    alt={currentTrack.title}
                    className="w-10 h-10 rounded-lg object-cover border border-white/10"
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-white truncate">{currentTrack.title}</h3>
                    <p className="text-xs text-white/60 truncate">{currentTrack.artist}</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsMoreMenuOpen(false)}
                  className="p-2 rounded-full hover:bg-white/10 text-white/60 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Artwork Size Segmented Selector */}
              <div className="flex flex-col gap-2 p-3.5 rounded-2xl bg-white/[0.05] border border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wider text-white/70 uppercase">
                    Artwork Size
                  </span>
                  <span className="text-[11px] font-medium text-white/50 capitalize">
                    {artworkMode} Mode
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/5">
                  {(['compact', 'balanced', 'full'] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => setNowPlayingArtworkMode(mode)}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
                        artworkMode === mode
                          ? 'bg-white text-black shadow-md font-bold'
                          : 'text-white/60 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {mode === 'compact' && <Minimize2 className="w-3.5 h-3.5 stroke-[2.2]" />}
                      {mode === 'balanced' && <Square className="w-3.5 h-3.5 stroke-[2.2]" />}
                      {mode === 'full' && <Maximize2 className="w-3.5 h-3.5 stroke-[2.2]" />}
                      <span className="capitalize">{mode}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                {/* View Album */}
                {currentTrack.albumId && (
                  <button
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      handleMinimize();
                      openAlbumView(currentTrack.albumId!);
                    }}
                    className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-left text-sm font-medium text-white/90 active:scale-[0.98] transition-all"
                  >
                    <Disc className="w-4 h-4 text-white/70" />
                    <span>View Album</span>
                  </button>
                )}

                {/* Equalizer */}
                <button
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    setAudioLabOpen(true);
                  }}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-left text-sm font-medium text-white/90 active:scale-[0.98] transition-all"
                >
                  <Sliders className="w-4 h-4 text-white/70" />
                  <span>Equalizer</span>
                </button>

                {/* Sleep Timer */}
                <button
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    setSleepTimerOpen(true);
                  }}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-left text-sm font-medium text-white/90 active:scale-[0.98] transition-all"
                >
                  <Moon className="w-4 h-4 text-white/70" />
                  <span>
                    {sleepTimerRemaining !== null
                      ? `Timer: ${Math.ceil(sleepTimerRemaining / 60)}m`
                      : sleepTimerAtEndOfSong
                      ? 'Stop at End'
                      : 'Sleep Timer'}
                  </span>
                </button>

                {/* Atmosphere Mode */}
                <button
                  onClick={() => {
                    setIsAtmosphereActive(!isAtmosphereActive);
                  }}
                  className={`flex items-center gap-3 p-3 rounded-2xl text-left text-sm font-medium active:scale-[0.98] transition-all ${
                    isAtmosphereActive
                      ? 'bg-white/20 text-white border border-white/25'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/90'
                  }`}
                >
                  <Waves className="w-4 h-4 text-white/70" />
                  <span>Atmosphere</span>
                </button>

                {/* Share Song */}
                <button
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    handleShare();
                  }}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-left text-sm font-medium text-white/90 active:scale-[0.98] transition-all"
                >
                  <Share2 className="w-4 h-4 text-white/70" />
                  <span>Share Song</span>
                </button>

                {/* Infinite Radio */}
                <button
                  onClick={() => {
                    if (isRadioActive) {
                      stopRadio();
                    } else {
                      startCurrentListeningRadio();
                    }
                  }}
                  className={`flex items-center gap-3 p-3 rounded-2xl text-left text-sm font-medium active:scale-[0.98] transition-all ${
                    currentTrack.albumId ? 'col-span-2' : ''
                  } ${
                    isRadioActive
                      ? 'bg-white/20 text-white border border-white/25'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/90'
                  }`}
                >
                  <Radio className={`w-4 h-4 text-white/70 ${isRadioActive ? 'animate-pulse' : ''}`} />
                  <span>{isRadioActive ? 'Infinite Radio (Active • Tap to Stop)' : 'Start Infinite Radio'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            ARTWORK LAYOUT SELECTION SHEET (APPLE SHEET STYLE)
            ========================================================================= */}
        {isArtworkSheetOpen && (
          <div
            onClick={() => setIsArtworkSheetOpen(false)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#13141c]/95 border-t border-white/15 rounded-t-3xl p-6 flex flex-col gap-4 shadow-2xl backdrop-blur-2xl animate-in slide-in-from-bottom duration-250"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div>
                  <h3 className="text-base font-bold text-white">Album Artwork Size</h3>
                  <p className="text-xs text-white/60">Choose your preferred player layout</p>
                </div>
                <button
                  onClick={() => setIsArtworkSheetOpen(false)}
                  className="p-2 rounded-full hover:bg-white/10 text-white/60 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-col gap-2.5">
                {(
                  [
                    {
                      id: 'compact',
                      title: 'Compact',
                      badge: 'Integrated Layout',
                      description: 'Integrated card with live lyrics preview & expanded control room',
                      icon: <Minimize2 className="w-5 h-5 stroke-[2.2]" />,
                    },
                    {
                      id: 'balanced',
                      title: 'Balanced',
                      badge: 'Default • 65–75% Width',
                      description: 'Apple Music proportions balancing artwork focus with sleek controls',
                      icon: <Square className="w-5 h-5 stroke-[2.2]" />,
                    },
                    {
                      id: 'full',
                      title: 'Full',
                      badge: '90–95% Width',
                      description: 'Immersive album cover art taking full width of the screen',
                      icon: <Maximize2 className="w-5 h-5 stroke-[2.2]" />,
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => {
                      setNowPlayingArtworkMode(opt.id);
                      setIsArtworkSheetOpen(false);
                    }}
                    className={`flex items-center justify-between p-3.5 rounded-2xl border text-left transition-all active:scale-[0.98] ${
                      artworkMode === opt.id
                        ? 'bg-white/15 border-white/30 text-white shadow-lg'
                        : 'bg-white/[0.04] border-white/5 text-white/80 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`p-2.5 rounded-xl ${
                          artworkMode === opt.id ? 'bg-white text-black' : 'bg-white/10 text-white'
                        }`}
                      >
                        {opt.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{opt.title}</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-white/10 text-white/70 uppercase tracking-wider">
                            {opt.badge}
                          </span>
                        </div>
                        <p className="text-xs text-white/50 mt-0.5 truncate">{opt.description}</p>
                      </div>
                    </div>
                    {artworkMode === opt.id && (
                      <Check className="w-5 h-5 text-emerald-400 shrink-0 ml-2" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
};
