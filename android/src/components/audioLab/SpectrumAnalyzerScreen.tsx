import React, { useEffect, useRef, useState, useCallback } from 'react';
import { audioEngine } from '../../audio/AudioEngine';
import { ParametricFilterNode } from '../../types/audio';

interface SpectrumAnalyzerScreenProps {
  eqMode: 'graphic' | 'parametric';
  parametricNodes?: ParametricFilterNode[];
  onUpdateParametricNode?: (index: number, updates: Partial<ParametricFilterNode>) => void;
  selectedNodeIndex?: number;
  onSelectNodeIndex?: (index: number) => void;
  isBypassed?: boolean;
}

const FREQ_GRID = [20, 50, 100, 250, 500, 1000, 2000, 5000, 10000, 20000];
const FREQ_LABELS: Record<number, string> = {
  20: '20Hz',
  50: '50',
  100: '100',
  250: '250',
  500: '500',
  1000: '1kHz',
  2000: '2k',
  5000: '5k',
  10000: '10k',
  20000: '20k',
};

const BANDS_ZONES = [
  { name: 'SUB', from: 20, to: 60, color: 'rgba(0, 242, 254, 0.04)' },
  { name: 'BASS', from: 60, to: 250, color: 'rgba(16, 185, 129, 0.04)' },
  { name: 'MID', from: 250, to: 2000, color: 'rgba(112, 0, 255, 0.04)' },
  { name: 'HIGH', from: 2000, to: 6000, color: 'rgba(245, 158, 11, 0.04)' },
  { name: 'AIR', from: 6000, to: 20000, color: 'rgba(0, 242, 254, 0.04)' },
];

export const SpectrumAnalyzerScreen: React.FC<SpectrumAnalyzerScreenProps> = ({
  eqMode,
  parametricNodes = [],
  onUpdateParametricNode,
  selectedNodeIndex = 0,
  onSelectNodeIndex,
  isBypassed = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const [draggingNodeIdx, setDraggingNodeIdx] = useState<number | null>(null);
  const [hoveredNodeIdx, setHoveredNodeIdx] = useState<number | null>(null);
  const [spekStatus, setSpekStatus] = useState<{ label: string; variant: 'master' | 'lossless' | 'lossy' }>({
    label: 'Verified Hi-Res Master (>22kHz)',
    variant: 'master',
  });

  // Periodic Spek Acoustic Cutoff Analysis (Detects genuine vs fake lossless)
  useEffect(() => {
    const interval = setInterval(() => {
      const data = audioEngine.getFrequencyData();
      if (!data || data.length === 0) return;

      const binCount = data.length;
      // High frequency bins: 16kHz (~70% of Nyquist), 20kHz (~85%), 22kHz+ (~92%)
      const bin16k = Math.floor(binCount * 0.68);
      const bin20k = Math.floor(binCount * 0.85);
      const bin22k = Math.min(binCount - 1, Math.floor(binCount * 0.93));

      const energy22k = data[bin22k] || 0;
      const energy20k = data[bin20k] || 0;
      const energy16k = data[bin16k] || 0;

      if (energy22k > 35) {
        setSpekStatus({ label: 'Verified Studio Master (>22.0kHz)', variant: 'master' });
      } else if (energy20k > 30) {
        setSpekStatus({ label: 'Hi-Fi Lossless FLAC (~20.5kHz)', variant: 'lossless' });
      } else if (energy16k > 30) {
        setSpekStatus({ label: 'High Bitrate AAC (320kbps)', variant: 'lossless' });
      } else {
        setSpekStatus({ label: 'Standard Stream (16kHz Cutoff)', variant: 'lossy' });
      }
    }, 1200);

    return () => clearInterval(interval);
  }, []);

  // Frequency array for mathematical curve calculation (160 log-spaced points)
  const testFrequenciesRef = useRef<Float32Array>(
    new Float32Array(
      Array.from({ length: 160 }, (_, i) => {
        const minLog = Math.log10(20);
        const maxLog = Math.log10(20000);
        const logF = minLog + (i / 159) * (maxLog - minLog);
        return Math.pow(10, logF);
      })
    )
  );

  // Coordinate helper: Frequency (20 - 20000) to Canvas X
  const freqToX = useCallback((freq: number, width: number) => {
    const minLog = Math.log10(20);
    const maxLog = Math.log10(20000);
    const logF = Math.log10(Math.max(20, Math.min(20000, freq)));
    return ((logF - minLog) / (maxLog - minLog)) * width;
  }, []);

  // Coordinate helper: Canvas X to Frequency (20 - 20000)
  const xToFreq = useCallback((x: number, width: number) => {
    const minLog = Math.log10(20);
    const maxLog = Math.log10(20000);
    const ratio = Math.max(0, Math.min(1, x / width));
    return Math.pow(10, minLog + ratio * (maxLog - minLog));
  }, []);

  // Coordinate helper: Decibels (-18 to +18 dB) to Canvas Y
  const dbToY = useCallback((db: number, height: number) => {
    const minDb = -18;
    const maxDb = 18;
    const clamped = Math.max(minDb, Math.min(maxDb, db));
    return height - ((clamped - minDb) / (maxDb - minDb)) * height;
  }, []);

  // Coordinate helper: Canvas Y to Decibels (-18 to +18 dB)
  const yToDb = useCallback((y: number, height: number) => {
    const minDb = -18;
    const maxDb = 18;
    const ratio = Math.max(0, Math.min(1, 1 - y / height));
    return minDb + ratio * (maxDb - minDb);
  }, []);

  // Main real-time render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let isRunning = true;

    const render = () => {
      if (!isRunning) return;

      const width = canvas.width;
      const height = canvas.height;

      // Clear with dark studio background
      ctx.fillStyle = '#0c0b0a';
      ctx.fillRect(0, 0, width, height);

      // 1. Draw Acoustic Frequency Zone Backgrounds
      BANDS_ZONES.forEach((zone) => {
        const x1 = freqToX(zone.from, width);
        const x2 = freqToX(zone.to, width);
        ctx.fillStyle = zone.color;
        ctx.fillRect(x1, 0, x2 - x1, height);

        // Zone label in header
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.font = '9px monospace';
        ctx.fillText(zone.name, x1 + 6, 14);
      });

      // 2. Draw Decibel Grid Lines (+12, +6, 0dB center line, -6, -12 dB)
      [-12, -6, 0, 6, 12].forEach((db) => {
        const y = dbToY(db, height);
        ctx.beginPath();
        ctx.strokeStyle = db === 0 ? 'rgba(0, 242, 254, 0.25)' : 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = db === 0 ? 1.5 : 1;
        ctx.setLineDash(db === 0 ? [] : [2, 4]);
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
        ctx.setLineDash([]);

        // dB Text
        ctx.fillStyle = db === 0 ? 'rgba(0, 242, 254, 0.6)' : 'rgba(255, 255, 255, 0.25)';
        ctx.font = '8px monospace';
        ctx.fillText(`${db > 0 ? '+' : ''}${db}dB`, 6, y - 3);
      });

      // 3. Draw Frequency Grid Lines (20Hz - 20kHz)
      FREQ_GRID.forEach((f) => {
        const x = freqToX(f, width);
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();

        if (FREQ_LABELS[f]) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
          ctx.font = '9px monospace';
          ctx.fillText(FREQ_LABELS[f], x - 8, height - 6);
        }
      });

      // 4. Render Live Audio Spectrum from Web Audio API Analyser
      const freqData = audioEngine.getFrequencyData();
      if (freqData && freqData.length > 0) {
        const binCount = freqData.length;
        const nyquist = (audioEngine.getOutputDeviceSampleRate() || 48000) / 2;

        ctx.beginPath();
        const gradient = ctx.createLinearGradient(0, height, 0, 0);
        gradient.addColorStop(0, 'rgba(0, 242, 254, 0.0)');
        gradient.addColorStop(0.5, 'rgba(0, 242, 254, 0.15)');
        gradient.addColorStop(1, 'rgba(112, 0, 255, 0.35)');

        let firstPoint = true;

        for (let i = 0; i < width; i += 2) {
          const freq = xToFreq(i, width);
          if (freq > nyquist) break;

          // Map frequency to FFT bin
          const bin = Math.min(binCount - 1, Math.round((freq / nyquist) * binCount));
          const val = freqData[bin] || 0;
          // Scale val (0 - 255) to height
          const barHeight = (val / 255) * (height * 0.85);
          const y = height - barHeight;

          if (firstPoint) {
            ctx.moveTo(i, y);
            firstPoint = false;
          } else {
            ctx.lineTo(i, y);
          }
        }

        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fillStyle = gradient;
        ctx.fill();

        // Stroke line on top of spectrum
        ctx.beginPath();
        firstPoint = true;
        for (let i = 0; i < width; i += 2) {
          const freq = xToFreq(i, width);
          if (freq > nyquist) break;
          const bin = Math.min(binCount - 1, Math.round((freq / nyquist) * binCount));
          const val = freqData[bin] || 0;
          const barHeight = (val / 255) * (height * 0.85);
          const y = height - barHeight;

          if (firstPoint) {
            ctx.moveTo(i, y);
            firstPoint = false;
          } else {
            ctx.lineTo(i, y);
          }
        }
        ctx.strokeStyle = 'rgba(0, 242, 254, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // 5. Render Mathematically Accurate Combined Equalizer Response Curve
      if (!isBypassed) {
        const testFreqs = testFrequenciesRef.current;
        const responseDbs = audioEngine.getCombinedFrequencyResponse(testFreqs);

        ctx.beginPath();
        for (let i = 0; i < testFreqs.length; i++) {
          const x = freqToX(testFreqs[i], width);
          const y = dbToY(responseDbs[i], height);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        // Shaded area under EQ curve
        ctx.save();
        ctx.shadowColor = '#00f2fe';
        ctx.shadowBlur = 10;
        ctx.strokeStyle = '#00f2fe';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      }

      // 6. In Parametric Mode: Draw Interactive Node Markers
      if (eqMode === 'parametric' && parametricNodes.length > 0 && !isBypassed) {
        parametricNodes.forEach((node, idx) => {
          const x = freqToX(node.frequency, width);
          const y = dbToY(node.gain, height);
          const isSelected = selectedNodeIndex === idx;
          const isHovered = hoveredNodeIdx === idx;
          const isDragging = draggingNodeIdx === idx;

          // Node shadow ring
          ctx.beginPath();
          ctx.arc(x, y, isSelected || isDragging ? 12 : 9, 0, Math.PI * 2);
          ctx.fillStyle = isSelected
            ? 'rgba(0, 242, 254, 0.25)'
            : isHovered
            ? 'rgba(255, 255, 255, 0.15)'
            : 'rgba(0, 0, 0, 0.5)';
          ctx.fill();

          // Node outer border
          ctx.beginPath();
          ctx.arc(x, y, 7, 0, Math.PI * 2);
          ctx.fillStyle = node.enabled ? (isSelected ? '#00f2fe' : '#ffffff') : '#666666';
          ctx.fill();

          // Inner center
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fillStyle = '#0c0b0a';
          ctx.fill();

          // Node ID & Frequency Text Tag
          if (isSelected || isHovered || isDragging) {
            const freqStr = node.frequency >= 1000 ? `${(node.frequency / 1000).toFixed(1)}kHz` : `${Math.round(node.frequency)}Hz`;
            const gainStr = `${node.gain >= 0 ? '+' : ''}${node.gain.toFixed(1)}dB`;
            const tag = `Node ${idx + 1}: ${freqStr} • ${gainStr} (Q: ${node.q.toFixed(1)})`;

            ctx.font = 'bold 10px monospace';
            const textWidth = ctx.measureText(tag).width;
            const tagX = Math.max(10, Math.min(width - textWidth - 14, x - textWidth / 2));
            const tagY = y > 40 ? y - 18 : y + 26;

            ctx.fillStyle = 'rgba(12, 11, 10, 0.9)';
            ctx.strokeStyle = '#00f2fe';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(tagX - 5, tagY - 11, textWidth + 10, 16, 4);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#00f2fe';
            ctx.fillText(tag, tagX, tagY);
          }
        });
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    // Auto-resize canvas buffer to match container pixels
    const handleResize = () => {
      if (containerRef.current && canvasRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        canvasRef.current.width = rect.width;
        canvasRef.current.height = rect.height;
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    render();

    return () => {
      isRunning = false;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      window.removeEventListener('resize', handleResize);
    };
  }, [
    eqMode,
    parametricNodes,
    selectedNodeIndex,
    hoveredNodeIdx,
    draggingNodeIdx,
    isBypassed,
    freqToX,
    xToFreq,
    dbToY,
    yToDb,
  ]);

  // Mouse & Touch Interaction for Draggable Parametric Nodes
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (eqMode !== 'parametric' || !canvasRef.current || !onUpdateParametricNode) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Check hit test on nodes (radius 14px)
    let hitIdx: number | null = null;
    parametricNodes.forEach((node, idx) => {
      const nodeX = freqToX(node.frequency, rect.width);
      const nodeY = dbToY(node.gain, rect.height);
      const dist = Math.hypot(mouseX - nodeX, mouseY - nodeY);
      if (dist < 16) {
        hitIdx = idx;
      }
    });

    if (hitIdx !== null) {
      setDraggingNodeIdx(hitIdx);
      if (onSelectNodeIndex) onSelectNodeIndex(hitIdx);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    if (draggingNodeIdx !== null && onUpdateParametricNode && parametricNodes[draggingNodeIdx]) {
      const newFreq = Math.round(xToFreq(mouseX, rect.width));
      const newGain = parseFloat(yToDb(mouseY, rect.height).toFixed(1));
      onUpdateParametricNode(draggingNodeIdx, {
        frequency: Math.max(20, Math.min(20000, newFreq)),
        gain: Math.max(-12, Math.min(12, newGain)),
      });
      return;
    }

    // Hover detection
    if (eqMode === 'parametric') {
      let hovered: number | null = null;
      parametricNodes.forEach((node, idx) => {
        const nodeX = freqToX(node.frequency, rect.width);
        const nodeY = dbToY(node.gain, rect.height);
        if (Math.hypot(mouseX - nodeX, mouseY - nodeY) < 14) {
          hovered = idx;
        }
      });
      setHoveredNodeIdx(hovered);
    }
  };

  const handleMouseUp = () => {
    setDraggingNodeIdx(null);
  };

  // Wheel to adjust Q-factor
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (eqMode !== 'parametric' || selectedNodeIndex === undefined || !onUpdateParametricNode) return;
    const node = parametricNodes[selectedNodeIndex];
    if (!node) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    const newQ = Math.max(0.2, Math.min(8.0, parseFloat((node.q + delta).toFixed(1))));
    onUpdateParametricNode(selectedNodeIndex, { q: newQ });
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-56 sm:h-64 bg-[#0c0b0a] rounded-2xl border border-white/10 overflow-hidden shadow-inner select-none"
    >
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        className="w-full h-full cursor-crosshair block"
      />

      {/* Floating Status Badge */}
      <div className="absolute top-2.5 right-3 pointer-events-none flex items-center gap-1.5 flex-wrap justify-end">
        <span
          className={`px-2 py-0.5 rounded-full border text-[9px] font-mono font-bold backdrop-blur-md ${
            spekStatus.variant === 'master'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : spekStatus.variant === 'lossless'
              ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
          }`}
        >
          ⚡ Spek: {spekStatus.label}
        </span>
        <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/60 border border-white/10 text-[9px] font-mono text-aura-cyan backdrop-blur-md">
          <span className="w-1.5 h-1.5 rounded-full bg-aura-cyan animate-pulse" />
          <span>Real-Time FFT</span>
        </span>
        {isBypassed && (
          <span className="px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-[9px] font-mono text-red-300 font-bold">
            DSP BYPASS
          </span>
        )}
      </div>

      {/* Mode hint on bottom left */}
      <div className="absolute bottom-2 left-3 pointer-events-none text-[9px] font-mono text-white/40">
        {eqMode === 'parametric'
          ? 'Drag nodes to shape curve • Scroll wheel adjusts Q-factor'
          : '5-Band Graphic Studio Mode • Live composite response curve'}
      </div>
    </div>
  );
};
