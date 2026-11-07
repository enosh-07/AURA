import React, { useRef, useState, useEffect } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useUIStore } from '../../stores/useUIStore';
import { shareContent } from '../../platform';
import { WaveformBar } from './WaveformBar';
import { VolumeControl } from './VolumeControl';
import { LyricsView } from '../lyrics/LyricsView';
import { TrackArtwork } from '../common/TrackArtwork';
import { ImmersiveSpectrumBar } from './ImmersiveSpectrumBar';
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
  Moon,
  Share2,
  Sparkles,
  Gauge,
  Check,
  Radio,
  Disc,
  Settings as SettingsIcon,
  Download,
  Laptop,
} from 'lucide-react';
import { useDownloadStore } from '../../stores/useDownloadStore';
import { useDeviceStore } from '../../stores/useDeviceStore';

export const FullscreenPlayer: React.FC = () => {
  const isFullscreenPlayerOpen = useUIStore((state) => state.isFullscreenPlayerOpen);
  const setFullscreenPlayerOpen = useUIStore((state) => state.setFullscreenPlayerOpen);
  const setPlayerPresentationMode = useAudioStore((state) => state.setPlayerPresentationMode);
  const fullPlayerTab = useAudioStore((state) => state.fullPlayerTab);
  const setFullPlayerTab = useAudioStore((state) => state.setFullPlayerTab);

  const setAudioLabOpen = useUIStore((state) => state.setAudioLabOpen);
  const setSleepTimerOpen = useUIStore((state) => state.setSleepTimerOpen);
  const setQueueDrawerOpen = useUIStore((state) => state.setQueueDrawerOpen);
  const setAICompanionOpen = useUIStore((state) => state.setAICompanionOpen);
  const setQualityPanelOpen = useUIStore((state) => state.setQualityPanelOpen);

  const isDevicePickerOpen = useDeviceStore((state) => state.isDevicePickerOpen);
  const setDevicePickerOpen = useDeviceStore((state) => state.setDevicePickerOpen);
  const activePlaybackDeviceId = useDeviceStore((state) => state.activePlaybackDeviceId);
  const currentDeviceId = useDeviceStore((state) => state.currentDeviceId);

  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const playbackContext = useAudioStore((state) => state.playbackContext);
  const autoplay = useAudioStore((state) => state.autoplay);
  const actualDeliveredQuality = useAudioStore((state) => state.actualDeliveredQuality);
  const qualityReport = useAudioStore((state) => state.audioQualityReport);
  const queue = useAudioStore((state) => state.queue);
  const queueIndex = useAudioStore((state) => state.queueIndex);
  const togglePlay = useAudioStore((state) => state.togglePlay);
  const nextTrack = useAudioStore((state) => state.nextTrack);
  const prevTrack = useAudioStore((state) => state.prevTrack);
  const shuffle = useAudioStore((state) => state.shuffle);
  const toggleShuffle = useAudioStore((state) => state.toggleShuffle);
  const repeat = useAudioStore((state) => state.repeat);
  const cycleRepeat = useAudioStore((state) => state.cycleRepeat);
  const playbackRate = useAudioStore((state) => state.playbackRate);
  const setPlaybackRate = useAudioStore((state) => state.setPlaybackRate);

  const isLiked = useLibraryStore((state) => (currentTrack ? state.isLiked(currentTrack.id) : false));
  const toggleLike = useLibraryStore((state) => state.toggleLike);

  const [copied, setCopied] = useState(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [palette, setPalette] = useState<ArtworkPalette>({
    primary: '#00f2fe',
    secondary: '#7000ff',
    ambient: '#0b0c10',
    glow: 'radial-gradient(circle at 50% 35%, rgba(0, 242, 254, 0.22) 0%, rgba(112, 0, 255, 0.12) 45%, #08080a 85%)',
    accentRgb: [0, 242, 254],
  });

  const touchStartY = useRef<number | null>(null);

  // Extract dynamic artwork palette whenever currentTrack changes
  useEffect(() => {
    if (!currentTrack) return;
    let isCancelled = false;

    extractArtworkPalette(currentTrack.artwork, currentTrack.accentColor || '#00f2fe')
      .then((extracted) => {
        if (!isCancelled) {
          setPalette(extracted);
        }
      })
      .catch(() => {
        // Fallback is handled inside extractArtworkPalette
      });

    return () => {
      isCancelled = true;
    };
  }, [currentTrack?.artwork, currentTrack?.id, currentTrack?.accentColor]);

  // Handle keyboard shortcuts (Escape to minimize, Space to toggle play)
  useEffect(() => {
    if (!isFullscreenPlayerOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Escape') {
        handleMinimize();
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreenPlayerOpen, togglePlay]);

  if (!isFullscreenPlayerOpen || !currentTrack) return null;

  const handleMinimize = () => {
    setPlayerPresentationMode('mini');
    setFullscreenPlayerOpen(false);
  };

  const handleShare = async () => {
    const success = await shareContent({
      title: currentTrack.title,
      text: `Listening to "${currentTrack.title}" by ${currentTrack.artist} on AURA`,
      url: typeof window !== 'undefined' ? window.location.href : undefined,
    });
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const speedOptions = [0.75, 1.0, 1.25, 1.5, 2.0];
  const currentTrackIndex = queueIndex >= 0 ? queueIndex + 1 : 1;
  const totalQueueTracks = queue.length > 0 ? queue.length : 1;

  return (
    <div
      onTouchStart={(e) => {
        touchStartY.current = e.touches[0].clientY;
      }}
      onTouchEnd={(e) => {
        if (touchStartY.current === null) return;
        const deltaY = e.changedTouches[0].clientY - touchStartY.current;
        touchStartY.current = null;
        if (deltaY > 60) {
          handleMinimize();
        }
      }}
      className="fixed inset-0 z-50 bg-[#070709] flex flex-col overflow-hidden animate-in fade-in duration-300 select-none"
    >
      {/* ============================================================ */}
      {/* DYNAMIC ARTWORK-DERIVED AMBIENT LIGHTING BACKGROUND          */}
      {/* ============================================================ */}
      <div
        className="absolute inset-0 pointer-events-none transition-all duration-1000 ease-out"
        style={{
          background: palette.glow,
          opacity: 0.85,
        }}
      />

      {/* Secondary Diffused Radial Bleed */}
      <div
        className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[700px] h-[550px] rounded-full blur-[140px] pointer-events-none transition-all duration-1000 opacity-30"
        style={{
          backgroundColor: palette.primary,
        }}
      />

      {/* Deep Vignette Overlay: Preserves Midnight Black Contrast */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#070709]/80 via-transparent to-[#070709]/95 pointer-events-none" />
      <div className="absolute inset-0 bg-radial-gradient from-transparent via-[#070709]/50 to-[#070709]/90 pointer-events-none" />

      {/* ============================================================ */}
      {/* TOP NAVIGATION BAR                                           */}
      {/* ============================================================ */}
      <header className="relative z-20 flex flex-col pt-safe px-4 sm:px-8 pt-3 pb-2 w-full max-w-7xl mx-auto shrink-0">
        {/* Mobile Drag Down Pill Indicator */}
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-2 md:hidden" />

        <div className="flex items-center justify-between w-full">
          {/* Minimize Button & Track Position */}
          <div className="flex items-center gap-3">
            <button
              onClick={handleMinimize}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] text-zinc-400 hover:text-white transition-colors border border-white/5 shadow-sm"
              title="Minimize to mini-player (Esc)"
            >
              <ChevronDown className="w-4 h-4" />
              <span className="text-[11px] font-mono uppercase tracking-wider hidden sm:inline">Minimize</span>
            </button>

            <span className="text-[11px] font-mono text-zinc-500 hidden lg:inline">
              Track {currentTrackIndex} of {totalQueueTracks}
            </span>

            {playbackContext && (
              <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/10 text-aura-cyan hidden sm:inline truncate max-w-[220px]">
                {playbackContext.type === 'album'
                  ? `Album: ${playbackContext.name || currentTrack.album}`
                  : playbackContext.type === 'playlist'
                  ? `Playlist: ${playbackContext.name || 'Custom'}`
                  : playbackContext.type === 'artist'
                  ? playbackContext.name || 'Artist Radio'
                  : playbackContext.type === 'search'
                  ? `Search: ${playbackContext.name || 'Results'}`
                  : 'Track'}
              </span>
            )}
          </div>

          {/* Mode Switcher: Artwork Stage vs Live Synchronized Lyrics */}
          <div className="flex items-center gap-1 p-1 bg-black/40 backdrop-blur-xl rounded-2xl border border-white/10 shadow-lg">
            <button
              onClick={() => setFullPlayerTab('artwork')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-mono font-medium transition-all ${
                fullPlayerTab === 'artwork'
                  ? 'bg-aura-cyan text-black font-bold shadow-glow-cyan/30'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Disc className="w-3.5 h-3.5" />
              <span>Artwork</span>
            </button>
            <button
              onClick={() => setFullPlayerTab('live-lyrics')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-mono font-medium transition-all ${
                fullPlayerTab === 'live-lyrics'
                  ? 'bg-aura-cyan text-black font-bold shadow-glow-cyan/30'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Mic2 className="w-3.5 h-3.5" />
              <span>Live Lyrics</span>
            </button>
          </div>

          {/* Right Utility Actions */}
          <div className="flex items-center gap-1 sm:gap-2">
            {/* Share Track */}
            <button
              onClick={handleShare}
              title="Share Track"
              className="p-2 sm:px-2.5 sm:py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-zinc-400 hover:text-white transition-colors border border-white/5 relative"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
            </button>

            {/* Acoustic Lab 2.0 (DSP Studio) */}
            <button
              onClick={() => setAudioLabOpen(true)}
              title="Acoustic Laboratory 2.0 (DSP Studio)"
              className="p-2 sm:px-2.5 sm:py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-aura-cyan hover:text-white transition-colors border border-white/5"
            >
              <Sliders className="w-4 h-4 text-aura-cyan" />
            </button>

            {/* AURA AI Assistant */}
            <button
              onClick={() => setAICompanionOpen(true)}
              title="AURA AI Assistant"
              className="p-2 sm:px-2.5 sm:py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-aura-violet hover:text-white transition-colors border border-white/5"
            >
              <Sparkles className="w-4 h-4 text-aura-violet" />
            </button>

            {/* Settings Center */}
            <button
              onClick={() => {
                handleMinimize();
                useUIStore.getState().openSettings('general');
              }}
              title="Settings Center"
              className="p-2 sm:px-2.5 sm:py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-zinc-400 hover:text-white transition-colors border border-white/5"
            >
              <SettingsIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ============================================================ */}
      {/* MAIN IMMERSIVE CONTENT STAGE (Two-Region Layout on Desktop)   */}
      {/* ============================================================ */}
      <main className="relative z-10 flex-1 flex flex-col justify-center w-full max-w-7xl mx-auto px-4 sm:px-8 py-2 min-h-0 overflow-hidden">
        {fullPlayerTab === 'artwork' ? (
          /* ======================================================== */
          /* ARTWORK STAGE: Desktop Two-Region Experience             */
          /* ======================================================== */
          <div className="w-full h-full flex flex-col md:grid md:grid-cols-12 gap-6 lg:gap-12 items-center justify-center my-auto min-h-0">
            {/* LEFT REGION: Album Artwork Stage & Real-Time Spectrum */}
            <div className="w-full md:col-span-5 lg:col-span-5 flex flex-col items-center justify-center min-h-0 py-2">
              <div className="relative group flex flex-col items-center justify-center w-full">
                {/* Dynamic Artwork Ambient Halo */}
                <div
                  className="absolute -inset-4 sm:-inset-6 rounded-3xl opacity-60 blur-3xl transition-all duration-1000 pointer-events-none scale-105"
                  style={{ backgroundColor: palette.primary }}
                />

                {/* Primary Album Cover Card */}
                <div
                  key={currentTrack.id}
                  className="relative w-56 h-56 sm:w-72 sm:h-72 md:w-80 md:h-80 lg:w-96 lg:h-96 max-h-[46vh] aspect-square rounded-3xl overflow-hidden shadow-2xl border border-white/10 shrink-0 bg-[#121216] transition-transform duration-700 ease-out group-hover:scale-[1.02]"
                >
                  <TrackArtwork
                    artworkUrl={currentTrack.artwork}
                    title={currentTrack.title}
                    artist={currentTrack.artist}
                    accentColor={palette.primary}
                    className="w-full h-full object-cover select-none"
                  />
                  {/* Subtle Glass Sheen Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-tr from-black/20 via-transparent to-white/10 pointer-events-none" />
                </div>

                {/* Real-Time Audio Spectrum Visualizer Integrated Directly Under Artwork */}
                <div className="w-56 sm:w-72 md:w-80 lg:w-96 max-w-full mt-3.5 px-2">
                  <ImmersiveSpectrumBar
                    primaryColor={palette.primary}
                    secondaryColor={palette.secondary}
                    barCount={34}
                  />
                </div>
              </div>
            </div>

            {/* RIGHT REGION: Listening Information, Fidelity & Lyrics Preview */}
            <div className="w-full md:col-span-7 lg:col-span-7 flex flex-col justify-center min-w-0 px-2 sm:px-4 py-2">
              <div className="flex flex-col gap-3">
                {/* Top Badge: Live Audio Fidelity, Codec & Atmos */}
                <div className="flex flex-wrap items-center gap-2">
                  {actualDeliveredQuality ? (
                    <button
                      onClick={() => setQualityPanelOpen(true)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold border transition-all hover:scale-105 active:scale-95 ${
                        actualDeliveredQuality.qualityTier === 'HI_RES_LOSSLESS'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                          : actualDeliveredQuality.isLossless
                          ? 'bg-aura-cyan/15 text-aura-cyan border-aura-cyan/40 hover:bg-aura-cyan/25'
                          : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10'
                      }`}
                      title="View Audio Quality & Bit-Perfect Engine"
                    >
                      <Radio className="w-3.5 h-3.5 text-current animate-pulse" />
                      <span>
                        {actualDeliveredQuality.qualityTier === 'HI_RES_LOSSLESS'
                          ? 'HI-RES'
                          : actualDeliveredQuality.isLossless
                          ? 'LOSSLESS'
                          : 'HIGH QUALITY'}
                      </span>
                      <span className="opacity-40">•</span>
                      <span>{actualDeliveredQuality.codec}</span>
                      {actualDeliveredQuality.bitDepth && (
                        <>
                          <span className="opacity-40">•</span>
                          <span>{actualDeliveredQuality.bitDepth}-bit</span>
                        </>
                      )}
                      {actualDeliveredQuality.sampleRate && (
                        <>
                          <span className="opacity-40">•</span>
                          <span>{Math.round(actualDeliveredQuality.sampleRate / 1000)} kHz</span>
                        </>
                      )}
                    </button>
                  ) : currentTrack.qualityTier ? (
                    <button
                      onClick={() => setQualityPanelOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold border border-aura-cyan/30 bg-aura-cyan/10 text-aura-cyan hover:bg-aura-cyan/20 transition-all"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>{currentTrack.qualityTier}</span>
                    </button>
                  ) : null}

                  {/* Verified Dolby Atmos Badge */}
                  {qualityReport?.dolbyAtmos?.badgeVisible && (
                    <button
                      onClick={() => setQualityPanelOpen(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-aura-cyan/20 border border-aura-cyan/40 text-aura-cyan shadow-glow-cyan/20"
                      title="Dolby Atmos Spatial Audio Verified"
                    >
                      <span>DOLBY ATMOS</span>
                    </button>
                  )}
                </div>

                {/* Track Title and Like Button Row */}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <h1
                      className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight leading-tight truncate"
                      title={currentTrack.title}
                    >
                      {currentTrack.title}
                    </h1>
                    <p
                      className="text-base sm:text-xl text-zinc-300 font-medium truncate mt-1"
                      title={currentTrack.artist}
                    >
                      {currentTrack.artist}
                    </p>
                    {currentTrack.album && (
                      <p
                        className="text-xs sm:text-sm text-zinc-400 font-mono truncate mt-0.5"
                        title={currentTrack.album}
                      >
                        {currentTrack.album}
                        {currentTrack.year ? ` • ${currentTrack.year}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {/* Download Button */}
                    <button
                      onClick={() => useDownloadStore.getState().openDownloadModal(currentTrack)}
                      className="p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 transition-all active:scale-110 text-zinc-400 hover:text-white"
                      title="Download track"
                    >
                      <Download className="w-6 h-6 sm:w-7 sm:h-7" />
                    </button>

                    {/* Favorite / Like Heart Button */}
                    <button
                      onClick={() => toggleLike(currentTrack)}
                      className={`p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 transition-all active:scale-125 ${
                        isLiked ? 'text-aura-cyan shadow-glow-cyan/20' : 'text-zinc-400 hover:text-white'
                      }`}
                      title={isLiked ? 'Remove from Liked Songs' : 'Like Song'}
                    >
                      <Heart className={`w-6 h-6 sm:w-7 sm:h-7 ${isLiked ? 'fill-current text-aura-cyan' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Lyrics Quick Access Card */}
                <div
                  onClick={() => setFullPlayerTab('live-lyrics')}
                  className="mt-2 p-4 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 cursor-pointer transition-all flex items-center justify-between group"
                  title="Switch to Live Synchronized Lyrics view"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-aura-cyan/15 border border-aura-cyan/30 flex items-center justify-center text-aura-cyan">
                      <Mic2 className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-mono font-bold text-white group-hover:text-aura-cyan transition-colors">
                        Live Synchronized Lyrics
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Follow along with line-by-line vocal synchronization
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-aura-cyan group-hover:translate-x-1 transition-transform">
                    View →
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* ======================================================== */
          /* LIVE SYNCHRONIZED LYRICS VIEW                            */
          /* ======================================================== */
          <div className="w-full h-full min-h-0 flex flex-col items-center justify-center animate-in fade-in duration-300 overflow-hidden py-2">
            <div className="w-full max-w-3xl h-full flex flex-col min-h-0">
              <LyricsView isEmbedded />
            </div>
          </div>
        )}
      </main>

      {/* ============================================================ */}
      {/* BOTTOM UNIFIED PLAYBACK & TRANSPORT REGION                   */}
      {/* ============================================================ */}
      <footer className="relative z-20 w-full max-w-4xl mx-auto px-4 sm:px-8 pb-4 sm:pb-6 pt-1 flex flex-col gap-3 shrink-0">
        {/* Progress Timeline Scrubber */}
        <WaveformBar showTime={true} />

        {/* Primary Transport Controls */}
        <div className="flex items-center justify-center gap-3 sm:gap-6 py-0.5">
          {/* Shuffle Toggle */}
          <button
            onClick={toggleShuffle}
            className={`p-2.5 rounded-full hover:bg-white/10 transition-colors ${
              shuffle ? 'text-aura-cyan' : 'text-zinc-400 hover:text-white'
            }`}
            title={shuffle ? 'Shuffle On' : 'Shuffle Off'}
          >
            <Shuffle className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          {/* Previous Track */}
          <button
            onClick={prevTrack}
            className="p-2.5 sm:p-3 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Previous Track"
          >
            <SkipBack className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
          </button>

          {/* Big Play/Pause Button */}
          <button
            onClick={togglePlay}
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gradient-to-r from-aura-cyan to-aura-violet text-black flex items-center justify-center shadow-glow-cyan hover:scale-105 active:scale-95 transition-transform shrink-0"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-6 h-6 sm:w-7 sm:h-7 fill-current text-black" />
            ) : (
              <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-current text-black ml-1" />
            )}
          </button>

          {/* Next Track */}
          <button
            onClick={nextTrack}
            className="p-2.5 sm:p-3 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Next Track"
          >
            <SkipForward className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
          </button>

          {/* Repeat Toggle */}
          <button
            onClick={cycleRepeat}
            className={`p-2.5 rounded-full hover:bg-white/10 transition-colors ${
              repeat !== 'off' ? 'text-aura-cyan' : 'text-zinc-400 hover:text-white'
            }`}
            title={`Repeat: ${repeat}`}
          >
            {repeat === 'one' ? <Repeat1 className="w-4 h-4 sm:w-5 sm:h-5" /> : <Repeat className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>
        </div>

        {/* Secondary Controls Bar: Speed, Volume, Studio & Queue */}
        <div className="w-full flex items-center justify-between px-1 text-xs text-zinc-400">
          {/* Playback Speed Selector */}
          <div className="relative">
            <button
              onClick={() => setShowSpeedMenu(!showSpeedMenu)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-mono text-zinc-400 hover:text-white transition-colors"
              title="Playback Speed"
            >
              <Gauge className="w-3.5 h-3.5" />
              <span>{playbackRate}x</span>
            </button>
            {showSpeedMenu && (
              <div className="absolute bottom-9 left-0 bg-zinc-900 border border-white/10 rounded-xl p-1 shadow-2xl flex flex-col gap-1 z-30 min-w-[85px]">
                {speedOptions.map((rate) => (
                  <button
                    key={rate}
                    onClick={() => {
                      setPlaybackRate(rate);
                      setShowSpeedMenu(false);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-mono text-left transition-colors ${
                      playbackRate === rate
                        ? 'bg-aura-cyan text-black font-bold'
                        : 'text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Volume Slider */}
          <div className="hidden sm:flex items-center max-w-[180px] w-full mx-4">
            <VolumeControl fullWidth />
          </div>

          {/* Quick Access Tools */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            {/* Device Selector */}
            <button
              onClick={() => setDevicePickerOpen(!isDevicePickerOpen)}
              title="Connect to a Device"
              className={`p-1.5 sm:p-2 rounded-xl transition-colors relative ${
                isDevicePickerOpen || activePlaybackDeviceId !== currentDeviceId
                  ? 'bg-white/15 text-aura-cyan'
                  : 'bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              <Laptop className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              {activePlaybackDeviceId !== currentDeviceId && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-aura-cyan rounded-full animate-ping" />
              )}
            </button>

            {/* Sleep Timer */}
            <button
              onClick={() => setSleepTimerOpen(true)}
              title="Sleep Timer"
              className="p-1.5 sm:p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-aura-violet transition-colors"
            >
              <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>

            {/* Queue Drawer */}
            <button
              onClick={() => setQueueDrawerOpen(true)}
              title="Current Queue"
              className="p-1.5 sm:p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
            >
              <ListMusic className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
