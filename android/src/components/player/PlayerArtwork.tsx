import React, { useState, useEffect } from 'react';
import { Disc } from 'lucide-react';
import { Track } from '../../types/audio';
import { generateAuraPlaceholder } from '../../utils/artworkHelper';
import { ArtworkPresentationMode } from '../../stores/useSettingsStore';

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
}) => {
  const [isImageLoaded, setIsImageLoaded] = useState(false);

  useEffect(() => {
    setIsImageLoaded(false);
  }, [currentTrack.id, currentTrack.artwork]);

  return (
    <div className="w-full flex flex-col items-center justify-center relative select-none">
      {/* 1:1 Square Artwork Card with Mode-Adaptive Shadow and Smooth CSS Transition */}
      <div
        style={{
          width: `${artworkSize}px`,
          height: `${artworkSize}px`,
          maxWidth: artworkMode === 'full' ? '92vw' : artworkMode === 'compact' ? '54vw' : '78vw',
          maxHeight: '100%',
        }}
        className={`relative aspect-square ${
          artworkMode === 'full' ? 'rounded-3xl' : 'rounded-2xl'
        } overflow-hidden bg-black/40 border border-white/[0.07] flex-shrink-0 transition-all duration-300 ease-out flex items-center justify-center ${
          isPlaying
            ? artworkMode === 'full'
              ? 'scale-100 shadow-[0_24px_50px_-10px_rgba(0,0,0,0.8)]'
              : artworkMode === 'compact'
              ? 'scale-100 shadow-[0_12px_28px_-6px_rgba(0,0,0,0.55)]'
              : 'scale-100 shadow-[0_20px_45px_-10px_rgba(0,0,0,0.7)]'
            : 'scale-[0.94] shadow-[0_10px_24px_-6px_rgba(0,0,0,0.5)] opacity-95'
        }`}
      >
        {/* Fallback skeleton during image crossfade */}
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

