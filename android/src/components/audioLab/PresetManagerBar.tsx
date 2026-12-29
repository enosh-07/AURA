import React, { useState } from 'react';
import { EQPreset, EQ_PRESETS } from '../../stores/useAudioLabStore';
import {
  BookmarkPlus,
  Trash2,
  Check,
  X,
  RotateCcw,
  GitCompare,
  Copy,
  Sparkles,
} from 'lucide-react';

interface PresetManagerBarProps {
  currentPresetName: string;
  customPresets: EQPreset[];
  activeSlot: 'A' | 'B';
  onApplyPreset: (name: string) => void;
  onToggleAB: () => void;
  onCopyToB: () => void;
  onResetToFlat: () => void;
  onSaveCustomPreset: (name: string) => Promise<boolean>;
  onDeleteCustomPreset: (id?: string, name?: string) => Promise<boolean>;
  isBypassed?: boolean;
}

type CategoryType = 'All' | 'Reference' | 'Genre' | 'Acoustic' | 'Spatial' | 'Custom';

export const PresetManagerBar: React.FC<PresetManagerBarProps> = ({
  currentPresetName,
  customPresets,
  activeSlot,
  onApplyPreset,
  onToggleAB,
  onCopyToB,
  onResetToFlat,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  isBypassed = false,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<CategoryType>('All');
  const [isSaving, setIsSaving] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  const allPresets: EQPreset[] = [...EQ_PRESETS, ...customPresets];

  const filteredPresets = allPresets.filter((p) => {
    if (selectedCategory === 'All') return true;
    if (selectedCategory === 'Custom') return p.isCustom;
    return p.category === selectedCategory;
  });

  const handleSave = async () => {
    if (!newPresetName.trim()) return;
    const ok = await onSaveCustomPreset(newPresetName.trim());
    if (ok) {
      setSaveStatus(`Saved "${newPresetName.trim()}"`);
      setNewPresetName('');
      setIsSaving(false);
      setTimeout(() => setSaveStatus(null), 3000);
    }
  };

  return (
    <div className={`bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3 ${isBypassed ? 'opacity-50 pointer-events-none' : ''}`}>
      {/* Top Controls: Categories + A/B Compare + Save */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-3">
        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {(['All', 'Reference', 'Genre', 'Acoustic', 'Spatial', 'Custom'] as CategoryType[]).map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all ${
                selectedCategory === cat
                  ? 'bg-aura-cyan text-black font-bold shadow-glow-cyan/20'
                  : 'bg-white/[0.03] text-zinc-400 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Action Controls: A/B Compare, Copy, Save, Reset */}
        <div className="flex items-center gap-2">
          {/* A/B Switch */}
          <div className="flex items-center rounded-xl bg-zinc-900 border border-white/10 p-0.5">
            <button
              onClick={onToggleAB}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold flex items-center gap-1 transition-all ${
                activeSlot === 'A'
                  ? 'bg-aura-cyan text-black shadow-glow-cyan/30'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Slot A"
            >
              <GitCompare className="w-3 h-3" /> Slot A
            </button>
            <button
              onClick={onToggleAB}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold flex items-center gap-1 transition-all ${
                activeSlot === 'B'
                  ? 'bg-aura-violet text-white shadow-glow-violet/30'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Slot B (A/B comparison audition)"
            >
              <GitCompare className="w-3 h-3" /> Slot B
            </button>
          </div>

          <button
            onClick={onCopyToB}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors"
            title="Copy current curve to Slot B for comparison"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          {/* Reset to Flat */}
          <button
            onClick={onResetToFlat}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors"
            title="Reset to Flat Reference"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Save Curve */}
          {saveStatus && (
            <span className="text-xs text-aura-cyan font-mono animate-pulse">{saveStatus}</span>
          )}

          {!isSaving ? (
            <button
              onClick={() => setIsSaving(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-aura-cyan/15 text-aura-cyan border border-aura-cyan/30 hover:bg-aura-cyan/25 transition-all text-xs font-mono font-semibold"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Save Curve</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="Curve Name"
                className="bg-zinc-900 border border-aura-cyan/40 rounded-xl px-2.5 py-1 text-xs text-white font-mono outline-none"
                autoFocus
                onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              />
              <button
                onClick={handleSave}
                className="p-1 rounded-lg bg-aura-cyan text-black"
                title="Save preset"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setIsSaving(false)}
                className="p-1 rounded-lg bg-zinc-800 text-zinc-400"
                title="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Presets Horizontal Carousel / Pill Grid */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {filteredPresets.map((preset) => {
          const isSelected = currentPresetName === preset.name;
          return (
            <div key={preset.name} className="flex items-center group relative flex-shrink-0">
              <button
                onClick={() => onApplyPreset(preset.name)}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium whitespace-nowrap transition-all border flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-aura-cyan text-black font-bold border-aura-cyan shadow-glow-cyan/30'
                    : 'bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 border-white/5'
                }`}
                title={preset.description || preset.name}
              >
                {preset.isCustom ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-aura-violet" />
                ) : (
                  <Sparkles className="w-3 h-3 opacity-60" />
                )}
                <span>{preset.name}</span>
              </button>

              {preset.isCustom && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteCustomPreset(preset.id, preset.name);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:text-red-400 text-zinc-500 transition-opacity ml-1"
                  title="Delete custom preset"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
