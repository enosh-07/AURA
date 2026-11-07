import React from 'react';
import { ParametricFilterNode } from '../../types/audio';
import { Power, Activity } from 'lucide-react';

interface ParametricNodeControlsProps {
  nodes: ParametricFilterNode[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onUpdateNode: (index: number, updates: Partial<ParametricFilterNode>) => void;
}

const FILTER_TYPES: { value: BiquadFilterType; label: string }[] = [
  { value: 'peaking', label: 'Bell / Peaking' },
  { value: 'lowshelf', label: 'Low Shelf' },
  { value: 'highshelf', label: 'High Shelf' },
  { value: 'highpass', label: 'High Pass (HPF)' },
  { value: 'lowpass', label: 'Low Pass (LPF)' },
  { value: 'notch', label: 'Notch Filter' },
];

export const ParametricNodeControls: React.FC<ParametricNodeControlsProps> = ({
  nodes,
  selectedIndex,
  onSelectIndex,
  onUpdateNode,
}) => {
  const currentNode = nodes[selectedIndex] || nodes[0];
  if (!currentNode) return null;

  const handleFreqChange = (freq: number) => {
    onUpdateNode(selectedIndex, { frequency: Math.round(Math.max(20, Math.min(20000, freq))) });
  };

  const handleGainChange = (gain: number) => {
    onUpdateNode(selectedIndex, { gain: Math.round(Math.max(-18, Math.min(18, gain)) * 10) / 10 });
  };

  const handleQChange = (q: number) => {
    onUpdateNode(selectedIndex, { q: Math.round(Math.max(0.1, Math.min(12, q)) * 10) / 10 });
  };

  const isGainDisabled = currentNode.type === 'highpass' || currentNode.type === 'lowpass' || currentNode.type === 'notch';

  return (
    <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
      {/* Node selector tabs */}
      <div className="flex items-center justify-between border-b border-white/5 pb-3">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          <span className="text-[11px] font-mono text-aura-muted uppercase tracking-wider mr-1 hidden sm:inline">
            Node:
          </span>
          {nodes.map((node, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={node.id}
                onClick={() => onSelectIndex(idx)}
                className={`relative px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-all flex items-center gap-2 border ${
                  isSelected
                    ? 'bg-aura-cyan/15 text-aura-cyan border-aura-cyan/40 shadow-glow-cyan/20'
                    : 'bg-white/[0.03] text-zinc-400 border-white/5 hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: node.enabled ? '#00f2fe' : '#71717a',
                    boxShadow: node.enabled && isSelected ? '0 0 8px rgba(0,242,254,0.6)' : 'none',
                  }}
                />
                <span>Band {idx + 1}</span>
                <span className="text-[10px] opacity-70">
                  {node.frequency >= 1000 ? `${(node.frequency / 1000).toFixed(1)}k` : `${node.frequency}Hz`}
                </span>
              </button>
            );
          })}
        </div>

        {/* Node Enable / Disable Toggle */}
        <button
          onClick={() => onUpdateNode(selectedIndex, { enabled: !currentNode.enabled })}
          className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium flex items-center gap-1.5 transition-all border ${
            currentNode.enabled
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
              : 'bg-zinc-800/50 text-zinc-500 border-zinc-700/40'
          }`}
          title={currentNode.enabled ? 'Disable filter node' : 'Enable filter node'}
        >
          <Power className="w-3.5 h-3.5" />
          <span>{currentNode.enabled ? 'ACTIVE' : 'BYPASS'}</span>
        </button>
      </div>

      {/* Node Controls Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-center">
        {/* Filter Type */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-mono text-zinc-400 flex items-center gap-1">
            <Activity className="w-3 h-3 text-aura-cyan" /> Filter Shape
          </label>
          <select
            value={currentNode.type}
            onChange={(e) => onUpdateNode(selectedIndex, { type: e.target.value as BiquadFilterType })}
            className="w-full bg-[#18181b] border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-aura-cyan/50 cursor-pointer"
          >
            {FILTER_TYPES.map((t) => (
              <option key={t.value} value={t.value} className="bg-zinc-900 text-white">
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {/* Frequency Slider & Input */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-zinc-400">Frequency</span>
            <span className="text-aura-cyan font-bold">{currentNode.frequency} Hz</span>
          </div>
          <input
            type="range"
            min={Math.log10(20)}
            max={Math.log10(20000)}
            step={0.01}
            value={Math.log10(currentNode.frequency)}
            onChange={(e) => handleFreqChange(Math.round(Math.pow(10, parseFloat(e.target.value))))}
            className="w-full accent-aura-cyan cursor-pointer"
          />
          <div className="flex justify-between text-[9px] font-mono text-zinc-600">
            <span>20 Hz</span>
            <span>1 kHz</span>
            <span>20 kHz</span>
          </div>
        </div>

        {/* Gain Slider & Input */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-zinc-400">Gain</span>
            <span className={`font-bold ${isGainDisabled ? 'text-zinc-600' : 'text-aura-cyan'}`}>
              {isGainDisabled ? 'N/A' : `${currentNode.gain > 0 ? '+' : ''}${currentNode.gain.toFixed(1)} dB`}
            </span>
          </div>
          <input
            type="range"
            min={-18}
            max={18}
            step={0.5}
            disabled={isGainDisabled}
            value={currentNode.gain}
            onChange={(e) => handleGainChange(parseFloat(e.target.value))}
            className="w-full accent-aura-cyan cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          />
          <div className="flex justify-between text-[9px] font-mono text-zinc-600">
            <span>-18 dB</span>
            <span>0 dB</span>
            <span>+18 dB</span>
          </div>
        </div>

        {/* Q Factor Slider */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-zinc-400">Q / Bandwidth</span>
            <span className="text-aura-cyan font-bold">Q = {currentNode.q.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={10.0}
            step={0.1}
            value={currentNode.q}
            onChange={(e) => handleQChange(parseFloat(e.target.value))}
            className="w-full accent-aura-cyan cursor-pointer"
          />
          <div className="flex justify-between text-[9px] font-mono text-zinc-600">
            <span>0.1 (Wide)</span>
            <span>1.0</span>
            <span>10.0 (Narrow)</span>
          </div>
        </div>
      </div>
    </div>
  );
};
