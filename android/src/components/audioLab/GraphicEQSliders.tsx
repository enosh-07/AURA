import React, { useRef, useState, useCallback } from 'react';
import { EQ_FREQUENCIES } from '../../audio/AudioEngine';
import { RotateCcw, Activity, Sparkles, Sliders } from 'lucide-react';
import { haptic } from '../../services/hapticService';

interface GraphicEQSlidersProps {
  bands: number[];
  onBandChange: (index: number, gain: number) => void;
  onResetBands: () => void;
  isBypassed?: boolean;
}

const BAND_META = [
  { freq: 60, label: '60 Hz', tag: 'Sub Bass', description: 'Deep sub-bass extension & rumble' },
  { freq: 230, label: '230 Hz', tag: 'Mid Bass', description: 'Warmth, kick body & rhythm punch' },
  { freq: 910, label: '910 Hz', tag: 'Mids', description: 'Vocal presence & instrument body' },
  { freq: 3600, label: '3.6 kHz', tag: 'Presence', description: 'Vocal clarity, attack & snare snap' },
  { freq: 14000, label: '14 kHz', tag: 'Air', description: 'High-frequency brilliance & shimmer' },
];

export const GraphicEQSliders: React.FC<GraphicEQSlidersProps> = ({
  bands,
  onBandChange,
  onResetBands,
  isBypassed = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeDragIndex, setActiveDragIndex] = useState<number | null>(null);

  // 5 Frequency Points X Coordinates (viewBox: 0 0 500 130)
  const xPoints = [50, 150, 250, 350, 450];

  // Helper to map dB (-10 to +10) to SVG Y (15 to 115, center 0dB = 65)
  const dbToY = useCallback((db: number) => {
    const clamped = Math.max(-10, Math.min(10, db));
    // When db = +10 -> y = 20
    // When db = 0   -> y = 65
    // When db = -10 -> y = 110
    return 65 - (clamped / 10) * 45;
  }, []);

  // Helper to map SVG Y to dB (-10 to +10)
  const yToDb = useCallback((y: number) => {
    const rawDb = ((65 - y) / 45) * 10;
    const clamped = Math.max(-10, Math.min(10, rawDb));
    return Math.round(clamped * 2) / 2; // Snap to 0.5 dB
  }, []);

  // Construct smooth Bezier spline path through the 5 points
  const points = xPoints.map((x, idx) => ({
    x,
    y: dbToY(bands[idx] ?? 0),
  }));

  const buildSmoothPath = () => {
    if (points.length < 2) return '';
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i === 0 ? 0 : i - 1];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  };

  const linePath = buildSmoothPath();
  const areaPath = `${linePath} L ${points[points.length - 1].x} 125 L ${points[0].x} 125 Z`;

  // Interactive direct drag on SVG curve
  const handleSvgPointerDown = (idx: number, e: React.PointerEvent) => {
    if (isBypassed) return;
    setActiveDragIndex(idx);
    (e.target as Element).setPointerCapture(e.pointerId);
    haptic.selection();
  };

  const handleSvgPointerMove = (e: React.PointerEvent) => {
    if (activeDragIndex === null || !svgRef.current || isBypassed) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relativeY = ((e.clientY - rect.top) / rect.height) * 130;
    const newDb = yToDb(relativeY);
    onBandChange(activeDragIndex, newDb);
  };

  const handleSvgPointerUp = (e: React.PointerEvent) => {
    if (activeDragIndex !== null) {
      try {
        (e.target as Element).releasePointerCapture(e.pointerId);
      } catch {}
      setActiveDragIndex(null);
      haptic.impactLight();
    }
  };

  return (
    <div
      className={`rounded-3xl bg-gradient-to-b from-[#141622] to-[#0c0d12] border border-white/10 p-4 sm:p-6 flex flex-col gap-5 shadow-2xl backdrop-blur-xl transition-all duration-300 ${
        isBypassed ? 'opacity-40 pointer-events-none' : ''
      }`}
    >
      {/* 1. Header with Metadata & Reset Button */}
      <div className="flex items-center justify-between text-xs font-mono">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[var(--aura-accent,#00e5ff)]/15 border border-[var(--aura-accent,#00e5ff)]/30 text-[var(--aura-accent,#00e5ff)] flex items-center justify-center shadow-sm">
            <Activity className="w-4 h-4" />
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-white font-black tracking-wider text-xs sm:text-sm">
                5-Band Precision Equalizer
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--aura-accent,#00e5ff)]/10 text-[var(--aura-accent,#00e5ff)] font-mono font-bold border border-[var(--aura-accent,#00e5ff)]/25">
                ±10 dB Range
              </span>
            </div>
            <span className="text-[10px] text-slate-400">
              Hardware & DSP calibrated frequency response curve
            </span>
          </div>
        </div>

        <button
          onClick={() => {
            onResetBands();
            haptic.impactMedium();
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 hover:text-white border border-white/10 active:scale-95 transition-all text-xs font-medium"
          title="Reset all 5 bands to 0.0 dB flat"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
          <span className="hidden sm:inline">Reset Flat</span>
        </button>
      </div>

      {/* 2. Interactive Equalizer Response Curve (SVG Graph) */}
      <div className="relative rounded-2xl bg-[#090a0f] border border-white/[0.08] overflow-hidden p-2 shadow-inner">
        {/* Subtle Ambient Backing Glow */}
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--aura-accent,#00e5ff)]/10 via-purple-600/5 to-transparent pointer-events-none" />

        <svg
          ref={svgRef}
          viewBox="0 0 500 130"
          className="w-full h-28 sm:h-36 select-none touch-none"
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
        >
          <defs>
            <linearGradient id="auraEqCurveGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--aura-accent, #00e5ff)" stopOpacity="0.45" />
              <stop offset="65%" stopColor="var(--aura-accent, #00e5ff)" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#7000ff" stopOpacity="0.0" />
            </linearGradient>
            <filter id="neonGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Grid lines: +10dB, 0dB, -10dB */}
          <line x1="20" y1="20" x2="480" y2="20" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
          <text x="25" y="17" fill="rgba(255,255,255,0.35)" fontSize="9" fontFamily="monospace">+10 dB</text>

          <line x1="20" y1="65" x2="480" y2="65" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
          <text x="25" y="62" fill="rgba(255,255,255,0.5)" fontSize="9" fontFamily="monospace">0 dB (Unity)</text>

          <line x1="20" y1="110" x2="480" y2="110" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
          <text x="25" y="107" fill="rgba(255,255,255,0.35)" fontSize="9" fontFamily="monospace">-10 dB</text>

          {/* Vertical Guides for the 5 Bands */}
          {xPoints.map((x, idx) => (
            <line
              key={`guide-${idx}`}
              x1={x}
              y1="12"
              x2={x}
              y2="118"
              stroke="rgba(255,255,255,0.05)"
              strokeDasharray="2 2"
            />
          ))}

          {/* Shaded Area Under Curve */}
          <path d={areaPath} fill="url(#auraEqCurveGrad)" />

          {/* Curve Stroke with Neon Glow */}
          <path
            d={linePath}
            fill="none"
            stroke="var(--aura-accent, #00e5ff)"
            strokeWidth="3"
            filter="url(#neonGlow)"
            strokeLinecap="round"
          />

          {/* 5 Interactive Nodes */}
          {points.map((pt, idx) => {
            const gain = bands[idx] ?? 0;
            const isDragging = activeDragIndex === idx;

            return (
              <g
                key={`node-${idx}`}
                className="cursor-pointer"
                onPointerDown={(e) => handleSvgPointerDown(idx, e)}
              >
                {/* Hit target radius */}
                <circle cx={pt.x} cy={pt.y} r="20" fill="transparent" />

                {/* Outer pulsing ring */}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isDragging ? 11 : 8}
                  fill="rgba(0, 229, 255, 0.2)"
                  stroke="var(--aura-accent, #00e5ff)"
                  strokeWidth="1.5"
                  className="transition-all duration-150"
                />

                {/* Inner solid node core */}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4"
                  fill="#ffffff"
                  className="transition-all duration-150"
                />
              </g>
            );
          })}
        </svg>

        <div className="flex items-center justify-between px-2 pt-1 text-[10px] font-mono text-slate-500">
          <span>Sub (60Hz)</span>
          <span>Bass (230Hz)</span>
          <span>Mids (910Hz)</span>
          <span>Presence (3.6kHz)</span>
          <span>Air (14kHz)</span>
        </div>
      </div>

      {/* 3. 5 Tactile Vertical Faders with dB Value Tags */}
      <div className="grid grid-cols-5 gap-2 sm:gap-4 items-stretch justify-items-center relative pt-1">
        {BAND_META.map((meta, idx) => {
          const gain = bands[idx] ?? 0;

          return (
            <div
              key={meta.freq}
              className="flex flex-col items-center w-full group select-none relative"
              onDoubleClick={() => {
                onBandChange(idx, 0);
                haptic.selection();
              }}
              title={`Double tap to reset ${meta.label} to 0 dB`}
            >
              {/* Top dB Value Badge */}
              <div
                className={`px-2 py-0.5 rounded-lg text-[10px] sm:text-xs font-mono font-black mb-2 transition-all shadow-sm ${
                  gain > 0.1
                    ? 'bg-[var(--aura-accent,#00e5ff)]/20 text-[var(--aura-accent,#00e5ff)] border border-[var(--aura-accent,#00e5ff)]/40 shadow-[0_0_10px_rgba(0,229,255,0.25)]'
                    : gain < -0.1
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : 'bg-white/5 text-slate-400 border border-white/10'
                }`}
              >
                {gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1)}
              </div>

              {/* Slider Column with Center Zero Guide */}
              <div className="relative flex-1 flex items-center justify-center w-full py-2 min-h-[140px] sm:min-h-[160px]">
                {/* 0 dB Horizontal Center Notch */}
                <div className="absolute top-1/2 left-1/4 right-1/4 h-[2px] bg-white/20 rounded pointer-events-none" />

                {/* Vertical Range Slider */}
                <input
                  type="range"
                  min={-10}
                  max={10}
                  step={0.5}
                  value={gain}
                  onChange={(e) => {
                    onBandChange(idx, parseFloat(e.target.value));
                    haptic.selection();
                  }}
                  className="aura-slider-vertical h-32 sm:h-36 w-3 appearance-none bg-[#1a1c28] rounded-full outline-none cursor-pointer group-hover:bg-[#222538] transition-colors border border-white/10 shadow-inner"
                  style={{
                    WebkitAppearance: 'slider-vertical',
                  }}
                />
              </div>

              {/* Frequency Label */}
              <div className="flex flex-col items-center mt-2">
                <span className="text-xs sm:text-sm font-black font-mono text-white group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                  {meta.label}
                </span>
                <span className="text-[10px] font-mono text-slate-400 font-semibold">
                  {meta.tag}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
