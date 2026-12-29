import React from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { Library, ArrowRight } from 'lucide-react';

export const Mp3CutterView: React.FC = () => {
  const setActiveView = useUIStore((state) => state.setActiveView);

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col items-center justify-center min-h-[60vh] p-6 text-center animate-in fade-in">
      <div className="w-16 h-16 rounded-2xl bg-[var(--aura-accent,#00e5ff)]/10 border border-[var(--aura-accent,#00e5ff)]/20 flex items-center justify-center mb-4 text-[var(--aura-accent,#00e5ff)]">
        <Library className="w-8 h-8" />
      </div>
      <h3 className="text-lg font-bold text-white mb-2">Streamlined for Hi-Res Audio</h3>
      <p className="text-xs text-zinc-400 max-w-sm mb-6">
        AURA has been streamlined for pure bit-perfect lossless listening. Your local files, downloads, and playlists are organized in Your Library.
      </p>
      <button
        onClick={() => setActiveView('library')}
        className="px-5 py-2.5 rounded-xl bg-[var(--aura-accent,#00e5ff)] text-black font-black text-xs flex items-center gap-2 active:scale-95 transition-all shadow-lg shadow-[var(--aura-accent-glow,rgba(0,229,255,0.3))]"
      >
        <span>Open Library</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
};
