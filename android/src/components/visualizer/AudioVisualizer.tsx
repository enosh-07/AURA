import React, { useRef, useEffect, useState } from 'react';
import { audioEngine } from '../../audio/AudioEngine';
import { haptic } from '../../services/hapticService';
import { Activity, Radio, Waves, Sparkles } from 'lucide-react';

export type VisualizerMode = 'bars' | 'wave' | 'radial';

interface AudioVisualizerProps {
  isPlaying: boolean;
  accentColor?: string;
  width?: number;
  height?: number;
  className?: string;
  initialMode?: VisualizerMode;
  onModeChange?: (mode: VisualizerMode) => void;
  showModeSelector?: boolean;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  isPlaying,
  accentColor = '#00e5ff',
  width = 300,
  height = 300,
  className = '',
  initialMode = 'bars',
  onModeChange,
  showModeSelector = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<VisualizerMode>(initialMode);
  const animFrameRef = useRef<number | null>(null);
  const peaksRef = useRef<number[]>([]);

  const cycleMode = () => {
    haptic.selection();
    const modes: VisualizerMode[] = ['bars', 'wave', 'radial'];
    const nextIdx = (modes.indexOf(mode) + 1) % modes.length;
    const nextMode = modes[nextIdx];
    setMode(nextMode);
    onModeChange?.(nextMode);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    // Handle high-DPI retina rendering
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      const freqData = audioEngine.getFrequencyData();
      const waveData = audioEngine.getWaveformData();

      if (!freqData || !isPlaying) {
        // Subtle resting baseline animation when paused
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        const barCount = 32;
        const barWidth = (width / barCount) * 0.75;
        const gap = (width / barCount) * 0.25;
        for (let i = 0; i < barCount; i++) {
          const x = i * (barWidth + gap);
          const barHeight = Math.sin((i / 5) + performance.now() / 1000) * 4 + 6;
          ctx.fillRect(x, height / 2 - barHeight / 2, barWidth, barHeight);
        }
        animFrameRef.current = requestAnimationFrame(render);
        return;
      }

      if (mode === 'bars') {
        // ==========================================
        // 1. NEON SPECTRUM BARS WITH PEAK HOLD
        // ==========================================
        const barCount = 36;
        const barWidth = (width / barCount) * 0.72;
        const gap = (width / barCount) * 0.28;
        const step = Math.floor(freqData.length / barCount);

        if (peaksRef.current.length !== barCount) {
          peaksRef.current = new Array(barCount).fill(0);
        }

        const gradient = ctx.createLinearGradient(0, height, 0, 0);
        gradient.addColorStop(0, accentColor);
        gradient.addColorStop(0.65, '#a855f7');
        gradient.addColorStop(1, '#ec4899');

        for (let i = 0; i < barCount; i++) {
          const rawVal = freqData[i * step] || 0;
          const normalized = rawVal / 255;
          const barHeight = Math.max(4, normalized * (height * 0.88));
          const x = i * (barWidth + gap);
          const y = height - barHeight;

          // Peak hold with slow gravity falloff
          if (barHeight > peaksRef.current[i]) {
            peaksRef.current[i] = barHeight;
          } else {
            peaksRef.current[i] = Math.max(0, peaksRef.current[i] - 1.2);
          }

          // Draw rounded bar
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, [3, 3, 0, 0]);
          ctx.fill();

          // Draw neon peak cap
          const peakY = height - peaksRef.current[i] - 3;
          if (peakY < height - 6) {
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = accentColor;
            ctx.shadowBlur = 6;
            ctx.fillRect(x, peakY, barWidth, 2);
            ctx.shadowBlur = 0;
          }
        }
      } else if (mode === 'wave') {
        // ==========================================
        // 2. OSCILLOSCOPE TIME-DOMAIN GLOW WAVE
        // ==========================================
        const data = waveData || freqData;
        ctx.beginPath();
        ctx.lineWidth = 3;
        ctx.strokeStyle = accentColor;
        ctx.shadowColor = accentColor;
        ctx.shadowBlur = 12;

        const sliceWidth = width / data.length;
        let x = 0;

        for (let i = 0; i < data.length; i++) {
          const v = data[i] / 128.0;
          const y = (v * height) / 2;

          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          x += sliceWidth;
        }

        ctx.stroke();
        ctx.shadowBlur = 0;

        // Secondary subtle harmonic shadow wave
        ctx.beginPath();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.45)';
        x = 0;
        for (let i = 0; i < data.length; i++) {
          const v = data[i] / 128.0;
          const y = (v * height) / 2 + Math.sin(i / 10) * 6;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          x += sliceWidth;
        }
        ctx.stroke();
      } else if (mode === 'radial') {
        // ==========================================
        // 3. CIRCULAR VINYL PULSE SPECTRUM
        // ==========================================
        const centerX = width / 2;
        const centerY = height / 2;
        const radius = Math.min(width, height) * 0.28;
        const barCount = 48;
        const step = Math.floor(freqData.length / barCount);

        // Center vinyl center disc
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius * 0.82, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(15, 15, 22, 0.9)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();

        for (let i = 0; i < barCount; i++) {
          const angle = (i / barCount) * Math.PI * 2;
          const rawVal = freqData[i * step] || 0;
          const normalized = rawVal / 255;
          const barLength = Math.max(3, normalized * (radius * 0.85));

          const x1 = centerX + Math.cos(angle) * radius;
          const y1 = centerY + Math.sin(angle) * radius;
          const x2 = centerX + Math.cos(angle) * (radius + barLength);
          const y2 = centerY + Math.sin(angle) * (radius + barLength);

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = i % 2 === 0 ? accentColor : '#a855f7';
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      animFrameRef.current = requestAnimationFrame(render);
    };

    animFrameRef.current = requestAnimationFrame(render);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [isPlaying, accentColor, width, height, mode]);

  return (
    <div
      onClick={cycleMode}
      className={`relative flex items-center justify-center cursor-pointer select-none group ${className}`}
      title="Tap to change Visualizer Mode (Bars, Wave, Radial)"
    >
      <canvas
        ref={canvasRef}
        style={{ width: `${width}px`, height: `${height}px` }}
        className="block"
      />

      {showModeSelector && (
        <div className="absolute bottom-2 right-2 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[9px] font-mono text-white/70 uppercase opacity-75 group-hover:opacity-100 transition-opacity">
          {mode === 'bars' && <Activity className="w-2.5 h-2.5 text-[#00e5ff]" />}
          {mode === 'wave' && <Waves className="w-2.5 h-2.5 text-[#a855f7]" />}
          {mode === 'radial' && <Radio className="w-2.5 h-2.5 text-[#ec4899]" />}
          <span>{mode}</span>
        </div>
      )}
    </div>
  );
};

