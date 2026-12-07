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
import { AmbientModeView } from './AmbientModeView';
import { FluidAuroraMesh } from '../design-system/FluidAuroraMesh';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { extractArtworkPalette, ArtworkPalette } from '../../utils/paletteExtractor';
import { getOptimizedArtworkUrl, generateAuraPlaceholder } from '../../utils/artworkHelper';
import { useFeatureFlag } from '../../services/featureFlags.service';
import { useTrackPresentation } from '../../hooks/useTrackPresentation';
import { haptic } from '../../services/hapticService';
import { DownloadManager } from '../../platform/downloads';
import { isCapacitor } from '../../platform/platform';
import {
  X,
  Disc,
  Sliders,
  Moon,
  Waves,
  Radio,
  Share2,
  Check,
  FileText,
  Minimize2,
  Square,
  Maximize2,
  Maximize,
  ChevronDown,
  ChevronUp,
  ArrowDownToLine,
  MoreVertical,
  Heart,
  Repeat,
  Repeat1,
  Shuffle,
  Sparkles,
  ListMusic,
  Play,
  Pause,
  SkipBack,
  SkipForward,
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
  const openCreditsModal = useUIStore((state) => state.openCreditsModal);
  const setDevicePickerOpen = useDeviceStore((state) => state.setDevicePickerOpen);

  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const playbackContext = useAudioStore((state) => state.playbackContext);
  const actualDeliveredQuality = useAudioStore((state) => state.actualDeliveredQuality);
  const aacProfile = useAudioStore((state) => state.aacProfile);
  const streamingPref = useAudioStore((state) => state.streamingQualityPreference);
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

  // Unified Presentation Hook
  const presentation = useTrackPresentation();

  const [copied, setCopied] = useState(false);
  const [isAtmosphereActive, setIsAtmosphereActive] = useState(false);
  const [isVisualizerActive, setIsVisualizerActive] = useState(false);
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
  const isAmbientModeOpen = useUIStore((state) => state.isAmbientModeOpen);
  const setAmbientModeOpen = useUIStore((state) => state.setAmbientModeOpen);

  const [isDownloaded, setIsDownloaded] = useState(false);

  const handleTrackDownload = async () => {
    if (!currentTrack) return;
    haptic.selection();
    try {
      if (isCapacitor) {
        await DownloadManager.downloadToPhone(currentTrack);
      } else {
        await DownloadManager.downloadToAura(currentTrack);
      }
      setIsDownloaded(true);
    } catch (err) {
      console.warn('Download error:', err);
    }
  };

  const handleSeekScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    seek(ratio * (duration || 100));
  };

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressPercent = duration && duration > 0 ? (currentTime / duration) * 100 : 0;

  // Scroll navigation references and visibility tracking for Section A (Music Player) and Section B (Lyrics Panel)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const playerSectionRef = useRef<HTMLDivElement | null>(null);
  const lyricsSectionRef = useRef<HTMLDivElement | null>(null);
  const [isLyricsSectionVisible, setIsLyricsSectionVisible] = useState(false);

  // Dynamically calculate responsive artwork size (Apple Music proportions)
  const [artworkSize, setArtworkSize] = useState<number>(() => {
    if (typeof window === 'undefined') return 320;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mode = useSettingsStore.getState().appearance.nowPlayingArtworkMode || 'balanced';
    const targetW =
      mode === 'full'
        ? Math.min(vw * 0.92, 400)
        : mode === 'compact'
        ? Math.min(vw * 0.50, 210)
        : Math.min(vw * 0.88, 360);
    const overhead = mode === 'full' ? 260 : mode === 'compact' ? 300 : 280;
    const targetH = Math.max(160, vh - overhead);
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

      let targetWidthRatio = 0.88;
      let maxWidth = 360;
      let nonArtworkOverhead = 280; // px reserved for header + 4-row playback deck

      if (artworkMode === 'edge') {
        targetWidthRatio = 1.0;
        maxWidth = 540;
        nonArtworkOverhead = 295;
      } else if (artworkMode === 'full') {
        targetWidthRatio = 0.92;
        maxWidth = 400;
        nonArtworkOverhead = 270;
      } else if (artworkMode === 'compact') {
        targetWidthRatio = 0.50;
        maxWidth = 210;
        nonArtworkOverhead = 320;
      } else {
        targetWidthRatio = 0.88;
        maxWidth = 360;
        nonArtworkOverhead = 295;
      }

      const targetWidth = Math.min(vw * targetWidthRatio, maxWidth);
      const totalOverhead = nonArtworkOverhead + safeTop + safeBottom;
      const availableHeight = Math.max(160, vh - totalOverhead);

      const optimalSize = Math.floor(Math.min(targetWidth, availableHeight));
      const minCap = artworkMode === 'compact' ? 120 : 160;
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
    haptic.impactLight();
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

    // 2. Vertical Swipe Up (Reveal Synchronized Lyrics without having to click)
    if (deltaY < -40 && absY > absX * 1.2 && hasLyrics) {
      scrollToLyrics();
      return;
    }

    // 3. Double-tap detection for seeking (+10s forward on right side, -10s backward on left side)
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
  const qualityLabel = presentation.qualityBadgeLabel;

  // High-resolution artwork URL with fallback to procedural SVG
  const highResArtwork =
    getOptimizedArtworkUrl(currentTrack.artwork) ||
    generateAuraPlaceholder(currentTrack.title, currentTrack.artist, palette.primary || '#8b5cf6');

  const hasLyrics = Boolean(lyricsState.hasSync || lyricsState.lines?.length || lyricsState.plainLyrics);

  // Luminance calculation and intelligent color boosting for atmospheric depth
  const accentRgb = palette.accentRgb || [139, 92, 246];
  const lum = (0.299 * accentRgb[0] + 0.587 * accentRgb[1] + 0.114 * accentRgb[2]) / 255;
  // If track art is nearly pitch black (like KGF where lum < 0.2), inject rich cinematic slate & warm amber highlights
  const effectivePrimaryRgb =
    lum < 0.22
      ? [Math.max(accentRgb[0], 55), Math.max(accentRgb[1], 80), Math.max(accentRgb[2], 130)]
      : accentRgb;
  const effectiveSecondaryRgb =
    lum < 0.22
      ? [185, 110, 42]
      : [
          Math.round(accentRgb[0] * 0.7),
          Math.round(accentRgb[1] * 0.5),
          Math.min(255, Math.round(accentRgb[2] * 1.3)),
        ];

  return (
    <ErrorBoundary fallbackTitle="Player Encountered an Issue" isOverlay onReset={handleMinimize}>
      <div className="fixed inset-0 z-50 flex flex-col overflow-hidden animate-in fade-in duration-300 select-none bg-[#08080c] text-white">
        {/* =========================================================================
            LAYER 1: ADAPTIVE BACKGROUND (APPLE MUSIC AMBIENT CANVAS)
            Multi-stop dynamic blurred artwork backdrop + fluid breathing mesh
            ========================================================================= */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none select-none">
          {/* 1a. Ultra-blurred zoomed artwork backdrop */}
          <div className="absolute -inset-16 overflow-hidden">
            <img
              key={currentTrack.id}
              src={highResArtwork}
              alt=""
              aria-hidden="true"
              className="w-full h-full object-cover object-center filter blur-3xl saturate-[220%] brightness-[0.50] scale-135 transition-all duration-1000 ease-out transform-gpu"
              style={{ opacity: 0.60 }}
            />
          </div>

          {/* 1b. Organic Living Ambient Radial Mesh with Breathing Drift */}
          <div
            className="absolute -inset-10 aura-live-gradient transition-all duration-1000 ease-out"
            style={{
              background: `radial-gradient(circle at 50% 30%, rgba(${effectivePrimaryRgb[0]}, ${effectivePrimaryRgb[1]}, ${effectivePrimaryRgb[2]}, 0.45) 0%, rgba(${effectiveSecondaryRgb[0]}, ${effectiveSecondaryRgb[1]}, ${effectiveSecondaryRgb[2]}, 0.25) 50%, transparent 75%)`,
            }}
          />

          {/* 1c. Living Fluid Aurora Mesh (VisionOS-style dynamic depth blur) */}
          <FluidAuroraMesh intensity="ambient" />

          {/* 1d. Cinematic Top & Bottom Vignette for Razor-Sharp Contrast */}
          <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-[#08080c]/80 via-[#08080c]/40 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#08080c] via-[#08080c]/85 to-transparent" />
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
            className="min-h-full w-full flex flex-col justify-between shrink-0 relative overflow-hidden"
            onTouchStart={handleGestureTouchStart}
            onTouchEnd={handleGestureTouchEnd}
          >
            {/* 100% Full Edge Album Cover Bleed Background (Edge Mode - Image 2 Reference) */}
            {artworkMode === 'edge' && (
              <div className="absolute top-0 inset-x-0 h-[56%] overflow-hidden select-none pointer-events-none z-0">
                <img
                  src={highResArtwork}
                  alt={`${currentTrack.title} - ${currentTrack.artist}`}
                  className="w-full h-full object-cover object-top"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(0,0,0,0.2) 0%, rgba(0,0,0,0.05) 30%, rgba(10,8,10,0.7) 65%, #0a080a 92%, #0a080a 100%)',
                  }}
                />
              </div>
            )}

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
              onOpenAmbientMode={() => setAmbientModeOpen(true)}
              onTouchStart={handleHeaderTouchStart}
              onTouchEnd={handleHeaderTouchEnd}
            />

            {/* 2. MIDDLE REGION: ADAPTED TO THE FOUR DISTINCT COMPOSITIONS */}
            <main className="flex-1 flex flex-col items-center justify-start px-4 min-h-0 w-full max-w-md mx-auto pt-0 pb-1 sm:pt-1 sm:pb-2 relative z-10">
              {artworkMode === 'edge' ? (
                /* Composition 4 - 100% EDGE COVER: Full bleed artwork top hero */
                <div className="flex-1 w-full min-h-0 pointer-events-none" />
              ) : artworkMode === 'compact' ? (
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
                  onOpenQualityPanel={() => setQualityPanelOpen(true)}
                />
              ) : (
                /* Composition 1 & 2 - FULL & BALANCED: Centred Hero Artwork */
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
                  isVisualizerActive={isVisualizerActive}
                  onToggleVisualizer={() => setIsVisualizerActive(!isVisualizerActive)}
                />
              )}
            </main>

            {/* 3. LOWER REGION: SIGNATURE PLAYBACK DECK */}
            <footer
              style={{ paddingBottom: 'max(var(--safe-area-bottom, 0px), 12px)' }}
              className="w-full max-w-sm sm:max-w-md mx-auto px-5 sm:px-8 flex flex-col shrink-0 gap-2 sm:gap-2.5 transition-all duration-300 relative z-10"
            >
              {artworkMode === 'edge' ? (
                /* 100% Full Album Cover Deck - Exact Match to Reference Image 2 */
                <div className="w-full flex flex-col gap-3 select-none">
                  {/* Row 1: Track Info + White Download & Like Buttons */}
                  <div className="flex items-center justify-between gap-3 w-full">
                    <div className="flex-1 min-w-0 pr-2">
                      <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight leading-tight truncate">
                        {currentTrack.title}
                      </h1>
                      <p
                        onClick={() => {
                          handleMinimize();
                          openArtistView(presentation.artistToken);
                        }}
                        className="text-xs sm:text-sm text-zinc-300 font-medium truncate mt-0.5 cursor-pointer hover:text-white transition-colors"
                      >
                        {currentTrack.artist}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        onClick={handleTrackDownload}
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all shadow-md active:scale-95 ${
                          isDownloaded
                            ? 'bg-emerald-400 text-black'
                            : 'bg-white text-black hover:bg-zinc-200'
                        }`}
                        title={isDownloaded ? 'Downloaded' : 'Download Track'}
                        aria-label="Download Track"
                      >
                        <ArrowDownToLine className="w-5 h-5 stroke-[2.4]" />
                      </button>

                      <button
                        onClick={() => {
                          haptic.selection();
                          toggleLike(currentTrack);
                        }}
                        className="w-11 h-11 rounded-2xl bg-white text-black flex items-center justify-center hover:bg-zinc-200 active:scale-95 transition-all shadow-md"
                        title={isLiked ? 'Unlike' : 'Like'}
                        aria-label={isLiked ? 'Unlike' : 'Like'}
                      >
                        <Heart
                          className={`w-5 h-5 stroke-[2.4] ${
                            isLiked ? 'fill-black text-black' : 'text-black'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Custom Scrubber with Left Vertical Accent Bar */}
                  <div className="w-full flex items-center select-none pt-0.5">
                    <span className="w-1 h-7 bg-white/90 rounded-full mr-3 shrink-0" />
                    <div
                      onClick={handleSeekScrub}
                      className="flex-1 flex flex-col justify-center py-2 cursor-pointer group"
                    >
                      <div className="relative w-full h-2.5 rounded-full bg-white/20 overflow-visible">
                        <div
                          className="absolute left-0 top-0 bottom-0 bg-white/70 rounded-full"
                          style={{ width: `${progressPercent}%` }}
                        />
                        <div
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md transition-transform group-hover:scale-125"
                          style={{ left: `${progressPercent}%` }}
                        />
                      </div>
                      <div className="flex justify-between items-center text-[11px] font-mono text-zinc-400 mt-1 select-none">
                        <span>{formatTime(currentTime)}</span>
                        <span>-{formatTime(Math.max(0, (duration || 0) - currentTime))}</span>
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Huge Circular Transport Controls */}
                  <div className="flex items-center justify-center gap-6 sm:gap-8 py-1.5 w-full select-none">
                    {/* Previous Button */}
                    <button
                      onClick={() => {
                        haptic.impactLight();
                        prevTrack();
                      }}
                      className="w-16 h-16 sm:w-18 sm:h-18 rounded-full bg-[#2a2428]/95 hover:bg-[#383136] active:scale-90 transition-transform flex items-center justify-center text-white border border-white/5 shadow-md"
                      title="Previous Track"
                      aria-label="Previous"
                    >
                      <SkipBack className="w-7 h-7 sm:w-8 sm:h-8 fill-current stroke-none" />
                    </button>

                    {/* Massive Central Play/Pause Button */}
                    <button
                      onClick={() => {
                        haptic.impactMedium();
                        togglePlay();
                      }}
                      className="w-20 h-20 sm:w-22 sm:h-22 rounded-full bg-white text-black active:scale-95 transition-transform flex items-center justify-center shadow-[0_12px_36px_rgba(0,0,0,0.7)] hover:bg-zinc-100"
                      title={isPlaying ? 'Pause' : 'Play'}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? (
                        <Pause className="w-8 h-8 sm:w-9 sm:h-9 fill-current stroke-none" />
                      ) : (
                        <Play className="w-8 h-8 sm:w-9 sm:h-9 fill-current stroke-none ml-1" />
                      )}
                    </button>

                    {/* Next Button */}
                    <button
                      onClick={() => {
                        haptic.impactLight();
                        nextTrack();
                      }}
                      className="w-16 h-16 sm:w-18 sm:h-18 rounded-full bg-[#2a2428]/95 hover:bg-[#383136] active:scale-90 transition-transform flex items-center justify-center text-white border border-white/5 shadow-md"
                      title="Next Track"
                      aria-label="Next"
                    >
                      <SkipForward className="w-7 h-7 sm:w-8 sm:h-8 fill-current stroke-none" />
                    </button>
                  </div>

                  {/* Row 4: 6-Button Toolbar matching Image 2 */}
                  <div className="flex items-center justify-between gap-1.5 sm:gap-2 w-full pt-1 select-none">
                    {/* 1. Queue */}
                    <button
                      onClick={() => {
                        haptic.selection();
                        setQueueDrawerOpen(true);
                      }}
                      className="w-11 h-11 rounded-xl bg-black/40 border border-white/10 text-white/90 hover:text-white hover:bg-white/10 active:scale-90 transition-all flex items-center justify-center"
                      title="Queue"
                      aria-label="Queue"
                    >
                      <ListMusic className="w-5 h-5 stroke-[2]" />
                    </button>

                    {/* 2. Sleep Timer */}
                    <button
                      onClick={() => {
                        haptic.selection();
                        setSleepTimerOpen(true);
                      }}
                      className={`w-11 h-11 rounded-xl bg-black/40 border border-white/10 hover:bg-white/10 active:scale-90 transition-all flex items-center justify-center ${
                        sleepTimerRemaining
                          ? 'text-aura-cyan border-aura-cyan/40 bg-aura-cyan/10'
                          : 'text-white/90 hover:text-white'
                      }`}
                      title="Sleep Timer"
                      aria-label="Sleep Timer"
                    >
                      <Moon className="w-5 h-5 stroke-[2]" />
                    </button>

                    {/* 3. Audio Lab / Equalizer */}
                    <button
                      onClick={() => {
                        haptic.selection();
                        setAudioLabOpen(true);
                      }}
                      className="w-11 h-11 rounded-xl bg-black/40 border border-white/10 text-white/90 hover:text-white hover:bg-white/10 active:scale-90 transition-all flex items-center justify-center"
                      title="Audio Lab & Equalizer"
                      aria-label="Audio Lab"
                    >
                      <Sliders className="w-5 h-5 stroke-[2]" />
                    </button>

                    {/* 4. Shuffle */}
                    <button
                      onClick={() => {
                        haptic.selection();
                        toggleShuffle();
                      }}
                      className={`w-11 h-11 rounded-xl bg-black/40 border border-white/10 hover:bg-white/10 active:scale-90 transition-all flex items-center justify-center ${
                        shuffle
                          ? 'text-aura-cyan border-aura-cyan/40 bg-aura-cyan/10'
                          : 'text-white/90 hover:text-white'
                      }`}
                      title="Shuffle"
                      aria-label="Shuffle"
                    >
                      <Shuffle className="w-5 h-5 stroke-[2]" />
                    </button>

                    {/* 5. Repeat */}
                    <button
                      onClick={() => {
                        haptic.selection();
                        cycleRepeat();
                      }}
                      className={`w-11 h-11 rounded-xl bg-black/40 border border-white/10 hover:bg-white/10 active:scale-90 transition-all flex items-center justify-center ${
                        repeat !== 'off'
                          ? 'text-aura-cyan border-aura-cyan/40 bg-aura-cyan/10'
                          : 'text-white/90 hover:text-white'
                      }`}
                      title="Repeat"
                      aria-label="Repeat"
                    >
                      {repeat === 'one' ? (
                        <Repeat1 className="w-5 h-5 stroke-[2]" />
                      ) : (
                        <Repeat className="w-5 h-5 stroke-[2]" />
                      )}
                    </button>

                    {/* 6. More Options: Solid White Circle with 3 Black Vertical Dots */}
                    <button
                      onClick={() => {
                        haptic.selection();
                        setIsMoreMenuOpen(true);
                      }}
                      className="w-11 h-11 rounded-full bg-white text-black active:scale-90 transition-transform shadow-md flex items-center justify-center hover:bg-zinc-200"
                      title="More Options"
                      aria-label="More Options"
                    >
                      <MoreVertical className="w-5 h-5 stroke-[2.5]" />
                    </button>
                  </div>
                </div>
              ) : (
                /* Apple Music Deck for 'balanced', 'full', 'compact' */
                <>
                  {/* Row 1: Track Info (Title, Artist, Like, More) */}
                  {artworkMode !== 'compact' && (
                    <div className="w-full">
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
                        onOpenQualityPanel={() => setQualityPanelOpen(true)}
                      />
                    </div>
                  )}

                  {/* Row 2: Minimalist Scrubber Seek Slider */}
                  <WaveformBar
                    showTime={true}
                    variant="minimal"
                    alwaysShowThumb={true}
                    className="my-0"
                  />

                  {/* Row 3: Primary Transport Controls (Play/Pause, Next, Prev, Shuffle, Repeat) */}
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

                  {/* Row 4: Apple Music Minimal Utility Row (Lyrics, Audio Lab, Quality, Output Device, Queue) */}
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
                </>
              )}

              {/* Row 5: Apple Music Style Lyrics Peek & Slide-Up Affordance */}
              <button
                type="button"
                onClick={scrollToLyrics}
                className="w-full flex items-center justify-between py-1.5 px-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] active:scale-[0.98] border border-white/5 backdrop-blur-md cursor-pointer transition-all group select-none shadow-sm"
                title="Slide up or tap for synchronized lyrics"
                aria-label="View synchronized lyrics"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      hasLyrics
                        ? 'bg-aura-cyan shadow-[0_0_8px_rgba(0,229,255,0.85)] animate-pulse'
                        : 'bg-white/40'
                    }`}
                  />
                  <span className="text-[11px] font-bold text-white tracking-wide uppercase font-mono leading-none">
                    {hasLyrics ? 'Lyrics' : 'Lyrics'}
                  </span>
                  {hasLyrics && (
                    <span className="text-[10px] text-zinc-400 truncate font-normal">
                      • Slide up for synchronized lyrics
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 text-zinc-400 group-hover:text-white transition-colors shrink-0">
                  <ChevronUp className="w-4 h-4 animate-bounce text-zinc-300" />
                </div>
              </button>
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
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/40 border border-white/5">
                  {(['edge', 'full', 'balanced', 'compact'] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => setNowPlayingArtworkMode(mode)}
                      className={`py-2 px-1 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-all active:scale-95 ${
                        artworkMode === mode
                          ? 'bg-white text-black shadow-md font-bold'
                          : 'text-white/60 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {mode === 'edge' && <Maximize className="w-3.5 h-3.5 stroke-[2.2]" />}
                      {mode === 'full' && <Maximize2 className="w-3.5 h-3.5 stroke-[2.2]" />}
                      {mode === 'balanced' && <Square className="w-3.5 h-3.5 stroke-[2.2]" />}
                      {mode === 'compact' && <Minimize2 className="w-3.5 h-3.5 stroke-[2.2]" />}
                      <span className="capitalize text-[11px] truncate">{mode}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                {/* Ambient Mode */}
                <button
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    setAmbientModeOpen(true);
                  }}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-left text-sm font-medium text-aura-cyan active:scale-[0.98] transition-all"
                >
                  <Sparkles className="w-4 h-4 text-aura-cyan" />
                  <span>Ambient Mode</span>
                </button>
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

                {/* Song Credits & Liner Notes */}
                <button
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    openCreditsModal(currentTrack);
                  }}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-left text-sm font-medium text-white/90 active:scale-[0.98] transition-all"
                >
                  <FileText className="w-4 h-4 text-white/70" />
                  <span>Credits & Liner Notes</span>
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
                      id: 'edge',
                      title: '100% Full Cover',
                      badge: 'Edge Bleed • Reference UI',
                      description: '100% edge album artwork bleed with high-contrast cinema playback controls',
                      icon: <Maximize className="w-5 h-5 stroke-[2.2]" />,
                    },
                    {
                      id: 'full',
                      title: 'Full Artwork',
                      badge: '90–95% Width Hero',
                      description: 'Immersive album cover art taking full width of the screen',
                      icon: <Maximize2 className="w-5 h-5 stroke-[2.2]" />,
                    },
                    {
                      id: 'balanced',
                      title: 'Balanced',
                      badge: 'Default • 65–75% Width',
                      description: 'Apple Music proportions balancing artwork focus with sleek controls',
                      icon: <Square className="w-5 h-5 stroke-[2.2]" />,
                    },
                    {
                      id: 'compact',
                      title: 'Compact',
                      badge: 'Integrated Layout',
                      description: 'Integrated card with live lyrics preview & expanded control room',
                      icon: <Minimize2 className="w-5 h-5 stroke-[2.2]" />,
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
        {/* =========================================================================
            AMBIENT MODE OVERLAY (FLOWING LYRICS & AMBIENT VISUALS - IMAGE 1)
            ========================================================================= */}
        {isAmbientModeOpen && currentTrack && (
          <AmbientModeView
            currentTrack={currentTrack}
            highResArtwork={highResArtwork}
            palette={palette}
            onClose={() => setAmbientModeOpen(false)}
          />
        )}
      </div>
    </ErrorBoundary>
  );
};
