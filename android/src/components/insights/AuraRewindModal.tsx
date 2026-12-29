import React, { useState, useEffect, useRef } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useAnalyticsStore } from '../../stores/useAnalyticsStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { haptic } from '../../services/hapticService';
import { shareContent } from '../../platform';
import {
  X,
  Share2,
  Sparkles,
  Headphones,
  Music,
  Flame,
  Award,
  ChevronRight,
  ChevronLeft,
  Play,
  RotateCcw,
} from 'lucide-react';
import { getOptimizedArtworkUrl, generateAuraPlaceholder } from '../../utils/artworkHelper';

export const AuraRewindModal: React.FC = () => {
  const isRewindOpen = useUIStore((s) => s.isRewindOpen);
  const setRewindOpen = useUIStore((s) => s.setRewindOpen);
  const totalMinutes = useAnalyticsStore((s) => s.totalMinutes);
  const playCounts = useAnalyticsStore((s) => s.playCounts);
  const trackCatalog = useAnalyticsStore((s) => s.trackCatalog);
  const avgBpm = useAnalyticsStore((s) => s.avgBpm);
  const diversityPercent = useAnalyticsStore((s) => s.diversityPercent);
  const completedListens = useAnalyticsStore((s) => s.completedListens);
  const allTracks = useLibraryStore((s) => s.allTracks);
  const history = useAudioStore((s) => s.history);
  const playTrack = useAudioStore((s) => s.playTrack);

  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const SLIDE_COUNT = 5;

  // Compute top tracks from real live listening catalog, playCounts, and recency history
  const realPool = Object.keys(trackCatalog).length > 0 ? Object.values(trackCatalog) : (history.length > 0 ? history : allTracks);
  const rankedRealTracks = [...realPool]
    .sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0))
    .slice(0, 5)
    .map((found) => ({
      id: found.id,
      title: found.title || 'Track',
      artist: found.artist || 'Artist',
      artwork: found.artwork || '',
      count: playCounts[found.id] || 1,
      track: found,
    }));

  const displayMinutes = totalMinutes;
  const displayTopTracks = rankedRealTracks;

  // Compute real sonic archetype from live stats
  const sonicArchetype =
    avgBpm && avgBpm >= 118
      ? {
          title: 'Kinetic Groove Chaser',
          subtitle: `Average ${avgBpm} BPM • High-Energy Rotation`,
          description: 'Your queue thrives on driving rhythms, punchy scores, and high-tempo tracks.',
          tag: 'HIGH-TEMPO LISTENER',
        }
      : diversityPercent >= 70
      ? {
          title: 'Eclectic Sound Explorer',
          subtitle: `${diversityPercent}% Artist Diversity • Multi-Genre`,
          description: 'You move freely across languages, film scores, and global hits without borders.',
          tag: 'GLOBAL EXPLORER',
        }
      : completedListens >= 5
      ? {
          title: 'Deep Album Immersionist',
          subtitle: 'Full-Track & Score Listener',
          description: 'You stay locked in from intro to outro, appreciating full dynamic arrangements.',
          tag: 'DEEP LISTENER',
        }
      : {
          title: 'The Audiophile Purist',
          subtitle: 'Clean AAC & Precision Acoustics',
          description: 'Your AURA profile evolves live with every track, artist, and language you play.',
          tag: 'LIVE MUSIC DNA',
        };

  // Story auto-advance logic
  useEffect(() => {
    if (!isRewindOpen || isPaused) return;

    timerRef.current = setTimeout(() => {
      if (currentSlide < SLIDE_COUNT - 1) {
        setCurrentSlide((s) => s + 1);
        haptic.tick();
      }
    }, 5500);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isRewindOpen, currentSlide, isPaused]);

  if (!isRewindOpen) return null;

  const handleNext = () => {
    haptic.impactLight();
    if (currentSlide < SLIDE_COUNT - 1) {
      setCurrentSlide((s) => s + 1);
    } else {
      setRewindOpen(false);
    }
  };

  const handlePrev = () => {
    haptic.impactLight();
    if (currentSlide > 0) {
      setCurrentSlide((s) => s - 1);
    }
  };

  const handleShare = async () => {
    haptic.impactMedium();
    await shareContent({
      title: 'My AURA Rewind',
      text: `🎵 My AURA Rewind: I listened to ${displayMinutes} minutes of high-fidelity music! My Sonic Archetype is "${sonicArchetype.title}". Discover true audio fidelity on AURA!`,
    });
  };

  return (
    <div
      role="dialog"
      aria-label="AURA Rewind Stories"
      className="fixed inset-0 z-[70] bg-black text-white flex flex-col justify-between overflow-hidden select-none animate-in fade-in duration-300"
    >
      {/* Background Animated Gradient Mesh */}
      <div className="absolute inset-0 pointer-events-none opacity-80 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-cyan-950 via-purple-950 to-black" />

      {/* Top Header & Progress Story Indicators */}
      <div
        style={{ paddingTop: 'max(var(--safe-area-top, 0px), 16px)' }}
        className="relative z-20 px-4 pt-3 flex flex-col gap-2.5"
      >
        {/* Progress bars */}
        <div className="flex items-center gap-1.5 w-full">
          {Array.from({ length: SLIDE_COUNT }).map((_, idx) => (
            <div key={idx} className="flex-1 h-1 rounded-full bg-white/20 overflow-hidden">
              <div
                className={`h-full bg-white rounded-full transition-all duration-300 ${
                  idx < currentSlide
                    ? 'w-full'
                    : idx === currentSlide
                    ? 'w-full animate-pulse'
                    : 'w-0'
                }`}
              />
            </div>
          ))}
        </div>

        {/* Top bar with title and close */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-aura-cyan" />
            <span className="text-xs font-mono font-bold tracking-widest uppercase text-white/90">
              AURA REWIND
            </span>
          </div>
          <button
            onClick={() => {
              haptic.impactLight();
              setRewindOpen(false);
            }}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-90 flex items-center justify-center text-white transition-all"
            aria-label="Close Rewind"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Story Card Content */}
      <div
        className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center max-w-md mx-auto w-full"
        onMouseDown={() => setIsPaused(true)}
        onMouseUp={() => setIsPaused(false)}
        onTouchStart={() => setIsPaused(true)}
        onTouchEnd={() => setIsPaused(false)}
      >
        {/* SLIDE 0: Welcome / Sonic Intro */}
        {currentSlide === 0 && (
          <div className="flex flex-col items-center gap-4 animate-in fade-in zoom-in-95 duration-400">
            <div className="relative w-28 h-28 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-600 flex items-center justify-center shadow-[0_0_60px_rgba(0,229,255,0.45)]">
              <Headphones className="w-14 h-14 text-white animate-bounce" style={{ animationDuration: '2s' }} />
            </div>
            <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-aura-cyan font-bold">
              AUDIO WRAPPED
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              Your Year in <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400">Master Sound</span>
            </h2>
            <p className="text-sm text-white/70 max-w-xs leading-relaxed">
              Every beat, every lossless nuance, every midnight session. Let&apos;s look back at how you listened.
            </p>
          </div>
        )}

        {/* SLIDE 1: Total Listening Time */}
        {currentSlide === 1 && (
          <div className="flex flex-col items-center gap-4 animate-in fade-in zoom-in-95 duration-400">
            <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-purple-400 font-bold">
              IMMERSION METRICS
            </span>
            <div className="text-6xl sm:text-7xl font-extrabold font-mono tracking-tighter text-transparent bg-clip-text bg-gradient-to-br from-white via-cyan-200 to-purple-400">
              {displayMinutes}
            </div>
            <span className="text-sm font-semibold uppercase tracking-wider text-white/90">
              Minutes of High-Fidelity Audio
            </span>
            <div className="p-4 rounded-2xl bg-white/[0.06] border border-white/10 text-xs text-white/70 max-w-xs leading-relaxed">
              That&apos;s over <strong className="text-white">{(displayMinutes / 60).toFixed(1)} continuous hours</strong> of high-resolution streaming. You spent more time with studio-quality audio than 90% of casual listeners!
            </div>
          </div>
        )}

        {/* SLIDE 2: Top Tracks */}
        {currentSlide === 2 && (
          <div className="flex flex-col items-center gap-3 w-full animate-in fade-in zoom-in-95 duration-400">
            <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-cyan-400 font-bold">
              HEAVY ROTATION
            </span>
            <h3 className="text-2xl font-bold tracking-tight">Your Top Anthems</h3>
            <div className="flex flex-col gap-2 w-full mt-2">
              {displayTopTracks.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0 pr-2">
                    <span className="text-sm font-mono font-bold text-aura-cyan w-4 shrink-0">
                      #{idx + 1}
                    </span>
                    <div className="text-left min-w-0">
                      <p className="text-xs font-bold text-white truncate">{item.title}</p>
                      <p className="text-[10px] text-white/50 truncate">{item.artist}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono text-purple-300 bg-purple-500/15 px-1.5 py-0.5 rounded">
                      {item.count} plays
                    </span>
                    {item.track && (
                      <button
                        onClick={() => playTrack(item.track as any)}
                        className="w-6 h-6 rounded-full bg-white text-black flex items-center justify-center active:scale-90"
                      >
                        <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SLIDE 3: Sonic Archetype */}
        {currentSlide === 3 && (
          <div className="flex flex-col items-center gap-4 animate-in fade-in zoom-in-95 duration-400">
            <div className="p-3 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300">
              <Award className="w-10 h-10" />
            </div>
            <span className="text-[10px] font-mono uppercase px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-bold">
              {sonicArchetype.tag}
            </span>
            <h2 className="text-3xl font-extrabold tracking-tight">
              {sonicArchetype.title}
            </h2>
            <p className="text-sm text-purple-200 font-medium">
              {sonicArchetype.subtitle}
            </p>
            <p className="text-xs text-white/70 max-w-xs leading-relaxed">
              {sonicArchetype.description}
            </p>
          </div>
        )}

        {/* SLIDE 4: Shareable Summary Card */}
        {currentSlide === 4 && (
          <div className="flex flex-col items-center gap-4 w-full animate-in fade-in zoom-in-95 duration-400">
            {/* The Polaroid / Story Card */}
            <div className="w-full max-w-xs p-5 rounded-3xl bg-gradient-to-b from-zinc-900 to-black border border-white/20 shadow-[0_20px_50px_rgba(0,0,0,0.9)] flex flex-col gap-3.5 text-left">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="text-xs font-mono font-bold text-aura-cyan uppercase">
                  AURA REWIND
                </span>
                <span className="text-[10px] font-mono text-white/40">2026 EDITION</span>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase text-white/50">Sonic Archetype</p>
                <h4 className="text-base font-bold text-white">{sonicArchetype.title}</h4>
              </div>
              <div className="flex items-center justify-between text-xs font-mono py-1 border-y border-white/10">
                <span className="text-white/60">Total Immersion:</span>
                <span className="font-bold text-aura-cyan">{displayMinutes} Minutes</span>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase text-white/50 mb-1">Top Track</p>
                <p className="text-xs font-semibold text-white truncate">
                  {displayTopTracks[0]?.title} • {displayTopTracks[0]?.artist}
                </p>
              </div>
            </div>

            <button
              onClick={handleShare}
              className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-cyan-400 to-purple-500 text-black font-bold text-xs uppercase tracking-wider shadow-lg active:scale-95 transition-all mt-2"
            >
              <Share2 className="w-4 h-4" />
              <span>Share My Rewind</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom Navigation Tap Zones */}
      <div
        style={{ paddingBottom: 'max(var(--safe-area-bottom, 0px), 16px)' }}
        className="relative z-20 px-6 pb-4 flex items-center justify-between w-full"
      >
        <button
          onClick={handlePrev}
          disabled={currentSlide === 0}
          className={`p-3 rounded-full bg-white/10 text-white transition-opacity ${
            currentSlide === 0 ? 'opacity-0 pointer-events-none' : 'opacity-80 hover:opacity-100'
          }`}
          aria-label="Previous story card"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          onClick={() => setCurrentSlide(0)}
          className="text-[11px] font-mono text-white/40 hover:text-white flex items-center gap-1"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Replay</span>
        </button>

        <button
          onClick={handleNext}
          className="p-3 rounded-full bg-white/20 hover:bg-white/30 text-white transition-all active:scale-90"
          aria-label="Next story card"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
