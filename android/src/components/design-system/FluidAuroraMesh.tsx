import React from 'react';
import { useAudioStore } from '../../stores/useAudioStore';

interface FluidAuroraMeshProps {
  className?: string;
  intensity?: 'subtle' | 'vibrant' | 'ambient';
}

export const FluidAuroraMesh: React.FC<FluidAuroraMeshProps> = ({
  className = '',
  intensity = 'vibrant',
}) => {
  const isPlaying = useAudioStore((state) => state.isPlaying);

  const opacityClass =
    intensity === 'subtle'
      ? 'opacity-40'
      : intensity === 'ambient'
      ? 'opacity-60'
      : 'opacity-75';

  return (
    <div
      className={`absolute inset-0 overflow-hidden pointer-events-none select-none transition-opacity duration-1000 ${opacityClass} ${className}`}
      aria-hidden="true"
    >
      {/* Aurora Blob 1: Top-Left Floating Cyan/Primary Orb */}
      <div
        className={`absolute -top-24 -left-24 w-[380px] h-[380px] sm:w-[500px] sm:h-[500px] rounded-full bg-[var(--aura-accent,#00e5ff)] filter blur-[90px] sm:blur-[120px] mix-blend-screen transition-transform duration-1000 ${
          isPlaying ? 'animate-pulse' : ''
        }`}
        style={{
          opacity: 0.22,
          animationDuration: isPlaying ? '6s' : '10s',
        }}
      />

      {/* Aurora Blob 2: Bottom-Right Secondary/Violet Orb */}
      <div
        className="absolute -bottom-28 -right-28 w-[360px] h-[360px] sm:w-[520px] sm:h-[520px] rounded-full bg-[var(--aura-accent-secondary,#8b5cf6)] filter blur-[100px] sm:blur-[130px] mix-blend-screen"
        style={{
          opacity: 0.20,
          animationDuration: '12s',
        }}
      />

      {/* Aurora Blob 3: Center Organic Breathing Glow */}
      <div
        className="absolute top-1/3 left-1/4 w-[300px] h-[300px] sm:w-[450px] sm:h-[450px] rounded-full bg-[var(--aura-accent,#00e5ff)] filter blur-[110px] sm:blur-[140px] mix-blend-screen"
        style={{
          opacity: 0.12,
        }}
      />

      {/* Subtle Noise / Vignette Overlay for Depth */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/20" />
    </div>
  );
};

