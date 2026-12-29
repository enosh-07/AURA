import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../../audio/AudioEngine';
import { useAudioStore } from '../../stores/useAudioStore';

interface ImmersiveSpectrumBarProps {
  primaryColor?: string;
  secondaryColor?: string;
  className?: string;
  barCount?: number;
}

export const ImmersiveSpectrumBar: React.FC<ImmersiveSpectrumBarProps> = ({
  primaryColor = '#00f2fe',
  secondaryColor = '#7000ff',
  className = '',
  barCount = 36,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const animFrameIdRef = useRef<number | null>(null);

  // Array storing smoothed bar heights for fluid, organic motion
  const smoothedHeightsRef = useRef<Float32Array>(new Float32Array(barCount));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let isMounted = true;

    // Check prefers-reduced-motion
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Responsive Canvas dimensions
    const updateSize = () => {
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(120, Math.floor((rect.width || 120) * dpr));
      canvas.height = Math.max(28, Math.floor((rect.height || 28) * dpr));
    };

    updateSize();
    window.addEventListener('resize', updateSize);

    // Render loop
    const render = () => {
      if (!isMounted) return;

      // Pause drawing loop when backgrounded or screen locked
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }

      try {
        const width = Math.max(1, canvas.width || 1);
        const height = Math.max(1, canvas.height || 1);
        ctx.clearRect(0, 0, width, height);

        // Fetch actual real-time frequency-domain data from AudioEngine's AnalyserNode
        const freqData = isPlaying ? audioEngine.getFrequencyData() : null;
        const binCount = freqData ? freqData.length : 0;
        const smoothed = smoothedHeightsRef.current;

        const totalBars = Math.max(1, barCount);
        const gap = Math.max(2, Math.floor(width / (totalBars * 5)));
        const barWidth = Math.max(2, (width - (totalBars - 1) * gap) / totalBars);

        // Logarithmic bin indexing across 20Hz - 16kHz
        for (let i = 0; i < totalBars; i++) {
          let rawVal = 0;

          if (freqData && binCount > 0 && !prefersReducedMotion) {
            // Logarithmic distribution: more bins in bass and midrange, fewer in high treble
            const minLog = Math.log10(2);
            const maxLog = Math.log10(Math.max(3, binCount * 0.75));
            const startLog = minLog + (i / totalBars) * (maxLog - minLog);
            const endLog = minLog + ((i + 1) / totalBars) * (maxLog - minLog);

            const startBin = Math.max(1, Math.floor(Math.pow(10, startLog)));
            const endBin = Math.min(binCount - 1, Math.max(startBin + 1, Math.floor(Math.pow(10, endLog))));

            let sum = 0;
            let count = 0;
            for (let b = startBin; b <= endBin; b++) {
              sum += freqData[b];
              count++;
            }
            rawVal = count > 0 ? (sum / count) / 255 : 0;

            // Gentle low-frequency boost and high-frequency boost weighting
            const freqCurve = 0.85 + Math.sin((i / totalBars) * Math.PI) * 0.35;
            rawVal = Math.min(1.0, rawVal * freqCurve);
          }

          // Smooth temporal decay: fast attack, organic exponential release
          const currentVal = Number.isFinite(smoothed[i]) ? smoothed[i] : 0;
          if (rawVal > currentVal) {
            // Fast attack
            smoothed[i] = currentVal + (rawVal - currentVal) * 0.45;
          } else {
            // Smooth decay
            smoothed[i] = currentVal * (isPlaying ? 0.84 : 0.72);
          }

          // Settle near zero when idle or quiet
          if (smoothed[i] < 0.01) smoothed[i] = 0;

          // Calculate rendered bar height (minimum 3px resting cap)
          const safeVal = Number.isFinite(smoothed[i]) ? Math.max(0, Math.min(1, smoothed[i])) : 0;
          const targetHeight = Math.max(3, safeVal * (height - 4));
          const x = Math.max(0, i * (barWidth + gap));
          const y = Math.max(0, height - targetHeight);

          // Gradient coloring: transition from primary to secondary accent with finite check
          let barGradient: CanvasGradient | string = primaryColor;
          try {
            if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(height)) {
              const grad = ctx.createLinearGradient(x, height, x, y);
              const colorRatio = i / totalBars;
              grad.addColorStop(0, primaryColor);
              grad.addColorStop(1, colorRatio > 0.6 ? secondaryColor : primaryColor);
              barGradient = grad;
            }
          } catch {
            barGradient = primaryColor;
          }

          ctx.fillStyle = barGradient;

          // Draw rounded top bar
          const radius = Math.min(barWidth / 2, 2.5);
          ctx.beginPath();
          ctx.moveTo(x + radius, y);
          ctx.lineTo(x + barWidth - radius, y);
          ctx.quadraticCurveTo(x + barWidth, y, x + barWidth, y + radius);
          ctx.lineTo(x + barWidth, height);
          ctx.lineTo(x, height);
          ctx.lineTo(x, y + radius);
          ctx.quadraticCurveTo(x, y, x + radius, y);
          ctx.closePath();
          ctx.fill();
        }
      } catch {
        // Non-fatal rendering error caught to protect UI stability
      }

      if (isPlaying && isMounted) {
        animFrameIdRef.current = requestAnimationFrame(render);
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden && isPlaying && isMounted) {
        if (animFrameIdRef.current !== null) cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = requestAnimationFrame(render);
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    if (isPlaying) {
      animFrameIdRef.current = requestAnimationFrame(render);
    } else {
      render(); // Render single static rest frame
    }

    return () => {
      isMounted = false;
      window.removeEventListener('resize', updateSize);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (animFrameIdRef.current !== null) {
        cancelAnimationFrame(animFrameIdRef.current);
      }
    };
  }, [isPlaying, barCount, primaryColor, secondaryColor]);

  return (
    <div className={`relative w-full h-8 overflow-hidden pointer-events-none select-none ${className}`}>
      <canvas
        ref={canvasRef}
        className="w-full h-full block opacity-85 transition-opacity duration-500"
      />
    </div>
  );
};
