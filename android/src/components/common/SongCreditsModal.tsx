import React from 'react';
import { Track } from '../../types/audio';
import { productionCreditsService } from '../../services/productionCredits.service';
import { useUIStore } from '../../stores/useUIStore';
import {
  X,
  Disc,
  Mic2,
  PenTool,
  Sliders,
  Music,
  Building,
  ShieldCheck,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { haptic } from '../../services/hapticService';

interface SongCreditsModalProps {
  track: Track | null;
  isOpen: boolean;
  onClose: () => void;
}

export const SongCreditsModal: React.FC<SongCreditsModalProps> = ({
  track,
  isOpen,
  onClose,
}) => {
  const setActiveView = useUIStore((state) => state.setActiveView);
  const setSearchQuery = useUIStore((state) => state.setSearchQuery);

  if (!isOpen || !track) return null;

  const credits = productionCreditsService.getCreditsForTrack(track);

  const performers = credits.contributors.filter((c) => c.category === 'performer');
  const writers = credits.contributors.filter((c) => c.category === 'writing');
  const production = credits.contributors.filter((c) => c.category === 'production');
  const musicians = credits.contributors.filter((c) => c.category === 'musician');

  const handleContributorClick = (name: string) => {
    haptic.selection();
    setSearchQuery(name);
    setActiveView('search');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[85vh] bg-[#101118] border border-white/10 rounded-t-[2rem] sm:rounded-3xl flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-300"
      >
        {/* Header */}
        <div className="p-5 border-b border-white/[0.08] flex items-center justify-between gap-4 bg-gradient-to-r from-white/[0.03] to-transparent">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-black/40 border border-white/10 flex-shrink-0 shadow-md">
              <img
                src={track.artwork || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200'}
                alt={track.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--aura-accent,#00e5ff)]">
                Liner Notes & Song Credits
              </span>
              <h3 className="text-base font-bold text-white truncate">{track.title}</h3>
              <p className="text-xs text-slate-400 truncate">
                {track.album || track.title} • {credits.releaseYear}
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              haptic.selection();
              onClose();
            }}
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] active:scale-90 flex items-center justify-center text-slate-300 hover:text-white transition-all flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-6 scrollbar-thin text-xs">
          {/* 1. Performers */}
          {performers.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                <Mic2 className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
                <span>Performers</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {performers.map((c, idx) => (
                  <div
                    key={idx}
                    onClick={() => handleContributorClick(c.name)}
                    className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] flex items-center justify-between cursor-pointer group active:scale-[0.99] transition-all"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-bold text-white group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors truncate">
                        {c.name}
                      </span>
                      <span className="text-[11px] text-slate-400">{c.role}</span>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-white transition-colors" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. Composition & Writing */}
          {writers.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                <PenTool className="w-3.5 h-3.5 text-violet-400" />
                <span>Composition & Songwriting</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {writers.map((c, idx) => (
                  <div
                    key={idx}
                    onClick={() => handleContributorClick(c.name)}
                    className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] flex items-center justify-between cursor-pointer group active:scale-[0.99] transition-all"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-bold text-white group-hover:text-violet-300 transition-colors truncate">
                        {c.name}
                      </span>
                      <span className="text-[11px] text-slate-400">{c.role}</span>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-white transition-colors" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Audio Engineering & Studio Production */}
          {production.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                <span>Studio Audio Engineering & Mastering</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {production.map((c, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-1"
                  >
                    <span className="text-xs font-bold text-white">{c.name}</span>
                    <span className="text-[11px] text-slate-400">{c.role}</span>
                    {c.notes && (
                      <span className="text-[10px] text-emerald-400 font-mono mt-0.5">
                        ⚡ {c.notes}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. Instrumentalists & Orchestration */}
          {musicians.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                <Music className="w-3.5 h-3.5 text-amber-400" />
                <span>Session Instrumentalists & Orchestration</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {musicians.map((c, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col"
                  >
                    <span className="text-xs font-bold text-white">{c.name}</span>
                    <span className="text-[11px] text-slate-400">{c.role}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. Studio Rights & Engineering Spec */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-white/[0.03] to-white/[0.01] border border-white/[0.08] space-y-2">
            <div className="flex items-center gap-2 text-white font-bold text-xs">
              <ShieldCheck className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" />
              <span>Technical & Mastering Metadata</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 pt-1 font-mono">
              <div>
                <span className="text-slate-500 block">Studio:</span>
                <span className="text-slate-200">{credits.recordingStudio}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Label:</span>
                <span className="text-slate-200">{credits.recordLabel}</span>
              </div>
              <div>
                <span className="text-slate-500 block">ISRC:</span>
                <span className="text-slate-200">{credits.isrc}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Loudness Target:</span>
                <span className="text-emerald-400">-14.0 LUFS EBU R128</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

