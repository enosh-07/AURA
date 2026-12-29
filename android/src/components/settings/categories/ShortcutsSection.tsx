import React, { useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';

interface ShortcutItem {
  keys: string[];
  action: string;
  category: 'Playback' | 'Navigation' | 'Audio & DSP' | 'Display & Visuals';
  description: string;
}

const SHORTCUTS: ShortcutItem[] = [
  // Playback
  { keys: ['Space'], action: 'Play / Pause', category: 'Playback', description: 'Toggle playback of current track' },
  { keys: ['Shift', '→'], action: 'Next Track', category: 'Playback', description: 'Skip forward to the next queued track' },
  { keys: ['Shift', '←'], action: 'Previous Track', category: 'Playback', description: 'Restart track or jump to previous track' },
  { keys: ['L'], action: 'Like / Favorite', category: 'Playback', description: 'Add or remove current song from Liked Songs' },
  { keys: ['S'], action: 'Shuffle Mode', category: 'Playback', description: 'Toggle shuffle playback order' },
  { keys: ['R'], action: 'Repeat Mode', category: 'Playback', description: 'Cycle repeat: Off, Repeat All, Repeat One' },

  // Navigation
  { keys: ['Ctrl', 'K'], action: 'Command Palette', category: 'Navigation', description: 'Open search, commands, and quick jumps' },
  { keys: ['Esc'], action: 'Minimize / Close', category: 'Navigation', description: 'Minimize fullscreen player or close active modal' },
  { keys: ['Alt', '1'], action: 'Go to Home', category: 'Navigation', description: 'Jump to Home trending and mixes' },
  { keys: ['Alt', '2'], action: 'Go to Library', category: 'Navigation', description: 'Jump to saved library and playlists' },
  { keys: ['Alt', '3'], action: 'Go to Studio', category: 'Navigation', description: 'Jump to FLAC & Opus audio studio' },
  { keys: ['Alt', '4'], action: 'Go to Settings', category: 'Navigation', description: 'Open Settings Center' },

  // Audio & DSP
  { keys: ['E'], action: 'Acoustic Lab 2.0', category: 'Audio & DSP', description: 'Open 5-Band EQ & Parametric DSP Studio' },
  { keys: ['Q'], action: 'Audio Quality Panel', category: 'Audio & DSP', description: 'Open Bit-Perfect and codec diagnostics' },
  { keys: ['B'], action: 'DSP Bypass', category: 'Audio & DSP', description: 'Toggle DSP bypass for clean A/B comparison' },
  { keys: ['↑'], action: 'Volume Up', category: 'Audio & DSP', description: 'Increase volume by 5%' },
  { keys: ['↓'], action: 'Volume Down', category: 'Audio & DSP', description: 'Decrease volume by 5%' },
  { keys: ['M'], action: 'Mute Audio', category: 'Audio & DSP', description: 'Mute / unmute audio output' },

  // Display & Visuals
  { keys: ['Y'], action: 'Live Lyrics', category: 'Display & Visuals', description: 'Switch player between artwork and synchronized lyrics' },
  { keys: ['V'], action: 'Toggle Visualizer', category: 'Display & Visuals', description: 'Toggle 60 FPS real-time audio visualizer' },
];

export const ShortcutsSection: React.FC = () => {
  const [query, setQuery] = useState('');

  const filteredShortcuts = SHORTCUTS.filter(
    (s) =>
      s.action.toLowerCase().includes(query.toLowerCase()) ||
      s.description.toLowerCase().includes(query.toLowerCase()) ||
      s.category.toLowerCase().includes(query.toLowerCase()) ||
      s.keys.some((k) => k.toLowerCase().includes(query.toLowerCase()))
  );

  const categories: ('Playback' | 'Navigation' | 'Audio & DSP' | 'Display & Visuals')[] = [
    'Playback',
    'Navigation',
    'Audio & DSP',
    'Display & Visuals',
  ];

  return (
    <div className="flex flex-col gap-8 max-w-4xl">
      {/* Category Header */}
      <div className="flex flex-col gap-1 pb-2 border-b border-white/5">
        <h3 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
          Keyboard Shortcuts & Controls
        </h3>
        <p className="text-xs text-zinc-400">
          Hardware keyboard shortcuts and global hotkeys for desktop and tablet listening
        </p>
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter shortcuts (e.g. Space, Volume, DSP, Lyrics)..."
          className="w-full pl-11 pr-10 py-3 bg-[#121318]/90 border border-white/10 rounded-2xl text-xs text-white placeholder:text-zinc-500 font-mono outline-none focus:border-aura-cyan/40 shadow-lg backdrop-blur-md"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Shortcuts List Grouped by Category */}
      <div className="flex flex-col gap-6">
        {categories.map((cat) => {
          const items = filteredShortcuts.filter((s) => s.category === cat);
          if (items.length === 0) return null;

          return (
            <div key={cat} className="bg-[#121318]/90 border border-white/5 rounded-3xl p-5 sm:p-6 flex flex-col gap-4 shadow-lg backdrop-blur-md">
              <span className="text-xs font-bold text-white uppercase tracking-wider font-mono text-aura-cyan">
                {cat}
              </span>

              <div className="flex flex-col divide-y divide-white/5">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="py-3.5 flex items-center justify-between gap-4 first:pt-1 last:pb-1"
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-zinc-200">{item.action}</span>
                      <span className="text-[11px] text-zinc-400">{item.description}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.keys.map((k, kIdx) => (
                        <kbd
                          key={kIdx}
                          className="px-2.5 py-1.5 rounded-xl bg-zinc-800/80 border border-white/10 text-xs font-mono text-zinc-200 font-bold shadow-sm"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
