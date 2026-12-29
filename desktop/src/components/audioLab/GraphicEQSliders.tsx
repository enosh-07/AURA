import React from 'react';
import { EQ_FREQUENCIES } from '../../audio/AudioEngine';
import { RotateCcw } from 'lucide-react';

interface GraphicEQSlidersProps {
  bands: number[];
  onBandChange: (index: number, gain: number) => void;
  onResetBands: () => void;
  isBypassed?: boolean;
}

export const GraphicEQSliders: React.FC<GraphicEQSlidersProps> = ({
  bands,
  onBandChange,
  onResetBands,
  isBypassed = false,
}) => {
  return (
    <div className={`bg-[#101012] border border-white/5 rounded-2xl p-5 flex flex-col gap-4 transition-opacity ${isBypassed ? 'opacity-40 pointer-events-none' : ''}`}>
      {/* Header with Zero Reset */}
      <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
        <div className="flex items-center gap-2">
          <span className="text-white font-bold tracking-wider uppercase text-[11px]">
            10-Band Constant-Q Graphic Equalizer
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded bg-aura-cyan/10 text-aura-cyan border border-aura-cyan/20">
            ±12 dB Precision
          </span>
        </div>
        <button
          onClick={onResetBands}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors text-[11px]"
          title="Reset all 10 bands to 0 dB flat"
        >
          <RotateCcw className="w-3 h-3 text-aura-cyan" />
          <span>Reset Bands</span>
        </button>
      </div>

      {/* Sliders Grid with Zero Center Guide */}
      <div className="relative pt-2 pb-1">
        {/* Horizontal 0 dB Reference Line */}
        <div className="absolute top-[52%] left-0 right-0 h-[1px] bg-white/10 pointer-events-none z-0" />

        <div className="grid grid-cols-10 gap-1 sm:gap-2 items-end justify-items-center h-48 z-10 relative">
          {EQ_FREQUENCIES.map((freq, idx) => {
            const gain = bands[idx] ?? 0;
            const formattedFreq = freq >= 1000 ? `${freq / 1000}k` : `${freq}`;

            return (
              <div
                key={freq}
                className="flex flex-col items-center h-full w-full group select-none"
                onDoubleClick={() => onBandChange(idx, 0)}
                title={`Double click to reset ${formattedFreq}Hz to 0 dB`}
              >
                {/* dB value tag */}
                <span
                  className={`text-[10px] font-mono font-bold mb-2 transition-colors ${
                    gain > 0.1
                      ? 'text-aura-cyan'
                      : gain < -0.1
                      ? 'text-aura-violet'
                      : 'text-zinc-500'
                  }`}
                >
                  {gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1)}
                </span>

                {/* Vertical Slider Track */}
                <div className="relative flex-1 flex items-center justify-center w-full">
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={gain}
                    onChange={(e) => onBandChange(idx, parseFloat(e.target.value))}
                    className="aura-slider-vertical h-32 w-2 appearance-none bg-zinc-800 rounded-full outline-none cursor-pointer group-hover:bg-zinc-700 transition-colors"
                    style={{
                      WebkitAppearance: 'slider-vertical',
                    }}
                  />
                </div>

                {/* Frequency Label */}
                <span className="text-[10px] font-mono text-zinc-400 mt-2 font-medium">
                  {formattedFreq}
                </span>
                <span className="text-[8px] font-mono text-zinc-600">
                  {freq >= 1000 ? 'Hz' : 'Hz'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
