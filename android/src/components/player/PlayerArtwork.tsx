import React, { useState, useEffect } from 'react';
import { Disc, Activity, Image as ImageIcon } from 'lucide-react';
import { Track } from '../../types/audio';
import { generateAuraPlaceholder } from '../../utils/artworkHelper';
import { ArtworkPresentationMode } from '../../stores/useSettingsStore';
import { AudioVisualizer } from '../visualizer/AudioVisualizer';
import { haptic } from '../../services/hapticService';

interface PlayerArtworkProps {
  currentTrack: Track;
  artworkSize: number;
  artworkMode: ArtworkPresentationMode;
  isPlaying: boolean;
  highResArtwork: string;
  palettePrimary: string;
  seekIndicator: { direction: 'forward' | 'backward'; timestamp: number } | null;
  isAtmosphereActive?: boolean;
  reducedMotion?: boolean;
  currentTime?: number;
  isVisualizerActive?: boolean;
  onToggleVisualizer?: () => void;
}

export const PlayerArtwork: React.FC<PlayerArtworkProps> = ({
  currentTrack,
  artworkSize,
  artworkMode,
  isPlaying,
  highResArtwork,
  palettePrimary,
  seekIndicator,
  isAtmosphereActive = false,
  reducedMotion = false,
  currentTime = 0,
  isVisualizerActive = false,
  onToggleVisualizer,
}) => {
  const [isImageLoaded, setIsImageLoaded] = useState(false);

  useEffect(() => {
    setIsImageLoaded(false);
  }, [currentTrack.id, currentTrack.artwork]);

  return (
    <div className="w-full flex flex-col items-center justify-center relative select-none">
      {/* Dynamic Ambient Halo Backlight: Floats the artwork with radiant depth */}
      <div
        className={`absolute rounded-3xl pointer-events-none transition-all duration-700 ease-out transform-gpu ${
          isPlaying
            ? 'opacity-70 scale-105'
            : 'opacity-25 scale-90'
        }`}
        style={{
          width: `${artworkSize * 0.92}px`,
          height: `${artworkSize * 0.92}px`,
          background: `radial-gradient(circle, ${palettePrimary} 0%, transparent 70%)`,
          filter: 'blur(34px)',
        }}
      />

      {/* 1:1 Square Artwork Card with Mode-Adaptive Shadow and Smooth CSS Transition */}
      <div
        style={{
          width: `${artworkSize}px`,
          height: `${artworkSize}px`,
          maxWidth:
            artworkMode === 'edge'
              ? '98vw'
              : artworkMode === 'full'
              ? '92vw'
              : artworkMode === 'compact'
              ? '54vw'
              : artworkMode === 'vinyl'
              ? '82vw'
              : '88vw',
          maxHeight: '100%',
        }}
        className={`relative aspect-square ${
          artworkMode === 'vinyl'
            ? 'rounded-full'
            : artworkMode === 'edge'
            ? 'rounded-2xl'
            : artworkMode === 'full'
            ? 'rounded-3xl'
            : 'rounded-2xl sm:rounded-3xl'
        } overflow-hidden bg-black/40 border ${
          artworkMode === 'jewel_case'
            ? 'border-white/30 shadow-[0_20px_50px_rgba(0,0,0,0.9),inset_0_0_15px_rgba(255,255,255,0.2)]'
            : 'border-white/[0.08]'
        } flex-shrink-0 transition-all duration-500 ease-out flex items-center justify-center ${
          isPlaying
            ? 'scale-100 shadow-[0_24px_50px_-10px_rgba(0,0,0,0.85)]'
            : 'scale-[0.88] shadow-[0_12px_28px_-6px_rgba(0,0,0,0.5)] opacity-95'
        }`}
      >
        {artworkMode === 'vinyl' ? (
          /* =========================================================================
             COLLECTOR'S VINYL MODE: Spinning 33 RPM Disc with Grooves & Spindle
             ========================================================================= */
          <div
            className={`relative w-full h-full rounded-full bg-[#0c0c0e] border-4 border-black/80 flex items-center justify-center shadow-2xl transition-transform ${
              isPlaying && !reducedMotion ? 'animate-spin' : ''
            }`}
            style={{
              animationDuration: '4.5s',
              animationTimingFunction: 'linear',
              background:
                'radial-gradient(circle, #101014 0%, #08080a 40%, #15151a 50%, #060608 70%, #111116 85%, #050507 100%)',
              boxShadow:
                'inset 0 0 30px rgba(0,0,0,0.9), 0 10px 40px rgba(0,0,0,0.8), 0 0 0 1px rgba(255,255,255,0.06)',
            }}
          >
            {/* Concentric Vinyl Grooves */}
            <div className="absolute inset-5 rounded-full border border-white/[0.04] pointer-events-none" />
            <div className="absolute inset-10 rounded-full border border-white/[0.03] pointer-events-none" />
            <div className="absolute inset-16 rounded-full border border-white/[0.04] pointer-events-none" />
            <div className="absolute inset-24 rounded-full border border-white/[0.03] pointer-events-none" />

            {/* Vinyl Sheen / Reflection Beam */}
            <div
              className="absolute inset-0 rounded-full pointer-events-none opacity-20"
              style={{
                background:
                  'conic-gradient(from 45deg, transparent 0deg, rgba(255,255,255,0.25) 45deg, transparent 90deg, rgba(255,255,255,0.25) 225deg, transparent 270deg)',
              }}
            />

            {/* Center Label: Circular Album Artwork */}
            <div className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-full overflow-hidden border-2 border-white/20 shadow-lg flex items-center justify-center">
              <img
                src={highResArtwork}
                alt={currentTrack.title}
                className="w-full h-full object-cover"
                loading="lazy"
              />
              {/* Spindle Center Hole */}
              <div className="absolute w-5 h-5 rounded-full bg-[#08080c] border border-white/30 shadow-inner" />
            </div>
          </div>
        ) : isVisualizerActive ? (
          <AudioVisualizer
            isPlaying={isPlaying}
            accentColor={palettePrimary || '#00e5ff'}
            width={artworkSize}
            height={artworkSize}
            className="w-full h-full"
          />
        ) : (
          <>
            {/* Standard Artwork Presentation */}
            {!isImageLoaded && (
              <div className="absolute inset-0 bg-white/[0.03] animate-pulse flex items-center justify-center pointer-events-none">
                <Disc className="w-10 h-10 text-white/10 animate-spin" style={{ animationDuration: '6s' }} />
              </div>
            )}

            <img
              key={currentTrack.id}
              src={highResArtwork}
              alt={`${currentTrack.title} - ${currentTrack.artist}`}
              onLoad={() => setIsImageLoaded(true)}
              className={`w-full h-full object-contain object-center select-none transition-opacity duration-300 ${
                isImageLoaded ? 'opacity-100' : 'opacity-0'
              }`}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = generateAuraPlaceholder(
                  currentTrack.title,
                  currentTrack.artist,
                  palettePrimary || '#8b5cf6'
                );
                setIsImageLoaded(true);
              }}
            />

            {/* =========================================================================
               COLLECTOR'S ACRYLIC JEWEL CASE OVERLAY: Gloss, Hinge & Tray Reflection
               ========================================================================= */}
            {artworkMode === 'jewel_case' && (
              <div className="absolute inset-0 pointer-events-none z-10 select-none">
                {/* Left Hinge Column */}
                <div className="absolute top-0 bottom-0 left-0 w-3.5 bg-gradient-to-r from-white/30 via-white/10 to-transparent border-r border-white/20" />
                {/* Diagonal Glass Reflection */}
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(135deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0.05) 30%, transparent 50%, rgba(255,255,255,0.12) 85%, rgba(255,255,255,0.2) 100%)',
                  }}
                />
                {/* Acrylic Embossed Corner Accent */}
                <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/50 backdrop-blur-md border border-white/20 text-[9px] font-mono text-white/90 font-bold uppercase tracking-wider">
                  CD AUDIO
                </div>
              </div>
            )}
          </>
        )}

        {/* Visualizer / Artwork Quick Mode Toggle Pill */}
        {onToggleVisualizer && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              haptic.impactLight();
              onToggleVisualizer();
            }}
            className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1 px-2 py-1 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/15 text-[10px] font-mono text-white/80 active:scale-95 transition-all shadow-md"
            title={isVisualizerActive ? 'Switch to Artwork view' : 'Switch to 60 FPS Visualizer'}
          >
            {isVisualizerActive ? (
              <>
                <ImageIcon className="w-3 h-3 text-aura-cyan" />
                <span>ART</span>
              </>
            ) : (
              <>
                <Activity className="w-3 h-3 text-aura-cyan animate-pulse" />
                <span>VIZ</span>
              </>
            )}
          </button>
        )}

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
      {isAtmosphereActive && !isVisualizerActive && (
        <div className="flex items-center justify-center gap-1.5 h-4 px-6 mt-2 z-10 animate-in fade-in duration-300">
          {[0.5, 0.8, 0.3, 0.9, 1, 0.7, 0.4, 0.85, 0.6, 0.95, 0.4, 0.75, 0.5, 0.8, 0.35, 0.7].map((factor, idx) => (
            <span
              key={idx}
              className="w-1 rounded-full bg-white/70 transition-all duration-300"
              style={{
                height: isPlaying && !reducedMotion
                  ? `${Math.max(20, Math.sin(currentTime * 2.5 + idx * 0.8) * 45 * factor + 50)}%`
                  : '20%',
                opacity: isPlaying ? 0.9 : 0.4,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

