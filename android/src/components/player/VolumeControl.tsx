import React from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { Volume2, Volume1, VolumeX } from 'lucide-react';

export const VolumeControl: React.FC<{ compact?: boolean; fullWidth?: boolean; className?: string }> = ({
  compact = false,
  fullWidth = false,
  className = '',
}) => {
  const volume = useAudioStore((state) => state.volume);
  const isMuted = useAudioStore((state) => state.isMuted);
  const setVolume = useAudioStore((state) => state.setVolume);
  const toggleMute = useAudioStore((state) => state.toggleMute);

  const effectiveVol = isMuted ? 0 : volume;
  const volPercent = Math.round(effectiveVol * 100);

  const Icon = effectiveVol === 0 ? VolumeX : effectiveVol < 0.5 ? Volume1 : Volume2;

  return (
    <div className={`flex items-center gap-2.5 group ${fullWidth ? 'w-full' : ''} ${className}`}>
      <button
        onClick={toggleMute}
        title={isMuted ? 'Unmute' : 'Mute'}
        className="p-1.5 rounded-lg text-aura-muted hover:text-white hover:bg-white/10 active:scale-95 transition-all shrink-0"
      >
        <Icon className="w-4 h-4" />
      </button>

      <div className={`relative flex items-center ${fullWidth ? 'flex-1' : compact ? 'w-20' : 'w-24'}`}>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={effectiveVol}
          onChange={(e) => setVolume(parseFloat(e.target.value))}
          style={{
            background: `linear-gradient(to right, var(--aura-accent, #00e5ff) 0%, var(--aura-accent, #00e5ff) ${volPercent}%, rgba(255,255,255,0.14) ${volPercent}%, rgba(255,255,255,0.14) 100%)`,
          }}
          className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-[var(--aura-accent,#00e5ff)]"
          aria-label="Playback Volume"
        />
      </div>
      <span className="text-[10px] font-mono tabular-nums text-slate-400 w-9 text-right shrink-0">
        {volPercent}%
      </span>
    </div>
  );
};
