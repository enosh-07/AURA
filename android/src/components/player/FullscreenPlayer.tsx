import React, { useRef, useState, useEffect } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useUIStore } from '../../stores/useUIStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { useDeviceStore } from '../../stores/useDeviceStore';
import { shareContent } from '../../platform';
import { WaveformBar } from './WaveformBar';
import { LyricsView } from '../lyrics/LyricsView';
import { RecommendedTracksSection } from './RecommendedTracksSection';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { extractArtworkPalette, ArtworkPalette } from '../../utils/paletteExtractor';
import { getOptimizedArtworkUrl, generateAuraPlaceholder } from '../../utils/artworkHelper';
import { useFeatureFlag } from '../../services/featureFlags.service';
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
  Moon,
  Waves,
  Cast,
  MoreHorizontal,
  X,
  Disc,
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

  const appearance = useSettingsStore((state) => state.appearance);
  const liveVisualEffects = appearance.liveVisualEffects !== false && !appearance.reducedMotion;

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
  const [seekIndicator, setSeekIndicator] = useState<{ direction: 'forward' | 'backward'; timestamp: number } | null>(null);
  const [palette, setPalette] = useState<ArtworkPalette>({
    primary: '#8b5cf6',
    secondary: '#a855f7',
    ambient: '#09090d',
    glow: 'radial-gradient(circle at 50% 28%, rgba(139, 92, 246, 0.2) 0%, #08080c 85%)',
    accentRgb: [139, 92, 246],
  });

  // Dynamically calculate responsive artwork size (72-78% of viewport width, 1:1 square, adapted to available height)
  const [artworkSize, setArtworkSize] = useState<number>(() => {
    if (typeof window === 'undefined') return 270;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const targetW = Math.min(vw * 0.75, 320);
    const targetH = Math.max(140, vh - 340);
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

      // Target width: 72% to 78% of available screen width (default 75vw), capped at 320px
      const targetWidth = Math.min(vw * 0.75, 320);

      // Vertical space calculation: total height minus header (~52px), footer (~196px), safe areas, and margins (~36px)
      // Total vertical overhead for player chrome: ~284px + safeTop + safeBottom
      const nonArtworkOverhead = 284 + safeTop + safeBottom;
      const availableHeight = Math.max(140, vh - nonArtworkOverhead);

      // Must be a 1:1 square fitting both width and available vertical space
      const optimalSize = Math.floor(Math.min(targetWidth, availableHeight));
      setArtworkSize(Math.max(140, Math.min(320, optimalSize)));
    };

    calculateArtworkDimensions();
    window.addEventListener('resize', calculateArtworkDimensions);
    window.addEventListener('orientationchange', calculateArtworkDimensions);

    return () => {
      window.removeEventListener('resize', calculateArtworkDimensions);
      window.removeEventListener('orientationchange', calculateArtworkDimensions);
    };
  }, []);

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

  if (!isFullscreenPlayerOpen || !currentTrack) return null;

  const handleMinimize = () => {
    setFullscreenPlayerOpen(false);
    setIsMoreMenuOpen(false);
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

  // Touch gesture handling with configurable sensitivity and double-tap seek
  const sensitivity = gestures?.sensitivity || 'medium';
  const thresholdX = sensitivity === 'high' ? 30 : sensitivity === 'low' ? 80 : 50;
  const thresholdY = sensitivity === 'high' ? 40 : sensitivity === 'low' ? 90 : 60;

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

    // 2. Vertical Swipe (Artwork / Lyrics Tab Switch & Minimize)
    if (absY > thresholdY && absY > absX * 1.3) {
      if (deltaY < -thresholdY) {
        if (fullPlayerTab === 'artwork') {
          setFullPlayerTab('live-lyrics');
        }
      } else if (deltaY > thresholdY) {
        if (fullPlayerTab === 'live-lyrics' || fullPlayerTab === 'recommended') {
          setFullPlayerTab('artwork');
        } else {
          handleMinimize();
        }
      }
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

  return (
    <ErrorBoundary fallbackTitle="Player Encountered an Issue" isOverlay onReset={handleMinimize}>
      <div className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden animate-in fade-in duration-300 select-none bg-[#08080c] text-white">
        {/* =========================================================================
            LAYER 1: ADAPTIVE BACKGROUND (APPLE MUSIC AMBIENT CANVAS)
            Subtle artwork-derived ambient wash blending smoothly into dark charcoal
            Zero bright neon, zero glowing borders, zero blurred blocking panels
            ========================================================================= */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
          {/* Upper Ambient Tint derived from album art palette */}
          <div
            className="absolute inset-0 transition-all duration-1000"
            style={{
              background: `radial-gradient(circle at 50% 28%, ${palette.primary || '#8b5cf6'}26 0%, rgba(12, 13, 18, 0.88) 55%, #08080c 100%)`,
            }}
          />

          {/* Bottom Dark Neutral Foundation for pristine text contrast */}
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#08080c] via-[#08080c]/80 to-transparent" />
        </div>

        {/* =========================================================================
            1. COMPACT TOP NAVIGATION BAR (APPLE MUSIC STYLE)
            Compact pull-down, centered context header, cast & share shortcuts
            ========================================================================= */}
        <header
          style={{ paddingTop: 'max(var(--safe-area-top, 0px), 10px)' }}
          className="relative z-20 flex flex-col items-center w-full px-5 pb-1 shrink-0"
          onTouchStart={handleHeaderTouchStart}
          onTouchEnd={handleHeaderTouchEnd}
        >
          {/* Subtle Top Pull-Down Grabber Pill */}
          <div
            className="w-8 h-1 rounded-full bg-white/25 mb-1.5 cursor-pointer active:opacity-60 transition-opacity"
            onClick={handleMinimize}
            title="Pull down to minimize"
          />

          <div className="flex items-center justify-between w-full">
            {/* Minimal Back / Collapse Button */}
            <button
              onClick={handleMinimize}
              className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] active:scale-90 flex items-center justify-center text-white/80 hover:text-white transition-all shadow-sm"
              title="Minimize Player"
              aria-label="Collapse player"
            >
              <ChevronDown className="w-5 h-5 stroke-[2.2]" />
            </button>

            {/* Centred Context Heading & Track Context */}
            <div className="flex flex-col items-center text-center max-w-[55vw] truncate">
              <span className="text-[10px] font-semibold tracking-[0.2em] text-white/50 uppercase truncate">
                {playbackContext?.name ? `PLAYING FROM ${playbackContext.type?.toUpperCase() || 'COLLECTION'}` : 'NOW PLAYING'}
              </span>
              <span className="text-[12px] font-medium text-white/90 truncate mt-0.5">
                {playbackContext?.name || currentTrack.album || (isRadioActive ? 'Infinite Radio' : 'Master Audio')}
              </span>
            </div>

            {/* Right Action Buttons: Output Device + Share */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setDevicePickerOpen(true)}
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] active:scale-90 flex items-center justify-center text-white/80 hover:text-white transition-all shadow-sm"
                title="Output Devices"
                aria-label="Output devices"
              >
                <Cast className="w-4 h-4 stroke-[2]" />
              </button>

              <button
                onClick={handleShare}
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] active:scale-90 flex items-center justify-center text-white/80 hover:text-white transition-all shadow-sm"
                title="Share Song"
                aria-label="Share song"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </header>

        {/* =========================================================================
            2. MIDDLE SECTION: MODERATELY SIZED 1:1 SQUARE ALBUM ARTWORK (THE HERO)
            72-78% width (75vw), strictly 1:1 square, object-contain, complete artwork visible,
            responsive to available vertical height so it never pushes controls off-screen.
            ========================================================================= */}
        <main
          className="relative z-20 flex-1 flex flex-col items-center justify-center px-4 min-h-0 py-1 sm:py-2 w-full max-w-md mx-auto"
          onTouchStart={handleGestureTouchStart}
          onTouchEnd={handleGestureTouchEnd}
        >
          {fullPlayerTab === 'artwork' ? (
            <div className="w-full h-full flex flex-col items-center justify-center relative select-none">
              {/* Perfectly Constrained 1:1 Square Artwork Card with Deep Natural Shadow */}
              <div
                style={{
                  width: `${artworkSize}px`,
                  height: `${artworkSize}px`,
                  maxWidth: '78vw',
                  maxHeight: '100%',
                }}
                className={`relative aspect-square rounded-2xl overflow-hidden bg-black/40 border border-white/[0.07] flex-shrink-0 transition-all duration-300 ease-out flex items-center justify-center ${
                  isPlaying
                    ? 'scale-100 shadow-[0_20px_45px_-10px_rgba(0,0,0,0.7)]'
                    : 'scale-[0.94] shadow-[0_10px_24px_-6px_rgba(0,0,0,0.5)] opacity-95'
                }`}
              >
                <img
                  key={currentTrack.id}
                  src={highResArtwork}
                  alt={`${currentTrack.title} - ${currentTrack.artist}`}
                  className="w-full h-full object-contain object-center select-none"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = generateAuraPlaceholder(
                      currentTrack.title,
                      currentTrack.artist,
                      palette.primary || '#8b5cf6'
                    );
                  }}
                />

                {/* Double-Tap Seek Visual Indicator Overlay */}
                {seekIndicator && (
                  <div className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none bg-black/40 backdrop-blur-sm animate-in fade-in duration-150">
                    <div className="flex flex-col items-center gap-1 px-5 py-3 rounded-2xl bg-black/85 text-white font-bold shadow-xl border border-white/10">
                      <span className="text-3xl font-mono text-white">
                        {seekIndicator.direction === 'forward' ? '+10s' : '-10s'}
                      </span>
                      <span className="text-[10px] text-white/70 uppercase tracking-widest font-semibold">
                        {seekIndicator.direction === 'forward' ? 'Fast-Forward' : 'Rewind'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Floating Atmosphere visualizer bars if active */}
              {isAtmosphereActive && (
                <div className="flex items-center justify-center gap-1.5 h-4 px-6 mt-2 z-10 animate-in fade-in duration-300">
                  {[0.5, 0.8, 0.3, 0.9, 1, 0.7, 0.4, 0.85, 0.6, 0.95, 0.4, 0.75, 0.5, 0.8, 0.35, 0.7].map((factor, idx) => (
                    <span
                      key={idx}
                      className="w-1 rounded-full bg-white/70 transition-all duration-300"
                      style={{
                        height: isPlaying && !appearance.reducedMotion
                          ? `${Math.max(20, Math.sin((currentTime * 2.5) + idx * 0.8) * 45 * factor + 50)}%`
                          : '20%',
                        opacity: isPlaying ? 0.9 : 0.4,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : fullPlayerTab === 'live-lyrics' ? (
            <div className="w-full h-full flex flex-col min-h-0 animate-in fade-in duration-200 bg-black/45 backdrop-blur-xl rounded-2xl p-3 border border-white/10 shadow-2xl">
              <div className="flex items-center justify-between pb-2 px-2 border-b border-white/10 shrink-0">
                <span className="text-xs font-bold tracking-wider text-white/80 uppercase">Synchronized Lyrics</span>
                <button
                  onClick={() => setFullPlayerTab('artwork')}
                  className="p-1.5 rounded-full text-white/60 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-hidden">
                <ErrorBoundary isInline fallbackTitle="Lyrics Unavailable">
                  <LyricsView isEmbedded />
                </ErrorBoundary>
              </div>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col min-h-0 animate-in fade-in duration-200 bg-black/45 backdrop-blur-xl rounded-2xl p-3 border border-white/10 shadow-2xl overflow-y-auto scrollbar-none">
              <div className="flex items-center justify-between pb-2 px-2 border-b border-white/10 shrink-0">
                <span className="text-xs font-bold tracking-wider text-white/80 uppercase">Recommended Tracks</span>
                <button
                  onClick={() => setFullPlayerTab('artwork')}
                  className="p-1.5 rounded-full text-white/60 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ErrorBoundary isInline fallbackTitle="Recommendations Unavailable">
                <RecommendedTracksSection />
              </ErrorBoundary>
            </div>
          )}
        </main>

        {/* =========================================================================
            BOTTOM SECTION: PROPORTIONAL CONTROLS
            3. Song title & artist
            4. Favourite & more options
            5. Playback progress slider & timestamps
            6. Shuffle, previous, play/pause, next, repeat
            7. Compact Lyrics, Audio Quality & Queue shortcuts
            ========================================================================= */}
        <footer
          style={{ paddingBottom: 'max(var(--safe-area-bottom, 0px), 14px)' }}
          className="relative z-20 w-full max-w-md mx-auto px-6 flex flex-col gap-1 sm:gap-2 shrink-0 select-none"
        >
          {/* 3 & 4. TRACK INFORMATION ROW WITH FAVOURITE AND MORE OPTIONS */}
          <div className="flex items-center justify-between gap-3 pt-0.5">
            <div className="flex-1 min-w-0 pr-1">
              <h1
                className="text-[20px] sm:text-[22px] font-bold text-white tracking-tight leading-snug truncate"
                title={currentTrack.title}
              >
                {currentTrack.title}
              </h1>
              <p
                onClick={() => {
                  const artistToken =
                    currentTrack.artistId ||
                    `artist_${encodeURIComponent(currentTrack.artist)}__${encodeURIComponent(currentTrack.artist)}`;
                  handleMinimize();
                  openArtistView(artistToken);
                }}
                className="text-[14px] sm:text-[15px] font-medium text-white/60 hover:text-white/85 transition-colors truncate mt-0.5 cursor-pointer active:opacity-60"
              >
                {currentTrack.artist}
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* Favourite / Like Button with Natural Touch Feedback */}
              <button
                onClick={() => toggleLike(currentTrack)}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white active:scale-125 transition-transform"
                title={isLiked ? 'Remove from Liked' : 'Like'}
                aria-label="Favorite"
              >
                <Heart
                  className="w-5 h-5 transition-colors"
                  style={{
                    fill: isLiked ? '#ef4444' : 'none',
                    color: isLiked ? '#ef4444' : 'currentColor',
                  }}
                />
              </button>

              {/* More Options Button */}
              <button
                onClick={() => setIsMoreMenuOpen(true)}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white active:scale-90 transition-transform"
                title="More Options"
                aria-label="More options"
              >
                <MoreHorizontal className="w-5 h-5 stroke-[2]" />
              </button>
            </div>
          </div>

          {/* 5. ELEGANT MINIMAL PROGRESS SLIDER WITH TIMESTAMPS */}
          <WaveformBar
            showTime={true}
            variant="minimal"
            alwaysShowThumb={true}
            className="my-0.5 sm:my-1"
          />

          {/* 6. PRIMARY PLAYBACK CONTROLS (SHUFFLE, PREV, PLAY/PAUSE, NEXT, REPEAT) */}
          <div className="flex items-center justify-between px-1 sm:px-2 pt-0.5 pb-0.5">
            {/* Shuffle */}
            <button
              onClick={toggleShuffle}
              className={`p-2.5 rounded-full transition-all active:scale-90 flex flex-col items-center justify-center relative ${
                shuffle ? 'text-white' : 'text-white/40 hover:text-white/70'
              }`}
              title={shuffle ? 'Shuffle On' : 'Shuffle Off'}
              aria-label="Shuffle"
            >
              <Shuffle className="w-5 h-5 stroke-[2.2]" />
              {shuffle && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-white" />}
            </button>

            {/* Previous Track */}
            <button
              onClick={prevTrack}
              className="p-2.5 rounded-full text-white hover:text-white/80 active:scale-90 transition-transform"
              title="Previous Track"
              aria-label="Previous"
            >
              <SkipBack className="w-7 h-7 sm:w-8 sm:h-8 fill-current stroke-none" />
            </button>

            {/* Large Central Play/Pause Button (Apple Music Crisp High-Contrast Style) */}
            <button
              onClick={togglePlay}
              className="w-15 h-15 sm:w-16 sm:h-16 rounded-full flex items-center justify-center bg-white text-black active:scale-95 transition-all shadow-[0_8px_24px_rgba(0,0,0,0.45)] hover:bg-white/95"
              title={isPlaying ? 'Pause' : 'Play'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 sm:w-8 sm:h-8 fill-current stroke-none" />
              ) : (
                <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current stroke-none ml-1" />
              )}
            </button>

            {/* Next Track */}
            <button
              onClick={nextTrack}
              className="p-2.5 rounded-full text-white hover:text-white/80 active:scale-90 transition-transform"
              title="Next Track"
              aria-label="Next"
            >
              <SkipForward className="w-7 h-7 sm:w-8 sm:h-8 fill-current stroke-none" />
            </button>

            {/* Repeat */}
            <button
              onClick={cycleRepeat}
              className={`p-2.5 rounded-full transition-all active:scale-90 flex flex-col items-center justify-center relative ${
                repeat !== 'off' ? 'text-white' : 'text-white/40 hover:text-white/70'
              }`}
              title={`Repeat: ${repeat}`}
              aria-label="Repeat"
            >
              {repeat === 'one' ? (
                <Repeat1 className="w-5 h-5 stroke-[2.2]" />
              ) : (
                <Repeat className="w-5 h-5 stroke-[2.2]" />
              )}
              {repeat !== 'off' && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-white" />}
            </button>
          </div>

          {/* 7. COMPACT SECONDARY SHORTCUTS (LYRICS, AUDIO QUALITY BADGE, QUEUE) */}
          <div className="flex items-center justify-between px-6 pt-0.5 pb-0.5">
            {/* 1. Lyrics */}
            <button
              onClick={() => setFullPlayerTab(fullPlayerTab === 'live-lyrics' ? 'artwork' : 'live-lyrics')}
              className={`w-9 h-9 rounded-full flex items-center justify-center active:scale-90 transition-all ${
                fullPlayerTab === 'live-lyrics'
                  ? 'bg-white/20 text-white shadow-sm'
                  : 'text-white/50 hover:text-white'
              }`}
              title="Synchronized Lyrics"
              aria-label="Lyrics"
            >
              <Mic2 className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2]" />
            </button>

            {/* 2. Audio Quality Understated Pill */}
            <button
              onClick={() => setQualityPanelOpen(true)}
              className="px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] active:scale-95 text-[10px] sm:text-[11px] font-semibold text-white/70 tracking-wider font-mono uppercase transition-all border border-white/10"
              title="Streaming Quality & Settings"
              aria-label="Audio Quality"
            >
              <span>{qualityLabel}</span>
            </button>

            {/* 3. Queue */}
            <button
              onClick={() => setQueueDrawerOpen(true)}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white/50 hover:text-white active:scale-90 transition-all"
              title="Playback Queue"
              aria-label="Queue"
            >
              <ListMusic className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2]" />
            </button>
          </div>
        </footer>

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
      </div>
    </ErrorBoundary>
  );
};
