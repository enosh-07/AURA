import React from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { Headphones, ArrowRight } from 'lucide-react';

export const SocialRoomView: React.FC = () => {
  const setActiveView = useUIStore((state) => state.setActiveView);

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col items-center justify-center min-h-[60vh] p-6 text-center animate-in fade-in">
      <div className="w-16 h-16 rounded-2xl bg-[var(--aura-accent,#00e5ff)]/10 border border-[var(--aura-accent,#00e5ff)]/20 flex items-center justify-center mb-4 text-[var(--aura-accent,#00e5ff)]">
        <Headphones className="w-8 h-8" />
      </div>
      <h3 className="text-lg font-bold text-white mb-2">Personal Lossless Soundstage</h3>
      <p className="text-xs text-zinc-400 max-w-sm mb-6">
        AURA focuses on personal acoustic fidelity and distraction-free playback with our 10-Band EQ and direct DAC audio engine.
      </p>
      <button
        onClick={() => setActiveView('home')}
        className="px-5 py-2.5 rounded-xl bg-[var(--aura-accent,#00e5ff)] text-black font-black text-xs flex items-center gap-2 active:scale-95 transition-all shadow-lg shadow-[var(--aura-accent-glow,rgba(0,229,255,0.3))]"
      >
        <span>Back to Home</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
};
